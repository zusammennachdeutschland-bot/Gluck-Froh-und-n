// Boody full parity (2026-12-20): Abdo asked Boody to act in the
// program as if he were Abdo himself. One `app_command` action with
// an op catalog covering everything the 75 named actions did not:
// online homework, learning-set creation, HOD supervision records,
// deeper finance, profile/notification/inspiration/worship settings,
// nav order, bulk operations, payment records and cycle payment.
// Every op still rides the confirmation card + Zod + the semantic
// validator below (ids must exist in the snapshot, amounts must be
// Abdo's own words). Deliberately NOT here: clear-all-data / device
// erase (catastrophic, stays in the danger zone), backup import and
// student documents (need a file picker), direct WhatsApp sending
// (ban risk — portal whatsapp-open already exists).
import { isDeletedRecord, isArchivedRecord } from './studentGroupGuards'; // round-34 variant spellings
import { updateWorshipSettings, setQuietForMinutes, clearQuiet, getWorshipSettings } from '../services/worship/worshipSettings';
import { refreshWorshipNotifications } from '../services/worship/worshipNotifications';
import { updateHomeworkAssignmentMetadata } from '../shared/homeworkStorageSync';
import { loadRaceStore, saveRaceStore, patchRaceDay, canMarkRacePrayer, cairoDateKey, isFridayKey, shiftDateKey, RACE_PRAYER_INDEX, pushRaceBoardMerged, loadRaceName } from '../services/worship/raceTracker';
import { isRealDateStr, EGYPTIAN_CITIES } from '../services/worship/prayerTimes';
import { loadTasbih, saveTasbih, tapTasbih, tasbihFeedsRace, setTasbihPhrase, setTasbihTarget, resetTasbihRound, TASBIH_PHRASES } from '../services/worship/tasbih';
import { setWhatsAppExternalAppEnabled } from './phoneUtils';
import { saveGrainIntegrationMeta, testAndProbeGrainConnection } from '../services/grainService';
import { saveMirrorProvider } from '../shared/mirrorSettings';
import { writeWifiOnlyUpdateSetting, cancelApkDownload } from '../shared/appUpdateInstallerPlugin';
import { initOtaUpdates } from '../shared/otaUpdate';
import { englishizeGroupNames } from './nameUtils';

export const PARITY_OPS = [
  'create_homework','extend_homework','create_set','create_learning_set','promote_students','block_date',
  'update_payment_record','delete_payment_record','publish_portal_snapshot','prepare_parent_reports','generate_certificate',
  'bulk_move_students','bulk_delete_students','englishize_group_names','cascade_delete_group','delete_future_group_lessons','permanent_delete','clear_trash',
  'add_quick_lesson','convert_quick_lesson','toggle_student_payment','update_lesson_payment','cycle_payment','set_session_anchor',
  'update_lesson','generate_group_lessons',
  'update_finance_transaction','delete_finance_account','update_finance_category','delete_finance_category',
  'update_finance_recurring','update_finance_installment','finance_notifications_read','delete_finance_notification',
  'update_certificate','bulk_certificates','set_certificate_name',
  'update_profile','set_notification_settings','set_inspiration_settings','update_inspiration','delete_inspiration',
  'favorite_inspiration','restore_inspiration_defaults','set_auto_backup','set_bottom_nav','reset_bottom_nav','set_sidebar_nav',
  'set_worship_settings','worship_quiet',
  'hod_add_complaint','hod_update_complaint','hod_delete_complaint',
  'hod_add_action_plan','hod_update_action_plan','hod_delete_action_plan',
  'hod_add_visit','hod_update_visit','hod_delete_visit',
  'hod_add_student','hod_update_student','hod_delete_student',
  'rediscover_peers','clear_sync_history','dismiss_lesson','snooze_alarm','dismiss_alarm',
  // Everything-else extension (audit 2026-12-20): worship tracker,
  // school/templates/payment-destination, integrations, sync/update ops.
  'worship_mark','tasbih','set_school_settings','set_parent_template','set_payment_destination',
  'set_zapfast','set_grain_settings','test_grain','set_mirror_provider','set_zoom_settings',
  'sync_op','update_op','cancel_scheduled_notifications','trigger_inspiration','cleanup_biweekly',
  'update_student_full','update_group_full','update_lesson_grades',
  'adjust_finance_balance','set_accent_preset',
] as const;
export type ParityOp = typeof PARITY_OPS[number];

export const PARITY_CATALOG_AR = `صلاحية كاملة زي المعلم نفسه: أي حاجة تانية في البرنامج اعملها بـ app_command{op,...} والـop من: create_homework{groupId أو studentIds,setId من sets,dueDate,title} لواجب أونلاين، extend_homework{assignmentId من homework,newDueDate}، create_set{name,grade,lesson} لمجموعة تعليمية جديدة، create_learning_set{name,type vocab|verbs|grammar|mixed,level A1|A2,words[{german,arabic,article}]}، promote_students{exceptStudentIds اختياري} لترقية كل الطلاب صف، block_date{date,reason} لحظر يوم، update_payment_record{recordId من paymentRecords,amount,date}، delete_payment_record{recordId}، publish_portal_snapshot{studentId أو all true}، prepare_parent_reports{groupId,date}، generate_certificate{studentId,language ar|de|en} لشهادة PDF، bulk_move_students{studentIds,groupId}، englishize_group_names لتحويل أسماء كل المجموعات اللي بالعربي للإنجليزي مرة واحدة (أسماء المجموعات دايمًا إنجليزي)، bulk_delete_students{studentIds}، cascade_delete_group{groupId} لحذف مجموعة بكل حصصها وطلابها، delete_future_group_lessons{groupId,date}، permanent_delete{itemType,itemId من trash} لحذف نهائي من السلة، clear_trash لتفريغ السلة نهائيًا، add_quick_lesson{name,date,time,amount,grade} لحصة سريعة لطالب مش مسجل، convert_quick_lesson{lessonId}، toggle_student_payment{studentId}، update_lesson_payment{lessonId,status paid|unpaid|partial|exempted,amount}، cycle_payment{op paid|not_yet|exempt,studentId,amount} لدفع/تأجيل/إعفاء دورة مستحقة، set_session_anchor{lessonId,sessionNumber} لتصحيح رقم الحصة في الدورة، update_lesson{lessonId,title,durationMinutes,type online|offline}، generate_group_lessons{groupId,weeks} لتوليد حصص المجموعة الجاية، update_finance_transaction{transactionId,amount,note,date,categoryId,accountId}، delete_finance_account{accountId}، update_finance_category{categoryId,name,kind}، delete_finance_category{categoryId}، update_finance_recurring{recurringId,name,amount,frequency,active}، update_finance_installment{installmentId,amount,date,status active|completed|paused}، finance_notifications_read{notificationId اختياري}، delete_finance_notification{notificationId}، update_certificate{certificateId,title}، bulk_certificates{studentIds,title}، set_certificate_name{studentId,name}، update_profile{name,nameAr,nameEn,location,currency,weeklyIncomeGoal,monthlyIncomeGoal}، set_notification_settings{enabled,reminderMinutes,dailySummaryTime,alarmEnabled}، set_inspiration_settings{frequency disabled|daily|before_first_lesson|random_daily,displayMethod notification|in_app|both,source all|favorites_only}، update_inspiration{messageId,text}، delete_inspiration{messageId}، favorite_inspiration{messageId}، restore_inspiration_defaults، set_auto_backup{daily,weekly,monthly,retention}، set_bottom_nav{order أسماء تبويبات,count 4-8}، reset_bottom_nav، set_sidebar_nav{order}، set_worship_settings{adhanEnabled,beforePrayerEnabled,beforePrayerMinutes,azkarEnabled,azkarIntervalMinutes,sahoorEnabled,fullAdhanEnabled,weatherAnimationEnabled,asrMethod shafi|hanafi}، worship_quiet{minutes} لكتم الأذكار مؤقتًا (0 للإلغاء)، hod_add_complaint{name,gradeClass,reason,actionTaken,direction}، hod_update_complaint{complaintId,reason,actionTaken,notes}، hod_delete_complaint{complaintId}، hod_add_action_plan{name,gradeClass,weakness,steps}، hod_update_action_plan{planId,status ACTIVE|RESOLVED,weakness,steps}، hod_delete_action_plan{planId}، hod_add_visit{teacherName,className,date,topic,notes}، hod_update_visit{visitId,topic,notes,progress}، hod_delete_visit{visitId}، hod_add_student{name,gradeClass,gender Boy|Girl}، hod_update_student{hodStudentId,name,gradeClass,status}، hod_delete_student{hodStudentId}، rediscover_peers، clear_sync_history، dismiss_lesson{lessonId}، snooze_alarm{lessonId,minutes}، dismiss_alarm. الحذف النهائي والجماعي والترقية وضّح عواقبهم في الوصف. اللي بره صلاحيتك: مسح كل البيانات، استيراد نسخة من ملف، مستندات الطلاب، إرسال واتساب مباشر — دول المعلم يعملهم بنفسه، قول كده بصراحة وافتح الصفحة المناسبة لو طلب. أفعال كمان: worship_mark{item fajr|dhuhr|asr|maghrib|isha|azkar_morning|azkar_evening|quran|tasbih|kahf|fasting,date اختياري لآخر 8 أيام,state on|off|late} لتعليم صلاة/عبادة، tasbih{tasbihOp tap|phrase|target|reset,phraseId,target 33|100|0,count}، set_school_settings{schoolName,departmentName,academicYear,currentTerm,hodName}، set_parent_template{templateKey homework|attendance|absence|payment|exam|summary,text}، set_payment_destination{field phone|instapay|vodafone|bank|paymentLink|whatsapp,value زي ما قاله بالظبط}، set_zapfast{enabled} لفتح واتساب في ZapFast، set_grain_settings{enabled}، test_grain لاختبار Grain، set_mirror_provider{provider youtube|dailymotion|both}، set_zoom_settings{timezone,includeOffline}، sync_op{syncOp force|hosting|regenerate_pin|unpair|homework_flush,peerId من peers}، update_op{updateOp wifi_only|check_online|cancel_apk|setup_wizard,enabled}، cancel_scheduled_notifications{notificationId اختياري من scheduledNotifications، من غيره الكل}، trigger_inspiration، cleanup_biweekly لتنضيف حصص أسبوعية غلط، update_student_full{studentId,level,parentPhone,certificateName,scheduleRecurrence weekly|biweekly_a|biweekly_b لو قال الطالب لوحده كل أسبوع/كل أسبوعين}، update_group_full{groupId,groupType,durationMinutes,color,scheduleRecurrence weekly|biweekly_a|biweekly_b لو قال كل أسبوع/كل أسبوعين,weekday+time+addSlot:true لو قال زود يوم,removeWeekday لو قال شيل يوم}، update_lesson_grades{lessonId,studentId,dictation,exam,homeworkGrade,homeworkDone}، adjust_finance_balance{accountId,amount} لضبط رصيد حساب، set_accent_preset{preset} للون جاهز بالاسم.`;

const norm = (t: any) => String(t || '').toLowerCase()
  .replace(/[ً-ٰٟ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').trim();
const arabicDigits = (t: string) => String(t || '').replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
const amountInQuestion = (q: string, amount: any) => {
  if (!q) return true;
  const n = Number(amount); if (!Number.isFinite(n)) return false;
  return new RegExp(`(?<![\\d.])${String(n).replace('.', '\\.')}([.,]0+)?(?![\\d])`).test(arabicDigits(q).replace(/,/g, ''));
};
const validDate = (d: any) => /^\d{4}-\d{2}-\d{2}$/.test(String(d || '')) && !Number.isNaN(Date.parse(String(d)));
const validTime = (t: any) => /^([01]\d|2[0-3]):[0-5]\d$/.test(String(t || ''));
const NAV_IDS = ['home','schedule','students','grainRecordings','lernstudio','parentPortal','payments','hod','history','reports','certificates','freeTime','schoolSchedule','settings','worship'];

/** Semantic gate for app_command. Returns cleaned action or null. */
// Confirmation only for dangerous actions (Abdo 2026-12-20: Boody acts
// as Abdo himself). Safe/reversible actions execute immediately; money,
// deletes, bulk/cascade, portal revoke/send, payment destinations,
// cleanup, unpair and anything unknown still needs the card.
const SAFE_ACTION_TYPES = new Set(['navigate','open_modal','open_student','open_group','open_lesson',
  'set_appearance','set_auto_sync','refresh_data','mark_notification_read','lesson_timer',
  'add_inspiration','backup_now','verify_backup','sync_now','fetch_recordings',
  'add_todo','edit_todo','complete_todo','add_task','complete_task','cancel_task',
  'start_lesson_timer','duplicate_set','open_dictation_practice','speak_briefing']);
const SAFE_PARITY_OPS = new Set(['worship_mark','tasbih','worship_quiet','set_worship_settings',
  'set_notification_settings','set_inspiration_settings','update_inspiration','favorite_inspiration',
  'trigger_inspiration','set_auto_backup','set_bottom_nav','reset_bottom_nav','set_sidebar_nav',
  'set_school_settings','set_parent_template','set_zapfast','test_grain',
  'set_accent_preset','snooze_alarm','dismiss_alarm',
  'rediscover_peers','prepare_parent_reports']);
export function isDangerousBoodyAction(a: any): boolean {
  if (!a || typeof a !== 'object') return true;
  if (a.type === 'app_command') {
    if (a.op === 'update_op') return a.updateOp === 'cancel_apk';
    if (a.op === 'sync_op') return ['unpair','regenerate_pin'].includes(a.syncOp);
    if (a.op === 'cancel_scheduled_notifications') return a.notificationId === undefined;
    // Bulk rename of every Arabic-named group: card, like other bulk ops.
    if (a.op === 'englishize_group_names') return true;
    return !SAFE_PARITY_OPS.has(a.op);
  }
  return !SAFE_ACTION_TYPES.has(a.type);
}

/** Team17 (2026-12-21) false-success guards. Several AppContext
 * mutations silently no-op (return undefined, never false) on a
 * missing/archived/deleted/paid target, so `mustOk(result)` in the
 * Boody executors passed and Boody claimed «نفذت» for work that never
 * happened — deleteLesson on a paid/completed lesson even resolves
 * with the lesson list. The executors pre-check the live target with
 * these pure helpers and fail honestly instead. */
export function boodyLessonPaidOrCompleted(l: any): boolean {
  if (!l) return false;
  if (l.status === 'completed') return true;
  if ((Number(l.amountPaid) || 0) > 0) return true;
  const entries = [...Object.values(l.studentPayments || {}),
    ...Object.values(l.report?.studentPayments || {})] as any[];
  return entries.some((e: any) => e && (e.paymentStatus === 'paid' || e.status === 'paid')
    && (Number(e.amountPaid ?? e.amount ?? 0) || 0) > 0);
}
export function boodyDeleteBlocker(kind: 'lesson' | 'student' | 'group' | 'set', target: any): string | null {
  if (!target) return 'العنصر ده مش موجود دلوقتي — ما اتنفذش حذف';
  if (isDeletedRecord(target)) return 'العنصر ده محذوف أصلًا — ما اتنفذش حذف جديد';
  if (kind === 'lesson' && boodyLessonPaidOrCompleted(target))
    return 'الحصة دي مدفوعة أو مكتملة فما اتمسحتش — ألغِ الحصة بدل الحذف عشان الدفع يتعكس';
  if (kind === 'student' && (isArchivedRecord(target)))
    return 'الطالب ده مؤرشف فما اتحذفش — الحذف بيشتغل على الطلاب النشطين بس';
  return null;
}
/** Navigation/open actions must never run ahead of a waiting danger
 * card in the same batch: they close the chat and bury the card, so
 * the unconfirmed step looks done. Returns [runNow, heldNav]. */
export function boodySplitHeldNavigation(actions: any[], hasDanger: boolean): [any[], any[]] {
  if (!hasDanger) return [actions, []];
  const nav = ['navigate', 'open_modal', 'open_student', 'open_group', 'open_lesson', 'open_dictation_practice'];
  return [actions.filter((a: any) => !nav.includes(a?.type)),
    actions.filter((a: any) => nav.includes(a?.type))];
}

/** Round-32: said recurrence, LAST mention wins — «كل أسبوعين
 * أسبوع ب» is explicit ب; the generic scan used to win and the
 * anchor parity flipped it. Mirrors aiAssistant.saidRecurrence. */
const saidRecurrenceP = (q: string): string | null => {
  const t = norm(String(q || ''));
  const hits: { at: number; v: string }[] = [];
  const scan = (re: RegExp, v: string) => {
    for (const m of t.matchAll(re)) hits.push({ at: m.index || 0, v });
  };
  scan(/اسبوع\s*(?:ا|a)(?![\u0600-\u06FFa-z])/g, 'biweekly_a');
  scan(/اسبوع\s*(?:ب|b)(?![\u0600-\u06FFa-z])/g, 'biweekly_b');
  scan(/كل\s+اسبوعين|اسبوع\s+واسبوع|biweekly/g, 'biweekly');
  scan(/كل\s+اسبوع(?!ين)|اسبوعيه|weekly/g, 'weekly');
  hits.sort((a, b) => a.at - b.at
    || (a.v === 'weekly' ? -1 : 1) - (b.v === 'weekly' ? -1 : 1));
  return hits.length ? hits[hits.length - 1].v : null;
};
export function validateParityAction(a: any, s: any, question = ''): any | null {
  if (!a || a.type !== 'app_command' || !(PARITY_OPS as readonly string[]).includes(a.op)) return null;
  const students = (s.students || []).filter((x: any) => !isDeletedRecord(x) && !isArchivedRecord(x)); // Round11 both markers
  const groups = (s.groups || []).filter((x: any) => !isDeletedRecord(x) && !isArchivedRecord(x)); // Round11 both markers
  const lessons = [...(s.upcomingLessons || []), ...(s.recentLessons || [])];
  const has = (list: any[], id: any) => !!id && (list || []).some((x: any) => x.id === id);
  const idsOk = (list: any[], ids: any, min = 1, max = 60) =>
    Array.isArray(ids) && ids.length >= min && ids.length <= max && ids.every((id: any) => has(list, id));
  const moneyOk = (v: any, required = false) =>
    v === undefined ? !required : Number.isFinite(Number(v)) && Number(v) > 0 && amountInQuestion(question, v);
  const text = (v: any, max = 300) => String(v || '').trim().slice(0, max);
  const out: any = { type: 'app_command', op: a.op, label: a.label };
  const keep = (...keys: string[]) => keys.forEach(k => { if (a[k] !== undefined) out[k] = a[k]; });

  switch (a.op as ParityOp) {
    case 'create_homework': {
      if (!has(s.sets, a.setId)) return null;
      if (a.groupId && !has(groups, a.groupId)) return null;
      if (a.studentIds && !idsOk(students, a.studentIds)) return null;
      if (!a.groupId && !a.studentIds?.length) return null;
      if (a.dueDate && (!validDate(a.dueDate) || a.dueDate < s.today)) return null;
      keep('groupId', 'studentIds', 'setId', 'dueDate'); if (a.title) out.title = text(a.title, 120);
      return out;
    }
    case 'extend_homework':
      if (!has(s.homework, a.assignmentId) || !validDate(a.newDueDate) || a.newDueDate < s.today) return null;
      keep('assignmentId', 'newDueDate'); return out;
    case 'create_set':
      if (!text(a.name, 120) || !text(a.lesson, 120)) return null;
      out.name = text(a.name, 120); out.lesson = text(a.lesson, 120); keep('grade'); return out;
    case 'create_learning_set': {
      const words = Array.isArray(a.words) ? a.words.slice(0, 40) : [];
      const clean = words.map((w: any) => ({ german: text(w?.german, 80),
        ...(w?.arabic ? { arabic: text(w.arabic, 80) } : {}),
        ...(w?.article && ['der','die','das'].includes(String(w.article).toLowerCase()) ? { article: String(w.article).toLowerCase() } : {}) }))
        .filter((w: any) => w.german);
      if (!text(a.name, 120) || !['vocab','verbs','grammar','mixed'].includes(a.setType || a.kind || 'vocab')
        || !['A1','A2'].includes(a.level || 'A1') || (words.length && clean.length !== words.length)) return null;
      out.name = text(a.name, 120); out.setType = a.setType || a.kind || 'vocab'; out.level = a.level || 'A1';
      out.words = clean; keep('grade'); return out;
    }
    case 'promote_students':
      if (a.exceptStudentIds && !idsOk(students, a.exceptStudentIds, 0)) return null;
      if (!students.length) return null;
      keep('exceptStudentIds'); return out;
    case 'block_date':
      if (!validDate(a.date) || a.date < s.today) return null;
      keep('date'); if (a.reason) out.reason = text(a.reason, 200); return out;
    case 'update_payment_record':
      if (!has(s.paymentRecords, a.recordId)) return null;
      if (a.amount !== undefined && !moneyOk(a.amount)) return null;
      if (a.date && !validDate(a.date)) return null;
      if (a.amount === undefined && !a.date) return null;
      keep('recordId', 'amount', 'date'); return out;
    case 'delete_payment_record':
      if (!has(s.paymentRecords, a.recordId)) return null;
      keep('recordId'); return out;
    case 'publish_portal_snapshot':
      if (!a.all && !has(students, a.studentId)) return null;
      keep('studentId'); if (a.all) out.all = true; return out;
    case 'prepare_parent_reports':
      if (a.groupId && !has(groups, a.groupId)) return null;
      if (a.date && !validDate(a.date)) return null;
      keep('groupId', 'date'); return out;
    case 'generate_certificate':
      if (!has(students, a.studentId)) return null;
      keep('studentId'); if (['ar','de','en'].includes(a.language)) out.language = a.language; return out;
    case 'englishize_group_names':
      // No payload: targets are recomputed from live data at label and
      // execution time; zero Arabic names is said on the card, not dropped.
      return out;
    case 'bulk_move_students':
      if (!idsOk(students, a.studentIds) || !has(groups, a.groupId)) return null;
      keep('studentIds', 'groupId'); return out;
    case 'bulk_delete_students':
      if (!idsOk(students, a.studentIds)) return null;
      keep('studentIds'); return out;
    case 'cascade_delete_group': case 'delete_future_group_lessons': {
      if (!has(groups, a.groupId)) return null;
      if (a.op === 'delete_future_group_lessons' && (!validDate(a.date) || a.date < s.today)) return null;
      keep('groupId', 'date'); return out;
    }
    case 'permanent_delete':
      if (!(s.trash || []).some((x: any) => x.itemType === a.itemType && x.itemId === a.itemId)) return null;
      keep('itemType', 'itemId'); return out;
    case 'clear_trash':
      return (s.trash || []).length ? out : null;
    case 'add_quick_lesson':
      if (!text(a.name, 80) || !validDate(a.date) || a.date < s.today || !validTime(a.time)) return null;
      if (a.amount !== undefined && !moneyOk(a.amount)) return null;
      out.name = text(a.name, 80); keep('date', 'time', 'amount', 'grade'); return out;
    case 'convert_quick_lesson': case 'dismiss_lesson': case 'snooze_alarm': {
      const le = lessons.find((l: any) => l.id === a.lessonId);
      if (a.op !== 'snooze_alarm' && !le) return null;
      if (a.op === 'convert_quick_lesson' && !(le.groupId === '' || !le.groupId || le.quick)) {
        // Snapshot may not flag quick lessons; executor verifies.
      }
      keep('lessonId'); if (a.minutes !== undefined) {
        if (!Number.isInteger(a.minutes) || a.minutes < 1 || a.minutes > 120) return null;
        out.minutes = a.minutes;
      } return out;
    }
    case 'toggle_student_payment':
      if (!has(students, a.studentId)) return null;
      keep('studentId'); return out;
    case 'update_lesson_payment': {
      const le = lessons.find((l: any) => l.id === a.lessonId);
      if (!le || !['paid','unpaid','partial','exempted'].includes(a.status)) return null;
      if (a.amount !== undefined && !moneyOk(a.amount)) return null;
      if (a.status === 'paid' && !(Number(le.amountDue) > 0) && a.amount === undefined) return null; // 0 is never paid
      keep('lessonId', 'status', 'amount'); return out;
    }
    case 'cycle_payment': {
      if (!['paid','not_yet','exempt'].includes(a.cycleOp || a.status)) return null;
      const cyc = (s.dueCyclesDetail || []).find((c: any) => c.studentId === a.studentId);
      if (!cyc) return null;
      if (a.amount !== undefined && !moneyOk(a.amount)) return null;
      out.cycleOp = a.cycleOp || a.status; keep('studentId', 'amount'); return out;
    }
    case 'set_session_anchor':
      if (!lessons.some((l: any) => l.id === a.lessonId)
        || !Number.isInteger(a.sessionNumber) || a.sessionNumber < 1 || a.sessionNumber > 52
        || (question && !amountInQuestion(question, a.sessionNumber))) return null;
      keep('lessonId', 'sessionNumber'); return out;
    case 'update_lesson': {
      if (!lessons.some((l: any) => l.id === a.lessonId)) return null;
      if (a.durationMinutes !== undefined && (!Number.isInteger(a.durationMinutes) || a.durationMinutes < 15 || a.durationMinutes > 240)) return null;
      if (a.lessonType !== undefined && !['online','offline'].includes(a.lessonType)) return null;
      if (!a.title && a.durationMinutes === undefined && !a.lessonType) return null;
      keep('lessonId', 'durationMinutes', 'lessonType'); if (a.title) out.title = text(a.title, 120); return out;
    }
    case 'generate_group_lessons':
      if (!has(groups, a.groupId)) return null;
      if (a.weeks !== undefined && (!Number.isInteger(a.weeks) || a.weeks < 1 || a.weeks > 52)) return null;
      keep('groupId', 'weeks'); return out;
    case 'update_finance_transaction': {
      if (!has(s.financeTransactions, a.transactionId)) return null;
      if (a.amount !== undefined && !moneyOk(a.amount)) return null;
      if (a.date && !validDate(a.date)) return null;
      if (a.categoryId && !has(s.financeCategories, a.categoryId)) return null;
      if (a.accountId && !has(s.financeAccounts, a.accountId)) return null;
      if (a.amount === undefined && !a.note && !a.date && !a.categoryId && !a.accountId) return null;
      keep('transactionId', 'amount', 'date', 'categoryId', 'accountId');
      if (a.note) out.note = text(a.note, 160); return out;
    }
    case 'delete_finance_account':
      if (!has(s.financeAccounts, a.accountId)) return null;
      keep('accountId'); return out;
    case 'update_finance_category':
      if (!has(s.financeCategories, a.categoryId)) return null;
      if (a.kind && !['income','expense'].includes(a.kind)) return null;
      if (!a.name && !a.kind) return null;
      keep('categoryId', 'kind'); if (a.name) out.name = text(a.name, 60); return out;
    case 'delete_finance_category':
      if (!has(s.financeCategories, a.categoryId)) return null;
      keep('categoryId'); return out;
    case 'update_finance_recurring':
      if (!has(s.financeRecurring, a.recurringId)) return null;
      if (a.amount !== undefined && !moneyOk(a.amount)) return null;
      if (a.frequency && !['daily','weekly','monthly','yearly'].includes(a.frequency)) return null;
      if (!a.name && a.amount === undefined && !a.frequency && a.active === undefined) return null;
      keep('recurringId', 'amount', 'frequency', 'active'); if (a.name) out.name = text(a.name, 80); return out;
    case 'update_finance_installment':
      if (!has(s.financeInstallments, a.installmentId)) return null;
      if (a.amount !== undefined && !moneyOk(a.amount)) return null;
      if (a.date && !validDate(a.date)) return null;
      if (a.status && !['active','completed','paused'].includes(a.status)) return null;
      if (a.amount === undefined && !a.date && !a.status) return null;
      keep('installmentId', 'amount', 'date', 'status'); return out;
    case 'finance_notifications_read':
      if (a.notificationId && !has(s.financeNotifications, a.notificationId)) return null;
      if (!a.notificationId && !(s.financeNotifications || []).some((n: any) => !n.read)) return null;
      keep('notificationId'); return out;
    case 'delete_finance_notification':
      if (!has(s.financeNotifications, a.notificationId)) return null;
      keep('notificationId'); return out;
    case 'update_certificate':
      if (!has(s.certificates, a.certificateId) || !text(a.title, 120)) return null;
      keep('certificateId'); out.title = text(a.title, 120); return out;
    case 'bulk_certificates':
      if (!idsOk(students, a.studentIds) || !text(a.title, 120)) return null;
      keep('studentIds'); out.title = text(a.title, 120); return out;
    case 'set_certificate_name':
      if (!has(students, a.studentId) || !text(a.name, 80)) return null;
      keep('studentId'); out.name = text(a.name, 80); return out;
    case 'update_profile': {
      const keys = ['name','nameAr','nameEn','location','currency','weeklyIncomeGoal','monthlyIncomeGoal'];
      if (!keys.some(k => a[k] !== undefined)) return null;
      for (const k of ['weeklyIncomeGoal','monthlyIncomeGoal'])
        if (a[k] !== undefined && !moneyOk(a[k])) return null;
      keys.forEach(k => { if (a[k] !== undefined) out[k] = typeof a[k] === 'string' ? text(a[k], 120) : a[k]; });
      if (!out.name && !out.nameAr && !out.nameEn && !out.location && !out.currency
        && out.weeklyIncomeGoal === undefined && out.monthlyIncomeGoal === undefined) return null;
      return out;
    }
    case 'set_notification_settings': {
      if (a.reminderMinutes !== undefined && (!Number.isInteger(a.reminderMinutes) || a.reminderMinutes < 0 || a.reminderMinutes > 240)) return null;
      if (a.dailySummaryTime && !validTime(a.dailySummaryTime)) return null;
      if (a.category && !['lessonReminder','schoolLessonReminder','lessonStart','paymentDue','attendanceReminder','dailySummary'].includes(a.category)) return null;
      if (a.alarmTone && !['digital','loud_bell','radar','gentle_chime'].includes(a.alarmTone)) return null;
      if (a.enabled === undefined && a.reminderMinutes === undefined && !a.dailySummaryTime && a.alarmEnabled === undefined
        && !(a.category && a.categoryEnabled !== undefined) && !a.alarmTone) return null;
      keep('enabled', 'reminderMinutes', 'dailySummaryTime', 'alarmEnabled', 'category', 'categoryEnabled', 'alarmTone'); return out;
    }
    case 'set_inspiration_settings':
      if (a.frequency && !['disabled','daily','before_first_lesson','random_daily'].includes(a.frequency)) return null;
      if (a.displayMethod && !['notification','in_app','both'].includes(a.displayMethod)) return null;
      if (a.source && !['all','favorites_only'].includes(a.source)) return null;
      if (!a.frequency && !a.displayMethod && !a.source) return null;
      keep('frequency', 'displayMethod', 'source'); return out;
    case 'update_inspiration':
      if (!has(s.inspirationMessages, a.messageId) || !text(a.text)) return null;
      keep('messageId'); out.text = text(a.text); return out;
    case 'delete_inspiration': case 'favorite_inspiration':
      if (!has(s.inspirationMessages, a.messageId)) return null;
      keep('messageId'); return out;
    case 'set_auto_backup': {
      if (a.retention !== undefined && (!Number.isInteger(a.retention) || a.retention < 1 || a.retention > 60)) return null;
      if (a.daily === undefined && a.weekly === undefined && a.monthly === undefined && a.retention === undefined) return null;
      keep('daily', 'weekly', 'monthly', 'retention'); return out;
    }
    case 'set_bottom_nav': case 'set_sidebar_nav': {
      const order = Array.isArray(a.order) ? [...new Set(a.order.filter((id: any) => NAV_IDS.includes(id)))] : undefined;
      if (a.order && (!order?.length || order.length !== a.order.length)) return null;
      if (a.count !== undefined && (!Number.isInteger(a.count) || a.count < 4 || a.count > 8)) return null;
      if (!order?.length && a.count === undefined) return null;
      if (order?.length) out.order = order; keep('count'); return out;
    }
    case 'set_worship_settings': {
      const bools = ['adhanEnabled','beforePrayerEnabled','azkarEnabled','sahoorEnabled','fullAdhanEnabled','weatherAnimationEnabled'];
      const nums: Record<string, number[]> = { beforePrayerMinutes: [5,10,15,20,30], azkarIntervalMinutes: [5,10,15,20,30], sahoorMinutesBeforeFajr: [15,30,45,60,90,120] };
      let any = false;
      bools.forEach(k => { if (typeof a[k] === 'boolean') { out[k] = a[k]; any = true; } });
      Object.entries(nums).forEach(([k, opts]) => { if (opts.includes(a[k])) { out[k] = a[k]; any = true; } });
      if (['shafi','hanafi'].includes(a.asrMethod)) { out.asrMethod = a.asrMethod; any = true; }
      // Team36: an unknown cityId was dropped by updateWorshipSettings
      // but still counted as a change — fake success, city unchanged.
      if (EGYPTIAN_CITIES.some(c => c.id === a.cityId)) { out.cityId = a.cityId; any = true; }
      for (const k of ['azkarStartHour','azkarEndHour'])
        if (Number.isInteger(a[k]) && a[k] >= 0 && a[k] <= 23) { out[k] = a[k]; any = true; }
      return any ? out : null;
    }
    case 'worship_quiet':
      if (!Number.isInteger(a.minutes) || a.minutes < 0 || a.minutes > 1440) return null;
      keep('minutes'); return out;
    case 'hod_add_complaint':
      if (!text(a.name, 80) || !text(a.reason)) return null;
      out.name = text(a.name, 80); out.reason = text(a.reason);
      if (a.gradeClass) out.gradeClass = text(a.gradeClass, 60);
      if (a.actionTaken) out.actionTaken = text(a.actionTaken);
      if (['TEACHER_TO_STUDENT','STUDENT_TO_TEACHER'].includes(a.direction)) out.direction = a.direction;
      return out;
    case 'hod_update_complaint':
      if (!has(s.hodRecords?.complaints, a.complaintId)) return null;
      if (!a.reason && !a.actionTaken && !a.notes) return null;
      keep('complaintId');
      ['reason','actionTaken','notes'].forEach(k => { if (a[k]) out[k] = text(a[k]); });
      return out;
    case 'hod_delete_complaint':
      if (!has(s.hodRecords?.complaints, a.complaintId)) return null;
      keep('complaintId'); return out;
    case 'hod_add_action_plan':
      if (!text(a.name, 80)) return null;
      out.name = text(a.name, 80);
      if (a.gradeClass) out.gradeClass = text(a.gradeClass, 60);
      if (a.weakness) out.weakness = text(a.weakness);
      if (a.steps) out.steps = text(a.steps);
      return out;
    case 'hod_update_action_plan':
      if (!has(s.hodRecords?.actionPlans, a.planId)) return null;
      if (a.status && !['ACTIVE','RESOLVED'].includes(a.status)) return null;
      if (!a.status && !a.weakness && !a.steps) return null;
      keep('planId', 'status');
      if (a.weakness) out.weakness = text(a.weakness);
      if (a.steps) out.steps = text(a.steps);
      return out;
    case 'hod_delete_action_plan':
      if (!has(s.hodRecords?.actionPlans, a.planId)) return null;
      keep('planId'); return out;
    case 'hod_add_visit':
      if (!text(a.teacherName, 80) || !text(a.className, 60)) return null;
      if (a.date && !validDate(a.date)) return null;
      out.teacherName = text(a.teacherName, 80); out.className = text(a.className, 60);
      keep('date'); if (a.topic) out.topic = text(a.topic, 200); if (a.notes) out.notes = text(a.notes);
      return out;
    case 'hod_update_visit':
      if (!has(s.hodRecords?.visits, a.visitId)) return null;
      if (!a.topic && !a.notes && !a.progress) return null;
      keep('visitId');
      if (a.topic) out.topic = text(a.topic, 200);
      if (a.notes) out.notes = text(a.notes);
      if (a.progress) out.progress = text(a.progress, 80);
      return out;
    case 'hod_delete_visit':
      if (!has(s.hodRecords?.visits, a.visitId)) return null;
      keep('visitId'); return out;
    case 'hod_add_student':
      if (!text(a.name, 80)) return null;
      out.name = text(a.name, 80);
      if (a.gradeClass) out.gradeClass = text(a.gradeClass, 60);
      if (['Boy','Girl'].includes(a.gender)) out.gender = a.gender;
      return out;
    case 'hod_update_student':
      if (!has(s.hodRecords?.students, a.hodStudentId)) return null;
      if (!a.name && !a.gradeClass && !a.status) return null;
      keep('hodStudentId');
      if (a.name) out.name = text(a.name, 80);
      if (a.gradeClass) out.gradeClass = text(a.gradeClass, 60);
      if (a.status) out.status = text(a.status, 60);
      return out;
    case 'hod_delete_student':
      if (!has(s.hodRecords?.students, a.hodStudentId)) return null;
      keep('hodStudentId'); return out;
    case 'worship_mark': {
      const items = ['fajr','dhuhr','asr','maghrib','isha','azkar_morning','azkar_evening','quran','tasbih','kahf','fasting'];
      if (!items.includes(a.item)) return null;
      if (a.state && !['on','off','late'].includes(a.state)) return null;
      if (a.state === 'late' && !(a.item in RACE_PRAYER_INDEX)) return null;
      // Team36: validDate accepted 2026-02-31 (Date.parse rolls it
      // over) and any past date — the mark silently vanished in
      // normalize / never reached the 8-day board, yet Boody
      // claimed success. Real date, last-8-days window only.
      const dayKey = a.date || cairoDateKey();
      if (!isRealDateStr(dayKey) || dayKey > cairoDateKey()
        || dayKey < shiftDateKey(cairoDateKey(), -7)) return null;
      // Kahf scores Friday only; marking it on another day was a
      // fake success (stored, never scored). Clearing stays allowed.
      if (a.item === 'kahf' && a.state !== 'off' && !isFridayKey(dayKey)) return null;
      keep('item', 'date', 'state'); return out;
    }
    case 'tasbih': {
      if (!['tap','phrase','target','reset'].includes(a.tasbihOp)) return null;
      if (a.tasbihOp === 'phrase' && !TASBIH_PHRASES.some((x: any) => x.id === a.phraseId)) return null;
      if (a.tasbihOp === 'target' && ![33,100,0].includes(a.target)) return null;
      if (a.count !== undefined && (!Number.isInteger(a.count) || a.count < 1 || a.count > 1000)) return null;
      keep('tasbihOp', 'phraseId', 'target', 'count'); return out;
    }
    case 'set_school_settings': {
      const keys = ['schoolName','departmentName','academicYear','currentTerm','hodName'];
      if (!keys.some(k => text(a[k], 120))) return null;
      keys.forEach(k => { if (text(a[k], 120)) out[k] = text(a[k], 120); });
      return out;
    }
    case 'set_parent_template':
      if (!['homework','attendance','absence','payment','exam','summary'].includes(a.templateKey) || !text(a.text, 2000)) return null;
      keep('templateKey'); out.text = text(a.text, 2000); return out;
    case 'set_payment_destination': {
      if (!['phone','instapay','vodafone','bank','paymentLink','whatsapp'].includes(a.field) || !text(a.value, 200)) return null;
      // The destination must be Abdo's own words, never invented.
      const digits = String(a.value).replace(/\D/g, '');
      const qDigits = arabicDigits(question).replace(/\D/g, '');
      if (digits.length >= 7 && !qDigits.includes(digits)) return null;
      if (digits.length < 7 && !norm(question).includes(norm(a.value))) return null;
      keep('field'); out.value = text(a.value, 200); return out;
    }
    case 'set_zapfast': case 'set_grain_settings':
      if (typeof a.enabled !== 'boolean') return null;
      keep('enabled'); return out;
    case 'test_grain': case 'trigger_inspiration': case 'cleanup_biweekly':
      return out;
    case 'set_mirror_provider':
      if (!['youtube','dailymotion','both'].includes(a.provider)) return null;
      keep('provider'); return out;
    case 'set_zoom_settings':
      if (!a.timezone && a.includeOffline === undefined) return null;
      if (a.timezone) out.timezone = text(a.timezone, 60);
      keep('includeOffline'); return out;
    case 'sync_op':
      if (!['force','hosting','regenerate_pin','unpair','homework_flush'].includes(a.syncOp)) return null;
      if (['force','unpair'].includes(a.syncOp) && !has(s.peers, a.peerId)) return null;
      keep('syncOp', 'peerId'); return out;
    case 'update_op':
      if (!['wifi_only','check_online','cancel_apk','setup_wizard'].includes(a.updateOp)) return null;
      if (a.updateOp === 'wifi_only' && typeof a.enabled !== 'boolean') return null;
      keep('updateOp', 'enabled'); return out;
    case 'cancel_scheduled_notifications':
      if (a.notificationId !== undefined && !(s.scheduledNotifications || []).some((x: any) => x.id === a.notificationId)) return null;
      keep('notificationId'); return out;
    case 'update_student_full': {
      if (!has(students, a.studentId)) return null;
      if (!a.level && !a.parentPhone && !a.certificateName && a.scheduleRecurrence === undefined) return null;
      keep('studentId');
      // Round-30 lead 1: student-level recurrence parity — only
      // «لوحده/لوحدها» said, anchored to his next lesson, no flip.
      if (a.scheduleRecurrence !== undefined) {
        const stP = students.find((x: any) => x.id === a.studentId);
        const qP = norm(question);
        if (!/لوحده|لوحدها/.test(qP)) return null;
        const saidP = saidRecurrenceP(qP); // round-32
        const curP = ['biweekly_a','biweekly_b'].includes(String(stP?.scheduleRecurrence || '').trim().toLowerCase())
          ? String(stP.scheduleRecurrence).trim().toLowerCase() : 'weekly';
        let wantP: string | null = null;
        if (saidP === 'weekly' || saidP === 'biweekly_a' || saidP === 'biweekly_b') wantP = saidP;
        else if (saidP === 'biweekly') {
          if (curP !== 'weekly') wantP = curP;
          else {
            const anchorP = (s.upcomingLessons || [])
              .filter((l: any) => l && !['completed','cancelled'].includes(l.status)
                && l.group === stP?.group
                && (!s.today || l.date > s.today
                  || (l.date === s.today && (!s.now || l.time >= String(s.now).slice(11, 16)))))
              .sort((x: any, y: any) => (x.date + x.time).localeCompare(y.date + y.time))[0];
            if (anchorP) {
              const [yy, mm, dd] = String(anchorP.date).split('-').map(Number);
              const dP = new Date(yy, mm - 1, dd);
              const mondayP = new Date(yy, mm - 1, dd + (dP.getDay() === 0 ? -6 : 1 - dP.getDay()));
              const weeksP = Math.round((mondayP.getTime() - new Date(2026, 0, 5).getTime()) / 604800000);
              wantP = Math.abs(weeksP) % 2 === 0 ? 'biweekly_a' : 'biweekly_b';
            }
          }
        }
        if (!wantP || a.scheduleRecurrence !== wantP) return null;
        out.scheduleRecurrence = a.scheduleRecurrence;
      }
      if (a.level) out.level = text(a.level, 20);
      if (a.certificateName) out.certificateName = text(a.certificateName, 80);
      if (a.parentPhone) {
        const digits = String(a.parentPhone).replace(/\D/g, '');
        if (digits.length < 10 || !arabicDigits(question).replace(/\D/g, '').includes(digits.slice(-10))) return null;
        out.parentPhone = digits;
      }
      return out;
    }
    case 'update_group_full': {
      if (!has(groups, a.groupId)) return null;
      if (a.groupType && !['online','offline'].includes(a.groupType)) return null;
      if (a.durationMinutes !== undefined && (!Number.isInteger(a.durationMinutes) || a.durationMinutes < 15 || a.durationMinutes > 240)) return null;
      if (a.color && !/^#[0-9a-fA-F]{6}$/.test(a.color)) return null;
      // Round-29 lead 1: recurrence/days parity. Grounding mirrors
      // aiAssistant: generic «كل أسبوعين» keeps an existing parity
      // or anchors to the next lesson — never flips/invents one.
      const grP = groups.find((g: any) => g.id === a.groupId);
      if (a.scheduleRecurrence !== undefined) {
        const qP = norm(question);
        const saidP = saidRecurrenceP(qP); // round-32 explicit beats anchor
        const curP = ['biweekly_a','biweekly_b'].includes(String(grP?.scheduleRecurrence || '').trim().toLowerCase())
          ? String(grP.scheduleRecurrence).trim().toLowerCase() : 'weekly';
        let wantP: string | null = null;
        if (saidP === 'weekly' || saidP === 'biweekly_a' || saidP === 'biweekly_b') wantP = saidP;
        else if (saidP === 'biweekly') {
          if (curP !== 'weekly') wantP = curP;
          else {
            const anchorP = (s.upcomingLessons || [])
              .filter((l: any) => l && !['completed','cancelled'].includes(l.status)
                && (l.groupId === grP.id || l.group === grP.name)
                && (!s.today || l.date > s.today
                  || (l.date === s.today && (!s.now || l.time >= String(s.now).slice(11, 16)))))
              .sort((x: any, y: any) => (x.date + x.time).localeCompare(y.date + y.time))[0];
            if (anchorP) {
              const [yy, mm, dd] = String(anchorP.date).split('-').map(Number);
              const dP = new Date(yy, mm - 1, dd);
              const mondayP = new Date(yy, mm - 1, dd + (dP.getDay() === 0 ? -6 : 1 - dP.getDay()));
              const weeksP = Math.round((mondayP.getTime() - new Date(2026, 0, 5).getTime()) / 604800000);
              wantP = Math.abs(weeksP) % 2 === 0 ? 'biweekly_a' : 'biweekly_b';
            }
          }
        }
        if (!wantP || a.scheduleRecurrence !== wantP) return null;
      }
      const WD_P: Record<string, number> = { الاحد: 0, الحد: 0, الاثنين: 1, الاتنين: 1, الثلاثاء: 2, التلات: 2, الاربعاء: 3, الاربع: 3, الخميس: 4, الجمعه: 5, السبت: 6 };
      const namedDayP = (wd: any) => Object.entries(WD_P)
        .some(([tok, n]) => n === wd && norm(question).includes(tok));
      if (a.addSlot) {
        if (!Number.isInteger(a.weekday) || a.weekday < 0 || a.weekday > 6 || !validTime(a.time)) return null;
        if (!/(زود|ضيف|اضيف|اضف|حط)\s+(يوم|ميعاد|موعد)/.test(norm(question))
          && !/(خلي|غير|عدل)\s+(مواعيد|ايام)/.test(norm(question))) return null;
        if (!namedDayP(a.weekday)) return null;
        const slotP = (grP?.slots || []).find((x: any) => x.weekday === a.weekday);
        if (slotP && slotP.time === a.time) return null; // already there: no-op card
        if (slotP) return null; // time change rides change_group_time, not addSlot
      }
      if (a.removeWeekday !== undefined) {
        if (!Number.isInteger(a.removeWeekday) || a.removeWeekday < 0 || a.removeWeekday > 6) return null;
        if (!/(شيل|احذف|امسح|الغي)\s+(يوم|ميعاد|موعد)/.test(norm(question))) return null;
        if (!namedDayP(a.removeWeekday)) return null;
        const daysP = [...new Set((grP?.slots || []).map((x: any) => x.weekday))];
        if (!daysP.includes(a.removeWeekday) || daysP.length < 2) return null;
      }
      if (!a.groupType && a.durationMinutes === undefined && !a.color
        && !a.scheduleRecurrence && !a.addSlot && a.removeWeekday === undefined) return null;
      keep('groupId', 'groupType', 'durationMinutes', 'color', 'scheduleRecurrence',
        'weekday', 'time', 'addSlot', 'removeWeekday'); return out;
    }
    case 'update_lesson_grades': {
      if (!lessons.some((l: any) => l.id === a.lessonId) || !has(students, a.studentId)) return null;
      const gradeKeys = ['dictation','exam','homeworkGrade'];
      if (!gradeKeys.some(k => a[k] !== undefined) && a.homeworkDone === undefined) return null;
      if (a.homeworkDone !== undefined && typeof a.homeworkDone !== 'boolean'
        && a.homeworkDone !== 'partial') return null; // R46
      for (const k of gradeKeys) if (a[k] !== undefined && (!Number.isFinite(Number(a[k])) || Number(a[k]) < 0 || Number(a[k]) > 100 || !amountInQuestion(question, a[k]))) return null;
      keep('lessonId', 'studentId', 'dictation', 'exam', 'homeworkGrade', 'homeworkDone'); return out;
    }
    case 'adjust_finance_balance':
      if (!has(s.financeAccounts, a.accountId) || !moneyOk(a.amount)) return null;
      keep('accountId', 'amount'); return out;
    case 'set_accent_preset':
      if (!text(a.preset, 60)) return null;
      out.preset = text(a.preset, 60); return out;
    case 'restore_inspiration_defaults': case 'reset_bottom_nav':
    case 'rediscover_peers': case 'clear_sync_history': case 'dismiss_alarm':
      return out;
    default:
      return null;
  }
}

/** Card label from data — consequences named, never model prose. */
export function parityLabel(a: any, s: any): string {
  const st = (id: string) => (s.students || []).find((x: any) => x.id === id)?.name || '';
  const gr = (id: string) => (s.groups || []).find((x: any) => x.id === id)?.name || '';
  const n = (ids: any) => Array.isArray(ids) ? ids.length : 0;
  const L: Record<string, string> = {
    create_homework: `إنشاء واجب أونلاين${a.groupId ? ' لمجموعة ' + gr(a.groupId) : ` لـ${n(a.studentIds)} طالب`}${a.dueDate ? ' — التسليم ' + a.dueDate : ''}`,
    extend_homework: `تمديد واجب أونلاين لحد ${a.newDueDate}`,
    create_set: `إنشاء مجموعة تعليمية ${a.name}`,
    create_learning_set: `إنشاء مجموعة تعليمية ${a.name} (${(a.words || []).length} كلمة)`,
    promote_students: `ترقية كل الطلاب صف لفوق (${(s.students || []).filter((x: any) => !isDeletedRecord(x) && !isArchivedRecord(x)).length - n(a.exceptStudentIds)} طالب)`,
    block_date: `حظر يوم ${a.date}`,
    update_payment_record: `تعديل سجل دفع${a.amount ? ' — ' + a.amount + ' جنيه' : ''}`,
    delete_payment_record: 'حذف سجل دفع (حصصه هترجع غير مدفوعة)',
    publish_portal_snapshot: a.all ? 'نشر بيانات البوابة لكل الطلاب' : `نشر بيانات بوابة ${st(a.studentId)}`,
    prepare_parent_reports: 'تجهيز تقارير أولياء الأمور',
    generate_certificate: `إصدار شهادة PDF لـ${st(a.studentId)}`,
    bulk_move_students: `نقل ${n(a.studentIds)} طالب لمجموعة ${gr(a.groupId)}`,
    englishize_group_names: (() => {
      // Same englishizeGroupNames the executor runs (collision «(2)»
      // suffixes included), so the card names exactly what will save.
      const live = (s.groups || []).filter((g: any) => !isDeletedRecord(g) && !isArchivedRecord(g)); // Round11 both markers
      const { changes } = englishizeGroupNames(live, (s.students || []).filter((st: any) => !isDeletedRecord(st) && !isArchivedRecord(st)));
      if (!changes.length) return 'تحويل أسماء المجموعات للإنجليزي (مفيش أسماء عربية أصلًا — كلها إنجليزي)';
      const examples = changes.slice(0, 6).map((c: any) => `${c.from} ← ${c.to}`);
      return `تحويل أسماء ${changes.length} مجموعة من العربي للإنجليزي: ${examples.join('، ')}${changes.length > 6 ? ` و${changes.length - 6} كمان` : ''}`;
    })(),
    bulk_delete_students: `حذف ${(a.studentIds||[]).map((id:string)=>st(id)).join('، ')} (يروحوا السلة)`,
    cascade_delete_group: `حذف مجموعة ${gr(a.groupId)} بكل حصصها وطلابها نهائيًا من مكانها`,
    delete_future_group_lessons: `حذف حصص مجموعة ${gr(a.groupId)} من ${a.date} وطالع`,
    permanent_delete: `حذف نهائي من السلة: ${(s.trash||[]).find((x:any)=>x.itemId===a.itemId)?.name||a.itemId} (مش هيرجع)`,
    clear_trash: `تفريغ السلة نهائيًا (${(s.trash || []).length} عنصر مش هيرجعوا)`,
    add_quick_lesson: `حصة سريعة لـ${a.name} — ${a.date} ${a.time}${a.amount ? ' — ' + a.amount + ' جنيه' : ''}`,
    convert_quick_lesson: 'تحويل الحصة السريعة لطالب مسجل',
    toggle_student_payment: `تبديل حالة دفع ${st(a.studentId)}`,
    update_lesson_payment: `حالة دفع حصة: ${a.status}${a.amount ? ' — ' + a.amount + ' جنيه' : ''}`,
    cycle_payment: `${a.cycleOp === 'paid' ? 'تسجيل دفع دورة' : a.cycleOp === 'exempt' ? 'إعفاء دورة' : 'تأجيل دورة'} ${st(a.studentId)}${a.amount ? ' — ' + a.amount + ' جنيه' : ''}`,
    set_session_anchor: `تصحيح رقم الحصة في الدورة إلى ${a.sessionNumber}`,
    update_lesson: 'تعديل حصة',
    generate_group_lessons: `توليد حصص مجموعة ${gr(a.groupId)} الجاية`,
    update_finance_transaction: `تعديل معاملة مالية${a.amount ? ' — ' + a.amount + ' جنيه' : ''}`,
    delete_finance_account: `حذف حساب مالي ${(s.financeAccounts||[]).find((x:any)=>x.id===a.accountId)?.name||''}`,
    update_finance_category: 'تعديل تصنيف مالي',
    delete_finance_category: `حذف تصنيف مالي ${(s.financeCategories||[]).find((x:any)=>x.id===a.categoryId)?.name||''}`,
    update_finance_recurring: 'تعديل معاملة متكررة',
    update_finance_installment: 'تعديل قسط',
    finance_notifications_read: 'تعليم إشعارات المالية كمقروءة',
    delete_finance_notification: 'حذف إشعار مالي',
    update_certificate: 'تعديل شهادة',
    bulk_certificates: `إصدار شهادات لـ${n(a.studentIds)} طالب`,
    set_certificate_name: `اسم شهادة ${st(a.studentId)}: ${a.name}`,
    update_profile: 'تعديل الملف الشخصي',
    set_notification_settings: 'تعديل إعدادات الإشعارات',
    set_inspiration_settings: 'تعديل إعدادات الإلهام',
    update_inspiration: 'تعديل رسالة إلهام',
    delete_inspiration: 'حذف رسالة إلهام',
    favorite_inspiration: 'تبديل مفضلة رسالة إلهام',
    restore_inspiration_defaults: 'استرجاع رسائل الإلهام الافتراضية',
    set_auto_backup: 'تعديل النسخ الاحتياطي التلقائي',
    set_bottom_nav: 'تعديل الشريط السفلي',
    reset_bottom_nav: 'استرجاع ترتيب الشريط السفلي الافتراضي',
    set_sidebar_nav: 'تعديل ترتيب القائمة الجانبية',
    set_worship_settings: 'تعديل إعدادات العبادة',
    worship_quiet: a.minutes ? `كتم الأذكار ${a.minutes} دقيقة` : 'إلغاء كتم الأذكار',
    hod_add_complaint: `شكوى إشراف: ${a.name}`,
    hod_update_complaint: 'تعديل شكوى إشراف',
    hod_delete_complaint: 'حذف شكوى إشراف',
    hod_add_action_plan: `خطة عمل إشراف: ${a.name}`,
    hod_update_action_plan: 'تعديل خطة عمل إشراف',
    hod_delete_action_plan: 'حذف خطة عمل إشراف',
    hod_add_visit: `زيارة إشراف: ${a.teacherName} — ${a.className}`,
    hod_update_visit: 'تعديل زيارة إشراف',
    hod_delete_visit: 'حذف زيارة إشراف',
    hod_add_student: `طالب إشراف: ${a.name}`,
    hod_update_student: 'تعديل طالب إشراف',
    hod_delete_student: 'حذف طالب إشراف',
    rediscover_peers: 'إعادة اكتشاف الأجهزة المقترنة',
    clear_sync_history: 'مسح سجل المزامنة',
    dismiss_lesson: 'إخفاء حصة من الرئيسية',
    snooze_alarm: `تأجيل منبه الحصة ${a.minutes || 5} دقايق`,
    dismiss_alarm: 'إيقاف منبه الحصة',
    worship_mark: `تعليم عبادة: ${a.item}${a.date ? ' — ' + a.date : ''}`,
    tasbih: 'التسبيح',
    set_school_settings: 'تعديل إعدادات المدرسة',
    set_parent_template: 'تعديل قالب رسالة ولي أمر',
    set_payment_destination: 'تغيير وسيلة استلام الدفع (راجع الرقم قبل التأكيد)',
    set_zapfast: a.enabled ? 'فتح واتساب في ZapFast' : 'إيقاف فتح واتساب في ZapFast',
    set_grain_settings: a.enabled ? 'تشغيل تكامل Grain' : 'إيقاف تكامل Grain',
    test_grain: 'اختبار اتصال Grain',
    set_mirror_provider: `مزود مرآة التسجيلات: ${a.provider}`,
    set_zoom_settings: 'تعديل إعدادات Zoom والتقويم',
    sync_op: 'عملية مزامنة',
    update_op: 'عملية تحديث البرنامج',
    cancel_scheduled_notifications: a.notificationId !== undefined ? 'إلغاء تنبيه مجدول' : 'إلغاء كل التنبيهات المجدولة',
    trigger_inspiration: 'إظهار رسالة إلهام دلوقتي',
    cleanup_biweekly: 'تنضيف حصص أسبوعية غلط (هيتحذف اللي مش صالح)',
    update_student_full: `تعديل طالب ${st(a.studentId)}${a.scheduleRecurrence ? ` — تكراره لوحده يبقى ${a.scheduleRecurrence === 'weekly' ? 'كل أسبوع' : a.scheduleRecurrence === 'biweekly_a' ? 'كل أسبوعين (أسبوع أ)' : 'كل أسبوعين (أسبوع ب)'} والمجموعة زي ما هي` : ''}`,
    update_group_full: `تعديل مجموعة ${gr(a.groupId)}${a.scheduleRecurrence ? ` — التكرار يبقى ${a.scheduleRecurrence === 'weekly' ? 'كل أسبوع' : a.scheduleRecurrence === 'biweekly_a' ? 'كل أسبوعين (أسبوع أ)' : 'كل أسبوعين (أسبوع ب)'}` : ''}${a.addSlot ? ` — إضافة يوم ${['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'][a.weekday]} ${a.time} للمواعيد الثابتة (الأيام القديمة زي ما هي)` : ''}${a.removeWeekday !== undefined ? ` — شيل يوم ${['الأحد','الاثنين','الثلاثاء','الأربعاء','الخميس','الجمعة','السبت'][a.removeWeekday]} من المواعيد الثابتة` : ''}`,
    update_lesson_grades: `درجات حصة لـ${st(a.studentId)}`,
    adjust_finance_balance: `ضبط رصيد حساب على ${a.amount} جنيه`,
    set_accent_preset: `لون البرنامج: ${a.preset}`,
  };
  return L[a.op] || 'تنفيذ';
}

const mirrorHod = (app: any, key: string, list: any[]) => {
  try {
    const settings = { ...(app.profile?.schoolSettings || {}), [key]: list };
    app.updateProfile({ schoolSettings: settings });
  } catch { /* context persistence already saved the storage key */ }
};
const uid = (p: string) => `${p}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

/** Execute one validated app_command against the live app context. */
export async function executeParityAction(a: any, app: any, teacherCmd: (type: string, payload: any) => Promise<any>, notes: string[], today: string): Promise<void> {
  const mustOk = (v: any) => { if (v === false) throw new Error('rejected'); };
  // Round-2 false-success class (batch-internal stale / deleted
  // between card and execute): AppContext map/filter mutations
  // silently no-op on a ghost id and return undefined, so mustOk
  // passed and Boody claimed «نفذت». Pre-check the live collection.
  const liveIn = (list: any, id: any) =>
    (Array.isArray(list) ? list : []).some((x: any) => x && x.id === id && !isDeletedRecord(x));
  const ghost = (what: string) => { throw new Error(`${what} مش موجود دلوقتي — ما اتنفذش حاجة`); };
  switch (a.op as ParityOp) {
    case 'create_homework': { const r = await teacherCmd('create_homework', { groupId: a.groupId, studentIds: a.studentIds, setId: a.setId, dueDate: a.dueDate, title: a.title }); if (r.message) notes.push(r.message); return; }
    case 'extend_homework': {
      // NOT the teacher command: extend_homework_deadline is disabled
      // there (deadline=00:00 closed homework on its due day). The
      // in-app metadata path is the live one the modal uses.
      const r = await updateHomeworkAssignmentMetadata(a.assignmentId, { deadline: a.newDueDate });
      if (!r.assignment) throw new Error('الواجب ده مش موجود دلوقتي');
      notes.push(r.cloudSynced ? 'اتمدد الواجب واتزامن' : 'اتمدد الواجب على الجهاز، والمزامنة هتكمل لما النت يرجع');
      return;
    }
    case 'create_set': { const r = await teacherCmd('create_set', { name: a.name, grade: a.grade || 'Grade 5', lesson: a.lesson }); if (r.message) notes.push(r.message); return; }
    case 'create_learning_set': { const r = await teacherCmd('create_learning_set', { title: a.name, type: a.setType, level: a.level, grade: a.grade, words: a.words }); if (r.message) notes.push(r.message); return; }
    case 'promote_students': { const r = await teacherCmd('promote_students', { exceptStudentIds: a.exceptStudentIds }); if (r.message) notes.push(r.message); return; }
    case 'block_date': { const r = await teacherCmd('block_date', { date: a.date, reason: a.reason }); if (r.message) notes.push(r.message); return; }
    case 'update_payment_record': { const r = await teacherCmd('update_payment_record', { recordId: a.recordId, amount: a.amount, paidDate: a.date }); if (r.message) notes.push(r.message); return; }
    case 'delete_payment_record': { const r = await teacherCmd('delete_payment_record', { recordId: a.recordId }); if (r.message) notes.push(r.message); return; }
    case 'publish_portal_snapshot': { const r = await teacherCmd('publish_portal_snapshot', { studentId: a.studentId, all: a.all }); if (r.message) notes.push(r.message); return; }
    case 'prepare_parent_reports': { const r = await teacherCmd('prepare_parent_reports', { groupId: a.groupId, date: a.date }); if (r.message) notes.push(r.message); return; }
    case 'generate_certificate': { const r = await teacherCmd('generate_certificate', { studentId: a.studentId, language: a.language }); if (r.message) notes.push(r.message); return; }
    case 'englishize_group_names': {
      const live = (app.groups || []).filter((g: any) =>
        g && !isDeletedRecord(g) && !isArchivedRecord(g));
      const { changes } = englishizeGroupNames(live,
        (app.students || []).filter((st: any) => st && !isDeletedRecord(st)));
      const done: string[] = [];
      for (const c of changes) {
        mustOk(await app.updateGroup(c.id, { name: c.to }));
        done.push(`${c.from} ← ${c.to}`);
      }
      notes.push(done.length
        ? `اتحولت أسماء ${done.length} مجموعة للإنجليزي: ${done.join('، ')}`
        : 'مفيش أسماء مجموعات بالعربي أصلًا — كلها إنجليزي، ما اتغيرش حاجة');
      return;
    }
    case 'bulk_move_students': {
      const grp = (app.groups || []).find((g: any) => g.id === a.groupId && !isDeletedRecord(g));
      if (!grp || isArchivedRecord(grp)) ghost('الجروب المستهدف');
      const liveIds = (a.studentIds || []).filter((id: string) => {
        const st = (app.students || []).find((x: any) => x.id === id);
        return st && !isDeletedRecord(st) && !isArchivedRecord(st);
      });
      if (!liveIds.length) ghost('الطلاب دول');
      mustOk(app.moveStudentsBulk(liveIds, a.groupId));
      if (liveIds.length < (a.studentIds || []).length)
        notes.push(`اتنقل ${liveIds.length} من ${(a.studentIds || []).length} — الباقي مؤرشف أو مش موجود فما اتلمسش`);
      return;
    }
    case 'bulk_delete_students': {
      // deleteStudentsBulk silently filters archived/missing ids:
      // claim only the students it will actually delete.
      const live = (a.studentIds || []).filter((id: string) => {
        const st = (app.students || []).find((x: any) => x.id === id);
        return st && !isDeletedRecord(st) && !isArchivedRecord(st);
      });
      if (!live.length) throw new Error('الطلاب دول مش نشطين دلوقتي — ما اتحذفش حد');
      mustOk(app.deleteStudentsBulk(live));
      if (live.length < (a.studentIds || []).length)
        notes.push(`اتحذف ${live.length} من ${(a.studentIds || []).length} — الباقي مؤرشف أو مش موجود فما اتلمسش`);
      return;
    }
    case 'cascade_delete_group': {
      const blocker = boodyDeleteBlocker('group', (app.groups || []).find((g: any) => g.id === a.groupId));
      if (blocker) throw new Error(blocker);
      await app.cascadeDeleteGroup(a.groupId); return;
    }
    case 'delete_future_group_lessons': {
      if (!a.groupId || a.groupId === 'quick_group') throw new Error('المجموعة دي مش صالحة لحذف حصصها الجاية');
      const blocker = boodyDeleteBlocker('group', (app.groups || []).find((g: any) => g.id === a.groupId));
      if (blocker) throw new Error(blocker);
      const targets = (app.lessons || []).filter((l: any) => l.groupId === a.groupId && !isDeletedRecord(l) && l.date >= a.date);
      const kept = targets.filter((l: any) => l.status !== 'scheduled' || boodyLessonPaidOrCompleted(l)
        || (l.report && (l.report.attendanceStatus || l.report.teacherNotes)));
      await app.deleteFutureGroupLessons(a.groupId, a.date);
      if (!targets.length) notes.push('مفيش حصص جاية للمجموعة دي من التاريخ ده — ما اتحذفش حاجة');
      else if (kept.length) notes.push(`اتحذف ${targets.length - kept.length} حصة، وفضل ${kept.length} (مدفوعة/مكتملة/ليها تقرير) ما اتلمسوش`);
      return;
    }
    case 'permanent_delete': {
      const trash = app.recentlyDeleted || {};
      const bucket = { student: trash.students, group: trash.groups, lesson: trash.lessons, payment: trash.payments, set: trash.sets }[a.itemType as string] || [];
      const inTrash = bucket.some((x: any) => (x?.item?.id || x?.id) === a.itemId);
      if (!inTrash) throw new Error('العنصر ده مش في السلة دلوقتي — ما اتحذفش نهائيًا');
      mustOk(app.permanentlyDeleteItem(a.itemType, a.itemId)); return;
    }
    case 'clear_trash': {
      const trash = app.recentlyDeleted || {};
      const count = ['students', 'groups', 'lessons', 'payments', 'sets']
        .reduce((n: number, k: string) => n + (Array.isArray(trash[k]) ? trash[k].length : 0), 0);
      if (!count) throw new Error('السلة فاضية أصلًا — ما اتفرغش حاجة');
      mustOk(app.clearRecentlyDeleted()); return;
    }
    case 'add_quick_lesson': {
      const created = app.addQuickLesson({ studentName: a.name, date: a.date, time: a.time, type: 'online', grade: a.grade,
        amountDue: a.amount || 0, amountPaid: 0, paymentStatus: a.amount ? 'pending' : undefined,
        durationMinutes: 60, status: 'scheduled', title: `⚡ Quick Lesson: ${a.name}` });
      if (!created?.id) throw new Error('الحصة السريعة ما اتسجلتش في الكالندر');
      if (!a.amount) notes.push('الحصة السريعة اتسجلت من غير مبلغ — عدّله من الحصة لو فيه سعر');
      return;
    }
    case 'convert_quick_lesson': {
      const st = app.convertQuickLessonToStudent(a.lessonId);
      if (!st) throw new Error('الحصة دي مش حصة سريعة أو اتحولت قبل كده');
      notes.push(`بقى طالب مسجل: ${st.name}`); return;
    }
    case 'toggle_student_payment': {
      const st = (app.students || []).find((x: any) => x.id === a.studentId && !isDeletedRecord(x));
      if (!st) throw new Error('الطالب ده مش موجود دلوقتي — حالة الدفع ما اتغيرتش');
      mustOk(app.toggleStudentPaymentStatus(a.studentId)); return;
    }
    case 'update_lesson_payment': {
      const le = (app.lessons || []).find((x: any) => x.id === a.lessonId && !isDeletedRecord(x));
      if (!le) throw new Error('الحصة دي مش موجودة دلوقتي — حالة الدفع ما اتغيرتش');
      mustOk(app.updateLessonPaymentStatus(a.lessonId, a.status, a.amount)); return;
    }
    case 'cycle_payment': {
      // Recompute the due cycle from live data at execute time.
      const { calculateDuePaymentCycles } = await import('./paymentUtils');
      const cycles = calculateDuePaymentCycles(app.students || [], app.groups || [], app.lessons || [], app.payments || []);
      const cyc: any = cycles.find((c: any) => c.studentId === a.studentId && c.status === 'due')
        || cycles.find((c: any) => c.studentId === a.studentId);
      if (!cyc) throw new Error('مفيش دورة مستحقة للطالب ده دلوقتي');
      const base = { studentId: cyc.studentId, studentName: cyc.studentName, groupId: cyc.groupId, groupName: cyc.groupName,
        lessonIds: cyc.lessonIds || [], lessonDates: cyc.lessonDates || [],
        existingPaymentRecordId: cyc.existingPaymentRecordId || cyc.paymentRecordId,
        bundleSize: cyc.bundleSize, cycleLength: cyc.cycleLength };
      if (a.cycleOp === 'paid') {
        const amount = a.amount ?? cyc.amountDue;
        if (!(amount > 0)) throw new Error('المبلغ المستحق صفر — مفيش دفع يتسجل');
        const r = await app.markCyclePaymentPaid({ ...base, amountDue: cyc.amountDue, amountPaid: amount });
        if (r && r.ok === false) throw new Error('تسجيل دفع الدورة فشل');
      } else if (a.cycleOp === 'exempt') app.exemptCyclePayment(base);
      else app.markCyclePaymentNotYet({ ...base, amountDue: cyc.amountDue });
      return;
    }
    case 'set_session_anchor': {
      const le = (app.lessons || []).find((l: any) => l.id === a.lessonId);
      if (!le) throw new Error('lesson gone');
      app.setLessonSessionNumberAnchor(le, a.sessionNumber); return;
    }
    case 'update_lesson': {
      const le = (app.lessons || []).find((l: any) => l.id === a.lessonId);
      if (!le) throw new Error('lesson gone');
      await app.updateLesson(a.lessonId, { ...(a.title ? { title: a.title } : {}),
        ...(a.durationMinutes ? { durationMinutes: a.durationMinutes } : {}),
        ...(a.lessonType ? { type: a.lessonType } : {}) }, le);
      return;
    }
    case 'generate_group_lessons': {
      const g = (app.groups || []).find((x: any) => x.id === a.groupId);
      if (!g || isDeletedRecord(g)) throw new Error('المجموعة دي مش موجودة دلوقتي — ما اتولدتش حصص');
      if (isArchivedRecord(g)) throw new Error('المجموعة دي مؤرشفة — ما اتولدتش حصص ليها');
      const days = g.scheduleDays || [];
      const gen = await app.generateGroupScheduleLessons(g.id, days, g.scheduleTime, a.weeks || 52, g.scheduleDayTimes, g);
      if (gen === false) throw new Error('حصص المجموعة ما اتولدتش');
      return;
    }
    case 'update_finance_transaction':
      if (!liveIn(app.financeTransactions, a.transactionId)) ghost('المعاملة المالية دي');
      app.updateFinanceTransaction(a.transactionId, { ...(a.amount !== undefined ? { amount: a.amount } : {}),
        ...(a.note ? { note: a.note } : {}), ...(a.date ? { date: a.date } : {}),
        ...(a.categoryId ? { categoryId: a.categoryId } : {}), ...(a.accountId ? { accountId: a.accountId } : {}) });
      return;
    case 'delete_finance_account': {
      const acc = (app.financeAccounts || []).find((x: any) => x.id === a.accountId && !isDeletedRecord(x));
      if (!acc) ghost('الحساب المالي ده');
      if (acc && Math.abs(Number(acc.currentBalance ?? acc.balance ?? 0)) > 0)
        notes.push(`الحساب كان فيه رصيد ${acc.currentBalance ?? acc.balance} — اتحذف زي ما طلبت`);
      app.deleteFinanceAccount(a.accountId); return;
    }
    case 'update_finance_category':
      if (!liveIn(app.financeCategories, a.categoryId)) ghost('التصنيف المالي ده');
      app.updateFinanceCategory(a.categoryId, { ...(a.name ? { name: a.name } : {}), ...(a.kind ? { type: a.kind } : {}) }); return;
    case 'delete_finance_category':
      if (!liveIn(app.financeCategories, a.categoryId)) ghost('التصنيف المالي ده');
      app.deleteFinanceCategory(a.categoryId); return;
    case 'update_finance_recurring':
      if (!liveIn(app.financeRecurring, a.recurringId)) ghost('المعاملة المتكررة دي');
      app.updateFinanceRecurring(a.recurringId, { ...(a.name ? { name: a.name } : {}),
        ...(a.amount !== undefined ? { amount: a.amount } : {}),
        ...(a.frequency ? { frequency: a.frequency } : {}),
        ...(a.active !== undefined ? { isActive: a.active } : {}) }); return;
    case 'update_finance_installment':
      if (!liveIn(app.financeInstallments, a.installmentId)) ghost('القسط ده');
      app.updateFinanceInstallment(a.installmentId, { ...(a.amount !== undefined ? { installmentAmount: a.amount } : {}),
        ...(a.date ? { nextDueDate: a.date } : {}), ...(a.status ? { status: a.status } : {}) }); return;
    case 'finance_notifications_read':
      if (a.notificationId) {
        if (!liveIn(app.financeNotifications, a.notificationId)) ghost('إشعار المالية ده');
        app.markFinanceNotificationAsRead(a.notificationId);
      } else {
        if (!(app.financeNotifications || []).some((n: any) => n && !isDeletedRecord(n) && !n.read))
          throw new Error('مفيش إشعارات مالية غير مقروءة أصلًا — ما اتغيرش حاجة');
        app.markAllFinanceNotificationsAsRead();
      } return;
    case 'delete_finance_notification':
      if (!liveIn(app.financeNotifications, a.notificationId)) ghost('إشعار المالية ده');
      app.deleteFinanceNotification(a.notificationId); return;
    case 'update_certificate':
      if (!liveIn(app.certificates, a.certificateId)) ghost('الشهادة دي');
      app.updateCertificate(a.certificateId, { title: a.title }); return;
    case 'bulk_certificates': {
      const liveIds = (a.studentIds || []).filter((id: string) => {
        const st = (app.students || []).find((x: any) => x.id === id);
        return st && !isDeletedRecord(st) && !isArchivedRecord(st);
      });
      if (!liveIds.length) ghost('الطلاب دول');
      if (liveIds.length < (a.studentIds || []).length)
        notes.push(`اتعملت شهادات لـ ${liveIds.length} من ${(a.studentIds || []).length} — الباقي مؤرشف أو مش موجود`);
      const certs = liveIds.map((id: string) => {
        const st = (app.students || []).find((x: any) => x.id === id);
        return { studentId: id, studentName: st?.name || '', recipientName: st?.certificateName || st?.nameEn || st?.name || '',
          groupId: st?.groupId, certificateType: 'achievement', language: 'ar', template: 'classic',
          title: a.title, description: a.title, issueDate: today };
      });
      app.addCertificatesBulk(certs); return;
    }
    case 'set_certificate_name': {
      const st = (app.students || []).find((x: any) => x.id === a.studentId && !isDeletedRecord(x));
      if (!st || isArchivedRecord(st)) ghost('الطالب ده');
      app.updateStudentCertificateName(a.studentId, a.name); return;
    }
    case 'update_profile':
      app.updateProfile({ ...(a.name ? { displayName: a.name, name: a.name } : {}),
        ...(a.nameAr ? { displayNameAr: a.nameAr, nameAr: a.nameAr } : {}),
        ...(a.nameEn ? { displayNameEn: a.nameEn, nameEn: a.nameEn } : {}),
        ...(a.location ? { defaultLocation: a.location } : {}),
        ...(a.currency ? { currency: a.currency } : {}),
        ...(a.weeklyIncomeGoal !== undefined ? { weeklyIncomeGoal: a.weeklyIncomeGoal } : {}),
        ...(a.monthlyIncomeGoal !== undefined ? { monthlyIncomeGoal: a.monthlyIncomeGoal } : {}) }); return;
    case 'set_notification_settings': {
      const s = app.notificationSettings || {};
      await app.updateNotificationSettings({ ...(a.enabled !== undefined ? { masterEnabled: a.enabled } : {}),
        ...(a.reminderMinutes !== undefined ? { lessonReminderMinutesBefore: a.reminderMinutes } : {}),
        ...(a.dailySummaryTime ? { dailySummaryTime: a.dailySummaryTime } : {}),
        ...(a.alarmEnabled !== undefined ? { alarmModeEnabled: a.alarmEnabled } : {}),
        ...(a.alarmTone ? { alarmTone: a.alarmTone } : {}),
        ...(a.category && a.categoryEnabled !== undefined
          ? { [a.category]: { ...(s[a.category] || {}), enabled: a.categoryEnabled } } : {}) });
      return;
    }
    case 'set_inspiration_settings':
      app.updateInspirationSettings({ ...(a.frequency ? { frequency: a.frequency } : {}),
        ...(a.displayMethod ? { displayMethod: a.displayMethod } : {}),
        ...(a.source ? { source: a.source } : {}) }); return;
    case 'update_inspiration':
      if (!liveIn(app.inspirationMessages, a.messageId)) ghost('رسالة الإلهام دي');
      app.updateInspirationMessage(a.messageId, a.text); return;
    case 'delete_inspiration':
      if (!liveIn(app.inspirationMessages, a.messageId)) ghost('رسالة الإلهام دي');
      app.deleteInspirationMessage(a.messageId); return;
    case 'favorite_inspiration':
      if (!liveIn(app.inspirationMessages, a.messageId)) ghost('رسالة الإلهام دي');
      app.toggleFavoriteInspirationMessage(a.messageId); return;
    case 'restore_inspiration_defaults': app.restoreDefaultInspirationMessages(); return;
    case 'set_auto_backup':
      app.setAutoBackupPrefs({ ...(app.autoBackupPrefs || {}),
        ...(a.daily !== undefined ? { daily: a.daily } : {}),
        ...(a.weekly !== undefined ? { weekly: a.weekly } : {}),
        ...(a.monthly !== undefined ? { monthly: a.monthly } : {}),
        ...(a.retention !== undefined ? { retention: a.retention } : {}) }); return;
    case 'set_bottom_nav':
      if (a.order) app.setBottomNavOrder(a.order);
      if (a.count !== undefined) app.setBottomNavTabCount(a.count); return;
    case 'reset_bottom_nav': app.resetBottomNavOrder(); return;
    case 'set_sidebar_nav': app.setSidebarNavOrder(a.order); return;
    case 'set_worship_settings': {
      const { type: _t, op: _o, label: _l, ...patch } = a;
      updateWorshipSettings(patch);
      try { await refreshWorshipNotifications(); } catch { notes.push('إعدادات العبادة اتحفظت، وإعادة جدولة التنبيهات هتحصل مع فتح البرنامج'); }
      return;
    }
    case 'worship_quiet':
      if (a.minutes > 0) setQuietForMinutes(a.minutes); else clearQuiet(); return;
    case 'hod_add_complaint': {
      const now = new Date();
      app.setHodComplaints((prev: any[]) => { const next = [{ id: uid('complaint'), direction: a.direction || 'TEACHER_TO_STUDENT',
        teacherId: '', teacherName: app.profile?.displayNameAr || app.profile?.displayName || '',
        studentId: '', studentNameAr: a.name, studentNameEn: '', gradeClass: a.gradeClass || '',
        reason: a.reason, actionTaken: a.actionTaken || '', timestamp: now.toISOString(),
        term: '', month: now.toLocaleString('en', { month: 'long' }), weeklyReportSent: false }, ...prev]; mirrorHod(app, 'complaints', next); return next; });
      return;
    }
    case 'hod_update_complaint':
      if (!(app.hodComplaints || []).some((x: any) => x.id === a.complaintId)) throw new Error('سجل الإشراف ده مش موجود دلوقتي — ما اتنفذش حاجة');
      app.setHodComplaints((prev: any[]) => { const next = prev.map((c: any) => c.id === a.complaintId
        ? { ...c, ...(a.reason ? { reason: a.reason } : {}), ...(a.actionTaken ? { actionTaken: a.actionTaken } : {}), ...(a.notes ? { notes: a.notes } : {}) } : c);
        mirrorHod(app, 'complaints', next); return next; }); return;
    case 'hod_delete_complaint':
      if (!(app.hodComplaints || []).some((x: any) => x.id === a.complaintId)) throw new Error('سجل الإشراف ده مش موجود دلوقتي — ما اتنفذش حاجة');
      app.setHodComplaints((prev: any[]) => { const next = prev.filter((c: any) => c.id !== a.complaintId);
        mirrorHod(app, 'complaints', next); return next; }); return;
    case 'hod_add_action_plan':
      app.setHodActionPlans((prev: any[]) => { const next = [{ id: uid('plan'), studentId: '', studentNameAr: a.name, studentNameEn: '',
        gradeClass: a.gradeClass || '', teacherId: '', teacherName: app.profile?.displayNameAr || app.profile?.displayName || '',
        weaknessAreas: a.weakness ? [a.weakness] : [], actionSteps: a.steps ? [a.steps] : [],
        startDate: today, term: '', status: 'ACTIVE', weeklyLogs: [{ weekNumber: 1, logDate: today, progress: 'تحسن تدريجي بسيط', notes: '' }] }, ...prev]; mirrorHod(app, 'actionPlans', next); return next; }); return;
    case 'hod_update_action_plan':
      if (!(app.hodActionPlans || []).some((x: any) => x.id === a.planId)) throw new Error('سجل الإشراف ده مش موجود دلوقتي — ما اتنفذش حاجة');
      app.setHodActionPlans((prev: any[]) => { const next = prev.map((p: any) => p.id === a.planId
        ? { ...p, ...(a.status ? { status: a.status } : {}),
            ...(a.weakness ? { weaknessAreas: [...(p.weaknessAreas || []), a.weakness] } : {}),
            ...(a.steps ? { actionSteps: [...(p.actionSteps || []), a.steps] } : {}) } : p);
        mirrorHod(app, 'actionPlans', next); return next; }); return;
    case 'hod_delete_action_plan':
      if (!(app.hodActionPlans || []).some((x: any) => x.id === a.planId)) throw new Error('سجل الإشراف ده مش موجود دلوقتي — ما اتنفذش حاجة');
      app.setHodActionPlans((prev: any[]) => { const next = prev.filter((p: any) => p.id !== a.planId);
        mirrorHod(app, 'actionPlans', next); return next; }); return;
    case 'hod_add_visit':
      app.setHodVisits((prev: any[]) => [{ id: uid('visit'), teacherId: '', teacherName: a.teacherName,
        className: a.className, term: '', visitedDate: a.date || today,
        ...(a.topic ? { lessonTopic: a.topic } : {}), ...(a.notes ? { consolidatedNotes: a.notes, notes: a.notes } : {}),
        progress: 'لم يتحسن' }, ...prev]); notes.push('الزيارة اتسجلت من غير تقييمات — كمل الـ15 تقييم من صفحة الإشراف'); return;
    case 'hod_update_visit':
      if (!(app.hodVisits || []).some((x: any) => x.id === a.visitId)) throw new Error('سجل الإشراف ده مش موجود دلوقتي — ما اتنفذش حاجة');
      app.setHodVisits((prev: any[]) => prev.map((v: any) => v.id === a.visitId
        ? { ...v, ...(a.topic ? { lessonTopic: a.topic } : {}),
            ...(a.notes ? { consolidatedNotes: a.notes, notes: a.notes } : {}),
            ...(a.progress ? { progress: a.progress } : {}) } : v)); return;
    case 'hod_delete_visit':
      if (!(app.hodVisits || []).some((x: any) => x.id === a.visitId)) throw new Error('سجل الإشراف ده مش موجود دلوقتي — ما اتنفذش حاجة');
      app.setHodVisits((prev: any[]) => prev.filter((v: any) => v.id !== a.visitId)); return;
    case 'hod_add_student':
      app.setHodStudents((prev: any[]) => { const next = [{ id: uid('hodstudent'), nameAr: a.name, nameEn: '',
        gradeClass: a.gradeClass || '', gender: a.gender || 'Boy', secondLanguage: 'German', busLine: '',
        createdAt: new Date().toISOString() }, ...prev]; mirrorHod(app, 'germanStudents', next); return next; }); return;
    case 'hod_update_student':
      if (!(app.hodStudents || []).some((x: any) => x.id === a.hodStudentId)) throw new Error('سجل الإشراف ده مش موجود دلوقتي — ما اتنفذش حاجة');
      app.setHodStudents((prev: any[]) => { const next = prev.map((x: any) => x.id === a.hodStudentId
        ? { ...x, ...(a.name ? { nameAr: a.name } : {}), ...(a.gradeClass ? { gradeClass: a.gradeClass } : {}),
            ...(a.status ? { status: a.status } : {}) } : x);
        mirrorHod(app, 'germanStudents', next); return next; }); return;
    case 'hod_delete_student':
      if (!(app.hodStudents || []).some((x: any) => x.id === a.hodStudentId)) throw new Error('سجل الإشراف ده مش موجود دلوقتي — ما اتنفذش حاجة');
      app.setHodStudents((prev: any[]) => { const next = prev.filter((x: any) => x.id !== a.hodStudentId);
        mirrorHod(app, 'germanStudents', next); return next; }); return;
    case 'rediscover_peers': {
      const r = await app.rediscoverPeers?.();
      notes.push(r ? `اتفحص ${r.checkedCount} جهاز، والمتاح دلوقتي ${r.onlinePeerIds?.length || 0}` : 'معرفتش أكتشف الأجهزة');
      return;
    }
    case 'clear_sync_history':
      if (!app.clearSyncHistory) throw new Error('مسح سجل المزامنة مش متاح في النسخة دي');
      mustOk(await app.clearSyncHistory()); return;
    case 'dismiss_lesson':
      if (!liveIn(app.lessons, a.lessonId)) ghost('الحصة دي');
      app.dismissLessonFromDashboard(a.lessonId); return;
    case 'snooze_alarm':
      if (a.lessonId && !liveIn(app.lessons, a.lessonId)) ghost('الحصة دي');
      app.snoozeLessonAlarm(a.minutes || 5, a.lessonId); return;
    case 'dismiss_alarm': app.dismissLessonAlarm(); return;
    case 'worship_mark': {
      const key = a.date || cairoDateKey();
      // Team36 executor-side guards (validator is not the only path):
      if (!isRealDateStr(key) || key > cairoDateKey()
        || key < shiftDateKey(cairoDateKey(), -7))
        throw new Error('التاريخ ده مش صالح لتعليم العبادة — آخر 8 أيام بس');
      if (a.item === 'kahf' && a.state !== 'off' && !isFridayKey(key))
        throw new Error('سورة الكهف بتتحسب يوم الجمعة بس');
      const store = loadRaceStore();
      const idx = RACE_PRAYER_INDEX[a.item];
      if (idx !== undefined && a.state !== 'off'
        && (store[key]?.p[idx] ?? 0) === 0
        && !canMarkRacePrayer(key, idx, new Date(), getWorshipSettings()))
        throw new Error('الصلاة دي لسه ما جاش وقتها');
      const next = patchRaceDay(store, key, (d) => {
        if (idx !== undefined) {
          const p = [...d.p];
          p[idx] = a.state === 'off' ? 0 : a.state === 'late' ? 2 : a.state === 'on' ? 1 : ((p[idx] ?? 0) + 1) % 3;
          const s = p[idx] === 0 ? (d.s ?? 0) | (1 << idx) : (d.s ?? 0) & ~(1 << idx);
          return { ...d, p, s };
        }
        const bitMap: Record<string, number> = { azkar_morning: 5, azkar_evening: 6, quran: 7, tasbih: 8, kahf: 9 };
        if (a.item === 'fasting') return { ...d, f: a.state === 'off' ? 0 : a.state === 'on' ? 1 : d.f ? 0 : 1 };
        const i = bitMap[a.item]; const bit = 1 << i;
        const on = i === 5 ? !!(d.a & 1) : i === 6 ? !!(d.a & 2) : i === 7 ? !!d.q : i === 8 ? !!d.t : !!d.k;
        const want = a.state === 'off' ? false : a.state === 'on' ? true : !on;
        const s = want ? (d.s ?? 0) & ~bit : (d.s ?? 0) | bit;
        if (i === 5) return { ...d, a: want ? d.a | 1 : d.a & ~1, s };
        if (i === 6) return { ...d, a: want ? d.a | 2 : d.a & ~2, s };
        if (i === 7) return { ...d, q: want ? 1 : 0, s };
        if (i === 8) return { ...d, t: want ? 1 : 0, s };
        return { ...d, k: want ? 1 : 0, s };
      });
      if (!saveRaceStore(next)) notes.push('اتعلمت، بس الحفظ على الجهاز ممكن يكون فشل — مساحة التخزين مليانة');
      // Forced «بودا» name, but only when joined: an empty stored
      // name means Abdo exited / never joined — Boody marking a
      // prayer must not silently re-join him to the board.
      const raceName = loadRaceName();
      if (raceName) {
        try { await pushRaceBoardMerged(() => loadRaceStore(), raceName, { onMerged: (m: any) => saveRaceStore(m) }); } catch { /* board push is best-effort */ }
      }
      return;
    }
    case 'tasbih': {
      let st = loadTasbih();
      if (a.tasbihOp === 'tap') { const n = a.count || 1; for (let i = 0; i < n; i++) st = tapTasbih(st).state; }
      else if (a.tasbihOp === 'phrase') st = setTasbihPhrase(st, a.phraseId);
      else if (a.tasbihOp === 'target') st = setTasbihTarget(st, a.target);
      else st = resetTasbihRound(st);
      saveTasbih(st);
      // Team36: reaching 33 via Boody never credited the race
      // tasbih bit (only the in-app counter did, via onRaceBit) —
      // points appeared only after opening the worship page.
      // Same rule as the page: a manual uncheck tombstone sticks.
      if (a.tasbihOp === 'tap' && tasbihFeedsRace(st)) {
        const key = cairoDateKey();
        const store = loadRaceStore();
        const day = store[key];
        if (!day?.t && !((day?.s ?? 0) & (1 << 8))) {
          saveRaceStore(patchRaceDay(store, key, (d) => ({ ...d, t: 1 })));
          const raceName = loadRaceName();
          if (raceName) {
            try { await pushRaceBoardMerged(() => loadRaceStore(), raceName, { onMerged: (m: any) => saveRaceStore(m) }); } catch { /* best-effort */ }
          }
        }
      }
      notes.push(`التسبيح: ${st.count}`); return;
    }
    case 'set_school_settings': {
      const { type: _t, op: _o, label: _l, ...patch } = a;
      app.updateProfile({ schoolSettings: { ...(app.profile?.schoolSettings || {}), ...patch } }); return;
    }
    case 'set_parent_template':
      app.updateProfile({ parentMessageTemplates: { ...(app.profile?.parentMessageTemplates || {}), [a.templateKey]: a.text } }); return;
    case 'set_payment_destination': {
      const fieldMap: Record<string, string> = { phone: 'phone', instapay: 'instaPayId', vodafone: 'vodafoneCashNumber', bank: 'bankAccount', paymentLink: 'paymentLink', whatsapp: 'whatsappNumber' };
      app.updateProfile({ [fieldMap[a.field]]: a.value }); return;
    }
    case 'set_zapfast': setWhatsAppExternalAppEnabled(a.enabled); return;
    case 'set_grain_settings': saveGrainIntegrationMeta({ enabled: a.enabled }); return;
    case 'test_grain': {
      const r: any = await testAndProbeGrainConnection();
      notes.push(r?.ok || r?.success ? 'اتصال Grain شغال' : 'اتصال Grain مش شغال — راجع التوكن من الإعدادات'); return;
    }
    case 'set_mirror_provider': await saveMirrorProvider(a.provider); return;
    case 'set_zoom_settings':
      app.updateProfile({ ...(a.timezone ? { defaultZoomTimezone: a.timezone } : {}),
        ...(a.includeOffline !== undefined ? { includeOfflineInGoogleCalendar: a.includeOffline } : {}) }); return;
    case 'sync_op': {
      if (a.syncOp === 'force') { if (!app.forceSyncPeer) throw new Error('المزامنة الفورية مش متاحة دلوقتي'); mustOk(await app.forceSyncPeer(a.peerId)); }
      else if (a.syncOp === 'hosting') { if (!app.startHosting) throw new Error('استضافة المزامنة مش متاحة دلوقتي'); mustOk(await app.startHosting()); }
      else if (a.syncOp === 'regenerate_pin') { if (!app.regeneratePin) throw new Error('تجديد كود الاقتران مش متاح دلوقتي'); mustOk(await app.regeneratePin()); notes.push('اتجدد كود الاقتران — شوفه من صفحة المزامنة'); }
      else if (a.syncOp === 'unpair') { if (!app.unpairPeer) throw new Error('فك الاقتران مش متاح دلوقتي'); mustOk(app.unpairPeer(a.peerId)); }
      else notes.push('مزامنة الواجب السحابية بتتم تلقائيًا مع المزامنة');
      return;
    }
    case 'update_op': {
      if (a.updateOp === 'wifi_only') writeWifiOnlyUpdateSetting(a.enabled);
      else if (a.updateOp === 'check_online') { const r = await initOtaUpdates(true); notes.push(`فحص التحديث: ${r}`); }
      else if (a.updateOp === 'cancel_apk') await cancelApkDownload();
      else window.dispatchEvent(new CustomEvent('open-setup-wizard'));
      return;
    }
    case 'cancel_scheduled_notifications':
      if (a.notificationId !== undefined) {
        if (!app.cancelSingleScheduledNotification) throw new Error('إلغاء التنبيه مش متاح في النسخة دي');
        mustOk(await app.cancelSingleScheduledNotification(a.notificationId));
      } else {
        if (!app.cancelAllPendingScheduledNotifications) throw new Error('إلغاء التنبيهات مش متاح في النسخة دي');
        mustOk(await app.cancelAllPendingScheduledNotifications());
      }
      return;
    case 'trigger_inspiration':
      if (!app.checkAndTriggerInspirationReminder) throw new Error('رسائل الإلهام مش متاحة دلوقتي');
      mustOk(app.checkAndTriggerInspirationReminder('manual')); return;
    case 'cleanup_biweekly': {
      const bad = await app.previewInvalidBiweeklyAutoLessons?.();
      if (!bad?.length) { notes.push('مفيش حصص أسبوعية غلط'); return; }
      const removed = await app.cleanupInvalidBiweeklyAutoLessons?.(bad.map((l: any) => l.id));
      notes.push(`اتنضف ${removed ?? bad.length} حصة غلط`); return;
    }
    case 'update_student_full':
      mustOk(app.updateStudent(a.studentId, { ...(a.level ? { level: a.level } : {}),
        ...(a.scheduleRecurrence ? { scheduleRecurrence: a.scheduleRecurrence } : {}),
        ...(a.certificateName ? { certificateName: a.certificateName } : {}),
        ...(a.parentPhone ? { parentPhone: '+20' + a.parentPhone.replace(/^20/, '').replace(/^0/, '') } : {}) })); return;
    case 'update_group_full': {
      const grp = (app.groups || []).find((g: any) => g.id === a.groupId && !isDeletedRecord(g));
      if (!grp || isArchivedRecord(grp)) ghost('الجروب ده');
      // Round-29: add/remove standing day preserving existing slot
      // spellings; updateGroup regenerates/syncs like GroupForm.
      const EN29 = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
      const WD29: Record<string, number> = { sunday:0, sun:0, الاحد:0, الأحد:0, monday:1, mon:1, الاثنين:1, الإثنين:1, tuesday:2, tue:2, الثلاثاء:2, wednesday:3, wed:3, الاربعاء:3, الأربعاء:3, thursday:4, thu:4, الخميس:4, friday:5, fri:5, الجمعه:5, الجمعة:5, saturday:6, sat:6, السبت:6 };
      const wdOf29 = (day: any) => WD29[String(day || '').trim().toLowerCase()] ?? -1;
      let slots29: any = null;
      if (a.addSlot || a.removeWeekday !== undefined) {
        const cur29 = (Array.isArray(grp.schedules) && grp.schedules.length
          ? grp.schedules.filter((x: any) => x && typeof x === 'object')
          : (Array.isArray(grp.scheduleDays) ? grp.scheduleDays : [])
            .map((day: string) => ({ day, time: grp.scheduleDayTimes?.[day] || grp.scheduleTime })))
          .filter((x: any) => wdOf29(x.day) >= 0);
        let next29 = a.removeWeekday !== undefined
          ? cur29.filter((x: any) => wdOf29(x.day) !== a.removeWeekday) : [...cur29];
        if (a.addSlot && !next29.some((x: any) => wdOf29(x.day) === a.weekday))
          next29 = [...next29, { day: EN29[a.weekday], time: a.time }];
        if (!next29.length) throw new Error('مش هشيل آخر يوم في مواعيد المجموعة واسيبها من غير ميعاد');
        next29.sort((x: any, y: any) => wdOf29(x.day) - wdOf29(y.day));
        slots29 = { schedules: next29, scheduleDays: next29.map((x: any) => x.day),
          scheduleDayTimes: Object.fromEntries(next29.map((x: any) => [x.day, x.time])),
          ...(next29.length === 1 ? { scheduleTime: next29[0].time } : {}) };
      }
      mustOk(app.updateGroup(a.groupId, { ...(a.groupType ? { type: a.groupType } : {}),
        ...(a.durationMinutes ? { lessonDurationMinutes: a.durationMinutes } : {}),
        ...(a.color ? { color: a.color } : {}),
        ...(a.scheduleRecurrence ? { scheduleRecurrence: a.scheduleRecurrence } : {}),
        ...(slots29 || {}) })); return;
    }
    case 'update_lesson_grades': {
      const le = (app.lessons || []).find((l: any) => l.id === a.lessonId);
      if (!le) throw new Error('lesson gone');
      const perf = { ...(le.report?.studentPerformance || le.studentPerformance || {}) };
      perf[a.studentId] = { ...(perf[a.studentId] || {}),
        ...(a.dictation !== undefined ? { dictationScore: a.dictation } : {}),
        ...(a.exam !== undefined ? { examScore: a.exam } : {}),
        ...(a.homeworkGrade !== undefined ? { homeworkScore: a.homeworkGrade } : {}) };
      // R46: report/portal read report.studentHomeworkDone
      // yes/no/partial — the top-level boolean alone never
      // showed. Write both, preserving the rest of the report.
      const hw46 = a.homeworkDone === true ? 'yes'
        : a.homeworkDone === false ? 'no'
        : a.homeworkDone === 'partial' ? 'partial' : undefined;
      // R47: portal/report read report.studentExamGrade /
      // studentDictationGrade / studentHomeworkGrade — scores
      // written only into (top-level) studentPerformance never
      // showed. Write both shapes, preserving the report.
      const gradeMaps47: any = {
        ...(a.exam !== undefined ? { studentExamGrade:
          { ...(le.report?.studentExamGrade || {}), [a.studentId]: a.exam } } : {}),
        ...(a.dictation !== undefined ? { studentDictationGrade:
          { ...(le.report?.studentDictationGrade || {}), [a.studentId]: a.dictation } } : {}),
        ...(a.homeworkGrade !== undefined ? { studentHomeworkGrade:
          { ...(le.report?.studentHomeworkGrade || {}), [a.studentId]: a.homeworkGrade } } : {}),
      };
      await app.updateLesson(a.lessonId, { studentPerformance: perf,
        ...(Object.keys(gradeMaps47).length ? {
          report: { ...(le.report || {}), studentPerformance: perf, ...gradeMaps47,
            ...(hw46 !== undefined ? { studentHomeworkDone:
              { ...(le.report?.studentHomeworkDone || {}), [a.studentId]: hw46 } } : {}) },
        } : {}),
        ...(hw46 !== undefined ? {
          studentHomeworkDone: { ...(le.studentHomeworkDone || {}), [a.studentId]: a.homeworkDone },
          report: { ...(le.report || {}),
            studentHomeworkDone: { ...(le.report?.studentHomeworkDone || {}), [a.studentId]: hw46 } },
        } : {}) }, le);
      return;
    }
    case 'adjust_finance_balance': {
      const acc = (app.financeAccounts || []).find((x: any) => x.id === a.accountId);
      if (!acc) throw new Error('account gone');
      app.updateFinanceAccount(a.accountId, { currentBalance: a.amount });
      notes.push(`الرصيد كان ${acc.currentBalance ?? acc.balance ?? 0} وبقى ${a.amount}`); return;
    }
    case 'set_accent_preset': app.setAccentColor(a.preset); return;
    default: throw new Error('unknown parity op');
  }
}
export const _parityNorm = norm;
