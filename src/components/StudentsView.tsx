import React, { useState, useMemo } from 'react';
import { getStudentGroupIds } from '../utils/studentGroups';
import { usePendingSub } from '../utils/pendingSub';
import { isRedundantScreenHidden } from '../utils/boodyFeatureRegistry';
import { TAB_SUBS } from '../utils/tabSubs';
import { useApp } from '../context/AppContext';
import { Student, Group } from '../types';
import { COURSE_LEVELS, SCHOOL_GRADES } from '../data/initialData';
import { 
  Users, UserPlus, Search, Phone, Send, ChevronRight, Plus, MapPin, Video, 
  FolderCheck, X, Trash2, Edit3, Archive, RotateCcw, MoreVertical, User, 
  FileText, Award, DollarSign, Bot, ChevronDown, Filter, Sparkles, AtSign, 
  Mars, Venus, CircleHelp, Copy, Check, ArrowRightLeft, UserX, CheckSquare, Square, AlertTriangle,
  BarChart3, GraduationCap, Smartphone, UserCheck, Dices, Flame
} from 'lucide-react';
import { StudentProfileModal } from './StudentProfileModal';
// Hang hunt team 5 (2026-12-24): GroupProfileModal (284 KB chunk +
// StudentProfileModal chain) is tap-opened only; lazy so first entry
// into this tab does not parse it.
const GroupProfileModal = React.lazy(() =>
  import('./GroupProfileModal').then(m => ({ default: m.GroupProfileModal })));
import { DeleteConfirmModal } from './DeleteConfirmModal';
import { AiImportModal } from './AiImportModal';
import { CascadeDeleteGroupModal } from './CascadeDeleteGroupModal';
import { QuickGenderAssignModal } from './QuickGenderAssignModal';
import { StudentPhoneSyncModal } from './StudentPhoneSyncModal';
import { ContactsUnificationModal } from './ContactsUnificationModal';
import { BulkCertificateModal } from './certificates/BulkCertificateModal';
import { GroupAnalyticsModal } from './GroupAnalyticsModal';
import { RandomStudentPickerModal } from './RandomStudentPickerModal';
import { WhatsAppDispatchQueueModal } from './WhatsAppDispatchQueueModal';
import { formatGroupScheduleDisplay, getDayNumber } from '../utils/scheduleUtils';
import { buildWhatsAppUrl, whatsAppLinkTarget, isWhatsAppUsername, cleanWhatsAppUsername, formatContactDisplay, resolveStudentWhatsAppContact, cleanPhoneNumberForTel } from '../utils/phoneUtils';
import { getStudentGender, resolveExplicitStudentGender } from '../utils/genderUtils'; // R23R24
import { normalizeSearchText } from '../utils/nameUtils';
import { DEFAULT_OFFLINE_AVATAR } from '../data/avatarPresets';
import { AvatarImage } from './AvatarImage';
import { getGroupCycleInfo, isGroupPerLesson } from '../utils/lessonUtils';
import { selectGroupArchiveRestoreBatch, normalizeStudentNameForGuard, isLiveActiveRecord, isArchivedRecord, isDeletedRecord } from '../utils/studentGroupGuards'; // R23R23
import { isLessonBeforeStudentJoinedGroup } from '../utils/paymentUtils';
import { parseHumanNumber, normalizeDateToISO } from '../utils/timeUtils'; // R23R24
import { Pagination } from './common/Pagination';
import { inAppConfirm, inAppToast } from '../shared/inAppDialog';
import { holdDeferredSingleton, releaseDeferredSingleton } from '../shared/deferredTabSwitch';
import { revokePortalAccessForArchivedStudent } from '../shared/parentPortalService';
import { requestPortalRepublish } from '../shared/portalPublishEvents';


// R23R24: inline summary/filter tokens. A stored group/lesson type
// ' Online ' read as offline everywhere in this view (summary,
// mode filter, icon) and a padded/numeric grade split summary
// buckets, never matched the grade filter, or crashed .trim().
export const isOnlineModeToken = (v: unknown): boolean =>
  typeof v === 'string' && v.trim().toLowerCase() === 'online';
export const normalizeGradeToken = (v: unknown): string =>
  typeof v === 'string' ? v.trim()
  : typeof v === 'number' && Number.isFinite(v) ? String(v) : '';
const TOK35: Record<string, string> = { 'تم_استلام_الكاش': 'paid', 'money_is_in': 'paid', 'transfer_arrived': 'paid', 'geld_überwiesen': 'paid', 'قبضت_الفلوس': 'paid', 'bill_still_open': 'not_paid', 'ما_دفعوش_لسه': 'not_paid', 'payment_overdue': 'not_paid', 'دفعت_عشره_في_الميه': 'partial', 'دفعت_عشرة_في_المية': 'partial', 'ten_percent_paid': 'partial', 'zehn_prozent_bezahlt': 'partial', 'دفعت_حته_صغيره': 'partial', 'دفعت_حتة_صغيرة': 'partial', 'جزء_صغير_اتدفع': 'partial', 'كانت_حاضره_في_الحصه': 'present', 'كانت_حاضرة_في_الحصة': 'present', 'attended_the_session': 'present', 'حضرت_من_أول_الحصه': 'present', 'حضرت_من_اول_الحصه': 'present', 'ما_حضرتش_السيشن': 'absent', 'حصه_ويبكس': 'online', 'حصة_ويبكس': 'online', 'webex_lesson': 'online', 'per_webex': 'online', 'facebook_live_lesson': 'online', 'حصه_في_المدرسه': 'offline', 'حصة_في_المدرسة': 'offline', 'in_der_schule': 'offline', 'at_school_lesson': 'offline', 'الحصه_اتلغت_من_عندي': 'cancelled', 'الحصة_اتلغت_من_عندي': 'cancelled', 'lesson_got_cancelled': 'cancelled', 'stunde_wurde_abgesagt': 'cancelled', 'الدرس_اتكنسل': 'cancelled', 'الحصه_دي_هديه': 'exempted', 'الحصة_دي_هدية': 'exempted', 'بدون_مقابل_مادي': 'exempted', 'ohne_bezahlung': 'exempted', 'دروس_خصوصيه': 'income', 'دروس_خصوصية': 'income', 'private_lessons_income': 'income', 'nachhilfeeinnahmen': 'income', 'مصاريف_سفر': 'expense', 'travel_expenses': 'expense', 'reisekosten': 'expense', 'مصاريف_علاج': 'expense', 'كل_سبعتاشر_يوم': 'every_17_days', 'every_seventeen_days': 'every_17_days', 'alle_siebzehn_tage': 'every_17_days', 'كل_سبعتاشر_شهر': 'every_17_months', 'every_seventeen_months': 'every_17_months', 'alle_siebzehn_monate': 'every_17_months', 'كل_تمنتاشر_يوم': 'every_18_days', 'every_eighteen_days': 'every_18_days', 'alle_achtzehn_tage': 'every_18_days', 'كل_سبعين_يوم': 'every_70_days', 'every_seventy_days': 'every_70_days', 'alle_siebzig_tage': 'every_70_days', /* R57 lessons */ 'money_arrived': 'paid', 'payment_went_through': 'paid', 'تمت_عملية_الدفع': 'paid', 'تمت_عمليه_الدفع': 'paid', 'transfer_completed': 'paid', 'التحويل_تم': 'paid', 'استلمت_كاش': 'paid', 'geld_ist_da': 'paid', 'الفلوس_جت': 'paid', 'payment_still_outstanding': 'not_paid', 'لسه_ما_دفعوش': 'not_paid', 'awaiting_transfer': 'not_paid', 'invoice_unpaid': 'not_paid', 'الفاتورة_غير_مدفوعة': 'not_paid', 'الفاتوره_غير_مدفوعه': 'not_paid', 'no_payment_yet': 'not_paid', 'لسه_مفيش_دفع': 'not_paid', 'paid_a_fifth': 'partial', 'دفعت_الخمس': 'partial', 'twenty_percent_paid': 'partial', 'zwanzig_prozent_bezahlt': 'partial', 'دفعت_حتة_منها': 'partial', 'دفعت_حته_منها': 'partial', 'دفع_جزئي_من_المبلغ': 'partial', 'was_in_the_session': 'present', 'كانت_في_السيشن': 'present', 'حضرت_السيشن': 'present', 'joined_the_session': 'present', 'war_in_der_stunde': 'present', 'دخلت_الحصة': 'present', 'دخلت_الحصه': 'present', 'ما_ظهرتش': 'absent', 'غابت_عن_السيشن': 'absent', 'ما_دخلتش_الحصة': 'absent', 'ما_دخلتش_الحصه': 'absent', 'signal_lesson': 'online', 'حصة_سيجنال': 'online', 'حصه_سيجنال': 'online', 'per_signal': 'online', 'حصة_سكايب': 'online', 'حصه_سكايب': 'online', 'per_skype': 'online', 'حصة_أونلاين_على_زووم': 'online', 'حصه_أونلاين_علي_زووم': 'online', 'حصه_اونلاين_علي_زووم': 'online', 'حصة_في_السنتر': 'offline', 'حصه_في_السنتر': 'offline', 'vor_ort_stunde': 'offline', 'حضوري_في_السنتر': 'offline', 'im_zentrum': 'offline', 'حصة_في_المركز': 'offline', 'حصه_في_المركز': 'offline', 'الدرس_اتلغى_النهاردة': 'cancelled', 'الدرس_اتلغي_النهارده': 'cancelled', 'session_was_cancelled': 'cancelled', 'اتكنسلت_الحصة': 'cancelled', 'اتكنسلت_الحصه': 'cancelled', 'unterricht_fällt_aus': 'cancelled', 'no_charge_for_this_lesson': 'exempted', 'الحصة_دي_من_غير_حساب': 'exempted', 'الحصه_دي_من_غير_حساب': 'exempted', 'without_payment': 'exempted', 'بدون_دفع': 'exempted', 'gratis_stunde': 'exempted', 'كل_أربعتاشر_يوم': 'every_14_days', 'كل_اربعتاشر_يوم': 'every_14_days', 'every_fourteen_days': 'every_14_days', 'alle_vierzehn_tage': 'every_14_days', 'كل_أربعتاشر_شهر': 'every_14_months', 'كل_اربعتاشر_شهر': 'every_14_months', 'every_fourteen_months': 'every_14_months', 'alle_vierzehn_monate': 'every_14_months', 'كل_ستاشر_يوم': 'every_16_days', 'every_sixteen_days': 'every_16_days', 'alle_sechzehn_tage': 'every_16_days', 'كل_ستين_يوم': 'every_60_days', 'every_sixty_days': 'every_60_days', 'alle_sechzig_tage': 'every_60_days', 'بيع_مذكرات': 'income', 'notes_sales': 'income', 'skriptverkauf': 'income', 'side_income': 'income', 'دخل_جانبي': 'income', 'صيانة_لابتوب': 'expense', 'صيانه_لابتوب': 'expense', 'laptop_repair': 'expense', 'laptopreparatur': 'expense', 'مصاريف_أكل': 'expense', 'مصاريف_اكل': 'expense', /* R56 lessons */ 'amount_received_in_full': 'paid', 'تم_استلام_المبلغ_كاملا': 'paid', 'received_the_money': 'paid', 'وصلني_المبلغ': 'paid', 'payment_confirmed': 'paid', 'تم_تأكيد_الدفع': 'paid', 'zahlung_bestätigt': 'paid', 'payment_not_yet_received': 'not_paid', 'لسه_الفلوس_ما_وصلتش': 'not_paid', 'still_waiting_for_payment': 'not_paid', 'مستني_الدفع': 'not_paid', 'amount_still_pending': 'not_paid', 'المبلغ_لسه_معلق': 'not_paid', 'paid_a_third': 'partial', 'دفعت_التلت': 'partial', 'paid_one_third': 'partial', 'fifty_percent_paid': 'partial', 'fünfzig_prozent_bezahlt': 'partial', 'دفعت_شوية_منها': 'partial', 'دفعت_شويه_منها': 'partial', 'paid_a_little_of_it': 'partial', 'showed_up_for_class': 'present', 'حضرت_الحصة_كلها': 'present', 'حضرت_الحصه_كلها': 'present', 'كانت_موجودة_في_الحصة': 'present', 'كانت_موجوده_في_الحصه': 'present', 'attended_fully': 'present', 'غابت_عن_الحصة': 'absent', 'غابت_عن_الحصه': 'absent', 'war_abwesend': 'absent', 'ما_جتش_الحصة': 'absent', 'ما_جتش_الحصه': 'absent', 'skipped_the_lesson': 'absent', 'telegram_lesson': 'online', 'حصة_تيليجرام': 'online', 'حصه_تيليجرام': 'online', 'per_telegram': 'online', 'teams_lesson': 'online', 'حصة_تيمز': 'online', 'حصه_تيمز': 'online', 'google_meet_lesson': 'online', 'حصة_وجها_لوجه': 'offline', 'حصه_وجها_لوجه': 'offline', 'vor_ort_unterricht': 'offline', 'lesson_dropped': 'cancelled', 'اتلغت_حصة_النهاردة': 'cancelled', 'اتلغت_حصه_النهارده': 'cancelled', 'unterricht_abgesagt': 'cancelled', 'الحصة_اتكنسلت': 'cancelled', 'الحصه_اتكنسلت': 'cancelled', 'من_غير_مقابل': 'exempted', 'بدون_رسوم': 'exempted', 'مجانا_بالكامل': 'exempted', 'كل_تلاتاشر_يوم': 'every_13_days', 'every_thirteen_days': 'every_13_days', 'alle_dreizehn_tage': 'every_13_days', 'كل_تلاتاشر_شهر': 'every_13_months', 'every_thirteen_months': 'every_13_months', 'alle_dreizehn_monate': 'every_13_months', 'كل_خمستاشر_يوم': 'every_15_days', 'every_fifteen_days': 'every_15_days', 'alle_fünfzehn_tage': 'every_15_days', 'كل_خمسين_يوم': 'every_50_days', 'every_fifty_days': 'every_50_days', 'alle_fünfzig_tage': 'every_50_days', 'extra_income': 'income', 'بيع_كتب': 'income', 'book_sales': 'income', 'buchverkauf': 'income', 'household_expenses': 'expense', 'haushaltskosten': 'expense', 'تصليح_موبايل': 'expense', 'phone_repair': 'expense', 'handyreparatur': 'expense', /* R55 lessons */ 'zahlung_erledigt': 'paid', 'دفعته_خلاص': 'paid', 'paid_successfully': 'paid', 'erfolgreich_bezahlt': 'paid', 'betrag_eingezahlt': 'paid', 'cash_deposited': 'paid', 'أودعت_المبلغ': 'paid', 'اودعت_المبلغ': 'paid', 'balance_still_due': 'not_paid', 'عليها_مبلغ_لسه': 'not_paid', 'outstanding_balance': 'not_paid', 'لسه_ما_خلصش_الحساب': 'not_paid', 'rechnung_noch_offen': 'not_paid', 'المديونيه_لسه_قائمه': 'not_paid', 'المديونية_لسه_قائمة': 'not_paid', 'paid_two_thirds': 'partial', 'zwei_drittel_bezahlt': 'partial', 'دفعت_الربع': 'partial', 'quarter_paid': 'partial', 'ein_viertel_bezahlt': 'partial', 'دفعت_معظمها': 'partial', 'most_of_it_paid': 'partial', 'entered_the_lesson': 'present', 'war_im_unterricht': 'present', 'حضرت_الدرس': 'present', 'attended_the_class': 'present', 'am_unterricht_teilgenommen': 'present', 'nicht_teilgenommen': 'absent', 'ما_حضرتش_الدرس': 'absent', 'missed_the_lesson': 'absent', 'stunde_verpasst': 'absent', 'whatsapp_call_lesson': 'online', 'discord_lesson': 'online', 'حصه_ديسكورد': 'online', 'حصة_ديسكورد': 'online', 'meet_unterricht': 'online', 'حصه_واتساب': 'online', 'حصة_واتساب': 'online', 'per_whatsapp': 'online', 'الحصه_مش_هتتعمل': 'cancelled', 'الحصة_مش_هتتعمل': 'cancelled', 'lesson_will_not_take_place': 'cancelled', 'stunde_entfällt': 'cancelled', 'الدرس_مش_هيتعمل': 'cancelled', 'no_lesson_this_week': 'cancelled', 'مفيش_درس_الأسبوع_ده': 'cancelled', 'أول_حصه_مجانا': 'exempted', 'أول_حصة_مجانا': 'exempted', 'first_lesson_free': 'exempted', 'erste_stunde_gratis': 'exempted', 'حصه_تعارف_مجانيه': 'exempted', 'حصة_تعارف_مجانية': 'exempted', 'intro_lesson_free': 'exempted', 'كل_حداشر_يوم': 'every_11_days', 'every_eleven_days': 'every_11_days', 'alle_elf_tage': 'every_11_days', 'كل_حداشر_شهر': 'every_11_months', 'every_eleven_months': 'every_11_months', 'alle_elf_monate': 'every_11_months', 'كل_اتناشر_شهر': 'every_12_months', 'every_twelve_months': 'every_12_months', 'alle_zwölf_monate': 'every_12_months', 'كل_أربعين_يوم': 'every_40_days', 'كل_اربعين_يوم': 'every_40_days', 'every_forty_days': 'every_40_days', 'alle_vierzig_tage': 'every_40_days', 'هديه_ماليه': 'income', 'هدية_مالية': 'income', 'cash_gift': 'income', 'geldgeschenk': 'income', 'مكافأه_ماليه': 'income', 'مكافأة_مالية': 'income', 'اشتراك_جيم': 'expense', 'gym_membership': 'expense', 'مصاريف_عربيه': 'expense', 'مصاريف_عربية': 'expense', 'car_expenses': 'expense', 'autokosten': 'expense', /* R54 lessons */ 'مدفوع': 'paid', 'معلق': 'pending', 'جزئي': 'partial', 'معفي': 'exempted', 'مكتملة': 'completed', 'ملغاة': 'cancelled', 'مجدولة': 'scheduled', 'حاضر': 'present', 'غائب': 'absent', 'متأخر': 'late', 'أونلاين': 'online', 'حضوري': 'offline', 'محذوف': 'deleted', 'مؤرشف': 'archived', 'مدفوعة': 'paid', 'تم_الدفع': 'paid', 'غير_مدفوع': 'not_paid', 'معفية': 'exempted', 'اعفاء': 'exemption', 'جزئيا': 'partial', 'قيد_الانتظار': 'pending', 'مقدم': 'advance_payment', 'مكتمل': 'completed', 'تمت': 'completed', 'ملغي': 'cancelled', 'مجدول': 'scheduled', 'قيد_التنفيذ': 'in_progress', 'جاري': 'in_progress', 'حاضرة': 'present', 'غائبة': 'absent', 'متأخرة': 'late', 'حضور': 'present', 'غياب': 'absent', 'نشط': 'active', 'نشطة': 'active', 'باقة': 'package', 'بالحصة': 'per_lesson', 'شهري': 'monthly', 'أسبوعي': 'weekly', 'بدون': 'none', canceled: 'cancelled', 'مدفوعه': 'paid', 'المدفوع': 'paid', 'paid_off': 'paid', 'معفاه': 'exempted', 'المعفي': 'exempted', 'waived': 'exempted', 'unpaid': 'not_paid', 'غير_مدفوعة': 'not_paid', 'غير_مدفوعه': 'not_paid', 'لم_يدفع': 'not_paid', 'جزئياً': 'partial', 'جزئيه': 'partial', 'ملغاه': 'cancelled', 'الملغاة': 'cancelled', 'اتلغت': 'cancelled', 'مكتمله': 'completed', 'انتهت': 'completed', 'منتهية': 'completed', 'خلصت': 'completed', 'finished': 'completed', 'غايب': 'absent', 'غايبة': 'absent', 'الغائب': 'absent', 'متاخر': 'late', 'متاخرة': 'late', 'حاضره': 'present', 'حضوريه': 'offline', 'وجها_لوجه': 'offline', 'in_person': 'offline', 'onsite': 'offline', 'face_to_face': 'offline', 'حضور_شخصي': 'offline', 'عن_بعد': 'online', 'remote': 'online', 'virtual': 'online', 'نعم': 'yes', 'لا': 'no', 'ايوه': 'yes', 'أيوه': 'yes', 'مجدوله': 'scheduled', 'جاريه': 'in_progress', 'نشطه': 'active', 'مؤرشفه': 'archived', 'محذوفه': 'deleted', 'اونلاين': 'online', 'معفى': 'exempted', 'ملغية': 'cancelled', 'جارية': 'in_progress', 'مسددة': 'paid', 'مسدد': 'paid', 'مسدده': 'paid', 'المسددة': 'paid', 'المسدد': 'paid', 'خالصة': 'paid', 'خالص': 'paid', 'خالصه': 'paid', 'سدد': 'paid', 'تم_السداد': 'paid', settled: 'paid', cleared: 'paid', paid_in_full: 'paid', 'غير_مسددة': 'not_paid', 'غير_مسدد': 'not_paid', 'غير_مسدده': 'not_paid', 'مش_مسدد': 'not_paid', unsettled: 'not_paid', 'مجاناً': 'exempted', 'مجانا': 'exempted', 'مجاني': 'exempted', 'مجانية': 'exempted', 'مجانيه': 'exempted', 'بدون_مقابل': 'exempted', 'بلا_مقابل': 'exempted', free: 'exempted', complimentary: 'exempted', 'معفاة': 'exempted', 'بعذر': 'absent', 'معذور': 'absent', 'معذورة': 'absent', 'معذوره': 'absent', 'غياب_بعذر': 'absent', 'غائب_بعذر': 'absent', 'غائبة_بعذر': 'absent', 'غايب_بعذر': 'absent', 'بدون_عذر': 'absent', 'غير_معذور': 'absent', excused: 'absent', unexcused: 'absent', 'اعتذر': 'absent', 'اعتذار': 'absent', 'مكالمة': 'online', 'مكالمه': 'online', 'فيديو': 'online', 'مكالمة_فيديو': 'online', 'زوم': 'online', zoom: 'online', video: 'online', video_call: 'online', 'حضورية': 'offline', 'جزئية': 'partial', 'مؤرشفة': 'archived', 'محذوفة': 'deleted', 'إلغاء': 'cancelled', 'الغاء': 'cancelled', 'ألغيت': 'cancelled', 'الغيت': 'cancelled', 'منجزة': 'completed', 'منجزه': 'completed', 'أنجزت': 'completed', 'انجزت': 'completed', 'دفعها': 'paid', 'دفعت': 'paid', 'مدفوعاً': 'paid', 'مدفوعا': 'paid', 'سددت': 'paid', 'سددها': 'paid', 'paid_up': 'paid', 'لم_يتم_الدفع': 'not_paid', 'بانتظار_الدفع': 'not_paid', 'مستحق': 'not_paid', 'مستحقة': 'not_paid', 'مستحقه': 'not_paid', 'آجل': 'not_paid', 'اجل': 'not_paid', 'بالآجل': 'not_paid', 'نصف_مدفوع': 'partial', 'مدفوع_جزئياً': 'partial', 'مدفوع_جزئيا': 'partial', 'دفع_جزئي': 'partial', 'half_paid': 'partial', 'partly_paid': 'partial', 'عربون': 'advance_payment', 'دفعة_مقدمة': 'advance_payment', 'دفعه_مقدمه': 'advance_payment', 'مقدماً': 'advance_payment', 'مقدما': 'advance_payment', 'deposit': 'advance_payment', 'حضر': 'present', 'حضرت': 'present', 'موجود': 'present', 'موجودة': 'present', 'موجوده': 'present', 'غاب': 'absent', 'غابت': 'absent', 'لم_يحضر': 'absent', 'لم_تحضر': 'absent', 'غير_حاضر': 'absent', 'مش_حاضر': 'absent', 'ما_حضرش': 'absent', 'محضرش': 'absent', 'no_show': 'absent', 'تأخر': 'late', 'تاخر': 'late', 'تأخرت': 'late', 'وصل_متأخر': 'late', 'حاضر_متأخر': 'late', 'اون_لاين': 'online', 'أون_لاين': 'online', 'إنترنت': 'online', 'انترنت': 'online', 'internet': 'online', 'بالزوم': 'online', 'google_meet': 'online', 'جوجل_ميت': 'online', 'وجهاً_لوجه': 'offline', 'بالحضور': 'offline', 'شخصياً': 'offline', 'شخصيا': 'offline', 'حضور_فعلي': 'offline', 'اكتملت': 'completed', 'اكتمل': 'completed', 'تمت_الحصة': 'completed', 'خلصت_الحصة': 'completed', 'done': 'completed', 'ended': 'completed', 'تم_الإلغاء': 'cancelled', 'تم_الالغاء': 'cancelled', 'ألغيت_الحصة': 'cancelled', 'الغيت_الحصة': 'cancelled', 'اتحذفت': 'deleted', 'انحذفت': 'deleted', 'حذفت': 'deleted', 'أرشفت': 'archived', 'ارشفت': 'archived', 'في_الأرشيف': 'archived', 'قادمة': 'scheduled', 'قادمه': 'scheduled', 'مقررة': 'scheduled', 'مقرره': 'scheduled', 'upcoming': 'scheduled', 'قيد_التحصيل': 'pending', 'بانتظار': 'pending', 'بدأت': 'in_progress', 'بدات': 'in_progress', 'شغالة': 'in_progress', 'شغاله': 'in_progress', 'started': 'in_progress', 'ongoing': 'in_progress', 'كل_حصة': 'per_lesson', 'بالجلسة': 'per_lesson', 'شهرياً': 'monthly', 'شهريا': 'monthly', 'أسبوعياً': 'weekly', 'اسبوعيا': 'weekly', 'سنوياً': 'yearly', 'يومياً': 'daily', 'تم_التحصيل': 'paid', 'محصلة': 'paid', 'محصل': 'paid', 'قبضت': 'paid', 'تم_القبض': 'paid', 'مدفوع_بالكامل': 'paid', 'دفع_بالكامل': 'paid', 'سدد_بالكامل': 'paid', 'تم_استلام_المبلغ': 'paid', 'المدفوعة': 'paid', 'fully_paid': 'paid', 'payment_received': 'paid', 'prepaid': 'paid', 'مدفوع_مقدماً': 'paid', 'مش_دافع': 'not_paid', 'ما_دفعش': 'not_paid', 'مادفعش': 'not_paid', 'لم_يسدد': 'not_paid', 'ما_سددش': 'not_paid', 'مديون': 'not_paid', 'مديونة': 'not_paid', 'عليه_فلوس': 'not_paid', 'مش_مدفوعة': 'not_paid', 'متأخر_في_الدفع': 'not_paid', 'outstanding': 'not_paid', 'overdue': 'not_paid', 'معفيه': 'exempted', 'إعفاء_كامل': 'exempted', 'اعفاء_كامل': 'exempted', 'خصم_كامل': 'exempted', 'free_of_charge': 'exempted', 'no_charge': 'exempted', 'بدون_فلوس': 'exempted', 'من_غير_فلوس': 'exempted', 'على_حسابي': 'exempted', 'دفع_جزء': 'partial', 'جزء_مدفوع': 'partial', 'دفعة_جزئية': 'partial', 'سدد_جزء': 'partial', 'نص_المبلغ': 'partial', 'part_paid': 'partial', 'partially': 'partial', 'دفعة_أولى': 'advance_payment', 'دفعة_اولى': 'advance_payment', 'قسط_مقدم': 'advance_payment', 'مقدم_الحجز': 'advance_payment', 'رصيد_مقدم': 'advance_payment', 'تحت_الحساب': 'advance_payment', 'advance': 'advance_payment', 'دخل_الحصة': 'present', 'دخلت': 'present', 'انضم': 'present', 'انضمت': 'present', 'حضر_الحصة': 'present', 'joined': 'present', 'attended': 'present', 'ماجاش': 'absent', 'ما_جاش': 'absent', 'مجاش': 'absent', 'ما_حضرتش': 'absent', 'تغيب': 'absent', 'تغيبت': 'absent', 'متغيب': 'absent', 'متغيبة': 'absent', 'فاتته_الحصة': 'absent', 'فاتتها_الحصة': 'absent', 'مريض': 'absent', 'مريضة': 'absent', 'عيان': 'absent', 'عيانة': 'absent', 'sick': 'absent', 'جه_متأخر': 'late', 'جت_متأخرة': 'late', 'دخل_متأخر': 'late', 'دخلت_متأخرة': 'late', 'arrived_late': 'late', 'على_الزوم': 'online', 'عن_طريق_الزوم': 'online', 'عبر_الإنترنت': 'online', 'teams': 'online', 'microsoft_teams': 'online', 'تيمز': 'online', 'skype': 'online', 'سكايب': 'online', 'مكالمة_صوتية': 'online', 'هاتفي': 'online', 'في_السنتر': 'offline', 'بالسنتر': 'offline', 'سنتر': 'offline', 'حضور_في_السنتر': 'offline', 'in_centre': 'offline', 'لغيت': 'cancelled', 'لغيتها': 'cancelled', 'ألغيتها': 'cancelled', 'اتكنسلت': 'cancelled', 'كنسلت': 'cancelled', 'ملغيه': 'cancelled', 'الملغية': 'cancelled', 'تم_إلغاؤها': 'cancelled', 'تم_الغاؤها': 'cancelled', 'اتلغت_الحصة': 'cancelled', 'خلصنا': 'completed', 'خلصنا_الحصة': 'completed', 'الحصة_خلصت': 'completed', 'منتهيه': 'completed', 'المنتهية': 'completed', 'taught': 'completed', 'محجوزة': 'scheduled', 'محددة': 'scheduled', 'مخططة': 'scheduled', 'booked': 'scheduled', 'planned': 'scheduled', 'بدأنا': 'in_progress', 'شغالين': 'in_progress', 'في_الحصة': 'in_progress', 'live': 'in_progress', 'إيرادات': 'income', 'مدخول': 'income', 'مقبوضات': 'income', 'إيداع': 'income', 'ايداع': 'income', 'راتب': 'income', 'مرتب': 'income', 'نفقات': 'expense', 'سحب': 'expense', 'withdrawal': 'expense', 'حوالة': 'transfer', 'تحويل_بنكي': 'transfer', 'ربع_سنوي': 'quarterly', 'نصف_سنوي': 'semiannual', 'half_yearly': 'semiannual', 'كل_أسبوعين': 'biweekly', 'كل_اسبوعين': 'biweekly', 'كل_شهرين': 'every_2_months', 'مرتين_شهريا': 'semimonthly', 'مرتين_في_الشهر': 'semimonthly', 'twice_monthly': 'semimonthly', 'المسدده': 'paid', 'الملغاه': 'cancelled', 'غائبه': 'absent', 'متأخره': 'late', 'مكالمه_فيديو': 'online', 'غائبه_بعذر': 'absent', 'تمت_الحصه': 'completed', 'خلصت_الحصه': 'completed', 'ألغيت_الحصه': 'cancelled', 'الغيت_الحصه': 'cancelled', 'كل_حصه': 'per_lesson', 'بالجلسه': 'per_lesson', 'باقه': 'package', 'محفظه': 'wallet', 'تسويه': 'adjustment', 'أسبوعيا': 'weekly', 'سنويا': 'yearly', 'يوميا': 'daily', 'محصله': 'paid', 'المدفوعه': 'paid', 'مدفوع_مقدما': 'paid', 'مديونه': 'not_paid', 'مش_مدفوعه': 'not_paid', 'علي_حسابي': 'exempted', 'دفعه_جزئيه': 'partial', 'دفعه_أولي': 'advance_payment', 'دفعه_اولي': 'advance_payment', 'دخل_الحصه': 'present', 'حضر_الحصه': 'present', 'متغيبه': 'absent', 'فاتته_الحصه': 'absent', 'فاتتها_الحصه': 'absent', 'مريضه': 'absent', 'عيانه': 'absent', 'جت_متأخره': 'late', 'دخلت_متأخره': 'late', 'علي_الزوم': 'online', 'مكالمه_صوتيه': 'online', 'الملغيه': 'cancelled', 'اتلغت_الحصه': 'cancelled', 'خلصنا_الحصه': 'completed', 'الحصه_خلصت': 'completed', 'المنتهيه': 'completed', 'محجوزه': 'scheduled', 'محدده': 'scheduled', 'مخططه': 'scheduled', 'في_الحصه': 'in_progress', 'حواله': 'transfer', 'بالحصه': 'per_lesson', 'غايبه': 'absent', 'متاخره': 'late', 'bezahlt': 'paid', 'vorausbezahlt': 'paid', 'unbezahlt': 'not_paid', 'nicht_bezahlt': 'not_paid', 'offen': 'not_paid', 'fällig': 'not_paid', 'faellig': 'not_paid', 'befreit': 'exempted', 'kostenlos': 'exempted', 'gratis': 'exempted', 'teilzahlung': 'partial', 'teilweise_bezahlt': 'partial', 'anzahlung': 'advance_payment', 'abgesagt': 'cancelled', 'ausgefallen': 'cancelled', 'stattgefunden': 'completed', 'abgeschlossen': 'completed', 'geplant': 'scheduled', 'anwesend': 'present', 'abwesend': 'absent', 'krank': 'absent', 'entschuldigt': 'absent', 'verspätet': 'late', 'präsenz': 'offline', 'praesenz': 'offline', 'المكتمله': 'completed', 'الحاضر': 'present', 'الحاضره': 'present', 'الغائبه': 'absent', 'المتأخر': 'late', 'المعلق': 'pending', 'المؤرشف': 'archived', 'المحذوف': 'deleted', 'النشط': 'active', 'المجدوله': 'scheduled', 'الجاريه': 'in_progress', 'الجزئي': 'partial', 'مدفوعين': 'paid', 'مسددين': 'paid', 'حاضرين': 'present', 'غائبين': 'absent', 'مكتملين': 'completed', 'ملغيين': 'cancelled', 'معفيين': 'exempted', 'متأخرين': 'late', 'استلمت': 'paid', 'وصلني': 'paid', 'تم_الاستلام': 'paid', 'وصل_المبلغ': 'paid', 'دفع_كامل': 'paid', 'سداد_كامل': 'paid', 'تم_الدفع_بنجاح': 'paid', 'خدت_الفلوس': 'paid', 'لسه_ما_دفعش': 'not_paid', 'لسا_مدفعش': 'not_paid', 'باقي_عليه': 'not_paid', 'عليه_مبلغ': 'not_paid', 'دفع_النص': 'partial', 'دفعت_النص': 'partial', 'دفع_نصف_المبلغ': 'partial', 'مجامله': 'exempted', 'دخل': 'income', 'إيراد': 'income', 'ايراد': 'income', 'أرباح': 'income', 'ارباح': 'income', 'einnahmen': 'income', 'einnahme': 'income', 'مصروف': 'expense', 'مصروفات': 'expense', 'مصاريف': 'expense', 'خساره': 'expense', 'ausgaben': 'expense', 'ausgabe': 'expense', 'تحويل': 'transfer', 'überweisung': 'transfer', 'ueberweisung': 'transfer', 'نقدي': 'cash', 'كاش': 'cash', 'bar': 'cash', 'بنك': 'bank', 'سنوي': 'yearly', 'يومي': 'daily', 'كل_شهر': 'monthly', 'كل_أسبوع': 'weekly', 'كل_اسبوع': 'weekly', 'كل_يوم': 'daily', 'كل_سنه': 'yearly', 'نصف_شهري': 'semimonthly', 'fortnightly': 'biweekly', 'every_two_weeks': 'biweekly', 'täglich': 'daily', 'wöchentlich': 'weekly', 'monatlich': 'monthly', 'jährlich': 'yearly', 'vierteljährlich': 'quarterly', 'halbjährlich': 'semiannual', 'مؤجله': 'scheduled', 'مؤجل': 'scheduled', 'المؤجله': 'scheduled', 'اتأجلت': 'scheduled', 'تأجيل': 'scheduled', postponed: 'scheduled', rescheduled: 'scheduled', deferred: 'scheduled', verschoben: 'scheduled', verlegt: 'scheduled', held: 'completed', conducted: 'completed', delivered: 'completed', gehalten: 'completed', 'durchgeführt': 'completed', paid_in_cash: 'paid', cash_paid: 'paid', received: 'paid', collected: 'paid', settled_up: 'paid', erhalten: 'paid', eingegangen: 'paid', partially_paid: 'partial', comped: 'exempted', in_arrears: 'not_paid', balance_due: 'not_paid', amount_due: 'not_paid', 'überfällig': 'not_paid', ueberfaellig: 'not_paid', ausstehend: 'not_paid', payment_pending: 'pending', tardy: 'late', on_time: 'present', 'pünktlich': 'present', puenktlich: 'present', absentee: 'absent', unentschuldigt: 'absent', fehlend: 'absent', distance_learning: 'online', e_learning: 'online', webinar: 'online', on_campus: 'offline', at_center: 'offline', at_centre: 'offline', classroom: 'offline', 'في_الفصل': 'offline', 'بالمدرسه': 'offline', salary: 'income', bonus: 'income', 'مكافأه': 'income', 'استرداد': 'income', rent: 'expense', 'إيجار': 'expense', 'ايجار': 'expense', 'فواتير': 'expense', 'مواصلات': 'expense', every_month: 'monthly', every_week: 'weekly', every_day: 'daily', every_year: 'yearly', alle_zwei_wochen: 'biweekly', zweimal_monatlich: 'semimonthly', '14_tägig': 'biweekly', 'كل_يومين': 'every_2_days', 'مرتين_في_الأسبوع': 'twice_weekly', 'مرتين_في_الاسبوع': 'twice_weekly', 'مرتين_أسبوعيا': 'twice_weekly', 'مرتين_اسبوعيا': 'twice_weekly', twice_a_week: 'twice_weekly', cancelled_by_student: 'cancelled', cancelled_by_teacher: 'cancelled', cancelled_by_parent: 'cancelled', canceled_by_student: 'cancelled', canceled_by_teacher: 'cancelled', canceled_by_parent: 'cancelled', in_session: 'in_progress', left_early: 'present', 'مشي_بدري': 'present', 'حضر_نص_الحصه': 'present', partial_attendance: 'present', refunded: 'not_paid', void: 'not_paid', voided: 'not_paid', 'تم_الاسترداد': 'not_paid', charged: 'not_paid', invoiced: 'not_paid', billed: 'not_paid', to_be_paid: 'not_paid', yet_to_pay: 'not_paid', pay_later: 'not_paid', 'لسه_هيدفع': 'not_paid', 'هيدفع_بعدين': 'not_paid', waived_fee: 'exempted', fee_waived: 'exempted', on_hold: 'pending', paused: 'pending', frozen: 'pending', 'معلقه': 'pending', 'موقوفه': 'pending', 'مجمده': 'pending', every_2_weeks: 'biweekly', every_other_week: 'biweekly', alle_2_wochen: 'biweekly', every_fortnight: 'biweekly', every_other_month: 'every_2_months', semi_annual: 'semiannual', 'كل_نصف_سنه': 'semiannual', 'كل_ربع_سنه': 'quarterly', jeden_monat: 'monthly', jede_woche: 'weekly', jeden_tag: 'daily', jedes_jahr: 'yearly', '3_times_a_week': 'thrice_weekly', three_times_a_week: 'thrice_weekly', 'ثلاث_مرات_أسبوعيا': 'thrice_weekly', 'ثلاث_مرات_اسبوعيا': 'thrice_weekly', 'كل_٣_أيام': 'every_3_days', 'كل_3_أيام': 'every_3_days', 'كل_٣_ايام': 'every_3_days', 'كل_3_ايام': 'every_3_days', 'كل_ثلاثه_أيام': 'every_3_days', 'كل_ثلاثه_ايام': 'every_3_days', gift: 'income', 'هديه': 'income', commission: 'income', 'عموله': 'income', taxes: 'expense', 'ضرائب': 'expense', insurance: 'expense', 'تأمين': 'expense', subscription: 'expense', 'اشتراك': 'expense', utilities: 'expense', 'مرافق': 'expense', 'كهرباء': 'expense', food: 'expense', 'طعام': 'expense', health: 'expense', 'علاج': 'expense', shopping: 'expense', 'تسوق': 'expense', travel: 'expense', 'سفر': 'expense', fees: 'expense', 'رسوم': 'expense', penalty: 'expense', 'غرامه': 'expense', donation: 'expense', 'تبرع': 'expense', fully_settled: 'paid', all_paid: 'paid', payment_complete: 'paid', payment_completed: 'paid', balance_cleared: 'paid', zero_balance: 'paid', no_balance_due: 'paid', nothing_due: 'paid', 'تمت_التسويه': 'paid', 'اتسددت': 'paid', 'اتسدد': 'paid', 'خلص_اللي_عليه': 'paid', 'خلصت_اللي_عليها': 'paid', 'مفيش_عليه_حاجه': 'paid', 'مفيش_عليها_حاجه': 'paid', overpaid: 'paid', 'دفع_زياده': 'paid', 'دفعت_زياده': 'paid', awaiting_payment: 'not_paid', pending_payment: 'not_paid', due_now: 'not_paid', will_pay: 'not_paid', promised_to_pay: 'not_paid', 'وعد_يدفع': 'not_paid', 'وعدت_تدفع': 'not_paid', 'لسه_عليه': 'not_paid', 'لسه_عليها': 'not_paid', 'متبقي_عليه': 'not_paid', 'متبقي_عليها': 'not_paid', refunded_to_parent: 'not_paid', partly_settled: 'partial', 'دفع_جزء_من_المبلغ': 'partial', 'دفعت_جزء_من_المبلغ': 'partial', 'سدد_نصها': 'partial', 'سددت_نصها': 'partial', partially_refunded: 'partial', scholarship: 'exempted', 'منحه': 'exempted', 'منحه_كامله': 'exempted', on_the_house: 'exempted', 'ضيافه': 'exempted', courtesy: 'exempted', called_off: 'cancelled', no_lesson: 'cancelled', 'مفيش_حصه': 'cancelled', 'ما_فيش_حصه': 'cancelled', lesson_done: 'completed', wrapped_up: 'completed', 'تمت_الحصه_بنجاح': 'completed', to_be_held: 'scheduled', 'لسه_هتتاخد': 'scheduled', 'لسه_هيتاخد': 'scheduled', came_late: 'late', 'وصلت_متأخره': 'late', 'وصلت_متاخره': 'late', excused_absence: 'absent', 'غياب_مبرر': 'absent', 'من_البيت': 'online', in_the_classroom: 'offline', cashback: 'income', groceries: 'expense', transportation: 'expense', medical: 'expense', education: 'expense', clothing: 'expense', entertainment: 'expense', charity: 'expense', loan_repayment: 'expense', 'زكاه': 'expense', 'صدقه': 'expense', 'بقاله': 'expense', 'أدويه': 'expense', 'ادويه': 'expense', 'ملابس': 'expense', 'ترفيه': 'expense', 'قسط': 'expense', 'مصاريف_مدرسه': 'expense', twice_a_month: 'semimonthly', once_a_week: 'weekly', once_a_month: 'monthly', 'مره_في_الأسبوع': 'weekly', 'مره_في_الاسبوع': 'weekly', 'مره_في_الشهر': 'monthly', einmal_pro_woche: 'weekly', einmal_im_monat: 'monthly', zweimal_im_monat: 'semimonthly', every_quarter: 'quarterly', twice_a_year: 'semiannual', 'مرتين_في_السنه': 'semiannual', 'تم_الدفع_بالكامل': 'paid', beglichen: 'paid', ausgeglichen: 'paid', unpaid_balance: 'not_paid', still_owes: 'not_paid', 'لسه_مدفعش': 'not_paid', noch_offen: 'not_paid', paid_half: 'partial', 'دفع_النصف': 'partial', 'fällt_aus': 'cancelled', faellt_aus: 'cancelled', fertig: 'completed', 'الجايه': 'scheduled', bevorstehend: 'scheduled', arrived_on_time: 'present', 'حضر_في_معاده': 'present', via_zoom: 'online', per_zoom: 'online', 'علي_زووم': 'online', vor_ort: 'offline', alle_zwei_monate: 'every_2_months', semi_monthly: 'semimonthly', once_a_year: 'yearly', einmal_pro_jahr: 'yearly', '4_times_a_month': 'four_times_monthly', four_times_a_month: 'four_times_monthly', 'أربع_مرات_في_الشهر': 'four_times_monthly', 'اربع_مرات_في_الشهر': 'four_times_monthly', interest: 'income', 'فوائد': 'income', dividend: 'income', pension: 'income', 'معاش': 'income', mortgage: 'expense', 'بنزين': 'expense', fuel: 'expense', parking: 'expense', 'صيانه': 'expense', maintenance: 'expense', 'حضانه': 'expense', childcare: 'expense', 'فاتوره': 'expense', bill: 'expense', 'كهربا': 'expense', 'مياه': 'expense', 'غاز': 'expense', 'تم_تحويل_المبلغ': 'paid', 'حول_المبلغ': 'paid', 'المبلغ_وصل': 'paid', 'استلمت_المبلغ': 'paid', cash_received: 'paid', money_received: 'paid', transfer_received: 'paid', 'لم_يتم_السداد': 'not_paid', payment_outstanding: 'not_paid', balance_outstanding: 'not_paid', still_to_pay: 'not_paid', offener_betrag: 'not_paid', noch_zu_zahlen: 'not_paid', 'غير_مسدد_بعد': 'not_paid', 'دفع_جزء_وباقي_جزء': 'partial', partial_payment_made: 'partial', paid_part: 'partial', 'معفي_من_الدفع': 'exempted', 'لا_يوجد_مبلغ_مستحق': 'exempted', no_fee: 'exempted', fee_exempt: 'exempted', 'gebührenfrei': 'exempted', 'الحصه_اتلغت': 'cancelled', lesson_cancelled: 'cancelled', session_cancelled: 'cancelled', wurde_abgesagt: 'cancelled', findet_nicht_statt: 'cancelled', lesson_finished: 'completed', session_completed: 'completed', 'انتهت_الحصه': 'completed', 'الحصه_انتهت': 'completed', lesson_scheduled: 'scheduled', 'الحصه_الجايه': 'scheduled', steht_an: 'scheduled', was_present: 'present', 'كان_حاضر': 'present', 'حضرت_الحصه': 'present', 'تأخرت_عن_الحصه': 'late', late_arrival: 'late', 'kam_zu_spät': 'late', 'كان_غائب': 'absent', 'لم_يحضر_الحصه': 'absent', was_absent: 'absent', nicht_erschienen: 'absent', online_via_zoom: 'online', zoom_lesson: 'online', 'حصه_أونلاين': 'online', per_video: 'online', 'über_zoom': 'online', via_meet: 'online', 'حصه_حضوريه': 'offline', in_person_lesson: 'offline', offline_lesson: 'offline', im_klassenzimmer: 'offline', 'في_المدرسه': 'offline', every_other_day: 'every_2_days', alle_zwei_tage: 'every_2_days', every_two_months: 'every_2_months', '3_times_a_month': 'three_times_monthly', three_times_a_month: 'three_times_monthly', every_half_year: 'semiannual', semi_annually: 'semiannual', alle_zwei_jahre: 'every_2_years', 'كل_سنتين': 'every_2_years', once_every_two_years: 'every_2_years', alle_drei_wochen: 'every_3_weeks', dreimal_pro_woche: 'thrice_weekly', every_six_months: 'every_6_months', 'عائد': 'income', rental_income: 'income', salary_payment: 'income', 'مرتب_شهري': 'income', supermarket: 'expense', 'سوبر_ماركت': 'expense', restaurant: 'expense', 'مطعم': 'expense', coffee: 'expense', 'قهوه': 'expense', taxi: 'expense', 'تاكسي': 'expense', pharmacy: 'expense', 'صيدليه': 'expense', doctor: 'expense', 'دكتور': 'expense', hospital: 'expense', 'مستشفي': 'expense', internet_bill: 'expense', 'اشتراك_إنترنت': 'expense', mobile_recharge: 'expense', 'شحن_موبايل': 'expense', books: 'expense', 'كتب': 'expense', printing: 'expense', 'طباعه': 'expense', car_repair: 'expense', 'تصليح_العربيه': 'expense', rent_payment: 'expense', 'دفع_الإيجار': 'expense', 'هدايا': 'expense', gifts: 'expense', 'تم_دفع_المبلغ': 'paid', 'دفع_المبلغ_كامل': 'paid', paid_the_amount: 'paid', payment_done: 'paid', 'تم_تحويل_الفلوس': 'paid', 'وصل_التحويل': 'paid', 'überwiesen': 'paid', zahlung_erhalten: 'paid', 'المبلغ_لم_يصل': 'not_paid', 'لسه_ما_وصلش': 'not_paid', not_received_yet: 'not_paid', zahlung_ausstehend: 'not_paid', rechnung_offen: 'not_paid', 'دفع_جزء_من_الفلوس': 'partial', 'جزء_اتدفع': 'partial', half_payment: 'partial', teilbetrag_bezahlt: 'partial', 'من_غير_ما_يدفع': 'exempted', kostenfrei: 'exempted', 'ohne_gebühr': 'exempted', fee_free: 'exempted', 'تم_إلغاء_الحصه': 'cancelled', lesson_was_cancelled: 'cancelled', 'stunde_fällt_aus': 'cancelled', 'الحصه_تمت': 'completed', lesson_over: 'completed', stunde_beendet: 'completed', 'الحصه_القادمه': 'scheduled', upcoming_lesson: 'scheduled', 'nächste_stunde': 'scheduled', 'حضر_في_الوقت': 'present', was_there: 'present', war_da: 'present', 'جاء_متأخر': 'late', 'verspätet_gekommen': 'late', 'ما_حضرش_الحصه': 'absent', did_not_attend: 'absent', nicht_da: 'absent', fehlte: 'absent', 'عن_طريق_الإنترنت': 'online', via_internet: 'online', online_lesson: 'online', im_online_unterricht: 'online', face_to_face_lesson: 'offline', 'حضور_في_المدرسه': 'offline', every_ten_days: 'every_10_days', alle_zehn_tage: 'every_10_days', 'كل_عشره_أيام': 'every_10_days', 'كل_عشره_ايام': 'every_10_days', 'alle_fünf_wochen': 'every_5_weeks', once_every_three_months: 'every_3_months', 'كل_ثلاثه_شهور': 'every_3_months', four_times_a_week: 'four_times_weekly', 'أربع_مرات_أسبوعيا': 'four_times_weekly', 'اربع_مرات_اسبوعيا': 'four_times_weekly', viermal_pro_woche: 'four_times_weekly', every_eighteen_months: 'every_18_months', alle_sechs_monate: 'every_6_months', freelance_income: 'income', 'دخل_إضافي': 'income', 'بيع': 'income', sales: 'income', bus_fare: 'expense', haircut: 'expense', 'حلاقه': 'expense', gym: 'expense', 'جيم': 'expense', petrol: 'expense', school_fees: 'expense', 'مصاريف_المدرسه': 'expense', water_bill: 'expense', 'فاتوره_المياه': 'expense', electricity: 'expense', 'سدد_المبلغ_بالكامل': 'paid', 'خلص_الحساب': 'paid', 'حسابه_خالص': 'paid', paid_the_full_amount: 'paid', fully_paid_up: 'paid', alles_bezahlt: 'paid', betrag_beglichen: 'paid', 'الفلوس_وصلت': 'paid', 'استلمت_الفلوس': 'paid', 'سدد_اللي_عليه': 'paid', 'دفع_اللي_عليه_كله': 'paid', 'ما_عليهوش_حاجه': 'paid', 'رصيده_صفر': 'paid', 'تمت_المحاسبه': 'paid', 'لسه_عليه_فلوس': 'not_paid', 'لسه_مديون': 'not_paid', 'في_ذمته': 'not_paid', outstanding_amount: 'not_paid', betrag_offen: 'not_paid', 'لم_يسدد_بعد': 'not_paid', 'ما_دفعش_لسه': 'not_paid', 'الفلوس_ما_وصلتش': 'not_paid', 'التحويل_ما_وصلش': 'not_paid', waiting_for_payment: 'not_paid', 'في_انتظار_التحويل': 'not_paid', 'سدد_نصف_المبلغ': 'partial', paid_half_the_amount: 'partial', paid_partly: 'partial', 'جزء_من_المبلغ_اتدفع': 'partial', 'دفع_العربون': 'advance_payment', deposit_paid: 'advance_payment', anzahlung_geleistet: 'advance_payment', 'مجاني_تماما': 'exempted', completely_free: 'exempted', lesson_cancelled_today: 'cancelled', stunde_abgesagt: 'cancelled', 'اتأجلت_الحصه': 'scheduled', 'تأجيل_الحصه': 'scheduled', lesson_postponed: 'scheduled', 'الحصه_اتأجلت_لبكره': 'scheduled', stunde_vorbei: 'completed', 'حصه_مجدوله': 'scheduled', 'معاد_الحصه_الجايه': 'scheduled', lesson_booked: 'scheduled', terminiert: 'scheduled', gebucht: 'scheduled', 'حصه_محجوزه': 'scheduled', present_today: 'present', 'تأخر_عن_الحصه': 'late', 'zu_spät': 'late', 'غاب_عن_الحصه': 'absent', absent_today: 'absent', 'مش_موجود': 'absent', remote_lesson: 'online', virtuell: 'online', 'علي_زوم': 'online', semiannually: 'semiannual', twice_yearly: 'semiannual', annually: 'yearly', 'ثلاث_مرات_شهريا': 'three_times_monthly', 'ثلاث_مرات_في_الشهر': 'three_times_monthly', dreimal_im_monat: 'three_times_monthly', rent_income: 'income', 'إيجار_وارد': 'income', 'ايجار_وارد': 'income', refund_received: 'income', 'هديه_وارده': 'income', transport: 'expense', uber: 'expense', 'أوبر': 'expense', medicine: 'expense', 'دواء': 'expense', 'طبيب': 'expense', clothes: 'expense', shoes: 'expense', 'حذاء': 'expense', 'فاتوره_النت': 'expense', phone_bill: 'expense', 'فاتوره_الموبايل': 'expense', stationery: 'expense', 'أدوات_مكتبيه': 'expense', zakat: 'expense', 'سداد_قرض': 'expense', tuition: 'expense', 'مصروفات_دراسيه': 'expense', 'خلصت_حسابها': 'paid', 'حسابها_خلص': 'paid', 'خلص_حسابه': 'paid', paid_in_full_today: 'paid', rechnung_bezahlt: 'paid', 'تم_إرسال_المبلغ': 'paid', 'وصلني_التحويل': 'paid', 'سددت_حسابها': 'paid', 'لسه_ما_سددش': 'not_paid', 'لسه_ما_سددتش': 'not_paid', 'مبلغ_مستحق': 'not_paid', 'الدفع_لم_يصل': 'not_paid', 'دفع_نص': 'partial', 'سددت_نص': 'partial', paid_a_portion: 'partial', 'الحصه_فاتت': 'completed', 'حاضر_النهارده': 'present', 'حاضره_النهارده': 'present', nicht_anwesend: 'absent', online_class: 'online', 'وجه_لوجه': 'offline', 'أسبوع_وأسبوع_لا': 'biweekly', 'كل_أسبوعين_مره': 'biweekly', zweimal_wöchentlich: 'twice_weekly', '٣_مرات_أسبوعيا': 'thrice_weekly', dreimal_wöchentlich: 'thrice_weekly', 'كل_ست_شهور': 'semiannual', 'راتب_وارد': 'income', gehalt: 'income', 'prämie': 'income', 'فوايد_بنك': 'income', zinsen: 'income', lebensmittel: 'expense', electricity_bill: 'expense', 'فاتوره_الكهربا': 'expense', stromrechnung: 'expense', 'فاتوره_الميه': 'expense', wasserrechnung: 'expense', miete: 'expense', benzin: 'expense', doctor_visit: 'expense', arzt: 'expense', apotheke: 'expense', schulgeld: 'expense', tax: 'expense', 'ضرايب': 'expense', steuer: 'expense', versicherung: 'expense', spende: 'expense', repair: 'expense', 'تصليح': 'expense', reparatur: 'expense', friseur: 'expense', 'حولت_الفلوس': 'paid', 'دفعت_كله': 'paid', 'خلاص_دفعت': 'paid', bezahlt_worden: 'paid', geld_erhalten: 'paid', all_paid_up: 'paid', 'أنهت_الدفع': 'paid', 'انهت_الدفع': 'paid', 'لسه_مديونه': 'not_paid', 'عليها_فلوس': 'not_paid', 'المبلغ_لسه_ما_وصلش': 'not_paid', 'ما_وصلش_الدفع': 'not_paid', 'لسه_عليها_حساب': 'not_paid', 'لم_يتم_الدفع_بعد': 'not_paid', 'دفعت_شويه': 'partial', 'جزء_من_المبلغ': 'partial', paid_some: 'partial', 'كانت_موجوده_النهارده': 'present', anwesend_gewesen: 'present', 'ما_جاتش': 'absent', 'غابت_النهارده': 'absent', 'präsenzunterricht': 'offline', stunde_gehalten: 'completed', 'يوم_ويوم_لا': 'every_2_days', jeden_zweiten_tag: 'every_2_days', every_two_days: 'every_2_days', 'كل_تلات_أيام': 'every_3_days', 'كل_تلات_ايام': 'every_3_days', 'نص_سنوي': 'semiannual', provision: 'income', gewinn: 'income', mieteinnahme: 'income', verkauf: 'income', geschenk: 'income', fahrtkosten: 'expense', 'أكل': 'expense', essen: 'expense', kleidung: 'expense', 'موبايل': 'expense', handy: 'expense', 'bücher': 'expense', abo: 'expense', fitnessstudio: 'expense', 'zahlung_eingegangen': 'paid', 'betrag_erhalten': 'paid', 'paid_completely': 'paid', 'vollständig_bezahlt': 'paid', 'اتحصل_المبلغ': 'paid', 'حولت_المبلغ_كامل': 'paid', 'دفعت_الحساب_كله': 'paid', 'لسه_ما_دفعتش': 'not_paid', 'ما_سددتش': 'not_paid', 'لم_تسدد_بعد': 'not_paid', 'offene_rechnung': 'not_paid', 'owes_money': 'not_paid', 'الدفع_متأخر': 'not_paid', 'لسه_الحساب_مفتوح': 'not_paid', 'دفعت_جزء': 'partial', 'سددت_جزء': 'partial', 'partial_payment': 'partial', 'سداد_جزئي': 'partial', 'دفعت_شويه_من_الحساب': 'partial', 'جات_النهارده': 'present', 'كانت_حاضره': 'present', 'war_anwesend': 'present', 'attended_today': 'present', 'showed_up': 'present', 'غايبه_النهارده': 'absent', 'مش_موجوده_النهارده': 'absent', 'war_nicht_da': 'absent', 'failed_to_attend': 'absent', 'fernunterricht': 'online', 'online_unterricht': 'online', 'في_المركز': 'offline', 'stunde_stattgefunden': 'completed', 'unterricht_gehalten': 'completed', 'lesson_held': 'completed', 'الحصه_اتعملت': 'completed', 'تم_عقد_الحصه': 'completed', 'lesson_called_off': 'cancelled', 'كل_أربع_أيام': 'every_4_days', 'كل_اربع_ايام': 'every_4_days', 'alle_drei_tage': 'every_3_days', 'every_three_days': 'every_3_days', 'كل_خمس_أيام': 'every_5_days', 'كل_خمس_ايام': 'every_5_days', 'alle_fünf_tage': 'every_5_days', 'every_five_days': 'every_5_days', 'zweimal_pro_woche': 'twice_weekly', 'كل_تلات_شهور': 'quarterly', 'كل_نص_شهر': 'semimonthly', 'zuschuss': 'income', 'دعم': 'income', 'rückerstattung': 'income', 'dividende': 'income', 'أرباح_أسهم': 'income', 'nebeneinkommen': 'income', 'honorar': 'income', 'أتعاب': 'income', 'fahrkarte': 'expense', 'kaffee': 'expense', 'gasrechnung': 'expense', 'فاتوره_الغاز': 'expense', 'wartung': 'expense', 'büromaterial': 'expense', 'druckkosten': 'expense', 'werbung': 'expense', 'إعلانات': 'expense', 'تسويق': 'expense', 'marketing': 'expense', 'وقود': 'expense', 'reise': 'expense', 'فندق': 'expense', 'hotel': 'expense', 'betrag_überwiesen': 'paid', 'amount_received': 'paid', 'سددت_الحساب': 'paid', 'حسابها_اتسدد': 'paid', 'money_transferred': 'paid', 'الفلوس_اتحولت': 'paid', 'ausstehende_zahlung': 'not_paid', 'الفاتوره_مفتوحه': 'not_paid', 'لسه_الفاتوره_مفتوحه': 'not_paid', 'offener_posten': 'not_paid', 'balance_still_owed': 'not_paid', 'دفعت_نص_الحساب': 'partial', 'سددت_نصف_الحساب': 'partial', 'half_of_it_paid': 'partial', 'دفعت_ربع_المبلغ': 'partial', 'حضرت_النهارده': 'present', 'وصلت_الحصه': 'present', 'sie_war_da': 'present', 'she_attended': 'present', 'ما_جاتش_النهارده': 'absent', 'did_not_show_up': 'absent', 'هي_ما_جاتش': 'absent', 'zoom_unterricht': 'online', 'video_lesson': 'online', 'حصه_فيديو': 'online', 'عن_طريق_النت': 'online', 'الدرس_خلص': 'completed', 'stunde_ausgefallen': 'cancelled', 'free_lesson': 'exempted', 'حصه_مجانيه': 'exempted', 'معفيه_من_الدفع': 'exempted', 'كل_ست_أيام': 'every_6_days', 'كل_ست_ايام': 'every_6_days', 'alle_sechs_tage': 'every_6_days', 'every_six_days': 'every_6_days', 'كل_عشر_أيام': 'every_10_days', 'كل_عشر_ايام': 'every_10_days', 'كل_أربع_شهور': 'every_4_months', 'كل_اربع_شهور': 'every_4_months', 'alle_vier_monate': 'every_4_months', 'every_four_months': 'every_4_months', 'كل_خمس_شهور': 'every_5_months', 'alle_fünf_monate': 'every_5_months', 'every_five_months': 'every_5_months', 'راتب_شهري': 'income', 'gehaltseingang': 'income', 'دخل_شهري': 'income', 'schulmaterial': 'expense', 'أدوات_مدرسيه': 'expense', 'ضريبه': 'expense', 'رسوم_بنكيه': 'expense', 'bankgebühren': 'expense', 'medikamente': 'expense', 'إيجار_شقه': 'expense', 'geschenke': 'expense', 'مصاريف_بيت': 'expense', 'supermarkt': 'expense', 'versicherungsbeitrag': 'expense', 'اشتراك_شهري': 'expense' , payment_cleared: 'paid', 'تم_استلام_الدفع': 'paid', 'überweisung_erhalten': 'paid', cash_handed_over: 'paid', 'betrag_fällig': 'not_paid', 'المبلغ_مستحق': 'not_paid', 'لسه_عليهم_فلوس': 'not_paid', 'دفعت_تلت_المبلغ': 'partial', a_third_paid: 'partial', ein_drittel_bezahlt: 'partial', 'دفعت_معظم_المبلغ': 'partial', 'هي_موجوده': 'present', she_showed_up: 'present', 'حاضره_معانا': 'present', 'هي_غايبه': 'absent', she_was_away: 'absent', fehlte_heute: 'absent', 'حصه_جوجل_ميت': 'online', teams_unterricht: 'online', 'الدرس_اتعمل': 'completed', 'الدرس_اتلغي': 'cancelled', kostenlose_stunde: 'exempted', no_charge_lesson: 'exempted', 'كل_سبع_أيام': 'every_7_days', 'كل_سبع_ايام': 'every_7_days', every_seven_days: 'every_7_days', alle_sieben_tage: 'every_7_days', 'كل_تمن_أيام': 'every_8_days', 'كل_تمن_ايام': 'every_8_days', every_eight_days: 'every_8_days', alle_acht_tage: 'every_8_days', 'كل_سبع_شهور': 'every_7_months', every_seven_months: 'every_7_months', alle_sieben_monate: 'every_7_months', 'كل_تمن_شهور': 'every_8_months', every_eight_months: 'every_8_months', alle_acht_monate: 'every_8_months', bonus_payment: 'income', 'مكافأه_شهريه': 'income', 'كورسات': 'expense', weiterbildung: 'expense', 'أكل_وشرب': 'expense', geld_eingegangen: 'paid', rechnung_beglichen: 'paid', 'دفعت_كاش_النهارده': 'paid', paid_via_instapay: 'paid', 'حولت_انستاباي': 'paid', 'الرصيد_لسه_مفتوح': 'not_paid', 'في_ذمتها_مبلغ': 'not_paid', 'في_ذمته_مبلغ': 'not_paid', 'دفعت_جزء_بسيط': 'partial', small_part_paid: 'partial', einen_teil_bezahlt: 'partial', joined_the_lesson: 'present', 'ما_وصلتش': 'absent', did_not_show: 'absent', skype_lesson: 'online', 'حصه_فيس_تايم': 'online', 'مفيش_حصه_النهارده': 'cancelled', 'حصه_تجريبيه_مجانيه': 'exempted', trial_lesson_free: 'exempted', schnupperstunde_kostenlos: 'exempted', 'كل_تسع_أيام': 'every_9_days', 'كل_تسع_ايام': 'every_9_days', every_nine_days: 'every_9_days', alle_neun_tage: 'every_9_days', 'كل_تسع_شهور': 'every_9_months', every_nine_months: 'every_9_months', alle_neun_monate: 'every_9_months', 'كل_عشر_شهور': 'every_10_months', every_ten_months: 'every_10_months', alle_zehn_monate: 'every_10_months', 'فوايد': 'income', bank_interest: 'income', 'اشتراك_نت': 'expense', internet_subscription: 'expense', handyvertrag: 'expense', 'اشتراك_موبايل': 'expense' /* R53 paid/owing/att/platform/freq/finance-cat */ /* R52 paid/owing/att/platform/freq/finance-cat */ /* R51 paid/owing/att/platform/freq/finance-cat */ /* R50 paid/owing/att/platform/freq/finance-cat */ /* R49 paid/owing/att/platform/freq/finance-cat */ /* R48 paid/owing/att/platform/freq/finance-cat */ /* R47 settled/owing/postponed/att/platform/freq/finance-cat */ /* R46 paid-in-full/owing/att/platform/freq/finance-cat */ /* R45 transfer-received/owing/exempt/cancelled/att/platform/freq/finance-cat */ /* R44 beglichen/owes/fällt-aus/zoom/freq/finance-cat */ /* R43 settled/owing/scholarship/called-off/freq/finance-cat */ /* R42 cancelled-by/refund/on-hold/freq/finance-cat */ /* R41 postponed/held/en-de-pay/att/platform/finance/freq */ /* R40 german/definite/plural/received/finance/freq */ /* R39 folded keys */ /* R39 phrases/folding */ /* R38b verb forms */ }; // R38 settled/free/excused/online
const normTok24 = (v: unknown): string => { const t = typeof v === 'string' ? v.normalize('NFKC').trim().toLowerCase().replace(/[\u064B-\u0652\u0670\u0640\u200B-\u200F\uFEFF]/g, '').replace(/[\s-]+/g, '_').replace(/^[^a-z0-9\u00C0-\u024F\u0600-\u06FF]+/u, '').replace(/[^a-z0-9\u00C0-\u024F\u0600-\u06FF]+$/u, '').replace(/ة/g, 'ه').replace(/ى/g, 'ي') : ''; return TOK35[t] || t; }; // R35 Arabic/synonym tokens

export interface StudentListStats {
  attendanceRate: number; homeworkRate: number; avgDictation: number; avgExam: number;
}

/**
 * R23R24: completed-lesson sort stats, extracted pure. Variant
 * status/attendance/homework tokens equal canonical; deleted
 * spellings (isDeleted/deletedAt) are absent while deleted:'false'
 * lives; homework 'none' (none set) is skipped like the parent
 * report, not counted undone; string/Arabic grades read, boolean
 * grade is not 1 and the -1 sentinel stays excluded.
 */
export function computeStudentListStats(
  activeStudents: any[], lessons: any[],
): Map<string, StudentListStats> {
  const map = new Map<string, StudentListStats>();
  // R37: a duplicated lesson row double-counted attendance/homework.
  const seenLesson37 = new Set<string>();
  const completedLessons = (lessons || []).filter(
    (l: any) => {
      if (!l || isDeletedRecord(l) || normTok24(l.status) !== 'completed' || !l.report) return false;
      const id37 = String(l.id ?? '').trim();
      if (id37) { if (seenLesson37.has(id37)) return false; seenLesson37.add(id37); }
      return true;
    });
  // R37: padded per-student map keys dropped att/hw/grades.
  const mapVal37 = (map: any, id: unknown): any => {
    if (!map || typeof map !== 'object') return undefined;
    if (map[id as string] !== undefined) return map[id as string];
    return Object.entries(map).find(([k]) => k.trim() === String(id ?? '').trim())?.[1];
  };
  const groupStudentsMap = new Map<string, any[]>();
  (activeStudents || []).forEach((s: any) => {
    // Two-groups: member of primary + extra groups.
    for (const gid of getStudentGroupIds(s)) {
      const arr = groupStudentsMap.get(gid) || [];
      arr.push(s);
      groupStudentsMap.set(gid, arr);
    }
  });
  const studentLessonsMap = new Map<string, any[]>();
  for (const l of completedLessons) {
    if (l.groupId && groupStudentsMap.has(l.groupId)) {
      for (const member of groupStudentsMap.get(l.groupId)!) {
        // P3-12: never credit lessons from before the student joined.
        if (isLessonBeforeStudentJoinedGroup(l, member, l.groupId)) continue;
        const arr = studentLessonsMap.get(member.id) || [];
        arr.push(l);
        studentLessonsMap.set(member.id, arr);
      }
    } else if (l.studentId) {
      const arr = studentLessonsMap.get(l.studentId) || [];
      arr.push(l);
      studentLessonsMap.set(l.studentId, arr);
    }
  }
  for (const s of activeStudents || []) {
    const sLessons = studentLessonsMap.get(s.id) || [];
    let presentCount = 0; let attendanceTotal = 0;
    let homeworkCount = 0; let homeworkTotal = 0;
    let dictSum = 0; let dictCount = 0;
    let examSum = 0; let examCount = 0;
    for (const l of sLessons) {
      // P3-12: a missing per-student entry is NOT 'present'.
      const att = normTok24(mapVal37(l.report?.studentAttendance, s.id) ??
        (l.studentId === s.id ? l.report?.attendanceStatus : undefined));
      if (att === 'present' || att === 'late' || att === 'absent') {
        attendanceTotal++;
        if (att !== 'absent') presentCount++;
      }
      let hw = normTok24(mapVal37(l.report?.studentHomeworkDone, s.id)); // R37 نعم/لا via TOK
      if (!hw && l.studentId === s.id) {
        const hs = normTok24(l.report?.homeworkStatus);
        if (hs === 'completed') hw = 'yes';
        else if (hs === 'not_completed') hw = 'no';
      }
      if (hw === 'yes' || hw === 'no') { // 'none'/missing skipped
        homeworkTotal++;
        if (hw === 'yes') homeworkCount++;
      }
      const dg = parseHumanNumber(mapVal37(l.report?.studentDictationGrade, s.id));
      if (Number.isFinite(dg) && dg >= 0) { dictSum += dg; dictCount++; }
      const eg = parseHumanNumber(mapVal37(l.report?.studentExamGrade, s.id));
      if (Number.isFinite(eg) && eg >= 0) { examSum += eg; examCount++; }
    }
    map.set(s.id, {
      attendanceRate: attendanceTotal > 0 ? (presentCount / attendanceTotal) * 100 : 0,
      homeworkRate: homeworkTotal > 0 ? (homeworkCount / homeworkTotal) * 100 : 0,
      avgDictation: dictCount > 0 ? dictSum / dictCount : 0,
      avgExam: examCount > 0 ? examSum / examCount : 0,
    });
  }
  return map;
}

/**
 * R23R24: a student's current mode from their LATEST live lesson.
 * Array order decided before (an old online row after a newer
 * offline row flipped the summary/filter), and variant
 * type/status/deleted spellings read raw. Identity by studentId
 * only (Review21 — a name key merges the three Judys).
 */
export function buildStudentLessonOnlineMap(lessons: any[]): Map<string, boolean> {
  const map = new Map<string, boolean>();
  const latestKey = new Map<string, string>();
  for (const l of lessons || []) {
    if (!l || !l.studentId || !normTok24(l.type)) continue;
    if (isDeletedRecord(l) || normTok24(l.status) === 'cancelled') continue;
    const key = `${normalizeDateToISO(String(l.date || ''))}T${String(l.time || '')}`;
    if (key < (latestKey.get(l.studentId) || '')) continue;
    latestKey.set(l.studentId, key);
    map.set(l.studentId, isOnlineModeToken(l.type));
  }
  return map;
}

export const StudentsView: React.FC = () => {
  const { 
    students, groups, profile, lessons, getFullLessonsSnapshot, payments, language,
    setIsAddStudentModalOpen, setIsAddGroupModalOpen,
    deleteStudent, deleteStudentsBulk, deleteStudentsByGroup, moveStudent, moveStudentsBulk,
    archiveStudent, deleteGroup, archiveGroup,
    updateStudent, updateGroup, t, _t,
    globalSearchTarget, setGlobalSearchTarget
  } = useApp();

  // Helper for inline translations
  

  const [activeSegment, setActiveSegment] = useState<'summary' | 'students' | 'groups' | 'archive'>('summary');
  usePendingSub('students',(sub)=>setActiveSegment(sub as any),TAB_SUBS.students);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedGrade, setSelectedGrade] = useState<string>('all');
  const [selectedMode, setSelectedMode] = useState<'all' | 'online' | 'offline'>('all');
  const [selectedGroupDay, setSelectedGroupDay] = useState<string>('all');

  const [selectedStudent, setSelectedStudent] = useState<Student | null>(null);

  // Keep selectedStudent synchronized with AppContext updates
  React.useEffect(() => {
    if (selectedStudent) {
      const updated = students.find(s => s.id === selectedStudent.id);
      if (updated && updated !== selectedStudent) {
        setSelectedStudent(updated);
      }
    }
  }, [students]);
  const [selectedStudentTab, setSelectedStudentTab] = useState<'overview' | 'attendance' | 'scores' | 'payments' | 'files' | 'certificates' | 'recordings' | 'edit'>('overview');
  const [selectedGroupInitialTab, setSelectedGroupInitialTab] = useState<'details' | 'recordings'>('details');
  const [activeMenuId, setActiveMenuId] = useState<string | null>(null);
  const [selectedGroup, setSelectedGroup] = useState<Group | null>(null);

  // R15-36: a global-search result opens the student/group itself.
  React.useEffect(() => {
    if (!globalSearchTarget) return;
    if (globalSearchTarget.kind === 'student') {
      const target = students.find((st) => st.id === globalSearchTarget.id && !isDeletedRecord(st)); // R23R23
      if (target) {
        setSelectedStudentTab('overview');
        setSelectedStudent(target);
      } else {
        // Pass11 P3-1: nothing opened — release the search
        // singleton so the next queued tap is not held forever.
        releaseDeferredSingleton('search');
      }
      setGlobalSearchTarget(null);
    } else if (globalSearchTarget.kind === 'group') {
      const target = groups.find((g) => g.id === globalSearchTarget.id && !isDeletedRecord(g)); // R23R23
      if (target) {
        setSelectedGroupInitialTab('details');
        setSelectedGroup(target);
      } else {
        releaseDeferredSingleton('search');
      }
      setGlobalSearchTarget(null);
    }
  }, [globalSearchTarget, students, groups, setGlobalSearchTarget]);

  // Pass11 P3-1: globalSearchTarget/profile is a singleton — hold
  // the 'search' group while a student/group profile is open (by
  // search or by hand); closing it reveals the next queued tap.
  // Only a non-null -> null transition releases, so the initial
  // mount (both null, target not yet consumed) cannot flush early.
  const searchProfileWasOpenRef = React.useRef(false);
  React.useEffect(() => {
    const open = !!selectedStudent || !!selectedGroup;
    if (open) {
      searchProfileWasOpenRef.current = true;
      holdDeferredSingleton('search');
    } else if (searchProfileWasOpenRef.current) {
      searchProfileWasOpenRef.current = false;
      releaseDeferredSingleton('search');
    }
  }, [selectedStudent, selectedGroup]);
  // Unmounting with a profile open (tab switch on desktop) must
  // not strand the held search singleton.
  React.useEffect(() => () => {
    if (searchProfileWasOpenRef.current) releaseDeferredSingleton('search');
  }, []);
  const [isAiImportModalOpen, setIsAiImportModalOpen] = useState(false);
  const [isGenderAssignModalOpen, setIsGenderAssignModalOpen] = useState(false);
  const [isStudentPhoneSyncModalOpen, setIsStudentPhoneSyncModalOpen] = useState(false);
  const [isContactsModalOpen, setIsContactsModalOpen] = useState(false);
  const [isBulkCertificatesModalOpen, setIsBulkCertificatesModalOpen] = useState(false);
  const [isGroupAnalyticsModalOpen, setIsGroupAnalyticsModalOpen] = useState(false);
  const [isRandomPickerModalOpen, setIsRandomPickerModalOpen] = useState(false);
  const [isWhatsAppQueueOpen, setIsWhatsAppQueueOpen] = useState(false);
  const [isBulkWhatsAppQueueOpen, setIsBulkWhatsAppQueueOpen] = useState(false);

  // Student transfer & group clear states
  const [studentToMove, setStudentToMove] = useState<Student | null>(null);
  const [targetGroupIdForMove, setTargetGroupIdForMove] = useState<string>('');
  const [groupToClearStudents, setGroupToClearStudents] = useState<Group | null>(null);
  const [selectedStudentIds, setSelectedStudentIds] = useState<string[]>([]);
  const [isBulkMoveModalOpen, setIsBulkMoveModalOpen] = useState(false);
  const [bulkMoveTargetGroupId, setBulkMoveTargetGroupId] = useState<string>('');

  const [deleteTarget, setDeleteTarget] = useState<{
    type: 'student' | 'group';
    id: string;
    name: string;
  } | null>(null);

  const [cascadeTarget, setCascadeTarget] = useState<{
    id: string;
    name: string;
  } | null>(null);

  const GERMAN_WEEKDAYS = [
    { short: 'Mo', full: 'Montag', dayNum: 1 },
    { short: 'Di', full: 'Dienstag', dayNum: 2 },
    { short: 'Mi', full: 'Mittwoch', dayNum: 3 },
    { short: 'Do', full: 'Donnerstag', dayNum: 4 },
    { short: 'Fr', full: 'Freitag', dayNum: 5 },
    { short: 'Sa', full: 'Samstag', dayNum: 6 },
    { short: 'So', full: 'Sonntag', dayNum: 0 },
  ];

  const matchGroupDay = (group: Group, dayFilter: string): boolean => {
    if (!dayFilter || dayFilter === 'all') return true;
    if (!group.scheduleDays || group.scheduleDays.length === 0) return false;

    const targetDayNum = dayFilter === 'today' ? new Date().getDay() : getDayNumber(dayFilter);
    if (targetDayNum === -1) return true;

    return group.scheduleDays.some(d => getDayNumber(d) === targetDayNum);
  };

  // Round-6: legacy archived:true (status 'active') is archived —
  // Boody/portal already treat it so; the lists must agree or the
  // student is active here while their portal link is revoked.
  const activeStudents = useMemo(() => students.filter(s => isLiveActiveRecord(s)), [students]); // R23R23 variants
  const archivedStudents = useMemo(() => students.filter(s => isArchivedRecord(s)), [students]); // R23R23

  // Round-7: group-side legacy archived:true counts too, mirroring
  // the student lists above — otherwise such a group is active here
  // (bulk-move target, counts) while archived by its flag.
  const activeGroups = useMemo(() => groups.filter(g => isLiveActiveRecord(g)), [groups]); // R23R23
  const archivedGroups = useMemo(() => groups.filter(g => isArchivedRecord(g)), [groups]); // R23R23

  // Review20 pass11 P3-11: prune bulk selection to live active
  // students — archived/deleted/filtered-out ids must not be counted
  // or acted on (bulk move/delete/WhatsApp queue).
  React.useEffect(() => {
    setSelectedStudentIds(prev => {
      const activeIds = new Set(activeStudents.map(s => s.id));
      const pruned = prev.filter(id => activeIds.has(id));
      return pruned.length === prev.length ? prev : pruned;
    });
  }, [activeStudents]);

  // S8-79: restore re-links what archiving severed (archivedGroupId),
  // or warns when the link cannot be restored.
  const handleRestoreStudent = (student: Student) => {
    const target = student.archivedGroupId
      ? groups.find(g => g.id === student.archivedGroupId && isLiveActiveRecord(g)) // R23R23
      : undefined;
    const restored = updateStudent(student.id, {
      status: 'active',
      // Round-6: clear the legacy flag too, or a restored
      // archived:true student stays archived everywhere.
      archived: false,
      groupId: target ? target.id : '',
      archivedGroupId: ''
    } as any);
    if (!restored) return; // duplicate-name veto already toasted (P2-3)
    // Round11: restore never revives the old portal link —
    // revoke unconditionally (AppContext does too; idempotent).
    void revokePortalAccessForArchivedStudent(student.id).then(() => requestPortalRepublish());
    if (student.archivedGroupId && !target) {
      inAppToast(_t('تمت استعادة الطالب بدون مجموعة — مجموعته السابقة غير متاحة', 'Student restored without a group — previous group unavailable', 'Schüler ohne Gruppe wiederhergestellt'));
    }
  };
  const handleRestoreGroup = (group: Group) => {
    // Round-7: clear the legacy flag too, or a restored
    // archived:true group stays archived in the lists above.
    updateGroup(group.id, { status: 'active', archived: false, archivedBatchAt: undefined } as any);
    // P2-2: only the batch this group's archive took — a student
    // archived individually before stays archived. P2-3: skip a
    // batch member whose name now collides in the group.
    const batch = selectGroupArchiveRestoreBatch(students, group);
    const linked: Student[] = [];
    const batchNames = new Set<string>();
    for (const s of batch) {
      // Discovery A3: same normalization as every duplicate guard —
      // an Arabic respelling must not restore into a collision.
      const key = normalizeStudentNameForGuard(s.name);
      const collides = key && (batchNames.has(key) || students.some(o =>
        o.id !== s.id && isLiveActiveRecord(o) && o.groupId === group.id && // R23R23
        normalizeStudentNameForGuard(o.name) === key));
      if (collides) continue;
      if (key) batchNames.add(key);
      linked.push(s);
    }
    // Review21: count only restores that actually landed — a
    // duplicate-name veto returns false and the toast overcounted.
    const restoredCount = linked.filter(s => {
      const ok = updateStudent(s.id, { status: 'active', archived: false, groupId: group.id, archivedGroupId: '' } as any);
      // Round11: batch restore never revives old portal links.
      if (ok) {
        void revokePortalAccessForArchivedStudent(s.id).then(() => requestPortalRepublish());
      }
      return ok;
    }).length;
    const skippedCount = batch.length - restoredCount;
    // Future lessons were soft-deleted on archive and are NOT revived.
    inAppToast(_t(`تمت استعادة المجموعة و${restoredCount} طالب${skippedCount ? ` — ${skippedCount} طالب لم يُستعد (اسم مكرر في المجموعة)` : ''} — الحصص القادمة المحذوفة عند الأرشفة لم تُستعد`, `Group and ${restoredCount} student(s) restored${skippedCount ? ` — ${skippedCount} not restored (duplicate name in group)` : ''} — lessons deleted on archive were not revived`, 'Gruppe wiederhergestellt — gelöschte Stunden nicht wiederhergestellt'));
  };

  // R23R24: archived/deleted group doesn't exist — it must not
  // drive an active student's online mode or search match.
  const groupMap = useMemo(() => {
    const map = new Map<string, Group>();
    activeGroups.forEach(g => map.set(g.id, g));
    return map;
  }, [activeGroups]);

  const groupStudentCountMap = useMemo(() => {
    const map = new Map<string, number>();
    activeStudents.forEach(s => {
      for (const gid of getStudentGroupIds(s)) {
        map.set(gid, (map.get(gid) || 0) + 1);
      }
    });
    return map;
  }, [activeStudents]);

  const studentLessonOnlineMap = useMemo(
    () => buildStudentLessonOnlineMap(lessons), [lessons]); // R23R24

  const unassignedGenderCount = useMemo(() => {
    return activeStudents.filter(s => !resolveExplicitStudentGender(s.gender)).length; // R23R24
  }, [activeStudents]);

  // Ultra-compact student summary calculation (Gender, Grades, Groups, Totals, Online/Offline)
  const studentSummary = useMemo(() => {
    const totalActive = activeStudents.length;
    let boysCount = 0;
    let girlsCount = 0;
    let onlineCount = 0;
    let offlineCount = 0;
    const gradeMap: Record<string, { total: number; boys: number; girls: number; online: number; offline: number }> = {};

    activeStudents.forEach(s => {
      const isGirl = getStudentGender(s) === 'female'; // R23R24 variants
      if (isGirl) girlsCount++;
      else boysCount++;

      // Check online / offline status via O(1) maps
      let isOnline = false;
      if (s.groupId && groupMap.has(s.groupId)) {
        isOnline = isOnlineModeToken(groupMap.get(s.groupId)?.type); // R23R24
      } else {
        isOnline = studentLessonOnlineMap.get(s.id) || false;
      }

      if (isOnline) {
        onlineCount++;
      } else {
        offlineCount++;
      }

      const g = normalizeGradeToken(s.grade) || _t('بدون مرحلة', 'No Grade', 'Ohne Klasse'); // R23R24
      if (!gradeMap[g]) {
        gradeMap[g] = { total: 0, boys: 0, girls: 0, online: 0, offline: 0 };
      }
      gradeMap[g].total++;
      if (isGirl) {
        gradeMap[g].girls++;
      } else {
        gradeMap[g].boys++;
      }
      if (isOnline) {
        gradeMap[g].online++;
      } else {
        gradeMap[g].offline++;
      }
    });

    let inGroups = 0; // Students in multi-student groups (>= 2 students)
    let individual = 0; // Students in private 1-on-1 (group with 1 student or no group)

    activeStudents.forEach(s => {
      if (s.groupId && (groupStudentCountMap.get(s.groupId) || 0) >= 2) {
        inGroups++;
      } else {
        individual++;
      }
    });

    const multiStudentGroupsCount = activeGroups.filter(g => (groupStudentCountMap.get(g.id) || 0) >= 2).length;
    const privateGroupsCount = activeGroups.filter(g => (groupStudentCountMap.get(g.id) || 0) <= 1).length;

    const sortedGrades = Object.entries(gradeMap).sort((a, b) => b[1].total - a[1].total);

    const boysPct = totalActive > 0 ? Math.round((boysCount / totalActive) * 100) : 0;
    const girlsPct = totalActive > 0 ? 100 - boysPct : 0;

    const onlinePct = totalActive > 0 ? Math.round((onlineCount / totalActive) * 100) : 0;
    const offlinePct = totalActive > 0 ? 100 - onlinePct : 0;

    const inGroupsPct = totalActive > 0 ? Math.round((inGroups / totalActive) * 100) : 0;
    const individualPct = totalActive > 0 ? 100 - inGroupsPct : 0;

    const onlineGroupsCount = activeGroups.filter(g => isOnlineModeToken(g.type)).length; // R23R24
    const offlineGroupsCount = activeGroups.filter(g => normTok24(g.type) === 'offline').length; // R23R24

    return {
      totalActive,
      boysCount,
      girlsCount,
      boysPct,
      girlsPct,
      onlineCount,
      offlineCount,
      onlinePct,
      offlinePct,
      inGroups,
      individual,
      inGroupsPct,
      individualPct,
      onlineGroupsCount,
      offlineGroupsCount,
      multiStudentGroupsCount,
      privateGroupsCount,
      totalGroups: activeGroups.length,
      archivedTotal: archivedStudents.length,
      sortedGrades,
    };
  }, [activeStudents, activeGroups, archivedStudents, groupMap, groupStudentCountMap, studentLessonOnlineMap, _t]);

  const [studentSortBy, setStudentSortBy] = useState<'name' | 'attendance' | 'homework' | 'dictation' | 'exam'>('name');

  // Single-pass memoized student stats calculation (R23R24 pure helper)
  const studentStatsMap = useMemo(() => {
    if (studentSortBy === 'name') return new Map<string, StudentListStats>();
    return computeStudentListStats(activeStudents, lessons);
  }, [activeStudents, lessons, studentSortBy]);

  const filteredStudents = useMemo(() => {
    const term = normalizeSearchText(searchTerm);
    return activeStudents.filter(s => {
      const studentGroup = s.groupId ? groupMap.get(s.groupId) : undefined;
      const matchesSearch = !term ||
                            normalizeSearchText(s.name).includes(term) || 
                            normalizeSearchText(s.certificateName).includes(term) ||
                            normalizeSearchText(s.parentName).includes(term) ||
                            normalizeSearchText(s.studentPhone).includes(term) ||
                            normalizeSearchText(s.parentPhone).includes(term) ||
                            normalizeSearchText(s.grade).includes(term) ||
                            (studentGroup && normalizeSearchText(studentGroup.name).includes(term));
      const matchesGrade = selectedGrade === 'all' || normalizeGradeToken(s.grade) === normalizeGradeToken(selectedGrade); // R23R24

      let isOnline = false;
      if (studentGroup) {
        isOnline = isOnlineModeToken(studentGroup.type); // R23R24
      } else {
        isOnline = studentLessonOnlineMap.get(s.id) || false;
      }
      const matchesMode = selectedMode === 'all' || (selectedMode === 'online' ? isOnline : !isOnline);

      return matchesSearch && matchesGrade && matchesMode;
    });
  }, [activeStudents, groupMap, studentLessonOnlineMap, searchTerm, selectedGrade, selectedMode]);

  const sortedStudents = useMemo(() => {
    if (studentSortBy === 'name') {
      return [...filteredStudents].sort((a, b) => (a.name || '').localeCompare(b.name || ''));
    }
    return [...filteredStudents].sort((a, b) => {
      const statsA = studentStatsMap.get(a.id) || { attendanceRate: 0, homeworkRate: 0, avgDictation: 0, avgExam: 0 };
      const statsB = studentStatsMap.get(b.id) || { attendanceRate: 0, homeworkRate: 0, avgDictation: 0, avgExam: 0 };

      if (studentSortBy === 'attendance') {
        return statsB.attendanceRate - statsA.attendanceRate;
      }
      if (studentSortBy === 'homework') {
        return statsB.homeworkRate - statsA.homeworkRate;
      }
      if (studentSortBy === 'dictation') {
        return statsB.avgDictation - statsA.avgDictation;
      }
      if (studentSortBy === 'exam') {
        return statsB.avgExam - statsA.avgExam;
      }
      return 0;
    });
  }, [filteredStudents, studentSortBy, studentStatsMap]);

  const filteredGroups = useMemo(() => {
    const term = normalizeSearchText(searchTerm); // Fix165-L
    return activeGroups.filter(g => {
      const matchesSearch = !term ||
                            normalizeSearchText(g.name).includes(term) ||
                            normalizeSearchText(g.grade).includes(term);
      const matchesGrade = selectedGrade === 'all' || normalizeGradeToken(g.grade) === normalizeGradeToken(selectedGrade); // R23R24
      const matchesDay = matchGroupDay(g, selectedGroupDay);
      const matchesMode = selectedMode === 'all' || (selectedMode === 'online' ? isOnlineModeToken(g.type) : normTok24(g.type) === 'offline'); // R23R24
      return matchesSearch && matchesGrade && matchesDay && matchesMode;
    });
  }, [activeGroups, searchTerm, selectedGrade, selectedGroupDay, selectedMode]);

  const filteredArchivedStudents = useMemo(() => {
    const term = normalizeSearchText(searchTerm); // Fix165-L
    return archivedStudents.filter(s => {
      return !term || normalizeSearchText(s.name).includes(term) || normalizeSearchText(s.parentName).includes(term);
    });
  }, [archivedStudents, searchTerm]);

  const filteredArchivedGroups = useMemo(() => {
    const term = normalizeSearchText(searchTerm); // Fix165-L
    return archivedGroups.filter(g => {
      return !term || normalizeSearchText(g.name).includes(term);
    });
  }, [archivedGroups, searchTerm]);

  // Pagination states
  const [studentsPage, setStudentsPage] = useState(1);
  const [studentsPageSize, setStudentsPageSize] = useState(15);

  const [groupsPage, setGroupsPage] = useState(1);
  const [groupsPageSize, setGroupsPageSize] = useState(12);

  const [archivedStudentsPage, setArchivedStudentsPage] = useState(1);
  const [archivedStudentsPageSize, setArchivedStudentsPageSize] = useState(15);

  React.useEffect(() => {
    setStudentsPage(1);
    setGroupsPage(1);
    setArchivedStudentsPage(1);
  }, [searchTerm, selectedGrade, selectedMode, selectedGroupDay, studentSortBy]);

  const totalStudentPages = Math.max(1, Math.ceil(sortedStudents.length / studentsPageSize));
  const safeStudentsPage = Math.min(Math.max(1, studentsPage), totalStudentPages);
  const paginatedStudents = useMemo(() => {
    const start = (safeStudentsPage - 1) * studentsPageSize;
    return sortedStudents.slice(start, start + studentsPageSize);
  }, [sortedStudents, safeStudentsPage, studentsPageSize]);

  const totalGroupPages = Math.max(1, Math.ceil(filteredGroups.length / groupsPageSize));
  const safeGroupsPage = Math.min(Math.max(1, groupsPage), totalGroupPages);
  const paginatedGroups = useMemo(() => {
    const start = (safeGroupsPage - 1) * groupsPageSize;
    return filteredGroups.slice(start, start + groupsPageSize);
  }, [filteredGroups, safeGroupsPage, groupsPageSize]);

  const totalArchivedStudentPages = Math.max(1, Math.ceil(filteredArchivedStudents.length / archivedStudentsPageSize));
  const safeArchivedStudentsPage = Math.min(Math.max(1, archivedStudentsPage), totalArchivedStudentPages);
  const paginatedArchivedStudents = useMemo(() => {
    const start = (safeArchivedStudentsPage - 1) * archivedStudentsPageSize;
    return filteredArchivedStudents.slice(start, start + archivedStudentsPageSize);
  }, [filteredArchivedStudents, safeArchivedStudentsPage, archivedStudentsPageSize]);

  return (
    <div className="space-y-2">
      {/* Top Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 sm:gap-3">
        <h2 className="text-sm sm:text-base font-black text-text-main flex items-center gap-1.5 sm:gap-2">
          <Users className="w-4 h-4 sm:w-5 sm:h-5 text-primary shrink-0" />
          <span>{t('students_and_groups_title')}</span>
        </h2>

        {/* Action Buttons in ONE Single Row - Icon-Only with Unified App Theme Color */}
        <div className="flex flex-wrap items-center gap-1 sm:gap-2 shrink-0 max-w-full">
          {/* 1. Add Student (Primary Theme) */}
          <button
            type="button"
            onClick={() => setIsAddStudentModalOpen(true)}
            className=" p-1.5 bg-primary hover:bg-primary-hover active:scale-95 text-primary-fg rounded-xl transition-all flex items-center justify-center cursor-pointer shadow-xs shrink-0"
            title={_t('إضافة طالب جديد', 'Add New Student', 'Neuen Schüler hinzufügen')}
            aria-label={_t('إضافة طالب جديد', 'Add New Student', 'Neuen Schüler hinzufügen')}
          >
            <UserPlus className="w-4 h-4 shrink-0" />
          </button>

          {/* 2. Add Group (Unified Theme) */}
          <button
            type="button"
            onClick={() => setIsAddGroupModalOpen(true)}
            className=" p-1.5 bg-surface hover:bg-surface-hover active:scale-95 text-primary border border-surface-border rounded-xl transition-all flex items-center justify-center cursor-pointer shrink-0"
            title={_t('إضافة مجموعة جديدة', 'Add New Group', 'Neue Gruppe hinzufügen')}
            aria-label={_t('إضافة مجموعة جديدة', 'Add New Group', 'Neue Gruppe hinzufügen')}
          >
            <Plus className="w-4 h-4 shrink-0 text-primary" />
          </button>

          {!isRedundantScreenHidden('ai_import') && (<>
          {/* 3. AI Import (Unified Theme) */}
          <button
            type="button"
            onClick={() => setIsAiImportModalOpen(true)}
            className=" p-1.5 bg-surface hover:bg-surface-hover active:scale-95 text-primary border border-surface-border rounded-xl transition-all flex items-center justify-center cursor-pointer shrink-0"
            title={_t('استيراد طلاب المجموعة بالذكاء الاصطناعي', 'AI Group Import', 'KI-Gruppenimport')}
            aria-label={_t('استيراد طلاب المجموعة بالذكاء الاصطناعي', 'AI Group Import', 'KI-Gruppenimport')}
          >
            <Bot className="w-4 h-4 shrink-0 text-primary" />
          </button>
          </>)}

          {!isRedundantScreenHidden('quick_gender') && (<>
          {/* 4. Gender Assign (Unified Theme) */}
          <button
            type="button"
            onClick={() => setIsGenderAssignModalOpen(true)}
            className=" p-1.5 bg-surface hover:bg-surface-hover active:scale-95 text-primary border border-surface-border rounded-xl transition-all flex items-center justify-center cursor-pointer shrink-0 relative"
            title={_t('تحديد جنس الطلاب (ولد / بنت)', 'Assign Student Gender', 'Geschlecht zuweisen')}
            aria-label={_t('تحديد جنس الطلاب (ولد / بنت)', 'Assign Student Gender', 'Geschlecht zuweisen')}
          >
            <UserCheck className="w-4 h-4 shrink-0 text-primary" />
            {unassignedGenderCount > 0 && (
              <span className="absolute -top-1 -right-1 px-1.5 py-0.2 bg-primary text-primary-fg text-[9px] font-black rounded-full leading-none shadow-xs">
                {unassignedGenderCount}
              </span>
            )}
          </button>
          </>)}

          {!isRedundantScreenHidden('student_phone_sync') && (<>
          {/* 5. Student Phone Sync (Unified Theme) */}
          <button
            type="button"
            onClick={() => setIsStudentPhoneSyncModalOpen(true)}
            className=" p-1.5 bg-surface hover:bg-surface-hover active:scale-95 text-primary border border-surface-border rounded-xl transition-all flex items-center justify-center cursor-pointer shrink-0"
            title={_t('إضافة أو تعديل أرقام هواتف الطلاب والربط بجهات الاتصال', 'Student Phones & Contacts', 'Schüler-Telefon & Kontakte')}
            aria-label={_t('إضافة أو تعديل أرقام هواتف الطلاب والربط بجهات الاتصال', 'Student Phones & Contacts', 'Schüler-Telefon & Kontakte')}
          >
            <Smartphone className="w-4 h-4 shrink-0 text-primary" />
          </button>
          </>)}

          {!isRedundantScreenHidden('contacts_unification') && (<>
          {/* 6. Contacts Cleanup (Unified Theme) */}
          <button
            type="button"
            onClick={() => setIsContactsModalOpen(true)}
            className=" p-1.5 bg-surface hover:bg-surface-hover active:scale-95 text-primary border border-surface-border rounded-xl transition-all flex items-center justify-center cursor-pointer shrink-0"
            title={_t('توحيد صيغ أسماء الاتصال بحافظة الهاتف', 'Contacts Cleanup', 'Kontakte vereinheitlichen')}
            aria-label={_t('توحيد صيغ أسماء الاتصال بحافظة الهاتف', 'Contacts Cleanup', 'Kontakte vereinheitlichen')}
          >
            <Sparkles className="w-4 h-4 shrink-0 text-primary" />
          </button>
          </>)}

          {/* 6.5. WhatsApp Dispatch Queue */}
          <button
            type="button"
            onClick={() => setIsWhatsAppQueueOpen(true)}
            className=" p-1.5 bg-surface hover:bg-surface-hover active:scale-95 text-primary border border-surface-border rounded-xl transition-all flex items-center justify-center cursor-pointer shrink-0"
            title={_t('طابور إرسال رسائل وتقارير الواتساب', 'WhatsApp Dispatch Queue', 'WhatsApp-Warteschlange')}
            aria-label={_t('طابور إرسال رسائل وتقارير الواتساب', 'WhatsApp Dispatch Queue', 'WhatsApp-Warteschlange')}
          >
            <Flame className="w-4 h-4 shrink-0 text-primary" />
          </button>

          {/* 7. Certificates (Unified Theme) */}
          <button
            type="button"
            onClick={() => setIsBulkCertificatesModalOpen(true)}
            className=" p-1.5 bg-surface hover:bg-surface-hover active:scale-95 text-primary border border-surface-border rounded-xl transition-all flex items-center justify-center cursor-pointer shrink-0"
            title={_t('إصدار شهادات التقدير والتفوق للطلاب', 'Issue Certificates', 'Zertifikate ausstellen')}
            aria-label={_t('إصدار شهادات التقدير والتفوق للطلاب', 'Issue Certificates', 'Zertifikate ausstellen')}
          >
            <Award className="w-4 h-4 shrink-0 text-primary" />
          </button>

          {!isRedundantScreenHidden('group_analytics') && (<>
          {/* 8. Group Analytics & Reports (Unified Theme) */}
          <button
            type="button"
            onClick={() => setIsGroupAnalyticsModalOpen(true)}
            className=" p-1.5 bg-surface hover:bg-surface-hover active:scale-95 text-primary border border-surface-border rounded-xl transition-all flex items-center justify-center cursor-pointer shrink-0"
            title={_t('إحصائيات وتقارير المجموعات', 'Group Analytics & Reports', 'Gruppenstatistiken')}
            aria-label={_t('إحصائيات وتقارير المجموعات', 'Group Analytics & Reports', 'Gruppenstatistiken')}
          >
            <BarChart3 className="w-4 h-4 shrink-0 text-primary" />
          </button>
          </>)}

          {/* 9. Random Student Picker Roulette (Unified Theme) */}
          <button
            type="button"
            onClick={() => setIsRandomPickerModalOpen(true)}
            className=" p-1.5 bg-surface hover:bg-surface-hover active:scale-95 text-primary border border-surface-border rounded-xl transition-all flex items-center justify-center cursor-pointer shrink-0"
            title={_t('عجلة اختيار طالب عشوائي للحصة', 'Random Student Picker', 'Zufällige Schülerauswahl')}
            aria-label={_t('عجلة اختيار طالب عشوائي للحصة', 'Random Student Picker', 'Zufällige Schülerauswahl')}
          >
            <Dices className="w-4 h-4 shrink-0 text-primary" />
          </button>
        </div>
      </div>

      {/* Segment Switcher Tabs */}
      <div className="grid grid-cols-4 gap-1 bg-surface-hover p-1 rounded-lg text-[10.5px] sm:text-xs font-bold border border-surface-border">
        <button
          type="button"
          onClick={() => setActiveSegment('summary')}
          className={` py-1 sm:py-1.5 rounded-lg transition-all flex items-center justify-center gap-1 cursor-pointer truncate ${
            activeSegment === 'summary'
              ? 'bg-surface text-primary shadow-xs border border-surface-border'
              : 'text-text-muted hover:text-text-main hover:bg-surface/50'
          }`}
        >
          <BarChart3 className="w-3.5 h-3.5 shrink-0" />
          <span>{_t('الملخص', 'Summary', 'Übersicht')}</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveSegment('students')}
          className={` py-1 sm:py-1.5 rounded-lg transition-all cursor-pointer truncate ${
            activeSegment === 'students'
              ? 'bg-surface text-primary shadow-xs border border-surface-border'
              : 'text-text-muted hover:text-text-main hover:bg-surface/50'
          }`}
        >
          {t('daily_stats_students')} ({activeStudents.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveSegment('groups')}
          className={` py-1 sm:py-1.5 rounded-lg transition-all cursor-pointer truncate ${
            activeSegment === 'groups'
              ? 'bg-surface text-primary shadow-xs border border-surface-border'
              : 'text-text-muted hover:text-text-main hover:bg-surface/50'
          }`}
        >
          {t('daily_stats_groups')} ({activeGroups.length})
        </button>

        <button
          type="button"
          onClick={() => setActiveSegment('archive')}
          className={` py-1 sm:py-1.5 rounded-lg transition-all flex items-center justify-center gap-1 cursor-pointer truncate ${
            activeSegment === 'archive'
              ? 'bg-surface text-primary shadow-xs border border-surface-border'
              : 'text-text-muted hover:text-text-main hover:bg-surface/50'
          }`}
        >
          <Archive className="w-3.5 h-3.5 shrink-0" />
          <span>{t('archive')} ({archivedStudents.length + archivedGroups.length})</span>
        </button>
      </div>

      {/* Search & Grade Filter Bar (Hidden in Summary tab) */}
      {activeSegment !== 'summary' && (
      <div className="flex flex-col sm:flex-row sm:items-center gap-1.5 sm:gap-2">
        <div className="relative flex-1 w-full">
          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-text-muted/70" />
          <input
            type="text"
            placeholder={activeSegment === 'students' ? t('students_search_placeholder') : t('students_search_group_placeholder')}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className=" w-full pl-8 pr-7 py-1.5 bg-surface border border-surface-border rounded-lg text-xs font-medium focus:outline-none focus:ring-1 focus:ring-primary text-text-main placeholder:text-text-muted/60"
          />
          {searchTerm && (
            <button
              onClick={() => setSearchTerm('')}
              className=" absolute right-0 top-1/2 -translate-y-1/2 inline-flex items-center justify-center text-text-muted/70 hover:text-text-main cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-1.5 w-full sm:w-auto min-w-0">
          <select
            value={selectedGrade}
            onChange={(e) => setSelectedGrade(e.target.value)}
            className="flex-1 min-w-[118px] sm:flex-initial px-2.5 py-1.5 bg-surface border border-surface-border rounded-lg text-xs font-bold text-text-main focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer"
          >
            <option value="all">{t('students_all_grades')}</option>
            <optgroup label={_t('مستويات الكورسات واللغات (Courses)', 'Course Levels (Language)', 'Sprachniveaus')}>
              {COURSE_LEVELS.map(g => (
                <option key={g} value={g}>{g}</option>
              ))}
            </optgroup>
            <optgroup label={_t('الصفوف المدرسية (School Grades)', 'School Grades', 'Schulklassen')}>
              {SCHOOL_GRADES.map(g => (
                <option key={g} value={g}>{g}</option>
              ))}
            </optgroup>
          </select>

          <select
            value={selectedMode}
            onChange={(e) => setSelectedMode(e.target.value as any)}
            className="flex-1 min-w-[104px] sm:flex-initial px-2.5 py-1.5 bg-surface border border-surface-border rounded-lg text-xs font-bold text-text-main focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer"
            title={_t('تصفية حسب نمط الحضور (أونلاين / حضوري)', 'Filter by learning mode (Online / Offline)', 'Nach Modus filtern')}
          >
            <option value="all">{_t('كل الأنماط', 'All Modes', 'Alle Modi')}</option>
            <option value="online">{_t('🌐 أونلاين', '🌐 Online', '🌐 Online')}</option>
            <option value="offline">{_t('📍 حضوري / سنتر', '📍 In-Person / Center', '📍 Vor Ort')}</option>
          </select>

          {activeSegment === 'students' && (
            <select
              value={studentSortBy}
              onChange={(e) => setStudentSortBy(e.target.value as any)}
              className="flex-1 min-w-[128px] sm:flex-initial px-2.5 py-1.5 bg-surface border border-surface-border rounded-lg text-xs font-bold text-text-main focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer"
            >
              <option value="name">{_t('ترتيب: أبجدي', 'Sort: Alphabetical', 'Sortierung: Alphabetisch')}</option>
              <option value="attendance">{_t('ترتيب: نسبة الحضور', 'Sort: Attendance Rate', 'Sortierung: Anwesenheitsquote')}</option>
              <option value="homework">{_t('ترتيب: أداء الواجب', 'Sort: Homework Completion', 'Sortierung: Hausaufgaben')}</option>
              <option value="dictation">{_t('ترتيب: درجات الإملاء', 'Sort: Dictation Scores', 'Sortierung: Diktatnoten')}</option>
              <option value="exam">{_t('ترتيب: درجات الاختبارات', 'Sort: Exam Scores', 'Sortierung: Prüfungsnoten')}</option>
            </select>
          )}

          {/* Quick Gender Classification Button */}
          {activeSegment === 'students' && (
            <button
              type="button"
              id="quick-gender-assign-trigger-btn"
              onClick={() => setIsGenderAssignModalOpen(true)}
              className=" px-2.5 py-1.5 bg-surface hover:bg-surface-hover active:scale-95 border border-surface-border text-text-main font-black text-xs rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs shrink-0"
              title={_t('تحديد جنس الطلاب سريعاً (ولد / بنت)', 'Quick gender classification (boy / girl)', 'Schnelle Geschlechtsbestimmung')}
            >
              <span className="text-xs">👦👧</span>
              <span className="truncate">{_t('تحديد الجنس', 'Assign Gender', 'Geschlecht')}</span>
              {unassignedGenderCount > 0 && (
                <span className="px-1.5 py-0.2 bg-primary text-primary-contrast text-[9.5px] font-black rounded-full">
                  {unassignedGenderCount}
                </span>
              )}
            </button>
          )}

          {(searchTerm || selectedGrade !== 'all' || selectedMode !== 'all' || selectedGroupDay !== 'all') && (
            <button
              onClick={() => {
                setSearchTerm('');
                setSelectedGrade('all');
                setSelectedMode('all');
                setSelectedGroupDay('all');
                setStudentSortBy('name');
              }}
              className=" px-2 py-1.5 bg-surface-hover hover:bg-surface-border border border-surface-border text-text-main rounded-lg text-xs font-bold transition-all cursor-pointer shrink-0"
              title={t('students_reset_filters')}
            >
              {t('students_reset_filters')}
            </button>
          )}
        </div>
      </div>
      )}

      {/* DAILY FILTER FOR GROUPS */}
      {activeSegment === 'groups' && (
        <div className="relative">
          <select
            value={selectedGroupDay}
            onChange={(e) => setSelectedGroupDay(e.target.value)}
            className=" w-full bg-surface border border-surface-border text-text-main text-xs font-bold rounded-lg px-3 py-1.5 appearance-none focus:outline-none focus:border-primary focus:ring-1 focus:ring-primary shadow-2xs cursor-pointer"
          >
            <option value="all">{t('students_all_days') || 'All Days'}</option>
            <option value="today">{t('students_today') || 'Today'} ({GERMAN_WEEKDAYS.find(w => w.dayNum === new Date().getDay())?.short})</option>
            {GERMAN_WEEKDAYS.map(w => (
              <option key={w.short} value={w.short}>
                {_t(w.full, w.full, w.full)}
              </option>
            ))}
          </select>
          <div className="absolute inset-y-0 right-3 flex items-center pointer-events-none">
            <ChevronDown className="w-3.5 h-3.5 text-text-muted" />
          </div>
        </div>
      )}

      {/* MULTI-SELECT ACTION BAR */}
      {activeSegment === 'students' && selectedStudentIds.length > 0 && (
        <div className="bg-primary-soft dark:bg-primary-soft/40 border border-primary-border/60 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 shadow-sm animate-fade-in">
          <div className="flex items-center gap-2">
            <span className="w-6 h-6 rounded-lg bg-primary text-white text-xs font-black flex items-center justify-center">
              {selectedStudentIds.length}
            </span>
            <span className="text-xs font-bold text-text-main">
              {_t(`تم تحديد ${selectedStudentIds.length} طالب`, `${selectedStudentIds.length} students selected`, `${selectedStudentIds.length} Schüler ausgewählt`)}
            </span>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setIsBulkWhatsAppQueueOpen(true)}
              className=" px-3 py-1.5 bg-primary hover:bg-primary-hover text-white rounded-lg text-xs font-black shadow-xs flex items-center gap-1.5 transition-all cursor-pointer active:scale-95"
            >
              <Flame className="w-3.5 h-3.5 text-amber-300" />
              <span>{_t('طابور إرسال واتساب ⚡', 'WhatsApp Queue ⚡', 'WhatsApp-Warteschlange ⚡')}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setBulkMoveTargetGroupId(activeGroups[0]?.id || ''); // P2-1: never default to an archived/deleted group
                setIsBulkMoveModalOpen(true);
              }}
              className=" px-3 py-1.5 bg-primary hover:bg-primary-hover text-white rounded-lg text-xs font-bold shadow-xs flex items-center gap-1.5 transition-all cursor-pointer active:scale-95"
            >
              <ArrowRightLeft className="w-3.5 h-3.5" />
              <span>{_t('نقل الطلاب المحددين إلى مجموعة', 'Move Selected to Group', 'In Gruppe verschieben')}</span>
            </button>

            <button
              type="button"
              onClick={async () => {
                if (await inAppConfirm(_t(`هل أنت متأكد من حذف ${selectedStudentIds.length} طالب؟`, `Delete ${selectedStudentIds.length} selected students?`, `${selectedStudentIds.length} Schüler löschen?`))) {
                  deleteStudentsBulk(selectedStudentIds);
                  setSelectedStudentIds([]);
                }
              }}
              className=" px-3 py-1.5 bg-primary hover:bg-primary-hover text-white rounded-lg text-xs font-bold shadow-xs flex items-center gap-1.5 transition-all cursor-pointer active:scale-95"
            >
              <Trash2 className="w-3.5 h-3.5" />
              <span>{_t('حذف المحددين', 'Delete Selected', 'Ausgewählte löschen')}</span>
            </button>

            <button
              type="button"
              onClick={() => setSelectedStudentIds([])}
              className=" px-2.5 py-1.5 bg-surface hover:bg-surface-hover text-text-muted hover:text-text-main rounded-lg text-xs font-bold border border-surface-border transition-all cursor-pointer"
            >
              {_t('إلغاء التحديد', 'Deselect All', 'Abbrechen')}
            </button>
          </div>
        </div>
      )}

      {/* STUDENTS LIST SEGMENT */}
      {activeSegment === 'students' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2 sm:gap-2.5">
          {sortedStudents.length === 0 ? (
            <div className="bg-surface border border-surface-border rounded-lg p-4 text-center space-y-2">
              <p className="text-xs font-bold text-text-main">
                {t('auto_no_students_yet')}
              </p>
              <p className="text-[11px] text-text-muted">
                {t('auto_add_your_first_student_to_trac')}
              </p>
              <button
                type="button"
                onClick={() => setIsAddStudentModalOpen(true)}
                className=" mt-2 px-3 py-1.5 bg-primary hover:bg-primary-hover text-white font-bold text-xs rounded-lg shadow-xs transition-all inline-flex items-center gap-1.5 cursor-pointer active:scale-95 hover:shadow-lg hover:shadow-primary/30"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>{t('students_add_student')}</span>
              </button>
            </div>
          ) : (
            paginatedStudents.map((student, idx) => {
              const studentGroup = groups.find(g => g.id === student.groupId);
              const cleanParentPhone = cleanPhoneNumberForTel(student.parentPhone);
              const isSelected = selectedStudentIds.includes(student.id);

              return (
                <div
                  key={`${student.id}_${idx}`}
                  className={`bg-surface border rounded-lg p-2 sm:p-2.5 shadow-2xs transition-all flex items-center justify-between gap-2.5 cursor-pointer group relative ${
                    isSelected ? 'border-primary bg-primary-soft/20 dark:border-primary' : 'border-surface-border/60 dark:border-surface-border'
                  } ${
                    activeMenuId === `student_${student.id}`
                      ? 'z-50'
                      : 'hover:shadow-xs active:scale-[0.99] active:bg-surface-hover z-0'
                  }`}
                  onClick={() => {
                    setSelectedStudent(student);
                    setSelectedStudentTab('overview');
                  }}
                >
                  <div className="flex items-center gap-1.5 min-w-0 flex-1">
                    {/* Multi-select checkbox */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedStudentIds(prev => 
                          prev.includes(student.id) 
                            ? prev.filter(id => id !== student.id) 
                            : [...prev, student.id]
                        );
                      }}
                      className=" inline-flex items-center justify-center p-1 text-text-muted hover:text-primary transition-colors cursor-pointer shrink-0"
                      title={isSelected ? _t('إلغاء التحديد', 'Deselect', 'Abwählen') : _t('تحديد الطالب', 'Select student', 'Schüler auswählen')}
                    >
                      {isSelected ? (
                        <CheckSquare className="w-4 h-4 text-primary fill-primary/10" />
                      ) : (
                        <Square className="w-4 h-4 text-text-muted/60" />
                      )}
                    </button>

                    <AvatarImage
                      name={student.name}
                      className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg text-xs font-black border border-surface-border shrink-0"
                    />

                    <div className="min-w-0 space-y-1 flex-1">
                      {/* LINE 1: Name + Gender + Grade in ONE clean row */}
                      <div className="flex items-center gap-1.5 min-w-0 flex-wrap">
                        <h3
                          onClick={(e) => {
                            e.stopPropagation();
                            if (studentGroup) {
                              setSelectedGroup(studentGroup);
                            } else {
                              setSelectedStudent(student);
                              setSelectedStudentTab('overview');
                            }
                          }}
                          dir="auto" className="text-xs sm:text-sm font-black text-text-main group-hover:text-primary transition-colors tracking-tight line-clamp-2 break-words text-start min-w-0 cursor-pointer hover:underline"
                          title={studentGroup ? _t('انقر لفتح مجموعة الطالب', 'Click to open student group', 'Klicken zum Öffnen der Gruppe') : _t('عرض ملف الطالب', 'View student profile', 'Schülerprofil anzeigen')}
                        >
                          {student.name}
                        </h3>

                        {/* Student Gender Badge - Visual non-interactive badge */}
                        {resolveExplicitStudentGender(student.gender) ? (
                          <span
                            className="inline-flex items-center justify-center p-0.5 shrink-0"
                            title={
                              resolveExplicitStudentGender(student.gender) === 'female'
                                ? _t('طالبة (بنت)', 'Female student (Girl)', 'Schülerin (Mädchen)')
                                : _t('طالب (ولد)', 'Male student (Boy)', 'Schüler (Junge)')
                            }
                          >
                            {resolveExplicitStudentGender(student.gender) === 'female' ? (
                              <Venus className="w-3.5 h-3.5 text-pink-500 stroke-[2.2]" />
                            ) : (
                              <Mars className="w-3.5 h-3.5 text-blue-500 stroke-[2.2]" />
                            )}
                          </span>
                        ) : (
                          <span
                            className="inline-flex items-center justify-center p-0.5 shrink-0 text-slate-400"
                            title={_t('جنس الطالب غير محدد', 'Gender not set', 'Geschlecht nicht festgelegt')}
                          >
                            <CircleHelp className="w-3.5 h-3.5 stroke-[1.8]" />
                          </span>
                        )}

                        {/* Grade Badge right next to name & gender */}
                        <span className="text-[9.5px] font-bold text-primary bg-primary-soft border border-primary-border/50 px-1.5 py-0.2 rounded shrink-0">
                          {student.grade}
                        </span>

                        {/* Student Alternating Week Badge */}
                        {student.scheduleRecurrence === 'biweekly_a' && (
                          <span className="text-[9px] font-bold text-sky-600 dark:text-sky-400 bg-sky-500/10 border border-sky-500/30 px-1.5 py-0.2 rounded shrink-0">
                            🅰️ {_t('أسبوع أ', 'Week A', 'Woche A')}
                          </span>
                        )}
                        {student.scheduleRecurrence === 'biweekly_b' && (
                          <span className="text-[9px] font-bold text-purple-600 dark:text-purple-400 bg-purple-500/10 border border-purple-500/30 px-1.5 py-0.2 rounded shrink-0">
                            🅱️ {_t('أسبوع ب', 'Week B', 'Woche B')}
                          </span>
                        )}
                      </div>

                      {/* LINE 2: Group + Contacts */}
                      <div className="flex items-center gap-1.5 text-xs text-text-muted min-w-0 flex-wrap">
                        {studentGroup ? (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedGroup(studentGroup);
                            }}
                            dir="auto" className=" font-extrabold text-text-main hover:text-primary hover:underline bg-surface-hover border border-surface-border px-1.5 py-1 rounded text-[9px] break-words text-start min-w-0 cursor-pointer transition-colors"
                            title={_t('انقر لفتح قائمة وبيانات المجموعة', 'Click to open group details & profile', 'Klicken, um Gruppendetails zu öffnen')}
                          >
                            {studentGroup.name}
                          </button>
                        ) : (
                          <span dir="auto" className="font-extrabold text-text-main bg-surface-hover border border-surface-border px-1.5 py-1 rounded text-[9px] break-words text-start min-w-0">
                            Gruppe A1
                          </span>
                        )}
                        <span className="text-[10px] text-text-muted/70 inline-flex items-center gap-0.5 shrink-0">
                          • {isWhatsAppUsername(student.parentPhone) ? (
                            <span className="inline-flex items-center gap-0.5 font-bold text-primary font-mono">
                              <AtSign className="w-2.5 h-2.5" />
                              {formatContactDisplay(student.parentPhone)}
                            </span>
                          ) : (
                            <span className="font-semibold text-text-muted font-mono">{student.parentPhone}</span>
                          )}
                        </span>
                        {student.studentPhone && (
                          <span className="text-[10px] text-text-muted/70 hidden sm:inline-flex items-center gap-0.5 shrink-0">
                            • {isWhatsAppUsername(student.studentPhone) ? (
                              <span className="inline-flex items-center gap-0.5 font-bold text-primary font-mono">
                                <AtSign className="w-2.5 h-2.5" />
                                {formatContactDisplay(student.studentPhone)}
                              </span>
                            ) : (
                              <span className="font-semibold text-text-muted font-mono">{student.studentPhone}</span>
                            )}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Redesigned Student Actions Menu */}
                  <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                    <div className="relative">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setActiveMenuId(activeMenuId === `student_${student.id}` ? null : `student_${student.id}`);
                        }}
                        className={` inline-flex items-center justify-center p-2 rounded-lg text-text-muted/70 hover:text-text-main transition-all hover:bg-surface-hover cursor-pointer ${
                          activeMenuId === `student_${student.id}` ? 'bg-surface-hover text-text-main' : ''
                        }`}
                        title={t('auto_options')}
                      >
                        <MoreVertical className="w-4 h-4" />
                      </button>

                      {activeMenuId === `student_${student.id}` && (
                        <>
                          <div
                            className="fixed inset-0 z-40 bg-transparent"
                            onClick={(e) => {
                              e.stopPropagation();
                              setActiveMenuId(null);
                            }}
                          />
                          
                          <div
                            onClick={(e) => e.stopPropagation()}
                            className="absolute ltr:right-0 ltr:left-auto rtl:left-0 rtl:right-auto mt-1 w-52 max-h-[60dvh] overflow-y-auto overscroll-contain bg-surface border border-surface-border rounded-xl shadow-xl z-50 py-1.5 animate-scale-up text-left rtl:text-right"
                          >
                            {/* View Profile link */}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedStudent(student);
                                setSelectedStudentTab('overview');
                                setActiveMenuId(null);
                              }}
                              className=" w-full px-4 py-2 text-xs font-bold text-text-main hover:bg-surface-hover flex items-center gap-2.5 cursor-pointer text-left rtl:text-right"
                            >
                              <User className="w-4 h-4 text-primary" />
                              <span>{t('auto_view_profile')}</span>
                            </button>

                            {/* Move / Transfer Student to Another Group */}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setStudentToMove(student);
                                setTargetGroupIdForMove(activeGroups.some(g => g.id === student.groupId) ? student.groupId : (student.groupId ? '' : (activeGroups[0]?.id || ''))); // P2-1
                                setActiveMenuId(null);
                              }}
                              className=" w-full px-4 py-2 text-xs font-bold text-primary hover:bg-primary-soft flex items-center gap-2.5 cursor-pointer text-left rtl:text-right"
                            >
                              <ArrowRightLeft className="w-4 h-4 text-primary" />
                              <span>{_t('نقل إلى مجموعة / فصل آخر', 'Move to Another Group', 'In andere Gruppe verschieben')}</span>
                            </button>

                            {/* Attendance tracking */}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedStudent(student);
                                setSelectedStudentTab('attendance');
                                setActiveMenuId(null);
                              }}
                              className=" w-full px-4 py-2 text-xs font-bold text-text-main hover:bg-surface-hover flex items-center gap-2.5 cursor-pointer text-left rtl:text-right"
                            >
                              <FileText className="w-4 h-4 text-primary" />
                              <span>{t('auto_check_attendance')}</span>
                            </button>

                            {/* Scores & grades */}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedStudent(student);
                                setSelectedStudentTab('scores');
                                setActiveMenuId(null);
                              }}
                              className=" w-full px-4 py-2 text-xs font-bold text-text-main hover:bg-surface-hover flex items-center gap-2.5 cursor-pointer text-left rtl:text-right"
                            >
                              <Award className="w-4 h-4 text-primary" />
                              <span>{t('auto_scores_homework')}</span>
                            </button>

                            {/* Payments and finances */}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedStudent(student);
                                setSelectedStudentTab('payments');
                                setActiveMenuId(null);
                              }}
                              className=" w-full px-4 py-2 text-xs font-bold text-text-main hover:bg-surface-hover flex items-center gap-2.5 cursor-pointer text-left rtl:text-right"
                            >
                              <DollarSign className="w-4 h-4 text-primary" />
                              <span>{t('auto_payment_history')}</span>
                            </button>

                            {/* Lesson Recordings */}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedStudent(student);
                                setSelectedStudentTab('recordings');
                                setActiveMenuId(null);
                              }}
                              className=" w-full px-4 py-2 text-xs font-bold text-text-main hover:bg-surface-hover flex items-center gap-2.5 cursor-pointer text-left rtl:text-right"
                            >
                              <Video className="w-4 h-4 text-primary" />
                              <span>{_t('تسجيلات الحصص', 'Lesson Recordings', 'Aufnahmen')}</span>
                            </button>

                            <div className="border-t border-surface-border my-1.5" />

                            {/* Send WhatsApp message & Phone Call */}
                            {(() => {
                              const resolvedContact = resolveStudentWhatsAppContact(student);
                              const hasCallNumber = !!(student.parentPhone && !isWhatsAppUsername(student.parentPhone));

                              return (
                                <>
                                  {resolvedContact.hasContact && (
                                    <a
                                      href={buildWhatsAppUrl(resolvedContact.contact)}
                                      target={whatsAppLinkTarget(buildWhatsAppUrl(resolvedContact.contact))}
                                      rel="noreferrer"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setActiveMenuId(null);
                                      }}
                                      className=" w-full px-4 py-2 text-xs font-bold text-text-main hover:bg-surface-hover flex items-center gap-2.5 cursor-pointer text-left rtl:text-right"
                                    >
                                      <Send className="w-4 h-4 text-primary" />
                                      <span>
                                        {t('auto_send_whatsapp')}
                                        {resolvedContact.isUsername ? ` (@${cleanWhatsAppUsername(resolvedContact.contact)})` : ''}
                                      </span>
                                    </a>
                                  )}

                                  {/* Phone Call Parent (if phone number available) */}
                                  {hasCallNumber && (
                                    <a
                                      href={`tel:${student.parentPhone}`}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setActiveMenuId(null);
                                      }}
                                      className=" w-full px-4 py-2 text-xs font-bold text-text-main hover:bg-surface-hover flex items-center gap-2.5 cursor-pointer text-left rtl:text-right"
                                    >
                                      <Phone className="w-4 h-4 text-primary" />
                                      <span>{t('auto_call_phone')}</span>
                                    </a>
                                  )}
                                </>
                              );
                            })()}

                            <div className="border-t border-surface-border my-1.5" />

                            {/* Delete Student */}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setDeleteTarget({
                                  type: 'student',
                                  id: student.id,
                                  name: student.name
                                });
                                setActiveMenuId(null);
                              }}
                              className=" w-full px-4 py-2 text-xs font-bold text-primary hover:bg-primary-soft flex items-center gap-2.5 cursor-pointer text-left rtl:text-right"
                            >
                              <Trash2 className="w-4 h-4 text-primary" />
                              <span>{t('auto_delete_archive')}</span>
                            </button>
                          </div>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}

          {sortedStudents.length > 0 && (
            <Pagination
              currentPage={safeStudentsPage}
              totalPages={totalStudentPages}
              totalItems={sortedStudents.length}
              pageSize={studentsPageSize}
              onPageChange={(page) => setStudentsPage(page)}
              onPageSizeChange={(size) => {
                setStudentsPageSize(size);
                setStudentsPage(1);
              }}
              pageSizeOptions={[12, 18, 30, 60]}
              itemName={t('daily_stats_students')}
              className="mt-3 col-span-full"
            />
          )}
        </div>
      )}

      {/* GROUPS LIST SEGMENT */}
      {activeSegment === 'groups' && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2 sm:gap-2.5">
          {filteredGroups.length === 0 ? (
            <div className="bg-surface border border-surface-border rounded-lg p-5 text-center space-y-2">
              <p className="text-sm font-bold text-text-main">
                {t('auto_no_groups_yet')}
              </p>
              <p className="text-xs text-text-muted">
                {t('auto_create_your_first_group_to_sta')}
              </p>
              <button
                type="button"
                onClick={() => setIsAddGroupModalOpen(true)}
                className=" mt-3 px-4 py-2 bg-primary hover:bg-primary-hover text-white font-bold text-xs rounded-xl shadow-xs transition-all inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>{t('students_add_group')}</span>
              </button>
            </div>
          ) : (
            paginatedGroups.map((group, idx) => {
            const count = groupStudentCountMap.get(group.id) || 0;
            const cycleInfo = getGroupCycleInfo(group, getFullLessonsSnapshot(), language);
            const isPerLessonGroup = Boolean(
              isGroupPerLesson(group) ||
              cycleInfo.isPerLesson
            );

            const perSessionPrice = group.pricePerSession 
              ? group.pricePerSession 
              : (group.monthlyPackagePrice && group.sessionCount && group.sessionCount > 1 
                  ? Math.round(group.monthlyPackagePrice / group.sessionCount) 
                  : (group.monthlyPackagePrice || 0));

            const packageSessionsCount = isPerLessonGroup ? 1 : ((group.sessionCount && group.sessionCount > 1) ? group.sessionCount : (cycleInfo.sessionCount || 4));
            const groupRecordingsCount = (lessons || []).filter(l => l.groupId === group.id && (l.recordingLink?.trim() || l.recordingLink2?.trim() || l.report?.recordingLink?.trim() || l.report?.recordingLink2?.trim())).length;

            return (
              <div
                key={`${group.id}_${idx}`}
                onClick={() => setSelectedGroup(group)}
                className={`bg-surface border border-surface-border rounded-lg p-2 sm:p-2.5 shadow-2xs transition-all flex items-center justify-between gap-2.5 cursor-pointer group relative ${
                  activeMenuId === `group_${group.id}`
                    ? 'z-50'
                    : 'hover:shadow-xs active:scale-[0.99] active:bg-surface-hover z-0'
                }`}
              >
                <div className="flex items-center gap-1.5 min-w-0">
                  <div className="w-9 h-9 sm:w-10 sm:h-10 rounded-lg flex items-center justify-center shrink-0 border transition-all bg-primary-soft border-primary-border text-primary">
                    {isOnlineModeToken(group.type) ? <Video className="w-4 h-4" /> : <MapPin className="w-4 h-4" />}
                  </div>

                  <div className="flex-1 min-w-0 space-y-1">
                    <h3 dir="auto" title={group.name} className="text-xs sm:text-sm font-black text-text-main group-hover:text-primary transition-colors line-clamp-2 break-words text-start leading-tight">
                      {group.name}
                    </h3>

                    <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-text-muted">
                      {group.grade && (
                        <span className="text-[9px] font-black text-primary bg-primary-soft border border-primary-border/50 px-1.5 py-0.2 rounded shrink-0">
                          {group.grade}
                        </span>
                      )}
                      <span className="font-extrabold text-text-main bg-surface-hover border border-surface-border px-1 py-0.2 rounded text-[9px] shrink-0">
                        {count} {t('daily_stats_students')}
                      </span>
                      {groupRecordingsCount > 0 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelectedGroup(group);
                            setSelectedGroupInitialTab('recordings');
                          }}
                          className=" justify-center font-bold text-primary bg-primary-soft border border-primary-border px-2 py-0.2 rounded text-[9px] inline-flex items-center gap-1 cursor-pointer hover:bg-primary-soft/80 transition-all shrink-0"
                          title={_t('عرض تسجيلات المجموعة', 'View Group Recordings', 'Aufnahmen der Gruppe anzeigen')}
                        >
                          <Video className="w-2.5 h-2.5 text-primary" />
                          <span>{groupRecordingsCount} {_t('تسجيلات', 'Recs', 'Aufn.')}</span>
                        </button>
                      )}
                      <span className="font-bold text-primary bg-primary-soft border border-primary-border/30 px-1 py-0.2 rounded text-[9px] font-mono shrink-0">
                        {isPerLessonGroup
                          ? `${perSessionPrice} ${profile.currency} / ${_t('حصة', 'Session', 'Sitzung')}`
                          : `${group.monthlyPackagePrice} ${profile.currency} / ${packageSessionsCount} ${_t('حصص', 'Sessions', 'Sitzungen')}`}
                      </span>

                      <span className="text-[10px] font-bold text-primary shrink-0">
                        • {isPerLessonGroup
                            ? _t('محاسبة بالحصة', 'Per Session', 'Pro Sitzung')
                            : _t(`الحصة ${cycleInfo.currentSessionNumber} من ${cycleInfo.sessionCount}`, `Session ${cycleInfo.currentSessionNumber} of ${cycleInfo.sessionCount}`, `Sitzung ${cycleInfo.currentSessionNumber} von ${cycleInfo.sessionCount}`)}
                      </span>

                      <span dir="auto" className="text-text-muted/70 text-[10px] break-words text-start min-w-0" title={formatGroupScheduleDisplay(group, language)}>
                        • {formatGroupScheduleDisplay(group, language)}
                      </span>
                    </div>
                  </div>
                </div>

                {/* Redesigned Group Actions Menu */}
                <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                  <div className="relative">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveMenuId(activeMenuId === `group_${group.id}` ? null : `group_${group.id}`);
                      }}
                      className={` inline-flex items-center justify-center p-2 rounded-lg text-text-muted/70 hover:text-text-main transition-all hover:bg-surface-hover cursor-pointer ${
                        activeMenuId === `group_${group.id}` ? 'bg-surface-hover text-text-main' : ''
                      }`}
                      title={t('auto_options')}
                    >
                      <MoreVertical className="w-4 h-4" />
                    </button>

                    {activeMenuId === `group_${group.id}` && (
                      <>
                        <div
                          className="fixed inset-0 z-40 bg-transparent"
                          onClick={(e) => {
                            e.stopPropagation();
                            setActiveMenuId(null);
                          }}
                        />
                        
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="absolute ltr:right-0 ltr:left-auto rtl:left-0 rtl:right-auto mt-1 w-48 max-h-[60dvh] overflow-y-auto overscroll-contain bg-surface border border-surface-border rounded-xl shadow-xl z-50 py-1.5 animate-scale-up text-left rtl:text-right"
                        >
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedGroup(group);
                              setSelectedGroupInitialTab('details');
                              setActiveMenuId(null);
                            }}
                            className=" w-full px-4 py-2 text-xs font-bold text-text-main hover:bg-surface-hover flex items-center gap-2.5 cursor-pointer text-left rtl:text-right"
                          >
                            <User className="w-4 h-4 text-primary" />
                            <span>{t('auto_view_details')}</span>
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setSelectedGroup(group);
                              setSelectedGroupInitialTab('recordings');
                              setActiveMenuId(null);
                            }}
                            className=" w-full px-4 py-2 text-xs font-bold text-text-main hover:bg-surface-hover flex items-center gap-2.5 cursor-pointer text-left rtl:text-right"
                          >
                            <Video className="w-4 h-4 text-primary" />
                            <span>{_t('تسجيلات الحصص', 'Lesson Recordings', 'Aufnahmen')} ({groupRecordingsCount})</span>
                          </button>

                          <div className="border-t border-surface-border my-1.5" />

                          {/* Clear / Delete All Students in Group */}
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setGroupToClearStudents(group);
                              setActiveMenuId(null);
                            }}
                            className=" w-full px-4 py-2 text-xs font-bold text-primary hover:bg-primary-soft flex items-center gap-2.5 cursor-pointer text-left rtl:text-right"
                          >
                            <UserX className="w-4 h-4 text-primary" />
                            <span>{_t('مسح طلاب المجموعة', 'Delete Group Students', 'Schüler der Gruppe löschen')} ({count})</span>
                          </button>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setDeleteTarget({
                                  type: 'group',
                                  id: group.id,
                                  name: group.name
                              });
                              setActiveMenuId(null);
                            }}
                            className=" w-full px-4 py-2 text-xs font-bold text-primary hover:bg-primary-soft flex items-center gap-2.5 cursor-pointer text-left rtl:text-right"
                          >
                            <Trash2 className="w-4 h-4 text-primary" />
                            <span>{t('auto_delete_archive')}</span>
                          </button>
                        </div>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          }))}

          {filteredGroups.length > 0 && (
            <Pagination
              currentPage={safeGroupsPage}
              totalPages={totalGroupPages}
              totalItems={filteredGroups.length}
              pageSize={groupsPageSize}
              onPageChange={(page) => setGroupsPage(page)}
              onPageSizeChange={(size) => {
                setGroupsPageSize(size);
                setGroupsPage(1);
              }}
              pageSizeOptions={[9, 15, 24, 48]}
              itemName={t('daily_stats_groups')}
              className="mt-3 col-span-full"
            />
          )}
        </div>
      )}

      {/* SUMMARY SEGMENT - ULTRA COMPACT & ELEGANT */}
      {activeSegment === 'summary' && (
        <div className="space-y-2 sm:space-y-2.5 animate-fade-in text-xs select-none">
          {/* 3 Unified Visual Ratio Bars inside a single sleek widget */}
          <div className="p-2.5 rounded-2xl bg-surface border border-surface-border shadow-2xs divide-y divide-surface-border/60 space-y-2.5">
            {/* 1. Groups vs Private Visual Bar */}
            <div className="pt-0.5 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-bold">
                <span className="text-primary flex items-center gap-1">
                  <span>🏫</span>
                  <span>{_t('مجموعات:', 'Groups:', 'Gruppen:')} {studentSummary.inGroups}</span>
                  <span className="text-[9.5px] font-normal font-mono opacity-80">({studentSummary.inGroupsPct}%)</span>
                </span>
                <span className="text-text-muted flex items-center gap-1">
                  <span className="text-[9.5px] font-normal font-mono opacity-80">({studentSummary.individualPct}%)</span>
                  <span>{_t('فردي (برايفت):', 'Private:', 'Privat:')} {studentSummary.individual}</span>
                  <span>👤</span>
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-surface-border overflow-hidden flex">
                <div
                  style={{ width: `${studentSummary.inGroupsPct}%` }}
                  className="bg-primary transition-all duration-300"
                  title={`مجموعات: ${studentSummary.inGroupsPct}%`}
                />
                <div
                  style={{ width: `${studentSummary.individualPct}%` }}
                  className="bg-primary/25 transition-all duration-300"
                  title={`فردي (برايفت): ${studentSummary.individualPct}%`}
                />
              </div>
            </div>

            {/* 2. Online vs Offline Visual Bar */}
            <div className="pt-2.5 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-bold">
                <span className="text-primary flex items-center gap-1">
                  <Video className="w-3 h-3" />
                  <span>{_t('أونلاين:', 'Online:', 'Online:')} {studentSummary.onlineCount}</span>
                  <span className="text-[9.5px] font-normal font-mono opacity-80">({studentSummary.onlinePct}%)</span>
                </span>
                <span className="text-text-muted flex items-center gap-1">
                  <span className="text-[9.5px] font-normal font-mono opacity-80">({studentSummary.offlinePct}%)</span>
                  <span>{_t('حضوري:', 'In-Person:', 'Vor Ort:')} {studentSummary.offlineCount}</span>
                  <MapPin className="w-3 h-3" />
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-surface-border overflow-hidden flex">
                <div
                  style={{ width: `${studentSummary.onlinePct}%` }}
                  className="bg-primary transition-all duration-300"
                  title={`أونلاين: ${studentSummary.onlinePct}%`}
                />
                <div
                  style={{ width: `${studentSummary.offlinePct}%` }}
                  className="bg-primary/25 transition-all duration-300"
                  title={`حضوري: ${studentSummary.offlinePct}%`}
                />
              </div>
            </div>

            {/* 3. Gender Ratio Visual Bar */}
            <div className="pt-2.5 space-y-1.5">
              <div className="flex items-center justify-between text-[11px] font-bold">
                <span className="text-primary flex items-center gap-1">
                  <span>👦</span>
                  <span>{_t('بنين:', 'Boys:', 'Jungen:')} {studentSummary.boysCount}</span>
                  <span className="text-[9.5px] font-normal font-mono opacity-80">({studentSummary.boysPct}%)</span>
                </span>
                <span className="text-text-muted flex items-center gap-1">
                  <span className="text-[9.5px] font-normal font-mono opacity-80">({studentSummary.girlsPct}%)</span>
                  <span>{_t('بنات:', 'Girls:', 'Mädchen:')} {studentSummary.girlsCount}</span>
                  <span>👧</span>
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-surface-border overflow-hidden flex">
                <div
                  style={{ width: `${studentSummary.boysPct}%` }}
                  className="bg-primary transition-all duration-300"
                  title={`بنين: ${studentSummary.boysPct}%`}
                />
                <div
                  style={{ width: `${studentSummary.girlsPct}%` }}
                  className="bg-primary/25 transition-all duration-300"
                  title={`بنات: ${studentSummary.girlsPct}%`}
                />
              </div>
            </div>
          </div>

          {/* Grade Breakdown (كام واحد في كام جريد + تفاصيل الأونلاين والأوفلاين) */}
          <div className="p-2 rounded-xl bg-surface border border-surface-border shadow-2xs space-y-2">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-black text-text-main flex items-center gap-1.5 min-w-0">
                <GraduationCap className="w-4 h-4 text-primary shrink-0" />
                <span>{_t('توزيع الطلاب حسب المراحل والصفوف الدراسية', 'Distribution by Grade', 'Verteilung nach Klassen')}</span>
              </h3>
              <span className="text-[10px] font-bold text-text-muted bg-surface-hover px-2 py-0.5 rounded-md border border-surface-border whitespace-nowrap shrink-0">
                {studentSummary.sortedGrades.length} {_t('صفوف / مستويات', 'grades/levels', 'Stufen')}
              </span>
            </div>

            {studentSummary.sortedGrades.length === 0 ? (
              <p className="text-center py-4 text-xs text-text-muted">
                {_t('لا يوجد طلاب مسجلون حالياً', 'No students registered yet', 'Keine Schüler registriert')}
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 sm:gap-2">
                {studentSummary.sortedGrades.map(([gradeName, gStat]) => {
                  const pct = studentSummary.totalActive > 0 ? Math.round((gStat.total / studentSummary.totalActive) * 100) : 0;
                  return (
                    <div
                      key={gradeName}
                      onClick={() => {
                        setSelectedGrade(gradeName);
                        setActiveSegment('students');
                      }}
                      className=" p-2 rounded-xl bg-surface-hover/60 hover:bg-surface-hover border border-surface-border/70 transition-all cursor-pointer flex flex-col gap-1.5 group active:scale-[0.99]"
                      title={_t(`انقر لعرض طلاب ${gradeName}`, `Click to view students in ${gradeName}`, `Klicken, um Schüler anzuzeigen`)}
                    >
                      <div className="flex items-center justify-between gap-1 text-xs">
                        <span className="font-black text-text-main group-hover:text-primary transition-colors truncate">
                          {gradeName}
                        </span>
                        <div className="flex items-center gap-1 shrink-0">
                          <span className="px-1.5 py-0.5 rounded-md bg-primary/10 text-primary font-black text-[10px] font-mono">
                            {gStat.total} {_t('طالب', 'students', 'Schüler')}
                          </span>
                        </div>
                      </div>

                      {/* Sub-breakdown (Gender & Mode) */}
                      <div className="flex items-center justify-between text-[10px] text-text-muted font-bold font-mono">
                        <span className="flex items-center gap-1">
                          <span className="text-text-main">👦 {gStat.boys}</span>
                          <span>•</span>
                          <span className="text-text-muted">👧 {gStat.girls}</span>
                        </span>
                        <span className="flex items-center gap-1">
                          <span className="text-primary">🌐 {gStat.online}</span>
                          <span>•</span>
                          <span className="text-text-muted">📍 {gStat.offline}</span>
                        </span>
                      </div>

                      {/* Mini Percentage Bar */}
                      <div className="w-full h-1.5 rounded-full bg-surface-border overflow-hidden flex">
                        <div
                          style={{ width: `${pct}%` }}
                          className="bg-primary rounded-full transition-all duration-300"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Quick Footer Stats & Gender Classification Shortcut */}
          <div className="p-2 rounded-xl bg-surface border border-surface-border flex items-center justify-between text-[10.5px] text-text-muted">
            <span className="flex items-center gap-1 font-bold">
              <span>📁 {_t('المؤرشفين:', 'Archived:', 'Archiviert:')}</span>
              <span className="font-mono text-text-main font-black">{studentSummary.archivedTotal}</span>
            </span>

            <button
              type="button"
              onClick={() => setIsGenderAssignModalOpen(true)}
              className=" text-primary hover:underline font-bold text-[10.5px] flex items-center gap-1 cursor-pointer"
            >
              <span>👦👧</span>
              <span>{_t('تعديل تصنيف الجنس', 'Manage Gender Classification', 'Geschlecht verwalten')}</span>
            </button>
          </div>
        </div>
      )}

      {/* ARCHIVE SEGMENT */}
      {activeSegment === 'archive' && (
        <div className="space-y-4">
          <div className="bg-primary-soft border border-primary-border rounded-lg p-3.5 text-xs text-primary flex items-center gap-2.5">
            <Archive className="w-5 h-5 shrink-0 text-primary" />
            <span>
              {t('students_archive_info')}
            </span>
          </div>

          {/* Archived Students Subsection */}
          <div className="space-y-2">
            <h3 className="text-xs font-black uppercase tracking-wider text-text-muted flex items-center justify-between">
              <span>{t('students_archived_students_title')} ({archivedStudents.length})</span>
            </h3>

            {filteredArchivedStudents.length === 0 ? (
              <div className="bg-surface border border-surface-border rounded-lg p-4 text-center text-xs text-text-muted/70">
                {t('students_no_archived_students')}
              </div>
            ) : (
              <>
                {paginatedArchivedStudents.map((student) => (
                  <div
                    key={student.id}
                    className="bg-surface border border-surface-border rounded-lg p-3.5 flex items-center justify-between gap-3 opacity-80 hover:opacity-100 transition-all"
                  >
                    <div className="flex items-center gap-3">
                      <AvatarImage
                        name={student.name}
                        className="w-10 h-10 rounded-xl font-black text-xs opacity-70"
                      />
                      <div>
                        <div className="flex items-center gap-2">
                          <h4 className="text-xs font-bold text-text-main line-through">
                            {student.name}
                          </h4>
                          <span className="text-[9px] font-bold text-primary bg-primary-soft px-1.5 py-0.5 rounded">
                            {t('students_archived')}
                          </span>
                        </div>
                        <p className="text-[10px] text-text-muted/70">
                          {t('students_parent_phone_label')}: {student.parentName}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => handleRestoreStudent(student)}
                        className=" px-2.5 py-1.5 bg-primary-soft hover:bg-primary-soft/80 text-primary rounded-xl text-xs font-bold transition-all flex items-center gap-1 cursor-pointer"
                        title={t('students_restore')}
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>{t('students_restore')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setDeleteTarget({
                            type: 'student',
                            id: student.id,
                            name: student.name
                          });
                        }}
                        className=" inline-flex items-center justify-center p-1.5 bg-primary-soft hover:bg-primary-soft/80 text-primary rounded-xl transition-all cursor-pointer"
                        title={t('delete')}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                ))}

                {filteredArchivedStudents.length > 0 && (
                  <Pagination
                    currentPage={safeArchivedStudentsPage}
                    totalPages={totalArchivedStudentPages}
                    totalItems={filteredArchivedStudents.length}
                    pageSize={archivedStudentsPageSize}
                    onPageChange={(page) => setArchivedStudentsPage(page)}
                    onPageSizeChange={(size) => {
                      setArchivedStudentsPageSize(size);
                      setArchivedStudentsPage(1);
                    }}
                    pageSizeOptions={[10, 15, 25, 50]}
                    itemName={t('daily_stats_students')}
                    className="mt-2"
                  />
                )}
              </>
            )}
          </div>

          {/* Archived Groups Subsection */}
          <div className="space-y-2 pt-2">
            <h3 className="text-xs font-black uppercase tracking-wider text-text-muted flex items-center justify-between">
              <span>{t('students_archived_groups_title')} ({archivedGroups.length})</span>
            </h3>

            {filteredArchivedGroups.length === 0 ? (
              <div className="bg-surface border border-surface-border rounded-lg p-4 text-center text-xs text-text-muted/70">
                {t('students_no_archived_groups')}
              </div>
            ) : (
              filteredArchivedGroups.map((group) => (
                <div
                  key={group.id}
                  className="bg-surface border border-surface-border rounded-lg p-3.5 flex items-center justify-between gap-3 opacity-80 hover:opacity-100 transition-all"
                >
                  <div>
                    <div className="flex items-center gap-2">
                      <h4 className="text-xs font-bold text-text-main line-through">
                        {group.name}
                      </h4>
                      <span className="text-[9px] font-bold text-primary bg-primary-soft px-1.5 py-0.5 rounded">
                        {t('students_archived')}
                      </span>
                    </div>
                    <p className="text-[10px] text-text-muted/70">
                      Grade: {group.grade}
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => handleRestoreGroup(group)}
                      className=" px-2.5 py-1.5 bg-primary-soft hover:bg-primary-soft/80 text-primary rounded-xl text-xs font-bold transition-all flex items-center gap-1 cursor-pointer"
                      title={t('students_restore')}
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>{t('students_restore')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setDeleteTarget({
                          type: 'group',
                          id: group.id,
                          name: group.name
                        });
                      }}
                      className=" inline-flex items-center justify-center p-1.5 bg-primary-soft hover:bg-primary-soft/80 text-primary rounded-xl transition-all cursor-pointer"
                      title={t('delete')}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* Profile Modals */}
      {selectedStudent && (
        <StudentProfileModal
          student={selectedStudent}
          initialTab={selectedStudentTab}
          onClose={() => setSelectedStudent(null)}
        />
      )}

      {selectedGroup && (
        <React.Suspense fallback={null}>
        <GroupProfileModal
          group={selectedGroup}
          initialTab={selectedGroupInitialTab}
          onClose={() => {
            setSelectedGroup(null);
            setSelectedGroupInitialTab('details');
          }}
        />
        </React.Suspense>
      )}

      {/* AI Import Group + Students Modal */}
      <AiImportModal
        isOpen={isAiImportModalOpen}
        onClose={() => setIsAiImportModalOpen(false)}
        onSelectGroup={(g) => setSelectedGroup(g)}
      />

      {/* Custom Delete & Archive Confirmation Modal */}
      {deleteTarget && (
        <DeleteConfirmModal
          isOpen={!!deleteTarget}
          itemType={deleteTarget.type}
          itemName={deleteTarget.name}
          alreadyArchived={deleteTarget.type === 'student'
            // Round-7: legacy archived:true hides the re-archive
            // option too (re-archiving destroys the restore batch).
            ? (() => { const s = students.find(x => x.id === deleteTarget.id); return isArchivedRecord(s); })() // R23R23
            : (() => { const g = groups.find(x => x.id === deleteTarget.id); return isArchivedRecord(g); })()} // R23R23
          recordsSummary={
            deleteTarget.type === 'student'
              ? {
                  lessonsCount: lessons.filter(l => l.studentId ? l.studentId === deleteTarget.id : l.studentName === deleteTarget.name).length,
                  paymentsCount: payments.filter(p => p.studentId ? p.studentId === deleteTarget.id : p.studentName === deleteTarget.name).length,
                  attendanceCount: lessons.filter(l => (l.studentId ? l.studentId === deleteTarget.id : l.studentName === deleteTarget.name) && l.report?.attendanceStatus).length,
                }
              : {
                  studentsCount: groupStudentCountMap.get(deleteTarget.id) || 0,
                  lessonsCount: lessons.filter(l => l.groupId === deleteTarget.id).length,
                  paymentsCount: payments.filter(p => p.groupId === deleteTarget.id).length,
                  attendanceCount: lessons.filter(l => l.groupId === deleteTarget.id && l.report?.attendanceStatus).length,
                }
          }
          onConfirmDelete={() => {
            if (deleteTarget.type === 'student') {
              deleteStudent(deleteTarget.id);
            } else {
              deleteGroup(deleteTarget.id);
            }
            setDeleteTarget(null);
          }}
          onConfirmArchive={() => {
            if (deleteTarget.type === 'student') {
              archiveStudent(deleteTarget.id);
            } else {
              archiveGroup(deleteTarget.id);
            }
            setDeleteTarget(null);
          }}
          onConfirmCascadeDelete={deleteTarget.type === 'group' ? () => {
            setCascadeTarget({ id: deleteTarget.id, name: deleteTarget.name });
            setDeleteTarget(null);
          } : undefined}
          onClose={() => setDeleteTarget(null)}
        />
      )}

      {/* Cascade Delete Group Modal */}
      {cascadeTarget && (
        <CascadeDeleteGroupModal
          isOpen={true}
          groupId={cascadeTarget.id}
          groupName={cascadeTarget.name}
          onClose={() => setCascadeTarget(null)}
          onSuccess={() => {
            if (selectedGroup?.id === cascadeTarget.id) setSelectedGroup(null);
            if (selectedStudent?.groupId === cascadeTarget.id) setSelectedStudent(null);
            setCascadeTarget(null);
            setDeleteTarget(null);
          }}
        />
      )}

      {/* Quick Gender Assign Modal */}
      <QuickGenderAssignModal
        isOpen={isGenderAssignModalOpen}
        onClose={() => setIsGenderAssignModalOpen(false)}
      />

      {/* SINGLE STUDENT MOVE MODAL */}
      {studentToMove && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fade-in">
          <div className="bg-surface border border-surface-border rounded-2xl max-w-md w-full p-4 sm:p-5 shadow-2xl space-y-4 animate-scale-up">
            <div className="flex items-center justify-between pb-3 border-b border-surface-border">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-primary-soft text-primary flex items-center justify-center border border-primary-border">
                  <ArrowRightLeft className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-text-main">
                    {_t('نقل الطالب إلى مجموعة / فصل آخر', 'Move Student to Another Group', 'Schüler verschieben')}
                  </h3>
                  <p className="text-xs text-text-muted">
                    {studentToMove.name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setStudentToMove(null)}
                className=" inline-flex items-center justify-center p-1 text-text-muted hover:text-text-main rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-text-main mb-1.5">
                  {_t('اختر المجموعة / الفصل الجديد:', 'Select Target Group:', 'Zielgruppe wählen:')}
                </label>
                <select
                  value={targetGroupIdForMove}
                  onChange={(e) => setTargetGroupIdForMove(e.target.value)}
                  className=" w-full px-3 py-2.5 bg-surface border border-surface-border rounded-xl text-xs font-bold text-text-main focus:outline-none focus:ring-2 focus:ring-primary/40 cursor-pointer"
                >
                  <option value="">{_t('-- بدون مجموعة --', '-- No Group --', '-- Keine Gruppe --')}</option>
                  {activeGroups.map(g => (
                    <option key={g.id} value={g.id}>
                      {g.name} ({g.level}) - {groupStudentCountMap.get(g.id) || 0} {_t('طلاب', 'students', 'Schüler')}
                    </option>
                  ))}
                </select>
              </div>

              {studentToMove.groupId && (
                <div className="text-[11px] text-text-muted bg-surface-hover p-2.5 rounded-lg border border-surface-border flex items-center gap-2">
                  <span className="font-bold">{_t('المجموعة الحالية:', 'Current Group:', 'Aktuelle Gruppe:')}</span>
                  <span className="text-text-main font-bold">
                    {groups.find(g => g.id === studentToMove.groupId)?.name || studentToMove.groupId}
                  </span>
                </div>
              )}
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-surface-border">
              <button
                type="button"
                onClick={() => setStudentToMove(null)}
                className=" px-3.5 py-2 text-xs font-bold text-text-muted hover:text-text-main rounded-xl border border-surface-border hover:bg-surface-hover transition-colors cursor-pointer"
              >
                {_t('إلغاء', 'Cancel', 'Abbrechen')}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (moveStudent(studentToMove.id, targetGroupIdForMove || '')) setStudentToMove(null); // S8-78; refusal keeps modal open
                }}
                className=" px-4 py-2 bg-primary hover:bg-primary-hover text-white rounded-xl text-xs font-black shadow-sm flex items-center gap-1.5 transition-transform active:scale-95 cursor-pointer"
              >
                <ArrowRightLeft className="w-4 h-4" />
                <span>{_t('تأكيد النقل', 'Confirm Move', 'Verschieben bestätigen')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* BULK MOVE STUDENTS MODAL */}
      {isBulkMoveModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fade-in">
          <div className="bg-surface border border-surface-border rounded-2xl max-w-md w-full p-4 sm:p-5 shadow-2xl space-y-4 animate-scale-up">
            <div className="flex items-center justify-between pb-3 border-b border-surface-border">
              <div className="flex items-center gap-2.5">
                <ArrowRightLeft className="w-6 h-6 text-primary shrink-0" />
                <div>
                  <h3 className="text-sm font-black text-text-main">
                    {_t('نقل الطلاب المحددين جماعياً', 'Bulk Move Selected Students', 'Ausgewählte Schüler verschieben')}
                  </h3>
                  <p className="text-xs text-text-muted">
                    {_t(`سيتم نقل ${selectedStudentIds.length} طالب دفعة واحدة`, `Moving ${selectedStudentIds.length} students at once`, `${selectedStudentIds.length} Schüler werden verschoben`)}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsBulkMoveModalOpen(false)}
                className=" inline-flex items-center justify-center p-1 text-text-muted hover:text-text-main rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-text-main mb-1.5">
                  {_t('اختر المجموعة / الفصل الجديد للطلاب:', 'Select Target Group for Students:', 'Zielgruppe für Schüler wählen:')}
                </label>
                <select
                  value={bulkMoveTargetGroupId}
                  onChange={(e) => setBulkMoveTargetGroupId(e.target.value)}
                  className=" w-full px-3 py-2.5 bg-surface border border-surface-border rounded-xl text-xs font-bold text-text-main focus:outline-none focus:ring-2 focus:ring-primary/40 cursor-pointer"
                >
                  <option value="">{_t('-- بدون مجموعة --', '-- No Group --', '-- Keine Gruppe --')}</option>
                  {activeGroups.map(g => (
                    <option key={g.id} value={g.id}>
                      {g.name} ({g.level}) - {groupStudentCountMap.get(g.id) || 0} {_t('طلاب', 'students', 'Schüler')}
                    </option>
                  ))}
                </select>
              </div>

              <div className="max-h-36 overflow-y-auto bg-surface-hover/50 p-2 rounded-lg border border-surface-border space-y-1">
                {selectedStudentIds.map(id => {
                  const st = students.find(s => s.id === id);
                  return (
                    <div key={id} className="text-xs font-bold text-text-main flex items-center justify-between">
                      <span>{st?.name || id}</span>
                      <span className="text-[10px] text-text-muted font-normal">
                        {groups.find(g => g.id === st?.groupId)?.name || _t('بدون مجموعة', 'No group', 'Keine')}
                      </span>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-surface-border">
              <button
                type="button"
                onClick={() => setIsBulkMoveModalOpen(false)}
                className=" px-3.5 py-2 text-xs font-bold text-text-muted hover:text-text-main rounded-xl border border-surface-border hover:bg-surface-hover transition-colors cursor-pointer"
              >
                {_t('إلغاء', 'Cancel', 'Abbrechen')}
              </button>
              <button
                type="button"
                onClick={() => {
                  if (moveStudentsBulk(selectedStudentIds, bulkMoveTargetGroupId || '')) { // S8-78; refusal keeps selection/modal
                    setSelectedStudentIds([]);
                    setIsBulkMoveModalOpen(false);
                  }
                }}
                className=" px-4 py-2 bg-primary hover:bg-primary-hover text-white rounded-xl text-xs font-black shadow-sm flex items-center gap-1.5 transition-transform active:scale-95 cursor-pointer"
              >
                <ArrowRightLeft className="w-4 h-4" />
                <span>{_t(`نقل (${selectedStudentIds.length}) طالب`, `Move (${selectedStudentIds.length}) students`, `(${selectedStudentIds.length}) Schüler verschieben`)}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* CLEAR GROUP STUDENTS CONFIRMATION MODAL */}
      {groupToClearStudents && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4 animate-fade-in">
          <div className="bg-surface border border-surface-border rounded-2xl max-w-md w-full p-4 sm:p-5 shadow-2xl space-y-4 animate-scale-up">
            <div className="flex items-center justify-between pb-3 border-b border-surface-border">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-primary-soft text-primary flex items-center justify-center border border-primary-border">
                  <UserX className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-text-main">
                    {_t('مسح طلاب المجموعة / الفصل', 'Clear Group Students', 'Gruppenschüler löschen')}
                  </h3>
                  <p className="text-xs text-text-muted">
                    {groupToClearStudents.name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setGroupToClearStudents(null)}
                className=" inline-flex items-center justify-center p-1 text-text-muted hover:text-text-main rounded-lg cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3 bg-surface border border-surface-border rounded-xl space-y-2 text-xs">
              <div className="font-bold text-text-main flex items-center gap-1.5">
                <AlertTriangle className="w-4 h-4 shrink-0 text-primary" />
                <span>
                  {_t(
                    `هل أنت متأكد من حذف جميع طلاب فصل (${groupToClearStudents.name})؟`,
                    `Are you sure you want to delete all students in (${groupToClearStudents.name})?`,
                    `Möchten Sie wirklich alle Schüler in (${groupToClearStudents.name}) löschen?`
                  )}
                </span>
              </div>
              <p className="text-text-muted text-[11px] leading-relaxed">
                {_t(
                  `سيتم حذف (${groupStudentCountMap.get(groupToClearStudents.id) || 0}) طالب ونقلهم إلى المحذوفات مؤخراً ليمكن استرجاعهم عند الحاجة. لن يتم حذف المجموعة نفسها.`,
                  `(${groupStudentCountMap.get(groupToClearStudents.id) || 0}) students will be deleted and kept in Recently Deleted for recovery. The group itself will remain intact.`,
                  `(${groupStudentCountMap.get(groupToClearStudents.id) || 0}) Schüler werden gelöscht und in den Papierkorb verschoben.`
                )}
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 pt-3 border-t border-surface-border">
              <button
                type="button"
                onClick={() => setGroupToClearStudents(null)}
                className=" px-3.5 py-2 text-xs font-bold text-text-muted hover:text-text-main rounded-xl border border-surface-border hover:bg-surface-hover transition-colors cursor-pointer"
              >
                {_t('إلغاء', 'Cancel', 'Abbrechen')}
              </button>
              <button
                type="button"
                onClick={() => {
                  deleteStudentsByGroup(groupToClearStudents.id);
                  setGroupToClearStudents(null);
                }}
                className=" px-4 py-2 bg-primary hover:bg-primary-hover text-white rounded-xl text-xs font-black shadow-sm flex items-center gap-1.5 transition-transform active:scale-95 cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
                <span>{_t('تأكيد مسح الطلاب', 'Confirm Delete Students', 'Schüler löschen')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Quick Gender Assign Modal */}
      <QuickGenderAssignModal
        isOpen={isGenderAssignModalOpen}
        onClose={() => setIsGenderAssignModalOpen(false)}
      />

      {/* Student Phone & Contacts Sync Modal */}
      <StudentPhoneSyncModal
        isOpen={isStudentPhoneSyncModalOpen}
        onClose={() => setIsStudentPhoneSyncModalOpen(false)}
      />

      {/* Smart Google Contacts Cleanup & Unification Modal */}
      {isContactsModalOpen && (
        <ContactsUnificationModal onClose={() => setIsContactsModalOpen(false)} />
      )}

      {/* Bulk Certificate Issuance Modal */}
      {isBulkCertificatesModalOpen && (
        <BulkCertificateModal onClose={() => setIsBulkCertificatesModalOpen(false)} />
      )}

      {/* Group Analytics & Reports Modal */}
      {isGroupAnalyticsModalOpen && (
        <GroupAnalyticsModal onClose={() => setIsGroupAnalyticsModalOpen(false)} />
      )}

      {/* Random Student Picker Roulette Modal */}
      <RandomStudentPickerModal
        isOpen={isRandomPickerModalOpen}
        onClose={() => setIsRandomPickerModalOpen(false)}
        students={students}
        groups={groups}
      />

      {/* WhatsApp Dispatch Queue Modal (Filtered Students) */}
      {isWhatsAppQueueOpen && (
        <WhatsAppDispatchQueueModal
          isOpen={isWhatsAppQueueOpen}
          onClose={() => setIsWhatsAppQueueOpen(false)}
          initialStudents={sortedStudents}
          title={selectedGroup ? selectedGroup.name : _t('طلاب اللغة الألمانية', 'German Students', 'Deutsch-Schüler')}
        />
      )}

      {/* WhatsApp Dispatch Queue Modal (Bulk Selected Students) */}
      {isBulkWhatsAppQueueOpen && (
        <WhatsAppDispatchQueueModal
          isOpen={isBulkWhatsAppQueueOpen}
          onClose={() => setIsBulkWhatsAppQueueOpen(false)}
          initialStudents={activeStudents.filter(s => selectedStudentIds.includes(s.id))}
          title={_t(`الطلاب المحددين (${selectedStudentIds.length})`, `Selected Students (${selectedStudentIds.length})`, `Ausgewählte Schüler (${selectedStudentIds.length})`)}
        />
      )}
    </div>
  );
};
