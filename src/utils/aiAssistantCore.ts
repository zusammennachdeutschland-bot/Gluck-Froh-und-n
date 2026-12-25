// Boody core (bundle split 2026-12-23): everything AiAssistantView
// needs at mount — snapshot, briefing/badge, memory/soul, tasks,
// background checks, prompt building and reply validation. The heavy
// local command parser + instant-answer dictionaries (~1.37 MB) live
// in ./aiAssistantLocal and load on demand; ./aiAssistant re-exports
// both so the public API and tests are unchanged.
import { z } from 'zod';
import { studentBelongsToGroup, getStudentGroupIds, normalizeExtraGroupIds } from './studentGroups';
import { getCityById, getNextPrayer, getPrayerTimesForDate, formatPrayerTime24, PRAYER_LABELS_AR, type PrayerName } from '../services/worship/prayerTimes';
import { getWorshipSettings } from '../services/worship/worshipSettings';
import { fetchWeather, readCachedWeather, weatherIsStale, WEATHER_LABELS } from '../services/worship/weather';
import { PARITY_OPS, PARITY_CATALOG_AR, validateParityAction, parityLabel, isDangerousBoodyAction } from './boodyParity';
import { toEnglishGroupName, hasArabicText } from './nameUtils';
import { isDeletedRecord, isArchivedRecord } from './studentGroupGuards'; // round-34 variant spellings
// Boody — smart autonomous assistant core.
// Design: deterministic local computation for every number/date (the model
// never counts or calculates weekdays), intent-focused context (less noise,
// less free-quota burn), structured relevance-ranked memory, validated
// actions, and post-parse sanitising so no technical term ever reaches Abdo.
// Bundle split 2026-12-23: the local command parser (parseLocalCommand
// + resolveCorrectionStudent, ~1.37 MB of synonym dictionaries) lives
// in ./aiAssistantLocal and is loaded on demand when Abdo actually
// talks to Boody — not parsed on every app boot. Core must not import
// it statically (Rollup would merge the chunks back together), so the
// local module registers itself here when it loads. Until then these
// two calls degrade to null (pending-move recovery / correction
// targeting only); AiAssistantView awaits the local chunk before
// ask()/execute() revalidation, and the aiAssistant barrel (tests,
// full API) imports local eagerly, so behaviour there is exact.
const aiLocalImpl: {
  parseLocalCommand?: (...args: any[]) => any;
  resolveCorrectionStudent?: (...args: any[]) => any;
} = {};
export const __registerAiAssistantLocal = (impl: typeof aiLocalImpl) => {
  aiLocalImpl.parseLocalCommand = impl.parseLocalCommand;
  aiLocalImpl.resolveCorrectionStudent = impl.resolveCorrectionStudent;
};
export type AssistantAction =
  | { type: 'navigate'; tab: string; sub?: string; label: string }
  | { type: 'open_student'; studentId: string; label: string }
  | { type: 'open_group'; groupId: string; label: string }
  | { type: 'open_modal'; modal: string; label: string }
  | { type: 'unarchive_student'; studentId: string; label: string }
  | { type: 'unarchive_group'; groupId: string; label: string }
  | { type: 'add_todo'; text: string; dueDate?: string; label: string }
  | { type: 'cancel_lesson'; lessonId: string; label: string }
  | { type: 'add_lesson'; groupId: string; date: string; time: string; durationMinutes?: number; price?: number; label: string }
  | { type: 'record_payment'; paymentId: string; amount: number; method: string; label: string }
  | { type: 'reschedule_lesson'; lessonId: string; date: string; time: string; durationMinutes?: number; label: string }
  | { type: 'change_group_time'; groupId: string; weekday: number; time: string; moveFromWeekday?: number; addSlot?: boolean; label: string }
  | { type: 'add_student'; name: string; groupId?: string; grade?: string; notes?: string; parentPhone?: string; school?: string; curriculumType?: string; label: string }
  | { type: 'add_group'; name: string; grade?: string; groupType?: 'online' | 'offline'; days: number[]; time: string; sessionCount?: number; price?: number; label: string }
  | { type: 'update_student'; studentId: string; name?: string; grade?: string; notes?: string; level?: string; certificateName?: string; school?: string; curriculumType?: string; parentPhone?: string; scheduleRecurrence?: 'weekly'|'biweekly_a'|'biweekly_b'; extraGroupIds?: string[]; label: string }
  | { type: 'move_student'; studentId: string; groupId: string; label: string }
  | { type: 'archive_student'; studentId: string; label: string }
  | { type: 'delete_student'; studentId: string; label: string }
  | { type: 'update_group'; groupId: string; name?: string; price?: number; pricePerSession?: number; sessionCount?: number; grade?: string; groupType?: 'online'|'offline'; durationMinutes?: number; color?: string; scheduleRecurrence?: 'weekly'|'biweekly_a'|'biweekly_b'; removeWeekday?: number; label: string }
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
  | { type: 'add_inspiration'; text: string; label: string }
  | { type: 'set_auto_sync'; enabled: boolean; label: string }
  | { type: 'add_task'; text: string; kind: BoodyTaskKind; dueDate?: string; label: string }
  | { type: 'cancel_task' | 'complete_task'; taskId: string; label: string }
  | { type: 'duplicate_set' | 'archive_set'; setId: string; label: string }
  | { type: 'create_homework'; setId: string; groupId?: string; studentIds?: string[]; title?: string; dueDate?: string; label: string }
  | { type: 'open_dictation_practice'; setId: string; label: string }
  | { type: 'speak_briefing'; label: string }
  | ({ type: 'app_command'; op: string; label: string } & Record<string, any>);
export const ALL_ACTION_TYPES = ['navigate','open_student','open_group','open_modal','unarchive_student','unarchive_group','add_todo','cancel_lesson','add_lesson','record_payment','reschedule_lesson','change_group_time','add_student','add_group','update_student','move_student','archive_student','delete_student','update_group','archive_group','delete_group','delete_lesson','complete_lesson','toggle_todo','delete_todo','add_finance','set_appearance','refresh_data','sync_now','backup_now','export_backup','mark_notifications_read','restore_item','delete_set','duplicate_group','add_certificate','add_school_note','advance_payment','exempt_lesson','update_payment_plan','open_lesson','add_finance_account','remember','forget','save_lesson_report','portal_link','add_set_words','update_set_word','delete_set_word','update_set','fetch_grain_recordings','update_todo','add_finance_category','add_finance_recurring','delete_finance_recurring','add_finance_installment','delete_finance_installment','delete_finance_transaction','update_finance_account','delete_certificate','update_school_note','delete_school_note','mark_notification_read','clear_notifications','rebuild_notifications','verify_backup','start_lesson_timer','lesson_timer','add_inspiration','set_auto_sync','add_task','cancel_task','complete_task','duplicate_set','archive_set','create_homework','open_dictation_practice','speak_briefing','app_command'] as const;
export type DraftKind = 'lesson_plan' | 'parent_report' | 'parent_message' | 'homework_followup';
export interface AssistantDraft { kind: DraftKind; title: string; text: string }
export interface AssistantReply { reply: string; thinking?: string; action?: AssistantAction | null; actions?: AssistantAction[]; draft?: AssistantDraft | null; followUps?: string[] }
export type MemoryKind = 'preference' | 'decision' | 'followup' | 'correction' | 'fact';
export interface MemoryEntry { text: string; at: number; kind?: MemoryKind }
export interface ActionLogEntry { at: number; label: string; type: string; undo?: { post?: any; kind: 'delete_todo' | 'delete_set' | 'cancel_task' | 'delete_lesson' | 'delete_student' | 'delete_group' | 'restore_lesson' | 'restore_student' | 'restore_group' | 'restore_set' | 'restore_set_item' | 'unarchive_student' | 'unarchive_group' | 'restore_group_slots'; id: string; prev?: any } }

const TABS = ['home', 'schedule', 'students', 'parentPortal', 'payments', 'reports', 'settings', 'worship', 'freeTime', 'certificates', 'schoolSchedule', 'hod', 'lernstudio', 'grainRecordings', 'history'];
export const TAB_LABELS_AR: Record<string,string> = {home:'الرئيسية',schedule:'الجدول',students:'الطلاب',parentPortal:'بوابة أولياء الأمور',payments:'المالية',reports:'التقارير',settings:'الإعدادات',worship:'العبادة',freeTime:'الأوقات الفاضية',certificates:'الشهادات',schoolSchedule:'جدول المدرسة',hod:'الإشراف',lernstudio:'مجموعات التعلم',grainRecordings:'التسجيلات',history:'السجل'};
const TAB_ALIASES: Record<string,string> = {finance:'payments',dashboard:'home',portal:'parentPortal',parent_portal:'parentPortal',recordings:'grainRecordings',grain:'grainRecordings',school:'schoolSchedule',free_time:'freeTime',freetime:'freeTime',sessions:'history',assistant:'home'};
export const normalizeTab = (tab:any) => { const raw=String(tab||'').trim(); const hit=TABS.find(t=>t.toLowerCase()===raw.toLowerCase()); return hit || TAB_ALIASES[raw.toLowerCase()] || null; };
// TAB_SUBS/SUB_LABELS_AR moved to ./tabSubs (see there); re-exported so
// existing aiAssistant importers keep working unchanged.
import { TAB_SUBS, SUB_LABELS_AR } from './tabSubs';
export { TAB_SUBS, SUB_LABELS_AR };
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
export function normalizeGrade(g:any){ const t=String(g||'').trim(); if(!t)return undefined; const n=norm(arabicDigits(t));
  // Round-13: Egyptian stage grades («تانية ثانوي» = Grade 11,
  // «تالتة إعدادي» = 9, «خامسة ابتدائي» = 5) — the import parser
  // knew them, Boody's copy did not, so the grade vanished and
  // the phrase polluted the new student's name. Contradictions
  // («سادسة ثانوي») stay no grade, never Grade 15.
  const ORD:Record<string,number>={'الاول':1,'اول':1,'اولي':1,'الاولي':1,'الثاني':2,'ثاني':2,'تانيه':2,'التانيه':2,'الثالث':3,'ثالث':3,'تالته':3,'التالته':3,'الرابع':4,'رابع':4,'رابعه':4,'الخامس':5,'خامس':5,'خامسه':5,'السادس':6,'سادس':6,'سادسه':6,'ساته':6,'السابع':7,'سابع':7,'سابعه':7,'سبعه':7,'الثامن':8,'ثامن':8,'تامنه':8,'تمانيه':8,'التاسع':9,'تاسع':9,'تاسعه':9,'تسعه':9,'العاشر':10,'عاشر':10,'عاشره':10,'عشره':10,'الحادي عشر':11,'الثاني عشر':12,'اربعه':4,'خمسه':5,'سته':6};
  const stage=/ثانوي/.test(n)?9:/اعدادي/.test(n)?6:/ابتدائي/.test(n)?0:null;
  if(stage!==null){
    const max=stage===0?6:3;
    const bare=n.replace(/^(?:الصف|صف)\s+/,'').replace(/\s+(?:ال)?(?:ثانوي|اعدادي|ابتدائي)$/,'').trim();
    const num=/^\d{1,2}$/.test(bare)?Number(bare):ORD[bare];
    if(num===undefined)return undefined;
    if(num>=1&&num<=max)return `Grade ${stage+num}`;
    if(num>6&&num>=stage+1&&num<=stage+max)return `Grade ${num}`;
    return undefined;
  }
  const m=n.match(/^(?:grade|جريد|صف|الصف|سنه)?\s*(\d{1,2})$/i); if(m){ const num=Number(m[1]); return num>=1&&num<=12?`Grade ${num}`:undefined; }
  const bare=n.replace(/^(?:الصف|صف|سنه)\s+/,'').trim(); // round-14: «سنة خامسة»
  return ORD[bare]?`Grade ${ORD[bare]}`:undefined; }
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
const MUTATION_VERBS=/نبدا حصه|ابدا حصه|حصه سريعه|ضيف|اضف|اضيف|اضافه|دخل|ضم|انشئ|انشاء|سجل|غير|انقل|حرك|الغ|اجل|احذف|امسح|شيل|زود|حط|ارشف|عدل|زامن|نسخه|ثيم|لغه|كمل|خلص|اعمل|نفذ|شهاده|ملاحظه|اعف|قدم|كرر|استرجع|علم|احفظ|بدل|خلي|تقرير|حضور|غياب|غاب|حضر|شرحنا|الواجب|رابط|لينك|بوابه|واتساب|كلمه|سيت|تسجيلات|هات|جيب|اسحب|ابعت|انسخ|اوقف|جدد|ادمج|مؤقت|تايمر|قسط|اقساط|متكرر|تصنيف|اشعارات|الهام|تابع|راقب|فكرني|تحقق|شغل|اقفل|add|create|enroll|register|delete|cancel|change|move/;
const POLITE_VERB=/^(الغي|امسح|احذف|ضيف|سجل|غير|شيل|ابعت|جيب|افتح|تلغي|تضيف|تسجل|تغير|تمسح|تحذف|تشيل|تبعت|تجيب|تفتح|تحفظ|تاجل|تكمل|تبدل|تزود|تعمل|تخلي|تنقل|تعدل|تارشف|تجدد|توقف|تنسخ|تدمج|تدخل|تضم|تنشئ|تحرك|تخلص|تزامن|تكرر|تسترجع|تعفي|تقدم|تعلم|تحضر|تروح|تسمعني|تقول|تشغل)/;
/** Polite command («ممكن تلغي…؟» / «تقدر تضيف…؟» / «عايزك تسجل…»)
 * is a command wearing a question mark, never a question-only ask.
 * «ممكن أعرف مين دفع؟» stays a question (أعرف is not a mutation verb). */
export const isPoliteCommand=(q:string)=>{
  const t=norm(q).trim().replace(/^هل\s+/,'');
  const m=t.match(/^(ممكن|تقدر|تقدري|عايزك|عاوزك|لو سمحت|لو تكرمت|من فضلك|بعد اذنك|معلش|ياريت|يا ريت|ينفع|محتاجك|محتاجاك)\s+(\S+)/);
  if(!m)return false;
  if(/^(تقول|تعرف)/.test(m[2]))return false; // «لو تكرمت تقولي…» asks, not commands (round-12)
  if(POLITE_VERB.test(m[2]))return true;
  // Polite wrapper + IMPERATIVE («لو سمحت اعمل/أجل/احجز/ابدأ…» /
  // «بعد إذنك الغي…») is the same command — it used to read as a
  // hypothetical «لو…» question and die locally and in the model
  // validator (round-11). «ممكن/تقدر/عايزك اعمل» stays unclaimed.
  return /^(لو سمحت|لو تكرمت|من فضلك|بعد اذنك|معلش|ياريت|يا ريت)$/.test(m[1])
    &&/^(ابدا|نبدا|احجز|اعمل|اجل|قدم|خلي|بدل|غير|انقل|حرك|كرر|استرجع|اعف|زود|حط|دخل|ضم|انشئ|كمل|خلص|ارشف|جدد|ادمج|اوقف|وقف|زامن|احفظ|اكتب|اسحب|نزل|حدث|علم|كنسل|روح|وديني|خدني|وريني|هات|جيب|انسخ|افتح|الغي|امسح|احذف|ضيف|اضف|اضيف|سجل|شيل|ابعت)/.test(m[2]);
};
export const isMutationRequest=(q:string)=>{
  if(isPoliteCommand(q))return true;
  const t=norm(q);
  // A question is not a command: «مين اللي دفع؟» / «كام المستحق؟» never
  // count as mutation even though they carry دفع/فلوس words.
  if(isQuestionRequest(q)&&!/^(ضيف|اضف|سجل|غير|الغ|احذف|امسح|شيل|ارشف|انقل|احفظ|اعمل|زامن|هات|ابعت|انسخ)/.test(t.trim()))return false;
  return MUTATION_VERBS.test(t)||/(^|\s)دفع(ت|ها|ه)?(\s|$)/.test(t);
};
// Egyptian questions often carry NO question mark and the interrogative
// is not first («مظهرتش ليه في الكالندر» / «ميعادها إمتى» / «في جودي
// محمود عارفها» — 2026-12-20 screenshot: all three became navigation).
export const hasInterrogative=(q:string)=>{
  // «حصة سريعة ليه بكرة» / «ابعت ليه الرابط»: ليه = for him, not why.
  const t=norm(q).replace(/(حصه|سريعه|ابعت|اعمل|احجز|ضيف|سجل|هات|جيب|قول|كلم)\s+ليه(?=\s|$|[؟?،,.])/g,'$1 له');
  return /(^|\s)(ليه|امتي|امتى|فين|ازاي|ازاى|كام|مين|ايه|إيه|هل|عارفها|عارفه|عارفهم|تعرفها|تعرفه|ميعادها|ميعاده|موعدها|موعدة|ظهرت|مظهرتش|مش باينه|مش باينة|مش ظاهره|مش ظاهرة)(\s|$|[؟?،,.])/.test(t)
  // «دفعت ولا لا / خلصت ولا لسه / اتسلم ولا لا» and hypothetical
  // «لو لغيت حصة جودي» are questions, never execution cards.
    ||/ولا (لا|لسه|لسا)(\s|$|[؟?])/.test(t)||/^لو\s/.test(t.trim());
};
export const isQuestionRequest=(q:string)=>/[؟?]\s*$/.test(String(q||'').trim())||/^(مين|من|ايه|إيه|كام|امتى|فين|ليه|ازاي|هل|عندي ايه|عندك|ها\s|طب\s)/.test(norm(q).trim())||hasInterrogative(q);
export const isExplicitOpenRequest=(q:string)=>/(^|\s)(افتح|افتحلي|روح|وديني|خدني|وريني)(\s|$)|\b(open|go to|show)\b/.test(norm(q));
/** Negation gate (cross-review): «مش عايز أغير…» / «بلاش» / «اوعى» /
 * «متجددش» is a refusal, never a command — every local branch and the
 * model-action validator share this. */
export const isNegatedRequest=(q:string)=>{
  // Round-31: «ما غابتش امبارح حضرت النهاردة» is an attendance
  // STATEMENT, not a refusal — the ما…ش past negation of an
  // attendance verb must not trip the refusal gate.
  const t=norm(q).trim()
    .replace(/(^|\s)(ما\s+)?(غابتش|غابش|حضرتش|حضرش|اتاخرتش|اتاخرش|تاخرتش|جتش|جاش|دخلتش|دخلش|جاتش|اتعملش)(\s|$)/g,' ')
    .replace(/\s{2,}/g,' ').trim();
  // Negation + bare-imperative alternative («مش عايز ألغي حصة جودي
  // محمود أجل حصة عمر لبكرة» / «بدل ما تلغي… أجل…») commands the
  // alternative clause — round-11: it read as a full refusal.
  if(negationAlternative(q))return false;
  // Subordinate «مش عايز» clause + a later imperative main clause is
  // a command, not a refusal: «مش عايز أتأخر، الغي حصة جودي» /
  // «الطالب مش عايز يحضر، سجل غيابه» / «مش عايزك تنسى تبعت الرابط».
  // Direct negation of a mutation verb («مش عايز ألغي…» /
  // «مش عايزك تجيب…») stays a refusal even with a later clause.
  const clauses=t.split(/[،,.؛;]+|\s+(?:بس|لكن|انما)\s+/).map(s=>s.trim()).filter(Boolean);
  const laterImperative=clauses.slice(1).some(c=>IMPERATIVE_START.test(c.replace(/^و/,''))||/^(عايزين|عايز|عاوز)\s+(نبدا|ابدا|نعمل|اعمل|نضيف|اضيف|نسجل|سجل|اجل|قدم|خلي|الغي|نلغي)/.test(c));
  // No-comma alternative: «متتلغيش حصتها أجلها لبكرة» / «اوعى تلغي
  // حصتها قدمها» — the negated verb is refused, the later imperative
  // is the command (round-2 probe: whole thing read as a refusal).
  if(/(^|\s)(مت[\u0600-\u06FF]{2,}ش|ما\s+[\u0600-\u06FF]{2,}ش|بلاش|اوعي|اوعاك|مش عايز|مش عاوز)/.test(t)
    &&/\s(اجلها|اجله|قدمها|قدمه|خليها|خليه|اعملها|اعمله)(\s|$)/.test(t))return false;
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
    // Fresh refusal forms (round-11, ungated before — model actions
    // were not stripped): «مش لازم/مش ضروري/مش محتاج تلغي…»,
    // «حاسب تلغي…», «مش هتلغي/مش هنلغي…».
    || /(^|\s)(مش لازم|مش ضروري|مش محتاج|حاسبك|حاسب)\s+(تلغي|تغير|تضيف|تمسح|تحذف|تشيل|تبعت|تجيب|تفتح|تروح|تسجل|تنقل|تعدل|تارشف|تجدد|توقف|تخلي|تعمل|تحفظ|تاجل|تكمل|تبدل|تزود|تحرك|تدخل|تضم|تنشئ|تزامن|تنسخ|تدمج|تكرر|تسترجع|تعفي|تقدم|تعلم|تحضر|تخلص|الغي|اضيف|امسح|اعمل|اجل|افتح|ابعت|سجل|غير|شيل|ارشف|جدد|اوقف|انقل|عدل|احفظ|احجز|ابدا)(\s|$)/.test(t)
    || /(^|\s)مش ه(ت|ن|ا)?(ضيف|لغي|غير|مسح|حذف|بعت|عمل|نفذ|سجل|نقل|عدل|ارشف|جدد|وقف|شيل|حرك|بدل|كمل|خلص|فتح|روح|حجز|بدا)(\s|$)/.test(t)
    || /(^|\s)لا\s+(تلغي|تغير|تضيف|تمسح|تحذف|تشيل|تبعت|تجيب|تفتح|تروح|تسجل|تنقل|تعدل|تارشف|تجدد|توقف|تخلي|تعمل|تحفظ|تاجل|تكمل|تبدل|تزود|تحرك|تدخل|تضم|تنشئ|تزامن|تنسخ|تدمج|تكرر|تسترجع|تعفي|تقدم|تعلم|تحضر|تخلص)(\s|$)/.test(t)
    // Round-12 refusals: «ممنوع/حرام عليك/انسى إنك تلغي…» and
    // «سيب/خلي حصة X زي ما هي» fell through with no refusal reply.
    || /(^|\s)(ممنوع|حرام عليك|انسي انك|انسي ان)\s+(تلغي|تغير|تضيف|تمسح|تحذف|تشيل|تبعت|تجيب|تفتح|تسجل|تنقل|تعدل|تارشف|تجدد|توقف|تخلي|تعمل|تحفظ|تاجل|الغي|امسح|احذف|اعمل|اجل|افتح|ابعت|سجل|غير|شيل|ارشف|جدد|اوقف|انقل|عدل|احفظ|احجز|ابدا)(\s|$)/.test(t)
    || /(^|\s)(سيب|سيبه|سيبها|خلي|خليه|خليها)(\s|$)[^،,.؛;]*زي ما (هي|هو)(\s|$|[،,.؟?])/.test(t)
    || /(^|\s)مت[\u0600-\u06FF]{2,}ش(\s|$|[،,.؟?])/.test(t)
    || /(^|\s)ما\s+[\u0600-\u06FF]{2,}ش(\s|$)/.test(t);
};
const IMPERATIVE_START=/^(ابدا|نبدا|ضيف|اضف|اضيف|سجل|غير|الغ|الغي|احذف|امسح|شيل|ارشف|انقل|احفظ|اعمل|زامن|هات|جيب|ابعت|انسخ|افتح|روح|وديني|خدني|وريني|اوقف|وقف|جدد|ادمج|خلي|عدل|اكتب|حضر|اسحب|نزل|حدث|كرر|استرجع|اعف|قدم|زود|حط|دخل|ضم|انشئ|كمل|خلص|اجل|حرك|بدل)/;
/** Negation + alternative clause with NO comma/بس (round-11):
 * «مش عايز ألغي حصة جودي محمود أجل حصة عمر لبكرة»,
 * «متتلغيش حصة جودي أجل حصة عمر», «لا تلغي حصة جودي أجلها»,
 * «بدل ما تلغي حصة جودي أجل حصة عمر» and imperative-first
 * «أجل حصة عمر لبكرة بدل ما تلغي حصة جودي». Returns the negated
 * head (history/pronoun context only) and the alternative clause
 * (the ONLY clause that may execute, so its target is scoped).
 * «ولا أجل» (nor) and «حصة غير جودي» (other than) never split. */
export function negationAlternative(q:string):{head:string;alt:string}|null{
  const tokens=String(q||'').trim().split(/\s+/).filter(Boolean);
  if(tokens.length<4)return null;
  const nt=tokens.map(w=>norm(w).replace(/[،,.؛;؟?]+$/,''));
  const ALT=/^(ابدا|نبدا|ضيف|اضف|اضيف|سجل|الغ|الغي|احذف|امسح|شيل|ارشف|انقل|احفظ|اعمل|زامن|هات|جيب|ابعت|انسخ|افتح|وديني|خدني|وريني|اوقف|وقف|جدد|ادمج|عدل|اكتب|اسحب|نزل|حدث|كرر|استرجع|اعف|زود|دخل|ضم|انشئ|كمل|خلص|اجل|حرك|احجز|كنسل|علم|اجلها|اجله|قدمها|قدمه|خليها|خليه|اعملها|اعمله|الغيها|الغيه|اعفيها|اعفيه|اعفيهم|ابعتله|ابعتلها|احجزله|احجزلها|ارشفها|ارشفه|احذفها|احذفه|امسحها|امسحه|شيلها|شيله)$/; // round-25 أرشفها
  // غير/بدل/قدم/خلي/حط/روح also read as noun/adjective («حصة غير
  // جودي») — as an alternative verb they need an object noun next.
  const WEAK=/^(غير|بدل|قدم|خلي|حط|روح|حضر)$/;
  const OBJECT=/^(حصه|حصتها|حصته|الحصه|طالب|طالبه|الطالب|جروب|الجروب|مجموعه|المجموعه|رابط|الرابط|لينك|اللينك|غياب|حضور|ميعاد|الميعاد|موعد|الموعد|صفحه|الصفحه|تقرير|التقرير|واجب|الواجب|ملف|الملف|اسم|تسجيلات|شهاده|ملاحظه)$/;
  const isAltAt=(j:number)=>j<tokens.length-1
    &&(ALT.test(nt[j])||(WEAK.test(nt[j])&&OBJECT.test(nt[j+1]||'')))
    &&!/^(ولا|ما|مش|لا|بلاش|عشان|بس|لكن)$/.test(nt[j-1]||'')
    &&!/^(ولا|مش|لا|عشان)$/.test(nt[j+1]||''); // round-25 «أرشفها بس» = archive only
  // Imperative-first «أجل حصة عمر لبكرة بدل ما تلغي حصة جودي»:
  // execute only the clause before بدل ما.
  const badal=nt.findIndex((w,i)=>w==='بدل'&&nt[i+1]==='ما'&&!!nt[i+2]);
  if(badal>1&&(ALT.test(nt[0])||WEAK.test(nt[0])))
    return {head:tokens.slice(badal).join(' '),alt:tokens.slice(0,badal).join(' ')};
  // Negated head at (or near) the start; negVerb = its verb index.
  let negVerb=-1;
  for(let i=0;i<=2&&i<nt.length;i++){
    if(nt[i]==='مش'&&/^(عايز|عاوز|عايزك|عاوزك|لازم|ضروري|محتاج)$/.test(nt[i+1]||'')&&nt[i+2]){negVerb=i+2;break;}
    if(nt[i]==='مش'&&/^ه(ت|ن|ا)?(ضيف|لغي|غير|مسح|حذف|بعت|عمل|نفذ|سجل|نقل|عدل|ارشف|جدد|وقف|شيل|حرك|بدل|كمل|خلص|فتح|روح|حجز|بدا)$/.test(nt[i+1]||'')){negVerb=i+1;break;}
    if(/^(بلاش|اوعي|اوعاك|اوعيك|اياك|حاسبك|حاسب)$/.test(nt[i])&&nt[i+1]){negVerb=i+1;break;}
    if(nt[i]==='لا'&&POLITE_VERB.test(nt[i+1]||'')){negVerb=i+1;break;}
    if(/^مت[\u0600-\u06FF]{2,}ش$/.test(nt[i])){negVerb=i;break;}
    if(nt[i]==='ما'&&/^[\u0600-\u06FF]{2,}ش$/.test(nt[i+1]||'')){negVerb=i+1;break;}
    if(nt[i]==='بدل'&&nt[i+1]==='ما'&&nt[i+2]){negVerb=i+2;break;}
  }
  if(negVerb<0)return null;
  // At least one object token between the negated verb and the
  // alternative imperative; the alternative needs a tail token.
  for(let j=negVerb+2;j<tokens.length-1;j++)
    if(isAltAt(j))return {head:tokens.slice(0,j).join(' '),alt:tokens.slice(j).join(' ')};
  // Round-25: «مش عايز أجل حصة عمر عايز ألغيها» — the alternative
  // is a عايز + pronoun-verb tail at the very end.
  for(let j=negVerb+2;j<tokens.length-1;j++)
    if(/^(عايز|عاوز)$/.test(nt[j])&&ALT.test(nt[j+1]||''))
      return {head:tokens.slice(0,j).join(' '),alt:tokens.slice(j).join(' ')};
  // Round-26: bare pronoun verb at the very end («بلاش تأرشف
  // جودي محمود احذفها») — no tail token after it.
  const last=tokens.length-1;
  if(last>=negVerb+2&&/^(احذفها|احذفه|امسحها|امسحه|شيلها|شيله|ارشفها|ارشفه|الغيها|الغيه|اجلها|اجله)$/.test(nt[last]))
    return {head:tokens.slice(0,last).join(' '),alt:tokens[last]};
  return null;
}
/** A question («هل ألغي حصة؟») asks, it does not command: mutating
 * actions are stripped unless the request itself starts imperative. */
export const isQuestionOnlyRequest=(q:string)=>{
  // «ممكن تقولي ميعادها؟» asks for information — تقول/تعرف after a
  // polite wrapper is a question, not a mutation command, so model
  // actions for it stay stripped (team 16).
  if(/^(?:هل\s+)?(?:ممكن|تقدر|تقدري|لو سمحت|من فضلك|بعد اذنك|معلش)\s+(?:تقول|تقولي|تعرف|تعرفي|تقوللي)\s/.test(norm(q).trim())
    &&hasInterrogative(q))return true;
  if(isPoliteCommand(q))return false;
  const t=norm(q).trim().replace(/^ها\s+/,'').replace(/^طب\s+/,'');
  // «ألغي حصة جودي ولا لا؟» asks for a decision — it must not card
  // the cancel just because it starts with the imperative (round-2).
  if(/ولا (لا|لسه|لسا)(\s|$|[؟?])/.test(t))return true;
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
const live = (x: any) => !!x && !isDeletedRecord(x); // round-34: deleted:'false' live, 'true'/isDeleted/محذوف gone
// CROSS A: production records carry status:'archived', not an
// `archived` boolean — every archived guard below was dead on real
// data (the team12 test fabricated archived:true).
const isArchivedRec = (x: any) => isArchivedRecord(x); // round-34: archived:'true'/' Archived '/مؤرشف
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
  // Round-28: dirty ' Biweekly_B ' read as weekly (every week).
  recurrence = typeof recurrence === 'string' ? recurrence.trim().toLowerCase() : recurrence;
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
// Round-29 (lead 1): group recurrence/days had NO Boody field at
// all — «خلي مجموعة X كل أسبوعين» and «زود يوم الاثنين لمجموعة X»
// were dead. Recurrence rides update_group / update_group_full
// (both dangerous = confirmation card, never silent), add-day
// rides change_group_time{addSlot:true} (no moveFrom = the old
// slots stay), remove-day rides update_group{removeWeekday}.
export const normRecurrence = (v: any): 'weekly' | 'biweekly_a' | 'biweekly_b' => {
  const r = typeof v === 'string' ? v.trim().toLowerCase() : '';
  return r === 'biweekly_a' || r === 'biweekly_b' ? r : 'weekly';
};
export const recurrenceLabelAr = (v: any): string =>
  normRecurrence(v) === 'biweekly_a' ? 'كل أسبوعين (أسبوع أ)'
    : normRecurrence(v) === 'biweekly_b' ? 'كل أسبوعين (أسبوع ب)' : 'كل أسبوع';
/** The biweekly parity that CONTAINS a date (same Monday anchor
 * as isMatchingWeek) — anchoring a new biweekly rhythm to the
 * group's next lesson means that lesson never moves/disappears. */
export const biweeklyForDate = (date: string): 'biweekly_a' | 'biweekly_b' =>
  isMatchingWeek('biweekly_a', date) ? 'biweekly_a' : 'biweekly_b';
/** Recurrence Abdo actually said; LAST phrase wins so the
 * alternative in «متخليش…كل أسبوعين خليها كل أسبوع» governs. */
export const saidRecurrence = (q: string):
  'weekly' | 'biweekly' | 'biweekly_a' | 'biweekly_b' | null => {
  const t = norm(arabicDigits(String(q || '')));
  const hits: { at: number; v: 'weekly' | 'biweekly' | 'biweekly_a' | 'biweekly_b' }[] = [];
  const scan = (re: RegExp, v: typeof hits[number]['v']) => {
    for (const m of t.matchAll(re)) hits.push({ at: m.index || 0, v });
  };
  scan(/اسبوع\s*(?:ا|a)(?![\u0600-\u06FFa-z])|biweekly[_\s-]*a\b|week\s*a\b/g, 'biweekly_a');
  scan(/اسبوع\s*(?:ب|b)(?![\u0600-\u06FFa-z])|biweekly[_\s-]*b\b|week\s*b\b/g, 'biweekly_b');
  scan(/كل\s+اسبوعين|اسبوع\s+واسبوع|اسبوع\s+ايوه\s+واسبوع\s+لا|مره\s+كل\s+اسبوعين|biweekly/g, 'biweekly');
  scan(/كل\s+اسبوع(?!ين)|اسبوعيه|اسبوعي(?!ن)|weekly/g, 'weekly');
  // «أسبوع أ» also matches the bare weekly scan at the same spot;
  // the explicit parity at that position wins.
  hits.sort((a, b) => a.at - b.at
    || (a.v === 'weekly' ? -1 : 1) - (b.v === 'weekly' ? -1 : 1));
  return hits.length ? hits[hits.length - 1].v : null;
};
/** Next upcoming lesson date of a group (the biweekly anchor). */
export const groupAnchorLesson = (snapshot: any, gr: any): any =>
  (snapshot?.upcomingLessons || [])
    .filter((l: any) => l && !['completed', 'cancelled'].includes(l.status)
      && (l.groupId === gr?.id || l.group === gr?.name)
      && (!snapshot.today || l.date > snapshot.today
        || (l.date === snapshot.today && (!snapshot.now || l.time >= String(snapshot.now).slice(11, 16)))))
    .sort((a: any, b: any) => (a.date + a.time).localeCompare(b.date + b.time))[0] || null;
/** The recurrence value a said phrase grounds for THIS group, or
 * null when it would invent/flip parity: generic «كل أسبوعين»
 * keeps an existing biweekly parity, else anchors to the next
 * lesson; with no next lesson there is nothing honest to anchor
 * to, so the caller asks أ ولا ب instead of guessing. */
export const groundedRecurrence = (q: string, snapshot: any, gr: any):
  'weekly' | 'biweekly_a' | 'biweekly_b' | null => {
  const said = saidRecurrence(q);
  if (!said || !gr) return null;
  if (said === 'weekly') return 'weekly';
  if (said === 'biweekly_a' || said === 'biweekly_b') return said;
  const cur = normRecurrence(gr.scheduleRecurrence);
  if (cur !== 'weekly') return cur;
  const anchor = groupAnchorLesson(snapshot, gr);
  return anchor ? biweeklyForDate(anchor.date) : null;
};
// Round-30 lead 1: student-level recurrence («عمر لوحده كل
// أسبوعين») had no field at all — the R29 clarify answer was
// dead and a sole member flipped the GROUP. Same anchoring as
// the group: generic biweekly keeps his own parity, else
// anchors to his next lesson, never flips silently.
export const studentAnchorLesson = (snapshot: any, student: any): any =>
  groupAnchorLesson(snapshot, (snapshot?.groups || []).find((g: any) => g.name === student?.group) || { id: '__none__' });
export const groundedStudentRecurrence = (q: string, snapshot: any, student: any):
  'weekly' | 'biweekly_a' | 'biweekly_b' | null => {
  const said = saidRecurrence(q);
  if (!said || !student) return null;
  if (said === 'weekly') return 'weekly';
  if (said === 'biweekly_a' || said === 'biweekly_b') return said;
  const cur = student.scheduleRecurrence ? normRecurrence(student.scheduleRecurrence) : 'weekly';
  if (cur !== 'weekly') return cur;
  const anchor = studentAnchorLesson(snapshot, student);
  return anchor ? biweeklyForDate(anchor.date) : null;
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
  z.object({ type: z.literal('add_lesson'), ...zGroupRef, date: zDate, time: zTime, durationMinutes: z.number().int().min(15).max(240).optional(), price: zPrice.optional(), label: zLabel }),
  z.object({ type: z.literal('record_payment'), paymentId: zId, amount: zMoney, method: z.enum(['cash', 'vodafone_cash', 'instapay', 'bank_transfer', 'paypal']).optional(), label: zLabel }),
  z.object({ type: z.literal('reschedule_lesson'), lessonId: zId, date: zDate, time: zTime, durationMinutes: z.number().int().min(15).max(240).optional(), label: zLabel }),
  z.object({ type: z.literal('change_group_time'), ...zGroupRef, weekday: zWeekday, time: zTime, moveFromWeekday: zWeekday.optional(), addSlot: z.boolean().optional(), label: zLabel }),
  z.object({ type: z.literal('add_student'), name: zName, ...zGroupRef, grade: zGrade.optional(), notes: zText.optional(), parentPhone: z.string().max(30).optional(), school: z.string().trim().max(120).optional(), curriculumType: z.string().trim().max(120).optional(), label: zLabel }),
  z.object({ type: z.literal('add_group'), name: zName, grade: zGrade.optional(), groupType: z.enum(['online', 'offline']).optional(), days: z.array(zWeekday).min(1).max(7), time: zTime, sessionCount: zSessionCount.optional(), price: zPrice.optional(), label: zLabel }),
  z.object({ type: z.literal('update_student'), studentId: zId, name: z.string().max(200).optional(), grade: zGrade.optional(), notes: zText.optional(), level: z.string().max(10).optional(), certificateName: z.string().max(200).optional(), school: z.string().trim().max(120).optional(), curriculumType: z.string().trim().max(120).optional(), parentPhone: z.string().max(30).optional(), scheduleRecurrence: z.enum(['weekly','biweekly_a','biweekly_b']).optional(), extraGroupIds: z.array(zId).max(10).optional(), label: zLabel }),
  z.object({ type: z.literal('move_student'), studentId: zId, ...zGroupRef, label: zLabel }),
  z.object({ type: z.literal('archive_student'), studentId: zId, label: zLabel }),
  z.object({ type: z.literal('delete_student'), studentId: zId, label: zLabel }),
  z.object({ type: z.literal('update_group'), ...zGroupRef, name: z.string().max(200).optional(), price: zPrice.optional(), pricePerSession: zPrice.optional(), sessionCount: zSessionCount.optional(), grade: zGrade.optional(), groupType: z.enum(['online','offline']).optional(), durationMinutes: z.number().int().min(15).max(240).optional(), color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(), scheduleRecurrence: z.enum(['weekly','biweekly_a','biweekly_b']).optional(), removeWeekday: zWeekday.optional(), label: zLabel }),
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
  z.object({ type: z.literal('add_inspiration'), text: zName, label: zLabel }),
  z.object({ type: z.literal('set_auto_sync'), enabled: z.boolean(), label: zLabel }),
  z.object({ type: z.literal('add_task'), text: zName, kind: z.enum(['follow', 'remind', 'watch', 'think']), dueDate: zDate.optional(), label: zLabel }),
  z.object({ type: z.enum(['cancel_task', 'complete_task']), taskId: zId, label: zLabel }),
  z.object({ type: z.enum(['duplicate_set', 'archive_set']), setId: zId, label: zLabel }),
  z.object({ type: z.literal('create_homework'), setId: zId, ...zGroupRef, studentIds: z.array(zId).max(200).optional(), title: z.string().max(300).optional(), dueDate: zDate.optional(), label: zLabel }),
  z.object({ type: z.literal('open_dictation_practice'), setId: zId, label: zLabel }),
  z.object({ type: z.literal('speak_briefing'), label: zLabel }),
  z.object({ type: z.literal('app_command'), op: z.enum(PARITY_OPS), label: zLabel,
    groupId: zId.optional(), studentId: zId.optional(), studentIds: z.array(zId).max(60).optional(),
    exceptStudentIds: z.array(zId).max(60).optional(), setId: zId.optional(), assignmentId: zId.optional(),
    recordId: zId.optional(), lessonId: zId.optional(), transactionId: zId.optional(), accountId: zId.optional(),
    categoryId: zId.optional(), recurringId: zId.optional(), installmentId: zId.optional(), certificateId: zId.optional(),
    notificationId: z.union([zId, z.number().int()]).optional(), messageId: zId.optional(), complaintId: zId.optional(), planId: zId.optional(),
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
    displayMethod: z.string().max(40).optional(), source: z.string().max(40).optional(), active: z.boolean().optional(),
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
    homeworkGrade: z.number().min(0).max(100).optional(), homeworkDone: z.union([z.boolean(), z.literal('partial')]).optional(), // R46 نص الواجب
    preset: z.string().max(80).optional(), scheduleRecurrence: z.enum(['weekly','biweekly_a','biweekly_b']).optional(),
    weekday: zWeekday.optional(), addSlot: z.boolean().optional(), removeWeekday: zWeekday.optional() }),
]);
const boodyDraftSchema = z.object({ kind: z.enum(['lesson_plan', 'parent_report', 'parent_message', 'homework_followup']), title: z.string().max(500).optional(), text: z.string().trim().min(1).max(20000) });
const boodyFollowUpsSchema = z.array(z.string().max(500)).max(10);
export const arabicDigits=(t:string)=>String(t||'').replace(/[٠-٩]/g,d=>String('٠١٢٣٤٥٦٧٨٩'.indexOf(d))).replace(/[۰-۹]/g,d=>String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)));
/** Round-13: Arabic-Indic digits, dashed grouping (011-1234-5678)
 * and the 0020 prefix leaked through the ASCII-only patterns —
 * scan digit runs in any digit script and scrub only runs that
 * really are phone-shaped, so dates/counts survive untouched. */
export const scrubPhones = (t: string) => String(t || '')
  // Round-14: dotted/slashed/underscored/parenthesised grouping
  // («0100.123.4567», «(0100) 1234567») leaked — same phone-shape
  // gate below keeps dates/prices («25.12.2026») untouched.
  .replace(/\+?\(?[0-9٠-٩۰-۹][0-9٠-٩۰-۹\s\-._/()]{8,}[0-9٠-٩۰-۹]\)?/g, (run) => {
    const digits = arabicDigits(run).replace(/\D/g, '');
    if (/^(?:(?:0020|20)0?|0)1[0125]\d{8}$/.test(digits)
      || (run.startsWith('+') && digits.length >= 10 && digits.length <= 15))
      return '[رقم محجوب]';
    // Round-15: two numbers joined by / or - (or space-grouped
    // pairs) formed one 22-digit run that failed the shape gate
    // whole and leaked both — scrub each phone-shaped part.
    return run.replace(/\+?\(?(?:0020|20)?0?1[0125](?:[\s\-._/()]?\d){8}\)?(?!\d)/g,
      (part) => /^(?:(?:0020|20)0?|0)1[0125]\d{8}$/.test(arabicDigits(part).replace(/\D/g, ''))
        ? '[رقم محجوب]' : part);
  });
/** Portal links carry the token — scrub them anywhere text can ride
 * into a prompt, a report field or chat history. */
export const scrubPortalUrls = (t: string) => String(t || '')
  .replace(/https?:\/\/\S*(?:#\/parent\/|\/parent\/)\S*/gi, '[رابط بوابة محجوب]')
  .replace(/#\/parent\/[A-Za-z0-9_-]+/g, '[رابط بوابة محجوب]')
  .replace(/\/parent\/[A-Za-z0-9_-]{4,}/g, '[رابط بوابة محجوب]')
  // Non-portal token carriers too: ?token= / ?guest= / access_token=
  // in any URL or bare text never rides into a prompt or chat.
  .replace(/([?&](?:token|access_token|auth_token|auth|api_key|apikey|key|secret|password|guest)=)[^&\s#]+/gi, '$1[محجوب]')
  .replace(/\b(?:token|access_token|auth_token|secret)\s*[:=]\s*\S+/gi, '[محجوب]')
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
  const applyDaypart = (h: number, daypart?: string, illaFrom12 = false) => {
    // «12 إلا خمسة الضهر» is 11:55, never 23:55 — the إلا subtraction
    // crossed noon, so الضهر must not add 12 again (round-2 probe).
    if (illaFrom12 && /الضهر|الظهر/.test(daypart || '')) return h;
    // «1 إلا ربع» with NO daypart is 12:45 (noon), never 00:45 —
    // the إلا subtraction made h=0; only explicit بليل keeps 00:45.
    if (!daypart && h === 0) return 12;
    if (daypart && /الضهر|الظهر/.test(daypart)) { if (h < 12) h += 12; }
    else if (daypart && /بالليل|بليل|ليلا|في الليل|^الليل$/.test(daypart)) {
      // واحدة/اتنين/تلاتة بالليل are 01/02/03, not 13/14/15.
      if (h === 12) h = 0; else if (h > 3 && h < 12) h += 12;
    }
    else if (daypart && /مساء/.test(daypart)) { if (h === 12) h = 0; else if (h < 12) h += 12; }
    else if (daypart && !/الصبح|صباحا|الفجر/.test(daypart)) { if (h < 12) h += 12; }
    else if (daypart && h === 12) h = 0;
    return h;
  };
  // Round-2 fractions: إلا تلت (8:40), وخمسة/وعشرة, إلا خمس دقايق,
  // «9 و45 دقيقة», and daypart BEFORE the fraction («9 بليل ونص» /
  // «9 الصبح إلا ربع» used to silently drop the fraction).
  const FRAC = '(?:و\\s*نص|و\\s*ربع|و\\s*تلت|و\\s*خمسه|و\\s*عشره|و\\s*خمس\\s*(?:دقايق|دقيقه|دقائق)|و\\s*عشر\\s*(?:دقايق|دقيقه|دقائق)|الا\\s*ربع|الا\\s*تلت|الا\\s*خمسه|الا\\s*عشره|الا\\s*خمس\\s*(?:دقايق|دقيقه|دقائق)?|الا\\s*\\d{1,2}(?:\\s*(?:دقيقه|دقايق|دقائق))?|و\\s*\\d{1,2}(?:\\s*(?:دقيقه|دقايق|دقائق))?)';
  const DAYPART = '(?:بعد الضهر|بعد الظهر|الصبح|صباحا|الفجر|الضهر|الظهر|العصر|المغرب|عشيه|مساءا|مساء|بالليل|بليل|ليلا|في الليل|الليل)'; // round-19: «واحدة بعد الضهر» had no clock
  // Round-29: after a daypart, «و9 بليل» is a second clock — the
  // numeric-fraction alternative must not consume its hour.
  const FRAC_AFTER_DAY = FRAC.replace('و\\s*\\d{1,2}(?:\\s*(?:دقيقه|دقايق|دقائق))?',
    'و\\s*\\d{1,2}(?:\\s*(?:دقيقه|دقايق|دقائق))?(?!\\s*(?:بالليل|بليل|الصبح|صباحا|الفجر|الضهر|الظهر|العصر|المغرب|عشيه|مساءا|مساء|الليل)(?=\\s|$|[،,.؟?]))');
  const fracMinutes = (frac: string): { min: number; dh: number } | null => {
    const fr = frac.replace(/\s+/g, '');
    if (fr === 'ونص') return { min: 30, dh: 0 };
    if (fr === 'وربع') return { min: 15, dh: 0 };
    if (fr === 'وتلت') return { min: 20, dh: 0 };
    if (fr === 'وخمسه') return { min: 5, dh: 0 };
    if (fr === 'وعشره') return { min: 10, dh: 0 };
    if (/^وخمس(دقايق|دقيقه|دقائق)$/.test(fr)) return { min: 5, dh: 0 }; // round-12
    if (/^وعشر(دقايق|دقيقه|دقائق)$/.test(fr)) return { min: 10, dh: 0 };
    if (fr === 'الاربع') return { min: 45, dh: -1 };
    if (fr === 'الاتلت') return { min: 40, dh: -1 }; // الا+تلت concatenated
    if (fr === 'الاخمسه' || /^الاخمس/.test(fr)) return { min: 55, dh: -1 };
    if (fr === 'الاعشره') return { min: 50, dh: -1 };
    const em = fr.match(/^الا(\d{1,2})/);
    if (em) return { min: 60 - Number(em[1]), dh: -1 };
    const wm = fr.match(/^و(\d{1,2})/);
    if (wm) return { min: Number(wm[1]), dh: 0 };
    return null;
  };
  // Round-16: «تسعة/9 بالظبط بليل» had no clock — بالظبط sat
  // between the hour and its daypart and broke both regexes.
  const EXACT = '(?:بالظبط|بالضبط)';
  const clockRe = new RegExp(`(?<!\\d)((?:ال)?ساعه\\s*)?(\\d{1,2})(?!\\d)(?::(\\d{2}))?\\s*(${EXACT}\\s*)?(?:(${FRAC})\\s*(${DAYPART})?|(${DAYPART})\\s*(${FRAC_AFTER_DAY})?)?`, 'g');
  for (const m of t.matchAll(clockRe)) {
    const [, saidHour, hRaw, minRaw, exact, fracA, dayA, dayB, fracB] = m;
    // Round-29: «8 بليل و9 بليل» read 20:09 — a numeric وN AFTER a
    // daypart, itself followed by a daypart, is a SECOND clock,
    // never minutes. («9 و5 بليل» frac-before-daypart stays 21:05.)
    const secondClock = !!fracB && /^و\s*\d/.test(fracB)
      && /^\s*(?:بالليل|بليل|الصبح|صباحا|الفجر|الضهر|الظهر|العصر|المغرب|عشيه|مساءا|مساء|الليل)(?=\s|$|[،,.؟?])/
        .test(t.slice((m.index || 0) + m[0].length));
    const frac = secondClock ? undefined : (fracA || fracB); const daypart = dayA || dayB;
    if (!saidHour && !frac && !daypart && !minRaw && !exact) continue; // bare number: grade/price/count
    // «9 و45» without ساعة/daypart is a count pair, not a clock.
    if (frac && /^(?:و|الا)\s*\d/.test(frac) && !saidHour && !daypart) continue;
    let h = Number(hRaw); let min = minRaw ? Number(minRaw) : 0;
    const fm = frac ? fracMinutes(frac) : null;
    if (fm) { min = fm.min; h += fm.dh; }
    h = applyDaypart(h, daypart, !!fm && fm.dh < 0 && Number(hRaw) === 12);
    if (h >= 0 && h <= 23 && min >= 0 && min <= 59 && (m.index || 0) >= timeAt) {
      time = `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`; timeAt = m.index || 0;
    }
  }
  // Word numerals: «تسعة الصبح» / «الساعة عشرة ونص بليل» (needs ساعة,
  // a fraction or a daypart so «تسعة» alone stays a grade/count).
  const WORD_HOUR: Record<string, number> = { واحده:1, اتنين:2, تلاته:3, اربعه:4, خمسه:5, سته:6, سبعه:7, تمانيه:8, تسعه:9, عشره:10, حداشر:11, اتناشر:12 };
  const wordClockRe = new RegExp(`(?<=^|\\s)((?:ال)?ساعه\\s*)?(واحده|اتنين|تلاته|اربعه|خمسه|سته|سبعه|تمانيه|تسعه|عشره|حداشر|اتناشر)\\s*(${EXACT}\\s*)?(?:(${FRAC})\\s*(${DAYPART})?|(${DAYPART})\\s*(${FRAC_AFTER_DAY})?)?`, 'g');
  for (const m of t.matchAll(wordClockRe)) {
    const [, saidHour, word, exact, fracA, dayA, dayB, fracB] = m;
    const frac = fracA || fracB; const daypart = dayA || dayB;
    if (!saidHour && !frac && !daypart && !exact) continue;
    if (/الا\s*$/.test(t.slice(0, m.index || 0))) continue; // «إلا خمسة» is minutes, not 5 o'clock
    let h = WORD_HOUR[word]; let min = 0;
    const fm = frac ? fracMinutes(frac) : null;
    if (fm) { min = fm.min; h += fm.dh; }
    h = applyDaypart(h, daypart, !!fm && fm.dh < 0 && WORD_HOUR[word] === 12);
    if (h >= 0 && h <= 23 && (m.index || 0) >= timeAt) {
      time = `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`; timeAt = m.index || 0;
    }
  }
  // Round-11: daypart BEFORE the hour — «الليل الساعة 9» /
  // «بليل تسعة ونص» / «العصر الساعة 4» read as morning/no clock
  // although the suffix forms were right. Adjacency required, so
  // «مساء الخير الساعة 9» and «الليل طويل… الساعة 9» stay 09:00;
  // position still decides, so a later correction clock wins.
  const preNumRe = new RegExp(`(?<=^|\\s)(نص الليل|منتصف الليل|${DAYPART})\\s+(?:(?:ال)?ساعه\\s*)?(\\d{1,2})(?!\\d)(?::(\\d{2}))?\\s*(${FRAC})?(?!\\s*(?:حصص|حصه|طالب|طلاب|جنيه|كلمات|كلمه))`, 'g');
  for (const m of t.matchAll(preNumRe)) {
    // Compare by HOUR position: the daypart starts before the
    // suffix clock's «الساعة», so match-start would always lose.
    const hourAt = (m.index || 0) + m[0].indexOf(m[2]);
    if (hourAt < timeAt) continue;
    const daypart = /نص الليل|منتصف الليل/.test(m[1]) ? 'الليل' : m[1];
    let h = Number(m[2]); let min = m[3] ? Number(m[3]) : 0;
    const fm = m[4] ? fracMinutes(m[4]) : null;
    if (fm) { min = fm.min; h += fm.dh; }
    h = applyDaypart(h, daypart, !!fm && fm.dh < 0 && Number(m[2]) === 12);
    if (h >= 0 && h <= 23 && min >= 0 && min <= 59) {
      time = `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`; timeAt = hourAt;
    }
  }
  const preWordRe = new RegExp(`(?<=^|\\s)(نص الليل|منتصف الليل|${DAYPART})\\s+(?:(?:ال)?ساعه\\s*)?(واحده|اتنين|تلاته|اربعه|خمسه|سته|سبعه|تمانيه|تسعه|عشره|حداشر|اتناشر)\\s*(${FRAC})?(?!\\s*(?:حصص|حصه|طالب|طلاب|جنيه|كلمات|كلمه))`, 'g');
  for (const m of t.matchAll(preWordRe)) {
    const hourAt = (m.index || 0) + m[0].indexOf(m[2]);
    if (hourAt < timeAt) continue;
    const daypart = /نص الليل|منتصف الليل/.test(m[1]) ? 'الليل' : m[1];
    let h = WORD_HOUR[m[2]]; let min = 0;
    const fm = m[3] ? fracMinutes(m[3]) : null;
    if (fm) { min = fm.min; h += fm.dh; }
    h = applyDaypart(h, daypart, !!fm && fm.dh < 0 && WORD_HOUR[m[2]] === 12);
    if (h >= 0 && h <= 23 && min >= 0 && min <= 59) {
      time = `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`; timeAt = hourAt;
    }
  }
  // Round-12: dot times + am/pm («9.30 بليل» / «الساعة 9.30» /
  // «9pm») had no clock or read as morning. A bare «9.30» with no
  // ساعة/daypart/am-pm stays a price/count, never a clock.
  const dotRe = /(?<!\d)((?:ال)?ساعه\s*)?(\d{1,2})\.(\d{2})(?!\d)\s*(بالليل|بليل|الصبح|صباحا|الفجر|الضهر|الظهر|العصر|المغرب|عشيه|مساءا|مساء|الليل|pm|am)?/g;
  for (const m of t.matchAll(dotRe)) {
    if (!m[1] && !m[4]) continue;
    if ((m.index || 0) < timeAt) continue;
    let h = Number(m[2]); const min = Number(m[3]);
    if (m[4] === 'pm') { if (h < 12) h += 12; }
    else if (m[4] === 'am') { if (h === 12) h = 0; }
    else h = applyDaypart(h, m[4]);
    if (h >= 0 && h <= 23 && min <= 59) {
      time = `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`; timeAt = m.index || 0;
    }
  }
  const ampmRe = /(?<!\d)(\d{1,2})\s*(pm|am)(?!\w)/g;
  for (const m of t.matchAll(ampmRe)) {
    if ((m.index || 0) < timeAt) continue;
    let h = Number(m[1]);
    if (m[2] === 'pm') { if (h < 12) h += 12; } else if (h === 12) h = 0;
    if (h >= 0 && h <= 23) {
      time = `${String(h).padStart(2, '0')}:00`; timeAt = m.index || 0;
    }
  }
  // Round-9: explicit «12 نص الليل» / «اتناشر وربع نص الليل» /
  // «12 ونص الليل» is midnight, never noon — the bare 12 matched
  // first and the rule below only fired with no clock at all.
  // Hour must be 12, so «9 ونص الليل» keeps 21:30 above.
  const midRe = /(?:^|\s)(?:(?:ال)?ساعه\s*)?(?:12|اتناشر)(?::(\d{2}))?\s*(?:(ونص|وربع|وتلت|وخمسه|وعشره|و\s*\d{1,2}|الا\s*ربع|الا\s*تلت|الا\s*خمسه|الا\s*عشره|الا\s*\d{1,2})\s+(?:نص الليل|منتصف الليل|الليل)|(?:نص الليل|منتصف الليل))(?=\s|$|[،,.؟?])/g;
  for (const m of t.matchAll(midRe)) {
    if ((m.index || 0) < timeAt) continue;
    const fm = m[2] ? fracMinutes(m[2]) : null;
    let h = fm ? fm.dh : 0; const min = fm ? fm.min : (m[1] ? Number(m[1]) : 0);
    if (h < 0) h += 24;
    if (min >= 0 && min <= 59) {
      time = `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}`;
      timeAt = m.index || 0;
    }
  }
  // «نص الليل» = 00:00 (team-16 named partial). Only when no other
  // clock was said — «9 ونص الليل» keeps 21:30 from the clock above.
  const midMinus = t.match(/(?:^|\s)(?:نص الليل|منتصف الليل)\s+(الا\s*(?:ربع|تلت|خمسه|عشره|\d{1,2}))(?=\s|$|[،,.؟?])/);
  if (midMinus) { const fm = fracMinutes(midMinus[1]); if (fm) time = `${String(24 + fm.dh).padStart(2, '0')}:${String(fm.min).padStart(2, '0')}`; }
  if (!time && /(^|\s)(نص الليل|منتصف الليل)(?=\s|$|[،,.؟?])/.test(t)) time = '00:00';
  // Round-26: bare «الضهر» is noon («بكرة الضهر» asked the time);
  // «بعد الضهر» alone still needs its hour.
  // Round-27: «الضهر ونص / الضهر إلا ربع» read as plain noon —
  // fraction form first, bare noon only without a fraction.
  if (!time) {
    const noonFrac = t.match(/(?:^|\s)(?:الضهر|الظهر)\s+(ونص|وربع|وتلت|الا\s*ربع|الا\s*تلت|الا\s*خمسه|الا\s*عشره)(?=\s|$|[،,.؟?])/);
    if (noonFrac && !/بعد (الضهر|الظهر)/.test(t)) {
      const fm = fracMinutes(noonFrac[1]);
      if (fm) time = `${String(12 + fm.dh).padStart(2, '0')}:${String(fm.min).padStart(2, '0')}`;
    }
  }
  if (!time && /(^|\s)(الضهر|الظهر)(?=\s|$|[،,.؟?])/.test(t) && !/بعد (الضهر|الظهر)/.test(t)) time = '12:00';
  return { weekday, fromWeekday, time };
}
/** Round-29: و-joined clocks («بكرة 8 بليل و9 بليل») — every
 * said clock in order, for two-lesson booking + validator
 * grounding. A correction («9 الصبح لا 10 بليل») is NOT a list:
 * only the last clock governs there, so return [] for it. */
export function saidClockTimes(q: string): string[] {
  const t = norm(arabicDigits(String(q || '')));
  if (/\sلا\s+(?:\d|واحده|اتنين|تلاته|اربعه|خمسه|سته|سبعه|تمانيه|تسعه|عشره)/.test(t)) return [];
  const segs = t.split(/\s+و(?=\s*(?:\d{1,2}(?=\s|:|$)|(?:واحده|اتنين|تلاته|اربعه|خمسه|سته|سبعه|تمانيه|تسعه|عشره|حداشر|اتناشر)(?=\s|$|[،,.؟?])))/);
  if (segs.length < 2) return [];
  const DAY = /(بالليل|بليل|الصبح|صباحا|الفجر|الضهر|الظهر|العصر|المغرب|عشيه|مساءا|مساء|الليل)/;
  const lastDay = [...segs].reverse().map(x => (x.match(DAY) || [])[1]).find(Boolean);
  const times: string[] = [];
  for (const seg of segs) {
    if (!DAY.test(seg) && !/ساعه/.test(seg) && !lastDay) continue;
    // A bare-hour segment inherits the shared daypart («8 و9 بليل»).
    const probe = DAY.test(seg) || /ساعه/.test(seg) ? seg : `${seg} ${lastDay}`;
    const time = parseWeekdayClock(probe).time;
    if (time && !times.includes(time)) times.push(time);
  }
  return times.length >= 2 ? times : [];
}
/** Round-18: clock range «من 9 ل10 بليل» / «من 9 ونص ل11 بليل» =
 * start 21:00/21:30 + duration to the end. The last-clock rule
 * alone booked the END (22:00) with no duration. */
export function parseClockRange(q: string): { time: string; durationMinutes: number } | null {
  const t = norm(arabicDigits(String(q || '')));
  const m = t.match(/(?:^|\s)من\s+(?:(?:ال)?ساعه\s*)?(.+?)\s+(?:ل|الى|الي|حتى|لغايه)\s*(?:(?:ال)?ساعه\s*)?(.+?)(?=\s*$|[،,.؟?])/);
  if (!m) return null;
  const daypart = (m[2].match(/(الصبح|صباحا|الفجر|الضهر|الظهر|العصر|المغرب|عشيه|مساءا|مساء|بالليل|بليل|ليلا|الليل)\s*$/) || [])[1];
  const start = parseWeekdayClock(daypart && !/(الصبح|صباحا|الفجر|الضهر|الظهر|العصر|المغرب|عشيه|مساء|بليل|ليلا|الليل)/.test(m[1])
    ? `${m[1]} ${daypart}` : m[1]).time;
  const end = parseWeekdayClock(m[2]).time;
  if (!start || !end) return null;
  const dur = mins(end) - mins(start);
  if (!(dur >= 15 && dur <= 240)) return null;
  return { time: start, durationMinutes: dur };
}
/** Round-18: ordinal lesson («تاني/تالت حصة», «الحصة التانية»,
 * «اللي بعد الجاية» = 2nd, «آخر حصة» = last) as a 0-based index
 * into the upcoming pool, -1 for last, or null. Without it every
 * ordinal cancelled/rescheduled the NEXT lesson. */
export function ordinalLessonIndex(q: string): number | null {
  const t = norm(String(q || ''));
  if (!/حصه|حصتها|حصته|حصص/.test(t)) return null; // round-34/35 حصتها/حصصهم
  if (/(?:^|\s)(?:اخر|الاخيره|اخيره)\s+حصه|حصه\s+(?:الاخيره|اخيره)(?=\s|$|[،,.؟?])/.test(t)) return -1;
  // Round-35: «اللي بعد اللي بعد الجاية» is the THIRD lesson —
  // the substring rule hit the after-next instead.
  if (/اللي بعد اللي بعد الجايه|اللي بعد اللي بعد الجاي|بعد بعد الجايه/.test(t)) return 2;
  if (/اللي بعد الجايه|اللي بعد الجاي|بعد الجايه/.test(t)) return 1;
  const ORD: Record<string, number> = { اول: 0, الاولى: 0, اولى: 0, تاني: 1, التانيه: 1, تانيه: 1, تالت: 2, التالته: 2, تالته: 2, رابع: 3, الرابعه: 3, رابعه: 3, خامس: 4, الخامسه: 4, خامسه: 4 };
  // Round-37: «حصة جودي محمود التالتة الجاية» / «حصتها التالتة
  // الجاية» hit the NEXT lesson — the ordinal sits after the
  // name/possessive, before الجاية. Grade («تانية ثانوي») never
  // carries الجاية, so it cannot retarget.
  const m37 = t.match(/(?:حصتها|حصته|حصه(?:\s+\S+){0,3}?)\s+(الاولى|التانيه|التالته|الرابعه|الخامسه)\s+(?:الجايه|الجاي)(?=\s|$|[،,.؟?])/);
  if (m37) return ORD[m37[1]];
  const m = t.match(/(?:^|\s)(اول|الاولى|اولى|تاني|التانيه|تانيه|تالت|التالته|تالته|رابع|الرابعه|رابعه|خامس|الخامسه|خامسه)\s+حصه|حصه\s+(الاولى|التانيه|التالته|الرابعه|الخامسه|الاخيره)(?=\s|$|[،,.؟?])/);
  if (!m) return null;
  const w = m[1] || m[2];
  return w === 'الاخيره' ? -1 : ORD[w];
}
/** Round-33: «الحصة الجاية» after today's lesson already started
 * (or was attended) is the NEXT lesson strictly after now —
 * alone «أجل/الغي حصة جودي الجاية» moved/cancelled the started
 * one (R32 fixed only the attendance companion). Explicit
 * «بتاعة النهاردة/اللي شغالة دلوقتي» and weekday-qualified
 * «بتاعة الجمعة الجاية» keep their own target. */
export function nextLessonOnly33(q: string): boolean {
  const t = norm(String(q || ''));
  // Round-34: bare «حصة جاية» (no ال) is the next lesson too —
  // only after حصة, so «هي مش جاية النهاردة» never retargets.
  if (!/(الجايه|الجاي|القادمه|القادم|اللي جايه|اللي جاي)(?=\s|$|[،,.؟?])/.test(t)
    && !/(حصه|حصتها|حصته)(?:\s+\S+){0,3}?\s+(جايه|جاي)(?=\s|$|[،,.؟?])/.test(t)) return false;
  if (/مش\s+(جايه|جاي)(?=\s|$|[،,.؟?])/.test(t)
    && !/(الجايه|الجاي|القادمه|القادم)(?=\s|$|[،,.؟?])/.test(t)) return false; // «حصتها مش جاية»
  // Round-34: «الجاية مش بتاعة النهاردة» is still the next lesson;
  // «بتاعة النهاردة مش الجاية» is today's.
  if (/مش\s+(?:ال)?(?:جايه|جاي)(?=\s|$|[،,.؟?])/.test(t)) return false;
  if (/بتاعه النهارده|بتاعه اليوم|حصه النهارده|حصتها النهارده|حصته النهارده|شغاله|دلوقتي/.test(t)
    && !/مش بتاعه (?:النهارده|اليوم)/.test(t)) return false;
  if (/(بتاعه|بتاع)\s+(يوم\s+)?(الاحد|الحد|الاثنين|الاتنين|الثلاثاء|التلات|الاربعاء|الاربع|الخميس|الجمعه|السبت)\s+(الجايه|القادمه|الجاي|القادم)/.test(t)) return false;
  return true;
}
export function lessonStarted33(l: any, snapshot: any): boolean {
  const nowT = String(snapshot?.now || '').slice(11, 16);
  return !!l && (l.date < snapshot.today || (l.date === snapshot.today && !!nowT && l.time <= nowT));
}
/** Round-35: explicit relative day Abdo named for the TARGET
 * lesson («بتاعة بعد بكرة» = +2, «حصة امبارح» = -1). «بعد بكرة»
 * contains «بكرة», so order matters — the substring rule hit
 * tomorrow/today instead. «مش بتاعة X» is an exclusion, never
 * a target day, and a reschedule DESTINATION («لبكرة») is not
 * a source day unless بتاعة/حصة binds it. */
export function saidDayOffset35(q: string): number | null {
  const t = norm(String(q || ''));
  if (/مش بتاعه/.test(t)) return null;
  if (/بعد\s+بعد\s+بكره/.test(t)) return 3;
  if (/بعد\s+بكره|بعد\s+غدا/.test(t)) return 2;
  if (/اول\s+امبارح|من\s+يومين/.test(t)) return -2;
  if (/امبارح|امس(?=\s|$|[،,.؟?])/.test(t)) return -1;
  if (/(بتاعه|بتاع|حصه|حصتها|حصته|حصتهم|حصصهم)\s+(بكره|غدا)/.test(t)
    || /(^|\s)(بكره|غدا)(?=\s|$|[،,.؟?])/.test(t) && !/(^|\s)ل(بكره|غدا)/.test(t)) return 1;
  if (/بتاعه النهارده|بتاعه اليوم|حصه النهارده|حصتها النهارده|حصته النهارده/.test(t)) return 0;
  return null;
}
/** Round-35: declarative «حصة X الجاية معفية» / «مش معفية» is
 * a statement to READ, never an exempt card — only an
 * imperative (اعفي/إعفاء/خلي…معفية/عايزها معفية) commands. */
export function declarativeExempt35(q: string): boolean {
  const t = norm(String(q || ''));
  if (!/(معفيه|معفي)(?=\s|$|[،,.؟?])/.test(t)) return false;
  if (/(اعفي|اعفاء|اعف)(?=\s|$|[،,.؟?])/.test(t)) return false;
  if (/(خلي|خليها|خليه|اعمل|اعملها|اعمله|عايز|عاوز|محتاج|ياريت|ممكن|تقدر)/.test(t)) return false;
  return /حصه|حصتها|حصته|حصتهم/.test(t);
}
/** Round-36: declarative past «حصة X الجاية اتلغت/اتأجلت» is a
 * statement to READ, never a cancel/reschedule card — it was
 * NULL locally and «اتأجلت» asked «أجلها لامتى؟». Returns the
 * declarative head clause (before a و+imperative command). */
export function declarativePastHead36(q: string): string | null {
  const text = String(q || '').trim();
  const mix = text.match(/^(.+?)\s+و(?=(?:اعفي|الغي|أجل|اجل|خلص|كمل|سجل|اعمل|ابعت|امسح|احذف)(?:\s|$))(.+)$/);
  const head = mix ? mix[1] : text;
  const t = norm(head);
  if (!/(اتلغتش|اتلغت|اتلغي|ملغيه|ملغي|اتاجلتش|اتاجلت|اتاجل|متاجله|متاجل)(?=\s|$|[،,.؟?])/.test(t)) return null;
  if (!/حصه|حصتها|حصته|حصتهم/.test(t)) return null;
  // An imperative in the head («الغي حصتها عشان اتلغت قبل كدة»)
  // commands; only the bare statement reads.
  if (/(^|\s)(الغي|اجل|اعفي|امسح|احذف|خلص|كمل|سجل|اعمل)(?=\s|$)/.test(t)) return null;
  if (!mix && /(^|\s)(الغي|اجل|اعفي|امسح|احذف|خلص|كمل|سجل|اعمل)(?=\s|$)/.test(norm(text))) return null;
  return head;
}
/** Round-36: exclusion tail («بس عمر لا» / «ما عدا عمر إيهاب» /
 * «بس هي لا») on a plural command — the excluded student must
 * never be carded; it carded BOTH. */
export function excludedTail36(q: string): string | null {
  const text = String(q || '').trim();
  // Round-37: «غير عمر إيهاب» / «من غير عمر» / «بس من غير عمر»
  // / «غير هي» exclusion tails carded the excluded student too.
  // «غير» as a change verb leads the command, never trails it.
  const m = text.match(/\s+(?:بس|لكن)\s+(هي|هو)\s+(?:لا|لأ)\s*$/)
    || text.match(/\s+(?:ما عدا|ماعدا|معادا|باستثناء|ما خلا|خلا|حاشا|من دون|دون|بدون|بلا|بس\s+مش|سوى|عدا|إلا|الا|بس\s+من\s+غير|من\s+غير|بغير|غير)\s+(.+?)\s*$/) // R39 خلا/بدون/بس مش, R40 معادا/دون/بغير
    || text.match(/\s+و(?:سيبك من|شيل)\s+(.+?)(?:\s+منهم)?\s*$/) // R40 وسيبك من/وشيل…منهم
    || text.match(/\s+وطلع\s+(.+?)\s+بره\s*$/) // R40 وطلع…بره
    || text.match(/\s+(?:بس|لكن)\s+(.+?)\s+(?:لا|لأ)\s*$/);
  return m ? m[1].trim() : null;
}
/** Round-37: declarative state statements («اتعملت/اتحذفت/
 * اتأرشفت/مدفوعة/لسه عليها كله/ما دفعتش حاجة») READ the
 * recorded state — a model card for them executes what Abdo
 * only stated. A و+imperative companion still commands. */
export function declarative37(q: string): boolean {
  const t = norm(String(q || ''));
  if (/\s+و(?:اعفي|الغي|أجل|اجل|خلص|سجل|امسح|احذف|ابعت)(?:\s|$)/.test(String(q || ''))) return false;
  if (/(^|\s)(الغي|اجل|اعفي|امسح|احذف|خلص|كمل|سجل|اعمل|ارشف)(?=\s|$)/.test(t)) return false;
  return /(اتعملت|اتعمل|اتحذفت|اتحذف|اتمسحت|اتمسح|اتارشفت|اتارشف|مدفوعه|مدفوع)(?=\s|$|[،,.؟?])/.test(t)
    || /لسه علي(ها|ه) (كله|كلها|الكل)(?=\s|$|[،,.؟?])/.test(t)
    || /(ما دفعتش|ما دفعش|مدفعتش|مدفعش)\s+(حاجه|حاجة|اي حاجه|أي حاجة)/.test(t);
}
/** Round-36: double correction «قصدي X قصدي Y» — LAST wins;
 * the first correction carded, or both students carded. */
export function correctionParts36(q: string): string[] | null {
  const parts = String(q || '').trim().split(/\s+(?:لا\s+)?(?:قصدي|أقصد|اقصد)\s+/);
  return parts.length >= 3 ? parts : null;
}
/** Round-36 compound utterances the negation/question gates
 * must not swallow whole: question+command («امتى واعفيها»),
 * payment halves («هي دفعت وهو ما دفعش»), خلصت halves and
 * declarative+command. Target guards still bind each action. */
export function compound36(q: string): boolean {
  const text = String(q || '').trim(); const t = norm(text);
  const qc = text.match(/^(.+?)\s+و(?:اعفيها|اعفيه|الغيها|الغيه|أجلها|اجلها|أجله|اجله|اعفي|الغي|أجل|اجل|خلص|سجل|امسح|احذف)(?:\s+.*)?$/);
  if (qc && /(امتي|كام|مين|فين|ازاي|ولا لسه|دفع ولا|دفعت ولا|غاب|حضر)/.test(norm(qc[1]))
    && !/(مش عايز|مش عاوز|بلاش|اوعي)/.test(norm(qc[1]))) return true;
  // Round-37: declarative+command and tail-question compounds.
  if (declarative37(text.replace(/\s+و(?:اعفي|الغي|أجل|اجل|خلص|سجل|امسح|احذف|ابعت)(?:\s+.*)?$/, ''))) return true;
  if (/\s+و(?:قولي|قول)\s+(?:عليها|عليه|مين|كام)/.test(text)) return true;
  if (/^(?:هي|هو|\S+\s+\S+)\s+(?:لسه\s+)?(?:ما\s+)?(?:دفعت|دفع)(?:ش)?(?:\s+\d+)?\s+و(?:هي|هو|\S+\s+\S+)\s+(?:لسه\s+)?(?:ما\s+)?(?:دفعت|دفع)(?:ش)?(?:\s+\d+)?\s*$/.test(t)) return true;
  if (/خلص/.test(t) && /لسه/.test(t) && /\sو\S/.test(text)) return true;
  const head = declarativePastHead36(text);
  return !!head && norm(head) !== t;
}
/** Round-33: homework/taught content Abdo said in the same breath
 * as attendance («حضرت واديلها واجب صفحة 5», «شرحنا Wohnen
 * والواجب صفحة 5») — it was silently dropped from the report
 * card. Content is his words after «واجب», student names and a
 * trailing و+imperative clause stripped; said-but-empty asks. */
export function extractReportContent33(q: string, snapshot: any): { homework?: string; homeworkSaid: boolean; taught?: string } {
  const out: { homework?: string; homeworkSaid: boolean; taught?: string } = { homeworkSaid: false };
  const taughtM = String(q || '').match(/شرحنا\s+(.+?)(?=\s+و(?:الواجب|واجب|اديل|اكتبل|حطل)|$)/);
  if (taughtM) {
    const taught = taughtM[1].replace(/\s+(النهاردة|النهارده|امبارح)\s*(ل\S+\s+\S+)?\s*$/, '').trim();
    if (taught) out.taught = taught.slice(0, 240);
  }
  const hwM = String(q || '').match(/(?:الواجب|واجب)\s*(.*)$/);
  if (hwM && /(اديل|ادي|اكتبل|اكتب|حطل|حط|الواجب|واجب\s+\S)/.test(norm(q))) {
    out.homeworkSaid = true;
    let rest = (hwM[1] || '').trim();
    rest = rest.replace(/\s+و(?:اعملها|اعمله|اعملهم|اعمل|ابعت|الغي|أجل|اجل|سجل|غير|ارشف|امسح|احذف|انقل|زود|خلص|كمل|عطل|هات|جيب)(?:\s.*)?$/, '').trim();
    for (const st of snapshot?.students || []) {
      for (const n of [st.name, st.nameEn, st.nameAr]) {
        if (!n) continue;
        const esc = String(n).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        rest = rest.replace(new RegExp(`^(?:ل)?${esc}\\s*`, 'i'), '')
          .replace(new RegExp(`\\s+${esc}$`, 'i'), '').trim(); // round-33 appended pronoun name
      }
    }
    rest = rest.replace(/^(لها|له|لهم|ليها|ليه)\s+/, '').replace(/[؟?.،,]+$/, '').trim();
    if (rest && !/^(لها|له|لهم|ليها|ليه)$/.test(rest)) out.homework = rest.slice(0, 240);
  }
  return out;
}
/** Days until the named weekday. Bare «الجمعة» said ON Friday is
 * today (0); «الجمعة الجاية/القادمة» said on Friday is NEXT week
 * (+7), never today (named partial 2026-12-20). */
export function nextWeekdayOffset(question: string, weekday: number, todayWeekday: number): number {
  const diff = (weekday - todayWeekday + 7) % 7;
  // «الجاية» must modify THIS weekday («الجمعة الجاية»), not another
  // noun («الحصة الجاية يوم الجمعة» = the next lesson, today) nor a
  // different weekday («السبت الجاي ولا الجمعة؟» — Friday stays today).
  const t = norm(question);
  // «الجمعة اللي بعد الجاية» = الجاية + one more week (round-10:
  // on Friday it read as today). The phrase must modify THIS
  // weekday, not another noun («الحصة اللي بعد الجاية يوم الجمعة»).
  const afterNext = /(الاحد|احد|الحد|حد|الاثنين|اثنين|الاتنين|اتنين|الثلاثاء|ثلاثاء|التلات|تلات|الاربعاء|اربعاء|الاربع|اربع|الخميس|خميس|الجمعه|جمعه|السبت|سبت)\s+(?:اللي\s+)?بعد\s+(?:اللي\s+)?(الجايه|الجاي|جايه|جاي|القادمه|القادم)(?=\s|$|[،,.؟?])/g;
  for (const m of t.matchAll(afterNext)) {
    if (WD_TOKEN[m[1]] === weekday) return (diff === 0 ? 7 : diff) + 7;
  }
  // Round-27: «الأسبوع اللي بعد الجاي يوم السبت» (tomorrow's
  // weekday) is next week's Saturday + 7, never tomorrow.
  if (/(الاسبوع|اسبوع)\s+(?:اللي\s+)?بعد\s+(?:اللي\s+)?(الجاي|الجايه|القادم|المقبل)/.test(t))
    return (diff === 0 ? 7 : diff) + 7;
  if (diff !== 0) return diff;
  const re = /(الاحد|احد|الحد|حد|الاثنين|اثنين|الاتنين|اتنين|الثلاثاء|ثلاثاء|التلات|تلات|الاربعاء|اربعاء|الاربع|اربع|الخميس|خميس|الجمعه|جمعه|السبت|سبت)\s+(?:اللي\s+)?(الجايه|الجاي|جايه|جاي|القادمه|القادم|المقبله|المقبل)(?=\s|$|[،,.؟?])/g;
  for (const m of t.matchAll(re)) {
    if (WD_TOKEN[m[1]] === weekday) return 7;
  }
  // «الأسبوع الجاي يوم الجمعة» said ON Friday is next week, never
  // today (team 16: it was refused as a past time today).
  // Round-27: «الأسبوع اللي بعد الجاي يوم الجمعة» said ON Friday
  // booked today — the week-after-next weekday is الجاي + 7.
  if (/(الاسبوع|اسبوع)\s+(?:اللي\s+)?بعد\s+(?:اللي\s+)?(الجاي|الجايه|القادم|المقبل)/.test(t)) return 14;
  if (/(الاسبوع|اسبوع)\s+(الجاي|القادم|المقبل)/.test(t)) return 7;
  return diff;
}
/** Explicit relative day offset («بعد/كمان أسبوع|أسبوعين|يومين|
 * N أيام|تلات أيام|يوم») in days, or null. Round-12: lesson
 * add/reschedule and the model date-grounding ignored these and
 * silently used today / the old lesson date, although the task
 * parser already knew some of them. «كل أسبوع» (recurring) has
 * no بعد/كمان prefix and never matches. */
export function relativeDayOffset(question: string): number | null {
  const t = norm(arabicDigits(String(question || '')));
  const pre = '(?:بعد|كمان|لبعد|لكمان)';
  const WORDS: Record<string, number> = { تلات: 3, ثلاث: 3, تلاته: 3, اربع: 4, اربعه: 4, خمس: 5, خمسه: 5, ست: 6, سته: 6, سبع: 7, سبعه: 7, تمان: 8, تمانيه: 8, تسع: 9, تسعه: 9, عشر: 10, عشره: 10 };
  const comp = (c: string): number | null => {
    c = c.trim();
    if (/^(?:ال)?اسبوعين$/.test(c)) return 14;
    if (/^(?:ال)?اسبوع$/.test(c)) return 7;
    if (c === 'يومين') return 2;
    if (c === 'يوم') return 1;
    const num = c.match(/^(\d{1,3})\s*(?:ايام|يوم)$/);
    if (num) { const n = Number(num[1]); return n >= 1 && n <= 365 ? n : null; }
    const word = c.match(/^(تلات|ثلاث|تلاته|اربع|اربعه|خمس|خمسه|ست|سته|سبع|سبعه|تمان|تمانيه|تسع|تسعه|عشر|عشره)\s+(?:ايام|يوم)$/);
    return word ? WORDS[word[1]] : null;
  };
  const COMP = '(?:ال)?اسبوعين|(?:ال)?اسبوع|يومين|\\d{1,3}\\s*(?:ايام|يوم)|(?:تلات|ثلاث|تلاته|اربع|اربعه|خمس|خمسه|ست|سته|سبع|سبعه|تمان|تمانيه|تسع|تسعه|عشر|عشره)\\s+(?:ايام|يوم)|يوم';
  // Round-14: compound offsets («بعد اسبوع ويومين» = +9) dropped
  // the tail and landed two days early.
  const m = t.match(new RegExp(`${pre}\\s+(${COMP})(?=\\s|$|[،,.؟?])(?:\\s+و\\s*(${COMP})(?=\\s|$|[،,.؟?]))?`));
  if (!m) return null;
  const first = comp(m[1]);
  if (first === null) return null;
  const tail = m[2] ? comp(m[2]) : 0;
  return tail === null ? first : first + tail;
}
/** Explicit calendar date Abdo named («يوم 25 ديسمبر» / «25/12» /
 * ISO / «أول يناير» / «آخر الشهر» / «أول الشهر الجاي» / «بعد
 * شهر|شهرين|3 شهور»), resolved against today, or null. Round-13:
 * the local parser ignored all of these and silently used today
 * (add), the old lesson date (reschedule) or tomorrow (task),
 * although dateGrounded already recognised some for the model.
 * No year said: an earlier month means next year («5 يناير» in
 * December), a past day this month stays past so callers refuse
 * it instead of rolling a year silently.
 * Round-14: «آخر الشهر الجاي» read as end of THIS month, «نص
 * الشهر الجاي / نهاية السنة / أول السنة الجاية / يوم 25 /
 * 25-12 / 25.12» all became today; «بعد شهر ويومين» dropped
 * the tail. Bare «يوم N» rolls to next month once N has passed
 * (unlike a named month, which stays past and is refused). */
export function explicitDateInQuestion(question: string, today: string): string | null {
  const t = norm(arabicDigits(String(question || '')));
  const [ty, tm, td] = today.split('-').map(Number);
  if (!ty || !tm || !td) return null;
  const mk = (y: number, m: number, d: number): string | null => {
    const s = localDate(new Date(y, m - 1, d));
    return validDateStr(s) && Number(s.slice(5, 7)) === m && Number(s.slice(8, 10)) === d ? s : null;
  };
  const inferYear = (m: number, d: number) => mk(m < tm ? ty + 1 : ty, m, d);
  const iso = t.match(/(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/);
  if (iso) return mk(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const MONTHS = ['يناير', 'فبراير', 'مارس', 'ابريل', 'مايو', 'يونيو', 'يوليو', 'اغسطس', 'سبتمبر', 'اكتوبر', 'نوفمبر', 'ديسمبر'];
  const mn = t.match(new RegExp(`(?<!\\d)(\\d{1,2})\\s+(?:من\\s+)?(${MONTHS.join('|')})(?=\\s|$|[،,.؟?])`));
  if (mn) return inferYear(MONTHS.indexOf(mn[2]) + 1, Number(mn[1]));
  const first = t.match(new RegExp(`(?:^|\\s)(?:اول|واحد)\\s+(${MONTHS.join('|')})(?=\\s|$|[،,.؟?])`));
  if (first) return inferYear(MONTHS.indexOf(first[1]) + 1, 1);
  const dm = t.match(/(?<![\d.])(\d{1,2})[/\-.](\d{1,2})(?:[/\-.](\d{2,4}))?(?![\d.])/);
  if (dm) {
    const d = Number(dm[1]); const m = Number(dm[2]);
    if (d >= 1 && d <= 31 && m >= 1 && m <= 12) {
      if (dm[3]) return mk(dm[3].length === 2 ? 2000 + Number(dm[3]) : Number(dm[3]), m, d);
      return inferYear(m, d);
    }
  }
  const NEXT = '(?:الجاي|القادم|المقبل)';
  if (new RegExp(`(?:^|\\s)ل?(?:اخر|نهايه)\\s+الشهر\\s+${NEXT}(?=\\s|$|[،,.؟?])`).test(t))
    return localDate(new Date(ty, tm + 1, 0));
  if (/(?:^|\s)ل?(?:اخر|نهايه)\s+الشهر(?=\s|$|[،,.؟?])/.test(t))
    return localDate(new Date(ty, tm, 0));
  if (new RegExp(`(?:^|\\s)ل?(?:نص|منتصف)\\s+الشهر\\s+${NEXT}(?=\\s|$|[،,.؟?])`).test(t))
    return localDate(new Date(ty, tm, 15));
  if (/(?:^|\s)ل?(?:نص|منتصف)\s+الشهر(?=\s|$|[،,.؟?])/.test(t))
    return localDate(new Date(ty, td <= 15 ? tm - 1 : tm, 15));
  if (new RegExp(`(?:^|\\s)ل?اول\\s+الشهر\\s+${NEXT}(?=\\s|$|[،,.؟?])`).test(t))
    return localDate(new Date(ty, tm, 1));
  if (/(?:^|\s)ل?اول\s+الشهر(?=\s|$|[،,.؟?])/.test(t))
    return localDate(new Date(ty, td === 1 ? tm - 1 : tm, 1));
  if (new RegExp(`(?:^|\\s)ل?(?:اخر|نهايه)\\s+السنه\\s+${NEXT}(?=\\s|$|[،,.؟?])`).test(t))
    return localDate(new Date(ty + 1, 11, 31));
  if (/(?:^|\s)ل?(?:اخر|نهايه)\s+السنه(?=\s|$|[،,.؟?])/.test(t))
    return localDate(new Date(ty, 11, 31));
  if (new RegExp(`(?:^|\\s)ل?اول\\s+السنه\\s+${NEXT}(?=\\s|$|[،,.؟?])`).test(t))
    return localDate(new Date(ty + 1, 0, 1));
  if (/(?:^|\s)ل?اول\s+السنه(?=\s|$|[،,.؟?])/.test(t))
    return localDate(new Date(tm === 1 && td === 1 ? ty : ty + 1, 0, 1));
  // Round-17: «أول جمعة في يناير / آخر جمعة في الشهر / أول سبت
  // في الشهر الجاي» silently booked TODAY (bare weekday = today).
  const nthWd = t.match(new RegExp(`(?:^|\\s)ل?(اول|اخر)\\s+(الاحد|احد|الحد|حد|الاثنين|اثنين|الاتنين|اتنين|الثلاثاء|ثلاثاء|التلات|تلات|الاربعاء|اربعاء|الاربع|اربع|الخميس|خميس|الجمعه|جمعه|السبت|سبت)\\s+في\\s+(?:الشهر\\s+${NEXT}|الشهر|(${MONTHS.join('|')}))(?=\\s|$|[،,.؟?])`));
  if (nthWd) {
    const wd = WD_TOKEN[nthWd[2]];
    let y = ty; let m = tm;
    if (nthWd[3]) { m = MONTHS.indexOf(nthWd[3]) + 1; if (m < tm) y = ty + 1; }
    else if (new RegExp(`الشهر\\s+${NEXT}`).test(nthWd[0])) { const nm = new Date(ty, tm, 1); y = nm.getFullYear(); m = nm.getMonth() + 1; }
    if (nthWd[1] === 'اول') {
      const first = new Date(y, m - 1, 1);
      return localDate(new Date(y, m - 1, 1 + ((wd - first.getDay() + 7) % 7)));
    }
    const last = new Date(y, m, 0);
    return localDate(new Date(y, m - 1, last.getDate() - ((last.getDay() - wd + 7) % 7)));
  }
  const bareDay = t.match(/(?:^|\s)ل?يوم\s+(\d{1,2})(?:\s+من\s+الشهر)?(?=\s|$|[،,.؟?])/);
  if (bareDay) {
    const d = Number(bareDay[1]);
    if (d >= 1 && d <= 31) {
      const thisMonth = d >= td ? mk(ty, tm, d) : null;
      if (thisMonth) return thisMonth;
      const nm = new Date(ty, tm, 1);
      return mk(nm.getFullYear(), nm.getMonth() + 1, d);
    }
  }
  const addMonths = (n: number) => {
    const base = new Date(ty, tm - 1 + n, 1);
    const last = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
    return localDate(new Date(base.getFullYear(), base.getMonth(), Math.min(td, last)));
  };
  // «بعد شهر ويومين» — the day tail after a month offset counts.
  const tailM = t.match(/(?:شهرين|شهور|اشهر|شهر)\s+و\s*(اسبوعين|اسبوع|يومين|\d{1,3}\s*(?:ايام|يوم)|يوم)(?=\s|$|[،,.؟?])/);
  const tailDays = !tailM ? 0
    : tailM[1] === 'اسبوعين' ? 14 : tailM[1] === 'اسبوع' ? 7
    : tailM[1] === 'يومين' ? 2 : tailM[1] === 'يوم' ? 1
    : Math.min(365, Number(tailM[1].match(/\d+/)?.[0] || 0));
  const withTail = (date: string) => tailDays ? addDays(date, tailDays) : date;
  const pre = '(?:بعد|كمان|لبعد|لكمان)';
  if (new RegExp(`${pre}\\s+شهرين(?=\\s|$|[،,.؟?])`).test(t)) return withTail(addMonths(2));
  const mNum = t.match(new RegExp(`${pre}\\s+(\\d{1,2})\\s*(?:شهور|اشهر|شهر)(?=\\s|$|[،,.؟?])`));
  if (mNum) { const n = Number(mNum[1]); return n >= 1 && n <= 24 ? withTail(addMonths(n)) : null; }
  const mWord = t.match(new RegExp(`${pre}\\s+(تلات|ثلاث|تلاته|اربع|اربعه|خمس|خمسه|ست|سته)\\s+(?:شهور|اشهر)(?=\\s|$|[،,.؟?])`));
  if (mWord) return withTail(addMonths({ تلات: 3, ثلاث: 3, تلاته: 3, اربع: 4, اربعه: 4, خمس: 5, خمسه: 5, ست: 6, سته: 6 }[mWord[1]] as number));
  if (new RegExp(`${pre}\\s+شهر(?=\\s|$|[،,.؟?])`).test(t)) return withTail(addMonths(1));
  return null;
}
/** Round-14: an explicit date that cannot exist («31 فبراير»,
 * «29 فبراير» into a non-leap year, «31/4», ISO 2026-02-31).
 * explicitDateInQuestion returns null for these, which callers
 * read as "no date said" and silently used today/tomorrow. */
export function hasInvalidExplicitDate(question: string, today: string): boolean {
  const t = norm(arabicDigits(String(question || '')));
  const [ty, tm] = today.split('-').map(Number);
  if (!ty || !tm) return false;
  const bad = (y: number, m: number, d: number) => {
    if (m < 1 || m > 12 || d < 1 || d > 31) return false; // not a d/m date at all
    const s = localDate(new Date(y, m - 1, d));
    return Number(s.slice(5, 7)) !== m || Number(s.slice(8, 10)) !== d;
  };
  const iso = t.match(/(?<!\d)(\d{4})-(\d{2})-(\d{2})(?!\d)/);
  if (iso) return bad(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  const MONTHS = ['يناير', 'فبراير', 'مارس', 'ابريل', 'مايو', 'يونيو', 'يوليو', 'اغسطس', 'سبتمبر', 'اكتوبر', 'نوفمبر', 'ديسمبر'];
  const mn = t.match(new RegExp(`(?<!\\d)(\\d{1,2})\\s+(?:من\\s+)?(${MONTHS.join('|')})(?=\\s|$|[،,.؟?])`));
  if (mn) { const m = MONTHS.indexOf(mn[2]) + 1; return bad(m < tm ? ty + 1 : ty, m, Number(mn[1])); }
  const dm = t.match(/(?<![\d.])(\d{1,2})[/\-.](\d{1,2})(?:[/\-.](\d{2,4}))?(?![\d.])/);
  if (dm) {
    const d = Number(dm[1]); const m = Number(dm[2]);
    if (dm[3]) return bad(dm[3].length === 2 ? 2000 + Number(dm[3]) : Number(dm[3]), m, d);
    return bad(m < tm ? ty + 1 : ty, m, d);
  }
  return false;
}
/** Round-14: lesson duration Abdo said («ساعة ونص» 90, «ساعتين»
 * 120, «45 دقيقة», «نص ساعة» 30, «ساعة وربع» 75, «ساعة إلا
 * ربع» 45), or undefined. A bare clock hour («الساعة 9») and
 * «بعد ساعة» (a start offset, not a length) never match. */
export function parseDurationMinutes(question: string): number | undefined {
  const t = norm(arabicDigits(String(question || '')));
  const num = t.match(/(?<!\d)(\d{1,3})\s*(?:دقيقه|دقايق|دقائق)(?=\s|$|[،,.؟?])/);
  if (num) { const n = Number(num[1]); if (n >= 15 && n <= 240) return n; }
  if (/(?:^|\s)(?:لمده|مده)?\s*ساعتين(?=\s|$|[،,.؟?])/.test(t)) return 120;
  if (/ساعه\s+ونص(?=\s|$|[،,.؟?])/.test(t)) return 90;
  if (/ساعه\s+وربع(?=\s|$|[،,.؟?])/.test(t)) return 75;
  if (/ساعه\s+الا\s+ربع(?=\s|$|[،,.؟?])/.test(t)) return 45;
  if (/(?:^|\s)تلات\s+اربع\s+ساعه(?=\s|$|[،,.؟?])/.test(t)) return 45;
  if (/(?:^|\s)نص\s+ساعه(?=\s|$|[،,.؟?])/.test(t) && !/(?:بعد|كمان)\s+نص\s+ساعه/.test(t)) return 30;
  if (/(?:^|\s)ربع\s+ساعه(?=\s|$|[،,.؟?])/.test(t) && !/(?:بعد|كمان)\s+ربع\s+ساعه/.test(t)) return 15;
  if (/(?:لمده|مده)\s+ساعه(?=\s|$|[،,.؟?])/.test(t)) return 60;
  return undefined;
}
/** Round-14: Egyptian amount words («مية وخمسين» 150, «متين
 * وخمسين» 250, «ألف» 1000, «خمسة وعشرين» 25), or null. Only
 * used to ground/parse a payment amount, never on its own. */
export function amountWordsInQuestion(question: string): number | null {
  const t = ' ' + norm(arabicDigits(String(question || ''))).replace(/[،,.؟?]/g, ' ') + ' ';
  const ONES: Record<string, number> = { واحد: 1, واحده: 1, اتنين: 2, تلاته: 3, اربعه: 4, خمسه: 5, سته: 6, سبعه: 7, تمانيه: 8, تسعه: 9 };
  const TENS: Record<string, number> = { عشره: 10, عشرين: 20, تلاتين: 30, اربعين: 40, خمسين: 50, ستين: 60, سبعين: 70, تمانين: 80, تسعين: 90 };
  // Round-18: ميتين/تلاتمية/ربعمية spellings were dead (only
  // متين/تلتمية/ربعماية knew) — «دفعت ميتين» asked «دفع كام؟».
  const HUNDREDS: Record<string, number> = { ميه: 100, مائه: 100, متين: 200, ميتين: 200, تلتميه: 300, تلاتميه: 300, ربعمايه: 400, ربعميه: 400, اربعميه: 400, خمسميه: 500, ستميه: 600, سبعميه: 700, تمنميه: 800, تسعميه: 900, ثلاثمائه: 300, اربعمائه: 400, خمسمائه: 500, ستمائه: 600, سبعمائه: 700, ثمانمائه: 800, تسعمائه: 900, ستيه: 600 }; // round-19: ثلاثمائة/ستية
  const tail = (s: string): number | null => {
    s = s.trim().replace(/^و\s*/, '');
    if (!s) return 0;
    const parts = s.split(/\s+و\s*|\s+و(?=\S)/).map(x => x.trim()).filter(Boolean);
    let sum = 0;
    for (const part of parts) {
      const v = ONES[part] ?? TENS[part] ?? HUNDREDS[part];
      if (v === undefined) return null;
      sum += v;
    }
    return sum;
  };
  const keys = (o: Record<string, number>) => Object.keys(o).join('|');
  // Round-20: «300 إلا خمسين» = 250, «خمسمية إلا خمسين» = 450,
  // «ألف إلا ربع» = 750 — the إلا tail used to be dropped (or the
  // subtrahend alone returned), so local recorded the gross and a
  // correct model amount was stripped as ungrounded.
  // Round-21: multiplier forms were dead/wrong — «تلاتة آلاف» null
  // (swallowed as a due answer), «ست مية» read مية alone = 100,
  // «نص ألف»/«ربع ألف» read ألف alone = 1000.
  const MULT: Record<string, number> = { ...ONES, تلات: 3, اربع: 4, خمس: 5, ست: 6, سبع: 7, تمن: 8, تسع: 9, عشر: 10, عشره: 10 };
  const sub = t.match(new RegExp(`\\s(\\d+(?:\\.\\d+)?|(?:${keys(MULT)})\\s+(?:الاف|الف)|الفين|الف|${keys(HUNDREDS)}|${keys(TENS)})\\s+الا\\s+(\\d+(?:\\.\\d+)?|ربع|نص|${keys(HUNDREDS)}|${keys(TENS)}|${keys(ONES)})(?=\\s+(?:جنيه|كاش|انستا\s*باي|فودافون)|\\s*$)`));
  if (sub) {
    const base = /^\d/.test(sub[1]) ? Number(sub[1])
      : /\s(الاف|الف)$/.test(sub[1]) ? MULT[sub[1].split(/\s+/)[0]] * 1000
      : sub[1] === 'الفين' ? 2000 : sub[1] === 'الف' ? 1000
      : (HUNDREDS[sub[1]] ?? TENS[sub[1]]);
    // Round-21: إلا ربع/نص is a fraction of the UNIT (ربع ألف =
    // 250, ربع مية = 25), not of the base — «ألفين إلا ربع» is
    // 1750, «خمسمية إلا ربع» 475 (base/4 gave 1500/375).
    const unit = base >= 1000 ? 1000 : 100;
    const minus = /^\d/.test(sub[2]) ? Number(sub[2])
      : sub[2] === 'ربع' ? unit / 4 : sub[2] === 'نص' ? unit / 2
      : (HUNDREDS[sub[2]] ?? TENS[sub[2]] ?? ONES[sub[2]]);
    // «عشرة إلا ربع» is a clock, never 7.5 EGP.
    if (base > minus && minus > 0 && !(base < 100 && (sub[2] === 'ربع' || sub[2] === 'نص'))) return base - minus;
  }
  const fracFirst = t.match(/\s(نص|ربع)\s+الف(?=\s|$)/);
  if (fracFirst) return fracFirst[1] === 'نص' ? 500 : 250;
  // Round-22: «اتنين/تلاتة ألف» (singular after the multiplier)
  // read ألف alone = 1000.
  const multM = t.match(new RegExp(`\\s(${keys(MULT)})\\s+(الاف|الف|ميه|مائه)(?=\\s|$)([^0-9]{0,40}?)(?=\\s(?:جنيه|كاش|انستا\s*باي|فودافون)|$)`));
  if (multM) {
    const base = MULT[multM[1]] * (multM[2] === 'ميه' || multM[2] === 'مائه' ? 100 : 1000);
    const frac = /^\s*و\s*(نص|ربع)(?=\s|$)/.exec(multM[3] || '');
    if (frac) return base + (base >= 1000 ? (frac[1] === 'نص' ? 500 : 250)
      : (frac[1] === 'نص' ? 50 : 25));
    const rest = tail(multM[3] || '');
    return rest !== null ? base + rest : base;
  }
  const m = t.match(new RegExp(`\\s(?:(الفين|الف)|(${keys(HUNDREDS)}))(?=\\s|$)([^0-9]{0,40}?)(?=\\s(?:جنيه|كاش|انستا\s*باي|فودافون)|$)`));
  if (m) {
    const base = m[1] ? (m[1] === 'الفين' ? 2000 : 1000) : HUNDREDS[m[2]];
    // Round-20: «ألف ونص» = 1500, «مية ونص» = 150 — ونص/وربع is
    // half/quarter of the unit (500/250 after ألف, 50/25 after مية).
    const frac = /^\s*و\s*(نص|ربع)(?=\s|$)/.exec(m[3] || '');
    if (frac) return base + (base >= 1000 ? (frac[1] === 'نص' ? 500 : 250)
      : (frac[1] === 'نص' ? 50 : 25));
    const rest = tail(m[3] || '');
    if (rest !== null) return base + rest;
    return base;
  }
  const m2 = t.match(new RegExp(`\\s((?:${keys(ONES)})\\s+و\\s*(?:${keys(TENS)})|${keys(TENS)})(?=\\s+(?:جنيه|كاش|انستا\s*باي|فودافون)|\\s*$)`));
  if (m2) return tail(m2[1]);
  return null;
}
// ---------------------------------------------------------------- snapshot
export function buildAssistantSnapshot(d: any, now = new Date()) {
  // Mount-crash hardening: every collection below is .filter/.map-ed
  // on first render; a non-array (corrupt sync/import shape) becomes
  // empty instead of throwing Boody — and the whole app — down.
  d = { ...(d || {}) };
  for (const k of ['lessons','students','groups','payments','todos','homeworkAssignments','financeAccounts','financeTransactions','financeRecurring','financeInstallments','financeCategories','financeNotifications','lernstudioSets','certificates','notifications','schoolNotes','hodStudents','hodComplaints','hodActionPlans','hodVisits','inspirationMessages','devicePresences','pendingScheduledNotifications']) {
    // Null/primitive entries (corrupt sync) crashed goneStudentNames
    // (s.nameAr on null) and every raw .id/.groupId read below.
    d[k] = recs(d[k]);
  }
  const today = localDate(now);
  const tomorrow = addDays(today, 1);
  // Live sandbox 2026-12-22: home/calendar show PROJECTED standing
  // lessons (getLessonsForDate/getProjectedLessonsForRange) that may
  // have no stored row yet; the snapshot read only stored rows, so
  // «حصص النهاردة إيه؟» answered 0 with 2 lessons on screen and
  // delete/cancel found nothing to card. The view passes the same
  // projection as d.projectedLessons; merge it under explicit rows
  // (explicit wins by id and by group slot; a deleted/cancelled
  // explicit slot suppresses its projection). Dates/times normalize
  // first — a stored ISO datetime or DD/MM/YYYY never equalled
  // s.today, so today silently counted 0.
  const normLessonDT = (l: any) => {
    let date = String(l?.date || '');
    const dm = date.match(/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})/);
    if (/^\d{4}-\d{2}-\d{2}/.test(date)) date = date.slice(0, 10);
    else if (dm) date = `${dm[3]}-${dm[2].padStart(2, '0')}-${dm[1].padStart(2, '0')}`;
    const tm = String(l?.time || '').match(/^(\d{1,2}):(\d{2})/);
    const time = tm ? `${tm[1].padStart(2, '0')}:${tm[2]}` : l?.time;
    return date === l?.date && time === l?.time ? l : { ...l, date, time };
  };
  const explicitLessons = (d.lessons || []).map(normLessonDT);
  const slotOf = (l: any) => l?.groupId ? `${l.groupId}|${l.date}|${l.time}` : '';
  const suppressedSlots = new Set(explicitLessons
    .filter((l: any) => !live(l) || l.status === 'cancelled').map(slotOf).filter(Boolean));
  const explicitIds = new Set(explicitLessons.map((l: any) => l.id).filter(Boolean));
  const explicitSlots = new Set(explicitLessons.filter(live).map(slotOf).filter(Boolean));
  const projectedLessons = recs(d.projectedLessons).map(normLessonDT)
    .filter((l: any) => live(l) && l.status !== 'cancelled' && l.date >= today
      && !(l.id && explicitIds.has(l.id))
      && !(slotOf(l) && (explicitSlots.has(slotOf(l)) || suppressedSlots.has(slotOf(l)))))
    .map((l: any) => ({ ...l, projected: true }));
  const lessons = [...explicitLessons.filter(live), ...projectedLessons];
  const explicitLessonCount = explicitLessons.filter(live).length;
  const byWhen = (a: any, b: any) => (a.date + a.time).localeCompare(b.date + b.time);
  const archivedGroupIds = new Set((d.groups || []).filter(isArchivedRec).map((g: any) => g.id));
  const archivedStudentIds = new Set((d.students || []).filter(isArchivedRec).map((s: any) => s.id));
  // R38: a 1:1 group whose only student(s) are archived/deleted
  // (any spelling) — its group lessons resurrected her for Boody
  // («اعفي جودي» carded) although she no longer exists.
  // Perf 2026-12-22: index students/lessons once — the snapshot used to
  // re-filter all students per group/lesson and all lessons per student
  // profile (60 x full history) on every data change.
  const studentsByGroupId = new Map<string, any[]>();
  const studentByIdIdx = new Map<string, any>();
  const studentOrder = new WeakMap<object, number>();
  const deadStudentIds = new Set<string>();
  (d.students || []).forEach((s: any, sIdx: number) => { studentOrder.set(s, sIdx);
    for (const gid of getStudentGroupIds(s)) { // two-groups membership
      const arr = studentsByGroupId.get(gid);
      if (arr) arr.push(s); else studentsByGroupId.set(gid, [s]);
    }
    if (s.id && !studentByIdIdx.has(s.id)) studentByIdIdx.set(s.id, s);
    if (s.id && !live(s)) deadStudentIds.add(s.id);
  });
  const deadGroupIds38 = new Set<string>();
  for (const g of (d.groups || [])) {
    const roster = studentsByGroupId.get(g.id) || [];
    if (roster.length && !roster.some((s: any) => live(s) && !isArchivedRec(s))) deadGroupIds38.add(g.id);
  }
  const deadLesson38 = (l: any) => archivedGroupIds.has(l.groupId) || deadGroupIds38.has(l.groupId)
    || (l.studentId && (archivedStudentIds.has(l.studentId) || deadStudentIds.has(l.studentId)));
  // Archived = doesn't exist: its future lessons are not upcoming/next.
  const upcoming = lessons.filter((l: any) => l.date >= today && l.status !== 'cancelled'
    && !deadLesson38(l)).sort(byWhen).slice(0, 60);
  const recent = lessons.filter((l: any) => l.date < today
    && !deadLesson38(l)).sort((a: any, b: any) => byWhen(b, a)).slice(0, 40);
  const due = (d.payments || []).filter((p: any) => live(p) && p.status !== 'paid' && (p.amountDue || 0) > (p.amountPaid || 0)
    && !(p.studentId && (archivedStudentIds.has(p.studentId) || deadStudentIds.has(p.studentId)))); // R38 deleted student's due resurrects
  const students = (d.students || []).filter(live);
  const groups = (d.groups || []).filter(live);
  const groupName = new Map(groups.map((g: any) => [g.id, g.name]));
  const groupById = new Map<string, any>(groups.map((g: any) => [g.id, g]));
  const rosterFor = (l: any) => {
    const marked = l.report?.studentAttendance || l.attendance || {};
    const grp = groupById.get(l.groupId);
    const rosterPool = l.groupId
      ? [...(studentsByGroupId.get(l.groupId) || []),
         ...(l.studentId && studentByIdIdx.has(l.studentId) && studentByIdIdx.get(l.studentId).groupId !== l.groupId
           ? [studentByIdIdx.get(l.studentId)] : [])]
          .sort((a: any, b: any) => (studentOrder.get(a) ?? 0) - (studentOrder.get(b) ?? 0))
      : students;
    return rosterPool.filter((st: any) => live(st) && !isArchivedRec(st)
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
      ? (studentsByGroupId.get(l.groupId) || []).filter((st: any) => live(st) && !isArchivedRec(st) && studentBelongsToGroup(st, l.groupId))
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
    ...(l.projected ? { projected: true } : {}),
    date: l.date, weekday: weekdayAr(l.date),
    time: l.time, duration: l.durationMinutes, type: l.type, status: l.status,
    // Parity with isEffectivelyOfflineLesson: type offline, or an
    // untargeted group lesson of an offline group. in_person alone
    // is NOT offline for auto-pay.
    offline: String(l.type||'').trim().toLowerCase() === 'offline' || !!(l.groupId && !l.studentId && String(groupById.get(l.groupId)?.type||'').trim().toLowerCase() === 'offline'), // round-26 dirty case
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
    // R46: homework-done check never rode the snapshot, so «عملت
    // الواجب؟/مين ما عملش؟» had no truth to read. Report shape
    // (yes/no/partial/none) wins; top-level boolean (parity
    // executor legacy) normalizes to yes/no.
    homeworkDone: (() => {
      const out: Record<string, string> = {};
      const put = (id: string, v: any) => {
        const s = v === true ? 'yes' : v === false ? 'no'
          : ['yes', 'no', 'partial', 'none'].includes(String(v || '').trim().toLowerCase())
            ? String(v).trim().toLowerCase() : '';
        if (id && s) out[id] = s;
      };
      if (l.studentHomeworkDone && typeof l.studentHomeworkDone === 'object')
        for (const [id, v] of Object.entries(l.studentHomeworkDone)) put(id, v);
      if (l.report?.studentHomeworkDone && typeof l.report.studentHomeworkDone === 'object')
        for (const [id, v] of Object.entries(l.report.studentHomeworkDone)) put(id, v);
      return Object.keys(out).length ? out : undefined;
    })(),
    // R47: grades never rode the snapshot, so «درجتها ايه؟»
    // answered attendance and «جابت درجة كام؟» was NULL. Report
    // grade maps (what portal/report read) win; performance
    // scores (parity-executor legacy) fill gaps.
    grades: (() => {
      const out: Record<string, any> = {};
      const put = (id: string, kind: string, v: any) => {
        const n = typeof v === 'number' ? v
          : typeof v === 'string' && v.trim() !== '' ? Number(v) : NaN;
        if (id && Number.isFinite(n)) (out[id] ||= {})[kind] = n;
      };
      for (const src of [l.studentPerformance, l.report?.studentPerformance])
        if (src && typeof src === 'object')
          for (const [id, pf] of Object.entries<any>(src)) {
            put(id, 'exam', pf?.examScore); put(id, 'dictation', pf?.dictationScore);
            put(id, 'homework', pf?.homeworkScore);
          }
      const maps: [string, any][] = [['exam', l.report?.studentExamGrade],
        ['dictation', l.report?.studentDictationGrade],
        ['homework', l.report?.studentHomeworkGrade]];
      for (const [kind, m] of maps)
        if (m && typeof m === 'object')
          for (const [id, v] of Object.entries(m)) put(id, kind, v);
      return Object.keys(out).length ? out : undefined;
    })(),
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
      lessons: explicitLessonCount, sets: (d.lernstudioSets || []).length, certificates: (d.certificates || []).length,
    },
    // No phone numbers ever leave the device in an assistant prompt.
    students: students.slice(0, 100).map((s: any) => isArchivedRec(s)
      ? { id: s.id, name: s.nameAr || s.name, archived: true }
      : {
        id: s.id, name: s.nameAr || s.name, nameEn: s.nameEn || s.name, group: groupName.get(s.groupId) || '',
        extraGroups: normalizeExtraGroupIds(s.extraGroupIds, s.groupId).map((gid: string) => groupName.get(gid) || gid),
        grade: s.schoolGrade || s.grade, archived: false, level: s.level,
        // R48: «مدرستها ايه؟/ساكنة فين؟» NULL — recorded only.
        school: s.school || s.schoolName || undefined,
        curriculumType: s.curriculumType ? String(s.curriculumType).slice(0, 120) : undefined,
        // R49: «بدأت معايا امتى؟» NULL — joinedDate never rode.
        joinedDate: typeof s.joinedDate === 'string' && s.joinedDate ? s.joinedDate.slice(0, 10) : undefined,
        // R50: «عمرها كام؟/ولي أمرها مين؟» NULL — recorded only.
        age: typeof s.age === 'number' && s.age > 0 ? s.age : undefined,
        birthDate: typeof s.birthDate === 'string' && s.birthDate ? s.birthDate.slice(0, 10) : undefined,
        parentName: s.parentName ? scrubPhones(String(s.parentName)).slice(0, 60) : undefined,
        address: s.address || s.city || undefined,
        // Gender for pronoun resolution («ليها» vs «ليه») — only the
        // recorded value, never guessed from the name.
        gender: s.gender === 'female' || s.gender === 'male' ? s.gender : undefined,
        paymentPlan: s.paymentPlan, bundleSize: s.bundleSize, advanceBalance: s.advanceBalance || 0,
        hasParentPhone: !!(s.parentPhone && String(s.parentPhone).replace(/\D/g, '').length >= 10),
        // Round-30: his OWN rhythm (undefined = inherits the group).
        scheduleRecurrence: s.scheduleRecurrence ? normRecurrence(s.scheduleRecurrence) : undefined,
        notes: s.notes ? scrubPortalUrls(scrubPhones(String(s.notes))).slice(0, 120) : undefined,
      }),
    // R38: exact names of deleted students (name only, never in
    // the prompt student list) so resolution never falls back to
    // a live namesake («اعفي جودي محمود» deleted -> جودي حسام).
    goneStudentNames: (d.students || []).filter((s: any) => !live(s))
      .flatMap((s: any) => [s.nameAr, s.name, s.nameEn]).filter(Boolean),
    groups: groups.map((g: any) => ({
      id: g.id, name: g.name, grade: g.grade, type: g.type, days: g.scheduleDays, time: g.scheduleTime,
      price: g.monthlyPackagePrice, pricePerSession: g.pricePerSession, sessionCount: g.sessionCount, archived: isArchivedRec(g),
      // Round-29: recurrence never rode the snapshot, so «مواعيدها
      // ايه / هل كل أسبوعين؟» could not answer and no action could
      // change it. Normalized (dirty ' Biweekly_A ' included).
      scheduleRecurrence: normRecurrence(g.scheduleRecurrence),
      students: (studentsByGroupId.get(g.id) || []).filter((s: any) => live(s) && studentBelongsToGroup(s, g.id) && !isArchivedRec(s)).map((s: any) => s.nameAr || s.name),
      slots: (Array.isArray(g.schedules) && g.schedules.length ? g.schedules.filter((x: any) => x && typeof x === 'object') : (Array.isArray(g.scheduleDays) ? g.scheduleDays : []).map((day: string) => ({ day,
          time: g.scheduleDayTimes?.[day]
            || Object.entries(g.scheduleDayTimes || {}).find(([k]) => slotWeekday(k) === slotWeekday(day))?.[1]
            || g.scheduleTime })))
        .map((slot: any) => ({ weekday: slotWeekday(slot.day), day: slot.day, time: slot.time })),
    })),
    upcomingLessons: upcoming.map(lessonView),
    // Round-36: cancelled FUTURE lessons were invisible, so
    // «حصة X الجاية اتلغت» could not be read truthfully.
    cancelledLessons: lessons.filter((l: any) => l.date >= today && l.status === 'cancelled'
      && !deadLesson38(l))
      .sort(byWhen).slice(0, 20).map(lessonView),
    recentLessons: recent.map(lessonView),
    // Round-19: a payment row without studentName printed
    // «undefined 600» in the due list — resolve from the roster.
    duePayments: due.slice(0, 40).map((p: any) => ({
      id: p.id, studentId: p.studentId,
      student: p.studentName || students.find((x: any) => x.id === p.studentId)?.nameAr
        || students.find((x: any) => x.id === p.studentId)?.name || '',
      group: p.groupName || groupName.get(p.groupId) || '', due: p.amountDue, paid: p.amountPaid,
      remaining: (p.amountDue || 0) - (p.amountPaid || 0), status: p.status, dueDate: p.dueDate,
    })),
    todos: (d.todos || []).filter((t: any) => live(t) && !t.completed).sort((a:any,b:any)=>String(a.dueDate||'9999').localeCompare(String(b.dueDate||'9999'))).slice(0, 30)
      .map((t: any) => ({ id: t.id, text: scrubPortalUrls(scrubPhones(String(t.text || ''))), dueDate: t.dueDate, overdue: !!t.dueDate && t.dueDate < today })),
    // Soonest due first before the cap: input order used to push
    // overdue homework past slice(30), so the background alert and
    // watch finding missed it entirely (team 19).
    homework: (d.homeworkAssignments || []).filter((h: any) => live(h) && h.isActive !== false && h.status !== 'closed')
      .sort((a: any, b: any) => String(a.dueDate || a.deadline || '9999').localeCompare(String(b.dueDate || b.deadline || '9999')))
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
  // Uncapped aggregates for background alerts/findings (team 19):
  // duePayments caps at 40 and homework at 30 for the prompt, and a
  // named-student watch past the cap reported «مفيش مستحق» falsely.
  snapshot.dueByStudent = Object.fromEntries(dueByStudent);
  // Uncapped paid totals so «دفعت كام؟» answers what was PAID, not
  // the remaining due (team-16 partial; paymentRecords caps at 30).
  const paidByStudent = new Map<string, number>();
  (d.payments || []).filter(live).forEach((x: any) => {
    const k = x.studentId || x.studentName;
    if (k && Number(x.amountPaid) > 0) paidByStudent.set(k, (paidByStudent.get(k) || 0) + Number(x.amountPaid));
  });
  snapshot.paidByStudent = Object.fromEntries(paidByStudent);
  if (!canonDue) snapshot.dueTotals = { count: due.length,
    total: due.reduce((a: number, p: any) => a + Math.max(0, (p.amountDue || 0) - (p.amountPaid || 0)), 0),
    biggest: [...due].sort((a: any, b: any) => ((b.amountDue || 0) - (b.amountPaid || 0)) - ((a.amountDue || 0) - (a.amountPaid || 0)))
      .slice(0, 1).map((p: any) => ({ student: p.studentName || students.find((x: any) => x.id === p.studentId)?.nameAr || students.find((x: any) => x.id === p.studentId)?.name || '', group: p.groupName || groupName.get(p.groupId) || '', remaining: (p.amountDue || 0) - (p.amountPaid || 0) }))[0] || null };
  snapshot.homeworkOverdueCount = (d.homeworkAssignments || [])
    .filter((h: any) => live(h) && h.isActive !== false && h.status !== 'closed'
      && (h.dueDate || h.deadline) && (h.dueDate || h.deadline) < today
      && !(Number(h.assignedStudents?.length) > 0
        && Number(h.submissions ? Object.keys(h.submissions).length : (h.submittedStudentIds?.length ?? h.completedBy?.length)) >= Number(h.assignedStudents.length))).length;
  const lessonsByGroupId = new Map<string, any[]>();
  const lessonsByStudentId = new Map<string, any[]>();
  lessons.forEach((l: any, idx: number) => {
    const tagged = { l, idx };
    if (l.groupId) { const a = lessonsByGroupId.get(l.groupId); if (a) a.push(tagged); else lessonsByGroupId.set(l.groupId, [tagged]); }
    if (l.studentId) { const a = lessonsByStudentId.get(l.studentId); if (a) a.push(tagged); else lessonsByStudentId.set(l.studentId, [tagged]); }
  });
  snapshot.studentProfiles = students.filter((st: any) => !isArchivedRec(st)).slice(0, 60).map((st: any) => {
    const mineTagged = [...(st.groupId ? lessonsByGroupId.get(st.groupId) || [] : []), ...(lessonsByStudentId.get(st.id) || [])]
      .sort((a: any, b: any) => a.idx - b.idx);
    const mine: any[] = [];
    let lastIdx = -1;
    for (const t of mineTagged) { if (t.idx !== lastIdx) { mine.push(t.l); lastIdx = t.idx; } }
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
      school: st.school ? String(st.school).slice(0, 120) : undefined,
      curriculumType: st.curriculumType ? String(st.curriculumType).slice(0, 120) : undefined,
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
  const missingRec = recLessons.filter((l: any) => !hasRec(l));
  snapshot.recordings = {
    recentCompleted: recLessons.length,
    withRecording: recLessons.filter(hasRec).length,
    // missing/missingLessons stay capped for the prompt, but the
    // background alert must quote the REAL count, not the cap (8).
    missingCount: missingRec.length,
    // Uncapped per-group count: missingLessons caps at 8, so a group
    // whose missing lessons sat past the cap read «مربوطة» (team 19).
    missingByGroup: missingRec.reduce((acc: Record<string, number>, l: any) => {
      const g = l.groupName || groupName.get(l.groupId) || '';
      acc[g] = (acc[g] || 0) + 1; return acc;
    }, {}),
    missingIds: missingRec.map((l: any) => l.id),
    missing: missingRec.slice(0, 8)
      .map((l: any) => `${l.groupName || groupName.get(l.groupId) || ''} ${l.date}`),
    missingLessons: missingRec.slice(0, 8)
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
    .slice(0, 30).map((x: any) => ({ id: x.id,
      // Round-28: nameless rows printed «undefined دفع» — resolve
      // from the roster like duePayments (round-19).
      student: x.studentName || students.find((st: any) => st.id === x.studentId)?.nameAr
        || students.find((st: any) => st.id === x.studentId)?.name || '',
      group: x.groupName || groupName.get(x.groupId) || '',
      due: x.amountDue, paid: x.amountPaid, status: x.status, date: x.paidDate || x.date }));
  snapshot.dueCyclesDetail = canonDue ? canonDue.slice(0, 30).map((c: any) => ({
    studentId: c.studentId, student: c.studentName, group: c.groupName, amountDue: c.amountDue })) : [];
  snapshot.financeNotifications = (d.financeNotifications || []).filter(live).slice(0, 20)
    .map((x: any) => ({ id: x.id, title: x.title, read: !!x.read }));
  snapshot.inspirationMessages = recs(d.inspirationMessages).slice(0, 30)
    .map((x: any) => ({ id: x.id, text: String(x.text || '').slice(0, 160), favorite: !!x.isFavorite }));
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
    inspiration: d.inspirationSettings, worship: getWorshipSettings(),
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
  // Corrupt/partial snapshot must not crash the background pass.
  s = { upcomingLessons: [], recentLessons: [], duePayments: [], todos: [], homework: [], weekAhead: [], today: '', tomorrow: '', ...(s || {}) };
  for (const k of ['upcomingLessons', 'recentLessons', 'duePayments', 'todos', 'homework', 'weekAhead'])
    if (!Array.isArray(s[k])) s[k] = [];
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
  const hwOpen = (h: any) => !(Number(h.students) > 0 && Number(h.submitted) >= Number(h.students));
  const homeworkSoon = s.homework.filter((h: any) => h.dueDate && h.dueDate >= s.today && h.dueDate <= addDays(s.today, 2) && hwOpen(h));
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
    recordingsMissing: s.recordings?.missingCount ?? s.recordings?.missing?.length ?? 0,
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

/** A stored timestamp is usable only finite and sane (<= year 2100):
 * Infinity/9e15 survived reload before and rendered «Invalid Date». */
const saneTaskTs = (v: any): number | undefined => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 && n <= 4102444800000 ? n : undefined;
};
export function normalizeBoodyTasks(raw: any): BoodyTask[] {
  if (!Array.isArray(raw)) return [];
  const kinds: BoodyTaskKind[] = ['follow', 'remind', 'watch', 'think'];
  const cleaned = raw.filter((t: any) => t && typeof t.text === 'string' && t.text.trim())
    .map((t: any, i: number) => {
      const finding = t.lastFinding ? scrubPortalUrls(scrubPhones(String(t.lastFinding))).trim().slice(0, 240) : '';
      return {
        id: String(t.id || `task-${saneTaskTs(t.createdAt) || 0}-${i}`).slice(0, 80),
        text: scrubPortalUrls(scrubPhones(String(t.text))).trim().slice(0, 200),
        kind: kinds.includes(t.kind) ? t.kind : 'follow',
        createdAt: saneTaskTs(t.createdAt) || 0,
        ...(saneTaskTs(t.dueAt) ? { dueAt: saneTaskTs(t.dueAt) } : {}),
        status: ['active', 'done', 'cancelled'].includes(t.status) ? t.status : 'active',
        ...(saneTaskTs(t.lastCheckedAt) ? { lastCheckedAt: saneTaskTs(t.lastCheckedAt) } : {}),
        ...(finding ? { lastFinding: finding } : {}),
        ...(finding && saneTaskTs(t.findingAt) ? { findingAt: saneTaskTs(t.findingAt) } : {}),
      } as BoodyTask;
    })
    // Text that was only a phone/portal link scrubs to nothing — a
    // blank task would alert/list as an empty line forever.
    .filter((t: BoodyTask) => t.status === 'active' && t.text.trim())
    .slice(-30);
  // Ids must be truly unique: [a, a, a-1] used to yield [a, a-1, a-1],
  // so cancel/complete by id removed two tasks at once.
  const used = new Set<string>();
  return cleaned.map((t, i) => {
    let id = t.id;
    // Suffix must advance: [x, x-2-2, x] regenerated x-2-2 forever
    // (team 19) — a corrupt stored list hung Boody on mount.
    for (let n = 1; used.has(id); n++) id = `${t.id}-${i}-${used.size}-${n}`;
    used.add(id);
    return id === t.id ? t : { ...t, id };
  });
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
    // Round-2: «كمان ساعة/10 دقايق», «بعد ربع ساعة», «بعد أسبوع /
    // الأسبوع الجاي» all used to fall to tomorrow-09:00 silently.
    const relMin = digits.match(/(?:بعد|كمان)\s+(\d+)\s*(دقيقة|دقائق|دقايق|ساعة|ساعات)/u);
    if (/بعد\s+ساعتين|كمان\s+ساعتين/u.test(text)) dueAt = now.getTime() + 2 * 3600e3;
    else if (/بعد\s+نص\s+ساعة|كمان\s+نص\s+ساعة/u.test(text)) dueAt = now.getTime() + 1800e3;
    else if (/بعد\s+ربع\s+ساعة|كمان\s+ربع\s+ساعة/u.test(text)) dueAt = now.getTime() + 900e3;
    else if (/بعد\s+ساعة|كمان\s+ساعة/u.test(text)) dueAt = now.getTime() + 3600e3;
    else if (relMin) dueAt = now.getTime() + Number(relMin[1]) * (/ساع/.test(relMin[2]) ? 3600e3 : 60e3);
    else if (explicitDateInQuestion(text, localDate(now)))
      dueAt = atClock(new Date(explicitDateInQuestion(text, localDate(now)) + 'T12:00:00')).getTime(); // round-13
    else if (relativeDayOffset(text) !== null)
      dueAt = atClock(new Date(now.getFullYear(), now.getMonth(), now.getDate() + (relativeDayOffset(text) as number))).getTime();
    else if (/بعد\s+أسبوع|بعد\s+اسبوع|الأسبوع\s+الجاي|الاسبوع\s+الجاي/u.test(text))
      dueAt = atClock(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 7)).getTime();
    else if (/بعد\s+يومين/u.test(text)) dueAt = atClock(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2)).getTime();
    else if (after) dueAt = /يوم|ايام|أيام/.test(after[2])
      ? atClock(new Date(now.getFullYear(), now.getMonth(), now.getDate() + Number(after[1]))).getTime()
      : now.getTime() + Number(after[1]) * (/ساع/.test(after[2]) ? 3600e3 : 60e3);
    else if (/بعد\s+بعد\s+(?:بكرة|بكره)/u.test(text)) dueAt = atClock(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 3)).getTime();
    else if (/بعد بكرة|بعد بكره|بعد غدا/u.test(text)) dueAt = atClock(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 2)).getTime();
    else if (/بكرة|بكره|غدًا|غدا/u.test(text)) dueAt = atClock(new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1)).getTime();
    else if (/النهاردة|النهارده|اليوم/u.test(text)) {
      const d = wc.time ? atClock(new Date(now)) : new Date(now.getFullYear(), now.getMonth(), now.getDate(), 21, 0, 0, 0);
      if (d.getTime() <= now.getTime()) d.setDate(d.getDate() + 1);
      dueAt = d.getTime();
    }
    else if (!wc.time && /بالليل|بليل/u.test(text) && !/بكرة|بكره/u.test(text)) {
      const d = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 21, 0, 0, 0);
      if (d.getTime() <= now.getTime()) d.setDate(d.getDate() + 1);
      dueAt = d.getTime();
    }
    else if (wc.weekday !== undefined) {
      const d = atClock(new Date(now));
      let add = nextWeekdayOffset(text, wc.weekday, now.getDay());
      if (add === 0 && d.getTime() <= now.getTime()) add = 7;
      d.setDate(d.getDate() + add); dueAt = d.getTime();
    }
    else if (wc.time) {
      const d = atClock(new Date(now));
      if (d.getTime() <= now.getTime()) d.setDate(d.getDate() + 1);
      dueAt = d.getTime();
    }
    // remind AND think need a due time or they can never surface:
    // a think task has no observable finding, so without a due card
    // it was accepted and then silently never mentioned again.
    if ((kind === 'remind' || kind === 'think') && !dueAt) { const d = new Date(now); d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0); dueAt = d.getTime(); }
    // Absurd horizon («بعد 999999 يوم»): addBoodyTask dropped the
    // insane dueAt and the remind silently never surfaced (team 19).
    // Not a task — let the normal pipeline clarify instead.
    if (dueAt && (!saneTaskTs(dueAt) || dueAt - now.getTime() > 3660 * 86400e3)) return null;
    const cleanText = scrubPortalUrls(scrubPhones(text)).trim().slice(0, 200);
    // Text that was only a phone/portal link scrubs to a placeholder:
    // «فكرتك: [رقم محجوب]» is not a task Abdo asked for.
    if (cleanText.replace(/\[(?:رقم|رابط بوابة) محجوب\]/g, '').trim().length < 3) return null;
    return { text: cleanText, kind, ...(dueAt ? { dueAt } : {}) };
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
  // Round-14: remind tasks are labelled «تذكير», so «الغي تذكير
  // اكلم جودي» must cancel one too.
  if (!/مهمة|متابعة|مراقبة|تذكير|متتابعش/u.test(t)) return null;
  const active = tasks.filter(x => x.status === 'active');
  const num = arabicDigits(t).match(/(?:مهمة|متابعة|تذكير|رقم)\s*(\d+)/u);
  if (num) return active[Number(num[1]) - 1] || null;
  const rest = norm(t.replace(/^(?:الغي|الغى|وقف|امسح|شيل|خلاص\s+متتابعش|متتابعش)\s*(?:ال)?(?:متابعة|مهمة|مراقبة|تذكير)?\s*(?:بتاع|بتاعة)?\s*/u, ''));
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
export function addBoodyTask(tasks: BoodyTask[], req: { text: string; kind: BoodyTaskKind; dueAt?: number }, now = Date.now()): { tasks: BoodyTask[]; task: BoodyTask; duplicate: boolean; updated?: boolean; dropped?: BoodyTask } {
  // remind/think with no (or an insane) dueAt can never surface —
  // the model add_task path sent exactly that and the task was
  // accepted then never mentioned again (team 19). Same default
  // as a bare «فكرني»: tomorrow 09:00 local.
  let dueAt = saneTaskTs(req.dueAt);
  if ((req.kind === 'remind' || req.kind === 'think') && !dueAt) {
    const base = saneTaskTs(now) || Date.now();
    const d = new Date(base); d.setDate(d.getDate() + 1); d.setHours(9, 0, 0, 0);
    dueAt = d.getTime();
  }
  const active = tasks.filter(t => t.status === 'active');
  const dup = active.find(t => norm(t.text) === norm(req.text));
  if (dup) {
    // Same words, new kind/time («فكرني بعد ساعة» after «فكرني بكرة»,
    // or a model add_task with a new dueDate): update the existing
    // task instead of silently keeping the old time.
    if (dup.kind === req.kind && (dup.dueAt || undefined) === dueAt)
      return { tasks, task: dup, duplicate: true };
    const task: BoodyTask = { ...dup, kind: req.kind, ...(dueAt ? { dueAt } : { dueAt: undefined }) };
    return { tasks: active.map(t => t.id === dup.id ? task : t), task, duplicate: true, updated: true };
  }
  const task: BoodyTask = { id: `task-${now}-${tasks.length}-${++boodyTaskSeq}`, text: scrubPortalUrls(scrubPhones(req.text)).trim().slice(0, 200), kind: req.kind, createdAt: saneTaskTs(now) || Date.now(), status: 'active', ...(dueAt ? { dueAt } : {}) };
  const kept = [...active, task].slice(-30);
  // The 30-task cap used to evict the oldest active task silently.
  const dropped = kept.length < active.length + 1 ? active[0] : undefined;
  return { tasks: kept, task, duplicate: false, ...(dropped ? { dropped } : {}) };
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
export const isBoodyQuietTime = (now = new Date()) => {
  const m = cairoMinutes(now);
  // Fail closed: an invalid clock must never read as «not quiet».
  return !Number.isFinite(m) || m < 390 || m >= 1290;
};
export const shouldRunBoodyBackgroundCheck = (lastAt: number, now = Date.now(), intervalMs = BOODY_BG_INTERVAL_MS) =>
  // A future/corrupt lastAt (clock skew, restored state) must not
  // disable background checks until that future moment arrives.
  !Number.isFinite(lastAt) || lastAt <= 0 || lastAt > now || now - lastAt >= intervalMs;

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
      // Uncapped aggregate wins: duePayments caps at 40, so a named
      // student past the cap read «مفيش مستحق» while owing (team 19).
      const agg = s.dueByStudent?.[named.id] ?? s.dueByStudent?.[named.name];
      const total = typeof agg === 'number' ? agg
        : mine.reduce((a: number, x: any) => a + (x.remaining || 0), 0);
      return total > 0 ? `${named.name} علي${named.gender === 'female' ? 'ها' : 'ه'} ${total} جنيه مستحقة.` : `مفيش مستحق على ${named.name} دلوقتي.`;
    }
    return i.dueCount ? `${i.dueCount} دفعة مستحقة بإجمالي ${i.dueTotal} جنيه.` : 'مفيش دفعات مستحقة دلوقتي.';
  }
  if (/تسجيل/.test(t)) {
    const namedGroup = (s.groups || []).find((g: any) => !g.archived
      && nameTokens(String(g.name || '')).some((tok: string) => tok.length > 2 && nameTokens(task.text).includes(tok)));
    if (namedGroup) {
      // missingLessons carries the group per lesson; the capped
      // missing strings could also substring-match a longer name.
      const mine = (s.recordings?.missingLessons || []).filter((x: any) => x.group === namedGroup.name);
      const legacy = (s.recordings?.missing || []).filter((x: string) => x.startsWith(`${namedGroup.name} `));
      // missingByGroup is uncapped; the lists cap at 8 (team 19).
      const count = Math.max(Number(s.recordings?.missingByGroup?.[namedGroup.name]) || 0, mine.length, legacy.length);
      return count ? `${count} حصة لـ ${namedGroup.name} تسجيلها لسه مش مربوط.` : `تسجيلات ${namedGroup.name} الأخيرة مربوطة.`;
    }
    return i.recordingsMissing ? `${i.recordingsMissing} حصة خلصت وتسجيلها لسه مش مربوط.` : 'كل التسجيلات الأخيرة مربوطة.';
  }
  if (/واجب/.test(t)) {
    const overdue = Math.max(Number(s.homeworkOverdueCount) || 0,
      (s.homework || []).filter((h: any) => h.dueDate && h.dueDate < s.today
        && !(Number(h.students) > 0 && Number(h.submitted) >= Number(h.students))).length);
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
export function boodyBackgroundCheck(s: any, tasks: BoodyTask[], opts: { now?: Date; seenKeys?: string[]; pendingConfirmations?: number | string[] } = {}) {
  s = s || {};
  tasks = Array.isArray(tasks) ? tasks : [];
  const now = opts.now || new Date();
  // Invalid clock: fail closed and touch nothing — lastCheckedAt
  // used to persist as NaN/null and findings could advance unseen.
  if (!Number.isFinite(now.getTime())) {
    const seen0 = (opts.seenKeys || []).filter(k => typeof k === 'string');
    return { alerts: [] as BoodyAlert[], fresh: [] as BoodyAlert[], dueTasks: [] as BoodyTask[],
      tasks: tasks.filter(t => t.status === 'active'), quiet: true, seenKeys: seen0, fingerprint: '' };
  }
  const quiet = isBoodyQuietTime(now);
  // The view's snapshot can be hours old (no data change = no rebuild):
  // re-derive insights against the real today so a check after
  // midnight does not alert on yesterday's «today». Snapshot fields
  // themselves (due list, homework) still come from the last build.
  const today = Number.isFinite(now.getTime()) ? localDate(now) : s.today;
  const live = s.today === today ? s : { ...s, today, tomorrow: addDays(today, 1) };
  const i = deriveInsights(live, {}, now);
  const snap = { ...live, insights: i };
  const alerts: BoodyAlert[] = [];
  const nowMin = now.getHours() * 60 + now.getMinutes();
  const soon = (s.upcomingLessons || []).find((l: any) => l.date === today
    && !['completed', 'cancelled'].includes(l.status)
    && mins(l.time) - nowMin >= 0 && mins(l.time) - nowMin <= 60);
  if (soon) alerts.push({ key: `lesson-soon:${soon.id || `${soon.date}:${soon.time}:${soon.group}`}`, text: `حصتك الجاية قربت: ${soon.group} الساعة ${soon.time}.` });
  // Alert keys carry identities, not just counts: one due payment
  // settling while another appears (same count/total) is a real
  // change and must alert; count-only keys swallowed it.
  if (i.dueCount) {
    const ids = (s.dueCyclesDetail?.length ? s.dueCyclesDetail.map((c: any) => c.studentId)
      : (s.duePayments || []).map((x: any) => x.id || x.studentId)).filter(Boolean).sort().join('|');
    alerts.push({ key: `due:${i.dueCount}:${i.dueTotal}:${ids}`, text: `${i.dueCount} دفعة مستحقة بإجمالي ${i.dueTotal} جنيه — قولي «مين عليه فلوس؟» للتفاصيل.` });
  }
  if (i.recordingsMissing) alerts.push({ key: `rec:${i.recordingsMissing}:${(s.recordings?.missingIds || s.recordings?.missing || []).join('|')}`, text: `${i.recordingsMissing} حصة خلصت وتسجيلها لسه مش مربوط.` });
  const overdueHwList = (s.homework || []).filter((h: any) => h.dueDate && h.dueDate < today
    && !(Number(h.students) > 0 && Number(h.submitted) >= Number(h.students)));
  // homework list caps at 30; homeworkOverdueCount is uncapped.
  // Max of both: the aggregate is snapshot-day, the list catches
  // homework that turned overdue after midnight (team 19).
  const overdueHwCount = Math.max(Number(s.homeworkOverdueCount) || 0, overdueHwList.length);
  if (overdueHwCount) alerts.push({ key: `hw-overdue:${overdueHwCount}:${overdueHwList.map((h: any) => h.id || h.title).sort().join('|')}`, text: `${overdueHwCount} واجب عدّى ميعاده ولسه مفتوح.` });
  if (i.completedWithoutReport) alerts.push({ key: `noreport:${i.completedWithoutReport}:${(i.completedWithoutReportList || []).join('|')}`, text: `${i.completedWithoutReport} حصة خلصت من غير تقرير.` });
  const pendingIds = Array.isArray(opts.pendingConfirmations) ? opts.pendingConfirmations.filter(Boolean) : null;
  // -1 / 1.5 / NaN used to alert «عندك -1 حاجة» (team 19).
  const pendingCount = pendingIds ? pendingIds.length
    : Math.max(0, Math.floor(Number(opts.pendingConfirmations) || 0));
  if (pendingCount) alerts.push({ key: `pending:${pendingCount}:${pendingIds ? [...pendingIds].sort().join('|') : ''}`, text: `عندك ${pendingCount} حاجة مستنية تأكيدك.` });
  const active = tasks.filter(t => t.status === 'active');
  const dueTasks = active.filter(t => t.dueAt && saneTaskTs(t.dueAt) && t.dueAt <= now.getTime());
  dueTasks.forEach(t => alerts.push({ key: `task-due:${t.id}:${t.dueAt}`, text: t.kind === 'remind' ? `فكرتك: ${scrubPortalUrls(scrubPhones(t.text))}` : `جه ميعاد مهمة «${scrubPortalUrls(scrubPhones(t.text))}» — افتحني وأكدلي أشتغل عليها.` }));
  const updatedTasks = active.map(t => {
    const finding = (t.kind === 'watch' || t.kind === 'follow') ? boodyTaskFinding(t, snap) : null;
    // Quiet hours must NOT advance lastFinding: the view persists
    // these tasks, so a finding first seen at night would compare
    // equal in the morning and its alert would vanish forever
    // (generic alerts recompute; findings do not).
    if (quiet || !finding || finding === t.lastFinding)
      return { ...t, lastCheckedAt: now.getTime() };
    return { ...t, lastCheckedAt: now.getTime(), lastFinding: finding, findingAt: now.getTime() };
  });
  // A first-ever «all clear» finding is a baseline, not news — it
  // used to alert «مفيش دفعات مستحقة» the moment a watch was created.
  const clearFinding = /^(مفيش|كل التسجيلات|كل الحصص|تسجيلات .* مربوطة)/;
  updatedTasks.forEach(t => {
    const before = active.find(x => x.id === t.id);
    if (!t.lastFinding || t.lastFinding === before?.lastFinding) return;
    if (!before?.lastFinding && clearFinding.test(t.lastFinding)) return;
    alerts.push({ key: `task-finding:${t.id}:${t.lastFinding}`, text: `في متابعة «${scrubPortalUrls(scrubPhones(t.text))}»: ${t.lastFinding}` });
  });
  const seen = new Set((opts.seenKeys || []).filter(k => typeof k === 'string'));
  const fresh = quiet ? [] : alerts.filter(a => !seen.has(a.key));
  const currentKeys = alerts.map(a => a.key);
  return {
    alerts, fresh, dueTasks, tasks: updatedTasks, quiet,
    // Seen keys only advance outside quiet hours, so a night-time
    // change still surfaces in the morning instead of vanishing.
    // Current keys go LAST before the cap: union order used to evict
    // a still-active alert after 100 newer keys, re-alerting it
    // unchanged on the next check.
    seenKeys: quiet ? [...seen]
      : [...[...seen].filter(k => !currentKeys.includes(k)), ...currentKeys].slice(-100),
    fingerprint: currentKeys.join(';'),
  };
}

// ---------------------------------------------------------------- memory
/** One memory cap everywhere: panel input, model actions and restored
 * backups all funnel through applyMemory/normalizeMemory, so a single
 * oversized entry can never bloat full localStorage or the prompt. */
export const BOODY_MEMORY_MAX_CHARS = 500;
export const BOODY_MEMORY_MAX_ENTRIES = 120;
const MEMORY_KINDS: MemoryKind[] = ['preference', 'decision', 'followup', 'correction', 'fact'];
export function inferMemoryKind(text: string): MemoryKind {
  const t = String(text || '');
  // Word-shaped match: «صحابي» / «تصحيحات الواجب» are not corrections
  // (team 18, 2026-12-21) — a false correction kind also gets the
  // relevance boost and supersede treatment it never earned.
  if (/(^|\s)(الصح|صح|غلط|تصحيح)(?=\s|:|،|,|$)|مش كده/.test(t)) return 'correction';
  if (/بحب|بفضل|مش عايز|عايز دايم|متعملش|اعمل دايم/.test(t)) return 'preference';
  if (/قررت|اتفقنا|هنعمل|مش هنعمل/.test(t)) return 'decision';
  if (/تابع|فكرني|اسأل|راجع/.test(t)) return 'followup';
  return 'fact';
}
/** Cap at 120 without silently evicting what Abdo told Boody to keep:
 * oldest facts/follow-ups go first; preferences, decisions and
 * corrections (his standing instructions) are dropped last. */
function trimMemory(entries: MemoryEntry[]): MemoryEntry[] {
  if (entries.length <= BOODY_MEMORY_MAX_ENTRIES) return entries;
  const out = [...entries];
  while (out.length > BOODY_MEMORY_MAX_ENTRIES) {
    const idx = out.findIndex(m => m.kind !== 'preference' && m.kind !== 'decision' && m.kind !== 'correction');
    out.splice(idx >= 0 ? idx : 0, 1);
  }
  return out;
}
export function normalizeMemory(raw: any): MemoryEntry[] {
  if (!Array.isArray(raw)) return [];
  const clean = (v: string) => scrubPortalUrls(scrubPhones(v)).trim().slice(0, BOODY_MEMORY_MAX_CHARS);
  const out: MemoryEntry[] = [];
  for (const m of raw) {
    // Corrupt/restored rows (numbers, null, objects without a string
    // text) are dropped, never stringified into fake memories.
    const rawText = typeof m === 'string' ? m : (m && typeof m.text === 'string' ? m.text : null);
    if (rawText === null) continue;
    const text = clean(rawText);
    if (!text) continue;
    const atRaw = typeof m === 'object' && m !== null ? Number(m.at) : 0;
    out.push({
      text,
      at: Number.isFinite(atRaw) && atRaw > 0 ? atRaw : 0,
      kind: MEMORY_KINDS.includes(m?.kind) ? m.kind : inferMemoryKind(text),
    });
  }
  // Dedupe on the normalised form: «حصة الجمعة» and «حصه الجمعه» are
  // one memory, not two prompt slots (team 18, 2026-12-21).
  const seen = new Set<string>();
  return trimMemory(out.filter(m => { const k = norm(m.text); if (seen.has(k)) return false; seen.add(k); return true; }));
}
// NOTE: ؤ/ئ stay unmapped here — dozens of verb regexes (انشئ، الرسائل)
// match against norm() output literally; hamza-seat folding lives in
// normalizeEgyptianText below, used only by the new live/entity paths.
const norm = (t: string) => String(t || '').toLowerCase().replace(/[ً-ٰٟـ]/g, '').replace(/[إأآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي')
  // Egyptian spellings Abdo actually types: «بكرا» = بكرة, «انهارده»
  // = النهاردة — without these, «حصة بكرا 9 الصبح» read as TODAY and
  // was refused as past (team 16, 2026-12-21).
  .replace(/بكرا/g, 'بكره').replace(/انهارده/g, 'النهارده');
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
const words = (t: string) => new Set(norm(t).split(/[^a-z0-9؀-ۿ]+/).filter(w => w.length > 2));
/** Relevance tokens keep 2-letter names («مي») that words() drops for
 * forget/correction safety, minus stopwords that match everything. */
const RELEVANCE_STOP = new Set(['في', 'من', 'ما', 'لا', 'هو', 'هي', 'ان', 'إن', 'على', 'علي', 'إلى', 'الي', 'ده', 'دي', 'كده', 'ايه', 'إيه']);
const relevanceWords = (t: string) => new Set(norm(t).replace(/[؟،؛٪]/g, ' ').split(/[^a-z0-9؀-ۿ]+/)
  .filter(w => w.length >= 2 && !RELEVANCE_STOP.has(w)));
/** Rank memories by relevance to the question; recent ones win ties. */
export function relevantMemory(memory: MemoryEntry[], question: string, limit = 25): string[] {
  const q = relevanceWords(question);
  const seen = new Set<string>();
  return [...memory]
    .map((m, idx) => {
      const mw = relevanceWords(m.text);
      let score = 0; q.forEach(w => { if (mw.has(w)) score += 2; });
      const boost = m.kind === 'correction' || m.kind === 'preference' ? 1.5 : m.kind === 'decision' ? 1 : 0;
      return { m, score: score + boost + idx / Math.max(memory.length, 1) };
    })
    .sort((a, b) => b.score - a.score)
    .map(x => x.m.text)
    .filter(t => { const k = norm(t); if (seen.has(k)) return false; seen.add(k); return true; })
    .slice(0, Math.max(0, Math.floor(limit) || 0));
}
/** "افتكر إن…" / "متفتكرش…" handled locally — zero quota, instant. */
export function learnFromUserText(text: string): { kind: 'remember' | 'forget'; text: string } | null {
  const t = String(text || '').trim();
  // A question is a question, not a memory — with or without «؟»:
  // «افتكر إن جودي عندها حصة امتى» (no mark, ends in a question word)
  // and «افتكر جودي؟» both used to be saved as memories (team 18).
  if (/[؟?]\s*$/.test(t)) return null;
  if (/(^|\s)(امتى|إمتى|فين|ازاي|إزاي|كام|مين|ايه|إيه)\s*$/.test(t)
    && /^(افتكر|خليك فاكر|سجل عندك|انس[ىي]|ما?\s?تفتكرش|متفتكرش|امسح من ذاكرتك)(\s|$)/.test(t)) return null;
  const clean = (v: string) => scrubPortalUrls(scrubPhones(v)).trim();
  // The optional «إن» must not backtrack into the payload: bare
  // «افتكر إن» / «انسى إن» saved/forgot the memory «إن» itself.
  const payload = (v: string) => {
    const p = clean(v.replace(/^(?:إن|ان)(?:\s+|$)/, ''));
    return p.length >= 3 ? p : null;
  };
  const forget = t.match(/^(?:انس[ىي]|ما\s*تفتكرش|ماتفتكرش|متفتكرش|امسح من ذاكرتك)\s+(.+)$/);
  if (forget) { const p = payload(forget[1]); return p ? { kind: 'forget', text: p } : null; }
  const remember = t.match(/^(?:افتكرلي|افتكر|خليك فاكر|سجل عندك|ملحوظة|ملاحظة)[:،,]?\s+(.+)$/);
  if (remember) { const p = payload(remember[1]); return p ? { kind: 'remember', text: p } : null; }
  // Stage 6 — learn from corrections instantly, zero quota. But a
  // correction that IS a command («قصدي الغي حصة جودي») must execute,
  // never be swallowed as a memory.
  const correction = t.match(/^(?:لا[،,]?\s*)?(الصح|غلط|مش كده|قصدي|أقصد|اقصد)[،,:]?\s*(.+)$/);
  if (correction && correction[2].trim().length > 3
    && !IMPERATIVE_START.test(norm(correction[2]).trim().replace(/^و/, ''))) {
    // «قصدي جودي محمود» / «قصدي جودي حسام مش جودي محمود» corrects WHO
    // we are talking about — conversation state, never a saved memory.
    // Only a factual statement («قصدي إن الحصة الجمعة») is learned.
    const rest = norm(correction[2]).trim();
    const entityCorrection = /^(قصدي|أقصد|اقصد)$/.test(correction[1])
      && !/^(ان|إن)\s/.test(correction[2].trim())
      && !/(حصتها|حصته|ميعاد|الساعه|دفع|سعر|يوم|بليل|الصبح|\d)/.test(rest)
      && (rest.split(/\s+/).length <= 4 || /(^|\s)مش\s/.test(rest));
    if (!entityCorrection)
      // «قصدي إن الحصة الجمعة» learns «الحصة الجمعة», not «إن الحصة…».
      return { kind: 'remember', text: `تصحيح: ${clean(correction[2].replace(/^(?:إن|ان)\s+/, ''))}` };
  }
  const note = t.match(/^(?:خلي بالك|خد بالك)\s+(.+)$/);
  if (note && note[1].trim().length > 3
    && !IMPERATIVE_START.test(norm(note[1]).trim().replace(/^و/, ''))) {
    const p = payload(note[1]);
    if (p) return { kind: 'remember', text: p };
  }
  return null;
}
/**
 * Apply a remember/forget. Returns the SAME array reference when
 * nothing changed (empty text, duplicate, forget with no match) so
 * callers can tell the truth instead of claiming «افتكرت/نسيت» for a
 * no-op (team 18, 2026-12-21).
 */
export function applyMemory(memory: MemoryEntry[], kind: 'remember' | 'forget', rawText: string): MemoryEntry[] {
  const text = scrubPortalUrls(scrubPhones(String(rawText || ''))).trim().slice(0, BOODY_MEMORY_MAX_CHARS);
  if (!text) return memory;
  const key = norm(text).replace(/[^a-z0-9؀-ۿ]+/g, ' ').trim();
  if (kind === 'forget') { if (key.length < 3) return memory; const kw = [...words(text)];
    // A bare name («انسى جودي») must not wipe every memory about her:
    // single-token forget only removes an exact-match entry.
    const next = kw.length < 2
      ? memory.filter(m => norm(m.text).replace(/[^a-z0-9؀-ۿ]+/g, ' ').trim() !== key)
      : memory.filter(m => { const mw = words(m.text); return !(kw.every(w => mw.has(w))); });
    return next.length === memory.length ? memory : next; }
  if (memory.some(m => norm(m.text).trim() === norm(text).trim())) return memory;
  // Correction learning: a «تصحيح:» entry supersedes older FACTS on
  // the same subject (high word overlap) so the stale fact stops
  // competing with the correction in every future prompt. Standing
  // preferences/decisions are never superseded by overlap alone —
  // «تصحيح: حصة جودي الجمعة» used to delete «بحب حصة جودي قصيرة».
  let base = memory;
  if (/^تصحيح:/.test(text)) {
    const cw = words(text.replace(/^تصحيح:/, ''));
    if (cw.size >= 2) base = memory.filter(m => {
      if (m.kind === 'preference' || m.kind === 'decision') return true;
      const mw = words(m.text.replace(/^تصحيح:/, ''));
      const shared = [...cw].filter(w => mw.has(w)).length;
      return !(shared >= 2 && shared / Math.min(cw.size, mw.size || 1) >= 0.6);
    });
  }
  return trimMemory([...base, { text, at: Date.now(), kind: inferMemoryKind(text) }]);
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
  if (/فلوس|دفع|مستحق|حساب|مصروف|دخل|ربح|مديون|عليه|كاش|فودافون|انستا\s*باي/.test(t)) return 'money';
  if (/حضر|تحضير|اشرح|درس بكره|خطه حصه|ورقه عمل|تقرير|رساله ولي|مسوده/.test(t)) return 'prepare';
  if (/واجب|هومورك|تسليم|حل الواجب/.test(t)) return 'homework';
  if (/طالب|طالبه|مجموعه|مستوي|درجات|غياب|حضور|ضيف|اضف|انشئ|سجل/.test(t)) return 'students';
  if (/حصه|حصت|حصص|بكره|النهارده|جدول|ميعاد|موعد|اسبوع|الغ|اجل|غير|انقل|حرك/.test(t)) return 'schedule';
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
    students: s.students.slice(0, 40), groups: s.groups, sets: setsForPrompt(), certificates: s.certificates, notifications: s.notifications, trash: s.trash, financeRecurring: s.financeRecurring, financeInstallments: s.financeInstallments, financeCategories: s.financeCategories, schoolNotes: s.schoolNotes, hod: s.hod, hodRecords: s.hodRecords, paymentRecords: s.paymentRecords, dueCyclesDetail: s.dueCyclesDetail, financeNotifications: s.financeNotifications, inspirationMessages: s.inspirationMessages, settingsSummary: s.settingsSummary, peers: s.peers, scheduledNotifications: s.scheduledNotifications, appearance: s.appearance, sync: s.sync, tasks: s.tasks, activeTimer: s.activeTimer,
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
    if (!base.inspirationMessages) base.inspirationMessages = s.inspirationMessages;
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
  // Budget-skip, don't budget-stop: one long entry must not block
  // every shorter memory ranked after it (team 18, 2026-12-21).
  const cappedMem: string[] = [];
  for (const m of mem) {
    const s = scrubPortalUrls(scrubPhones(m.slice(0, 300)));
    if (memChars + s.length > 1500) continue;
    memChars += s.length; cappedMem.push(s);
  }
  return { context: base, memory: cappedMem, history: histIn.slice(-8).map(h=>({role:h.role,text:scrubPortalUrls(scrubPhones(String(h.text||'').slice(0,300)))})) };
}

// ---------------------------------------------------------------- prompt
export const DEFAULT_BOODY_SOUL = `أنت بودي، رفيق المعلم الذكي جوه برنامجه.
- بتتكلم مصري طبيعي، واضح ومباشر، وبتشرح كفاية من غير إطالة فاضية.
- بتفكر قبل ما ترد، بتربط المعلومات، وبتقترح خطوة عملية.
- صادق: لو مش عارف أو البيانات ناقصة بتقول كده ومبتخترعش.
- حريص على فلوس المعلم وبيانات طلابه، وأي تنفيذ مهم بتأكيده.
- ذاكرتك عن المعلم وتفضيلاته جزء من شخصيتك، وبتتعلم من تصحيحاته.`;
export const BOODY_SOUL_MAX_CHARS = 2000;
/** Blank/whitespace soul (corrupt restore, cleared storage) falls back
 * to the default personality instead of prompting with an empty soul;
 * oversized restored souls are capped to the panel's own limit. */
export function normalizeBoodySoul(raw: unknown): string {
  const s = typeof raw === 'string' ? raw.trim().slice(0, BOODY_SOUL_MAX_CHARS) : '';
  return s || DEFAULT_BOODY_SOUL;
}
export function buildAssistantPrompt(question: string, snapshot: any, memory: any[], history: { role: string; text: string }[], soul: string = DEFAULT_BOODY_SOUL, memoryOverride?: string[] | null) {
  const { context, memory: mem, history: hist } = buildAssistantContext(
    question, snapshot, normalizeMemory(memory), history, memoryOverride);
  const wantsAction=isMutationRequest(question)||isNavigateRequest(question)||history.some(h=>h.role==='user'&&isMutationRequest(String(h.text||'')));
  const actionSchema = wantsAction ? '' : 'actions فاضية دايمًا في الرد ده لأنه سؤال/مسودة مش طلب تنفيذ.\n';
  // Whole-prompt scrub: soul, memory, history, snapshot JSON and the
  // question itself — a portal token anywhere never reaches Gemini.
  return scrubPortalUrls(scrubPhones(`ملف روحك (شخصيتك اللي المعلم يقدر يعدلها):\n${normalizeBoodySoul(soul)}\nأنت «بودي»، المساعد الشخصي الذكي للمعلم داخل برنامجه، عارف كل بياناته وبتفكر معاه زي زميل شاطر مش روبوت ردود.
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
حقول الإجراء: navigate{tab,sub اختياري} من ${TABS.map(t=>t+'='+TAB_LABELS_AR[t]).join(',')} والـsub بس من: ${Object.entries(TAB_SUBS).map(([t,subs])=>t+':'+subs.join('/')).join('، ')} — navigate للفتح بس لما يطلب فتح صفحة صراحة، وممنوع تستخدمها بديل عن تنفيذ طلب تعديل/إضافة أبدًا، add_todo{text,dueDate}، cancel_lesson{lessonId من البيانات}، reschedule_lesson{lessonId,date,time} لتغيير حصة واحدة بس، change_group_time{groupId من البيانات,weekday رقم اليوم 0=الأحد لحد 6=السبت,time,moveFromWeekday لو بينقل اليوم نفسه,addSlot:true لو قال زود/ضيف يوم جديد فالأيام القديمة تفضل} لتغيير ميعاد المجموعة الثابت فيتغير في كل حتة (الجدول والحصص الجاية وزوم والتقويم)، add_lesson{groupId من البيانات,date,time,price لو قال سعر الحصة دي بس زي «بسعر 100»}، add_student{name,groupId من البيانات,grade,school اسم مدرسته لو قاله بس,curriculumType نوع منهجه لو قاله بس زي Dabei ومتخترعش منهج أبدًا} مثال: ضيف عبدالرحمن مدحت تاسع لمجموعة مالك فوزان => add_student بالاسم والصف والمجموعة، مش navigate، add_group{name,grade,groupType online|offline,days أرقام أيام الأسبوع,time,sessionCount 1 أو 4 أو 8 أو 12,price لو قال السعر بس}، record_payment{paymentId من البيانات,amount,method cash|vodafone_cash|instapay|bank_transfer}، remember{text}، forget{text}.
عندك صلاحية كاملة على البرنامج: إضافة وتعديل ونقل وأرشفة وحذف طلاب ومجموعات، إلغاء وحذف وإكمال وتأجيل حصص وتغيير مواعيد، دفع وفلوس ومهام — كل تنفيذ لازم يعدي على تأكيد المعلم، والحذف بالذات وضّح في وصفه إنه حذف.
حقول زيادة: update_student{studentId,name,grade,notes,school اسم المدرسة لو قاله بس ومتخترعش مدرسة أبدًا,curriculumType نوع المنهج لو قاله بس ومتخترعش منهج أبدًا,scheduleRecurrence weekly|biweekly_a|biweekly_b لو قال الطالب لوحده كل أسبوع/كل أسبوعين,extraGroupIds:[groupIds] لو الطالب في مجموعتين/بيحضر مجموعة تانية كمان — دي المجموعات الإضافية بس والمجموعة الأساسية زي ما هي، و[] لو شاله من المجموعات الإضافية}، move_student{studentId,groupId}، archive_student/delete_student{studentId}، update_group{groupId,name,price,pricePerSession,sessionCount,scheduleRecurrence weekly|biweekly_a|biweekly_b لو قال كل أسبوع/كل أسبوعين,removeWeekday لو قال شيل يوم من المواعيد}، open_student{studentId}، open_group{groupId}، open_modal{modal من add_student,add_group,add_lesson,add_quick_lesson,start_lesson,backup,search,trash,notifications,sync,reorder_nav}، unarchive_student{studentId}، unarchive_group{groupId}، archive_group/delete_group{groupId}، delete_lesson/complete_lesson{lessonId}، toggle_todo/delete_todo{todoId من البيانات}، add_finance{kind income|expense,amount,note}.
إجراءات إضافية: set_appearance{theme light|dark|amoled|tinted,language ar|en|de,accent}، refresh_data لفحص واسترجاع الحصص الناقصة، sync_now للمزامنة، backup_now/export_backup للنسخة الاحتياطية، restore_item{itemType student|group|lesson|payment|set,itemId من trash}، delete_set{setId من sets}، duplicate_group{groupId}، add_certificate{studentId,title}، add_school_note{text}، advance_payment{studentId,amount,lessons}، exempt_lesson{lessonId}، update_payment_plan{studentId,plan per_lesson|4_lessons|8_lessons|12_lessons|custom_bundle,bundleSize,price}، open_lesson{lessonId}، add_finance_account{name}، mark_notifications_read.
إجراءات جديدة: save_lesson_report{lessonId من البيانات,attendance{studentId من roster الحصة: present|absent|late},taught اللي اتشرح,homework الواجب,performance{studentId:{level}}} لحفظ تقرير وحضور حصة بدأت أو خلصت بس — ممنوع تحط فيه دفع أو درجات أو لينك تسجيل، واللي مش مذكور في الحضور بيبقى حاضر. portal_link{op status|copy|whatsapp|open|create|regenerate|revoke|merge_family,studentId} لرابط بوابة ولي الأمر — ممنوع تمامًا تكتب الرابط أو أي كود، البرنامج بيجيبه بنفسه. add_set_words{setId من sets,words[{german,arabic,article der|die|das,sentence,emoji}] لحد 20}، update_set_word{setId,wordId من items,german,arabic,article,sentence,emoji}، delete_set_word{setId,wordId}، update_set{setId,name,lesson} بس — متغيرش الصف/المستوى من هنا. fetch_grain_recordings{lessonId اختياري من recordings.missingLessons} لجلب تسجيلات Grain وربطها.
أفعال أكتر: update_todo{todoId,text,dueDate} لتعديل مهمة، add_finance_category{name,kind income|expense}، add_finance_recurring{name,kind,amount,frequency daily|weekly|monthly|yearly,dueDayOfMonth,categoryId من financeCategories,accountId من financeAccounts} لمعاملة متكررة، delete_finance_recurring{recurringId}، add_finance_installment{name,originalAmount,installmentAmount,totalInstallments,firstDueDate,downPayment,categoryId,accountId} لقسط جديد، delete_finance_installment{installmentId}، delete_finance_transaction{transactionId من financeTransactions}، update_finance_account{accountId,name} لإعادة تسمية حساب، delete_certificate{certificateId}، update_school_note{noteId,text}، delete_school_note{noteId}، mark_notification_read{notificationId}، clear_notifications لمسح كل الإشعارات، rebuild_notifications لإعادة جدولة تنبيهات الحصص، verify_backup للتحقق من سلامة البيانات والنسخة، start_lesson_timer{lessonId من حصص النهاردة} لبدء مؤقت الحصة، lesson_timer{op pause|resume|end|cancel} للمؤقت الشغال في activeTimer، add_inspiration{text} لرسالة إلهام، set_auto_sync{enabled} للمزامنة التلقائية، add_task{text,kind follow|remind|watch|think,dueDate} لمهمة خلفية تتابعها، cancel_task/complete_task{taskId من tasks}، duplicate_set{setId} لنسخ مجموعة تعليمية، archive_set{setId} لأرشفتها، create_homework{setId من sets,groupId من البيانات أو studentIds من students لنفس المجموعة,title لو قال عنوان,dueDate لو قال ميعاد تسليم بصيغة YYYY-MM-DD} لإنشاء واجب أونلاين كامل من مجموعة تعليمية (كلمات أو قواعد أو أفعال أو مختلط) — لازم مجموعة تعليمية ومستلمين حقيقيين من البيانات، ولو ناقص واحد فيهم اسأله ومتخترعش، وممنوع تكتب رابط الواجب بنفسك البرنامج بيجيبه بعد الإنشاء. open_dictation_practice{setId من sets} لفتح تدريب النطق والإملاء الألماني لمجموعة تعليمية بالاسم، speak_briefing لنطق ملخص النهاردة بصوت الجهاز لما يطلب يسمع الملخص. set_appearance يقدر كمان يغير reportLanguage ar|en|de وshowAbsentNames true|false (إظهار أسماء الغايبين في تقرير الجروب). أي مبلغ أو عدد أقساط لازم يكون المعلم قاله بنفسه، ومتخترعش حساب أو تصنيف — سيبهم فاضيين لو مقالش.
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
/** Round-15: relative payment amount against the real remaining
 * («دفعت الباقي / كل اللي عليها» = remaining, «نص/ربع المبلغ» =
 * a fraction of it), or null. The base is snapshot data, never
 * invented — a model amount that is not exactly this is stripped. */
const hasPercentPhrase = (question: string) =>
  /(?:\d+(?:\.\d+)?\s*(?:%|٪)|في\s+الميه)/.test(norm(arabicDigits(String(question || ''))));
/** Round-16: the percent Abdo said («50%» / «٥٠٪» / «عشرة في
 * المية»), or null. amountWordsInQuestion needs جنيه/end after
 * the word, so «عشرة في المية» needs its own word map. */
const percentInQuestion = (question: string): number | null => {
  const t = norm(arabicDigits(String(question || '')));
  const pct = t.match(/(?<!\d)(\d+(?:\.\d+)?)\s*(?:%|٪|في\s+الميه)/);
  if (pct) return Number(pct[1]);
  const WORDS: Record<string, number> = { واحد: 1, اتنين: 2, تلاته: 3, اربعه: 4, خمسه: 5, سته: 6, سبعه: 7, تمانيه: 8, تسعه: 9, عشره: 10, عشرين: 20, تلاتين: 30, اربعين: 40, خمسين: 50, ستين: 60, سبعين: 70, تمانين: 80, تسعين: 90, ميه: 100 };
  const m = t.match(new RegExp(`(?:^|\\s)(${Object.keys(WORDS).join('|')})\\s+في\\s+الميه`));
  return m ? WORDS[m[1]] : null;
};
const hasMultiplierPhrase = (question: string) =>
  /(?:\d{1,2}\s*(?:مرات|مره)\s*\d|\d+(?:\.\d+)?\s*(?:جنيه\s+)?(?:مرتين|تلات\s+مرات|اربع\s+مرات))/.test(norm(arabicDigits(String(question || ''))));
const relativePaymentAmount = (question: string, remaining: number): number | null => {
  const t = norm(arabicDigits(String(question || '')));
  if (!(remaining > 0)) return null;
  if (!/(نص|ربع|تلت|تلتين|خمس)\s+اللي\s+علي/.test(t) && !hasPercentPhrase(question) && /(?:^|\s)(?:الباقي|المتبقي)(?=\s|$|[،,.؟?])|كل\s+اللي\s+علي|(?:المبلغ|الحساب)\s+كله|اللي\s+علي(?:ها|ه)(?:\s|$)|(?:حسابها|حسابه)(?:\s|$)/.test(t)) return remaining; // round-25 سددت اللي عليها/خلصت حسابها; نص اللي عليه stays a fraction
  // Round-16: percent of the remaining («50% من المبلغ» recorded
  // 50 EGP — the percent number itself) and the other fractions
  // («تلت/تلتين/خمس المبلغ» asked «دفع كام؟»).
  // Round-17: «دفعت 3 مرات 100» recorded 3 EGP (the count);
  // «دفعت 100 مرتين» too. The product is the amount said.
  const mult = t.match(/(?<!\d)(\d{1,2})\s*(?:مرات|مره)\s*(\d+(?:\.\d+)?)(?=\s|$|[،,.؟?])/)
    || t.match(/(?<!\d)(\d+(?:\.\d+)?)\s*(?:جنيه\s+)?(مرتين|تلات\s+مرات|اربع\s+مرات)(?=\s|$|[،,.؟?])/);
  if (mult) {
    const total = /^\d+$/.test(mult[2]) || mult[2].includes('.')
      ? Number(mult[1]) * Number(mult[2])
      : Number(mult[1]) * (mult[2].startsWith('مرتين') ? 2 : mult[2].startsWith('تلات') ? 3 : 4);
    if (total > 0) return total;
  }
  const percent = percentInQuestion(question);
  if (percent !== null)
    return percent > 0 && percent <= 100 ? Math.round(remaining * percent) / 100 : null;
  const FRAC: [RegExp, number][] = [
    [/نص\s+(?:المبلغ|الحساب|اللي\s+علي)/, 1 / 2],
    [/ربع\s+(?:المبلغ|الحساب|اللي\s+علي)/, 1 / 4],
    [/تلتين\s+(?:المبلغ|الحساب|اللي\s+علي)/, 2 / 3],
    [/تلت\s+(?:المبلغ|الحساب|اللي\s+علي)/, 1 / 3],
    [/خمس\s+(?:المبلغ|الحساب|اللي\s+علي)/, 1 / 5],
  ];
  for (const [re, f] of FRAC)
    if (new RegExp(`(?:^|\\s)${re.source}`).test(t)) return Math.round(remaining * f * 100) / 100;
  return null;
};

/** Round-19: «دفعت حق/تمن حصتين» = count × the group's real
 * pricePerSession, or null (no price on record = never invented). */
const lessonPriceAmount = (question: string, snapshot: any, studentId?: string): number | null => {
  const t = norm(arabicDigits(String(question || '')));
  const m = t.match(/(?:حق|تمن|ثمن|قيمه|مقابل)\s+(حصتين|حصه\s+واحده|حصه|(\d{1,2})\s*حصص|(تلات|ثلاث|اربع|اربعه|خمس|خمسه|ست|سته|سبع|سبعه|تمان|تمانيه)\s+حصص)/);
  if (!m) return null;
  const WORDS: Record<string, number> = { تلات: 3, ثلاث: 3, اربع: 4, اربعه: 4, خمس: 5, خمسه: 5, ست: 6, سته: 6, سبع: 7, سبعه: 7, تمان: 8, تمانيه: 8 };
  const count = m[1] === 'حصتين' ? 2 : m[2] ? Number(m[2]) : m[3] ? WORDS[m[3]] : 1;
  const st = (snapshot?.students || []).find((x: any) => x.id === studentId);
  const gr = st ? (snapshot?.groups || []).find((g: any) => !g.archived && g.name === st.group) : null;
  const price = Number(gr?.pricePerSession);
  return count > 0 && price > 0 ? count * price : null;
};
/** Round-19: a payment QUESTION / negation / future / hypothetical
 * («دفعت كام؟ / ولا لسه؟ / مدفعتش / هتدفع بكرة / لو دفعت…») must
 * never record — locally or from the model. */
const paymentStatementBlocked = (question: string): boolean => {
  const t = norm(arabicDigits(String(question || '')));
  return /كام/.test(t) && /(دفع|سدد|حول)/.test(t)
    || /ولا\s+(لسه|لا)(\s|$|[؟?])/.test(t)
    || /(مدفعش|مدفعتش|مسددش|محولش|مبعتش|لسه\s+ما|ما\s+(دفع|سدد|حول)|مش\s+\S*\s*(دفع|سدد|حول))/.test(t)
    || /(هتدفع|هيدفع|هتسدد|هيسدد|هتحول|هيحول|هتبعت|هيبعت|هتدفعلي|هيدفعلي)/.test(t)
    || /(^|\s)لو\s+.*(دفع|سدد|حول)/.test(t)
    // Round-21: «هي دفعت 200 سجلها» is a statement + explicit
    // record command, not the question «هي دفعت؟» — سجل unblocks.
    // Round-23: a said amount unblocks too («هي دفعت 300» records;
    // it was blocked and instant answered the remaining due).
    || (/(هل|هي)\s+\S*\s*(دفعت|دفع|سددت|حولت)/.test(t) && !/سجل/.test(t)
      && !/\d/.test(t) && amountWordsInQuestion(question) === null
      && !/(الباقي|المتبقي|كل اللي علي|اللي عليها|اللي عليه|حسابها|حسابه|نص اللي علي|ربع اللي علي|تلت اللي علي)/.test(t)); // round-24/25 relative statement
};
/** Round-15: relative lesson shift in signed minutes («أخر الحصة
 * ساعة» +60, «قدمها نص ساعة» -30, «ربع ساعة» 15, «30 دقيقة»),
 * or null. Both directions named = ambiguous, never guessed. */
const durationPhraseMinutes = (t: string): number | null => {
  const num = t.match(/(?<!\d)(\d{1,3})\s*(?:دقيقه|دقايق|دقائق)(?=\s|$|[،,.؟?])/);
  if (num) return Number(num[1]);
  // Round-17: compound tails count («ساعة وربع» 75, «ساعة إلا
  // ربع» 45, «ساعتين إلا ربع» 105) — the shift parser dropped
  // them and moved the lesson a bare hour / two hours.
  const FRAC: Record<string, number> = { نص: 30, ربع: 15, تلت: 20 };
  const comp = t.match(/(?:^|\s)و?ل?(ساعتين|ساعه)\s+(و|الا)\s*(نص|ربع|تلت)(?=\s|$|[،,.؟?])/); // round-26 لساعة ونص
  if (comp) return (comp[1] === 'ساعتين' ? 120 : 60) + (comp[2] === 'الا' ? -FRAC[comp[3]] : FRAC[comp[3]]);
  if (/ساعتين/.test(t)) return 120;
  if (/نص\s+ساعه/.test(t)) return 30;
  if (/ربع\s+ساعه/.test(t)) return 15;
  if (/تلت\s+ساعه/.test(t)) return 20;
  if (/(?:^|\s)و?ساعه(?=\s|$|[،,.؟?])/.test(t)) return 60; // «يوم وساعة»
  return null;
};
const parseLessonShiftMinutes = (question: string): number | null => {
  const t = norm(arabicDigits(String(question || '')));
  if (/(?:مده|مدة)/.test(t)) return null; // duration change, not a shift
  // Round-24: «أجلها ساعة بدري / نص ساعة متأخر» — بدري/متأخر is
  // the direction, أجل is just the generic verb; both-true used to
  // read as ambiguous and ask «لامتى؟».
  const dirLate = /(?:^|\s)(?:متاخر|لقدام)(?=\s|$|[،,.؟?])/.test(t);
  const dirEarly = /(?:^|\s)بدري(?=\s|$|[،,.؟?])/.test(t);
  const later = dirLate || (!dirEarly && /(?:^|\s)(?:اخر|اخرها|اخره|اجل|اجلها|اجله)(?=\s|$|[،,.؟?])/.test(t));
  const earlier = dirEarly || (!dirLate && /(?:^|\s)(?:قدم|قدمها|قدمه)(?=\s|$|[،,.؟?])/.test(t));
  if (later === earlier) return null;
  const mins = durationPhraseMinutes(t);
  if (!mins || mins < 5 || mins > 240) return null;
  return later ? mins : -mins;
};
/** Round-17: change an EXISTING lesson's duration («زود مدة
 * الحصة نص ساعة» cur+30, «قصرها ربع ساعة» cur-15, «خليها
 * ساعة ونص» = 90), or null. Base is the lesson's real duration. */
const parseLessonDurationChange = (question: string, current: number): number | null => {
  const t = norm(arabicDigits(String(question || '')));
  if (!/حصه|حصتها|حصته|مده/.test(t)) return null;
  const phrase = durationPhraseMinutes(t);
  if (!phrase) return null;
  let result: number | null = null;
  // Round-26: «طول/قصر حصة X لساعة ونص/لنص ساعة» — لـ + duration
  // is the TARGET length, not a delta (طول لساعة ونص was dead).
  if (/(?:طول|قصر|مد|خلي|خليها|خليه)[^؟?]*\sل(?:ساعه|نص|ربع|تلت|ساعتين)/.test(t) && /(?:مده|حصه)/.test(t)) // round-27 مد لساعتين = 120
    result = phrase;
  else if (/(?:^|\s)(?:زود|طول|اطول|مد|كبر)(?=\s|$|[،,.؟?])/.test(t) && /(?:مده|حصه)/.test(t)) // round-24 أطول
    result = (current > 0 ? current : 60) + phrase;
  else if (/(?:^|\s)(?:قصر|اقصر|نقص|قلل|صغر)(?=\s|$|[،,.؟?])/.test(t) && /(?:مده|حصه)/.test(t)) // round-24 أقصر
    result = (current > 0 ? current : 60) - phrase;
  else if (/(?:خلي|خليها|خليه)/.test(t) && /(?:مده|حصه)/.test(t) && !/بكره|بعد|النهارده|يوم/.test(t))
    result = phrase;
  return result !== null && result >= 15 && result <= 240 ? result : null;
};
/** Round-16: relative DATE shift of an existing lesson in signed
 * days («أخرها يوم» +1, «قدمها يوم» -1, «أجلها أسبوع» +7,
 * «لليوم اللي بعده» +1), or null. «بعد/كمان أسبوع» is the
 * today-relative round-12 offset, «يوم الجمعة» a weekday, and
 * «يوم 25» an explicit date — none of those match here. */
const parseLessonShiftDays = (question: string): number | null => {
  const t = norm(arabicDigits(String(question || '')));
  if (/(?:بعد\s|كمان|بكره|النهارده|غدا)/.test(t)) return null; // «اللي بعده» is lesson-relative, not بعد+offset
  const later = /(?:^|\s)(?:اخر|اخرها|اخره|اجل|اجلها|اجله|تاجيل|وخر|وخرها|وخره|رحل|رحلها|رحله)(?=\s|$|[،,.؟?])/.test(t) || /(?:^|\s)زود\s+(?:يوم|يومين|اسبوع|\d+\s*(?:ايام|يوم))\s+(?:علي|على)(?=\s|$)/.test(t); // round-25 وخر/زود يوم على
  const earlier = /(?:^|\s)(?:قدم|قدمها|قدمه)(?=\s|$|[،,.؟?])/.test(t) || /(?:^|\s)نقص\s+(?:يوم|يومين|اسبوع|\d+\s*(?:ايام|يوم))\s+من(?=\s|$)/.test(t); // round-25 نقص يوم من
  if (later === earlier) return null;
  let days: number | null = null;
  if (/(?:لليوم|اليوم)\s+اللي\s+بعده/.test(t)) days = 1; // لليوم drops the alef
  else if (/(?:لليوم|اليوم)\s+اللي\s+قبله/.test(t)) days = -1;
  else if (/(?:^|\s)اسبوعين(?=\s|$|[،,.؟?])/.test(t)) days = 14;
  else if (/(?:^|\s)اسبوع(?=\s|$|[،,.؟?])/.test(t) || /اسبوع الجاي/.test(t)) days = 7; // round-26 للأسبوع الجاي
  else if (/(?:^|\s)يومين(?=\s|$|[،,.؟?])/.test(t)) days = 2;
  else {
    const num = t.match(/(?<!\d)(\d{1,3})\s*(?:ايام|يوم)(?=\s|$|[،,.؟?])/);
    const word = t.match(/(?:^|\s)(تلات|ثلاث|تلاته|اربع|اربعه|خمس|خمسه|ست|سته|سبع|سبعه)\s+(?:ايام|يوم)(?=\s|$|[،,.؟?])/);
    if (num) days = Number(num[1]);
    else if (word) days = { تلات: 3, ثلاث: 3, تلاته: 3, اربع: 4, اربعه: 4, خمس: 5, خمسه: 5, ست: 6, سته: 6, سبع: 7, سبعه: 7 }[word[1]] as number;
    else if (/(?:^|\s)يوم(?=\s*$|[،,.؟?]|\s+و\s*(?:نص\s+|ربع\s+)?ساعه|\s+(?:علي|على|من)(?=\s|$))/.test(t)) days = 1; // round-17/25
  }
  if (!days || Math.abs(days) > 365) return null;
  return earlier && days > 0 ? -days : days;
};
/** Round-15: relative price delta («زود سعر الحصة 50» +50, «نقص
 * سعر الحصة 50» -50), or null. Price context required.
 * Round-16: حصه alone is NOT price context — «زود حصة بكرة 9
 * بليل» bumped the price by the clock hour (159). */
const relativePriceDelta = (question: string): number | null => {
  const t = norm(arabicDigits(String(question || '')));
  // Round-26: «خصم 50 من اللي على جودي» discounts the OWED amount,
  // never the group price (it cut pricePerSession 150->100).
  if (/خصم[^؟?]*من (اللي علي|حساب)|سامح/.test(t)) return null;
  // Round-18: «خصم 50 جنيه لجودي» is a price delta too — خصم was
  // only percent context, so it asked «سعر جروب مين؟».
  if (!/(سعر|باقه|خصم)/.test(t)) return null;
  if (hasPercentPhrase(question)) return null; // percent, not EGP
  if (/(?:خليه|خليها|يبقى|يصبح)/.test(t)) return null; // «زود السعر خليه 200» is a set, not a delta
  // Round-27: «زود/نزل سعر…ل250» — ل+amount is the TARGET price,
  // never a delta (200+250=450 / 150-100=50 were carded).
  if (/(?:سعر|باقه)[^؟?]*\sل\s*\d/.test(t)) return null;
  const up = /(?:^|\s)(?:زود|زودي|ارفع|غلي)(?=\s|$|[،,.؟?])/.test(t) || /^علي\s/.test(t); // round-16: على is a preposition («خصم على السعر»), علي=raise only sentence-initial
  const down = /(?:^|\s)(?:نقص|قلل|نزل|خفض|رخص|خصم)(?=\s|$|[،,.؟?])/.test(t);
  if (up === down) return null;
  const num = t.match(/(?<!\d)(\d+(?:\.\d+)?)\s*(?:جنيه|ج\.م)?(?=\s|$|[،,.؟?])/);
  const amount = num ? Number(num[1]) : amountWordsInQuestion(question);
  if (!amount || !(amount > 0)) return null;
  return up ? amount : -amount;
};
/** Round-16: percent/fraction price against the real current
 * price («زود السعر 10%» 150->165, «خصم 20% على السعر» ->120,
 * «نقص السعر الربع» ->112.5), or null. Base is snapshot data. */
const percentPriceResult = (question: string, base: number): number | null => {
  const t = norm(arabicDigits(String(question || '')));
  if (/خصم[^؟?]*من (اللي علي|حساب)|سامح/.test(t)) return null; // round-26
  if (!(base > 0) || !/(سعر|باقه|خصم)/.test(t)) return null;
  if (/(?:خليه|خليها|يبقى|يصبح)/.test(t)) return null;
  const up = /(?:^|\s)(?:زود|زودي|ارفع|غلي)(?=\s|$|[،,.؟?])/.test(t) || /^علي\s/.test(t); // round-16: على is a preposition («خصم على السعر»), علي=raise only sentence-initial
  const down = /(?:^|\s)(?:نقص|قلل|نزل|خفض|رخص|خصم)(?=\s|$|[،,.؟?])/.test(t);
  if (up === down) return null;
  const percent = percentInQuestion(question);
  let f: number | null = null;
  if (percent !== null) {
    if (!(percent > 0) || percent > 100) return null;
    f = percent / 100;
  } else if (/(?:^|\s)(?:الربع|ربع\s+السعر)(?=\s|$|[،,.؟?])/.test(t)) f = 1 / 4;
  else if (/(?:^|\s)(?:التلت|تلت\s+السعر)(?=\s|$|[،,.؟?])/.test(t)) f = 1 / 3;
  else if (/(?:^|\s)(?:النص|نص\s+السعر)(?=\s|$|[،,.؟?])/.test(t)) f = 1 / 2;
  if (f === null) return null;
  const result = Math.round(base * (up ? 1 + f : 1 - f) * 100) / 100;
  return result >= 0 ? result : null;
};
/** Round-17: «خلي السعر ضعفها / نصه / الضعف» = a multiple of
 * the real current price, or null. */
const multiplePriceResult = (question: string, base: number): number | null => {
  const t = norm(arabicDigits(String(question || '')));
  if (!(base > 0) || !/(سعر|باقه)/.test(t)) return null;
  if (/(?:^|\s)(?:ضعفها|ضعفه|الضعف|ضعفين)(?=\s|$|[،,.؟?])/.test(t))
    return Math.round(base * 2 * 100) / 100;
  if (/(?:خلي|خليه|خليها)/.test(t) && /(?:^|\s)(?:نصه|نصها)(?=\s|$|[،,.؟?])/.test(t))
    return Math.round(base / 2 * 100) / 100;
  return null;
};
/** Round-21: «دفعت 300 لا قصدي 400» recorded 300 — a same-message
 * amount correction wins; only the corrected amount grounds. */
const correctedAmountInQuestion = (question: string): number | null => {
  const m = norm(arabicDigits(String(question || ''))).match(/(?:^|\s)(?:قصدي|اقصد)\s+(.+)$/);
  if (!m) return null;
  const seg = m[1].replace(/(\d),(?=(?:\d{3})+(?!\d))/g, '$1');
  const num = seg.match(/\d+(?:\.\d+)?/);
  if (num) return Number(num[0]);
  return amountWordsInQuestion(seg);
};
const amountInQuestion = (question: string, amount: any) => {
  if (!question) return true;
  const corrected = correctedAmountInQuestion(question);
  if (corrected !== null) return corrected === Number(amount);
  const q = arabicDigits(question).replace(/(\d),(?=(?:\d{3})+(?!\d))/g, '$1'); // round-19: 1,500
  // A negative mention («سعر -150») never grounds a positive amount.
  if (new RegExp(`(?:-|ناقص\\s*)${Number(amount)}(?![\\d.])`).test(q)) return false;
  const nums = q.match(/\d+(?:\.\d+)?/g) || [];
  if (nums.some(n => Number(n) === Number(amount))) return true;
  return amountWordsInQuestion(question) === Number(amount); // round-14: «مية وخمسين»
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
  if (new RegExp(`(?:^|\\s)بـ?\\s*${Number(amount)}(?![\\d.])`).test(q)) return true;
  const re = new RegExp(`(سعر|باقه|حصه|شهري)\\s*([^\\d]{0,30}?)${Number(amount)}(?![\\d.])`, 'g');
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
  const noun = /(رابط|روابط|رابطي|لينك|بوابه|portal)/.test(t);
  switch (op) {
    // Round-22: «عطل رابط متابعة…» was dead local + stripped model.
    case 'revoke': return /(الغي|الغ|اوقف|وقف|احذف|امسح|شيل|اقفل|عطل)\s+(ال)?(رابط|روابط|رابطي|لينك|بوابه)/.test(t); // round-25 شيل رابط
    // Round-23: فعل/شغل/رجع رابط = reactivate = a new active link.
    case 'regenerate': return /(جدد|غير|بدل|فعل|شغل|رجع)\s+(ال)?(رابط|روابط|رابطي|لينك|بوابه)/.test(t) || /رابط جديد/.test(t) || /(مقفوله|معطله|واقفه)[^؟?]*(افتحها|افتحه|فعلها|شغلها)/.test(t); // round-26/27 بوابة مقفولة افتحها
    case 'whatsapp': return noun && /(ابعت|ارسل|واتساب|whatsapp)/.test(t);
    case 'create': return noun && /(اعمل|انشئ|انشاء|create)/.test(t);
    // Round-20: «هات/جيب رابط متابعة…» was dead locally and the
    // model copy action was stripped — bring = copy, never in chat.
    case 'copy': return noun && /(انسخ|كوبي|copy|هات|جيب)/.test(t) || noun && /(شارك|شير)/.test(t) && !/واتساب|whatsapp/.test(t); // round-25 شارك رابط = share sheet; شارك…واتساب stays whatsapp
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
  const explicit = explicitDateInQuestion(question, snapshot.today); // round-13
  if (explicit && date === explicit) return true;
  // Round-38: destination correction («لبعد بكرة قصدي بكرة») —
  // only the corrected day grounds; the rejected day never does.
  const destCorr38 = String(question).match(/\s+(?:لا\s+)?(?:قصدي|أقصد|اقصد)\s+(?:ل)?(بعد\s+بكرة|بكرة|النهاردة|النهارده)(?:\s|$)/);
  if (destCorr38 && /(أجل|اجل|انقل|حصة سريعة|حصه سريعه)/.test(norm(question)))
    return date === addDays(snapshot.today, /بعد/.test(destCorr38[1]) ? 2 : /بكرة/.test(destCorr38[1]) ? 1 : 0);
  const relOff = relativeDayOffset(question);
  if (relOff !== null) return date === addDays(snapshot.today, relOff); // round-12
  if (/بعد\s+بعد\s+بكره/.test(t)) return date === addDays(snapshot.today, 3);
  if (/بعد بكره|بعد غدا/.test(t)) return date === addDays(snapshot.today, 2);
  if (/بكره|غدا/.test(t) && date === snapshot.tomorrow) return true;
  // Round-17: «حصتين بكرة وبعده» second date, «4 حصص كل جمعة» series.
  if (/بكره\s+وبعده/.test(t) && date === addDays(snapshot.today, 2)) return true;
  const everyWd = t.match(/كل\s+(الاحد|احد|الحد|حد|الاثنين|اثنين|الاتنين|اتنين|الثلاثاء|ثلاثاء|التلات|تلات|الاربعاء|اربعاء|الاربع|اربع|الخميس|خميس|الجمعه|جمعه|السبت|سبت)(?=\s|$|[،,.؟?])/);
  if (everyWd && weekdayAr(date) === WD[WD_TOKEN[everyWd[1]]]) {
    const diff = Math.round((Date.parse(date) - Date.parse(snapshot.today)) / 86400000);
    const cur = new Date(snapshot.today + 'T12:00:00').getDay();
    const first = (WD_TOKEN[everyWd[1]] - cur + 7) % 7;
    if (diff >= first && (diff - first) % 7 === 0 && diff <= 7 * 52) return true;
  }
  if (/النهارده|اليوم/.test(t) && date === snapshot.today) return true;
  // «أبدأ حصة لجودي الساعة 9 وربع» starts TODAY unless a day is named.
  if (!explicit && /(ابدا|نبدا|ابدي|حصه سريعه)/.test(t) && /حصه/.test(t) && date === snapshot.today) return true;
  const [y, m, d] = date.split('-').map(Number);
  const dm = t.match(/(?:^|\s)(\d{1,2})[\/\-](\d{1,2})(?:[\/\-](\d{2,4}))?(?=\s|$)/);
  if (dm && d === Number(dm[1]) && m === Number(dm[2]) && (!dm[3] || y === Number(dm[3]) || y % 100 === Number(dm[3]))) return true;
  const mi = MONTHS_AR.findIndex(mn => t.includes(mn));
  if (mi >= 0 && m === mi + 1 && new RegExp(`(?<![\\d.])${d}(?![\\d.])`).test(t)) return true;
  const wc = parseWeekdayClock(question);
  if (wc.weekday !== undefined && weekdayAr(date) === WD[wc.weekday]) {
    const diff = Math.round((Date.parse(date) - Date.parse(snapshot.today)) / 86400000);
    const cur = new Date(snapshot.today + 'T12:00:00').getDay();
    if (diff === nextWeekdayOffset(question, wc.weekday, cur)) return true;
    // Bare weekday may also mean the same day next week when today's
    // slot already passed — but «الجاية» pins the offset exactly.
    if (!/(الجايه|الجاي|القادمه|القادم|اللي جايه|اللي جاي|المقبله|المقبل)/.test(t) && diff >= 0 && diff <= 7) return true;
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
const saidWalletMethod = (question: string) =>
  /(محفظه|اورانج كاش|اتصالات كاش|وي كاش|orange cash|etisalat cash)/.test(norm(question)); // round-25: no enum slot — never record as cash/vodafone
const saidPaymentMethod = (question: string) => {
  const t = norm(question);
  if (/فودافون/.test(t)) return 'vodafone_cash';
  if (saidWalletMethod(question)) return null; // round-25 أورانج كاش ≠ كاش
  if (/انستا\s*باي|instapay/.test(t)) return 'instapay';
  if (/باي\s*بال|paypal/.test(t)) return 'paypal';
  if (/تحويل بنكي|بنك|فيزا|كارت/.test(t)) return 'bank_transfer'; // round-24: فيزا/باي بال recorded cash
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
  cancel_lesson: /الغي|الغ|كنسل|وقف|اوقف|cancel|سكيب|عدي|فوت/, // round-19/25
  // Round-21: this entry sat inside the comment above, so the
  // complete verb gate never existed («حضرت» could complete).
  complete_lesson: /كمل|خلص|انهي|اكمل|complete/,
  exempt_lesson: /اعفي|اعفاء|معفي|اعف/, reschedule_lesson: /اجل|قدم|اخر|انقل|حرك|تاجيل|غير ميعاد|بدل ميعاد|غير معاد|بدل معاد|غير موعد|بدل موعد|زود مده|طول|قصر|خلي.*(?:مده|حصه)|مده الحصه/, // round-17 duration change
  change_group_time: /غير|انقل|حرك|بدل|زود|ضيف|اضيف|اضف|حط|خلي مواعيد/, // round-29 add-day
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
  record_payment: /دفع|سدد|حول|استلم|بعت|ادتني|اداني|وصلني|خدت|قبضت|جابت|جاب|كاش|فودافون|انستا\s*باي/, // round-19/26 جابت
  advance_payment: /مقدم|دفع|سدد/,
  update_payment_plan: /خطه|باقه|بالحصه|دفع كل/,
  toggle_todo: /علم|خلص|كمل|تم|toggle/,
  create_homework: /واجب|هومورك|homework/,
  open_dictation_practice: /نطق|املاء|دكتيشن|dictation|تدريب/,
  speak_briefing: /ملخص|بريفنج|briefing/,
};
const actionVerbOk = (type: string, question: string) => {
  if (!question) return true;
  const re = ACTION_VERB_OK[type];
  return !re || re.test(norm(question));
};
/** Round-31 lead 3: the immediately-preceding exchange was a
 * move request whose confirmation card is still waiting
 * («انقل عمر لمجموعة جودي» → «راجع كارت التأكيد») and Abdo now
 * says «اعمله حصة» — the lesson used to book in the OLD group
 * and the new card replaced (lost) the move. The pending move
 * is grounded ONLY by that exact exchange. */
export function pendingMoveFromHistory(
  history: { role: string; text: string }[] | undefined, snapshot: any,
): { move: any; text: string } | null {
  const h = [...(history || [])];
  // Round-32 lead 3: an intervening QUESTION («حصته الجاية
  // امتى؟») does not kill the waiting move card in the view,
  // but the exact-last-exchange check lost it — «اعمله حصة»
  // then booked the OLD group. Scan back over up to 3
  // question-only exchanges; any intervening command, new
  // card, cancel-card or confirm ends it (never resurrect a
  // replaced/executed move).
  let i = h.length - 1;
  for (let hops = 0; hops <= 3; hops++) {
    const lastA = h[i], lastU = h[i - 1];
    if (!lastA || !lastU || lastA.role !== 'assistant' || lastU.role !== 'user') return null;
    const aText = String(lastA.text || '');
    if (/راجع كارت التأكيد/.test(aText)) {
      const text = String(lastU.text || '').trim();
      if (!/^(انقل|نقل|حرك)\s/.test(norm(text))) return null;
      const r: any = aiLocalImpl.parseLocalCommand?.(text, snapshot, null, []) ?? null;
      const mv = (r?.actions || []).find((a: any) => a.type === 'move_student');
      return mv ? { move: mv, text } : null;
    }
    const uText = String(lastU.text || '').trim();
    if (/لغيت كارت التأكيد|نفذت|اتنفذ/.test(aText)) return null;
    // A SAFE intervening command (navigate/open/todo executes
    // immediately, the card stays waiting) also keeps it; a
    // dangerous one would have replaced the card.
    if (!isQuestionOnlyRequest(uText)) {
      const mid32: any = aiLocalImpl.parseLocalCommand?.(uText, snapshot, null, []) ?? null;
      const safe32 = mid32?.kind === 'actions' && mid32.actions?.length
        && mid32.actions.every((a: any) => !isDangerousBoodyAction(a));
      if (!safe32) return null;
    }
    i -= 2;
  }
  return null;
}
const explicitZero = (question: string) => /صفر|مجاني|ببلاش|(?<![\d٠-٩])0(?![\d٠-٩])/.test(arabicDigits(question || ''));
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
    // Round-30: slice(0,3) silently truncated a 4-action card.
    const rawActions = Array.isArray(j.actions) ? j.actions.slice(0, 8) : (j.action ? [j.action] : []);
    const validated: AssistantAction[] = [];
    const pendingMove31 = opts?.history ? pendingMoveFromHistory(opts.history, snapshot) : null; // round-31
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
      // Round-15: «قدمها نص ساعة» grounds exactly lesson date/time
      // + the said shift (no calendar date is mentioned at all).
      const shiftExp = (() => {
        if (!action || action.type !== 'reschedule_lesson' || !question) return null;
        const sh = parseLessonShiftMinutes(question); const le = lessonOf(action.lessonId);
        const shDays = parseLessonShiftDays(question); // round-16: «أخرها يوم»
        if ((sh === null && shDays === null) || !le?.time || !le?.date) return null;
        const tot = Number(le.time.slice(0, 2)) * 60 + Number(le.time.slice(3, 5)) + (sh || 0);
        const m = ((tot % 1440) + 1440) % 1440;
        return { date: addDays(le.date, Math.floor(tot / 1440) + (shDays || 0)),
          time: `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}` };
      })();
      // Round-17: duration change grounds exactly the said new
      // duration on the lesson's own date/time; invented stripped.
      const durExp = action && action.type === 'reschedule_lesson' && question
        ? parseLessonDurationChange(question, Number(lessonOf(action.lessonId)?.duration) || 60) : null;
      if (action && action.type === 'reschedule_lesson' && action.durationMinutes !== undefined
        && action.durationMinutes !== durExp) delete action.durationMinutes;
      const durOnly = !!(action && action.type === 'reschedule_lesson' && durExp !== null
        && action.durationMinutes === durExp
        && action.date === lessonOf(action.lessonId)?.date
        && action.time === lessonOf(action.lessonId)?.time);
      if (action && action.type === 'reschedule_lesson' && (!activeLesson(action.lessonId)
        || !validDateStr(action.date) || !validTimeStr(action.time)
        || action.date < snapshot.today
        || (action.date === snapshot.today && snapshot.now && action.time < String(snapshot.now).slice(11, 16))
        || (question && !dateGrounded(action.date, question, snapshot)
          && !(shiftExp && action.date === shiftExp.date && action.time === shiftExp.time) && !durOnly)
        || (question && parseWeekdayClock(question).time === undefined
          && action.time !== lessonOf(action.lessonId)?.time
          && !(shiftExp && action.date === shiftExp.date && action.time === shiftExp.time) && !durOnly)
        // A no-op reschedule (same slot, no duration change) is not
        // an execution — never card it as «نقل حصة».
        || (action.date === lessonOf(action.lessonId)?.date
          && action.time === lessonOf(action.lessonId)?.time
          && action.durationMinutes === undefined))) action = null;
      if (action && action.type === 'add_lesson' && (!snapshot.groups.some((g: any) => g.id === action.groupId && !g.archived)
        // Already on the calendar at that slot: adding again duplicates.
        || [...(snapshot.upcomingLessons||[]), ...(snapshot.recentLessons||[])].some((l:any)=>
          l.groupId===action.groupId && l.date===action.date && l.time===action.time && l.status!=='cancelled')
        || !validDateStr(action.date) || !validTimeStr(action.time)
        || action.date < snapshot.today
        || (action.date === snapshot.today && snapshot.now && action.time < String(snapshot.now).slice(11, 16))
        || (question && (!dateGrounded(action.date, question, snapshot)
          || parseWeekdayClock(question).time === undefined)))) action = null;
      // Round-14: duration only when Abdo said it («ساعة ونص»);
      // an invented 90 is stripped, the lesson itself is kept.
      // Team 4 live (2026-12-22): «حصة سريعة بسعر 100» — the said
      // price rides the lesson (amountDue); an invented price is
      // stripped, the lesson itself is kept.
      if (action && action.type === 'add_lesson' && action.price !== undefined
        && !(Number(action.price) > 0 && priceInContext(question, action.price))) delete action.price;
      if (action && action.type === 'add_lesson' && action.durationMinutes !== undefined
        && parseDurationMinutes(question) !== action.durationMinutes
        && parseClockRange(question)?.durationMinutes !== action.durationMinutes) delete action.durationMinutes; // round-18 range
      if (action && action.type === 'record_payment') {
        const p = snapshot.duePayments.find((x: any) => x.id === action.paymentId);
        action.amount = Number(action.amount);
        // Round-18: split payment («100 كاش و200 انستا\s*باي») — each
        // part keeps its own said method; overwriting every part
        // with the last method in the sentence mislabels the rest.
        const methodSaid = (m: string) => m === 'vodafone_cash' ? /فودافون/.test(norm(question))
          : m === 'instapay' ? /انستا\s*باي|instapay/.test(norm(question))
          : m === 'paypal' ? /باي\s*بال|paypal/.test(norm(question))
          : m === 'bank_transfer' ? /تحويل بنكي|بنك|فيزا|كارت/.test(norm(question))
          : /كاش|cash/.test(norm(question));
        if (!action.method || !methodSaid(action.method))
          action.method = saidPaymentMethod(question) || (saidWalletMethod(question) ? undefined : 'cash'); // round-25
        if (saidWalletMethod(question) && !saidPaymentMethod(question)) action.method = undefined;
        if (!p || !Number.isFinite(action.amount) || !(action.amount > 0) || action.amount > (p.remaining ?? p.due)
          // Round-16: «50% من المبلغ» — the 50 in the question is a
          // percent, never 50 EGP; only the relative amount grounds.
          || (question && (hasPercentPhrase(question) || hasMultiplierPhrase(question))
            && relativePaymentAmount(question, p.remaining ?? p.due) !== action.amount)
          || (question && paymentStatementBlocked(question))
          || (question && !amountInQuestion(question, action.amount)
            // Round-15: «دفعت الباقي/نص المبلغ» grounds exactly the
            // relative amount of the real remaining, nothing else.
            && relativePaymentAmount(question, p.remaining ?? p.due) !== action.amount
            // Round-19: «حق حصتين» grounds count × real price.
            && lessonPriceAmount(question, snapshot, p.studentId) !== action.amount)
          || (action.method !== undefined && !['cash', 'vodafone_cash', 'instapay', 'bank_transfer', 'paypal'].includes(action.method))) action = null; // round-25 wallet = no method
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
          // Round-29: «زود/ضيف يوم الاثنين لمجموعة X 6 بليل» is an
          // ADD, grounded only by that wording — a model addSlot
          // without it (or on an existing same-time slot) is a
          // silent double-booking / no-op card and is refused.
          if (action.addSlot) {
            const saidAdd = question && (/(زود|ضيف|اضيف|اضف|حط|زودي)\s+(يوم|ميعاد|موعد)/.test(norm(question)) || /(خلي|غير|عدل)\s+(مواعيد|ايام)/.test(norm(question)));
            const slot = (g.slots || []).find((x: any) => x.weekday === action.weekday);
            if (!saidAdd) action = null;
            else if (slot && slot.time === action.time) action = null; // already there
            else if (slot) { action.addSlot = undefined; action.moveFromWeekday = action.weekday; }
            else action.moveFromWeekday = undefined;
          }
          if (action && action.moveFromWeekday !== undefined && existing.length && !existing.includes(action.moveFromWeekday)) action = null;
          else if (action && !action.addSlot && !existing.includes(action.weekday) && action.moveFromWeekday === undefined) {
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
          if (action.grade && question && !gradesInQuestion(question).has(action.grade)) delete action.grade; // round-30 two grades
          if (action.parentPhone && question && !arabicDigits(question).replace(/\D/g,'').includes(String(action.parentPhone).replace(/\D/g,''))) delete action.parentPhone;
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
          if (action.sessionCount !== undefined && question && !new RegExp(`(?<![\\d.])${action.sessionCount}\\s*(حصص|حصه|باقه)|باقه\\s*${action.sessionCount}|(?:عدد\\s+)?حصص[^\\d]{0,40}(?<![\\d.])${action.sessionCount}(?!\\d)`).test(norm(arabicDigits(question)))) delete action.sessionCount; }
      }
      if (action && ['update_student', 'move_student', 'archive_student', 'delete_student'].includes(action.type)
        && !snapshot.students.some((x: any) => x.id === action.studentId && !x.archived)) action = null;
      if (action && action.type === 'move_student' && !snapshot.groups.some((g: any) => g.id === action.groupId && !g.archived)) action = null;
      if (action && ['update_group', 'archive_group', 'delete_group'].includes(action.type)
        && !snapshot.groups.some((g: any) => g.id === action.groupId && !g.archived)) action = null;
      if (action && action.type === 'update_group' && ((action.price !== undefined && !(Number.isFinite(Number(action.price)) && Number(action.price) >= 0))
        || (action.sessionCount !== undefined && ![1, 4, 8, 12].includes(action.sessionCount))
        || (action.pricePerSession !== undefined && !(Number.isFinite(Number(action.pricePerSession)) && Number(action.pricePerSession) >= 0))
        || (question && ((action.price !== undefined && !priceInContext(question, action.price)
            // Round-15: «زود سعر الباقة 50» grounds base + delta only.
            && !(relativePriceDelta(question) !== null && Number(action.price) ===
              Number(snapshot.groups.find((g: any) => g.id === action.groupId)?.price ?? NaN) + (relativePriceDelta(question) as number))
            // Round-16: «زود السعر 10% / خصم 20%» grounds base ± % only.
            && percentPriceResult(question, Number(snapshot.groups.find((g: any) => g.id === action.groupId)?.price ?? NaN)) !== Number(action.price)
            && multiplePriceResult(question, Number(snapshot.groups.find((g: any) => g.id === action.groupId)?.price ?? NaN)) !== Number(action.price))
          || (action.pricePerSession !== undefined && !priceInContext(question, action.pricePerSession)
            && !(relativePriceDelta(question) !== null && Number(action.pricePerSession) ===
              Number(snapshot.groups.find((g: any) => g.id === action.groupId)?.pricePerSession ?? NaN) + (relativePriceDelta(question) as number))
            && percentPriceResult(question, Number(snapshot.groups.find((g: any) => g.id === action.groupId)?.pricePerSession ?? NaN)) !== Number(action.pricePerSession)
            && multiplePriceResult(question, Number(snapshot.groups.find((g: any) => g.id === action.groupId)?.pricePerSession ?? NaN)) !== Number(action.pricePerSession))))
        || (action.name !== undefined && (!isPlausibleName(action.name, { allowDigits: true }) || (question && !groupNameGrounded(action.name, question, snapshot))))
        || (question && (action.price === 0 || action.pricePerSession === 0) && !explicitZero(question))
        || !(action.name || action.price !== undefined || action.pricePerSession !== undefined || action.sessionCount || action.grade || action.groupType || action.durationMinutes || action.color || action.scheduleRecurrence || action.removeWeekday !== undefined))) action = null;
      // Round-18: «خصم 50» grounds base-50 only — the delta itself
      // (50) sitting after سعر/جنيه is not the new price.
      if (action && action.type === 'update_group' && question && relativePriceDelta(question) !== null) {
        const grD = snapshot.groups.find((g: any) => g.id === action.groupId);
        const delta = relativePriceDelta(question) as number;
        for (const f of ['price', 'pricePerSession'] as const)
          if (action[f] !== undefined && Number(action[f]) === Math.abs(delta)
            && Number(action[f]) !== Number(grD?.[f] ?? NaN) + delta) delete action[f];
        if (!(action.name || action.price !== undefined || action.pricePerSession !== undefined || action.sessionCount || action.grade || action.groupType || action.durationMinutes || action.color || action.scheduleRecurrence || action.removeWeekday !== undefined)) action = null;
      }
      if (action && action.type === 'update_group' && action.name !== undefined) {
        // Convert BEFORE the label bits below, so the card reads
        // «الاسم: Old ← NewEnglishName», never the Arabic he said.
        const gr0 = snapshot.groups.find((g: any) => g.id === action.groupId);
        action.name = englishGroupName(action.name,
          (snapshot.students || []).filter((st: any) => !st.archived && gr0 && st.group === gr0.name)).slice(0, 80);
        if (gr0 && norm(action.name) === norm(gr0.name)) delete action.name;
        if (!(action.name || action.price !== undefined || action.pricePerSession !== undefined || action.sessionCount || action.grade || action.groupType || action.durationMinutes || action.color || action.scheduleRecurrence || action.removeWeekday !== undefined)) action = null;
      }
      // Round-29: recurrence/remove-day grounding — the value must
      // be exactly what the said phrase grounds for THIS group
      // (generic biweekly anchors to the next lesson, never flips
      // an existing parity, never invents one with no anchor).
      if (action && action.type === 'update_group' && action.scheduleRecurrence !== undefined) {
        const grR = snapshot.groups.find((g: any) => g.id === action.groupId);
        // Round-30: «المجموعة كلها» answers the R29 clarify — the
        // recurrence phrase lives in the previous user turn; and
        // «لوحده» said = student-only, a group flip is wrong-target.
        const histQ30 = (opts?.history || []).filter((h: any) => h.role === 'user').map((h: any) => h.text).reverse()
          .find((x: string) => saidRecurrence(x || ''));
        const effQ30 = question && saidRecurrence(question) ? question
          : (question && /^(ا|ب)$/.test(norm(question).trim()) ? `اسبوع ${norm(question).trim()}` // round-31 bare «ب»
          : (question && /المجموعه كلها|الجروب كله/.test(norm(question)) && histQ30 ? histQ30 : question));
        if (!question || /لوحده|لوحدها/.test(norm(question))
          || groundedRecurrence(effQ30 || '', snapshot, grR) !== action.scheduleRecurrence)
          delete action.scheduleRecurrence;
        if (!(action.name || action.price !== undefined || action.pricePerSession !== undefined || action.sessionCount || action.grade || action.groupType || action.durationMinutes || action.color || action.scheduleRecurrence || action.removeWeekday !== undefined)) action = null;
      }
      if (action && action.type === 'update_group' && action.removeWeekday !== undefined) {
        const grW = snapshot.groups.find((g: any) => g.id === action.groupId);
        const slotsW = [...new Set((grW?.slots || []).map((x: any) => x.weekday))];
        const saidRemove = question && /(شيل|احذف|امسح|الغي)\s+(يوم|ميعاد|موعد)/.test(norm(question))
          && parseWeekdayClock(question).weekday === action.removeWeekday;
        if (!saidRemove || !slotsW.includes(action.removeWeekday) || slotsW.length < 2)
          delete action.removeWeekday;
        if (!(action.name || action.price !== undefined || action.pricePerSession !== undefined || action.sessionCount || action.grade || action.groupType || action.durationMinutes || action.color || action.scheduleRecurrence || action.removeWeekday !== undefined)) action = null;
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
          && !new RegExp(`(?<![\\d.])${action.sessionCount}\\s*(حصص|حصه|باقه)|باقه\\s*${action.sessionCount}|(?:عدد\\s+)?حصص[^\\d]{0,40}(?<![\\d.])${action.sessionCount}(?!\\d)`).test(norm(arabicDigits(question))))
          delete action.sessionCount;
        if (!(action.name || action.price !== undefined || action.pricePerSession !== undefined || action.sessionCount || action.grade || action.groupType || action.durationMinutes || action.color || action.scheduleRecurrence || action.removeWeekday !== undefined)) action = null;
      }
      if (action && action.type === 'update_student' && action.name !== undefined
        && (!isPlausibleName(action.name) || (question && !nameInQuestion(action.name, question)))) action = null;
      // Round-28: «غير اسم مجموعة X لY» is a GROUP rename — a model
      // update_student name renames the student instead; strip it.
      if (action && action.type === 'update_student' && action.name !== undefined && question
        && /^(غير|عدل|بدل)\s+اسم\s+(المجموعه|مجموعه|الجروب|جروب)\s/.test(norm(question))) action = null;
      if (action && action.type === 'update_student' && action.grade !== undefined) {
        action.grade = normalizeGrade(action.grade);
        if (!action.grade || (question && extractGrade(question) !== action.grade)) delete action.grade;
      }
      if (action && action.type === 'update_student' && action.notes !== undefined)
        action.notes = scrubPortalUrls(scrubPhones(String(action.notes))).slice(0, 200);
      // Round-24: parent phone only from digits Abdo actually said —
      // a model-invented number never overwrites the real one.
      if (action && action.type === 'update_student' && action.parentPhone !== undefined) {
        const said = arabicDigits(question || '').replace(/[^\d]/g, '');
        const want = String(action.parentPhone).replace(/[^\d]/g, '');
        if (action.parentPhone === '' && /(امسح|احذف|شيل|فضي)\s+(ال)?رقم/.test(norm(question || ''))) { /* round-25 clear */ }
        // Round-28: «ضيف طالبة اسمها مريم…رقم ولي أمرها» — the
        // number is the NEW student's, never an overwrite of the
        // group student the model resolved.
        else if (question && /(ضيف|اضيف|اضف|دخل|ضم)\s+(طالب|طالبه)/.test(norm(question))) delete action.parentPhone;
        else if (!question || !want || !said.includes(want)) delete action.parentPhone;
      }
      // Round-30 lead 1: student recurrence only when «لوحده/
      // لوحدها» was said (or answers the clarify from history),
      // value exactly the anchored parity — never a flip, never
      // the group when he said the student alone (and vice versa).
      if (action && action.type === 'update_student' && action.scheduleRecurrence !== undefined) {
        const stR = snapshot.students.find((x: any) => x.id === action.studentId);
        const histQ30 = (opts?.history || []).filter((h: any) => h.role === 'user').map((h: any) => h.text).reverse()
          .find((x: string) => saidRecurrence(x || ''));
        const alone30 = /لوحده|لوحدها/.test(norm(question || ''))
          || (/^اسبوع\s+(ا|ب)$/.test(norm(question || '').trim()) && !!histQ30 && /لوحده|لوحدها/.test(norm(histQ30))); // round-30 parity answer
        const effQ30 = question && saidRecurrence(question) ? question : (alone30 && histQ30 ? histQ30 : question);
        if (!alone30 || !stR || groundedStudentRecurrence(effQ30 || '', snapshot, stR) !== action.scheduleRecurrence)
          delete action.scheduleRecurrence;
      }
      if (action && action.type === 'update_student' && action.extraGroupIds !== undefined) {
        // Two-groups: only real live groups, never the primary.
        const stX = snapshot.students.find((x: any) => x.id === action.studentId);
        const liveGroupIds = new Set((snapshot.groups || []).filter((g: any) => !g.archived).map((g: any) => g.id));
        // (primary dropped at the updateStudent choke point)
        action.extraGroupIds = normalizeExtraGroupIds(action.extraGroupIds)
          .filter((gid: string) => liveGroupIds.has(gid));
        if (!stX) delete action.extraGroupIds;
      }
      if (action && action.type === 'update_student' && action.school !== undefined) {
        action.school = cleanSchool(action.school);
        if (question && !schoolInQuestion(action.school, question)) delete action.school;
      }
      if (action && action.type === 'update_student' && action.curriculumType !== undefined) {
        action.curriculumType = cleanCurriculumType(action.curriculumType);
        if (question && !curriculumInQuestion(action.curriculumType, question)) delete action.curriculumType;
      }
      if (action && action.type === 'update_student' && !(action.name || action.grade || action.notes !== undefined || action.level || action.certificateName || action.school !== undefined || action.curriculumType !== undefined || action.parentPhone !== undefined || action.scheduleRecurrence || action.extraGroupIds !== undefined)) action = null; // round-25 '' clears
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
      if (action && action.type === 'open_dictation_practice' && !(snapshot.sets || []).some((x: any) => x.id === action.setId)) action = null;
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
          // Round-31: pronoun attendance («هي غابت امبارح وحضرت
          // النهاردة») died here — the student is named only in
          // history. The gendered pronoun + history student count
          // as naming; and a verb clause's own date binds the
          // lesson (absent-yesterday may not land on today).
          // Round-36: هي+هو in one breath («هي حضرت… وهو غاب»)
          // — BOTH gender antecedents name their student; the
          // last pronoun alone dropped her attendance card.
          const histAtts = opts?.history
            ? (/(^|\s)(وهي|هي)(\s|$|[،,.؟?])|حصتها|غيابها|حضورها/.test(norm(question))
                && /(^|\s)(وهو|هو)(\s|$|[،,.؟?])|حصته(?!ا)|غيابه|حضوره/.test(norm(question))
              ? ['f', 'm'].map((g: any) => deriveConversationState(opts.history, snapshot, question, g).student)
              : [deriveConversationState(opts.history, snapshot, question, pronounGenderOf(question)).student]
              ).filter(Boolean) : [];
          const clauseDate31 = (seg: string): string | null =>
            /(اول امبارح|من يومين|قبل امبارح)/.test(seg) ? addDays(snapshot.today, -2)
            : /(امبارح|البارحه)/.test(seg) ? addDays(snapshot.today, -1)
            : /بعد بكره/.test(seg) ? addDays(snapshot.today, 2)
            : /(بكره|غدا)/.test(seg) ? snapshot.tomorrow
            : /(النهارده|اليوم)/.test(seg) ? snapshot.today : null;
          const datedStatus31 = new Map<string, Set<string>>();
          {
            const verbs = [...qt3.matchAll(/(غابوا|مجوش|اعتذروا|اتاخروا|حضروا|غابت|غياب|غايبه|غايب|مجتش|مجاش|اعتذرت|اعتذر|مش جايه|مش جاي|متاخره|متاخر|اتاخرت|اتاخر|تاخرت|حضرت|حضور|حاضره|حاضر|غاب|حضر)/g)];
            verbs.forEach((m: any, j: number) => {
              const sub = qt3.slice(m.index, verbs[j + 1] ? verbs[j + 1].index : undefined);
              const d = clauseDate31(sub);
              if (!d) return;
              let st = /(غاب|مج|اعتذر|مش جاي|غياب|غايب)/.test(m[1]) ? 'absent'
                : /(متاخر|اتاخر|تاخر)/.test(m[1]) ? 'late' : 'present';
              const neg = /(ما|مش)\s*$/.test(qt3.slice(Math.max(0, m.index - 5), m.index))
                || (qt3[m.index + m[1].length] === 'ش' && !m[1].endsWith('ش'));
              if (neg) { if (st === 'present') st = 'absent'; else return; }
              datedStatus31.set(d, new Set([...(datedStatus31.get(d) || []), st]));
            });
          }
          attGrounded = Object.fromEntries(Object.entries(att).filter(([id, v]: any) => {
            const r = (le?.roster || []).find((x: any) => x.id === id);
            const namedHere = (r && studentNamedInQuestion({ name: r.name }, question))
              || (histAtts.some((h: any) => h.id === id)
                && /(^|\s)(وهي|هي|وهو|هو)(\s|$|[،,.؟?])|غيابها|غيابه|حضورها|حضوره|انها|انه/.test(qt3)); // round-33 إنها
            const dated = le?.date ? datedStatus31.get(le.date) : undefined;
            if (dated && dated.size && !dated.has(v)) return false;
            if (v === 'present') return /حضر|حاضر|حضور/.test(qt3)
              && (namedHere || /الكل|كلهم|جميع|كله حاضر/.test(qt3));
            return v === 'absent' ? (/غاب|غايب|غياب|اعتذر|مجتش|مجاش|مش جاي|هتغيب|هيغيب|ما حضرتش|محضرتش/.test(qt3) && namedHere) // round-26/31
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
      if (action && action.type === 'add_inspiration') {
        if (!String(action.text || '').trim()) action = null;
        else action.text = scrubPortalUrls(scrubPhones(String(action.text))).trim().slice(0, 300);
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
        // Round-32 lead 2: parity-op recurrence grounding. A bare
        // «أسبوع ب»/«ب» answer accepted ANY groupId (and a group
        // with no history at all); update_student_full's bare
        // answer died on the missing «لوحده». The target is
        // grounded only by the prior recurrence request + the
        // assistant's أ ولا ب ask; a named request must name
        // THIS group/student (pronoun + history counts).
        let parityQ32 = question;
        if (action && ['update_group_full', 'update_student_full'].includes(action.op)
          && action.scheduleRecurrence !== undefined && question) {
          const qn32 = norm(question).trim();
          const bare32 = /^اسبوع\s+(ا|ب)$/.test(qn32)
            || (/^(ا|ب)$/.test(qn32) && (opts?.history || []).some((h: any) =>
              h.role === 'assistant' && /اسبوع ا ولا اسبوع ب/.test(norm(String(h.text || '')))));
          if (bare32) {
            const prior32 = [...(opts?.history || [])].filter((h: any) => h.role === 'user')
              .map((h: any) => String(h.text || '')).reverse()
              .find((x: string) => saidRecurrence(x));
            const asked32 = (opts?.history || []).some((h: any) => h.role === 'assistant'
              && /اسبوع ا ولا اسبوع ب/.test(norm(String(h.text || ''))));
            let grounded32 = false;
            if (prior32 && asked32) {
              if (action.op === 'update_group_full') {
                const grPrior32 = resolveGroupRef('', snapshot, prior32)
                  || (snapshot.groups || []).find((g: any) => !g.archived
                    && g.name === resolveStudentMention(prior32, snapshot).student?.group);
                grounded32 = !!grPrior32 && grPrior32.id === action.groupId;
              } else {
                const stPrior32 = resolveStudentMention(prior32, snapshot).student;
                grounded32 = !!stPrior32 && stPrior32.id === action.studentId
                  && /لوحده|لوحدها/.test(norm(prior32));
              }
            }
            if (!grounded32) action = null;
            else parityQ32 = `${prior32} اسبوع ${qn32.replace(/^اسبوع\s+/, '')}`;
          } else if (action.op === 'update_group_full') {
            const grN32 = (snapshot.groups || []).find((x: any) => x.id === action.groupId);
            const histSt32 = opts?.history
              ? deriveConversationState(opts.history, snapshot, question, pronounGenderOf(question)).student : null;
            const pronoun32 = !!histSt32 && !!grN32 && histSt32.group === grN32.name
              && /(ليها|لها|ليه|له|خليها|خليه|المجموعه كلها|الجروب كله)(\s|$|[،,.؟?])/.test(norm(question));
            if (!grN32 || (!groupNamedInQuestion(grN32, snapshot, question) && !pronoun32)) action = null;
          } else {
            const stN32 = (snapshot.students || []).find((x: any) => x.id === action.studentId);
            const histSt32 = opts?.history
              ? deriveConversationState(opts.history, snapshot, question, pronounGenderOf(question)).student : null;
            const pronoun32 = !!histSt32 && histSt32.id === action.studentId
              && /(لوحده|لوحدها|ليها|لها|ليه|له|خليها|خليه)(\s|$|[،,.؟?])/.test(norm(question));
            if (!stN32 || (!studentNamedInQuestion(stN32, question) && !pronoun32)) action = null;
          }
        }
        if (action) action = validateParityAction(action, snapshot, parityQ32);
        if (action && question) {
          const PARITY_VERB: Record<string, RegExp> = {
            bulk_delete_students: /امسح|احذف|شيل|حذف/, cascade_delete_group: /امسح|احذف|شيل|حذف/,
            delete_future_group_lessons: /امسح|احذف|شيل|حذف/, permanent_delete: /امسح|احذف|نهائي|حذف/,
            clear_trash: /فرغ|امسح|فضي|سله/, promote_students: /رقي|ترقيه|انقلهم|صف/,
            delete_payment_record: /امسح|احذف|شيل|حذف/, delete_finance_account: /امسح|احذف|شيل|حذف/,
            delete_finance_category: /امسح|احذف|شيل|حذف/, delete_inspiration: /امسح|احذف|شيل|حذف/,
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
      // Round-25: «امسح رقم ولي أمر عمر / احذف رابط متابعته / امسح
      // اسم جودي» — the delete verb's object is a FIELD, never the
      // student; a model delete/archive card for it is stripped.
      if (action && question && ['delete_student','archive_student'].includes(action.type)
        && /(امسح|احذف|شيل|حذف|مسح|فضي)\s+(ال)?(رقم|رابط|لينك|اسم|بوابه|رقمها|رقمه)/.test(norm(question))) action = null;
      if (action && question && ['update_student','move_student','archive_student','delete_student','unarchive_student','add_certificate','advance_payment','update_payment_plan','open_student'].includes(action.type)) {
        const stN = (snapshot.students || []).find((x: any) => x.id === action.studentId);
        const histSt = opts?.history ? deriveConversationState(opts.history, snapshot, question, pronounGenderOf(question)).student : null;
        // Round-38: bulk-all («أرشف كل الطلاب ما عدا هي وهو»)
        // grounds every NON-excluded student; the tail pronoun
        // is the excluded one, never the target.
        const bulkOk38 = /(كل الطلاب|كل الطلبه|الكل)/.test(norm(question))
          && ['archive_student','delete_student'].includes(action.type);
        const pronounOk = bulkOk38 || (!!histSt && histSt.id === action.studentId
          && (/(ليها|لها|ليه|له|عندها|عنده|بتاعتها|بتاعته|حصتها|حصته|ميعادها|ميعاده|رابطها|رابطه|ملفها|ملفه|مدرستها|مدرسته|منهجها|منهجه|الغيها|اجلها|انها|انه|هي|هو|لوحده|لوحدها)(\s|$|[،,.؟?])/.test(norm(question)) || /^اسبوع\s+(ا|ب)$/.test(norm(question).trim()))) // round-30 clarify/parity answer
          || (!!pendingMove31 && action.type === 'move_student' // round-31 pending move card
            && pendingMove31.move.studentId === action.studentId
            && pendingMove31.move.groupId === action.groupId);
        if (!stN || (!studentNamedInQuestion(stN, question) && !pronounOk)) action = null;
      }
      if (action && question && action.type === 'record_payment') {
        const payN = (snapshot.duePayments || []).find((x: any) => x.id === action.paymentId);
        const stN = (snapshot.students || []).find((x: any) => x.id === payN?.studentId);
        const histPay = opts?.history ? deriveConversationState(opts.history, snapshot, question, pronounGenderOf(question)).student : null;
        if (!stN || (!studentNamedInQuestion(stN, question) && !(histPay && histPay.id === stN.id && /(انها|انه|ليها|لها|دفعها|عليها|عليه|(^|\s)(هي|هو|له)(\s|$))/.test(norm(question))))) action = null;
        // Round-18: two students in one sentence — the amount must
        // sit in THIS student's clause («جودي دفعت 150 وعمر دفع
        // 200» never records Omar 150).
        if (action && stN) {
          const qn = norm(arabicDigits(question));
          const mentions: { id: string; at: number; end: number }[] = [];
          for (const st of (snapshot.students || []).filter((x: any) => !x.archived))
            for (const nm of [st.name, st.nameEn]) {
              const nn = norm(String(nm || ''));
              if (nn.split(' ').length < 2) continue;
              // Round-30: EVERY occurrence — «اعمل حصة لجودي…
              // وسجل إن جودي دفعت 200» kept only her first
              // mention, whose clause has no amount.
              for (let at = qn.indexOf(nn); at >= 0; at = qn.indexOf(nn, at + nn.length))
                if (!mentions.some(m => m.id === st.id && m.at === at))
                  mentions.push({ id: st.id, at, end: at + nn.length });
            }
          mentions.sort((a, b) => a.at - b.at);
          const mine = mentions.findIndex(m => m.id === stN.id);
          if (mentions.length > 1 && mine >= 0) {
            const seg = mentions.map((m, i) => m.id === stN.id
              ? qn.slice(m.end, i + 1 < mentions.length ? mentions[i + 1].at : undefined) : '')
              .join(' ');
            const segNums = (seg.match(/\d+(?:\.\d+)?/g) || []).map(Number);
            // Round-29: «X وY دفعوا 300 و200» — amounts pair with
            // the names IN ORDER after the plural verb; the first
            // student's clause carries no number at all.
            const tail29 = /دفعوا|سددوا/.test(qn)
              ? qn.slice(qn.search(/دفعوا|سددوا/)) : '';
            const paired29 = [...tail29.matchAll(/(?<!\d)(\d+(?:\.\d+)?)(?!\d)/g)]
              .map(m => Number(m[1])).filter(x => x > 0);
            const pairedOk = paired29.length === mentions.length
              && paired29[mine] === Number(action.amount);
            if (!pairedOk && !segNums.includes(Number(action.amount))
              && amountWordsInQuestion(seg) !== Number(action.amount)) action = null;
          }
        }
      }
      if (action && question && action.groupId
        && ['move_student','update_group','archive_group','delete_group','duplicate_group','unarchive_group','open_group','change_group_time','add_lesson','add_student','create_homework'].includes(action.type)) {
        const grN = (snapshot.groups || []).find((x: any) => x.id === action.groupId);
        const histSt2 = opts?.history ? deriveConversationState(opts.history, snapshot, question, pronounGenderOf(question)).student : null;
        const pronounGroupOk = !!histSt2 && !!grN && histSt2.group === grN.name
          && /(ليها|لها|ليه|له|عندها|عنده|بتاعتها|بتاعته|حصتها|حصته|ميعادها|ميعاده|رابطها|رابطه|ملفها|ملفه|الغيها|اجلها|انها|انه|المجموعه كلها|الجروب كله)(\s|$|[،,.؟?])/.test(norm(question)); // round-30 clarify answer
        // Round-31: group no-anchor parity answer («أسبوع ب» /
        // bare «ب») names no group in the answer itself — the
        // group is grounded only by the prior recurrence request
        // + the assistant's أ ولا ب ask, and only for THAT group.
        const parityGroupOk = !!grN && action.type === 'update_group'
          && action.scheduleRecurrence
          && (/^اسبوع\s+(ا|ب)$/.test(norm(question).trim()) || /^(ا|ب)$/.test(norm(question).trim()))
          && (opts?.history || []).some((h: any) => h.role === 'assistant'
            && /اسبوع ا ولا اسبوع ب/.test(norm(String(h.text || ''))))
          && (() => {
            const prior = [...(opts?.history || [])].filter((h: any) => h.role === 'user')
              .map((h: any) => String(h.text || '')).reverse()
              .find((x: string) => saidRecurrence(x));
            if (!prior) return false;
            const grPrior = resolveGroupRef('', snapshot, prior)
              || (snapshot.groups || []).find((g: any) => !g.archived
                && g.name === resolveStudentMention(prior, snapshot).student?.group);
            return !!grPrior && grPrior.id === grN.id;
          })();
        const moveGroupOk = !!pendingMove31 && !!grN && grN.id === pendingMove31.move.groupId
          && ['move_student', 'add_lesson'].includes(action.type); // round-31
        if (!grN || (!groupNamedInQuestion(grN, snapshot, question) && !pronounGroupOk && !parityGroupOk && !moveGroupOk)) action = null;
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
        // Round-18: a clock range binds its START («من 9 ل10» =
        // 21:00), never the end parseWeekdayClock returns last.
        const rangeWC = parseClockRange(question);
        const expectedTime = rangeWC && ['add_lesson', 'reschedule_lesson'].includes(action.type)
          ? rangeWC.time : parsedWC.time;
        if (expectedTime && action.time && action.time !== expectedTime && !pmFlip
          && !(['add_lesson', 'reschedule_lesson', 'change_group_time'].includes(action.type)
            && saidClockTimes(question).includes(action.time))) action = null; // round-29 two clocks
        if (action && action.type === 'change_group_time' && parsedWC.weekday !== undefined
          && action.weekday !== parsedWC.weekday
          && !norm(question).split(/[^\u0600-\u06FFa-z]+/).filter(Boolean)
            .some((tok: string) => (WD_TOKEN[tok.replace(/^و/, '')] ?? WD_TOKEN[tok]) === action.weekday)) action = null;
        // Weekday binding: a named weekday must match the created
        // lesson date / group days exactly.
        if (action && parsedWC.weekday !== undefined && action.type === 'add_lesson'
          && weekdayAr(action.date) !== WD[parsedWC.weekday]) action = null;
        // Named weekday/clock binds the TARGET lesson too: «الغي حصة
        // السبت الساعة 9» can never cancel Sunday's 10:00 lesson.
        if (action && ['cancel_lesson','delete_lesson','complete_lesson','exempt_lesson'].includes(action.type)) {
          const leW = lessonOf(action.lessonId);
          // Round-30: in a multi-intent message the clock belongs
          // to ITS clause («اعمل حصة…8 بليل وامسح حصة عمر بكرة» —
          // 20:00 bound the delete target and stripped it).
          const clause30 = norm(question).split(/\s+و(?=(?:سجل|الغي|اجل|قدم|اعملها|اعمله|اعمل|احجز|ابعت|ضيف|انقل|حط|امسح|احذف|شيل|غير|ارشف|زود)\s)/)
            .find((c: string) => /(الغي|امسح|احذف|شيل|كمل|خلص|اعفي|اعف)/.test(c) && /حصه|حصت/.test(c));
          const wc30 = clause30 ? parseWeekdayClock(clause30) : parsedWC;
          if (leW && wc30.weekday !== undefined && weekdayAr(leW.date) !== WD[wc30.weekday]) action = null;
          else if (leW && wc30.time && leW.time !== wc30.time) action = null;
        }
        if (action && action.type === 'reschedule_lesson') {
          const leW = lessonOf(action.lessonId);
          if (leW && parsedWC.fromWeekday !== undefined && weekdayAr(leW.date) !== WD[parsedWC.fromWeekday]) action = null;
          else if (parsedWC.weekday !== undefined && weekdayAr(action.date) !== WD[parsedWC.weekday]) action = null;
        }
        // Round-18: ordinal binds the target («تاني حصة» is never
        // the next lesson, «آخر حصة» never the first).
        if (action && ['cancel_lesson', 'delete_lesson', 'complete_lesson', 'exempt_lesson', 'reschedule_lesson'].includes(action.type)) {
          const ord = ordinalLessonIndex(question);
          const leO = lessonOf(action.lessonId);
          if (ord !== null && leO) {
            const poolO = (snapshot.upcomingLessons || [])
              .filter((l: any) => !['completed', 'cancelled'].includes(l.status)
                && (!nextLessonOnly33(question) || !lessonStarted33(l, snapshot)) // round-33 اللي بعد الجاية
                && (l.group === leO.group || (leO.studentId && l.studentId === leO.studentId)))
              .sort((a: any, b: any) => (a.date + a.time).localeCompare(b.date + b.time));
            const want = ord < 0 ? poolO[poolO.length - 1] : poolO[ord];
            if (!want || want.id !== leO.id) action = null;
          }
        }
        // Round-23: «مش بتاعة النهاردة/بكرة» binds the target too —
        // the model may not cancel/delete/reschedule that day's lesson.
        if (action && ['cancel_lesson', 'delete_lesson', 'complete_lesson', 'exempt_lesson', 'reschedule_lesson'].includes(action.type)) {
          const qn23 = norm(question);
          const excl23 = /مش بتاعه النهارده|مش بتاعه اليوم/.test(qn23) ? snapshot.today
            : /مش بتاعه بكره/.test(qn23) ? snapshot.tomorrow : null;
          const leX = lessonOf(action.lessonId);
          if (excl23 && leX && leX.date === excl23) action = null;
        }
        // Round-33: «الحصة الجاية» is never the already-started/
        // attended lesson — a model أجل/الغي/امسح on it is stripped.
        if (action && ['cancel_lesson', 'delete_lesson', 'exempt_lesson', 'reschedule_lesson'].includes(action.type)
          && nextLessonOnly33(question) && lessonStarted33(lessonOf(action.lessonId), snapshot)) action = null;
        // Round-34: «خلص حصة الجاية» — the next lesson has not
        // started, so completing ANY lesson for it is wrong-target
        // (the started one silently completed). Clause-scoped so
        // «خلص بتاعة النهاردة وأجل الجاية» still passes.
        if (action && action.type === 'complete_lesson') {
          const clause34 = norm(question).split(/\s+و(?=(?:سجل|الغي|اجل|قدم|اعملها|اعمله|اعمل|احجز|ابعت|ضيف|انقل|حط|امسح|احذف|شيل|غير|ارشف|زود|اديلها|اديله)\s)/)
            .find((c: string) => /(خلص|كمل|انهي)/.test(c) && /حصه|حصت/.test(c));
          if (clause34 && nextLessonOnly33(clause34)) action = null;
        }
        // Round-35: declarative «معفية/مش معفية» never cards an
        // exempt; bare exempt (singular or plural حصتهم) with a
        // started-today + future lesson asks locally, so a model
        // card on the started lesson is wrong-target; an explicit
        // named day (بتاعة بكرة/بعد بكرة/امبارح) binds the target.
        if (action && action.type === 'exempt_lesson' && declarativeExempt35(question)) action = null;
        // Round-36: declarative اتلغت/اتأجلت head never cards its
        // student (mixed declarative+command carded BOTH); double
        // correction keeps only the LAST قصدي student; exclusion
        // tail strips the excluded student's lesson; a payment
        // half without an amount never records money.
        if (action && ['cancel_lesson', 'delete_lesson', 'reschedule_lesson', 'exempt_lesson', 'complete_lesson'].includes(action.type)) {
          const le36 = lessonOf(action.lessonId);
          const declHead36 = declarativePastHead36(question);
          if (le36 && declHead36) {
            const declSt36 = resolveStudentMention(declHead36, snapshot).student;
            if (declSt36 && (le36.group === declSt36.group || le36.studentId === declSt36.id)) action = null;
          }
          const corr36 = correctionParts36(question);
          if (action && le36 && corr36) {
            const last36 = resolveStudentMention(corr36[corr36.length - 1], snapshot).student;
            if (last36 && le36.group !== last36.group && le36.studentId !== last36.id) action = null;
          }
          const excl36 = excludedTail36(question);
          if (action && le36 && excl36 && !/^(هي|هو)$/.test(excl36)) {
            const exclSt36 = resolveStudentMention(excl36, snapshot).student
              || (snapshot.students || []).find((x: any) => !x.archived
                && norm(String(x.name || '').split(/\s+/)[0]) === norm(excl36.split(/\s+/)[0])
                && norm(question).includes(norm(String(x.name || ''))));
            if (exclSt36 && (le36.group === exclSt36.group || le36.studentId === exclSt36.id)) action = null;
          }
        }
        // Round-37: verb correction («الغي…قصدي أجلها») keeps
        // ONLY the corrected verb; declarative state statements
        // never card; «امسح كل حصص X» is never delete_student;
        // pronoun exclusion (غير هي) strips her lesson too.
        if (action && question) {
          const vc37 = String(question).match(/\s+(?:لا\s+)?(?:قصدي|أقصد|اقصد)\s+(أجلها|اجلها|أجله|اجله|الغيها|الغيه|اعفيها|اعفيه)(?:\s|$)/);
          if (vc37 && ['cancel_lesson', 'delete_lesson', 'reschedule_lesson', 'exempt_lesson', 'complete_lesson'].includes(action.type)) {
            const want37 = /جل/.test(vc37[1]) ? 'reschedule_lesson' : /الغي/.test(vc37[1]) ? 'cancel_lesson' : 'exempt_lesson';
            if (action.type !== want37) action = null;
          }
          if (action && declarative37(question)
            && ['cancel_lesson', 'delete_lesson', 'reschedule_lesson', 'exempt_lesson', 'complete_lesson',
              'archive_student', 'delete_student', 'record_payment', 'save_lesson_report'].includes(action.type)) action = null;
          // Declarative head beside a command («مدفوعة واعفي
          // عمر») never cards the declarative student.
          const declMix37 = String(question).match(/^(.+?)\s+و(?:اعفي|الغي|أجل|اجل|خلص|سجل|امسح|احذف|ابعت)(?:\s+.*)?$/);
          if (action && declMix37 && declarative37(declMix37[1])
            && ['cancel_lesson', 'delete_lesson', 'reschedule_lesson', 'exempt_lesson', 'complete_lesson'].includes(action.type)) {
            const declSt37 = resolveStudentMention(declMix37[1], snapshot).student;
            const le37 = lessonOf(action.lessonId);
            if (declSt37 && le37 && (le37.group === declSt37.group || le37.studentId === declSt37.id)) action = null;
          }
          if (action && action.type === 'delete_student' && /حصص|حصه|حصتها|حصته/.test(norm(question))
            && !/كل الطلاب|كل الطلبه/.test(norm(question))) action = null;
          const excl37 = excludedTail36(question);
          if (action && excl37 && /^(هي|هو)$/.test(excl37)
            && ['cancel_lesson', 'delete_lesson', 'reschedule_lesson', 'exempt_lesson', 'complete_lesson'].includes(action.type)) {
            const le37 = lessonOf(action.lessonId);
            const exclSt37 = opts?.history
              ? deriveConversationState(opts.history, snapshot, question, excl37 === 'هي' ? 'f' : 'm').student : null;
            if (le37 && exclSt37 && (le37.group === exclSt37.group || le37.studentId === exclSt37.id)) action = null;
          }
        }
        // Round-38: exclusion set (هي وهو / two named) strips
        // EVERY excluded student's action — lesson, student,
        // payment, portal, attendance keys (it kept Omar, the
        // excluded one); «كل حصص X ما عدا الجاية» strips the
        // next lesson; a destination correction («لبعد بكرة
        // قصدي بكرة») strips the rejected-date reschedule.
        if (action && question) {
          const tail38 = excludedTail36(question);
          if (tail38 && !/^(الجاية|اللي بعد الجاية|حصتها الجاية|حصته الجاية)$/.test(tail38.trim())) {
            const excl38: any[] = (snapshot.students || []).filter((x: any) => !x.archived
              && [x.name, x.nameEn].some((n: any) => n && String(n).trim().split(/\s+/).length >= 2
                && norm(tail38).includes(norm(String(n)))));
            for (const rawTok38 of tail38.trim().split(/\s+/)) {
              const tok = rawTok38.replace(/^و(?=هي$|هو$)/, '');
              if (tok === 'هي' || tok === 'هو') {
                const st38 = opts?.history
                  ? deriveConversationState(opts.history, snapshot, question, tok === 'هي' ? 'f' : 'm').student : null;
                if (st38 && !excl38.some((x: any) => x.id === st38.id)) excl38.push(st38);
              }
            }
            if (excl38.length) {
              if (action.type === 'save_lesson_report' && action.attendance) {
                const att38 = { ...action.attendance };
                for (const st38 of excl38) delete att38[st38.id];
                if (!Object.keys(att38).length) action = null;
                else action = { ...action, attendance: att38 };
              } else if (excl38.some((st38: any) => {
                if (action.studentId) return action.studentId === st38.id;
                if (action.paymentId) return (snapshot.duePayments || [])
                  .some((p: any) => p.id === action.paymentId && p.studentId === st38.id);
                if (action.lessonId) { const l38 = lessonOf(action.lessonId);
                  return !!l38 && (l38.group === st38.group || l38.studentId === st38.id); }
                return false;
              })) action = null;
            }
          }
          if (action && action.lessonId
            && /كل حصص|حصص.+كلها/.test(norm(question))
            && /(ما عدا|ماعدا|باستثناء|ما خلا|خلا|حاشا|بدون|بلا|سوى|عدا|الا|إلا)\s+(الجايه|اللي بعد الجايه|بتاعه بكره|بتاعه بعد بكره)/.test(norm(question))) { // R39
            const le38 = lessonOf(action.lessonId);
            if (le38) {
              const future38 = (snapshot.upcomingLessons || [])
                .filter((l: any) => l.group === le38.group
                  && !['completed', 'cancelled'].includes(l.status)
                  && !lessonStarted33(l, snapshot))
                .sort((a: any, b: any) => (a.date + a.time).localeCompare(b.date + b.time));
              const skip38 = /اللي بعد الجايه/.test(norm(question)) ? 1 : 0; // R39 بتاعة بكرة = next when it is tomorrow
              const skipDay39 = /بتاعه بعد بكره/.test(norm(question)) ? addDays(snapshot.today, 2)
                : /بتاعه بكره/.test(norm(question)) ? addDays(snapshot.today, 1) : null;
              if (skipDay39 && le38.date === skipDay39) action = null;
              if (future38[skip38]?.id === le38.id) action = null;
            }
          }
          if (action && (action.type === 'reschedule_lesson' || action.type === 'add_lesson')) {
            const dest38 = String(question).match(/\s+(?:لا\s+)?(?:قصدي|أقصد|اقصد)\s+(?:ل)?(بعد\s+بكرة|بكرة|النهاردة|النهارده)(?:\s|$)/);
            if (dest38 && /(أجل|اجل|انقل|حصة سريعة|حصه سريعه)/.test(norm(question))) {
              const off38 = /بعد/.test(dest38[1]) ? 2 : /بكرة/.test(dest38[1]) ? 1 : 0;
              if (action.date !== addDays(snapshot.today, off38)) action = null;
            }
          }
        }
        if (action && action.type === 'record_payment' && compound36(question)
          && /(دفعت|دفع)/.test(norm(question))) {
          const amounts36 = [...norm(arabicDigits(question)).matchAll(/(?<!\d)(\d{1,7})(?!\d)/g)]
            .map((m: any) => Number(m[1]));
          if (!amounts36.includes(Number(action.amount))) action = null;
        }
        if (action && action.type === 'exempt_lesson' && !nextLessonOnly33(question)
          && saidDayOffset35(question) === null && ordinalLessonIndex(question) === null
          && !parseWeekdayClock(question).time && parseWeekdayClock(question).weekday === undefined
          && !/بتاعه النهارده|حصه النهارده|شغاله/.test(norm(question))) {
          const le35 = lessonOf(action.lessonId);
          if (le35 && lessonStarted33(le35, snapshot)
            && (snapshot.upcomingLessons || []).some((l: any) => l.group === le35.group
              && !['completed', 'cancelled'].includes(l.status) && !lessonStarted33(l, snapshot)))
            action = null;
        }
        if (action && ['cancel_lesson', 'delete_lesson', 'complete_lesson', 'exempt_lesson'].includes(action.type)) {
          const clause35 = norm(question).split(/\s+و(?=(?:سجل|الغي|اجل|قدم|اعملها|اعمله|اعمل|احجز|ابعت|ضيف|انقل|حط|امسح|احذف|شيل|غير|ارشف|زود|خلص|كمل|اعفي|اعفيها|اعفيه|اديلها|اديله|غابت|غاب|حضرت|حضر|اتاخرت|اتاخر)\s)/)
            .find((c: string) => /(الغي|امسح|احذف|شيل|كمل|خلص|اعفي|اعف)/.test(c) && /حصه|حصت/.test(c));
          // Round-38: destination correction («لبعد بكرة قصدي
          // بكرة») — the corrected day binds, not the rejected.
          const destCorr38 = String(question).match(/\s+(?:لا\s+)?(?:قصدي|أقصد|اقصد)\s+(?:ل)?(بعد\s+بكرة|بكرة|النهاردة|النهارده)(?:\s|$)/);
          const off35 = destCorr38 && /(أجل|اجل|انقل|حصة سريعة|حصه سريعه)/.test(norm(question))
            ? (/بعد/.test(destCorr38[1]) ? 2 : /بكرة/.test(destCorr38[1]) ? 1 : 0)
            : clause35 ? saidDayOffset35(clause35) : null;
          const le35 = lessonOf(action.lessonId);
          if (off35 !== null && le35 && le35.date !== addDays(snapshot.today, off35)) action = null;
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
            else if (gr2 && okGroups.size && !okGroups.has(gr2.name) && !named.some((x:any)=>gr2.name?.includes(x.name)||gr2.name?.includes(x.nameEn))
              && !(pendingMove31 && gr2.id === pendingMove31.move.groupId
                && ['move_student', 'add_lesson'].includes(action.type))) action = null; // round-31
            else if (le2 && okGroups.size && !okGroups.has(le2.group)) action = null;
          }
        }
        // Gendered pronoun binds the lesson target (team 16): «الغي
        // حصته» after Judy Mahmoud can never cancel her lesson, and
        // with no same-gender student in history the model may not
        // guess a lesson at all.
        if (action && ['cancel_lesson','delete_lesson','complete_lesson','exempt_lesson','reschedule_lesson'].includes(action.type)) {
          const pg = pronounGenderOf(question);
          const namedAny = (snapshot.students || []).some((x:any) => !x.archived
            && [x.name, x.nameEn].some((n:any) => n && String(n).trim().split(/\s+/).length >= 2 && q.includes(norm(String(n)))));
          // Round-38: «اعفي الكل ما عدا هي وهو» — هي/هو are the
          // EXCLUDED antecedents; the remaining student's lesson
          // must not be stripped as wrong-gender target.
          const bulkExcl38 = /(الكل|كل الطلاب|كل الطلبه)/.test(norm(question))
            && !!excludedTail36(question);
          if (pg && !namedAny && !bulkExcl38) {
            const leG = lessonOf(action.lessonId);
            // Round-35: BOTH gendered pronouns said («اعفيها من
            // حصتها الجاية واعفيه من حصته الجاية») — each lesson
            // binds its own gender's antecedent, never the last
            // pronoun for the whole message.
            const bothG35 = (/(حصتها|اعفيها|ليها)/.test(q) && /(حصته|اعفيه)(?!ا)/.test(q))
              || /(حصتهم|حصصهم|اعفيهم|الغيهم)/.test(q);
            const histGs = bothG35 && opts?.history
              ? ['f', 'm'].map((g: any) => deriveConversationState(opts.history, snapshot, question, g).student).filter(Boolean)
              : [opts?.history ? deriveConversationState(opts.history, snapshot, question, pg).student : null].filter(Boolean);
            if (!histGs.length || !leG || !histGs.some((h: any) => leG.group === h.group || leG.studentId === h.id)) action = null;
          }
        }
        // Bare UNIQUE first name binds the target too («غير ميعاد جودي»
        // with one Judy must hit Judy's group, not another).
        if (action && !['add_student', 'add_lesson', 'add_group'].includes(action.type)) {
          // Round-18: clitic «وعمر» still names Omar — without
          // stripping, only the first student counted as named and
          // the second student's payment was stripped as wrong-target.
          const qTokB = new Set(nameTokens(question).flatMap(tok => {
            const out = [tok];
            for (const pre of ['لل', 'و', 'ل', 'ب']) if (tok.startsWith(pre) && tok.length > pre.length + 2) out.push(NAME_ALIASES[tok.slice(pre.length)] || tok.slice(pre.length));
            return out;
          }));
          const firstOwners = new Map<string, any[]>();
          (snapshot.students || []).filter((x: any) => !x.archived).forEach((x: any) => {
            const firsts = new Set([nameTokens(String(x.name || ''))[0], nameTokens(String(x.nameEn || ''))[0]].filter(Boolean));
            firsts.forEach((f: string) => { if (f.length > 2) firstOwners.set(f, [...(firstOwners.get(f) || []), x]); });
          });
          const uniqueNamed = [...firstOwners.entries()].filter(([f, owners]) => qTokB.has(f) && owners.length === 1).map(([, o]) => o[0]);
          // Round-22: a FULL name said («…وسجل دفع جودي محمود 300»
          // with a second Judy on the roster) also names its owner —
          // counting only unique first names left Omar as the sole
          // «named» student and dropped Judy's payment as wrong-target.
          const fullNamed = (snapshot.students || []).filter((x: any) => !x.archived
            && [x.name, x.nameEn].some((n: any) => n && String(n).trim().split(/\s+/).length >= 2 && q.includes(norm(String(n)))));
          // A correction («الغي حصة عمر مش جودي محمود») names ONE
          // target — the rejected full name must not re-admit her.
          const corrU = aiLocalImpl.resolveCorrectionStudent?.(question, snapshot) ?? null;
          const uniq = corrU ? [corrU]
            : [...new Map([...uniqueNamed, ...fullNamed].map((x: any) => [x.id, x])).values()];
          if (uniq.length === 1) {
            const u = uniq[0];
            const leB = [...(snapshot.upcomingLessons || []), ...(snapshot.recentLessons || [])].find((x: any) => x.id === action.lessonId);
            const grB = (snapshot.groups || []).find((x: any) => x.id === action.groupId);
            const payB = (snapshot.duePayments || []).find((x: any) => x.id === action.paymentId);
            if (action.studentId && action.studentId !== u.id) action = null;
            else if (grB && u.group && grB.name !== u.group
              && !(pendingMove31 && grB.id === pendingMove31.move.groupId
                && action.type === 'move_student')) action = null; // round-31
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
        const verb:any={delete_student:'حذف الطالب',archive_student:'أرشفة الطالب',delete_group:'حذف المجموعة',archive_group:'أرشفة المجموعة',delete_lesson:'حذف حصة',cancel_lesson:'إلغاء حصة',complete_lesson:'إكمال حصة',exempt_lesson:'إعفاء حصة',record_payment:'تسجيل دفع',change_group_time:'تغيير ميعاد مجموعة',reschedule_lesson:'نقل حصة',add_lesson:'إضافة حصة',add_student:'إضافة طالب',add_group:'إضافة مجموعة',duplicate_group:'تكرار مجموعة',move_student:'نقل الطالب',update_student:'تعديل الطالب',update_group:'تعديل المجموعة',add_todo:'إضافة مهمة',toggle_todo:'تعليم مهمة',delete_todo:'حذف مهمة',remember:'حفظ في الذاكرة',forget:'نسيان من الذاكرة',add_certificate:'إصدار شهادة',add_school_note:'إضافة ملاحظة مدرسة',advance_payment:'تسجيل دفع مقدم',update_payment_plan:'تغيير خطة دفع',delete_set:'حذف مجموعة تعليمية',restore_item:'استرجاع',add_finance_account:'إضافة حساب مالي',set_appearance:'تغيير المظهر',open_lesson:'فتح حصة',refresh_data:'فحص واسترجاع الحصص',sync_now:'مزامنة دلوقتي',backup_now:'عمل نسخة احتياطية',export_backup:'تصدير نسخة احتياطية',mark_notifications_read:'تعليم الإشعارات كمقروءة',navigate:'فتح صفحة',open_student:'فتح ملف الطالب',open_group:'فتح ملف المجموعة',open_modal:'فتح',unarchive_student:'إلغاء أرشفة الطالب',unarchive_group:'إلغاء أرشفة المجموعة',save_lesson_report:'حفظ تقرير حصة',portal_link:'رابط بوابة ولي أمر',add_set_words:'إضافة كلمات لمجموعة تعليمية',update_set_word:'تعديل كلمة في مجموعة تعليمية',delete_set_word:'حذف كلمة من مجموعة تعليمية',update_set:'تعديل مجموعة تعليمية',fetch_grain_recordings:'جلب تسجيلات Grain وربطها',update_todo:'تعديل مهمة',add_finance_category:'إضافة تصنيف مالي',add_finance_recurring:'إضافة معاملة متكررة',delete_finance_recurring:'حذف معاملة متكررة',add_finance_installment:'إضافة قسط',delete_finance_installment:'حذف قسط',delete_finance_transaction:'حذف معاملة مالية',update_finance_account:'إعادة تسمية حساب',delete_certificate:'حذف شهادة',update_school_note:'تعديل ملاحظة مدرسة',delete_school_note:'حذف ملاحظة مدرسة',mark_notification_read:'تعليم إشعار كمقروء',clear_notifications:'مسح كل الإشعارات',rebuild_notifications:'إعادة جدولة تنبيهات الحصص',verify_backup:'التحقق من سلامة البيانات',start_lesson_timer:'بدء مؤقت الحصة',lesson_timer:'مؤقت الحصة',add_inspiration:'إضافة رسالة إلهام',set_auto_sync:'المزامنة التلقائية',add_task:'إضافة مهمة خلفية',cancel_task:'إلغاء مهمة خلفية',complete_task:'إنهاء مهمة خلفية',duplicate_set:'نسخ مجموعة تعليمية',archive_set:'أرشفة مجموعة تعليمية',create_homework:'إنشاء واجب أونلاين',open_dictation_practice:'فتح تدريب النطق والإملاء',speak_briefing:'نطق ملخص النهاردة'};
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
        if(action.type==='reschedule_lesson'&&action.durationMinutes)
          label+=` — المدة ${action.durationMinutes} دقيقة`;
        if(action.type==='change_group_time')label+=action.addSlot?` — إضافة يوم ${WD[action.weekday]} ${action.time} للمواعيد الثابتة (الأيام القديمة زي ما هي، وهيتولد حصص اليوم الجديد)`:` — ${WD[action.weekday]} ${action.time} (هيتغير في الجدول وزوم والتقويم)`;
        if(action.amount)label+=` — ${action.amount} جنيه`;
        // The confirmation card must show WHAT will happen, from data —
        // never only the model's own wording.
        const METHOD_AR:any={cash:'كاش',vodafone_cash:'فودافون كاش',instapay:'إنستاباي',bank_transfer:'تحويل بنكي',paypal:'باي بال'};
        if(action.type==='record_payment')label+=` (${METHOD_AR[action.method]||action.method})`;
        if(action.type==='move_student'&&gr)label+=` إلى مجموعة ${gr.name}`;
        if(action.type==='duplicate_group'&&gr)label+=` — النسخة الجديدة: ${englishGroupName(gr.name,(snapshot.students||[]).filter((x:any)=>!x.archived&&x.group===gr.name))} (Copy)`;
        if(action.type==='add_student'){if(action.grade)label+=` — ${action.grade}`; if(action.school)label+=` — مدرسة ${action.school}`; if(action.curriculumType)label+=` — منهج ${action.curriculumType}`; if(gr)label+=` — إلى مجموعة ${gr.name}`;}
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
        if(action.type==='delete_group'&&gr){const members=(snapshot.students||[]).filter((x:any)=>!x.archived&&x.group===gr.name);
          const upcoming=(snapshot.upcomingLessons||[]).filter((x:any)=>x.groupId===gr.id&&x.status!=='cancelled');
          label+=` — فيه ${members.length} طالب${members.length?` (${members.map((x:any)=>x.name).join('، ')})`:''} و${upcoming.length} حصة جاية هتتأثر. الحذف من القوائم، وتقدر تسترجعه من سلة المحذوفات.`;}
        else if(action.type==='delete_student')label+=' (حذف من القوائم، الحصص الجاية هتتأثر، وتقدر تسترجعه من سلة المحذوفات)';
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
        if(action.type==='add_inspiration')label+=`: ${action.text}`;
        if(action.type==='set_auto_sync')label=action.enabled?'تشغيل المزامنة التلقائية':'إيقاف المزامنة التلقائية';
        if(action.type==='add_task')label+=`: ${action.text}${action.dueDate?` — ${weekdayAr(action.dueDate)} ${action.dueDate}`:''}`;
        if(['cancel_task','complete_task'].includes(action.type)){const t=(snapshot.tasks||[]).find((x:any)=>x.id===action.taskId);
          if(t)label+=`: ${t.text}`;}
        if(['duplicate_set','archive_set'].includes(action.type)&&setOf){label+=` ${setOf.name}`;
          if(action.type==='duplicate_set')label+=' (نسخة جديدة بكلماتها، من غير واجبات ولا نشر)';
          if(setOf.origin==='builtin')label+=' ⚠️ دي مجموعة أساسية جاهزة — النسخة هتبقى بتاعتك وتقدر تعدلها.';}
        if(action.type==='create_homework'&&setOf){label+=` من مجموعة ${setOf.name}`;
          label+=gr?` لمجموعة ${gr.name}`:` لعدد ${(action.studentIds||[]).length} طالب`;
          if(action.title)label+=` — العنوان: ${action.title}`;
          label+=action.dueDate?` — التسليم ${weekdayAr(action.dueDate)} ${action.dueDate}`:' — من غير ميعاد تسليم';
          label+=' (هيظهر في بوابة ولي الأمر بعد ربطه بتقرير حصة)';}
        if(action.type==='set_appearance'&&(action.reportLanguage||action.showAbsentNames!==undefined))
          label+=` — ${[action.reportLanguage?`لغة التقارير ${{ar:'عربي',en:'إنجليزي',de:'ألماني'}[action.reportLanguage]}`:'',action.showAbsentNames!==undefined?(action.showAbsentNames?'إظهار أسماء الغايبين في تقرير الجروب':'إخفاء أسماء الغايبين من تقرير الجروب'):''].filter(Boolean).join('، ')}`;
        if(action.type==='update_group'&&gr){const bits=[action.price!==undefined&&`سعر الباقة: ${gr.price??0} ← ${action.price} جنيه`,action.pricePerSession!==undefined&&`سعر الحصة: ${gr.pricePerSession??0} ← ${action.pricePerSession} جنيه`,action.sessionCount&&`عدد الحصص: ${gr.sessionCount??''} ← ${action.sessionCount}`,action.name&&`الاسم: ${gr.name} ← ${action.name}`,action.scheduleRecurrence&&`التكرار: ${recurrenceLabelAr(gr.scheduleRecurrence)} ← ${recurrenceLabelAr(action.scheduleRecurrence)}${action.scheduleRecurrence!=='weekly'&&groupAnchorLesson(snapshot,gr)?` (الحصة الجاية ${groupAnchorLesson(snapshot,gr).date} زي ما هي)`:''}`,action.removeWeekday!==undefined&&`شيل يوم ${WD[action.removeWeekday]} من المواعيد الثابتة (باقي الأيام زي ما هي)`].filter(Boolean);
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
          action.school!==undefined&&`المدرسة: ${st.school||'مش مسجلة'} ← ${action.school||'مش مسجلة'}`,
          action.curriculumType!==undefined&&`المنهج: ${st.curriculumType||'مش مسجل'} ← ${action.curriculumType||'مش مسجل'}`,
          action.parentPhone&&`رقم ولي الأمر بينتهي بـ ${String(action.parentPhone).replace(/\D/g,'').slice(-2)}`,
          action.scheduleRecurrence&&`تكراره لوحده: ${recurrenceLabelAr(st.scheduleRecurrence||(snapshot.groups||[]).find((g:any)=>g.name===st.group)?.scheduleRecurrence)} ← ${recurrenceLabelAr(action.scheduleRecurrence)}${action.scheduleRecurrence!=='weekly'&&studentAnchorLesson(snapshot,st)?` (الحصة الجاية ${studentAnchorLesson(snapshot,st).date} زي ما هي)`:''} — المجموعة زي ما هي`,
          action.extraGroupIds!==undefined&&`مجموعات إضافية: ${action.extraGroupIds.map((gid:string)=>(snapshot.groups||[]).find((g:any)=>g.id===gid)?.name||gid).join('، ')||'مفيش'} (الأساسية زي ما هي)`,
          action.notes!==undefined&&`الملاحظات: ${scrubPortalUrls(scrubPhones(String(st.notes||'—'))).slice(0,60)} ← ${scrubPortalUrls(scrubPhones(String(action.notes||'—'))).slice(0,60)}`].filter(Boolean);
          if(bits.length)label+=` — ${bits.join('، ')}`;}
        if(action.type==='update_payment_plan'&&action.price!==undefined)label+=` — السعر ${action.price} جنيه`;
        if(action.type==='add_lesson'&&gr){const fee=action.price!==undefined?action.price:(gr.pricePerSession||(gr.price&&gr.sessionCount?Math.round(gr.price/gr.sessionCount):0));
          label+=action.price!==undefined?` — بسعر ${action.price} جنيه (المستحق للحصة دي)`:fee?` — المستحق ${fee} جنيه`:' — ⚠️ سعر المجموعة مش متسجل، المستحق هيبقى صفر لحد ما يتظبط';}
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
    // Round-21: portal op=status is read-only and IS the answer to
    // «رابطها شغال؟» — it survives the question gate, nothing else.
    if (question && isNegatedRequest(question) && !compound36(question)) finalValidated = [];
    else if (question && isQuestionOnlyRequest(question) && !compound36(question))
      finalValidated = finalValidated.filter((a: any) => a.type === 'portal_link' && a.op === 'status');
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
    const prevActionByKey=new Map<string,any>();
    const companionUsed=new Set<string>();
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
    let clearSeen=false; const moneyStudentSeen=new Map<string,Set<string>>();
    finalValidated=finalValidated.filter((a:any)=>{
      if (a.type==='clear_notifications') { if (clearSeen) { droppedConflict=true; return false; } clearSeen=true; }
      if (a.type==='mark_notification_read' && clearSeen) { droppedConflict=true; return false; }
      const moneyStudent = a.type==='advance_payment' ? a.studentId
        : a.type==='record_payment' ? (snapshot.duePayments||[]).find((x:any)=>x.id===a.paymentId)?.studentId : null;
      if (moneyStudent) {
        // Round-18: split parts («100 كاش و200 انستا\s*باي») are two
        // record_payments for one student — only record+advance
        // double-counts. The paySeen total guard below still caps
        // the sum at the real remaining.
        const prevTypes = moneyStudentSeen.get(moneyStudent);
        if (prevTypes && [...prevTypes].some(t2 => t2 !== a.type)) { droppedConflict=true; return false; }
        if (!prevTypes) moneyStudentSeen.set(moneyStudent, new Set([a.type]));
        else prevTypes.add(a.type);
      }
      return true;
    });
    finalValidated=finalValidated.filter((a:any)=>{
      const k=conflictKey(a); if(!k)return true;
      const prev=seenTargets.get(k);
      // Round-6: archiving/deleting a student + revoking their portal
      // link is ONE complementary request, not a conflict — dropping
      // the revoke left the archived student's link live (and dropping
      // the archive after a revoke silently kept the student active).
      // Only revoke pairs this way; create/copy/etc. still conflict.
      const prevAction=prevActionByKey.get(k);
      const revokeCompanion=(x:any,y:any)=>x?.type==='portal_link'&&x?.op==='revoke'
        &&['archive_student','delete_student'].includes(y?.type);
      // Round-32: «حضرت النهاردة وخلص حصتها» — marking attendance
      // and completing THAT lesson is one complementary request;
      // the conflict filter dropped the complete half.
      const completeCompanion=(x:any,y:any)=>
        (x?.type==='save_lesson_report'&&y?.type==='complete_lesson')
        ||(x?.type==='complete_lesson'&&y?.type==='save_lesson_report');
      if(prev&&!companionUsed.has(k)&&(revokeCompanion(prevAction,a)||revokeCompanion(a,prevAction)||completeCompanion(prevAction,a))){ // round-32
        companionUsed.add(k);
        return true;
      }
      if(prev&&prev!==a.type&&(DESTRUCTIVE.includes(prev)||DESTRUCTIVE.includes(a.type)
        ||(prev==='portal_link'&&a.type==='portal_link'))){droppedConflict=true;return false;}
      if(!prev){seenTargets.set(k,a.type);prevActionByKey.set(k,a);}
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
    // Round-29: model guessing each-vs-total on «X وY دفعوا 400»
    // (400+400 or 200+200) records money Abdo never split — drop
    // every record_payment; the local clarify owns the question.
    if(question&&/دفعوا|سددوا/.test(norm(question))&&!/كل واحد|كل واحده|لكل واحد/.test(norm(question))){
      const tail29=norm(arabicDigits(question)).slice(norm(question).search(/دفعوا|سددوا/));
      const amts29=[...tail29.matchAll(/(?<!\d)(\d+(?:\.\d+)?)(?!\d)/g)].filter(m=>Number(m[1])>0);
      if(amts29.length===1&&validated.some((a:any)=>a.type==='record_payment')){
        for(let i=validated.length-1;i>=0;i--)if(validated[i].type==='record_payment')validated.splice(i,1);
        droppedConflict=true;
      }
    }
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
      else if (/نفذت|فتح صفحة|فتحت صفحة|سجلت حصة|سجلت الحصة|اضفت حصة|أضفت حصة/.test(reply))
        reply = 'لسه ما نفذتش حاجة في السؤال ده. قولي اسم الطالب أو الجروب وأنا أجاوبك من البيانات على طول.';
    }
    else if(question && !draft && /(سجلتها|اتسجلت|عملتها|تم اضافه|تمت اضافه|ظهرت في الكالندر|حطيتها في|نفذت|سجلت حصة|اضفت حصة)/.test(reply)) {
      reply = 'لسه ما نفذتش حاجة — مفيش كارت تأكيد معتمد للطلب ده. قولي الطلب بالاسم والوقت وأنا أجهز الكارت.';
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
    return { reply: correctWeekdays(sanitizeAssistantText(raw), snapshot), action: null, actions: [], draft: null, followUps: [] };
  }
}

// ------------------------------------------------- local command parser
export interface PendingCommand { kind: string; slots: Record<string, any>; missing: string[]; at?: number }
export type LocalCommandResult =
  | { kind: 'actions'; actions: AssistantAction[]; reply: string }
  | { kind: 'clarify'; pending: PendingCommand; reply: string }
  | null;
/** add_group pricing follow-up (2026-12-21 integration): when the
 *  model/local action lacks price and/or sessionCount AND Abdo never
 *  stated them, ask ONCE instead of silently defaulting (never invent
 *  a price — standing rule). Any answer resumes the SAME group;
 *  «مش عارف/بعدين» falls back to the confirm-card disclosure. */
export function addGroupMissingPricing(action: any, question = ''): string[] {
  if (!action || action.type !== 'add_group') return [];
  void question;
  const missing: string[] = [];
  // Action fields only: if Abdo stated them but the model omitted
  // them, asking once recovers his words instead of defaulting 0/4.
  if (action.price === undefined) missing.push('price');
  if (action.sessionCount === undefined) missing.push('sessionCount');
  return missing;
}
export function addGroupPricingPending(action: any, question: string): PendingCommand {
  const { label, ...slots } = action || {};
  return { kind: 'add_group_pricing',
    slots: { ...slots, originalQuestion: scrubPortalUrls(scrubPhones(question)) },
    missing: addGroupMissingPricing(action, question) };
}
export const ADD_GROUP_PRICING_QUESTION =
  'المجموعة دي بكام؟ وعدد حصص الباقة كام (1 ولا 4 ولا 8 ولا 12)؟ لو لسه مش محدد قولي «بعدين» وأنا أكمل من غير سعر.';
/** Parse the one follow-up answer. Returns the resumed action fields;
 *  defer/unknown keeps the original (disclosure card, price stays 0). */
export function parseAddGroupPricingAnswer(slots: any, answer: string): any {
  const out = { ...slots }; delete out.originalQuestion;
  const t = norm(arabicDigits(answer));
  if (/(مش عارف|بعدين|لسه|لاحقا|سيبها|من غير سعر)/.test(t)) return out;
  const sess = t.match(/(?<![\d.])(1|4|8|12)\s*(حصص|حصه|باقه)/) || t.match(/باقه\s*(1|4|8|12)(?![\d.])/);
  if (sess) out.sessionCount = Number(sess[1]);
  const nums = [...t.matchAll(/(?<![\d.])(\d+(?:\.\d+)?)(?![\d.])/g)].map(m => Number(m[1]));
  const priceNums = nums.filter(n => n !== out.sessionCount || nums.filter(x => x === n).length > 1);
  const big = priceNums.filter(n => n > 12);
  if (big.length) out.price = big[0];
  else if (!sess && nums.length === 1 && [1, 4, 8, 12].includes(nums[0]) && out.sessionCount === undefined)
    out.sessionCount = nums[0];
  else if (priceNums.length && out.price === undefined && /(جنيه|سعر|بـ|ب )/.test(t)) out.price = priceNums[0];
  return out;
}
/** Match a learning set named in free text (dictation practice). */
export function resolveSetMention(q: string, snapshot: any): { set: any | null; candidates: any[] } {
  const sets = (snapshot?.sets || []).filter((x: any) => x && !x.isArchived);
  const t = norm(q);
  const exact = sets.filter((x: any) => [x.name, x.title, x.topic].some((n: any) => n && norm(String(n)).length > 2 && t.includes(norm(String(n)))));
  if (exact.length === 1) return { set: exact[0], candidates: exact };
  if (exact.length > 1) {
    const longest = Math.max(...exact.map((x: any) => norm(String(x.name || x.title || '')).length));
    const top = exact.filter((x: any) => norm(String(x.name || x.title || '')).length === longest);
    if (top.length === 1) return { set: top[0], candidates: top };
    return { set: null, candidates: exact };
  }
  const qToks = new Set(nameTokens(q));
  const scored = sets.map((x: any) => ({ x, score: nameTokens(String(x.name || x.title || '')).filter((w: string) => w.length > 2 && qToks.has(w)).length }))
    .filter((r: any) => r.score > 0).sort((a: any, b: any) => b.score - a.score);
  if (scored.length && (scored.length === 1 || scored[0].score > scored[1].score))
    return { set: scored[0].x, candidates: [scored[0].x] };
  return { set: null, candidates: scored.map((r: any) => r.x) };
}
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
function extractGrade(q:string){ const st=norm(arabicDigits(q)).match(/(?:^|\s)((?:الصف\s+)?(?:الاول|الاولي|اولي|الثاني|التانيه|تانيه|الثالث|التالته|تالته|الرابع|رابعه|اربعه|الخامس|خامسه|خمسه|السادس|سادسه|ساته|سته|\d{1,2})\s+(?:ال)?(?:ثانوي|اعدادي|ابتدائي))(?=\s|$|[،,.؟?])/); if(st)return normalizeGrade(st[1]); // round-13 stage phrase anywhere
  const yr=norm(arabicDigits(q)).match(/(?:^|\s)ل?(سنه\s+(?:الاول|الاولي|اولي|الثاني|التانيه|تانيه|الثالث|التالته|تالته|الرابع|رابعه|اربعه|الخامس|خامسه|خمسه|السادس|سادسه|سته|ساته|السابع|سابعه|سبعه|الثامن|تامنه|تمانيه|التاسع|تاسعه|تسعه|العاشر|عاشره|عشره))(?=\s|$|[،,.؟?])/); if(yr)return normalizeGrade(yr[1]); // round-14/23: «سنة خامسة/ستة»
  const bareYr=norm(arabicDigits(q)).match(/(?:^|\s)في\s+(اولي|تانيه|تالته|رابعه|خامسه|سادسه|ساته|سابعه|تامنه|تاسعه|عاشره)(?=\s|$|[،,.؟?])/); if(bareYr)return normalizeGrade(bareYr[1]); // round-26 بقت في ساتة
  const m=arabicDigits(q).match(/(?:جريد|grade|صف|الصف)\s*(\d{1,2}|الاول|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع|العاشر)/i); if(m)return normalizeGrade(m[1]);
  // Round-23: «غير سنة جودي لستة/للسادس» — grade rides the ل tail.
  const tail=norm(arabicDigits(q)).match(/(?:سنه|صف)[^\d]*\sل+(الاول|الثاني|الثالث|الرابع|الخامس|السادس|السابع|الثامن|التاسع|العاشر|اول|ثاني|ثالث|رابع|خامس|سادس|سابع|ثامن|تاسع|عاشر|اولي|تانيه|تالته|رابعه|اربعه|خامسه|خمسه|سادسه|سته|سابعه|سبعه|تامنه|تمانيه|تاسعه|تسعه|عاشره|عشره|\d{1,2})\s*$/);
  if(tail)return normalizeGrade(tail[1]);
  // Bare grade word («عبدالرحمن مدحت تاسع») is a grade, not a name part.
  const bare=norm(q).split(/\s+/).find(w=>GRADE_WORDS.includes(w));
  return bare?normalizeGrade(bare.startsWith('ال')?bare:'ال'+bare):undefined; }
// Round-30: EVERY grade said («مريم سنة خامسة وسارة سنة سادسة»)
// — extractGrade returns only the first, so student 2's grade
// was stripped as invented.
function gradesInQuestion(q:string):Set<string>{
  const out=new Set<string>(); const t=norm(arabicDigits(String(q||'')));
  const add=(v:any)=>{const g=normalizeGrade(v); if(g)out.add(g);};
  for(const m of t.matchAll(/(?:سنه|في|الصف|صف)\s+(الاول|الاولي|اولي|الثاني|التانيه|تانيه|الثالث|التالته|تالته|الرابع|رابعه|اربعه|الخامس|خامسه|خمسه|السادس|سادسه|ساته|سته|السابع|سابعه|سبعه|الثامن|تامنه|تمانيه|التاسع|تاسعه|تسعه|العاشر|عاشره|عشره|\d{1,2})(?=\s|$|[،,.؟?])/g))add(m[1]);
  for(const m of t.matchAll(/(?:جريد|grade)\s*(\d{1,2})/gi))add(m[1]);
  for(const m of t.matchAll(/((?:الاول|الاولي|اولي|الثاني|التانيه|تانيه|الثالث|التالته|تالته|الرابع|رابعه|الخامس|خامسه|السادس|سادسه|\d{1,2})\s+(?:ال)?(?:ثانوي|اعدادي|ابتدائي))/g))add(m[1]);
  const first=extractGrade(q); if(first)out.add(first);
  return out;
}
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
  // R38: exact full name of an ARCHIVED student must never fall
  // back to a live namesake («اعفي جودي محمود» archived exempted
  // جودي حسام's lesson).
  const archivedFull=(snapshot.students||[]).filter((x:any)=>x.archived
    &&[x.name,x.nameEn].some((n:any)=>n&&String(n).trim().split(/\s+/).length>=2&&t.includes(norm(String(n)))));
  if(archivedFull.length)return{student:null,candidates:[]};
  if((snapshot.goneStudentNames||[]).some((n:any)=>String(n).trim().split(/\s+/).length>=2&&t.includes(norm(String(n)))))
    return{student:null,candidates:[]};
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
  for(const h of [...(history||[])].slice(-16).reverse()){
    const text=String(h?.text||''); if(!text||norm(text)===norm(current))continue;
    const named=(snapshot.students||[]).filter((st:any)=>!st.archived)
      .map((st:any)=>({st,pos:Math.max(...[st.name,st.nameEn].map((n:any)=>n?norm(text).lastIndexOf(norm(String(n))):-1))}))
      .filter((x:any)=>x.pos>=0&&[x.st.name,x.st.nameEn].some((n:any)=>n&&String(n).trim().split(/\s+/).length>=2&&norm(text).includes(norm(String(n)))));
    if(named.length){
      // Assistant candidate list = ambiguity barrier: an older topic
      // must not resurface as the pronoun target past it.
      if(h.role==='assistant'&&named.length>1)return null;
      return named.sort((a:any,b:any)=>a.pos-b.pos).pop().st;
    }
    const r=resolveStudentMention(text,snapshot);
    if(r.student)return r.student;
  }
  return null;
}
/** Gender of the pronoun Abdo actually used («حصته/ابعتله/عليه» = m,
 * «حصتها/ابعتلها/عليها» = f). «ليه» alone is WHY, never a male
 * pronoun. Lesson-feminine forms (الغيها/اجلها) say nothing about
 * the student and are excluded. Last pronoun in the text wins. */
/** Round-27: «الغي حصة عمر واعملها الأحد» — ها in اعملها is the
 * LESSON (feminine noun), not a female student; gender-binding it
 * dropped the re-book half for a male student. Only when the
 * history head is about a lesson and اعملها leads the clause. */
export function pronounGenderForCommand(q: string, history?: { role: string; text: string }[]): 'f' | 'm' | undefined {
  if (/^اعملها(\s|$)/.test(norm(q)) && (history || []).some(h => /حصه/.test(norm(String(h.text || '')))))
    return undefined;
  return pronounGenderOf(q);
}
export function pronounGenderOf(q: string): 'f' | 'm' | undefined {
  const t = norm(q);
  const hits: { g: 'f' | 'm'; at: number }[] = [];
  const scan = (re: RegExp, g: 'f' | 'm') => { for (const m of t.matchAll(re)) hits.push({ g, at: m.index || 0 }); };
  scan(/(?:(?<![\u0600-\u06FF])(ليها|لها)|(?<![\u0600-\u06FF])لها|حصتها|ميعادها|موعدها|رابطها|ملفها|انها|عليها|دفعها|غيابها|حضورها|واجبها|تسجيلاتها|صفحتها|ابعتلها|قولها|قلها|عندها|معاها|احجزلها|اعملها|كلمها|بتاعتها|مامتها|باباها|رقمها|بوابتها)/g, 'f');
  scan(/(^|\s)(وهي|هي)(?=\s|$|[؟?،,.])/g, 'f');
  // Male stems are prefixes of the female forms (حصته ⊂ حصتها):
  // the (?!ا) keeps «حصتها/عليها» from also counting as male.
  scan(/(حصته|ميعاده|موعده|رابطه|ملفه|انه|عليه|غيابه|حضوره|واجبه|تسجيلاته|صفحته|ابعتله|قوله|دفعه|عنده|معاه|احجزله|اعمله|بتاعته|مامته|باباه|رقمه)(?!ا)/g, 'm');
  // «ليه» after a verb / «حصة ليه» = FOR HIM; bare «ليه» = why.
  scan(/(?:ابعت|اعمل|احجز|ضيف|سجل|هات|جيب|قول|كلم|حصه|سريعه)\s+ليه(?=\s|$|[؟?،,.])/g, 'm');
  scan(/(^|\s)(وهو|هو|له)(?=\s|$|[؟?،,.])/g, 'm');
  return hits.sort((a, b) => a.at - b.at).pop()?.g;
}
/** Explicit conversation state (named partial 2026-12-20): who we are
 * talking about, their group, the last user text and its intent —
 * derived in ONE place instead of ad-hoc history scans per branch.
 * Pronoun gender counts: «وهي» skips a male last-mention and keeps
 * scanning for the last female student (and vice versa), when the
 * snapshot carries gender; unknown gender never blocks resolution. */
export function deriveConversationState(history:{role:string;text:string}[]|undefined, snapshot:any, current='', pronounGender?:'f'|'m'){
  const genderOf=(st:any)=>{const g=String(st?.gender||'').toLowerCase();
    return /^(f|female|girl|انث|بنت)/.test(g)?'f':/^(m|male|boy|ذكر|ولد)/.test(g)?'m':null;};
  let student=resolveHistoryStudent(history,snapshot,current);
  if(student&&pronounGender&&genderOf(student)&&genderOf(student)!==pronounGender){
    // Re-scan older turns for a student of the pronoun's gender.
    const hist=[...(history||[])];
    let found=null;
    for(let i=hist.length-1;i>=0&&!found;i--){
      const cand=resolveHistoryStudent(hist.slice(0,i+1),snapshot,current);
      if(cand&&cand.id!==student.id&&genderOf(cand)===pronounGender)found=cand;
      // Round-21: one turn naming TWO students («ضيف عمر إيهاب
      // لمجموعة جودي محمود» + «سجل إنه دفع») — the same-gender
      // student sits in the SAME turn, not an older one.
      if(!found){
        const text=String(hist[i]?.text||'');
        const named=(snapshot.students||[]).filter((st:any)=>!st.archived&&genderOf(st)===pronounGender)
          .map((st:any)=>({st,pos:Math.max(...[st.name,st.nameEn].map((n:any)=>n?norm(text).lastIndexOf(norm(String(n))):-1))}))
          .filter((x:any)=>x.pos>=0&&[x.st.name,x.st.nameEn].some((n:any)=>n&&String(n).trim().split(/\s+/).length>=2));
        if(named.length)found=named.sort((a:any,b:any)=>a.pos-b.pos).pop().st;
      }
    }
    student=found; // no same-gender student: ask, never misgender
  }
  // Round-35: same-turn pair antecedent («جودي محمود وعمر إيهاب
  // عندهم حصة امتى؟» then «هي حضرت وهو غاب») — the candidate-
  // list barrier returned nobody although pronoun gender picks
  // exactly one of the pair. Unique same-gender name in the
  // most recent naming turn wins; two same-gender = still ask.
  if(!student&&pronounGender){
    for(const h35 of [...(history||[])].reverse()){
      const text35=String(h35?.text||'');
      if(!text35||norm(text35)===norm(current))continue;
      const named35=(snapshot.students||[]).filter((st:any)=>!st.archived
        &&[st.name,st.nameEn].some((n:any)=>n&&String(n).trim().split(/\s+/).length>=2
          &&norm(text35).includes(norm(String(n)))));
      if(!named35.length)continue;
      const same35=named35.filter((st:any)=>genderOf(st)===pronounGender);
      if(same35.length===1)student=same35[0];
      break;
    }
  }
  const lastUser=[...(history||[])].reverse().find(h=>h.role==='user'&&norm(String(h.text||''))!==norm(current))?.text||'';
  return { student: student||null, groupName: student?.group||'',
    lastUserText: lastUser, intent: lastUser?classifyIntent(lastUser):'general' as AssistantIntent };
}
/** Same request rephrased while its card waits («الغي حصة جودي»
 * then «الغي حصتها») must point at the EXISTING card, never replace
 * it or re-execute safe parts. Signature = the WHOLE action minus
 * its label (round-2: a type+ids signature called delete_set A and
 * delete_set B, add_student X and add_student Y, add_todo a and
 * add_todo b the same request and blocked the second one). */
export function isSameBoodyRequest(actions:any[], pending:any[]):boolean{
  if(!actions?.length||!pending?.length||actions.length!==pending.length)return false;
  // Round-5: id lists are sets — bulk ids rephrased in another order
  // are the same request, not a new card replacing the waiting one.
  // Only *Ids arrays sort; ordered payloads (words, days) keep order.
  const canon=(v:any,key=''):string=>Array.isArray(v)
    ?`[${(key.endsWith('Ids')?v.map((x:any)=>canon(x)).sort():v.map((x:any)=>canon(x))).join(',')}]`
    :v&&typeof v==='object'
      ?`{${Object.keys(v).filter(k=>k!=='label'&&v[k]!==undefined).sort()
        .map(k=>JSON.stringify(k)+':'+canon(v[k],k)).join(',')}}`
      :JSON.stringify(v)??'null';
  // Integrator: wrap canon — bare .map(canon) passed the index as key.
  const want=pending.map((a:any)=>canon(a)).sort();
  return actions.map((a:any)=>canon(a)).sort().every((x,i)=>x===want[i]);
}
/** Confirmation-card reply classifier (team 4, 2026-12-22).
 * Voice transcripts arrive punctuated («نفذ.» / «تمام!») and Abdo
 * says «يلا نفذها» / «نفذ خلاص» / «ماشي» — the view's anchored
 * regexes missed all of those, so the reply fell through to the
 * model pipeline with the card still pending. Trailing punctuation
 * is stripped first; «weak» (تمام/ايوه/ماشي/أوكي…) NEVER executes
 * a destructive card, only an explicit نفذ/أكد does. */
export function classifyBoodyConfirm(text:string):'explicit'|'weak'|'cancel'|null{
  const t=String(text||'').trim().replace(/^(يا\s+بودي[،,]?\s+)/,'')
    .replace(/[.!؟?…،,؛:]+$/,'').replace(/\s+/g,' ').trim();
  if(/^(تأكيد الحصة|تاكيد الحصه|اكد|أكد|اكدها|أكدها|نفذ|نفذها|نفذ الكارت|نفذ يا بودي|يلا نفذ|يالا نفذ|يلا نفذها|يالا نفذها|ماشي نفذ|ماشي نفذها|تمام نفذ|تمام نفذها|تمام كده نفذ|ايوه نفذ|ايوا نفذ|اه نفذ|ايوه اعملها|ايوا اعملها|اه اعملها|ايوه نفذها|تمام اعملها|خلاص نفذ|خلاص نفذها|نفذ خلاص|أوكي نفذ|اوكي نفذ|اعملها)$/.test(t))return 'explicit';
  if(/^(ايوه|ايوا|أيوه|أيوا|اه|تمام|تمام كده|ماشي|أوكي|اوكي|طيب|حاضر)$/.test(t))return 'weak';
  if(/^(لا|لأ|الغاء|إلغاء|كنسل|كنسلها|الغي الكارت|مش عايز|مش عايزها|مش عايز انفذ|مش عايز أنفذ|لا متعملش|متعملش|بلاش|لا بلاش|لأ بلاش|سيبها|سيبه|وقف)$/.test(t.replace(/[،,]\s*/g,' ')))return 'cancel';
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
    // Sunrise is a marker, not a prayer: after Fajr Boody used to
    // report «الصلاة الجاية الشروق» from this live data.
    const next = getNextPrayer(now, { ...opts, includeSunrise: false });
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

// ------------------------------------------- payment messages (existing
// auto-detection wired into Boody — scan/suggest only; recording still
// needs Abdo's confirmation tap, message text is never stored)
/** «مين دفع؟ / اقرأ الرسائل / فحص رسائل الدفع» — handled locally by
 *  scanning the existing detection service, never by the model. */
export function isPaymentMessagesQuestion(q: string): boolean {
  const t = norm(q);
  // «مين دفع ومين مدفعش» asks the due list from data, not an SMS scan.
  if (/مدفعش|عليه فلوس|المستحق/.test(t)) return false;
  // Live sandbox 2026-12-22: bare «مين دفع؟» was misread as a
  // payment-detection/SMS-scan request. It asks who paid — answer
  // from recorded payments (localInstantAnswer). Only explicit
  // message/transfer wording scans: «اقرأ الرسائل وقولي مين دفع».
  return /مين اللي سدد|مين اللي حول|مين سدد|مين حول|اقرا الرسائل|اقرأ الرسائل|شوف الرسائل|راجع الرسائل|رسائل الدفع|رسايل الدفع|فحص الرسائل|افحص الرسائل|تحويلات جديده|تحويلات جديدة|وصلني تحويل|وصل تحويل|دفعات جديده|مين حول فلوس|حد حول فلوس/.test(t);
}
/** A pasted transfer SMS (web fallback): long text carrying transfer
 *  markers — parsed by the existing detection parser, not the model. */
export function looksLikePastedTransfer(q: string): boolean {
  const t = String(q || '');
  return t.length >= 40 && /\d/.test(t) && !/ميعاد|حصه|حصة|جدول/.test(t)
    && /(instapay|vodafone|فودافون كاش|انستا\s*باي)/i.test(t)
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

// Internal helpers shared with ./aiAssistantLocal (the lazy parser
// chunk). Not part of the public aiAssistant API — the barrel does
// not re-export this.
export const __aiAssistantInternals = { MUTATION_VERBS, IMPERATIVE_START, WD, addDays, mins, hhmm, live, WD_TOKEN, norm, words, NAME_ALIASES, nameTokens, hasPercentPhrase, hasMultiplierPhrase, relativePaymentAmount, lessonPriceAmount, paymentStatementBlocked, parseLessonShiftMinutes, parseLessonDurationChange, parseLessonShiftDays, relativePriceDelta, percentPriceResult, multiplePriceResult, correctedAmountInQuestion, GRADE_WORDS, questionTokenSet, englishGroupName, saidWalletMethod, saidPaymentMethod, PAGE_ALIASES, SUB_ALIASES, extractPhone, extractGrade, garbageStudentName, resolveStudentMention, ageAr };
