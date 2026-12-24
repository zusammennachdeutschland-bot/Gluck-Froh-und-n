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
import { updateWorshipSettings, setQuietForMinutes, clearQuiet, getWorshipSettings } from '../services/worship/worshipSettings';
import { refreshWorshipNotifications } from '../services/worship/worshipNotifications';
import { updateHomeworkAssignmentMetadata } from '../shared/homeworkStorageSync';
import { loadRaceStore, saveRaceStore, patchRaceDay, canMarkRacePrayer, cairoDateKey, RACE_PRAYER_INDEX, pushRaceBoardMerged, loadRaceName } from '../services/worship/raceTracker';
import { loadTasbih, saveTasbih, tapTasbih, setTasbihPhrase, setTasbihTarget, resetTasbihRound, TASBIH_PHRASES } from '../services/worship/tasbih';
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

export const PARITY_CATALOG_AR = `صلاحية كاملة زي المعلم نفسه: أي حاجة تانية في البرنامج اعملها بـ app_command{op,...} والـop من: create_homework{groupId أو studentIds,setId من sets,dueDate,title} لواجب أونلاين، extend_homework{assignmentId من homework,newDueDate}، create_set{name,grade,lesson} لمجموعة تعليمية جديدة، create_learning_set{name,type vocab|verbs|grammar|mixed,level A1|A2,words[{german,arabic,article}]}، promote_students{exceptStudentIds اختياري} لترقية كل الطلاب صف، block_date{date,reason} لحظر يوم، update_payment_record{recordId من paymentRecords,amount,date}، delete_payment_record{recordId}، publish_portal_snapshot{studentId أو all true}، prepare_parent_reports{groupId,date}، generate_certificate{studentId,language ar|de|en} لشهادة PDF، bulk_move_students{studentIds,groupId}، englishize_group_names لتحويل أسماء كل المجموعات اللي بالعربي للإنجليزي مرة واحدة (أسماء المجموعات دايمًا إنجليزي)، bulk_delete_students{studentIds}، cascade_delete_group{groupId} لحذف مجموعة بكل حصصها وطلابها، delete_future_group_lessons{groupId,date}، permanent_delete{itemType,itemId من trash} لحذف نهائي من السلة، clear_trash لتفريغ السلة نهائيًا، add_quick_lesson{name,date,time,amount,grade} لحصة سريعة لطالب مش مسجل، convert_quick_lesson{lessonId}، toggle_student_payment{studentId}، update_lesson_payment{lessonId,status paid|unpaid|partial|exempted,amount}، cycle_payment{op paid|not_yet|exempt,studentId,amount} لدفع/تأجيل/إعفاء دورة مستحقة، set_session_anchor{lessonId,sessionNumber} لتصحيح رقم الحصة في الدورة، update_lesson{lessonId,title,durationMinutes,type online|offline}، generate_group_lessons{groupId,weeks} لتوليد حصص المجموعة الجاية، update_finance_transaction{transactionId,amount,note,date,categoryId,accountId}، delete_finance_account{accountId}، update_finance_category{categoryId,name,kind}، delete_finance_category{categoryId}، update_finance_recurring{recurringId,name,amount,frequency,active}، update_finance_installment{installmentId,amount,date,status active|completed|paused}، finance_notifications_read{notificationId اختياري}، delete_finance_notification{notificationId}، update_certificate{certificateId,title}، bulk_certificates{studentIds,title}، set_certificate_name{studentId,name}، update_profile{name,nameAr,nameEn,location,currency,weeklyIncomeGoal,monthlyIncomeGoal}، set_notification_settings{enabled,reminderMinutes,dailySummaryTime,alarmEnabled}، set_inspiration_settings{frequency disabled|daily|before_first_lesson|random_daily,displayMethod notification|in_app|both,source all|favorites_only}، update_inspiration{messageId,text}، delete_inspiration{messageId}، favorite_inspiration{messageId}، restore_inspiration_defaults، set_auto_backup{daily,weekly,monthly,retention}، set_bottom_nav{order أسماء تبويبات,count 4-8}، reset_bottom_nav، set_sidebar_nav{order}، set_worship_settings{adhanEnabled,beforePrayerEnabled,beforePrayerMinutes,azkarEnabled,azkarIntervalMinutes,sahoorEnabled,fullAdhanEnabled,weatherAnimationEnabled,asrMethod shafi|hanafi}، worship_quiet{minutes} لكتم الأذكار مؤقتًا (0 للإلغاء)، hod_add_complaint{name,gradeClass,reason,actionTaken,direction}، hod_update_complaint{complaintId,reason,actionTaken,notes}، hod_delete_complaint{complaintId}، hod_add_action_plan{name,gradeClass,weakness,steps}، hod_update_action_plan{planId,status ACTIVE|RESOLVED,weakness,steps}، hod_delete_action_plan{planId}، hod_add_visit{teacherName,className,date,topic,notes}، hod_update_visit{visitId,topic,notes,progress}، hod_delete_visit{visitId}، hod_add_student{name,gradeClass,gender Boy|Girl}، hod_update_student{hodStudentId,name,gradeClass,status}، hod_delete_student{hodStudentId}، rediscover_peers، clear_sync_history، dismiss_lesson{lessonId}، snooze_alarm{lessonId,minutes}، dismiss_alarm. الحذف النهائي والجماعي والترقية وضّح عواقبهم في الوصف. اللي بره صلاحيتك: مسح كل البيانات، استيراد نسخة من ملف، مستندات الطلاب، إرسال واتساب مباشر — دول المعلم يعملهم بنفسه، قول كده بصراحة وافتح الصفحة المناسبة لو طلب. أفعال كمان: worship_mark{item fajr|dhuhr|asr|maghrib|isha|azkar_morning|azkar_evening|quran|tasbih|kahf|fasting,date اختياري لآخر 8 أيام,state on|off|late} لتعليم صلاة/عبادة، tasbih{tasbihOp tap|phrase|target|reset,phraseId,target 33|100|0,count}، set_school_settings{schoolName,departmentName,academicYear,currentTerm,hodName}، set_parent_template{templateKey homework|attendance|absence|payment|exam|summary,text}، set_payment_destination{field phone|instapay|vodafone|bank|paymentLink|whatsapp,value زي ما قاله بالظبط}، set_zapfast{enabled} لفتح واتساب في ZapFast، set_grain_settings{enabled}، test_grain لاختبار Grain، set_mirror_provider{provider youtube|dailymotion|both}، set_zoom_settings{timezone,includeOffline}، sync_op{syncOp force|hosting|regenerate_pin|unpair|homework_flush,peerId من peers}، update_op{updateOp wifi_only|check_online|cancel_apk|setup_wizard,enabled}، cancel_scheduled_notifications{notificationId اختياري من scheduledNotifications، من غيره الكل}، trigger_inspiration، cleanup_biweekly لتنضيف حصص أسبوعية غلط، update_student_full{studentId,level,parentPhone,certificateName}، update_group_full{groupId,groupType,durationMinutes,color}، update_lesson_grades{lessonId,studentId,dictation,exam,homeworkGrade,homeworkDone}، adjust_finance_balance{accountId,amount} لضبط رصيد حساب، set_accent_preset{preset} للون جاهز بالاسم.`;

const norm = (t: any) => String(t || '').toLowerCase()
  .replace(/[ً-ٰٟ]/g, '').replace(/[أإآ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي').trim();
const arabicDigits = (t: string) => String(t || '').replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
// A number that is a grade / clock / lesson-count in the sentence
// never grounds money: «جريد 9», «الساعة 9», «باقة 4 حصص», «9 الصبح»
// are not amounts, however the model labels them.
const numberOccurrences = (q: string, amount: any) => {
  const n = Number(amount); if (!Number.isFinite(n)) return [];
  const text = norm(arabicDigits(q || '')).replace(/,/g, '');
  const re = new RegExp(`(?<![\\d.-])${String(n).replace('.', '\\.')}([.]0+)?(?![\\d])`, 'g');
  return [...text.matchAll(re)].map(m => ({
    before: text.slice(Math.max(0, (m.index || 0) - 40), m.index || 0),
    after: text.slice((m.index || 0) + m[0].length, (m.index || 0) + m[0].length + 24),
  }));
};
const disqualifiedNumber = (o: { before: string; after: string }) =>
  /(جريد|grade|صف|الصف|الساعه|ساعه|يوم|تاريخ)\s*$/.test(o.before.trimEnd() + ' ')
  || /^\s*(حصص|حصه|دقيقه|دقايق|الصبح|صباحا|مساء|بليل|ونص|وربع|الا\s|طلاب|طالب|ايام|يوم)(?=\s|$|[،,.])/.test(o.after);
export const amountInQuestion = (q: string, amount: any) => {
  if (!q) return true;
  const n = Number(amount); if (!Number.isFinite(n)) return false;
  if (new RegExp(`(?:-|ناقص\\s*)${n}(?![\\d.])`).test(norm(arabicDigits(q)))) return false;
  return numberOccurrences(q, amount).some(o => /^\s*(جنيه|ج\.|egp\b)/.test(o.after) || !disqualifiedNumber(o));
};
/** Price grounding: explicit price phrasing only — «سعر … N»,
 * «N جنيه», «بـN» (not «بـ9 الصبح»), «خليه N»/«من X لـN» when a price
 * word is present. A grade/time/count number never grounds a price. */
export const priceInContext = (question: string, amount: any) => {
  if (!question) return true;
  const n = Number(amount); if (!Number.isFinite(n) || n < 0) return false;
  if (n === 0) return /صفر|مجاني|ببلاش|(?<![\d٠-٩])0(?![\d٠-٩])/.test(arabicDigits(question))
    && /(سعر|باقه|حصه|جنيه|خليه|خليها)/.test(norm(question));
  const q = norm(arabicDigits(question));
  if (new RegExp(`(?:-|ناقص\\s*)${n}(?![\\d.])`).test(q)) return false;
  const priceWord = /(سعر|ثمن|تكلفه|باقه|price)/.test(q);
  return numberOccurrences(question, amount).some(o => {
    if (/^\s*(جنيه|ج\.|egp\b)/.test(o.after)
      && !/(جريد|grade|صف|الساعه|ساعه)\s*$/.test(o.before.trimEnd() + ' ')) return true;
    if (disqualifiedNumber(o)) return false;
    // «بـ150» / «خليه بـ150»: attached بـ, never a clock («بـ9 الصبح»
    // is disqualified above by the daypart after the number).
    if (/(^|\s)بـ\s*$/.test(o.before) || /(^|\s)ب\s*$/.test(o.before.trimEnd() + ' ')) return true;
    // «سعر (باقة/حصة/جروب …) N»: price word shortly before, with no
    // other number and no grade/time/count word in between.
    const priceAt = Math.max(o.before.lastIndexOf('سعر'), o.before.lastIndexOf('ثمن'), o.before.lastIndexOf('تكلفه'));
    if (priceAt >= 0) {
      const between = o.before.slice(priceAt);
      if (!/\d/.test(between.replace(/^(سعر|ثمن|تكلفه)/, ''))
        && !/(^|\s)(جريد|grade|صف|الساعه|ساعه|يوم|تاريخ|كل)(?=\s|$)/.test(between)) return true;
    }
    // «السعر كان 200 خليه 150» / «غير السعر من 200 لـ150»: the new
    // price follows خليه/يبقى/لـ, and a price word anchors the request.
    if (priceWord && /(خليه|خليها|يبقي|يبقى|يصبح|بقي|بقى)\s*(بـ?\s*)?$/.test(o.before.trimEnd() + ' ')) return true;
    if (priceWord && /من\s*-?\d+(?:\.\d+)?\s*(لـ?|الى|إلى)\s*$/.test(o.before.trimEnd() + ' ')) return true;
    return false;
  });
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
  'add_inspiration','backup_now','export_backup','verify_backup','sync_now','fetch_recordings',
  'add_todo','edit_todo','complete_todo','add_task','complete_task','cancel_task',
  'start_lesson_timer','duplicate_set']);
const SAFE_PARITY_OPS = new Set(['worship_mark','tasbih','worship_quiet','set_worship_settings',
  'set_notification_settings','set_inspiration_settings','update_inspiration','favorite_inspiration',
  'trigger_inspiration','set_auto_backup','set_bottom_nav','reset_bottom_nav','set_sidebar_nav',
  'set_school_settings','set_parent_template','set_zapfast','set_grain_settings','test_grain',
  'set_mirror_provider','set_zoom_settings','set_accent_preset','snooze_alarm','dismiss_alarm',
  'rediscover_peers','publish_portal_snapshot','prepare_parent_reports']);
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

export function validateParityAction(a: any, s: any, question = ''): any | null {
  if (!a || a.type !== 'app_command' || !(PARITY_OPS as readonly string[]).includes(a.op)) return null;
  const students = (s.students || []).filter((x: any) => !x.archived);
  const groups = (s.groups || []).filter((x: any) => !x.archived);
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
      if (a.amount !== undefined && !(Number.isFinite(Number(a.amount)) && Number(a.amount) > 0 && priceInContext(question, a.amount))) return null;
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
      out.cycleOp = a.cycleOp || a.status; keep('studentId', 'amount');
      // Pin the amount the executor would use, so the card shows it.
      if (out.amount === undefined && a.cycleOp !== 'exempt' && a.status !== 'exempt'
        && a.cycleOp !== 'not_yet' && a.status !== 'not_yet' && Number(cyc.amountDue) > 0)
        out.amount = Number(cyc.amountDue);
      return out;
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
      if (text(a.cityId, 60)) { out.cityId = text(a.cityId, 60); any = true; }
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
      if (a.date && (!validDate(a.date) || a.date > s.today)) return null;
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
      if (!a.level && !a.parentPhone && !a.certificateName) return null;
      keep('studentId');
      if (a.level) out.level = text(a.level, 20);
      if (a.certificateName) out.certificateName = text(a.certificateName, 80);
      if (a.parentPhone) {
        const digits = String(a.parentPhone).replace(/\D/g, '');
        if (digits.length < 10 || !arabicDigits(question).replace(/\D/g, '').includes(digits.slice(-10))) return null;
        out.parentPhone = digits;
      }
      return out;
    }
    case 'update_group_full':
      if (!has(groups, a.groupId)) return null;
      if (a.groupType && !['online','offline'].includes(a.groupType)) return null;
      if (a.durationMinutes !== undefined && (!Number.isInteger(a.durationMinutes) || a.durationMinutes < 15 || a.durationMinutes > 240)) return null;
      if (a.color && !/^#[0-9a-fA-F]{6}$/.test(a.color)) return null;
      if (!a.groupType && a.durationMinutes === undefined && !a.color) return null;
      keep('groupId', 'groupType', 'durationMinutes', 'color'); return out;
    case 'update_lesson_grades': {
      if (!lessons.some((l: any) => l.id === a.lessonId) || !has(students, a.studentId)) return null;
      const gradeKeys = ['dictation','exam','homeworkGrade'];
      if (!gradeKeys.some(k => a[k] !== undefined) && a.homeworkDone === undefined) return null;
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

/** Card label from data — name / amount / old→new named, never model
 * prose. A dangerous card whose label cannot name its target is
 * dropped by the caller (dangerousCardLabelOk in aiAssistant). */
export function parityLabel(a: any, s: any): string {
  const st = (id: string) => (s.students || []).find((x: any) => x.id === id)?.name || '';
  const gr = (id: string) => (s.groups || []).find((x: any) => x.id === id)?.name || '';
  const grp = (id: string) => (s.groups || []).find((x: any) => x.id === id);
  const stu = (id: string) => (s.students || []).find((x: any) => x.id === id);
  const le = (id: string) => [...(s.upcomingLessons || []), ...(s.recentLessons || [])].find((x: any) => x.id === id);
  const lessonName = (id: string) => { const l = le(id); return l ? `حصة ${l.group || ''} ${l.date || ''} ${l.time || ''}`.trim() : ''; };
  const names = (ids: any) => (Array.isArray(ids) ? ids.map((id: string) => st(id)).filter(Boolean) : []);
  const nameList = (ids: any) => { const ns = names(ids); return ns.length ? `${ns.slice(0, 6).join('، ')}${ns.length > 6 ? ` و${ns.length - 6} كمان` : ''}` : ''; };
  const n = (ids: any) => Array.isArray(ids) ? ids.length : 0;
  const payRec = (s.paymentRecords || []).find((x: any) => x.id === a.recordId);
  const finTx = (s.financeTransactions || []).find((x: any) => x.id === a.transactionId);
  const finAcc = (s.financeAccounts || []).find((x: any) => x.id === a.accountId);
  const finCat = (s.financeCategories || []).find((x: any) => x.id === a.categoryId);
  const finRec = (s.financeRecurring || []).find((x: any) => x.id === a.recurringId);
  const finInst = (s.financeInstallments || []).find((x: any) => x.id === a.installmentId);
  const cert = (s.certificates || []).find((x: any) => x.id === a.certificateId);
  const hw = (s.homework || []).find((x: any) => x.id === a.assignmentId);
  const hodC = (s.hodRecords?.complaints || []).find((x: any) => x.id === a.complaintId);
  const hodP = (s.hodRecords?.actionPlans || []).find((x: any) => x.id === a.planId);
  const hodV = (s.hodRecords?.visits || []).find((x: any) => x.id === a.visitId);
  const hodS = (s.hodRecords?.students || []).find((x: any) => x.id === a.hodStudentId);
  const insp = (s.inspirationMessages || []).find((x: any) => x.id === a.messageId);
  const peer = (s.peers || []).find((x: any) => x.id === a.peerId);
  const sched = (s.scheduledNotifications || []).find((x: any) => x.id === a.notificationId);
  const trashItem = (s.trash || []).find((x: any) => x.itemId === a.itemId);
  const cyc = (s.dueCyclesDetail || []).find((x: any) => x.studentId === a.studentId);
  const oldNew = (label: string, oldV: any, newV: any) =>
    newV !== undefined && newV !== null && newV !== '' ? `${label}: ${oldV ?? 'مش مسجل'} ← ${newV}` : '';
  const bits = (...xs: any[]) => xs.filter(Boolean).join('، ');
  const FREQ: any = { daily: 'كل يوم', weekly: 'كل أسبوع', monthly: 'كل شهر', yearly: 'كل سنة' };
  const L: Record<string, string> = {
    create_homework: `إنشاء واجب أونلاين من مجموعة ${(s.sets || []).find((x: any) => x.id === a.setId)?.name || ''}${a.groupId ? ' لمجموعة ' + gr(a.groupId) : ` لـ${nameList(a.studentIds) || n(a.studentIds) + ' طالب'}`}${a.title ? ' — ' + a.title : ''}${a.dueDate ? ' — التسليم ' + a.dueDate : ''}`,
    extend_homework: `تمديد واجب «${hw?.title || ''}»${hw?.group ? ' لمجموعة ' + hw.group : ''}: التسليم ${hw?.dueDate || 'مش مسجل'} ← ${a.newDueDate}`,
    create_set: `إنشاء مجموعة تعليمية ${a.name}${a.lesson ? ' — درس ' + a.lesson : ''}${a.grade ? ' — ' + a.grade : ''}`,
    create_learning_set: `إنشاء مجموعة تعليمية ${a.name} (${(a.words || []).length} كلمة${(a.words || []).length ? ': ' + a.words.slice(0, 5).map((w: any) => w.german).join('، ') : ''})`,
    promote_students: (() => { const live = (s.students || []).filter((x: any) => !x.archived && !(a.exceptStudentIds || []).includes(x.id));
      return `ترقية ${live.length} طالب صف لفوق: ${live.slice(0, 6).map((x: any) => `${x.name} (${x.grade || '؟'} ← الصف اللي بعده)`).join('، ')}${live.length > 6 ? ` و${live.length - 6} كمان` : ''}${a.exceptStudentIds?.length ? ` — مستثنى: ${nameList(a.exceptStudentIds)}` : ''}`; })(),
    block_date: `حظر يوم ${a.date}${a.reason ? ' — ' + a.reason : ''} (حصص اليوم ده هتتأثر)`,
    update_payment_record: `تعديل سجل دفع ${payRec?.student || ''}${payRec?.group ? ' (' + payRec.group + ')' : ''} — ${bits(
      a.amount !== undefined && `المبلغ المدفوع: ${payRec?.paid ?? 'مش مسجل'} ← ${a.amount} جنيه`,
      a.date && `التاريخ: ${payRec?.date || 'مش مسجل'} ← ${a.date}`)}`,
    delete_payment_record: `حذف سجل دفع ${payRec?.student || ''}${payRec?.group ? ' (' + payRec.group + ')' : ''} — المدفوع ${payRec?.paid ?? '؟'} من ${payRec?.due ?? '؟'} جنيه${payRec?.date ? ' بتاريخ ' + payRec.date : ''} (حصصه هترجع غير مدفوعة)`,
    publish_portal_snapshot: a.all ? `نشر بيانات البوابة لكل الطلاب (${(s.students || []).filter((x: any) => !x.archived).length} طالب)` : `نشر بيانات بوابة ${st(a.studentId)}`,
    prepare_parent_reports: `تجهيز تقارير أولياء الأمور${a.groupId ? ' لمجموعة ' + gr(a.groupId) : ''}${a.date ? ' — ' + a.date : ''}`,
    generate_certificate: `إصدار شهادة PDF لـ${st(a.studentId)}${a.language ? ' (' + a.language + ')' : ''}`,
    bulk_move_students: `نقل ${nameList(a.studentIds)} ← مجموعة ${gr(a.groupId)}`,
    englishize_group_names: (() => {
      const live = (s.groups || []).filter((g: any) => !g.archived);
      const { changes } = englishizeGroupNames(live, (s.students || []).filter((st: any) => !st.archived));
      if (!changes.length) return 'تحويل أسماء المجموعات للإنجليزي (مفيش أسماء عربية أصلًا — كلها إنجليزي)';
      const examples = changes.slice(0, 6).map((c: any) => `${c.from} ← ${c.to}`);
      return `تحويل أسماء ${changes.length} مجموعة من العربي للإنجليزي: ${examples.join('، ')}${changes.length > 6 ? ` و${changes.length - 6} كمان` : ''}`;
    })(),
    bulk_delete_students: `حذف ${nameList(a.studentIds)} (يروحوا السلة وتقدر تسترجعهم)`,
    cascade_delete_group: (() => { const g = grp(a.groupId);
      const members = (s.students || []).filter((x: any) => !x.archived && x.group === g?.name);
      const upcoming = (s.upcomingLessons || []).filter((x: any) => x.groupId === a.groupId && x.status !== 'cancelled');
      return `حذف مجموعة ${gr(a.groupId)} بكل حصصها وطلابها نهائيًا من مكانها — ${members.length} طالب${members.length ? ` (${members.slice(0, 6).map((x: any) => x.name).join('، ')})` : ''} و${upcoming.length} حصة جاية`; })(),
    delete_future_group_lessons: (() => { const upcoming = (s.upcomingLessons || []).filter((x: any) => x.groupId === a.groupId && x.date >= a.date && x.status !== 'cancelled');
      return `حذف حصص مجموعة ${gr(a.groupId)} من ${a.date} وطالع — ${upcoming.length} حصة باينة في الجدول هتتحذف`; })(),
    permanent_delete: `حذف نهائي من السلة: ${trashItem?.name || ''} (مش هيرجع)`,
    clear_trash: `تفريغ السلة نهائيًا — ${(s.trash || []).length} عنصر مش هيرجعوا: ${(s.trash || []).slice(0, 6).map((x: any) => x.name).join('، ')}${(s.trash || []).length > 6 ? '…' : ''}`,
    add_quick_lesson: `حصة سريعة لـ${a.name} — ${a.date} ${a.time}${a.amount ? ' — ' + a.amount + ' جنيه' : ' — من غير مبلغ (المستحق صفر)'}`,
    convert_quick_lesson: `تحويل ${lessonName(a.lessonId)} لطالب مسجل`,
    toggle_student_payment: `تبديل حالة دفع ${st(a.studentId)}${cyc ? ` — المستحق ${cyc.amountDue} جنيه` : ''} (مدفوع ↔ غير مدفوع)`,
    update_lesson_payment: (() => { const l = le(a.lessonId);
      return `حالة دفع ${lessonName(a.lessonId)}: ${l?.payment || 'مش مسجلة'} ← ${a.status}${a.amount !== undefined ? ` — المبلغ ${a.amount} جنيه` : l?.amountDue ? ` — المستحق ${l.amountDue} جنيه` : ''}`; })(),
    cycle_payment: `${a.cycleOp === 'paid' ? 'تسجيل دفع دورة' : a.cycleOp === 'exempt' ? 'إعفاء دورة' : 'تأجيل دورة'} ${st(a.studentId)}${cyc?.group ? ' (' + cyc.group + ')' : ''}${a.amount !== undefined ? ' — ' + a.amount + ' جنيه' : cyc ? ` — المستحق ${cyc.amountDue} جنيه` : ''}`,
    set_session_anchor: (() => { const l = le(a.lessonId);
      return `تصحيح رقم ${lessonName(a.lessonId)} في الدورة: ${l?.session ?? 'مش مسجل'} ← ${a.sessionNumber}`; })(),
    update_lesson: `تعديل ${lessonName(a.lessonId)} — ${bits(
      oldNew('العنوان', le(a.lessonId)?.title || le(a.lessonId)?.group, a.title),
      a.durationMinutes !== undefined && `المدة: ${le(a.lessonId)?.duration ?? 'مش مسجلة'} ← ${a.durationMinutes} دقيقة`,
      oldNew('النوع', le(a.lessonId)?.type, a.lessonType))}`,
    generate_group_lessons: `توليد حصص مجموعة ${gr(a.groupId)} الجاية — ${a.weeks || 52} أسبوع`,
    update_finance_transaction: `تعديل معاملة مالية ${finTx ? `${finTx.type === 'income' ? 'دخل' : 'مصروف'} ${finTx.amount} جنيه ${finTx.date}${finTx.note ? ' (' + finTx.note + ')' : ''}${finTx.account ? ' حساب ' + finTx.account : ''}` : ''} — ${bits(
      a.amount !== undefined && `المبلغ: ${finTx?.amount ?? 'مش مسجل'} ← ${a.amount} جنيه`,
      a.date && `التاريخ: ${finTx?.date || 'مش مسجل'} ← ${a.date}`,
      a.note && `الملحوظة ← ${a.note}`,
      a.categoryId && `التصنيف ← ${(s.financeCategories || []).find((x: any) => x.id === a.categoryId)?.name || ''}`,
      a.accountId && `الحساب ← ${(s.financeAccounts || []).find((x: any) => x.id === a.accountId)?.name || ''}`)}`,
    delete_finance_account: `حذف حساب مالي ${finAcc?.name || ''} — رصيده ${finAcc?.balance ?? '؟'} جنيه`,
    update_finance_category: `تعديل تصنيف مالي ${finCat?.name || ''} — ${bits(
      oldNew('الاسم', finCat?.name, a.name),
      oldNew('النوع', finCat?.type === 'income' ? 'دخل' : finCat?.type === 'expense' ? 'مصروف' : finCat?.type,
        a.kind === 'income' ? 'دخل' : a.kind === 'expense' ? 'مصروف' : a.kind))}`,
    delete_finance_category: `حذف تصنيف مالي ${finCat?.name || ''}${finCat?.type ? ' (' + (finCat.type === 'income' ? 'دخل' : 'مصروف') + ')' : ''}`,
    update_finance_recurring: `تعديل معاملة متكررة ${finRec?.name || ''} — ${bits(
      oldNew('الاسم', finRec?.name, a.name),
      a.amount !== undefined && `المبلغ: ${finRec?.amount ?? 'مش مسجل'} ← ${a.amount} جنيه`,
      a.frequency && `التكرار: ${FREQ[finRec?.frequency] || finRec?.frequency || 'مش مسجل'} ← ${FREQ[a.frequency] || a.frequency}`,
      a.active !== undefined && `الحالة ← ${a.active ? 'شغالة' : 'موقوفة'}`)}`,
    update_finance_installment: `تعديل قسط ${finInst?.name || ''} — ${bits(
      a.amount !== undefined && `قيمة القسط: ${finInst?.amount ?? 'مش مسجلة'} ← ${a.amount} جنيه`,
      a.date && `الميعاد: ${finInst?.dueDate || 'مش مسجل'} ← ${a.date}`,
      oldNew('الحالة', finInst?.status, a.status),
      finInst?.remaining !== undefined && `المتبقي ${finInst.remaining} جنيه`)}`,
    finance_notifications_read: a.notificationId
      ? `تعليم إشعار مالي كمقروء: ${(s.financeNotifications || []).find((x: any) => x.id === a.notificationId)?.title || ''}`
      : `تعليم كل إشعارات المالية كمقروءة (${(s.financeNotifications || []).filter((x: any) => !x.read).length} إشعار)`,
    delete_finance_notification: `حذف إشعار مالي: ${(s.financeNotifications || []).find((x: any) => x.id === a.notificationId)?.title || ''}`,
    update_certificate: `تعديل شهادة ${cert?.student || ''}: العنوان ${cert?.title || 'مش مسجل'} ← ${a.title}`,
    bulk_certificates: `إصدار شهادات «${a.title}» لـ${nameList(a.studentIds)}`,
    set_certificate_name: `اسم شهادة ${st(a.studentId)}: ${stu(a.studentId)?.certificateName || st(a.studentId)} ← ${a.name}`,
    update_profile: `تعديل الملف الشخصي — ${bits(
      oldNew('الاسم', s.settingsSummary?.profileName, a.name || a.nameAr),
      oldNew('الاسم بالإنجليزي', undefined, a.nameEn),
      oldNew('المكان', undefined, a.location),
      oldNew('العملة', s.settingsSummary?.currency, a.currency),
      a.weeklyIncomeGoal !== undefined && `هدف الدخل الأسبوعي: ${s.settingsSummary?.weeklyIncomeGoal ?? 'مش مسجل'} ← ${a.weeklyIncomeGoal} جنيه`,
      a.monthlyIncomeGoal !== undefined && `هدف الدخل الشهري: ${s.settingsSummary?.monthlyIncomeGoal ?? 'مش مسجل'} ← ${a.monthlyIncomeGoal} جنيه`)}`,
    set_notification_settings: `تعديل إعدادات الإشعارات — ${bits(
      a.enabled !== undefined && `الإشعارات ← ${a.enabled ? 'شغالة' : 'مقفولة'}`,
      a.reminderMinutes !== undefined && `التذكير قبل الحصة: ${s.settingsSummary?.reminderMinutes ?? 'مش مسجل'} ← ${a.reminderMinutes} دقيقة`,
      oldNew('ملخص اليوم', s.settingsSummary?.dailySummaryTime, a.dailySummaryTime),
      a.alarmEnabled !== undefined && `المنبه ← ${a.alarmEnabled ? 'شغال' : 'مقفول'}`,
      a.category && a.categoryEnabled !== undefined && `${a.category} ← ${a.categoryEnabled ? 'شغال' : 'مقفول'}`,
      oldNew('نغمة المنبه', s.settingsSummary?.alarmTone, a.alarmTone))}`,
    set_inspiration_settings: `تعديل إعدادات الإلهام — ${bits(oldNew('التكرار', s.settingsSummary?.inspiration?.frequency, a.frequency),
      oldNew('العرض', s.settingsSummary?.inspiration?.displayMethod, a.displayMethod),
      oldNew('المصدر', s.settingsSummary?.inspiration?.source, a.source))}`,
    update_inspiration: `تعديل رسالة إلهام: «${insp?.text || ''}» ← «${a.text}»`,
    delete_inspiration: `حذف رسالة إلهام: «${insp?.text || ''}»`,
    favorite_inspiration: `تبديل مفضلة رسالة إلهام: «${insp?.text || ''}»`,
    restore_inspiration_defaults: `استرجاع رسائل الإلهام الافتراضية (${(s.inspirationMessages || []).length} رسالة حالية هتتستبدل)`,
    set_auto_backup: `تعديل النسخ الاحتياطي التلقائي — ${bits(
      a.daily !== undefined && `يومي ← ${a.daily ? 'شغال' : 'مقفول'}`,
      a.weekly !== undefined && `أسبوعي ← ${a.weekly ? 'شغال' : 'مقفول'}`,
      a.monthly !== undefined && `شهري ← ${a.monthly ? 'شغال' : 'مقفول'}`,
      a.retention !== undefined && `الاحتفاظ بـ${a.retention} نسخة`)}`,
    set_bottom_nav: `تعديل الشريط السفلي — ${bits(a.order?.length && `الترتيب ← ${a.order.join('، ')}`,
      a.count !== undefined && `عدد التبويبات: ${s.settingsSummary?.bottomNavTabCount ?? 'مش مسجل'} ← ${a.count}`)}`,
    reset_bottom_nav: 'استرجاع ترتيب الشريط السفلي الافتراضي (الترتيب الحالي هيتستبدل)',
    set_sidebar_nav: `تعديل ترتيب القائمة الجانبية ← ${(a.order || []).join('، ')}`,
    set_worship_settings: `تعديل إعدادات العبادة — ${Object.entries(a).filter(([k]) => !['type', 'op', 'label'].includes(k))
      .map(([k, v]) => `${k} ← ${v}`).join('، ')}`,
    worship_quiet: a.minutes ? `كتم الأذكار ${a.minutes} دقيقة` : 'إلغاء كتم الأذكار',
    hod_add_complaint: `شكوى إشراف: ${a.name}${a.gradeClass ? ' (' + a.gradeClass + ')' : ''} — ${a.reason}`,
    hod_update_complaint: `تعديل شكوى إشراف ${hodC?.name || ''}${hodC?.gradeClass ? ' (' + hodC.gradeClass + ')' : ''} — ${bits(
      a.reason && `السبب: ${hodC?.reason || 'مش مسجل'} ← ${a.reason}`,
      a.actionTaken && `الإجراء ← ${a.actionTaken}`, a.notes && `ملحوظات ← ${a.notes}`)}`,
    hod_delete_complaint: `حذف شكوى إشراف ${hodC?.name || ''}${hodC?.gradeClass ? ' (' + hodC.gradeClass + ')' : ''}${hodC?.reason ? ' — ' + hodC.reason : ''}`,
    hod_add_action_plan: `خطة عمل إشراف: ${a.name}${a.gradeClass ? ' (' + a.gradeClass + ')' : ''}${a.weakness ? ' — ' + a.weakness : ''}`,
    hod_update_action_plan: `تعديل خطة عمل إشراف ${hodP?.name || ''} — ${bits(
      oldNew('الحالة', hodP?.status, a.status), a.weakness && `نقطة ضعف ← ${a.weakness}`, a.steps && `خطوات ← ${a.steps}`)}`,
    hod_delete_action_plan: `حذف خطة عمل إشراف ${hodP?.name || ''}${hodP?.gradeClass ? ' (' + hodP.gradeClass + ')' : ''}`,
    hod_add_visit: `زيارة إشراف: ${a.teacherName} — ${a.className}${a.date ? ' — ' + a.date : ''}${a.topic ? ' — ' + a.topic : ''}`,
    hod_update_visit: `تعديل زيارة إشراف ${hodV?.teacher || ''} — ${hodV?.className || ''}${hodV?.date ? ' (' + hodV.date + ')' : ''} — ${bits(
      a.topic && `الموضوع ← ${a.topic}`, a.notes && `ملحوظات ← ${a.notes}`, a.progress && `التقدم ← ${a.progress}`)}`,
    hod_delete_visit: `حذف زيارة إشراف ${hodV?.teacher || ''} — ${hodV?.className || ''}${hodV?.date ? ' (' + hodV.date + ')' : ''}`,
    hod_add_student: `طالب إشراف: ${a.name}${a.gradeClass ? ' (' + a.gradeClass + ')' : ''}`,
    hod_update_student: `تعديل طالب إشراف ${hodS?.name || ''} — ${bits(
      oldNew('الاسم', hodS?.name, a.name), oldNew('الفصل', hodS?.gradeClass, a.gradeClass),
      oldNew('الحالة', hodS?.status, a.status))}`,
    hod_delete_student: `حذف طالب إشراف ${hodS?.name || ''}${hodS?.gradeClass ? ' (' + hodS.gradeClass + ')' : ''}`,
    rediscover_peers: `إعادة اكتشاف الأجهزة المقترنة (${(s.peers || []).length} جهاز معروف)`,
    clear_sync_history: 'مسح سجل المزامنة كله (مش هيأثر على البيانات نفسها)',
    dismiss_lesson: `إخفاء ${lessonName(a.lessonId)} من الرئيسية`,
    snooze_alarm: `تأجيل منبه ${lessonName(a.lessonId) || 'الحصة'} ${a.minutes || 5} دقايق`,
    dismiss_alarm: 'إيقاف منبه الحصة الشغال دلوقتي',
    worship_mark: `تعليم عبادة: ${a.item}${a.date ? ' — ' + a.date : ''}${a.state ? ' ← ' + a.state : ''}`,
    tasbih: `التسبيح — ${a.tasbihOp}${a.count ? ' ×' + a.count : ''}${a.target !== undefined ? ' هدف ' + a.target : ''}`,
    set_school_settings: `تعديل إعدادات المدرسة — ${bits(
      oldNew('المدرسة', s.settingsSummary?.school?.schoolName, a.schoolName),
      oldNew('القسم', s.settingsSummary?.school?.departmentName, a.departmentName),
      oldNew('السنة', s.settingsSummary?.school?.academicYear, a.academicYear),
      oldNew('الترم', s.settingsSummary?.school?.currentTerm, a.currentTerm),
      oldNew('المشرف', s.settingsSummary?.school?.hodName, a.hodName))}`,
    set_parent_template: `تعديل قالب رسالة ولي أمر (${a.templateKey}) ← «${String(a.text || '').slice(0, 120)}»`,
    set_payment_destination: `تغيير وسيلة استلام الدفع (${{ phone: 'رقم التليفون', instapay: 'إنستاباي', vodafone: 'فودافون كاش', bank: 'الحساب البنكي', paymentLink: 'رابط الدفع', whatsapp: 'رقم واتساب' }[a.field as string] || a.field}) ← ${a.value}`,
    set_zapfast: a.enabled ? 'فتح واتساب في ZapFast' : 'إيقاف فتح واتساب في ZapFast',
    set_grain_settings: a.enabled ? 'تشغيل تكامل Grain' : 'إيقاف تكامل Grain',
    test_grain: 'اختبار اتصال Grain',
    set_mirror_provider: `مزود مرآة التسجيلات ← ${a.provider}`,
    set_zoom_settings: `تعديل إعدادات Zoom والتقويم — ${bits(oldNew('المنطقة الزمنية', undefined, a.timezone),
      a.includeOffline !== undefined && `الحصص الحضورية في التقويم ← ${a.includeOffline ? 'تتضاف' : 'متتضافش'}`)}`,
    sync_op: ({ force: `مزامنة فورية مع جهاز ${peer?.name || ''}`,
      hosting: 'بدء استضافة المزامنة على الجهاز ده',
      regenerate_pin: 'تجديد كود الاقتران (الكود القديم هيقف)',
      unpair: `إلغاء اقتران جهاز ${peer?.name || ''} (المزامنة معاه هتقف)`,
      homework_flush: 'دفع مزامنة الواجب السحابية دلوقتي' } as any)[a.syncOp] || 'عملية مزامنة',
    update_op: ({ wifi_only: `تحديث البرنامج على الواي فاي بس ← ${a.enabled ? 'شغال' : 'مقفول'}`,
      check_online: 'فحص تحديث البرنامج أونلاين دلوقتي',
      cancel_apk: 'إلغاء تحميل تحديث APK الشغال دلوقتي',
      setup_wizard: 'فتح معالج الإعداد من الأول' } as any)[a.updateOp] || 'عملية تحديث البرنامج',
    cancel_scheduled_notifications: a.notificationId !== undefined
      ? `إلغاء تنبيه مجدول: ${sched?.title || ''}${sched?.at ? ' — ' + sched.at : ''}`
      : `إلغاء كل التنبيهات المجدولة (${(s.scheduledNotifications || []).length} تنبيه)`,
    trigger_inspiration: 'إظهار رسالة إلهام دلوقتي',
    cleanup_biweekly: 'تنضيف حصص أسبوعية غلط (هيتحذف اللي مش صالح بس)',
    update_student_full: `تعديل طالب ${st(a.studentId)} — ${bits(
      oldNew('المستوى', stu(a.studentId)?.level, a.level),
      oldNew('اسم الشهادة', stu(a.studentId)?.certificateName || st(a.studentId), a.certificateName),
      a.parentPhone && `رقم ولي الأمر ← بينتهي بـ${String(a.parentPhone).replace(/\D/g, '').slice(-2)}`)}`,
    update_group_full: `تعديل مجموعة ${gr(a.groupId)} — ${bits(
      oldNew('النوع', grp(a.groupId)?.type, a.groupType),
      a.durationMinutes !== undefined && `مدة الحصة: ${grp(a.groupId)?.durationMinutes ?? 'مش مسجلة'} ← ${a.durationMinutes} دقيقة`,
      oldNew('اللون', grp(a.groupId)?.color, a.color))}`,
    update_lesson_grades: `درجات ${lessonName(a.lessonId)} لـ${st(a.studentId)} — ${bits(
      a.dictation !== undefined && `إملاء ← ${a.dictation}`,
      a.exam !== undefined && `امتحان ← ${a.exam}`,
      a.homeworkGrade !== undefined && `درجة الواجب ← ${a.homeworkGrade}`,
      a.homeworkDone !== undefined && `الواجب ← ${a.homeworkDone ? 'اتعمل' : 'ما اتعملش'}`)}`,
    adjust_finance_balance: `ضبط رصيد حساب ${finAcc?.name || ''}: ${finAcc?.balance ?? 'مش مسجل'} ← ${a.amount} جنيه`,
    set_accent_preset: `لون البرنامج ← ${a.preset}`,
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
        g && !g.deleted && !g.archived && g.status !== 'archived');
      const { changes } = englishizeGroupNames(live,
        (app.students || []).filter((st: any) => st && !st.deleted));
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
      if (!(app.groups || []).some((g: any) => g.id === a.groupId && !g.deleted)) throw new Error('المجموعة دي مش موجودة دلوقتي');
      mustOk(await app.moveStudentsBulk(a.studentIds, a.groupId)); return;
    }
    case 'bulk_delete_students': {
      const live = (a.studentIds || []).filter((id: string) =>
        (app.students || []).some((x: any) => x.id === id && !x.deleted));
      if (live.length !== (a.studentIds || []).length) throw new Error('فيه طالب من دول مش موجود دلوقتي — ما اتحذفش حد');
      await app.deleteStudentsBulk(a.studentIds); return;
    }
    case 'cascade_delete_group': {
      const g = (app.groups || []).find((x: any) => x.id === a.groupId && !x.deleted);
      if (!g) throw new Error('المجموعة دي مش موجودة دلوقتي — ما اتحذفش حاجة');
      // Awaited: the success summary must never precede completion
      // (cascade is async; a rejection must surface as failure).
      await app.cascadeDeleteGroup(a.groupId);
      notes.push(`اتحذفت مجموعة ${g.name} بكل حصصها وطلابها`);
      return;
    }
    case 'delete_future_group_lessons': {
      if (!(app.groups || []).some((g: any) => g.id === a.groupId && !g.deleted)) throw new Error('المجموعة دي مش موجودة دلوقتي');
      const removed = await app.deleteFutureGroupLessons(a.groupId, a.date);
      notes.push(`اتحذف ${Array.isArray(removed) ? removed.length : 0} حصة جاية`);
      return;
    }
    case 'permanent_delete': {
      const trash = app.recentlyDeleted || {};
      const bucket = trash[{ student: 'students', group: 'groups', lesson: 'lessons', payment: 'payments', set: 'sets' }[a.itemType as string] || ''];
      if (Array.isArray(bucket) && !bucket.some((x: any) => (x.item?.id || x.id) === a.itemId))
        throw new Error('العنصر ده مش في السلة دلوقتي — ما اتحذفش حاجة');
      await app.permanentlyDeleteItem(a.itemType, a.itemId); return;
    }
    case 'clear_trash': await app.clearRecentlyDeleted(); return;
    case 'add_quick_lesson': {
      const created = await app.addQuickLesson({ studentName: a.name, date: a.date, time: a.time, type: 'online', grade: a.grade,
        amountDue: a.amount || 0, amountPaid: 0, paymentStatus: a.amount ? 'pending' : undefined,
        durationMinutes: 60, status: 'scheduled', title: `⚡ Quick Lesson: ${a.name}` });
      if (created === false) throw new Error('الحصة السريعة ما اتسجلتش');
      if (!a.amount) notes.push('الحصة السريعة اتسجلت من غير مبلغ — عدّله من الحصة لو فيه سعر');
      return;
    }
    case 'convert_quick_lesson': {
      const st = app.convertQuickLessonToStudent(a.lessonId);
      if (!st) throw new Error('الحصة دي مش حصة سريعة أو اتحولت قبل كده');
      notes.push(`بقى طالب مسجل: ${st.name}`); return;
    }
    case 'toggle_student_payment': {
      if (!(app.students || []).some((x: any) => x.id === a.studentId && !x.deleted)) throw new Error('الطالب ده مش موجود دلوقتي');
      await app.toggleStudentPaymentStatus(a.studentId); return;
    }
    case 'update_lesson_payment': {
      if (!(app.lessons || []).some((l: any) => l.id === a.lessonId && !l.deleted)) throw new Error('الحصة دي مش موجودة دلوقتي');
      await app.updateLessonPaymentStatus(a.lessonId, a.status, a.amount); return;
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
      } else if (a.cycleOp === 'exempt') await app.exemptCyclePayment(base);
      else await app.markCyclePaymentNotYet({ ...base, amountDue: cyc.amountDue });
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
      if (!g) throw new Error('group gone');
      const days = g.scheduleDays || [];
      await app.generateGroupScheduleLessons(g.id, days, g.scheduleTime, a.weeks || 52, g.scheduleDayTimes, g);
      return;
    }
    case 'update_finance_transaction':
      if (!(app.financeTransactions || []).some((x: any) => x.id === a.transactionId && !x.deleted)) throw new Error('المعاملة دي مش موجودة دلوقتي');
      await app.updateFinanceTransaction(a.transactionId, { ...(a.amount !== undefined ? { amount: a.amount } : {}),
        ...(a.note ? { note: a.note } : {}), ...(a.date ? { date: a.date } : {}),
        ...(a.categoryId ? { categoryId: a.categoryId } : {}), ...(a.accountId ? { accountId: a.accountId } : {}) });
      return;
    case 'delete_finance_account': {
      const acc = (app.financeAccounts || []).find((x: any) => x.id === a.accountId);
      if (acc && Math.abs(Number(acc.currentBalance ?? acc.balance ?? 0)) > 0)
        notes.push(`الحساب كان فيه رصيد ${acc.currentBalance ?? acc.balance} — اتحذف زي ما طلبت`);
      if (!acc) throw new Error('الحساب ده مش موجود دلوقتي');
      await app.deleteFinanceAccount(a.accountId); return;
    }
    case 'update_finance_category':
      if (!(app.financeCategories || []).some((x: any) => x.id === a.categoryId && !x.deleted)) throw new Error('التصنيف ده مش موجود دلوقتي');
      await app.updateFinanceCategory(a.categoryId, { ...(a.name ? { name: a.name } : {}), ...(a.kind ? { type: a.kind } : {}) }); return;
    case 'delete_finance_category':
      if (!(app.financeCategories || []).some((x: any) => x.id === a.categoryId && !x.deleted)) throw new Error('التصنيف ده مش موجود دلوقتي');
      await app.deleteFinanceCategory(a.categoryId); return;
    case 'update_finance_recurring':
      if (!(app.financeRecurring || []).some((x: any) => x.id === a.recurringId && !x.deleted)) throw new Error('المعاملة المتكررة دي مش موجودة دلوقتي');
      await app.updateFinanceRecurring(a.recurringId, { ...(a.name ? { name: a.name } : {}),
        ...(a.amount !== undefined ? { amount: a.amount } : {}),
        ...(a.frequency ? { frequency: a.frequency } : {}),
        ...(a.active !== undefined ? { isActive: a.active } : {}) }); return;
    case 'update_finance_installment':
      if (!(app.financeInstallments || []).some((x: any) => x.id === a.installmentId && !x.deleted)) throw new Error('القسط ده مش موجود دلوقتي');
      await app.updateFinanceInstallment(a.installmentId, { ...(a.amount !== undefined ? { installmentAmount: a.amount } : {}),
        ...(a.date ? { nextDueDate: a.date } : {}), ...(a.status ? { status: a.status } : {}) }); return;
    case 'finance_notifications_read':
      if (a.notificationId) app.markFinanceNotificationAsRead(a.notificationId);
      else app.markAllFinanceNotificationsAsRead(); return;
    case 'delete_finance_notification': app.deleteFinanceNotification(a.notificationId); return;
    case 'update_certificate':
      if (!(app.certificates || []).some((x: any) => x.id === a.certificateId && !x.deleted)) throw new Error('الشهادة دي مش موجودة دلوقتي');
      await app.updateCertificate(a.certificateId, { title: a.title }); return;
    case 'bulk_certificates': {
      const certs = a.studentIds.map((id: string) => {
        const st = (app.students || []).find((x: any) => x.id === id);
        return { studentId: id, studentName: st?.name || '', recipientName: st?.certificateName || st?.nameEn || st?.name || '',
          groupId: st?.groupId, certificateType: 'achievement', language: 'ar', template: 'classic',
          title: a.title, description: a.title, issueDate: today };
      });
      if (certs.some((c: any) => !c.studentName)) throw new Error('فيه طالب من دول مش موجود دلوقتي — ما اتعملتش شهادات');
      const made = await app.addCertificatesBulk(certs);
      if (Array.isArray(made) && made.length !== certs.length) throw new Error('الشهادات ما اتعملتش كلها');
      return;
    }
    case 'set_certificate_name':
      if (!(app.students || []).some((x: any) => x.id === a.studentId && !x.deleted)) throw new Error('الطالب ده مش موجود دلوقتي');
      await app.updateStudentCertificateName(a.studentId, a.name); return;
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
    case 'update_inspiration': app.updateInspirationMessage(a.messageId, a.text); return;
    case 'delete_inspiration': app.deleteInspirationMessage(a.messageId); return;
    case 'favorite_inspiration': app.toggleFavoriteInspirationMessage(a.messageId); return;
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
      app.setHodComplaints((prev: any[]) => { const next = prev.map((c: any) => c.id === a.complaintId
        ? { ...c, ...(a.reason ? { reason: a.reason } : {}), ...(a.actionTaken ? { actionTaken: a.actionTaken } : {}), ...(a.notes ? { notes: a.notes } : {}) } : c);
        mirrorHod(app, 'complaints', next); return next; }); return;
    case 'hod_delete_complaint':
      app.setHodComplaints((prev: any[]) => { const next = prev.filter((c: any) => c.id !== a.complaintId);
        mirrorHod(app, 'complaints', next); return next; }); return;
    case 'hod_add_action_plan':
      app.setHodActionPlans((prev: any[]) => { const next = [{ id: uid('plan'), studentId: '', studentNameAr: a.name, studentNameEn: '',
        gradeClass: a.gradeClass || '', teacherId: '', teacherName: app.profile?.displayNameAr || app.profile?.displayName || '',
        weaknessAreas: a.weakness ? [a.weakness] : [], actionSteps: a.steps ? [a.steps] : [],
        startDate: today, term: '', status: 'ACTIVE', weeklyLogs: [{ weekNumber: 1, logDate: today, progress: 'تحسن تدريجي بسيط', notes: '' }] }, ...prev]; mirrorHod(app, 'actionPlans', next); return next; }); return;
    case 'hod_update_action_plan':
      app.setHodActionPlans((prev: any[]) => { const next = prev.map((p: any) => p.id === a.planId
        ? { ...p, ...(a.status ? { status: a.status } : {}),
            ...(a.weakness ? { weaknessAreas: [...(p.weaknessAreas || []), a.weakness] } : {}),
            ...(a.steps ? { actionSteps: [...(p.actionSteps || []), a.steps] } : {}) } : p);
        mirrorHod(app, 'actionPlans', next); return next; }); return;
    case 'hod_delete_action_plan':
      app.setHodActionPlans((prev: any[]) => { const next = prev.filter((p: any) => p.id !== a.planId);
        mirrorHod(app, 'actionPlans', next); return next; }); return;
    case 'hod_add_visit':
      app.setHodVisits((prev: any[]) => [{ id: uid('visit'), teacherId: '', teacherName: a.teacherName,
        className: a.className, term: '', visitedDate: a.date || today,
        ...(a.topic ? { lessonTopic: a.topic } : {}), ...(a.notes ? { consolidatedNotes: a.notes, notes: a.notes } : {}),
        progress: 'لم يتحسن' }, ...prev]); notes.push('الزيارة اتسجلت من غير تقييمات — كمل الـ15 تقييم من صفحة الإشراف'); return;
    case 'hod_update_visit':
      app.setHodVisits((prev: any[]) => prev.map((v: any) => v.id === a.visitId
        ? { ...v, ...(a.topic ? { lessonTopic: a.topic } : {}),
            ...(a.notes ? { consolidatedNotes: a.notes, notes: a.notes } : {}),
            ...(a.progress ? { progress: a.progress } : {}) } : v)); return;
    case 'hod_delete_visit':
      app.setHodVisits((prev: any[]) => prev.filter((v: any) => v.id !== a.visitId)); return;
    case 'hod_add_student':
      app.setHodStudents((prev: any[]) => { const next = [{ id: uid('hodstudent'), nameAr: a.name, nameEn: '',
        gradeClass: a.gradeClass || '', gender: a.gender || 'Boy', secondLanguage: 'German', busLine: '',
        createdAt: new Date().toISOString() }, ...prev]; mirrorHod(app, 'germanStudents', next); return next; }); return;
    case 'hod_update_student':
      app.setHodStudents((prev: any[]) => { const next = prev.map((x: any) => x.id === a.hodStudentId
        ? { ...x, ...(a.name ? { nameAr: a.name } : {}), ...(a.gradeClass ? { gradeClass: a.gradeClass } : {}),
            ...(a.status ? { status: a.status } : {}) } : x);
        mirrorHod(app, 'germanStudents', next); return next; }); return;
    case 'hod_delete_student':
      app.setHodStudents((prev: any[]) => { const next = prev.filter((x: any) => x.id !== a.hodStudentId);
        mirrorHod(app, 'germanStudents', next); return next; }); return;
    case 'rediscover_peers': {
      const r = await app.rediscoverPeers?.();
      notes.push(r ? `اتفحص ${r.checkedCount} جهاز، والمتاح دلوقتي ${r.onlinePeerIds?.length || 0}` : 'معرفتش أكتشف الأجهزة');
      return;
    }
    case 'clear_sync_history': await app.clearSyncHistory?.(); return;
    case 'dismiss_lesson': app.dismissLessonFromDashboard(a.lessonId); return;
    case 'snooze_alarm': app.snoozeLessonAlarm(a.minutes || 5, a.lessonId); return;
    case 'dismiss_alarm': app.dismissLessonAlarm(); return;
    case 'worship_mark': {
      const key = a.date || cairoDateKey();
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
      try { await pushRaceBoardMerged(() => loadRaceStore(), loadRaceName() || 'بودا', { onMerged: (m: any) => saveRaceStore(m) }); } catch { /* board push is best-effort */ }
      return;
    }
    case 'tasbih': {
      let st = loadTasbih();
      if (a.tasbihOp === 'tap') { const n = a.count || 1; for (let i = 0; i < n; i++) st = tapTasbih(st).state; }
      else if (a.tasbihOp === 'phrase') st = setTasbihPhrase(st, a.phraseId);
      else if (a.tasbihOp === 'target') st = setTasbihTarget(st, a.target);
      else st = resetTasbihRound(st);
      saveTasbih(st); notes.push(`التسبيح: ${st.count}`); return;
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
      if (a.syncOp === 'force') await app.forceSyncPeer?.(a.peerId);
      else if (a.syncOp === 'hosting') await app.startHosting?.();
      else if (a.syncOp === 'regenerate_pin') { await app.regeneratePin?.(); notes.push('اتجدد كود الاقتران — شوفه من صفحة المزامنة'); }
      else if (a.syncOp === 'unpair') { if (!app.unpairPeer) throw new Error('إلغاء الاقتران مش متاح دلوقتي'); await app.unpairPeer(a.peerId); }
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
      if (a.notificationId !== undefined) await app.cancelSingleScheduledNotification?.(a.notificationId);
      else await app.cancelAllPendingScheduledNotifications?.();
      return;
    case 'trigger_inspiration': app.checkAndTriggerInspirationReminder?.('manual'); return;
    case 'cleanup_biweekly': {
      const bad = await app.previewInvalidBiweeklyAutoLessons?.();
      if (!bad?.length) { notes.push('مفيش حصص أسبوعية غلط'); return; }
      const removed = await app.cleanupInvalidBiweeklyAutoLessons?.(bad.map((l: any) => l.id));
      notes.push(`اتنضف ${removed ?? bad.length} حصة غلط`); return;
    }
    case 'update_student_full':
      mustOk(app.updateStudent(a.studentId, { ...(a.level ? { level: a.level } : {}),
        ...(a.certificateName ? { certificateName: a.certificateName } : {}),
        ...(a.parentPhone ? { parentPhone: '+20' + a.parentPhone.replace(/^20/, '').replace(/^0/, '') } : {}) })); return;
    case 'update_group_full':
      mustOk(app.updateGroup(a.groupId, { ...(a.groupType ? { type: a.groupType } : {}),
        ...(a.durationMinutes ? { lessonDurationMinutes: a.durationMinutes } : {}),
        ...(a.color ? { color: a.color } : {}) })); return;
    case 'update_lesson_grades': {
      const le = (app.lessons || []).find((l: any) => l.id === a.lessonId);
      if (!le) throw new Error('lesson gone');
      const perf = { ...(le.report?.studentPerformance || le.studentPerformance || {}) };
      perf[a.studentId] = { ...(perf[a.studentId] || {}),
        ...(a.dictation !== undefined ? { dictationScore: a.dictation } : {}),
        ...(a.exam !== undefined ? { examScore: a.exam } : {}),
        ...(a.homeworkGrade !== undefined ? { homeworkScore: a.homeworkGrade } : {}) };
      await app.updateLesson(a.lessonId, { studentPerformance: perf,
        ...(a.homeworkDone !== undefined ? { studentHomeworkDone: { ...(le.studentHomeworkDone || {}), [a.studentId]: a.homeworkDone } } : {}) }, le);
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
