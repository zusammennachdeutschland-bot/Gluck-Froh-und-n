import { checkOverlap, checkOverlapIncludingSameGroup, isEffectivelyOnlineLesson, normalizeTime } from "../utils/lessonUtils";
import { studentBelongsToGroup } from '../utils/studentGroups';
import React, { useState, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { isRedundantScreenHidden } from '../utils/boodyFeatureRegistry';
import { useLocalToast } from '../shared/useLocalToast';
import { Lesson, Group, Student } from '../types';
import { parseLocalDate, formatLocalDate, normalizeDateToISO, parseTimeForSort, parseTime, formatTime, icsDateTimeRange } from '../utils/timeUtils';
import { useLocalDateKey } from '../utils/dailyLessonUtils';
import { getProjectedLessonsForRange, getCurrentAlternatingWeek, getAlternatingWeek, getLessonRecurrenceLabel, addMonthsClamped, isPhantomLesson } from '../utils/scheduleUtils';
import { 
  Calendar as CalendarIcon, Clock, ChevronLeft, ChevronRight, ChevronDown,
  Video, MapPin, CheckCircle2, AlertTriangle, Trash2, ArrowLeftRight, 
  Download, X, Check, Zap, RefreshCw, Play, Send, BookOpen, Plus, Repeat, MessageCircle, Phone, Flame
} from 'lucide-react';
import { buildWhatsAppUrl, openWhatsAppUrl, buildWhatsAppGroupUrl, resolveGroupInviteLink, resolveStudentWhatsAppContact, cleanPhoneNumberForTel } from '../utils/phoneUtils';
import { StartLessonNowModal } from './StartLessonNowModal';
import { LessonReminderModal } from './LessonReminderModal';
import { ExportMonthlyCalendarModal } from './ExportMonthlyCalendarModal';
import { DeleteSessionConfirmModal } from './DeleteSessionConfirmModal';
// Hang hunt team 5 (2026-12-24): GroupProfileModal (284 KB chunk +
// StudentProfileModal chain) is tap-opened only; lazy so first entry
// into this tab does not parse it.
const GroupProfileModal = React.lazy(() =>
  import('./GroupProfileModal').then(m => ({ default: m.GroupProfileModal })));
import { SelectParentCallModal } from './SelectParentCallModal';
import { WhatsAppDispatchQueueModal } from './WhatsAppDispatchQueueModal';
import { getSchoolSettings, calculatePeriodsTimings } from '../utils/schoolUtils';
import { DAY_KEY_TO_RRULE_BYDAY, getUpcomingDateForDayKey, formatIcsEventBlock, SchoolIcsEventItem, AFRICA_CAIRO_VTIMEZONE_LINES } from '../utils/schoolScheduleIcsUtils';
import { Capacitor } from '@capacitor/core';
import { Filesystem, Directory, Encoding } from '@capacitor/filesystem';
import { shareFileNative } from '../services/downloadedFilesService';
import { resolveActiveMeetingLinkForLesson, resolveActiveWeeklySessionForLesson, resolveCanonicalZoomLinkStatus } from '../services/zoomSessionStandardizer';
import { patchZoomMeetingForLessonReschedule } from '../services/zoomService';
import { isMeetGroup } from '../utils/groupPlatformUtils';
import { escapeIcsText, foldIcsLine, ICS_TIMEZONE } from '../utils/exportUtils';

// Review23 round21: variant stored tokens / flag spellings / boolean
// money must read as canonical (boolean is not 1 EGP).
const TOK35: Record<string, string> = { 'تم_استلام_الكاش': 'paid', 'money_is_in': 'paid', 'transfer_arrived': 'paid', 'geld_überwiesen': 'paid', 'قبضت_الفلوس': 'paid', 'bill_still_open': 'not_paid', 'ما_دفعوش_لسه': 'not_paid', 'payment_overdue': 'not_paid', 'دفعت_عشره_في_الميه': 'partial', 'دفعت_عشرة_في_المية': 'partial', 'ten_percent_paid': 'partial', 'zehn_prozent_bezahlt': 'partial', 'دفعت_حته_صغيره': 'partial', 'دفعت_حتة_صغيرة': 'partial', 'جزء_صغير_اتدفع': 'partial', 'كانت_حاضره_في_الحصه': 'present', 'كانت_حاضرة_في_الحصة': 'present', 'attended_the_session': 'present', 'حضرت_من_أول_الحصه': 'present', 'حضرت_من_اول_الحصه': 'present', 'ما_حضرتش_السيشن': 'absent', 'حصه_ويبكس': 'online', 'حصة_ويبكس': 'online', 'webex_lesson': 'online', 'per_webex': 'online', 'facebook_live_lesson': 'online', 'حصه_في_المدرسه': 'offline', 'حصة_في_المدرسة': 'offline', 'in_der_schule': 'offline', 'at_school_lesson': 'offline', 'الحصه_اتلغت_من_عندي': 'cancelled', 'الحصة_اتلغت_من_عندي': 'cancelled', 'lesson_got_cancelled': 'cancelled', 'stunde_wurde_abgesagt': 'cancelled', 'الدرس_اتكنسل': 'cancelled', 'الحصه_دي_هديه': 'exempted', 'الحصة_دي_هدية': 'exempted', 'بدون_مقابل_مادي': 'exempted', 'ohne_bezahlung': 'exempted', 'دروس_خصوصيه': 'income', 'دروس_خصوصية': 'income', 'private_lessons_income': 'income', 'nachhilfeeinnahmen': 'income', 'مصاريف_سفر': 'expense', 'travel_expenses': 'expense', 'reisekosten': 'expense', 'مصاريف_علاج': 'expense', 'كل_سبعتاشر_يوم': 'every_17_days', 'every_seventeen_days': 'every_17_days', 'alle_siebzehn_tage': 'every_17_days', 'كل_سبعتاشر_شهر': 'every_17_months', 'every_seventeen_months': 'every_17_months', 'alle_siebzehn_monate': 'every_17_months', 'كل_تمنتاشر_يوم': 'every_18_days', 'every_eighteen_days': 'every_18_days', 'alle_achtzehn_tage': 'every_18_days', 'كل_سبعين_يوم': 'every_70_days', 'every_seventy_days': 'every_70_days', 'alle_siebzig_tage': 'every_70_days', /* R57 lessons */ 'money_arrived': 'paid', 'payment_went_through': 'paid', 'تمت_عملية_الدفع': 'paid', 'تمت_عمليه_الدفع': 'paid', 'transfer_completed': 'paid', 'التحويل_تم': 'paid', 'استلمت_كاش': 'paid', 'geld_ist_da': 'paid', 'الفلوس_جت': 'paid', 'payment_still_outstanding': 'not_paid', 'لسه_ما_دفعوش': 'not_paid', 'awaiting_transfer': 'not_paid', 'invoice_unpaid': 'not_paid', 'الفاتورة_غير_مدفوعة': 'not_paid', 'الفاتوره_غير_مدفوعه': 'not_paid', 'no_payment_yet': 'not_paid', 'لسه_مفيش_دفع': 'not_paid', 'paid_a_fifth': 'partial', 'دفعت_الخمس': 'partial', 'twenty_percent_paid': 'partial', 'zwanzig_prozent_bezahlt': 'partial', 'دفعت_حتة_منها': 'partial', 'دفعت_حته_منها': 'partial', 'دفع_جزئي_من_المبلغ': 'partial', 'was_in_the_session': 'present', 'كانت_في_السيشن': 'present', 'حضرت_السيشن': 'present', 'joined_the_session': 'present', 'war_in_der_stunde': 'present', 'دخلت_الحصة': 'present', 'دخلت_الحصه': 'present', 'ما_ظهرتش': 'absent', 'غابت_عن_السيشن': 'absent', 'ما_دخلتش_الحصة': 'absent', 'ما_دخلتش_الحصه': 'absent', 'signal_lesson': 'online', 'حصة_سيجنال': 'online', 'حصه_سيجنال': 'online', 'per_signal': 'online', 'حصة_سكايب': 'online', 'حصه_سكايب': 'online', 'per_skype': 'online', 'حصة_أونلاين_على_زووم': 'online', 'حصه_أونلاين_علي_زووم': 'online', 'حصه_اونلاين_علي_زووم': 'online', 'حصة_في_السنتر': 'offline', 'حصه_في_السنتر': 'offline', 'vor_ort_stunde': 'offline', 'حضوري_في_السنتر': 'offline', 'im_zentrum': 'offline', 'حصة_في_المركز': 'offline', 'حصه_في_المركز': 'offline', 'الدرس_اتلغى_النهاردة': 'cancelled', 'الدرس_اتلغي_النهارده': 'cancelled', 'session_was_cancelled': 'cancelled', 'اتكنسلت_الحصة': 'cancelled', 'اتكنسلت_الحصه': 'cancelled', 'unterricht_fällt_aus': 'cancelled', 'no_charge_for_this_lesson': 'exempted', 'الحصة_دي_من_غير_حساب': 'exempted', 'الحصه_دي_من_غير_حساب': 'exempted', 'without_payment': 'exempted', 'بدون_دفع': 'exempted', 'gratis_stunde': 'exempted', 'كل_أربعتاشر_يوم': 'every_14_days', 'كل_اربعتاشر_يوم': 'every_14_days', 'every_fourteen_days': 'every_14_days', 'alle_vierzehn_tage': 'every_14_days', 'كل_أربعتاشر_شهر': 'every_14_months', 'كل_اربعتاشر_شهر': 'every_14_months', 'every_fourteen_months': 'every_14_months', 'alle_vierzehn_monate': 'every_14_months', 'كل_ستاشر_يوم': 'every_16_days', 'every_sixteen_days': 'every_16_days', 'alle_sechzehn_tage': 'every_16_days', 'كل_ستين_يوم': 'every_60_days', 'every_sixty_days': 'every_60_days', 'alle_sechzig_tage': 'every_60_days', 'بيع_مذكرات': 'income', 'notes_sales': 'income', 'skriptverkauf': 'income', 'side_income': 'income', 'دخل_جانبي': 'income', 'صيانة_لابتوب': 'expense', 'صيانه_لابتوب': 'expense', 'laptop_repair': 'expense', 'laptopreparatur': 'expense', 'مصاريف_أكل': 'expense', 'مصاريف_اكل': 'expense', /* R56 lessons */ 'amount_received_in_full': 'paid', 'تم_استلام_المبلغ_كاملا': 'paid', 'received_the_money': 'paid', 'وصلني_المبلغ': 'paid', 'payment_confirmed': 'paid', 'تم_تأكيد_الدفع': 'paid', 'zahlung_bestätigt': 'paid', 'payment_not_yet_received': 'not_paid', 'لسه_الفلوس_ما_وصلتش': 'not_paid', 'still_waiting_for_payment': 'not_paid', 'مستني_الدفع': 'not_paid', 'amount_still_pending': 'not_paid', 'المبلغ_لسه_معلق': 'not_paid', 'paid_a_third': 'partial', 'دفعت_التلت': 'partial', 'paid_one_third': 'partial', 'fifty_percent_paid': 'partial', 'fünfzig_prozent_bezahlt': 'partial', 'دفعت_شوية_منها': 'partial', 'دفعت_شويه_منها': 'partial', 'paid_a_little_of_it': 'partial', 'showed_up_for_class': 'present', 'حضرت_الحصة_كلها': 'present', 'حضرت_الحصه_كلها': 'present', 'كانت_موجودة_في_الحصة': 'present', 'كانت_موجوده_في_الحصه': 'present', 'attended_fully': 'present', 'غابت_عن_الحصة': 'absent', 'غابت_عن_الحصه': 'absent', 'war_abwesend': 'absent', 'ما_جتش_الحصة': 'absent', 'ما_جتش_الحصه': 'absent', 'skipped_the_lesson': 'absent', 'telegram_lesson': 'online', 'حصة_تيليجرام': 'online', 'حصه_تيليجرام': 'online', 'per_telegram': 'online', 'teams_lesson': 'online', 'حصة_تيمز': 'online', 'حصه_تيمز': 'online', 'google_meet_lesson': 'online', 'حصة_وجها_لوجه': 'offline', 'حصه_وجها_لوجه': 'offline', 'vor_ort_unterricht': 'offline', 'lesson_dropped': 'cancelled', 'اتلغت_حصة_النهاردة': 'cancelled', 'اتلغت_حصه_النهارده': 'cancelled', 'unterricht_abgesagt': 'cancelled', 'الحصة_اتكنسلت': 'cancelled', 'الحصه_اتكنسلت': 'cancelled', 'من_غير_مقابل': 'exempted', 'بدون_رسوم': 'exempted', 'مجانا_بالكامل': 'exempted', 'كل_تلاتاشر_يوم': 'every_13_days', 'every_thirteen_days': 'every_13_days', 'alle_dreizehn_tage': 'every_13_days', 'كل_تلاتاشر_شهر': 'every_13_months', 'every_thirteen_months': 'every_13_months', 'alle_dreizehn_monate': 'every_13_months', 'كل_خمستاشر_يوم': 'every_15_days', 'every_fifteen_days': 'every_15_days', 'alle_fünfzehn_tage': 'every_15_days', 'كل_خمسين_يوم': 'every_50_days', 'every_fifty_days': 'every_50_days', 'alle_fünfzig_tage': 'every_50_days', 'extra_income': 'income', 'بيع_كتب': 'income', 'book_sales': 'income', 'buchverkauf': 'income', 'household_expenses': 'expense', 'haushaltskosten': 'expense', 'تصليح_موبايل': 'expense', 'phone_repair': 'expense', 'handyreparatur': 'expense', /* R55 lessons */ 'zahlung_erledigt': 'paid', 'دفعته_خلاص': 'paid', 'paid_successfully': 'paid', 'erfolgreich_bezahlt': 'paid', 'betrag_eingezahlt': 'paid', 'cash_deposited': 'paid', 'أودعت_المبلغ': 'paid', 'اودعت_المبلغ': 'paid', 'balance_still_due': 'not_paid', 'عليها_مبلغ_لسه': 'not_paid', 'outstanding_balance': 'not_paid', 'لسه_ما_خلصش_الحساب': 'not_paid', 'rechnung_noch_offen': 'not_paid', 'المديونيه_لسه_قائمه': 'not_paid', 'المديونية_لسه_قائمة': 'not_paid', 'paid_two_thirds': 'partial', 'zwei_drittel_bezahlt': 'partial', 'دفعت_الربع': 'partial', 'quarter_paid': 'partial', 'ein_viertel_bezahlt': 'partial', 'دفعت_معظمها': 'partial', 'most_of_it_paid': 'partial', 'entered_the_lesson': 'present', 'war_im_unterricht': 'present', 'حضرت_الدرس': 'present', 'attended_the_class': 'present', 'am_unterricht_teilgenommen': 'present', 'nicht_teilgenommen': 'absent', 'ما_حضرتش_الدرس': 'absent', 'missed_the_lesson': 'absent', 'stunde_verpasst': 'absent', 'whatsapp_call_lesson': 'online', 'discord_lesson': 'online', 'حصه_ديسكورد': 'online', 'حصة_ديسكورد': 'online', 'meet_unterricht': 'online', 'حصه_واتساب': 'online', 'حصة_واتساب': 'online', 'per_whatsapp': 'online', 'الحصه_مش_هتتعمل': 'cancelled', 'الحصة_مش_هتتعمل': 'cancelled', 'lesson_will_not_take_place': 'cancelled', 'stunde_entfällt': 'cancelled', 'الدرس_مش_هيتعمل': 'cancelled', 'no_lesson_this_week': 'cancelled', 'مفيش_درس_الأسبوع_ده': 'cancelled', 'أول_حصه_مجانا': 'exempted', 'أول_حصة_مجانا': 'exempted', 'first_lesson_free': 'exempted', 'erste_stunde_gratis': 'exempted', 'حصه_تعارف_مجانيه': 'exempted', 'حصة_تعارف_مجانية': 'exempted', 'intro_lesson_free': 'exempted', 'كل_حداشر_يوم': 'every_11_days', 'every_eleven_days': 'every_11_days', 'alle_elf_tage': 'every_11_days', 'كل_حداشر_شهر': 'every_11_months', 'every_eleven_months': 'every_11_months', 'alle_elf_monate': 'every_11_months', 'كل_اتناشر_شهر': 'every_12_months', 'every_twelve_months': 'every_12_months', 'alle_zwölf_monate': 'every_12_months', 'كل_أربعين_يوم': 'every_40_days', 'كل_اربعين_يوم': 'every_40_days', 'every_forty_days': 'every_40_days', 'alle_vierzig_tage': 'every_40_days', 'هديه_ماليه': 'income', 'هدية_مالية': 'income', 'cash_gift': 'income', 'geldgeschenk': 'income', 'مكافأه_ماليه': 'income', 'مكافأة_مالية': 'income', 'اشتراك_جيم': 'expense', 'gym_membership': 'expense', 'مصاريف_عربيه': 'expense', 'مصاريف_عربية': 'expense', 'car_expenses': 'expense', 'autokosten': 'expense', /* R54 lessons */ 'مدفوع': 'paid', 'معلق': 'pending', 'جزئي': 'partial', 'معفي': 'exempted', 'معفى': 'exempted', 'إعفاء': 'exemption', 'مكتملة': 'completed', 'ملغاة': 'cancelled', 'ملغية': 'cancelled', 'مجدولة': 'scheduled', 'جارية': 'in_progress', 'حاضر': 'present', 'غائب': 'absent', 'متأخر': 'late', 'أونلاين': 'online', 'اونلاين': 'online', 'حضوري': 'offline', 'محذوف': 'deleted', 'مؤرشف': 'archived', 'مدفوعة': 'paid', 'تم_الدفع': 'paid', 'غير_مدفوع': 'not_paid', 'معفية': 'exempted', 'اعفاء': 'exemption', 'جزئيا': 'partial', 'قيد_الانتظار': 'pending', 'مقدم': 'advance_payment', 'مكتمل': 'completed', 'تمت': 'completed', 'ملغي': 'cancelled', 'مجدول': 'scheduled', 'قيد_التنفيذ': 'in_progress', 'جاري': 'in_progress', 'حاضرة': 'present', 'غائبة': 'absent', 'متأخرة': 'late', 'حضور': 'present', 'غياب': 'absent', 'نشط': 'active', 'نشطة': 'active', 'باقة': 'package', 'بالحصة': 'per_lesson', 'شهري': 'monthly', 'أسبوعي': 'weekly', 'بدون': 'none', canceled: 'cancelled', 'مدفوعه': 'paid', 'المدفوع': 'paid', 'paid_off': 'paid', 'معفاه': 'exempted', 'المعفي': 'exempted', 'waived': 'exempted', 'unpaid': 'not_paid', 'غير_مدفوعة': 'not_paid', 'غير_مدفوعه': 'not_paid', 'لم_يدفع': 'not_paid', 'جزئياً': 'partial', 'جزئيه': 'partial', 'ملغاه': 'cancelled', 'الملغاة': 'cancelled', 'اتلغت': 'cancelled', 'مكتمله': 'completed', 'انتهت': 'completed', 'منتهية': 'completed', 'خلصت': 'completed', 'finished': 'completed', 'غايب': 'absent', 'غايبة': 'absent', 'الغائب': 'absent', 'متاخر': 'late', 'متاخرة': 'late', 'حاضره': 'present', 'حضوريه': 'offline', 'وجها_لوجه': 'offline', 'in_person': 'offline', 'onsite': 'offline', 'face_to_face': 'offline', 'حضور_شخصي': 'offline', 'عن_بعد': 'online', 'remote': 'online', 'virtual': 'online', 'نعم': 'yes', 'لا': 'no', 'ايوه': 'yes', 'أيوه': 'yes', 'مجدوله': 'scheduled', 'جاريه': 'in_progress', 'نشطه': 'active', 'مؤرشفه': 'archived', 'محذوفه': 'deleted', 'مسددة': 'paid', 'مسدد': 'paid', 'مسدده': 'paid', 'المسددة': 'paid', 'المسدد': 'paid', 'خالصة': 'paid', 'خالص': 'paid', 'خالصه': 'paid', 'سدد': 'paid', 'تم_السداد': 'paid', settled: 'paid', cleared: 'paid', paid_in_full: 'paid', 'غير_مسددة': 'not_paid', 'غير_مسدد': 'not_paid', 'غير_مسدده': 'not_paid', 'مش_مسدد': 'not_paid', unsettled: 'not_paid', 'مجاناً': 'exempted', 'مجانا': 'exempted', 'مجاني': 'exempted', 'مجانية': 'exempted', 'مجانيه': 'exempted', 'بدون_مقابل': 'exempted', 'بلا_مقابل': 'exempted', free: 'exempted', complimentary: 'exempted', 'معفاة': 'exempted', 'بعذر': 'absent', 'معذور': 'absent', 'معذورة': 'absent', 'معذوره': 'absent', 'غياب_بعذر': 'absent', 'غائب_بعذر': 'absent', 'غائبة_بعذر': 'absent', 'غايب_بعذر': 'absent', 'بدون_عذر': 'absent', 'غير_معذور': 'absent', excused: 'absent', unexcused: 'absent', 'اعتذر': 'absent', 'اعتذار': 'absent', 'مكالمة': 'online', 'مكالمه': 'online', 'فيديو': 'online', 'مكالمة_فيديو': 'online', 'زوم': 'online', zoom: 'online', video: 'online', video_call: 'online', 'حضورية': 'offline', 'جزئية': 'partial', 'مؤرشفة': 'archived', 'محذوفة': 'deleted', 'إلغاء': 'cancelled', 'الغاء': 'cancelled', 'ألغيت': 'cancelled', 'الغيت': 'cancelled', 'منجزة': 'completed', 'منجزه': 'completed', 'أنجزت': 'completed', 'انجزت': 'completed', 'دفعها': 'paid', 'دفعت': 'paid', 'مدفوعاً': 'paid', 'مدفوعا': 'paid', 'سددت': 'paid', 'سددها': 'paid', 'paid_up': 'paid', 'لم_يتم_الدفع': 'not_paid', 'بانتظار_الدفع': 'not_paid', 'مستحق': 'not_paid', 'مستحقة': 'not_paid', 'مستحقه': 'not_paid', 'آجل': 'not_paid', 'اجل': 'not_paid', 'بالآجل': 'not_paid', 'نصف_مدفوع': 'partial', 'مدفوع_جزئياً': 'partial', 'مدفوع_جزئيا': 'partial', 'دفع_جزئي': 'partial', 'half_paid': 'partial', 'partly_paid': 'partial', 'عربون': 'advance_payment', 'دفعة_مقدمة': 'advance_payment', 'دفعه_مقدمه': 'advance_payment', 'مقدماً': 'advance_payment', 'مقدما': 'advance_payment', 'deposit': 'advance_payment', 'حضر': 'present', 'حضرت': 'present', 'موجود': 'present', 'موجودة': 'present', 'موجوده': 'present', 'غاب': 'absent', 'غابت': 'absent', 'لم_يحضر': 'absent', 'لم_تحضر': 'absent', 'غير_حاضر': 'absent', 'مش_حاضر': 'absent', 'ما_حضرش': 'absent', 'محضرش': 'absent', 'no_show': 'absent', 'تأخر': 'late', 'تاخر': 'late', 'تأخرت': 'late', 'وصل_متأخر': 'late', 'حاضر_متأخر': 'late', 'اون_لاين': 'online', 'أون_لاين': 'online', 'إنترنت': 'online', 'انترنت': 'online', 'internet': 'online', 'بالزوم': 'online', 'google_meet': 'online', 'جوجل_ميت': 'online', 'وجهاً_لوجه': 'offline', 'بالحضور': 'offline', 'شخصياً': 'offline', 'شخصيا': 'offline', 'حضور_فعلي': 'offline', 'اكتملت': 'completed', 'اكتمل': 'completed', 'تمت_الحصة': 'completed', 'خلصت_الحصة': 'completed', 'done': 'completed', 'ended': 'completed', 'تم_الإلغاء': 'cancelled', 'تم_الالغاء': 'cancelled', 'ألغيت_الحصة': 'cancelled', 'الغيت_الحصة': 'cancelled', 'اتحذفت': 'deleted', 'انحذفت': 'deleted', 'حذفت': 'deleted', 'أرشفت': 'archived', 'ارشفت': 'archived', 'في_الأرشيف': 'archived', 'قادمة': 'scheduled', 'قادمه': 'scheduled', 'مقررة': 'scheduled', 'مقرره': 'scheduled', 'upcoming': 'scheduled', 'قيد_التحصيل': 'pending', 'بانتظار': 'pending', 'بدأت': 'in_progress', 'بدات': 'in_progress', 'شغالة': 'in_progress', 'شغاله': 'in_progress', 'started': 'in_progress', 'ongoing': 'in_progress', 'كل_حصة': 'per_lesson', 'بالجلسة': 'per_lesson', 'شهرياً': 'monthly', 'شهريا': 'monthly', 'أسبوعياً': 'weekly', 'اسبوعيا': 'weekly', 'سنوياً': 'yearly', 'يومياً': 'daily', 'تم_التحصيل': 'paid', 'محصلة': 'paid', 'محصل': 'paid', 'قبضت': 'paid', 'تم_القبض': 'paid', 'مدفوع_بالكامل': 'paid', 'دفع_بالكامل': 'paid', 'سدد_بالكامل': 'paid', 'تم_استلام_المبلغ': 'paid', 'المدفوعة': 'paid', 'fully_paid': 'paid', 'payment_received': 'paid', 'prepaid': 'paid', 'مدفوع_مقدماً': 'paid', 'مش_دافع': 'not_paid', 'ما_دفعش': 'not_paid', 'مادفعش': 'not_paid', 'لم_يسدد': 'not_paid', 'ما_سددش': 'not_paid', 'مديون': 'not_paid', 'مديونة': 'not_paid', 'عليه_فلوس': 'not_paid', 'مش_مدفوعة': 'not_paid', 'متأخر_في_الدفع': 'not_paid', 'outstanding': 'not_paid', 'overdue': 'not_paid', 'معفيه': 'exempted', 'إعفاء_كامل': 'exempted', 'اعفاء_كامل': 'exempted', 'خصم_كامل': 'exempted', 'free_of_charge': 'exempted', 'no_charge': 'exempted', 'بدون_فلوس': 'exempted', 'من_غير_فلوس': 'exempted', 'على_حسابي': 'exempted', 'دفع_جزء': 'partial', 'جزء_مدفوع': 'partial', 'دفعة_جزئية': 'partial', 'سدد_جزء': 'partial', 'نص_المبلغ': 'partial', 'part_paid': 'partial', 'partially': 'partial', 'دفعة_أولى': 'advance_payment', 'دفعة_اولى': 'advance_payment', 'قسط_مقدم': 'advance_payment', 'مقدم_الحجز': 'advance_payment', 'رصيد_مقدم': 'advance_payment', 'تحت_الحساب': 'advance_payment', 'advance': 'advance_payment', 'دخل_الحصة': 'present', 'دخلت': 'present', 'انضم': 'present', 'انضمت': 'present', 'حضر_الحصة': 'present', 'joined': 'present', 'attended': 'present', 'ماجاش': 'absent', 'ما_جاش': 'absent', 'مجاش': 'absent', 'ما_حضرتش': 'absent', 'تغيب': 'absent', 'تغيبت': 'absent', 'متغيب': 'absent', 'متغيبة': 'absent', 'فاتته_الحصة': 'absent', 'فاتتها_الحصة': 'absent', 'مريض': 'absent', 'مريضة': 'absent', 'عيان': 'absent', 'عيانة': 'absent', 'sick': 'absent', 'جه_متأخر': 'late', 'جت_متأخرة': 'late', 'دخل_متأخر': 'late', 'دخلت_متأخرة': 'late', 'arrived_late': 'late', 'على_الزوم': 'online', 'عن_طريق_الزوم': 'online', 'عبر_الإنترنت': 'online', 'teams': 'online', 'microsoft_teams': 'online', 'تيمز': 'online', 'skype': 'online', 'سكايب': 'online', 'مكالمة_صوتية': 'online', 'هاتفي': 'online', 'في_السنتر': 'offline', 'بالسنتر': 'offline', 'سنتر': 'offline', 'حضور_في_السنتر': 'offline', 'in_centre': 'offline', 'لغيت': 'cancelled', 'لغيتها': 'cancelled', 'ألغيتها': 'cancelled', 'اتكنسلت': 'cancelled', 'كنسلت': 'cancelled', 'ملغيه': 'cancelled', 'الملغية': 'cancelled', 'تم_إلغاؤها': 'cancelled', 'تم_الغاؤها': 'cancelled', 'اتلغت_الحصة': 'cancelled', 'خلصنا': 'completed', 'خلصنا_الحصة': 'completed', 'الحصة_خلصت': 'completed', 'منتهيه': 'completed', 'المنتهية': 'completed', 'taught': 'completed', 'محجوزة': 'scheduled', 'محددة': 'scheduled', 'مخططة': 'scheduled', 'booked': 'scheduled', 'planned': 'scheduled', 'بدأنا': 'in_progress', 'شغالين': 'in_progress', 'في_الحصة': 'in_progress', 'live': 'in_progress', 'إيرادات': 'income', 'مدخول': 'income', 'مقبوضات': 'income', 'إيداع': 'income', 'ايداع': 'income', 'راتب': 'income', 'مرتب': 'income', 'نفقات': 'expense', 'سحب': 'expense', 'withdrawal': 'expense', 'حوالة': 'transfer', 'تحويل_بنكي': 'transfer', 'ربع_سنوي': 'quarterly', 'نصف_سنوي': 'semiannual', 'half_yearly': 'semiannual', 'كل_أسبوعين': 'biweekly', 'كل_اسبوعين': 'biweekly', 'كل_شهرين': 'every_2_months', 'مرتين_شهريا': 'semimonthly', 'مرتين_في_الشهر': 'semimonthly', 'twice_monthly': 'semimonthly', 'المسدده': 'paid', 'الملغاه': 'cancelled', 'غائبه': 'absent', 'متأخره': 'late', 'مكالمه_فيديو': 'online', 'غائبه_بعذر': 'absent', 'تمت_الحصه': 'completed', 'خلصت_الحصه': 'completed', 'ألغيت_الحصه': 'cancelled', 'الغيت_الحصه': 'cancelled', 'كل_حصه': 'per_lesson', 'بالجلسه': 'per_lesson', 'باقه': 'package', 'محفظه': 'wallet', 'تسويه': 'adjustment', 'أسبوعيا': 'weekly', 'سنويا': 'yearly', 'يوميا': 'daily', 'محصله': 'paid', 'المدفوعه': 'paid', 'مدفوع_مقدما': 'paid', 'مديونه': 'not_paid', 'مش_مدفوعه': 'not_paid', 'علي_حسابي': 'exempted', 'دفعه_جزئيه': 'partial', 'دفعه_أولي': 'advance_payment', 'دفعه_اولي': 'advance_payment', 'دخل_الحصه': 'present', 'حضر_الحصه': 'present', 'متغيبه': 'absent', 'فاتته_الحصه': 'absent', 'فاتتها_الحصه': 'absent', 'مريضه': 'absent', 'عيانه': 'absent', 'جت_متأخره': 'late', 'دخلت_متأخره': 'late', 'علي_الزوم': 'online', 'مكالمه_صوتيه': 'online', 'الملغيه': 'cancelled', 'اتلغت_الحصه': 'cancelled', 'خلصنا_الحصه': 'completed', 'الحصه_خلصت': 'completed', 'المنتهيه': 'completed', 'محجوزه': 'scheduled', 'محدده': 'scheduled', 'مخططه': 'scheduled', 'في_الحصه': 'in_progress', 'حواله': 'transfer', 'بالحصه': 'per_lesson', 'غايبه': 'absent', 'متاخره': 'late', 'bezahlt': 'paid', 'vorausbezahlt': 'paid', 'unbezahlt': 'not_paid', 'nicht_bezahlt': 'not_paid', 'offen': 'not_paid', 'fällig': 'not_paid', 'faellig': 'not_paid', 'befreit': 'exempted', 'kostenlos': 'exempted', 'gratis': 'exempted', 'teilzahlung': 'partial', 'teilweise_bezahlt': 'partial', 'anzahlung': 'advance_payment', 'abgesagt': 'cancelled', 'ausgefallen': 'cancelled', 'stattgefunden': 'completed', 'abgeschlossen': 'completed', 'geplant': 'scheduled', 'anwesend': 'present', 'abwesend': 'absent', 'krank': 'absent', 'entschuldigt': 'absent', 'verspätet': 'late', 'präsenz': 'offline', 'praesenz': 'offline', 'المكتمله': 'completed', 'الحاضر': 'present', 'الحاضره': 'present', 'الغائبه': 'absent', 'المتأخر': 'late', 'المعلق': 'pending', 'المؤرشف': 'archived', 'المحذوف': 'deleted', 'النشط': 'active', 'المجدوله': 'scheduled', 'الجاريه': 'in_progress', 'الجزئي': 'partial', 'مدفوعين': 'paid', 'مسددين': 'paid', 'حاضرين': 'present', 'غائبين': 'absent', 'مكتملين': 'completed', 'ملغيين': 'cancelled', 'معفيين': 'exempted', 'متأخرين': 'late', 'استلمت': 'paid', 'وصلني': 'paid', 'تم_الاستلام': 'paid', 'وصل_المبلغ': 'paid', 'دفع_كامل': 'paid', 'سداد_كامل': 'paid', 'تم_الدفع_بنجاح': 'paid', 'خدت_الفلوس': 'paid', 'لسه_ما_دفعش': 'not_paid', 'لسا_مدفعش': 'not_paid', 'باقي_عليه': 'not_paid', 'عليه_مبلغ': 'not_paid', 'دفع_النص': 'partial', 'دفعت_النص': 'partial', 'دفع_نصف_المبلغ': 'partial', 'مجامله': 'exempted', 'دخل': 'income', 'إيراد': 'income', 'ايراد': 'income', 'أرباح': 'income', 'ارباح': 'income', 'einnahmen': 'income', 'einnahme': 'income', 'مصروف': 'expense', 'مصروفات': 'expense', 'مصاريف': 'expense', 'خساره': 'expense', 'ausgaben': 'expense', 'ausgabe': 'expense', 'تحويل': 'transfer', 'überweisung': 'transfer', 'ueberweisung': 'transfer', 'نقدي': 'cash', 'كاش': 'cash', 'bar': 'cash', 'بنك': 'bank', 'سنوي': 'yearly', 'يومي': 'daily', 'كل_شهر': 'monthly', 'كل_أسبوع': 'weekly', 'كل_اسبوع': 'weekly', 'كل_يوم': 'daily', 'كل_سنه': 'yearly', 'نصف_شهري': 'semimonthly', 'fortnightly': 'biweekly', 'every_two_weeks': 'biweekly', 'täglich': 'daily', 'wöchentlich': 'weekly', 'monatlich': 'monthly', 'jährlich': 'yearly', 'vierteljährlich': 'quarterly', 'halbjährlich': 'semiannual', 'مؤجله': 'scheduled', 'مؤجل': 'scheduled', 'المؤجله': 'scheduled', 'اتأجلت': 'scheduled', 'تأجيل': 'scheduled', postponed: 'scheduled', rescheduled: 'scheduled', deferred: 'scheduled', verschoben: 'scheduled', verlegt: 'scheduled', held: 'completed', conducted: 'completed', delivered: 'completed', gehalten: 'completed', 'durchgeführt': 'completed', paid_in_cash: 'paid', cash_paid: 'paid', received: 'paid', collected: 'paid', settled_up: 'paid', erhalten: 'paid', eingegangen: 'paid', partially_paid: 'partial', comped: 'exempted', in_arrears: 'not_paid', balance_due: 'not_paid', amount_due: 'not_paid', 'überfällig': 'not_paid', ueberfaellig: 'not_paid', ausstehend: 'not_paid', payment_pending: 'pending', tardy: 'late', on_time: 'present', 'pünktlich': 'present', puenktlich: 'present', absentee: 'absent', unentschuldigt: 'absent', fehlend: 'absent', distance_learning: 'online', e_learning: 'online', webinar: 'online', on_campus: 'offline', at_center: 'offline', at_centre: 'offline', classroom: 'offline', 'في_الفصل': 'offline', 'بالمدرسه': 'offline', salary: 'income', bonus: 'income', 'مكافأه': 'income', 'استرداد': 'income', rent: 'expense', 'إيجار': 'expense', 'ايجار': 'expense', 'فواتير': 'expense', 'مواصلات': 'expense', every_month: 'monthly', every_week: 'weekly', every_day: 'daily', every_year: 'yearly', alle_zwei_wochen: 'biweekly', zweimal_monatlich: 'semimonthly', '14_tägig': 'biweekly', 'كل_يومين': 'every_2_days', 'مرتين_في_الأسبوع': 'twice_weekly', 'مرتين_في_الاسبوع': 'twice_weekly', 'مرتين_أسبوعيا': 'twice_weekly', 'مرتين_اسبوعيا': 'twice_weekly', twice_a_week: 'twice_weekly', cancelled_by_student: 'cancelled', cancelled_by_teacher: 'cancelled', cancelled_by_parent: 'cancelled', canceled_by_student: 'cancelled', canceled_by_teacher: 'cancelled', canceled_by_parent: 'cancelled', in_session: 'in_progress', left_early: 'present', 'مشي_بدري': 'present', 'حضر_نص_الحصه': 'present', partial_attendance: 'present', refunded: 'not_paid', void: 'not_paid', voided: 'not_paid', 'تم_الاسترداد': 'not_paid', charged: 'not_paid', invoiced: 'not_paid', billed: 'not_paid', to_be_paid: 'not_paid', yet_to_pay: 'not_paid', pay_later: 'not_paid', 'لسه_هيدفع': 'not_paid', 'هيدفع_بعدين': 'not_paid', waived_fee: 'exempted', fee_waived: 'exempted', on_hold: 'pending', paused: 'pending', frozen: 'pending', 'معلقه': 'pending', 'موقوفه': 'pending', 'مجمده': 'pending', every_2_weeks: 'biweekly', every_other_week: 'biweekly', alle_2_wochen: 'biweekly', every_fortnight: 'biweekly', every_other_month: 'every_2_months', semi_annual: 'semiannual', 'كل_نصف_سنه': 'semiannual', 'كل_ربع_سنه': 'quarterly', jeden_monat: 'monthly', jede_woche: 'weekly', jeden_tag: 'daily', jedes_jahr: 'yearly', '3_times_a_week': 'thrice_weekly', three_times_a_week: 'thrice_weekly', 'ثلاث_مرات_أسبوعيا': 'thrice_weekly', 'ثلاث_مرات_اسبوعيا': 'thrice_weekly', 'كل_٣_أيام': 'every_3_days', 'كل_3_أيام': 'every_3_days', 'كل_٣_ايام': 'every_3_days', 'كل_3_ايام': 'every_3_days', 'كل_ثلاثه_أيام': 'every_3_days', 'كل_ثلاثه_ايام': 'every_3_days', gift: 'income', 'هديه': 'income', commission: 'income', 'عموله': 'income', taxes: 'expense', 'ضرائب': 'expense', insurance: 'expense', 'تأمين': 'expense', subscription: 'expense', 'اشتراك': 'expense', utilities: 'expense', 'مرافق': 'expense', 'كهرباء': 'expense', food: 'expense', 'طعام': 'expense', health: 'expense', 'علاج': 'expense', shopping: 'expense', 'تسوق': 'expense', travel: 'expense', 'سفر': 'expense', fees: 'expense', 'رسوم': 'expense', penalty: 'expense', 'غرامه': 'expense', donation: 'expense', 'تبرع': 'expense', fully_settled: 'paid', all_paid: 'paid', payment_complete: 'paid', payment_completed: 'paid', balance_cleared: 'paid', zero_balance: 'paid', no_balance_due: 'paid', nothing_due: 'paid', 'تمت_التسويه': 'paid', 'اتسددت': 'paid', 'اتسدد': 'paid', 'خلص_اللي_عليه': 'paid', 'خلصت_اللي_عليها': 'paid', 'مفيش_عليه_حاجه': 'paid', 'مفيش_عليها_حاجه': 'paid', overpaid: 'paid', 'دفع_زياده': 'paid', 'دفعت_زياده': 'paid', awaiting_payment: 'not_paid', pending_payment: 'not_paid', due_now: 'not_paid', will_pay: 'not_paid', promised_to_pay: 'not_paid', 'وعد_يدفع': 'not_paid', 'وعدت_تدفع': 'not_paid', 'لسه_عليه': 'not_paid', 'لسه_عليها': 'not_paid', 'متبقي_عليه': 'not_paid', 'متبقي_عليها': 'not_paid', refunded_to_parent: 'not_paid', partly_settled: 'partial', 'دفع_جزء_من_المبلغ': 'partial', 'دفعت_جزء_من_المبلغ': 'partial', 'سدد_نصها': 'partial', 'سددت_نصها': 'partial', partially_refunded: 'partial', scholarship: 'exempted', 'منحه': 'exempted', 'منحه_كامله': 'exempted', on_the_house: 'exempted', 'ضيافه': 'exempted', courtesy: 'exempted', called_off: 'cancelled', no_lesson: 'cancelled', 'مفيش_حصه': 'cancelled', 'ما_فيش_حصه': 'cancelled', lesson_done: 'completed', wrapped_up: 'completed', 'تمت_الحصه_بنجاح': 'completed', to_be_held: 'scheduled', 'لسه_هتتاخد': 'scheduled', 'لسه_هيتاخد': 'scheduled', came_late: 'late', 'وصلت_متأخره': 'late', 'وصلت_متاخره': 'late', excused_absence: 'absent', 'غياب_مبرر': 'absent', 'من_البيت': 'online', in_the_classroom: 'offline', cashback: 'income', groceries: 'expense', transportation: 'expense', medical: 'expense', education: 'expense', clothing: 'expense', entertainment: 'expense', charity: 'expense', loan_repayment: 'expense', 'زكاه': 'expense', 'صدقه': 'expense', 'بقاله': 'expense', 'أدويه': 'expense', 'ادويه': 'expense', 'ملابس': 'expense', 'ترفيه': 'expense', 'قسط': 'expense', 'مصاريف_مدرسه': 'expense', twice_a_month: 'semimonthly', once_a_week: 'weekly', once_a_month: 'monthly', 'مره_في_الأسبوع': 'weekly', 'مره_في_الاسبوع': 'weekly', 'مره_في_الشهر': 'monthly', einmal_pro_woche: 'weekly', einmal_im_monat: 'monthly', zweimal_im_monat: 'semimonthly', every_quarter: 'quarterly', twice_a_year: 'semiannual', 'مرتين_في_السنه': 'semiannual', 'تم_الدفع_بالكامل': 'paid', beglichen: 'paid', ausgeglichen: 'paid', unpaid_balance: 'not_paid', still_owes: 'not_paid', 'لسه_مدفعش': 'not_paid', noch_offen: 'not_paid', paid_half: 'partial', 'دفع_النصف': 'partial', 'fällt_aus': 'cancelled', faellt_aus: 'cancelled', fertig: 'completed', 'الجايه': 'scheduled', bevorstehend: 'scheduled', arrived_on_time: 'present', 'حضر_في_معاده': 'present', via_zoom: 'online', per_zoom: 'online', 'علي_زووم': 'online', vor_ort: 'offline', alle_zwei_monate: 'every_2_months', semi_monthly: 'semimonthly', once_a_year: 'yearly', einmal_pro_jahr: 'yearly', '4_times_a_month': 'four_times_monthly', four_times_a_month: 'four_times_monthly', 'أربع_مرات_في_الشهر': 'four_times_monthly', 'اربع_مرات_في_الشهر': 'four_times_monthly', interest: 'income', 'فوائد': 'income', dividend: 'income', pension: 'income', 'معاش': 'income', mortgage: 'expense', 'بنزين': 'expense', fuel: 'expense', parking: 'expense', 'صيانه': 'expense', maintenance: 'expense', 'حضانه': 'expense', childcare: 'expense', 'فاتوره': 'expense', bill: 'expense', 'كهربا': 'expense', 'مياه': 'expense', 'غاز': 'expense', 'تم_تحويل_المبلغ': 'paid', 'حول_المبلغ': 'paid', 'المبلغ_وصل': 'paid', 'استلمت_المبلغ': 'paid', cash_received: 'paid', money_received: 'paid', transfer_received: 'paid', 'لم_يتم_السداد': 'not_paid', payment_outstanding: 'not_paid', balance_outstanding: 'not_paid', still_to_pay: 'not_paid', offener_betrag: 'not_paid', noch_zu_zahlen: 'not_paid', 'غير_مسدد_بعد': 'not_paid', 'دفع_جزء_وباقي_جزء': 'partial', partial_payment_made: 'partial', paid_part: 'partial', 'معفي_من_الدفع': 'exempted', 'لا_يوجد_مبلغ_مستحق': 'exempted', no_fee: 'exempted', fee_exempt: 'exempted', 'gebührenfrei': 'exempted', 'الحصه_اتلغت': 'cancelled', lesson_cancelled: 'cancelled', session_cancelled: 'cancelled', wurde_abgesagt: 'cancelled', findet_nicht_statt: 'cancelled', lesson_finished: 'completed', session_completed: 'completed', 'انتهت_الحصه': 'completed', 'الحصه_انتهت': 'completed', lesson_scheduled: 'scheduled', 'الحصه_الجايه': 'scheduled', steht_an: 'scheduled', was_present: 'present', 'كان_حاضر': 'present', 'حضرت_الحصه': 'present', 'تأخرت_عن_الحصه': 'late', late_arrival: 'late', 'kam_zu_spät': 'late', 'كان_غائب': 'absent', 'لم_يحضر_الحصه': 'absent', was_absent: 'absent', nicht_erschienen: 'absent', online_via_zoom: 'online', zoom_lesson: 'online', 'حصه_أونلاين': 'online', per_video: 'online', 'über_zoom': 'online', via_meet: 'online', 'حصه_حضوريه': 'offline', in_person_lesson: 'offline', offline_lesson: 'offline', im_klassenzimmer: 'offline', 'في_المدرسه': 'offline', every_other_day: 'every_2_days', alle_zwei_tage: 'every_2_days', every_two_months: 'every_2_months', '3_times_a_month': 'three_times_monthly', three_times_a_month: 'three_times_monthly', every_half_year: 'semiannual', semi_annually: 'semiannual', alle_zwei_jahre: 'every_2_years', 'كل_سنتين': 'every_2_years', once_every_two_years: 'every_2_years', alle_drei_wochen: 'every_3_weeks', dreimal_pro_woche: 'thrice_weekly', every_six_months: 'every_6_months', 'عائد': 'income', rental_income: 'income', salary_payment: 'income', 'مرتب_شهري': 'income', supermarket: 'expense', 'سوبر_ماركت': 'expense', restaurant: 'expense', 'مطعم': 'expense', coffee: 'expense', 'قهوه': 'expense', taxi: 'expense', 'تاكسي': 'expense', pharmacy: 'expense', 'صيدليه': 'expense', doctor: 'expense', 'دكتور': 'expense', hospital: 'expense', 'مستشفي': 'expense', internet_bill: 'expense', 'اشتراك_إنترنت': 'expense', mobile_recharge: 'expense', 'شحن_موبايل': 'expense', books: 'expense', 'كتب': 'expense', printing: 'expense', 'طباعه': 'expense', car_repair: 'expense', 'تصليح_العربيه': 'expense', rent_payment: 'expense', 'دفع_الإيجار': 'expense', 'هدايا': 'expense', gifts: 'expense', 'تم_دفع_المبلغ': 'paid', 'دفع_المبلغ_كامل': 'paid', paid_the_amount: 'paid', payment_done: 'paid', 'تم_تحويل_الفلوس': 'paid', 'وصل_التحويل': 'paid', 'überwiesen': 'paid', zahlung_erhalten: 'paid', 'المبلغ_لم_يصل': 'not_paid', 'لسه_ما_وصلش': 'not_paid', not_received_yet: 'not_paid', zahlung_ausstehend: 'not_paid', rechnung_offen: 'not_paid', 'دفع_جزء_من_الفلوس': 'partial', 'جزء_اتدفع': 'partial', half_payment: 'partial', teilbetrag_bezahlt: 'partial', 'من_غير_ما_يدفع': 'exempted', kostenfrei: 'exempted', 'ohne_gebühr': 'exempted', fee_free: 'exempted', 'تم_إلغاء_الحصه': 'cancelled', lesson_was_cancelled: 'cancelled', 'stunde_fällt_aus': 'cancelled', 'الحصه_تمت': 'completed', lesson_over: 'completed', stunde_beendet: 'completed', 'الحصه_القادمه': 'scheduled', upcoming_lesson: 'scheduled', 'nächste_stunde': 'scheduled', 'حضر_في_الوقت': 'present', was_there: 'present', war_da: 'present', 'جاء_متأخر': 'late', 'verspätet_gekommen': 'late', 'ما_حضرش_الحصه': 'absent', did_not_attend: 'absent', nicht_da: 'absent', fehlte: 'absent', 'عن_طريق_الإنترنت': 'online', via_internet: 'online', online_lesson: 'online', im_online_unterricht: 'online', face_to_face_lesson: 'offline', 'حضور_في_المدرسه': 'offline', every_ten_days: 'every_10_days', alle_zehn_tage: 'every_10_days', 'كل_عشره_أيام': 'every_10_days', 'كل_عشره_ايام': 'every_10_days', 'alle_fünf_wochen': 'every_5_weeks', once_every_three_months: 'every_3_months', 'كل_ثلاثه_شهور': 'every_3_months', four_times_a_week: 'four_times_weekly', 'أربع_مرات_أسبوعيا': 'four_times_weekly', 'اربع_مرات_اسبوعيا': 'four_times_weekly', viermal_pro_woche: 'four_times_weekly', every_eighteen_months: 'every_18_months', alle_sechs_monate: 'every_6_months', freelance_income: 'income', 'دخل_إضافي': 'income', 'بيع': 'income', sales: 'income', bus_fare: 'expense', haircut: 'expense', 'حلاقه': 'expense', gym: 'expense', 'جيم': 'expense', petrol: 'expense', school_fees: 'expense', 'مصاريف_المدرسه': 'expense', water_bill: 'expense', 'فاتوره_المياه': 'expense', electricity: 'expense', 'سدد_المبلغ_بالكامل': 'paid', 'خلص_الحساب': 'paid', 'حسابه_خالص': 'paid', paid_the_full_amount: 'paid', fully_paid_up: 'paid', alles_bezahlt: 'paid', betrag_beglichen: 'paid', 'الفلوس_وصلت': 'paid', 'استلمت_الفلوس': 'paid', 'سدد_اللي_عليه': 'paid', 'دفع_اللي_عليه_كله': 'paid', 'ما_عليهوش_حاجه': 'paid', 'رصيده_صفر': 'paid', 'تمت_المحاسبه': 'paid', 'لسه_عليه_فلوس': 'not_paid', 'لسه_مديون': 'not_paid', 'في_ذمته': 'not_paid', outstanding_amount: 'not_paid', betrag_offen: 'not_paid', 'لم_يسدد_بعد': 'not_paid', 'ما_دفعش_لسه': 'not_paid', 'الفلوس_ما_وصلتش': 'not_paid', 'التحويل_ما_وصلش': 'not_paid', waiting_for_payment: 'not_paid', 'في_انتظار_التحويل': 'not_paid', 'سدد_نصف_المبلغ': 'partial', paid_half_the_amount: 'partial', paid_partly: 'partial', 'جزء_من_المبلغ_اتدفع': 'partial', 'دفع_العربون': 'advance_payment', deposit_paid: 'advance_payment', anzahlung_geleistet: 'advance_payment', 'مجاني_تماما': 'exempted', completely_free: 'exempted', lesson_cancelled_today: 'cancelled', stunde_abgesagt: 'cancelled', 'اتأجلت_الحصه': 'scheduled', 'تأجيل_الحصه': 'scheduled', lesson_postponed: 'scheduled', 'الحصه_اتأجلت_لبكره': 'scheduled', stunde_vorbei: 'completed', 'حصه_مجدوله': 'scheduled', 'معاد_الحصه_الجايه': 'scheduled', lesson_booked: 'scheduled', terminiert: 'scheduled', gebucht: 'scheduled', 'حصه_محجوزه': 'scheduled', present_today: 'present', 'تأخر_عن_الحصه': 'late', 'zu_spät': 'late', 'غاب_عن_الحصه': 'absent', absent_today: 'absent', 'مش_موجود': 'absent', remote_lesson: 'online', virtuell: 'online', 'علي_زوم': 'online', semiannually: 'semiannual', twice_yearly: 'semiannual', annually: 'yearly', 'ثلاث_مرات_شهريا': 'three_times_monthly', 'ثلاث_مرات_في_الشهر': 'three_times_monthly', dreimal_im_monat: 'three_times_monthly', rent_income: 'income', 'إيجار_وارد': 'income', 'ايجار_وارد': 'income', refund_received: 'income', 'هديه_وارده': 'income', transport: 'expense', uber: 'expense', 'أوبر': 'expense', medicine: 'expense', 'دواء': 'expense', 'طبيب': 'expense', clothes: 'expense', shoes: 'expense', 'حذاء': 'expense', 'فاتوره_النت': 'expense', phone_bill: 'expense', 'فاتوره_الموبايل': 'expense', stationery: 'expense', 'أدوات_مكتبيه': 'expense', zakat: 'expense', 'سداد_قرض': 'expense', tuition: 'expense', 'مصروفات_دراسيه': 'expense', 'خلصت_حسابها': 'paid', 'حسابها_خلص': 'paid', 'خلص_حسابه': 'paid', paid_in_full_today: 'paid', rechnung_bezahlt: 'paid', 'تم_إرسال_المبلغ': 'paid', 'وصلني_التحويل': 'paid', 'سددت_حسابها': 'paid', 'لسه_ما_سددش': 'not_paid', 'لسه_ما_سددتش': 'not_paid', 'مبلغ_مستحق': 'not_paid', 'الدفع_لم_يصل': 'not_paid', 'دفع_نص': 'partial', 'سددت_نص': 'partial', paid_a_portion: 'partial', 'الحصه_فاتت': 'completed', 'حاضر_النهارده': 'present', 'حاضره_النهارده': 'present', nicht_anwesend: 'absent', online_class: 'online', 'وجه_لوجه': 'offline', 'أسبوع_وأسبوع_لا': 'biweekly', 'كل_أسبوعين_مره': 'biweekly', zweimal_wöchentlich: 'twice_weekly', '٣_مرات_أسبوعيا': 'thrice_weekly', dreimal_wöchentlich: 'thrice_weekly', 'كل_ست_شهور': 'semiannual', 'راتب_وارد': 'income', gehalt: 'income', 'prämie': 'income', 'فوايد_بنك': 'income', zinsen: 'income', lebensmittel: 'expense', electricity_bill: 'expense', 'فاتوره_الكهربا': 'expense', stromrechnung: 'expense', 'فاتوره_الميه': 'expense', wasserrechnung: 'expense', miete: 'expense', benzin: 'expense', doctor_visit: 'expense', arzt: 'expense', apotheke: 'expense', schulgeld: 'expense', tax: 'expense', 'ضرايب': 'expense', steuer: 'expense', versicherung: 'expense', spende: 'expense', repair: 'expense', 'تصليح': 'expense', reparatur: 'expense', friseur: 'expense', 'حولت_الفلوس': 'paid', 'دفعت_كله': 'paid', 'خلاص_دفعت': 'paid', bezahlt_worden: 'paid', geld_erhalten: 'paid', all_paid_up: 'paid', 'أنهت_الدفع': 'paid', 'انهت_الدفع': 'paid', 'لسه_مديونه': 'not_paid', 'عليها_فلوس': 'not_paid', 'المبلغ_لسه_ما_وصلش': 'not_paid', 'ما_وصلش_الدفع': 'not_paid', 'لسه_عليها_حساب': 'not_paid', 'لم_يتم_الدفع_بعد': 'not_paid', 'دفعت_شويه': 'partial', 'جزء_من_المبلغ': 'partial', paid_some: 'partial', 'كانت_موجوده_النهارده': 'present', anwesend_gewesen: 'present', 'ما_جاتش': 'absent', 'غابت_النهارده': 'absent', 'präsenzunterricht': 'offline', stunde_gehalten: 'completed', 'يوم_ويوم_لا': 'every_2_days', jeden_zweiten_tag: 'every_2_days', every_two_days: 'every_2_days', 'كل_تلات_أيام': 'every_3_days', 'كل_تلات_ايام': 'every_3_days', 'نص_سنوي': 'semiannual', provision: 'income', gewinn: 'income', mieteinnahme: 'income', verkauf: 'income', geschenk: 'income', fahrtkosten: 'expense', 'أكل': 'expense', essen: 'expense', kleidung: 'expense', 'موبايل': 'expense', handy: 'expense', 'bücher': 'expense', abo: 'expense', fitnessstudio: 'expense', 'zahlung_eingegangen': 'paid', 'betrag_erhalten': 'paid', 'paid_completely': 'paid', 'vollständig_bezahlt': 'paid', 'اتحصل_المبلغ': 'paid', 'حولت_المبلغ_كامل': 'paid', 'دفعت_الحساب_كله': 'paid', 'لسه_ما_دفعتش': 'not_paid', 'ما_سددتش': 'not_paid', 'لم_تسدد_بعد': 'not_paid', 'offene_rechnung': 'not_paid', 'owes_money': 'not_paid', 'الدفع_متأخر': 'not_paid', 'لسه_الحساب_مفتوح': 'not_paid', 'دفعت_جزء': 'partial', 'سددت_جزء': 'partial', 'partial_payment': 'partial', 'سداد_جزئي': 'partial', 'دفعت_شويه_من_الحساب': 'partial', 'جات_النهارده': 'present', 'كانت_حاضره': 'present', 'war_anwesend': 'present', 'attended_today': 'present', 'showed_up': 'present', 'غايبه_النهارده': 'absent', 'مش_موجوده_النهارده': 'absent', 'war_nicht_da': 'absent', 'failed_to_attend': 'absent', 'fernunterricht': 'online', 'online_unterricht': 'online', 'في_المركز': 'offline', 'stunde_stattgefunden': 'completed', 'unterricht_gehalten': 'completed', 'lesson_held': 'completed', 'الحصه_اتعملت': 'completed', 'تم_عقد_الحصه': 'completed', 'lesson_called_off': 'cancelled', 'كل_أربع_أيام': 'every_4_days', 'كل_اربع_ايام': 'every_4_days', 'alle_drei_tage': 'every_3_days', 'every_three_days': 'every_3_days', 'كل_خمس_أيام': 'every_5_days', 'كل_خمس_ايام': 'every_5_days', 'alle_fünf_tage': 'every_5_days', 'every_five_days': 'every_5_days', 'zweimal_pro_woche': 'twice_weekly', 'كل_تلات_شهور': 'quarterly', 'كل_نص_شهر': 'semimonthly', 'zuschuss': 'income', 'دعم': 'income', 'rückerstattung': 'income', 'dividende': 'income', 'أرباح_أسهم': 'income', 'nebeneinkommen': 'income', 'honorar': 'income', 'أتعاب': 'income', 'fahrkarte': 'expense', 'kaffee': 'expense', 'gasrechnung': 'expense', 'فاتوره_الغاز': 'expense', 'wartung': 'expense', 'büromaterial': 'expense', 'druckkosten': 'expense', 'werbung': 'expense', 'إعلانات': 'expense', 'تسويق': 'expense', 'marketing': 'expense', 'وقود': 'expense', 'reise': 'expense', 'فندق': 'expense', 'hotel': 'expense', 'betrag_überwiesen': 'paid', 'amount_received': 'paid', 'سددت_الحساب': 'paid', 'حسابها_اتسدد': 'paid', 'money_transferred': 'paid', 'الفلوس_اتحولت': 'paid', 'ausstehende_zahlung': 'not_paid', 'الفاتوره_مفتوحه': 'not_paid', 'لسه_الفاتوره_مفتوحه': 'not_paid', 'offener_posten': 'not_paid', 'balance_still_owed': 'not_paid', 'دفعت_نص_الحساب': 'partial', 'سددت_نصف_الحساب': 'partial', 'half_of_it_paid': 'partial', 'دفعت_ربع_المبلغ': 'partial', 'حضرت_النهارده': 'present', 'وصلت_الحصه': 'present', 'sie_war_da': 'present', 'she_attended': 'present', 'ما_جاتش_النهارده': 'absent', 'did_not_show_up': 'absent', 'هي_ما_جاتش': 'absent', 'zoom_unterricht': 'online', 'video_lesson': 'online', 'حصه_فيديو': 'online', 'عن_طريق_النت': 'online', 'الدرس_خلص': 'completed', 'stunde_ausgefallen': 'cancelled', 'free_lesson': 'exempted', 'حصه_مجانيه': 'exempted', 'معفيه_من_الدفع': 'exempted', 'كل_ست_أيام': 'every_6_days', 'كل_ست_ايام': 'every_6_days', 'alle_sechs_tage': 'every_6_days', 'every_six_days': 'every_6_days', 'كل_عشر_أيام': 'every_10_days', 'كل_عشر_ايام': 'every_10_days', 'كل_أربع_شهور': 'every_4_months', 'كل_اربع_شهور': 'every_4_months', 'alle_vier_monate': 'every_4_months', 'every_four_months': 'every_4_months', 'كل_خمس_شهور': 'every_5_months', 'alle_fünf_monate': 'every_5_months', 'every_five_months': 'every_5_months', 'راتب_شهري': 'income', 'gehaltseingang': 'income', 'دخل_شهري': 'income', 'schulmaterial': 'expense', 'أدوات_مدرسيه': 'expense', 'ضريبه': 'expense', 'رسوم_بنكيه': 'expense', 'bankgebühren': 'expense', 'medikamente': 'expense', 'إيجار_شقه': 'expense', 'geschenke': 'expense', 'مصاريف_بيت': 'expense', 'supermarkt': 'expense', 'versicherungsbeitrag': 'expense', 'اشتراك_شهري': 'expense' , payment_cleared: 'paid', 'تم_استلام_الدفع': 'paid', 'überweisung_erhalten': 'paid', cash_handed_over: 'paid', 'betrag_fällig': 'not_paid', 'المبلغ_مستحق': 'not_paid', 'لسه_عليهم_فلوس': 'not_paid', 'دفعت_تلت_المبلغ': 'partial', a_third_paid: 'partial', ein_drittel_bezahlt: 'partial', 'دفعت_معظم_المبلغ': 'partial', 'هي_موجوده': 'present', she_showed_up: 'present', 'حاضره_معانا': 'present', 'هي_غايبه': 'absent', she_was_away: 'absent', fehlte_heute: 'absent', 'حصه_جوجل_ميت': 'online', teams_unterricht: 'online', 'الدرس_اتعمل': 'completed', 'الدرس_اتلغي': 'cancelled', kostenlose_stunde: 'exempted', no_charge_lesson: 'exempted', 'كل_سبع_أيام': 'every_7_days', 'كل_سبع_ايام': 'every_7_days', every_seven_days: 'every_7_days', alle_sieben_tage: 'every_7_days', 'كل_تمن_أيام': 'every_8_days', 'كل_تمن_ايام': 'every_8_days', every_eight_days: 'every_8_days', alle_acht_tage: 'every_8_days', 'كل_سبع_شهور': 'every_7_months', every_seven_months: 'every_7_months', alle_sieben_monate: 'every_7_months', 'كل_تمن_شهور': 'every_8_months', every_eight_months: 'every_8_months', alle_acht_monate: 'every_8_months', bonus_payment: 'income', 'مكافأه_شهريه': 'income', 'كورسات': 'expense', weiterbildung: 'expense', 'أكل_وشرب': 'expense', geld_eingegangen: 'paid', rechnung_beglichen: 'paid', 'دفعت_كاش_النهارده': 'paid', paid_via_instapay: 'paid', 'حولت_انستاباي': 'paid', 'الرصيد_لسه_مفتوح': 'not_paid', 'في_ذمتها_مبلغ': 'not_paid', 'في_ذمته_مبلغ': 'not_paid', 'دفعت_جزء_بسيط': 'partial', small_part_paid: 'partial', einen_teil_bezahlt: 'partial', joined_the_lesson: 'present', 'ما_وصلتش': 'absent', did_not_show: 'absent', skype_lesson: 'online', 'حصه_فيس_تايم': 'online', 'مفيش_حصه_النهارده': 'cancelled', 'حصه_تجريبيه_مجانيه': 'exempted', trial_lesson_free: 'exempted', schnupperstunde_kostenlos: 'exempted', 'كل_تسع_أيام': 'every_9_days', 'كل_تسع_ايام': 'every_9_days', every_nine_days: 'every_9_days', alle_neun_tage: 'every_9_days', 'كل_تسع_شهور': 'every_9_months', every_nine_months: 'every_9_months', alle_neun_monate: 'every_9_months', 'كل_عشر_شهور': 'every_10_months', every_ten_months: 'every_10_months', alle_zehn_monate: 'every_10_months', 'فوايد': 'income', bank_interest: 'income', 'اشتراك_نت': 'expense', internet_subscription: 'expense', handyvertrag: 'expense', 'اشتراك_موبايل': 'expense' /* R53 paid/owing/att/platform/freq/finance-cat */ /* R52 paid/owing/att/platform/freq/finance-cat */ /* R51 paid/owing/att/platform/freq/finance-cat */ /* R50 paid/owing/att/platform/freq/finance-cat */ /* R49 paid/owing/att/platform/freq/finance-cat */ /* R48 paid/owing/att/platform/freq/finance-cat */ /* R47 settled/owing/postponed/att/platform/freq/finance-cat */ /* R46 paid-in-full/owing/att/platform/freq/finance-cat */ /* R45 transfer-received/owing/exempt/cancelled/att/platform/freq/finance-cat */ /* R44 beglichen/owes/fällt-aus/zoom/freq/finance-cat */ /* R43 settled/owing/scholarship/called-off/freq/finance-cat */ /* R42 cancelled-by/refund/on-hold/freq/finance-cat */ /* R41 postponed/held/en-de-pay/att/platform/finance/freq */ /* R40 german/definite/plural/received/finance/freq */ /* R39 folded keys */ /* R39 phrases/folding */ /* R38b verb forms */ }; // R38 settled/free/excused/online
const normTok21 = (v: unknown): string => { const t = typeof v === 'string' ? v.normalize('NFKC').trim().toLowerCase().replace(/[\u064B-\u0652\u0670\u0640\u200B-\u200F\uFEFF]/g, '').replace(/[\s-]+/g, '_').replace(/^[^a-z0-9\u00C0-\u024F\u0600-\u06FF]+/u, '').replace(/[^a-z0-9\u00C0-\u024F\u0600-\u06FF]+$/u, '').replace(/ة/g, 'ه').replace(/ى/g, 'ي') : ''; return TOK35[t] || t; }; // R35 Arabic/synonym tokens
const boolish21 = (v: unknown): boolean => v === true || v === 1
  || (typeof v === 'string' && ['true', 'yes', 'on', 'y', '1', 'نعم'].includes(v.trim().toLowerCase()));
const stamp21 = (v: unknown): boolean => (typeof v === 'number' && Number.isFinite(v) && v > 0)
  || (typeof v === 'string' && v.trim() !== '' && !['0', 'false', 'null', 'no', 'لا'].includes(v.trim().toLowerCase()));
// R32: ONE gone-row reading — raw/boolish .deleted alone hid live
// deleted:'false' rows and let isDeleted/deletedAt/archivedAt/
// Arabic-status tombstones bill, count and export.
const isGone21 = (x: any): boolean => !!x && (boolish21(x.deleted) || boolish21(x.isDeleted)
  || stamp21(x.deletedAt) || stamp21(x.archivedAt)
  || ['deleted', 'archived', 'محذوف', 'مؤرشف'].includes(normTok21(x.status))
  || boolish21(x.archived) || boolish21(x.isArchived));
const isDeletedRecord21 = isGone21; // R32: ICS tombstone = gone row
const isArchived21 = (x: any): boolean => !!x
  && (['archived', 'مؤرشف'].includes(normTok21(x.status)) || boolish21(x.archived) || boolish21(x.isArchived) || stamp21(x.archivedAt));
const isActive21 = (v: unknown): boolean =>
  !(v === false || v === 0
    || (typeof v === 'string' && ['false', 'no', 'off', 'n', '0'].includes(v.trim().toLowerCase())));
const money21 = (v: unknown): number => {
  // R32: Arabic-Indic/grouped/currency money is real; boolean is 0.
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (typeof v !== 'string') return 0;
  const t = v.replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/٬/g, ',').replace(/٫/g, '.').replace(/[\s\u00a0\u202f]/g, '')
    .replace(/(EGP|LE|جنيه|ج\.?م\.?)/gi, '');
  if (!t) return 0;
  const norm = /^[-+]?\d{1,3}(,\d{3})+(\.\d+)?$/.test(t) ? t.replace(/,/g, '')
    : /^[-+]?\d+,\d{1,2}$/.test(t) ? t.replace(',', '.') : t.replace(/,/g, '');
  const n = Number(norm);
  return Number.isFinite(n) ? n : 0;
};


export const SCHEDULE_ICS_TIMEZONE = ICS_TIMEZONE;

/**
 * X-P2-5 — Pure ICS VEVENT builder for one tutoring lesson.
 * Returns null for cancelled lessons: they are never exported.
 * The UID is built from the stable lesson id only — never the date — so a
 * rescheduled lesson keeps the same UID and does not duplicate in the
 * calendar on re-import. DTSTART/DTEND carry TZID=Africa/Cairo: the old
 * floating times were read in whatever zone the importing calendar assumed.
 */
export function buildTutoringLessonIcsEvent(params: {
  lesson: Lesson;
  groupName: string;
  grade: string;
  location: string;
}): string[] | null {
  const l = params.lesson;
  // Review19 #31: a soft-deleted lesson must not resurrect in the
  // exported calendar (cancelled already returned null).
  if (isDeletedRecord21(l) || normTok21(l.status) === 'cancelled') return null; // R23R23
  // Review21: an impossible/dateless lesson exported NaNNaN DTSTART
  // and corrupted the whole .ics import — skip it instead.
  if (!normalizeDateToISO(l.date || '')) return null;

  // Review16 #17: 12-hour stored times ("5:00 PM") must export as 170000,
  // not "500 PM00" with a NaN DTEND.
  const { startDT, endDT } = icsDateTimeRange(l.date, l.time, money21(l.durationMinutes) || 60);
  // Review23 round5: corrupt/missing time -> empty pair; skip the
  // event instead of exporting an invented 17:00 with alarms.
  if (!startDT || !endDT) return null;

  const lines: string[] = [
    'BEGIN:VEVENT',
    `UID:lesson_${String(l.id).trim()}@teacherassistant`, // R35 padded id
    // calendar #10: advancing SEQUENCE (from updatedAt, like the
    // monthly export) so a re-imported reschedule is not ignored.
    `SEQUENCE:${Number.isFinite(Number((l as any).updatedAt || 0)) ? Math.min(Math.floor(Date.now() / 1000), Math.max(0, Math.floor(Number((l as any).updatedAt || 0) / 1000))) : 0}`, // R35 future stamp poisoned SEQUENCE forever
    `DTSTAMP:${new Date().toISOString().replace(/[-:]/g, '').split('.')[0]}Z`,
    `SUMMARY:${escapeIcsText(`🇩🇪 German - ${params.groupName} (${params.grade})`)}`,
    `DESCRIPTION:${escapeIcsText(`Lesson ${money21(l.sessionNumber) || 1}/${money21(l.totalSessionsInPackage) || 8} - Type: ${normTok21(l.type).toUpperCase()}`)}`,
    `DTSTART;TZID=${SCHEDULE_ICS_TIMEZONE}:${startDT}`,
    `DTEND;TZID=${SCHEDULE_ICS_TIMEZONE}:${endDT}`
  ];
  if (params.location) lines.push(`LOCATION:${escapeIcsText(params.location)}`);

  // Alarms
  lines.push(
    'BEGIN:VALARM',
    'TRIGGER:-PT30M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(`Reminder: German Lesson with ${params.groupName} in 30 minutes`)}`,
    'END:VALARM',
    'BEGIN:VALARM',
    'TRIGGER:-PT10M',
    'ACTION:DISPLAY',
    `DESCRIPTION:${escapeIcsText(`Reminder: German Lesson with ${params.groupName} in 10 minutes`)}`,
    'END:VALARM',
    'END:VEVENT'
  );
  // Review16: 75-octet UTF-8-safe folding (Arabic group names).
  return lines.map(foldIcsLine);
}

/**
 * Review16 #18: "Export all appointments" must include the projected
 * recurring lessons, not only materialized rows. Union by id — the
 * explicit row wins over its projected twin (same id), projected-only
 * rows (l_auto_*) are added. Pure/exported for tests.
 */
export function mergeExportLessons(explicit: Lesson[], projected: Lesson[]): Lesson[] {
  const byId = new Map<string, Lesson>();
  const trimId21 = (v: unknown): string => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim());
  for (const l of explicit || []) if (l && trimId21(l.id) && !byId.has(trimId21(l.id))) byId.set(trimId21(l.id), l); // R32 padded dup
  for (const l of projected || []) if (l && trimId21(l.id) && !byId.has(trimId21(l.id))) byId.set(trimId21(l.id), l);
  // Review19 #31: deleted rows stay in the map only as tombstones
  // suppressing their projected twin — they never export themselves.
  return Array.from(byId.values()).filter((l) => !isDeletedRecord21(l) && normTok21(l.status) !== 'cancelled'); // R35 ملغاة twin suppresses projected, never exports
}

export const ScheduleView: React.FC = () => {
  const { lessons, getFullLessonsSnapshot, groups, students, groupWeeklySessions, profile, openLessonControl, setIsAddLessonModalOpen, setIsAddQuickLessonModalOpen, updateLesson, deleteLesson, refreshCalendarAndDashboard, t, language, _t } = useApp();

  // Review21: today must roll over at Cairo midnight while the
  // calendar stays open (isToday / Today button went stale).
  const todayStr = useLocalDateKey();
  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [calendarView, setCalendarView] = useState<'day' | 'week' | 'month'>('day');
  const { toastMsg: refreshToastMsg, showToast: showRefreshToast } = useLocalToast(2500); // pass8 P3-2
  const { toastMsg: exportToastMessage, showToast: showExportToast } = useLocalToast(4000);
  const [showStartLessonNowModal, setShowStartLessonNowModal] = useState(false);
  const [isExportMonthlyModalOpen, setIsExportMonthlyModalOpen] = useState(false);
  const [reminderLesson, setReminderLesson] = useState<Lesson | null>(null);
  const [lessonToDelete, setLessonToDelete] = useState<Lesson | null>(null);
  const [selectedGroupForModal, setSelectedGroupForModal] = useState<Group | null>(null);
  const [expandedLessonIds, setExpandedLessonIds] = useState<string[]>([]);
  const [collapsedLessonIds, setCollapsedLessonIds] = useState<string[]>([]);
  const [touchStartPos, setTouchStartPos] = useState<{ x: number; y: number; id: string } | null>(null);
  const [queueLesson, setQueueLesson] = useState<Lesson | null>(null);
  const [selectParentModalData, setSelectParentModalData] = useState<{
    isOpen: boolean;
    title: string;
    students: Student[];
    lesson?: Lesson;
  }>({
    isOpen: false,
    title: '',
    students: [],
  });

  const handleCardTouchStart = (e: React.TouchEvent, lessonId: string) => {
    if (e.touches.length === 1) {
      setTouchStartPos({
        x: e.touches[0].clientX,
        y: e.touches[0].clientY,
        id: lessonId
      });
    }
  };

  const handleCardTouchEnd = (e: React.TouchEvent, lessonId: string) => {
    if (!touchStartPos || touchStartPos.id !== lessonId || e.changedTouches.length === 0) {
      setTouchStartPos(null);
      return;
    }

    const deltaX = e.changedTouches[0].clientX - touchStartPos.x;
    const deltaY = e.changedTouches[0].clientY - touchStartPos.y;

    if (Math.abs(deltaX) > 35 && Math.abs(deltaY) < 45) {
      if (deltaX > 35) {
        setCollapsedLessonIds(prev => prev.filter(id => id !== lessonId));
        setExpandedLessonIds(prev => prev.includes(lessonId) ? prev : [...prev, lessonId]);
      } else if (deltaX < -35) {
        setExpandedLessonIds(prev => prev.filter(id => id !== lessonId));
        setCollapsedLessonIds(prev => prev.includes(lessonId) ? prev : [...prev, lessonId]);
      }
    }

    setTouchStartPos(null);
  };

  // Unified Menu States
  const [isAddMenuOpen, setIsAddMenuOpen] = useState(false);
  const [isToolsMenuOpen, setIsToolsMenuOpen] = useState(false);
  const addMenuRef = React.useRef<HTMLDivElement>(null);
  const toolsMenuRef = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (addMenuRef.current && !addMenuRef.current.contains(e.target as Node)) {
        setIsAddMenuOpen(false);
      }
      if (toolsMenuRef.current && !toolsMenuRef.current.contains(e.target as Node)) {
        setIsToolsMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const handleRefreshCalendar = () => {
    refreshCalendarAndDashboard();
    showRefreshToast(t('dataRefreshed'));
  };

  // Reschedule Modal State
  const [rescheduleLesson, setRescheduleLesson] = useState<Lesson | null>(null);
  const [newDate, setNewDate] = useState<string>('');
  const [newTime, setNewTime] = useState<string>('');
  const [rescheduleSuccess, setRescheduleSuccess] = useState<string>('');
  const [rescheduleZoomWarning, setRescheduleZoomWarning] = useState<string>('');
  const [isSavingReschedule, setIsSavingReschedule] = useState(false);

  // Working hours from profile
  const workingStart = profile.workingHours?.startTime || '09:00';
  const workingEnd = profile.workingHours?.endTime || '21:30';

  // CONFLICT DETECTION & INFINITE RECURRING CALENDAR PROJECTION
  const activeLessons = useMemo(() => {
    // Project recurring lessons for active groups around the viewed date window (-2 months to +4 months around selectedDate)
    // S7-4: clamp via addMonthsClamped — setMonth on day 31 overflows.
    const startRange = parseLocalDate(addMonthsClamped(selectedDate, -2));
    startRange.setDate(1);

    const endRange = parseLocalDate(addMonthsClamped(selectedDate, 4));
    endRange.setDate(0);

    const startDateStr = formatLocalDate(startRange);
    const endDateStr = formatLocalDate(endRange);

    // CROSS165-X1 (neighbour of FIX165-A 21-P2): the calendar never
    // dropped phantom lessons — an archived student's unstarted 1:1
    // showed, badged conflicts, and blocked reschedules onto its
    // slot. History (report/payment) stays, per the shared rule.
    return getProjectedLessonsForRange(startDateStr, endDateStr, groups, lessons, profile.defaultZoomLink, groupWeeklySessions, getFullLessonsSnapshot())
      .filter((l) => !isPhantomLesson(l, students, groups));
  }, [lessons, getFullLessonsSnapshot, groups, students, selectedDate, profile.defaultZoomLink, groupWeeklySessions]);

  const conflictsMap = useMemo(() => {
    const map: Record<string, Lesson[]> = {};
    activeLessons.forEach((l) => {
      if (normTok21(l.status) === 'cancelled' || normTok21(l.status) === 'completed') return;
      const key = `${l.date}_${l.time}`;
      if (!map[key]) map[key] = [];
      map[key].push(l);
    });
    return map;
  }, [activeLessons]);

  const allConflicts = useMemo(() => {
    const conflicts: string[] = [];
    // Only active, uncompleted, non-cancelled sessions participate in schedule conflicts
    const activeUnfinished = activeLessons.filter(l => normTok21(l.status) !== 'cancelled' && normTok21(l.status) !== 'completed');
    
    // Group by date first to avoid O(N^2) across the entire dataset
    const lessonsByDate: Record<string, Lesson[]> = {};
    activeUnfinished.forEach(l => {
      if (!lessonsByDate[l.date]) lessonsByDate[l.date] = [];
      lessonsByDate[l.date].push(l);
    });

    Object.values(lessonsByDate).forEach(dayLessonsList => {
      for (let i = 0; i < dayLessonsList.length; i++) {
        for (let j = i + 1; j < dayLessonsList.length; j++) {
          // Pass10 #3: display probes include same-group pairs (exact-slot
          // duplicates stay exempt inside) — an existing same-group
          // double-booking must badge like a cross-group one.
          if (checkOverlapIncludingSameGroup(dayLessonsList[i], dayLessonsList[j])) {
            if (!conflicts.includes(dayLessonsList[i].id)) conflicts.push(dayLessonsList[i].id);
            if (!conflicts.includes(dayLessonsList[j].id)) conflicts.push(dayLessonsList[j].id);
          }
        }
      }
    });
    
    return conflicts;
  }, [activeLessons]);

  // Perf 2026-12-22: hasConflict ran a linear find over activeLessons
  // (+ linear includes) for every rendered month/week/day lesson.
  const conflictIdSet = useMemo(() => new Set(allConflicts), [allConflicts]);
  const activeLessonById = useMemo(() => {
    const map = new Map<string, Lesson>();
    for (const l of activeLessons) if (l.id && !map.has(l.id)) map.set(l.id, l);
    return map;
  }, [activeLessons]);
  const activeLessonsByDate = useMemo(() => {
    const map = new Map<string, Lesson[]>();
    for (const l of activeLessons) {
      const arr = map.get(l.date);
      if (arr) arr.push(l); else map.set(l.date, [l]);
    }
    return map;
  }, [activeLessons]);
  const hasConflict = (lessonId: string) => {
    const target = activeLessonById.get(lessonId);
    if (!target || normTok21(target.status) === 'completed' || normTok21(target.status) === 'cancelled') return false;
    return conflictIdSet.has(lessonId);
  };

  const getConflictingLessonsForLesson = (lesson: Lesson) => {
    if (normTok21(lesson.status) === 'cancelled' || normTok21(lesson.status) === 'completed') return [];
    return dayLessons.filter(l => l.id !== lesson.id && normTok21(l.status) !== 'cancelled' && normTok21(l.status) !== 'completed' && checkOverlapIncludingSameGroup(lesson, l));
  };

  const findConflictingLesson = (date: string, time: string, excludeLessonId?: string, durationMinutes?: number, targetGroupId?: string) => {
    const dummy = { id: 'dummy', date, time, durationMinutes: money21(durationMinutes) || 60, groupId: targetGroupId };
    // Review21: rescheduling onto the SAME group's overlapping (or
    // exact-slot) lesson is a real double-booking — plain
    // checkOverlap exempted every same-group pair.
    const conflictsWith = (l: Lesson) => l.id !== excludeLessonId && !isGone21(l)
      && normTok21(l.status) !== 'cancelled' && normTok21(l.status) !== 'completed'
      && (checkOverlapIncludingSameGroup(dummy, l)
        || Boolean(targetGroupId && l.groupId === targetGroupId
          && (normalizeDateToISO(l.date) || l.date) === (normalizeDateToISO(date) || date)
          && normalizeTime(l.time) === normalizeTime(time)));
    const inWindow = activeLessons.find(conflictsWith);
    if (inWindow || !date) return inWindow;
    // Review19 #32: activeLessons only projects -2..+4 months around
    // the viewed date, so rescheduling 6 months out onto another
    // group's weekly slot showed no conflict and enabled save.
    // Project the target date itself, however far out it is.
    const projectedOnDate = getProjectedLessonsForRange(
      date,
      date,
      groups,
      lessons,
      profile.defaultZoomLink,
      groupWeeklySessions,
      getFullLessonsSnapshot()
    );
    return projectedOnDate.find(l => conflictsWith(l) && !isPhantomLesson(l, students, groups));
  };

  // Review19 #32: one memoized conflict for the reschedule modal
  // (the far-date projection above must not run 3× per render).
  const rescheduleConflict = useMemo(
    () => (rescheduleLesson && newDate && newTime
      ? findConflictingLesson(newDate, newTime, rescheduleLesson.id, rescheduleLesson.durationMinutes, rescheduleLesson.groupId)
      : undefined),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [rescheduleLesson, newDate, newTime, activeLessons, groups, lessons, groupWeeklySessions]
  );

  // DAY VIEW CALCULATIONS
  const dayLessons = useMemo(() => {
    return [...(activeLessonsByDate.get(selectedDate) || [])]
      .sort((a, b) => parseTimeForSort(a.time) - parseTimeForSort(b.time));
  }, [activeLessons, selectedDate]);

  // Specific conflicts for the currently selected day only
  const selectedDayConflicts = useMemo(() => {
    return dayLessons.filter((l) => normTok21(l.status) !== 'cancelled' && normTok21(l.status) !== 'completed' && conflictIdSet.has(l.id));
  }, [dayLessons, allConflicts]);

  // Exact conflicting pairs for the selected day
  const dayConflictPairs = useMemo(() => {
    const pairs: { lessonA: Lesson; lessonB: Lesson }[] = [];
    for (let i = 0; i < dayLessons.length; i++) {
      for (let j = i + 1; j < dayLessons.length; j++) {
        if (
          normTok21(dayLessons[i].status) !== 'cancelled' && normTok21(dayLessons[i].status) !== 'completed' &&
          normTok21(dayLessons[j].status) !== 'cancelled' && normTok21(dayLessons[j].status) !== 'completed' &&
          checkOverlapIncludingSameGroup(dayLessons[i], dayLessons[j])
        ) {
          pairs.push({ lessonA: dayLessons[i], lessonB: dayLessons[j] });
        }
      }
    }
    return pairs;
  }, [dayLessons]);

  // WEEK VIEW CALCULATIONS
  const weekDays = useMemo(() => {
    const current = parseLocalDate(selectedDate);
    const dayOfWeek = current.getDay();
    const distanceToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
    
    const monday = new Date(current);
    monday.setDate(current.getDate() + distanceToMonday);

    const days = [];
    const dayNames = ['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'];

    for (let i = 0; i < 7; i++) {
      const d = new Date(monday);
      d.setDate(monday.getDate() + i);
      const dateStr = formatLocalDate(d);
      const lessonsOnDay = [...(activeLessonsByDate.get(dateStr) || [])].sort((a, b) => parseTimeForSort(a.time) - parseTimeForSort(b.time));

      days.push({
        dateStr,
        dayName: dayNames[i],
        dayNumber: d.getDate(),
        monthName: d.toLocaleDateString(undefined, { month: 'short' }),
        isToday: dateStr === todayStr,
        isSelected: dateStr === selectedDate,
        lessons: lessonsOnDay,
      });
    }
    return days;
  }, [selectedDate, activeLessons, todayStr]);

  // MONTH VIEW CALCULATIONS
  const monthData = useMemo(() => {
    const current = parseLocalDate(selectedDate);
    const year = current.getFullYear();
    const month = current.getMonth();

    const firstDayOfMonth = new Date(year, month, 1);
    const daysInMonth = new Date(year, month + 1, 0).getDate();

    let startDayOfWeek = firstDayOfMonth.getDay() - 1;
    if (startDayOfWeek === -1) startDayOfWeek = 6;

    const monthName = firstDayOfMonth.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

    const gridDays = [];
    for (let i = 0; i < startDayOfWeek; i++) {
      gridDays.push(null);
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const dateStr = `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
      const lessonsOnDay = activeLessonsByDate.get(dateStr) || [];

      gridDays.push({
        dayNumber: day,
        dateStr,
        isToday: dateStr === todayStr,
        isSelected: dateStr === selectedDate,
        lessons: lessonsOnDay,
        hasConflict: lessonsOnDay.some((l) => hasConflict(l.id)),
      });
    }

    return { monthName, gridDays };
  }, [selectedDate, activeLessons, todayStr]);

  // RESCHEDULE ACTION
  const openReschedule = (lesson: Lesson) => {
    setRescheduleLesson(lesson);
    setNewDate(lesson.date);
    setNewTime(lesson.time);
    setRescheduleSuccess('');
    setRescheduleZoomWarning('');
    setIsSavingReschedule(false);
  };

  const handleSaveReschedule = async () => {
    if (!rescheduleLesson || !newDate || !newTime || isSavingReschedule) return;
    setIsSavingReschedule(true);
    // Review19 #32: never save into a known conflict, even if the
    // disabled button state was somehow bypassed.
    if (rescheduleConflict) {
      setRescheduleZoomWarning(t('schedule_conflict_alert'));
      setIsSavingReschedule(false);
      return;
    }

    const lessonBefore = rescheduleLesson;
    const dateChanged = newDate !== lessonBefore.date;
    const timeChanged = newTime !== lessonBefore.time;

    // S7-1: pass the shown lesson as snapshot (a projected l_auto lesson
    // has no stored row) and AWAIT the write — Zoom moves and the success
    // message happen only after the lesson actually moved.
    try {
      await updateLesson(rescheduleLesson.id, {
        date: newDate,
        time: newTime,
      }, lessonBefore);
    } catch (err) {
      console.error('Reschedule write failed:', err);
      setRescheduleZoomWarning(_t(
        'تعذّر حفظ الموعد الجديد — الحصة لم تتحرك. حاول مجددًا.',
        'Could not save the new time — the lesson did not move. Please try again.',
        'Die neue Zeit konnte nicht gespeichert werden – die Lektion wurde nicht verschoben. Bitte erneut versuchen.'
      ));
      setIsSavingReschedule(false);
      return;
    }

    // X-P2-6: an online lesson's date/time change must also move the meeting
    // inside Zoom itself — same meeting, same join link, never a new meeting.
    // The session is resolved from the lesson's ORIGINAL slot (before the move).
    let zoomWarning = '';
    // Team10 2026-12-21: correcting the date of a cancelled/completed
    // lesson is a record edit — never move the group's Zoom meeting
    // for it (the executor already refuses rescheduling those).
    if ((dateChanged || timeChanged)
      && normTok21(lessonBefore.status) !== 'cancelled'
      && normTok21(lessonBefore.status) !== 'completed') {
      const targetGroup = groups.find(g => g.id === lessonBefore.groupId)
        || (lessonBefore.groupName
          ? groups.find(g => g.name && g.name.trim().toLowerCase() === lessonBefore.groupName!.trim().toLowerCase())
          : undefined);
      // P21 (fifth-pass): N22's shared helper — a lesson mistyped 'online'
      // for an offline group must not move a Zoom meeting that does not exist.
      const isOnlineLesson = isEffectivelyOnlineLesson(lessonBefore, targetGroup);
      if (isOnlineLesson && !isMeetGroup(targetGroup)) {
        const session = resolveActiveWeeklySessionForLesson({
          group: targetGroup,
          lesson: lessonBefore,
          groupWeeklySessions
        });
        if (session) {
          const zoomRes = await patchZoomMeetingForLessonReschedule({
            session,
            newDate,
            newTime,
            // X-P1-12: the lesson's real duration, never an assumed 60 minutes.
            durationMinutes: money21(lessonBefore.durationMinutes) || money21(targetGroup?.lessonDurationMinutes) || 60,
            timezone: session.timezone,
            originalDate: lessonBefore.date,
            originalTime: lessonBefore.time
          });
          if (!zoomRes.ok && !zoomRes.skipped) {
            // No API-managed meeting (skipped) needs no warning: there is
            // nothing in Zoom to move. A real PATCH failure is shown so the
            // teacher knows the link still points at the old time.
            zoomWarning = _t(
              'تعذّر نقل اجتماع Zoom — الرابط ما زال على الموعد القديم. انقل الاجتماع يدويًا من Zoom.',
              'Could not move the Zoom meeting — the link still points to the old time. Please move the meeting manually in Zoom.',
              'Das Zoom-Meeting konnte nicht verschoben werden — der Link zeigt noch auf die alte Zeit. Bitte verschiebe das Meeting manuell in Zoom.'
            );
          }
        }
      }
    }

    setIsSavingReschedule(false);
    if (zoomWarning) {
      // The lesson moved but Zoom did not — keep the dialog open so
      // the warning is actually read (it used to vanish with the
      // auto-close below); the teacher closes it manually.
      setRescheduleZoomWarning(zoomWarning);
      setRescheduleSuccess(t('schedule_reschedule_success'));
      return;
    }
    // Sandbox 2026-12-22: close IMMEDIATELY on success — the dialog
    // used to linger 1200ms showing the success line (and Save
    // stayed tappable, inviting a second reschedule). Success is
    // confirmed by toast instead.
    setRescheduleLesson(null);
    setRescheduleSuccess('');
    setRescheduleZoomWarning('');
    showRefreshToast(t('schedule_reschedule_success'));
  };

  const handleOpenCall = (e: React.MouseEvent, targetLesson: Lesson) => {
    e.stopPropagation();
    const targetGroup = targetLesson.groupId
      ? (groups.find(g => g.id === targetLesson.groupId) || groups.find(g => g.name && g.name.trim().toLowerCase() === targetLesson.groupId.trim().toLowerCase()))
      : (targetLesson.groupName ? groups.find(g => g.name && g.name.trim().toLowerCase() === targetLesson.groupName!.trim().toLowerCase()) : undefined);

    const groupSts = targetGroup
      ? students.filter(s => !isGone21(s) && !isArchived21(s) && studentBelongsToGroup(s, targetGroup.id))
      : [];

    const targetStudent = students.find(s =>
      !isGone21(s) && !isArchived21(s) && (
        (targetLesson.studentId && s.id === targetLesson.studentId) ||
        (targetLesson.studentName && s.name.trim().toLowerCase() === targetLesson.studentName.trim().toLowerCase())
      )
    );

    const effectiveStudents = groupSts.length > 0 ? groupSts : (targetStudent ? [targetStudent] : []);

    if (effectiveStudents.length > 1) {
      setSelectParentModalData({
        isOpen: true,
        title: targetGroup?.name || targetLesson.title || _t('اختيار ولي الأمر للاتصال', 'Select Parent to Call', 'Elternteil anrufen'),
        students: effectiveStudents,
      });
    } else if (effectiveStudents.length === 1) {
      const st = effectiveStudents[0];
      const phone = st.parentPhone || st.phone;
      if (phone) {
        const clean = cleanPhoneNumberForTel(phone);
        if (clean) {
          window.open(`tel:${clean}`, '_self');
          return;
        }
      }
      setSelectParentModalData({
        isOpen: true,
        title: st.name,
        students: effectiveStudents,
      });
    }
  };

  const handleOpenWhatsApp = (e: React.MouseEvent, targetLesson: Lesson) => {
    e.stopPropagation();
    const targetGroup = targetLesson.groupId
      ? (groups.find(g => g.id === targetLesson.groupId) || groups.find(g => g.name && g.name.trim().toLowerCase() === targetLesson.groupId.trim().toLowerCase()))
      : (targetLesson.groupName ? groups.find(g => g.name && g.name.trim().toLowerCase() === targetLesson.groupName!.trim().toLowerCase()) : undefined);

    const groupSts = targetGroup
      ? students.filter(s => !isGone21(s) && !isArchived21(s) && studentBelongsToGroup(s, targetGroup.id))
      : [];

    const targetStudent = students.find(s =>
      !isGone21(s) && !isArchived21(s) && (
        (targetLesson.studentId && s.id === targetLesson.studentId) ||
        (targetLesson.studentName && s.name.trim().toLowerCase() === targetLesson.studentName.trim().toLowerCase())
      )
    );

    const effectiveStudents = groupSts.length > 0 ? groupSts : (targetStudent ? [targetStudent] : []);

    if (effectiveStudents.length > 1) {
      if (resolveGroupInviteLink(targetGroup?.whatsAppGroupLink)) {
        openWhatsAppUrl(buildWhatsAppGroupUrl(targetGroup.whatsAppGroupLink));
      } else {
        setSelectParentModalData({
          isOpen: true,
          title: targetGroup?.name || targetLesson.title || _t('اختيار ولي الأمر', 'Select Parent', 'Elternteil auswählen'),
          students: effectiveStudents,
          lesson: targetLesson,
        });
      }
    } else if (effectiveStudents.length === 1) {
      const st = effectiveStudents[0];
      const contact = resolveStudentWhatsAppContact(st);
      const rawPhone = contact.cleanForUrl || st.parentPhone || st.studentPhone;
      if (rawPhone) {
        openWhatsAppUrl(buildWhatsAppUrl(rawPhone));
      } else {
        openWhatsAppUrl(buildWhatsAppUrl(''));
      }
    } else {
      openWhatsAppUrl(buildWhatsAppUrl(''));
    }
  };

  // GOOGLE CALENDAR ICS EXPORT (TUTORING LESSONS + SCHOOL SCHEDULE)
  const handleExportICS = async () => {
    const schoolSettings = getSchoolSettings(profile);
    const periodsTimings = calculatePeriodsTimings(schoolSettings.periodSettings);
    const timingMap = new Map();
    periodsTimings.forEach(p => timingMap.set(p.periodNumber, p));

    let icsContent = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Glück//Teacher Assistant Complete Calendar//EN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      foldIcsLine('X-WR-CALNAME:Glück Schedule & School Calendar'),
      // calendar #10: events reference TZID=Africa/Cairo — ship the
      // VTIMEZONE definition like the monthly/sessions exports.
      ...AFRICA_CAIRO_VTIMEZONE_LINES
    ];

    // 1. Export Private / Group Tutoring Lessons
    // Review16 #18: include projected recurring lessons for the next
    // 12 months (recurrence is indefinite, so the export is bounded);
    // explicit rows keep exporting exactly as before, past ones included.
    const exportTodayStr = formatLocalDate(new Date());
    const projectedForExport = getProjectedLessonsForRange(
      exportTodayStr,
      addMonthsClamped(exportTodayStr, 12),
      groups,
      lessons,
      profile.defaultZoomLink,
      groupWeeklySessions,
      getFullLessonsSnapshot()
    );
    let tutoringLessonsCount = 0;
    // Review21: an archived student's unstarted lesson (phantom)
    // must not resurrect in the exported calendar; history stays.
    mergeExportLessons(lessons, projectedForExport)
      .filter((l) => !isPhantomLesson(l, students, groups))
      .forEach((l) => {
      const targetGroup = groups.find(g => g.id === l.groupId);
      const groupName = l.groupName || targetGroup?.name || 'Group';
      const grade = l.grade || targetGroup?.grade || 'General';
      // P21 (fifth-pass): N22's shared helper — a lesson mistyped 'online'
      // for an offline group must not get a Zoom link in its ICS event.
      const isOnlineLesson = isEffectivelyOnlineLesson(l, targetGroup);
      const resolvedOnlineLink = isOnlineLesson
        ? resolveActiveMeetingLinkForLesson({
            group: targetGroup,
            lesson: l,
            groupWeeklySessions
          })
        : '';
      const location = isOnlineLesson
        ? resolvedOnlineLink
        : (l.locationAddress || targetGroup?.address || '');

      // X-P2-5: cancelled lessons are skipped (null) and never counted.
      const eventLines = buildTutoringLessonIcsEvent({ lesson: l, groupName, grade, location });
      if (!eventLines) return;
      tutoringLessonsCount++;
      icsContent.push(...eventLines);
    });

    // 2. Export Recurring Weekly School Schedule Periods
    let weeklySchoolClassesCount = 0;
    const now = new Date();

    Object.entries(schoolSettings.presence).forEach(([dayKey, presence]) => {
      if (!presence.active) return;
      const byDay = DAY_KEY_TO_RRULE_BYDAY[dayKey] || 'MO';
      const firstOccurDate = getUpcomingDateForDayKey(dayKey, now);
      const cleanDate = firstOccurDate.replace(/-/g, '');

      const daySchedule = schoolSettings.schedule[dayKey] || [];
      daySchedule.forEach((record) => {
        if (!record.subjectName && !record.className) return;
        const timing = timingMap.get(record.periodNumber);
        if (!timing) return;

        weeklySchoolClassesCount++;
        const cleanStartTime = formatTime(parseTime(timing.startTime)).replace(':', '') + '00';
        const cleanEndTime = formatTime(parseTime(timing.endTime)).replace(':', '') + '00';
        const startDT = `${cleanDate}T${cleanStartTime}`;
        const endDT = `${cleanDate}T${cleanEndTime}`;

        const subject = record.subjectName || (language === 'ar' ? 'حصة مدرسية' : 'School Lesson');
        const cls = record.className ? `(${record.className})` : '';
        const summary = `🏫 ${subject} ${cls}`.trim();

        const descLines = [
          `School Period: ${record.periodNumber} (${timing.startTime} - ${timing.endTime})`,
          record.className ? `Class / Stage: ${record.className}` : '',
          record.subjectName ? `Subject: ${record.subjectName}` : '',
          record.notes ? `Notes / Room: ${record.notes}` : ''
        ].filter(Boolean);

        const periodEvt: SchoolIcsEventItem = {
          uid: `school_period_rrule_d${dayKey}_p${record.periodNumber}@teacherassistant`,
          summary,
          description: descLines.join('\n'),
          location: record.notes ? `School - ${record.notes}` : 'School',
          startDT,
          endDT,
          rrule: `FREQ=WEEKLY;BYDAY=${byDay}`,
          type: 'period',
          periodNumber: record.periodNumber,
          dayKey
        };

        icsContent.push(...formatIcsEventBlock(periodEvt, 15));
      });
    });

    icsContent.push('END:VCALENDAR');

    const icsContentStr = icsContent.join('\r\n');
    const filename = `Schedule_${formatLocalDate(new Date())}.ics`;

    const summaryToast = language === 'ar'
      ? `تم تصدير ${tutoringLessonsCount} درس خصوصي و ${weeklySchoolClassesCount} حصة مدرسية أسبوعية إلى ملف التقويم`
      : `Exported ${tutoringLessonsCount} lessons & ${weeklySchoolClassesCount} weekly school classes to calendar`;
    showExportToast(summaryToast);

    if (Capacitor.isNativePlatform()) {
      try {
        const savedFile = await Filesystem.writeFile({
          path: filename,
          data: icsContentStr,
          directory: Directory.Documents,
          encoding: Encoding.UTF8
        });
        const shareResult = await shareFileNative(savedFile.uri, filename, 'Save Schedule Calendar File');
        // 'shared'/'cancelled': done. 'failed': the helper already showed a
        // clear error toast — fall through to the web download below.
        if (shareResult !== 'failed') {
          return;
        }
      } catch (err) {
        console.warn('Capacitor schedule save/share failed, fallback to web:', err);
      }
    }

    const blob = new Blob([icsContentStr], { type: 'text/calendar;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const goToPrevious = () => {
    if (calendarView === 'month') { setSelectedDate(addMonthsClamped(selectedDate, -1)); return; }
    const current = parseLocalDate(selectedDate);
    if (calendarView === 'day') current.setDate(current.getDate() - 1);
    else current.setDate(current.getDate() - 7);
    setSelectedDate(formatLocalDate(current));
  };

  const goToNext = () => {
    if (calendarView === 'month') { setSelectedDate(addMonthsClamped(selectedDate, 1)); return; }
    const current = parseLocalDate(selectedDate);
    if (calendarView === 'day') current.setDate(current.getDate() + 1);
    else current.setDate(current.getDate() + 7);
    setSelectedDate(formatLocalDate(current));
  };

  const isSelectedToday = selectedDate === todayStr;

  return (
    <div className="space-y-2 font-sans">
      {/* 1. TOP HEADER: Title & Consolidated Actions */}
      <div className="flex items-center justify-between gap-2.5">
        <div>
          <h2 className="text-sm sm:text-base font-black text-text-main flex items-center gap-1.5 sm:gap-2">
            <CalendarIcon className="w-4 h-4 sm:w-5 sm:h-5 text-primary shrink-0" />
            <span>{t('schedule_title')}</span>
          </h2>
          <p className="text-[10px] sm:text-[11px] font-semibold text-text-muted">
            {t('schedule_working_hours')}: {workingStart} - {workingEnd}
          </p>
        </div>

        {/* Action Group: Tools & Primary + Lesson */}
        <div className="flex items-center gap-1.5 shrink-0">
          {/* Calendar Tools Menu (Export / Refresh) */}
          <div className="relative" ref={toolsMenuRef}>
            <button
              onClick={() => {
                setIsToolsMenuOpen(!isToolsMenuOpen);
                setIsAddMenuOpen(false);
              }}
              title={_t('أدوات وتصدير التقويم', 'Calendar Tools & Export', 'Kalender-Tools')}
              className="px-2 h-8 bg-surface hover:bg-surface-hover text-text-main border border-surface-border rounded-xl text-xs font-bold transition flex items-center gap-1 cursor-pointer shadow-2xs active:scale-95"
            >
              <Download className="w-3.5 h-3.5 text-text-muted" />
              <span className="hidden sm:inline">{_t('تصدير وأدوات', 'Export', 'Exportieren')}</span>
              <ChevronDown className="w-3 h-3 text-text-muted opacity-70" />
            </button>

            {isToolsMenuOpen && (
              <div className="absolute end-0 mt-1.5 w-56 bg-surface border border-surface-border rounded-xl shadow-xl z-30 p-1.5 space-y-1 animate-scale-up">
                {!isRedundantScreenHidden('export_screens') && (
                <button
                  onClick={() => {
                    setIsExportMonthlyModalOpen(true);
                    setIsToolsMenuOpen(false);
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 h-9 text-start rounded-lg hover:bg-surface-hover text-xs font-bold text-text-main transition cursor-pointer"
                >
                  <CalendarIcon className="w-4 h-4 text-primary shrink-0" />
                  <div>
                    <div>{_t('تصدير تقويم الشهر (.ics)', 'Export Monthly (.ics)', 'Monatskalender exportieren')}</div>
                    <div className="text-[10px] text-text-muted font-normal">{_t('لتقويم جوجل وآبل للشهر المختار', 'For Google & Apple Calendar', 'Für Kalender-App')}</div>
                  </div>
                </button>
                )}

                <button
                  onClick={() => {
                    handleExportICS();
                    setIsToolsMenuOpen(false);
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 h-9 text-start rounded-lg hover:bg-surface-hover text-xs font-bold text-text-main transition cursor-pointer"
                >
                  <Download className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                  <div>
                    <div>{_t('تصدير كل المواعيد والحصص', 'Export All Lessons (.ics)', 'Alle Termine exportieren')}</div>
                    <div className="text-[10px] text-text-muted font-normal">{_t('يشمل الدروس الخصوصية وجدول المدرسة', 'Includes tutoring & school', 'Inkl. Schulplan')}</div>
                  </div>
                </button>

                <div className="border-t border-surface-border/60 my-1" />

                <button
                  onClick={() => {
                    handleRefreshCalendar();
                    setIsToolsMenuOpen(false);
                  }}
                  className="w-full flex items-center gap-2.5 px-3 py-2 h-9 text-start rounded-lg hover:bg-surface-hover text-xs font-bold text-text-main transition cursor-pointer"
                >
                  <RefreshCw className="w-4 h-4 text-slate-500 shrink-0" />
                  <span>{_t('تحديث ومزامنة التقويم', 'Refresh & Sync', 'Aktualisieren')}</span>
                </button>
              </div>
            )}
          </div>

          {/* Unified Primary "+ حصة" Dropdown Button */}
          <div className="relative" ref={addMenuRef}>
            <button
              onClick={() => {
                setIsAddMenuOpen(!isAddMenuOpen);
                setIsToolsMenuOpen(false);
              }}
              className="px-2.5 h-8 bg-primary hover:bg-primary-hover active:scale-95 text-white font-bold text-xs rounded-xl transition flex items-center gap-1.5 cursor-pointer shadow-sm shadow-primary/20"
            >
              <Plus className="w-4 h-4" />
              <span>{_t('حصة', 'Lesson', 'Unterricht')}</span>
              <ChevronDown className={`w-3.5 h-3.5 transition-transform duration-200 ${isAddMenuOpen ? 'rotate-180' : ''}`} />
            </button>

            {isAddMenuOpen && (
              <div className="absolute end-0 mt-1.5 w-60 sm:w-64 bg-surface border border-surface-border rounded-xl shadow-xl z-30 p-1.5 space-y-1 animate-scale-up">
                {/* Option 1: Scheduled New Lesson */}
                <button
                  onClick={() => {
                    setIsAddLessonModalOpen(true);
                    setIsAddMenuOpen(false);
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 h-9 text-start rounded-lg hover:bg-surface-hover text-xs font-bold text-text-main transition cursor-pointer group"
                >
                  <div className="w-7 h-7 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                    <CalendarIcon className="w-4 h-4" />
                  </div>
                  <div>
                    <div className="text-text-main">{_t('حصة جديدة مجدولة', 'New Scheduled Lesson', 'Neuer Unterricht')}</div>
                    <div className="text-[10px] text-text-muted font-normal">{_t('تحديد موعد مع طالب أو مجموعة', 'Schedule with student/group', 'Mit Schüler/Gruppe planen')}</div>
                  </div>
                </button>

                {/* Option 2: Quick Lesson */}
                <button
                  onClick={() => {
                    setIsAddQuickLessonModalOpen(true);
                    setIsAddMenuOpen(false);
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 h-9 text-start rounded-lg hover:bg-surface-hover text-xs font-bold text-text-main transition cursor-pointer group"
                >
                  <div className="w-7 h-7 rounded-lg bg-amber-500/10 text-amber-600 dark:text-amber-400 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                    <Zap className="w-4 h-4 fill-amber-500" />
                  </div>
                  <div>
                    <div className="text-text-main">{_t('حصة سريعة', 'Quick Lesson', 'Schnellunterricht')}</div>
                    <div className="text-[10px] text-text-muted font-normal">{_t('تسجيل فوري بدون تفاصيل معقدة', 'Instant quick setup', 'Sofort ohne Aufwand')}</div>
                  </div>
                </button>

                {/* Option 3: Start Lesson Now */}
                <button
                  onClick={() => {
                    setShowStartLessonNowModal(true);
                    setIsAddMenuOpen(false);
                  }}
                  className="w-full flex items-center gap-2.5 px-2.5 py-2 h-9 text-start rounded-lg bg-primary/5 hover:bg-primary/10 text-xs font-bold text-primary transition cursor-pointer group border border-primary/20"
                >
                  <div className="w-7 h-7 rounded-lg bg-primary text-white flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform shadow-2xs">
                    <Play className="w-3.5 h-3.5 fill-white" />
                  </div>
                  <div>
                    <div className="text-primary font-black">{_t('بدء الحصة الآن', 'Start Lesson Now', 'Jetzt unterrichten')}</div>
                    <div className="text-[10px] text-text-muted font-normal">{_t('تشغيل المؤقت والغياب فوراً', 'Live timer & attendance', 'Live-Timer & Anwesenheit')}</div>
                  </div>
                </button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* REFRESH TOAST BANNER — pass8 P3-2 live region */}
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">{refreshToastMsg ?? ''}</div>
      {refreshToastMsg && (
        <div aria-hidden="true" className="bg-primary text-white text-xs font-bold p-2.5 rounded-lg flex items-center justify-center gap-2 shadow-md animate-scale-up">
          <CheckCircle2 className="w-4 h-4" />
          <span>✓ {refreshToastMsg}</span>
        </div>
      )}

      {/* EXPORT TOAST BANNER — pass8 P3-2 live region */}
      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">{exportToastMessage ?? ''}</div>
      {exportToastMessage && (
        <div aria-hidden="true" className="bg-primary text-white text-xs font-bold p-2.5 rounded-lg flex items-center justify-center gap-2 shadow-md animate-scale-up">
          <CheckCircle2 className="w-4 h-4" />
          <span>{exportToastMessage}</span>
        </div>
      )}

      {/* CONFLICT ALERT BANNER */}
      {selectedDayConflicts.length > 0 && calendarView === 'day' && (
        <div className="bg-amber-500/10 dark:bg-amber-500/15 border border-amber-500/30 rounded-lg p-2 flex items-center justify-between gap-2 animate-pulse">
          <div className="flex items-center gap-2 text-amber-700 dark:text-amber-400 text-xs font-bold">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>
              {t('schedule_conflict_alert')}: {selectedDate} ({selectedDayConflicts.length} {selectedDayConflicts.length === 1 ? 'حصة متداخلة' : 'حصص متداخلة'})
            </span>
          </div>
        </div>
      )}

      {/* 2. UNIFIED COMPACT CALENDAR TOOLBAR (Date Navigation & View Switcher) */}
      <div className="bg-surface border border-surface-border rounded-xl p-1.5 shadow-2xs flex flex-wrap items-center justify-between gap-1.5">
        {/* Date Navigation Cluster: (Previous Arrow -> Formatted Date Picker -> Next Arrow -> Today Button) */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          {/* Previous Arrow (RTL aware: points to previous date) */}
          <button
            onClick={goToPrevious}
            title={calendarView === 'day' ? _t('اليوم السابق', 'Previous Day', 'Vorheriger Tag') : _t('السابق', 'Previous', 'Zurück')}
            className="w-8 h-8 shrink-0 flex items-center justify-center rounded-lg bg-surface-hover hover:bg-surface-border/60 text-text-main transition cursor-pointer active:scale-95 border border-surface-border/50"
          >
            <ChevronLeft className="w-4 h-4 rtl:rotate-180 text-text-main" />
          </button>

          {/* Interactive Date Picker & Formatted Label */}
          <div className="relative flex items-center">
            {calendarView === 'day' ? (
              <label className="flex items-center gap-1.5 px-2 h-8 bg-surface-hover/80 hover:bg-surface-hover border border-surface-border rounded-lg cursor-pointer transition text-xs font-extrabold text-text-main select-none shadow-2xs">
                <CalendarIcon className="w-3.5 h-3.5 text-primary shrink-0" />
                <span>
                  {parseLocalDate(selectedDate).toLocaleDateString(language === 'ar' ? 'ar-EG' : undefined, {
                    weekday: 'short',
                    day: 'numeric',
                    month: 'short'
                  })}
                </span>
                {isSelectedToday && (
                  <span className="text-[10px] font-black text-primary bg-primary/10 px-1.5 py-0.2 rounded">
                    {_t('اليوم', 'Today', 'Heute')}
                  </span>
                )}
                <input
                  type="date"
                  value={selectedDate}
                  onChange={(e) => setSelectedDate(e.target.value)}
                  className="sr-only"
                />
              </label>
            ) : calendarView === 'week' ? (
              <div className="flex items-center gap-1.5 px-2 h-8 bg-surface-hover/80 border border-surface-border rounded-lg text-xs font-mono font-extrabold text-text-main shadow-2xs">
                <CalendarIcon className="w-3.5 h-3.5 text-primary shrink-0" />
                <span>{weekDays[0].dateStr.substring(5)} — {weekDays[6].dateStr.substring(5)}</span>
              </div>
            ) : (
              <div className="flex items-center gap-1.5 px-2 h-8 bg-surface-hover/80 border border-surface-border rounded-lg text-xs font-extrabold text-text-main shadow-2xs">
                <CalendarIcon className="w-3.5 h-3.5 text-primary shrink-0" />
                <span>{monthData.monthName}</span>
              </div>
            )}
          </div>

          {/* Next Arrow (RTL aware: points to next date) */}
          <button
            onClick={goToNext}
            title={calendarView === 'day' ? _t('اليوم التالي', 'Next Day', 'Nächster Tag') : _t('التالي', 'Next', 'Weiter')}
            className="w-8 h-8 shrink-0 flex items-center justify-center rounded-lg bg-surface-hover hover:bg-surface-border/60 text-text-main transition cursor-pointer active:scale-95 border border-surface-border/50"
          >
            <ChevronRight className="w-4 h-4 rtl:rotate-180 text-text-main" />
          </button>

          {/* Today Shortcut Button */}
          {!isSelectedToday && (
            <button
              onClick={() => setSelectedDate(todayStr)}
              className="text-[11px] font-bold text-primary hover:text-primary-hover bg-primary-soft hover:bg-primary-soft/80 px-2.5 h-8 rounded-lg border border-primary-border transition cursor-pointer shadow-2xs active:scale-95"
            >
              {t('schedule_today')}
            </button>
          )}
        </div>

        {/* Current Alternating Week Indicator & View Switcher Tabs (Day / Week / Month) */}
        <div className="flex items-center gap-1.5 flex-wrap sm:flex-nowrap">
          <div className="flex items-center gap-1 px-1.5 h-8 rounded-lg bg-primary-soft text-primary border border-primary-border/60 text-[10.5px] font-black shrink-0 shadow-2xs">
            <Repeat className="w-3 h-3 shrink-0 text-primary" />
            <span>{_t('هذا الأسبوع:', 'This week:', 'Diese Woche:')}</span>
            <span className="font-mono bg-primary text-white px-1.5 py-0.2 rounded text-[9.5px]">
              {_t('أسبوع', 'Week', 'Woche')} {getCurrentAlternatingWeek()}
            </span>
          </div>

          <div className="flex items-center bg-surface-hover p-0.5 rounded-lg text-xs font-bold gap-0.5 border border-surface-border/60">
          <button
            onClick={() => setCalendarView('day')}
            className={`px-2 h-8 rounded-md transition-all cursor-pointer whitespace-nowrap text-[11px] sm:text-xs font-extrabold ${
              calendarView === 'day' ? 'bg-primary text-white shadow-2xs' : 'text-text-muted hover:text-text-main'
            }`}
          >
            {t('schedule_day_view')}
          </button>
          <button
            onClick={() => setCalendarView('week')}
            className={`px-2 h-8 rounded-md transition-all cursor-pointer whitespace-nowrap text-[11px] sm:text-xs font-extrabold ${
              calendarView === 'week' ? 'bg-primary text-white shadow-2xs' : 'text-text-muted hover:text-text-main'
            }`}
          >
            {t('schedule_week_view')}
          </button>
          <button
            onClick={() => setCalendarView('month')}
            className={`px-2 h-8 rounded-md transition-all cursor-pointer whitespace-nowrap text-[11px] sm:text-xs font-extrabold ${
              calendarView === 'month' ? 'bg-primary text-white shadow-2xs' : 'text-text-muted hover:text-text-main'
            }`}
          >
            {t('schedule_month_view')}
          </button>
        </div>
      </div>
      </div>

      {/* 1. DAY VIEW */}
      {calendarView === 'day' && (
        <div className="bg-surface border border-surface-border rounded-lg p-2 sm:p-2.5 shadow-2xs space-y-2">
          <div className="flex items-center justify-between text-xs font-bold border-b border-surface-border pb-1.5">
            <span className="text-text-muted uppercase text-[11px]">({dayLessons.length}) {t('schedule_title')}</span>
            {selectedDayConflicts.length === 0 ? (
              <span className="text-primary flex items-center gap-1 text-[10px] font-bold">
                <CheckCircle2 className="w-3 h-3" /> {t('schedule_no_conflicts')}
              </span>
            ) : (
              <span className="text-primary flex items-center gap-1 text-[10px] font-bold">
                <AlertTriangle className="w-3.5 h-3.5 animate-pulse text-primary" /> {t('schedule_conflict')} ({selectedDayConflicts.length})
              </span>
            )}
          </div>

          {/* Interactive Conflict Resolution Banner for Day View */}
          {dayConflictPairs.length > 0 && (
            <div className="bg-primary-soft border border-primary-border rounded-xl p-2.5 sm:p-3 space-y-2 shadow-2xs">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4 text-primary shrink-0 animate-bounce" />
                  <span className="text-xs font-black text-text-main">
                    {_t(`يوجد تعارض في مواعيد اليوم (${dayConflictPairs.length})`, `Schedule Conflicts on this day (${dayConflictPairs.length})`, `Terminkonflikte an diesem Tag (${dayConflictPairs.length})`)}
                  </span>
                </div>
                <span className="text-[10px] font-bold text-primary bg-surface px-2 py-0.5 rounded-full border border-primary-border/40 shrink-0">
                  {_t('يتطلب التدخل', 'Needs attention', 'Aktion erforderlich')}
                </span>
              </div>

              <div className="space-y-1">
                {dayConflictPairs.map((pair, idx) => (
                  <div 
                    key={idx} 
                    className="bg-surface border border-primary-border/40 rounded-lg p-2 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                  >
                    <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openLessonControl(pair.lessonA)}
                          className="font-black text-text-main hover:text-primary hover:underline text-start cursor-pointer"
                        >
                          {pair.lessonA.studentName || pair.lessonA.groupName || pair.lessonA.title}
                        </button>
                        <span className="font-mono text-primary font-bold bg-primary-soft px-1.5 py-0.2 rounded text-[11px] border border-primary-border/30">
                          {pair.lessonA.time}
                        </span>
                      </div>

                      <span className="text-primary font-bold text-[11px]">
                        ⚡ {_t('يتعارض مع', 'conflicts with', 'kollidiert mit')}
                      </span>

                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => openLessonControl(pair.lessonB)}
                          className="font-black text-text-main hover:text-primary hover:underline text-start cursor-pointer"
                        >
                          {pair.lessonB.studentName || pair.lessonB.groupName || pair.lessonB.title}
                        </button>
                        <span className="font-mono text-primary font-bold bg-primary-soft px-1.5 py-0.2 rounded text-[11px] border border-primary-border/30">
                          {pair.lessonB.time}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0 self-end sm:self-center">
                      <button
                        type="button"
                        onClick={() => openReschedule(pair.lessonB)}
                        className="h-9 px-3 py-1 text-[11px] font-bold bg-primary hover:bg-primary-hover text-white rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1 shadow-2xs"
                        title={_t('تغيير موعد الحصة لحل التعارض', 'Reschedule to resolve conflict', 'Termin ändern')}
                      >
                        <ArrowLeftRight className="w-3 h-3" />
                        <span>{_t('تغيير الموعد', 'Reschedule', 'Verschieben')}</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* School Presence Block in Day View */}
          {(() => {
            const currentDayNum = parseLocalDate(selectedDate).getDay();
            const schoolSettings = getSchoolSettings(profile);
            const dayKey = String(currentDayNum);
            const presence = schoolSettings.presence[dayKey];
            
            if (!presence || !presence.active) return null;
            
            const periods = calculatePeriodsTimings(schoolSettings.periodSettings);
            const schedule = schoolSettings.schedule[dayKey] || [];
            const scheduledPeriods = periods
              .map(p => {
                const rec = schedule.find(s => s.periodNumber === p.periodNumber);
                const hasContent = Boolean(rec && (rec.subjectName || rec.className));
                return { period: p, record: rec, hasContent };
              })
              .filter(item => item.hasContent);

            return (
              <div className="p-2.5 sm:p-3 rounded-xl bg-primary-soft/30 border border-primary-border/40 space-y-2 shadow-2xs">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <BookOpen className="w-5 h-5 text-primary shrink-0" />
                    <div>
                      <h4 className="text-xs font-black text-text-main">
                        {_t('فترة التواجد بالمدرسة', 'School Presence Block', 'Schulpräsenzzeit')}
                      </h4>
                      <p className="text-[10px] text-text-muted font-mono">
                        {presence.arrivalTime} ← {presence.departureTime}
                      </p>
                    </div>
                  </div>
                  <span className="text-[10.5px] font-bold text-primary">
                    {_t('يوم عمل مدرسة', 'School Day', 'Schultag')}
                  </span>
                </div>

                {scheduledPeriods.length > 0 && (
                  <div className="space-y-1.5 pt-2 border-t border-primary-border/30">
                    <div className="text-[10px] font-black text-text-muted uppercase tracking-wider">
                      {_t('الحصص والنشاط المدرسي اليوم', 'Periods & School Activities Today', 'Tägliche Schulstunden')}
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {scheduledPeriods.map(({ period: p, record: rec }) => (
                        <div 
                          key={p.periodNumber}
                          className="p-2 rounded-lg border flex items-center justify-between gap-2 text-[11px] bg-primary-soft/30 dark:bg-primary-soft/15 border-primary-border/40"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="w-4 h-4 rounded bg-primary-soft text-primary flex items-center justify-center font-black text-[9px]">
                              {p.periodNumber}
                            </span>
                            <div className="min-w-0">
                              <div className="font-bold text-text-main font-mono tracking-wider">
                                {p.startTime}-{p.endTime}
                              </div>
                              <div className="font-semibold text-text-muted truncate text-[10px]">
                                {rec?.className ? (
                                  <span>
                                    <strong className="font-black text-text-main text-[11px]">{rec.className}</strong>
                                    {rec.subjectName && (
                                      <span className="text-[9px] font-bold text-primary ms-1 uppercase">
                                        ({rec.subjectName})
                                      </span>
                                    )}
                                  </span>
                                ) : (
                                  rec?.subjectName
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {dayLessons.length === 0 ? (
            <div className="text-center py-10 space-y-2">
              <Clock className="w-8 h-8 text-text-muted/40 mx-auto" />
              <p className="text-xs font-bold text-text-muted">{t('schedule_no_lessons_day')}</p>
              <button
                onClick={() => setIsAddLessonModalOpen(true)}
                className="h-9 px-3 inline-flex items-center text-xs font-bold text-primary hover:underline cursor-pointer"
              >
                + {t('schedule_add_lesson_for')}
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-1.5 sm:gap-2 items-start">
              {dayLessons.map((lesson) => {
                const isCompleted = normTok21(lesson.status) === 'completed';
                const isCancelled = normTok21(lesson.status) === 'cancelled';
                const conflict = !isCompleted && !isCancelled && hasConflict(lesson.id);

                return (
                  <div
                    key={lesson.id}
                    className="flex items-start gap-2 sm:gap-3 relative group"
                  >
                    {/* Time Column on Timeline */}
                    <div
                      className={`w-11 sm:w-12 text-end text-xs font-black font-mono shrink-0 pt-2 ${
                        isCompleted ? 'text-text-muted' : 'text-primary'
                      }`}
                    >
                      <span className="block">{lesson.time}</span>
                    </div>

                    {/* Timeline Rail: Dot + Connecting Line */}
                    <div className="flex flex-col items-center shrink-0 self-stretch relative">
                      <div className={`w-3.5 h-3.5 rounded-full border-2 shrink-0 z-10 mt-2 transition-all ${
                        conflict
                          ? 'border-primary bg-primary/20 ring-2 ring-primary/40 animate-bounce'
                          : isCompleted
                          ? 'border-surface-border bg-surface-hover ring-2 ring-surface-border'
                          : isCancelled
                          ? 'border-text-muted bg-surface-hover ring-2 ring-surface-border'
                          : 'border-primary bg-primary/20 ring-2 ring-primary/20'
                      }`} />
                      <div className="w-0.5 bg-surface-border flex-1 -mt-0.5 min-h-[24px] group-last:hidden" />
                    </div>

                    {/* Compact Session Card (72-80px Height) */}
                    <div 
                      onTouchStart={(e) => handleCardTouchStart(e, lesson.id)}
                      onTouchEnd={(e) => handleCardTouchEnd(e, lesson.id)}
                      className={`flex-1 min-w-0 border rounded-xl p-2 sm:p-2.5 transition-all shadow-2xs ${
                      conflict
                        ? 'border-primary/40 bg-primary-soft/30'
                        : isCompleted
                        ? 'bg-surface-hover/50 border-surface-border'
                        : isCancelled
                        ? 'bg-surface-hover/30 border-surface-border opacity-70'
                        : 'bg-surface hover:bg-surface-hover/60 border-surface-border hover:border-primary/40'
                    }`}>
                      <div className="space-y-1.5">
                        {/* Row 1: Student/Group Name + Actions */}
                        <div className="flex flex-wrap items-center gap-x-1 gap-y-0.5 min-w-0">
                          <div
                            onClick={() => openLessonControl(lesson)}
                            className="min-w-0 w-full cursor-pointer"
                          >
                            <div className="flex items-baseline gap-1.5 min-w-0">
                              <h4
                                dir="auto"
                                title={groups.find(g => g.id === lesson.groupId)?.name || lesson.studentName || lesson.groupName || lesson.title}
                                className={`text-sm sm:text-[15px] font-black line-clamp-2 break-words text-start transition-colors ${
                                isCompleted
                                  ? 'text-text-muted'
                                  : isCancelled
                                  ? 'line-through text-text-muted'
                                  : 'text-text-main group-hover:text-primary'
                              }`}>
                                {groups.find(g => g.id === lesson.groupId)?.name || lesson.studentName || lesson.groupName || lesson.title}
                              </h4>
                              {lesson.groupId && groups.find(g => g.id === lesson.groupId) && lesson.studentName && lesson.studentName !== groups.find(g => g.id === lesson.groupId)?.name && (
                                <span className="text-xs text-text-muted truncate shrink-0">
                                  ({lesson.studentName})
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Action Buttons (Quiet Calm Theme Colors) */}
                          <div className="flex flex-nowrap items-center justify-end gap-0 ms-auto w-full">
                            <button
                              type="button"
                              onClick={(e) => handleOpenCall(e, lesson)}
                              title={_t('اتصال بولي الأمر', 'Call Parent', 'Elternteil anrufen')}
                              className="w-7 h-7 shrink-0 flex items-center justify-center text-text-muted hover:text-primary hover:bg-primary-soft rounded-lg transition-all cursor-pointer"
                              aria-label="Call Parent"
                            >
                              <Phone className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                            </button>

                            <button
                              type="button"
                              onClick={(e) => handleOpenWhatsApp(e, lesson)}
                              title={
                                (() => {
                                  const targetGroup = lesson.groupId ? (groups.find(g => g.id === lesson.groupId) || groups.find(g => g.name && g.name.trim().toLowerCase() === lesson.groupId.trim().toLowerCase())) : undefined;
                                  const groupSts = targetGroup ? students.filter(s => !isGone21(s) && !isArchived21(s) && studentBelongsToGroup(s, targetGroup.id)) : [];
                                  return groupSts.length > 1 ? _t('فتح مجموعة الواتساب / اختيار ولي الأمر', 'Open WhatsApp Group / Select Parent', 'WhatsApp-Gruppe / Elternteil auswählen') : _t('إرسال واتساب لولي الأمر', 'Send WhatsApp to Parent', 'WhatsApp an Eltern senden');
                                })()
                              }
                              className="w-7 h-7 shrink-0 flex items-center justify-center text-text-muted hover:text-primary hover:bg-primary-soft rounded-lg transition-all cursor-pointer"
                              aria-label="Open WhatsApp"
                            >
                              <MessageCircle className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                            </button>

                            {(() => {
                              const targetGroup = lesson.groupId ? (groups.find(g => g.id === lesson.groupId) || groups.find(g => g.name && g.name.trim().toLowerCase() === lesson.groupId.trim().toLowerCase())) : undefined;
                              const groupSts = targetGroup ? students.filter(s => !isGone21(s) && !isArchived21(s) && studentBelongsToGroup(s, targetGroup.id)) : [];
                              if (groupSts.length > 1) {
                                return (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setQueueLesson(lesson);
                                    }}
                                    title={_t(`طابور إرسال الواتساب السريع (${groupSts.length} طلاب)`, `WhatsApp Dispatch Queue (${groupSts.length} students)`, `WhatsApp-Warteschlange (${groupSts.length} Schüler)`)}
                                    className="w-7 h-7 shrink-0 flex items-center justify-center text-emerald-600 dark:text-emerald-400 hover:text-emerald-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/40 rounded-lg transition-all cursor-pointer"
                                    aria-label="WhatsApp Queue"
                                  >
                                    <Flame className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                                  </button>
                                );
                              }
                              return null;
                            })()}

                            <button
                              type="button"
                              onClick={() => setReminderLesson(lesson)}
                              title="إرسال تذكير الحصة"
                              className="w-7 h-7 shrink-0 flex items-center justify-center text-primary hover:text-primary-hover hover:bg-primary-soft/80 rounded-lg transition-all cursor-pointer"
                            >
                              <Send className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                            </button>

                            <button
                              type="button"
                              onClick={() => openReschedule(lesson)}
                              title="إعادة جدولة الحصة"
                              className="w-7 h-7 shrink-0 flex items-center justify-center text-text-muted hover:text-text-main hover:bg-surface-hover rounded-lg transition-all cursor-pointer"
                            >
                              <ArrowLeftRight className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                            </button>

                            <button
                              type="button"
                              onClick={() => setLessonToDelete(lesson)}
                              title="حذف الحصة"
                              className="w-7 h-7 shrink-0 flex items-center justify-center text-text-muted hover:text-primary hover:bg-primary-soft rounded-lg transition-all cursor-pointer"
                            >
                              <Trash2 className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
                            </button>
                          </div>
                        </div>

                        {/* Row 2: Badges & Details (Group, Location, Grade, Session, Recurrence, Status) */}
                        <div
                          onClick={() => openLessonControl(lesson)}
                          className="flex items-center gap-1.5 text-xs text-text-muted font-medium cursor-pointer flex-wrap"
                        >
                          {/* Group / Private Badge */}
                          {lesson.groupId && groups.find(g => g.id === lesson.groupId) && (
                            <span className="text-[9.5px] font-bold px-1.5 py-0.5 rounded bg-primary-soft text-primary border border-primary-border shrink-0">
                              {_t('مجموعة', 'Group', 'Gruppe')}
                            </span>
                          )}

                          {/* Location Badge */}
                          {/* P21 (fifth-pass): N22's shared helper — a lesson mistyped
                              'online' for an offline group showed a Zoom
                              "missing/needs update" warning on an in-person lesson. */}
                          {isEffectivelyOnlineLesson(lesson, lesson.groupId ? groups.find(g => g.id === lesson.groupId) : null) ? (() => {
                            const lessonGroup = lesson.groupId ? groups.find(g => g.id === lesson.groupId) : null;
                            const zoomStatus = resolveCanonicalZoomLinkStatus({
                              group: lessonGroup,
                              lesson,
                              groupWeeklySessions
                            });
                            const showSlotWarn =
                              normTok21(zoomStatus.status) === 'needs_update' || normTok21(zoomStatus.status) === 'error';
                            return (
                              <span
                                className={`text-[9.5px] sm:text-[10px] font-bold px-2 py-0.5 rounded-md flex items-center gap-1 shrink-0 border ${
                                  normTok21(zoomStatus.status) === 'error'
                                    ? 'text-rose-700 dark:text-rose-300 bg-rose-500/10 border-rose-500/30'
                                    : normTok21(zoomStatus.status) === 'needs_update'
                                    ? 'text-amber-700 dark:text-amber-300 bg-amber-500/10 border-amber-500/30'
                                    : 'text-primary bg-primary-soft dark:bg-primary-soft/80 border-primary-border/60'
                                }`}
                                title={
                                  normTok21(zoomStatus.status) === 'error'
                                    ? _t('خطأ في مزامنة Zoom لهذه الحصة', 'Zoom sync error for this slot', 'Zoom-Synchronisierungsfehler für diesen Termin')
                                    : normTok21(zoomStatus.status) === 'needs_update'
                                    ? _t('اجتماع Zoom لهذه الحصة يحتاج تحديث', 'Zoom meeting needs update for this slot', 'Zoom-Meeting für diesen Termin muss aktualisiert werden')
                                    : undefined
                                }
                              >
                                {showSlotWarn ? <AlertTriangle className="w-3 h-3" /> : <Video className="w-3 h-3" />}
                                <span>
                                  {normTok21(zoomStatus.status) === 'error'
                                    ? _t('خطأ Zoom', 'Zoom Error', 'Zoom-Fehler')
                                    : normTok21(zoomStatus.status) === 'needs_update'
                                    ? _t('تحديث Zoom', 'Update Zoom', 'Zoom aktualisieren')
                                    : t('next_action_online')}
                                </span>
                              </span>
                            );
                          })() : (
                            <span className="text-[9.5px] sm:text-[10px] font-bold text-primary bg-primary-soft dark:bg-primary-soft/80 border border-primary-border/60 px-2 py-0.5 rounded-md flex items-center gap-1 shrink-0">
                              <MapPin className="w-3 h-3" />
                              <span>{t('next_action_offline')}</span>
                            </span>
                          )}

                          {/* Grade */}
                          {lesson.grade && (
                            <>
                              <span className="text-text-muted/40 text-[10px]">•</span>
                              <span className="text-[11px] font-semibold text-text-main">{lesson.grade}</span>
                            </>
                          )}

                          {/* Session Progress */}
                          {(money21(lesson.totalSessionsInPackage) > 1) ? (
                            <>
                              <span className="text-text-muted/40 text-[10px]">•</span>
                              <span className="text-[11px] font-bold text-primary">
                                Session {money21(lesson.sessionNumber) || 1}/{money21(lesson.totalSessionsInPackage)}
                              </span>
                            </>
                          ) : null}

                          {/* Recurrence Badge — sandbox 2026-12-22: only a
                              standing-schedule occurrence is weekly/biweekly.
                              Single/quick one-offs used to default to
                              'weekly' here and were labelled weekly. */}
                          {(() => {
                            const grp = groups.find(g => g.id === lesson.groupId);
                            const recLabel = getLessonRecurrenceLabel(lesson, grp, language);
                            if (!recLabel) return null;
                            const rec = lesson.scheduleRecurrence || grp?.scheduleRecurrence || 'weekly';
                            const isBiweeklyA = rec === 'biweekly_a';
                            const isBiweeklyB = rec === 'biweekly_b';
                            return (
                              <>
                                <span className="text-text-muted/40 text-[10px]">•</span>
                                <span className={`text-[11px] font-semibold flex items-center gap-1 ${
                                  isBiweeklyA || isBiweeklyB
                                    ? 'text-primary font-bold'
                                    : 'text-text-muted'
                                }`}>
                                  {isBiweeklyA && <span className="text-[10px]">🅰️</span>}
                                  {isBiweeklyB && <span className="text-[10px]">🅱️</span>}
                                  {!isBiweeklyA && !isBiweeklyB && <Repeat className="w-2.5 h-2.5 opacity-60" />}
                                  <span>{recLabel}</span>
                                </span>
                              </>
                            );
                          })()}

                          {/* Status Badges */}
                          {isCompleted && (
                            <span className="text-[9px] font-bold uppercase bg-surface-border text-text-muted px-1.5 py-0.5 rounded-md flex items-center gap-0.5 shrink-0">
                              <CheckCircle2 className="w-2.5 h-2.5 text-text-muted" />
                              {t('status_completed')}
                            </span>
                          )}

                          {isCancelled && (
                            <span className="text-[9px] font-bold uppercase bg-surface-hover text-text-muted px-1.5 py-0.5 rounded-md shrink-0">
                              {t('status_cancelled')}
                            </span>
                          )}

                          {conflict && (
                            <span className="text-[9px] font-bold uppercase bg-primary text-white px-1.5 py-0.5 rounded-md shrink-0 flex items-center gap-1">
                              <AlertTriangle className="w-2.5 h-2.5" />
                              {t('schedule_conflict')}
                            </span>
                          )}
                        </div>

                        {/* Conflict Detail Notification Box on Card */}
                        {conflict && (() => {
                          const conflictingLessons = getConflictingLessonsForLesson(lesson);
                          if (conflictingLessons.length === 0) return null;
                          return (
                            <div 
                              onClick={(e) => e.stopPropagation()}
                              className="bg-primary-soft border border-primary-border/40 rounded-lg p-2 flex items-center justify-between gap-2 text-xs"
                            >
                              <div className="flex items-center gap-1.5 min-w-0">
                                <AlertTriangle className="w-3.5 h-3.5 text-primary shrink-0" />
                                <div className="text-[11px] text-text-main truncate">
                                  <span className="font-bold">{_t('يتعارض مع:', 'Conflicts with:', 'Konflikt mit:')}</span>{' '}
                                  {conflictingLessons.map((cl, i) => (
                                    <span key={cl.id}>
                                      {i > 0 && '، '}
                                      <strong className="font-black underline cursor-pointer text-primary" onClick={() => openLessonControl(cl)}>
                                        {cl.studentName || cl.groupName || cl.title}
                                      </strong> ({cl.time})
                                    </span>
                                  ))}
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => openReschedule(lesson)}
                                className="px-3 h-9 text-[11px] font-bold bg-primary hover:bg-primary-hover text-white rounded-md transition-colors shrink-0 cursor-pointer"
                              >
                                {_t('حل التعارض', 'Resolve', 'Beheben')}
                              </button>
                            </div>
                          );
                        })()}

                        {/* Row 3: Custom Notes or Specific Topic (ONLY if distinct notes exist) */}
                        {(() => {
                          const targetGroupName = groups.find(g => g.id === lesson.groupId)?.name || lesson.groupName;
                          const hasCustomNote = lesson.notes && 
                            lesson.notes.trim() !== '' && 
                            lesson.notes.trim() !== targetGroupName && 
                            lesson.notes.trim() !== lesson.title;
                          if (!hasCustomNote) return null;
                          return (
                            <div
                              onClick={() => openLessonControl(lesson)}
                              className="cursor-pointer text-[11px] text-text-muted font-normal leading-tight pt-0.5 truncate"
                            >
                              📝 {lesson.notes}
                            </div>
                          );
                        })()}
                      </div>
                    </div>
                  </div>
                );
              })}

              {/* Add Lesson Button at Bottom of Day List */}
              <div className="pt-2 flex justify-center">
                <button
                  type="button"
                  onClick={() => setIsAddLessonModalOpen(true)}
                  className="inline-flex items-center gap-1.5 text-xs font-bold text-primary hover:text-primary-hover hover:bg-primary-soft/60 px-4 h-9 rounded-xl transition-all cursor-pointer"
                >
                  <Plus className="w-4 h-4" />
                  <span>{t('schedule_add_lesson_for')}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* 2. WEEK VIEW */}
      {calendarView === 'week' && (
        <div className="space-y-2">
          <div className="grid grid-cols-1 md:grid-cols-7 gap-1.5 sm:gap-2">
            {weekDays.map((day) => (
              <div
                key={day.dateStr}
                className={`bg-surface border rounded-lg p-2 sm:p-2.5 shadow-2xs space-y-1.5 transition-all ${
                  day.isToday
                    ? 'border-primary dark:border-primary ring-2 ring-primary dark:ring-primary'
                    : 'border-surface-border/90 dark:border-surface-border'
                }`}
              >
                <div className="flex items-center justify-between border-b border-surface-border pb-1.5">
                  <div>
                    <span className="text-[11px] font-black text-text-muted uppercase block">
                      {day.dayName}
                    </span>
                    <span className={`text-sm font-black font-mono ${day.isToday ? 'text-primary' : 'text-text-main'}`}>
                      <span dir="ltr" className="inline-flex items-baseline gap-1"><span>{day.dayNumber}.</span><span dir="auto" className="font-sans">{day.monthName}</span></span>
                    </span>
                  </div>

                  <span className="text-[10px] font-extrabold bg-surface-hover text-text-main px-2 py-0.5 rounded-full border border-surface-border">
                    {day.lessons.length}
                  </span>
                </div>

                {/* School Presence Block inside weekly cell */}
                {(() => {
                  const dayNum = parseLocalDate(day.dateStr).getDay();
                  const schoolSettings = getSchoolSettings(profile);
                  const dayKey = String(dayNum);
                  const presence = schoolSettings.presence[dayKey];
                  if (!presence || !presence.active) return null;
                  
                  const schedule = schoolSettings.schedule[dayKey] || [];
                  const activePeriodsCount = schedule.filter(s => s.subjectName || s.className).length;

                  return (
                    <div className="p-1.5 rounded-lg bg-primary-soft/50 border border-primary-border/40 text-[10px] space-y-1">
                      <div className="flex items-center justify-between font-black text-primary">
                        <span className="flex items-center gap-1 font-bold">
                          <BookOpen className="w-3 h-3 shrink-0" />
                          <span>{_t('مدرسة', 'School', 'Schule')}</span>
                        </span>
                        <span className="text-[9px] font-mono shrink-0">{presence.arrivalTime}-{presence.departureTime}</span>
                      </div>
                      {activePeriodsCount > 0 && (
                        <div className="text-[9px] text-text-muted font-bold">
                          🏫 {activePeriodsCount} {_t('حصص', 'periods', 'Stunden')}
                        </div>
                      )}
                    </div>
                  );
                })() || null}

                <div className="space-y-1 min-h-[64px]">
                  {day.lessons.length === 0 ? (
                    <p className="text-[10px] text-text-muted text-center py-4 font-semibold">
                      {t('schedule_no_lessons')}
                    </p>
                  ) : (
                    day.lessons.map((l) => {
                      const conflict = hasConflict(l.id);
                      return (
                        <div
                          key={l.id}
                          onClick={() => openLessonControl(l)}
                          className={`p-2 h-9 rounded-lg border text-xs cursor-pointer transition-all hover:scale-[1.02] ${
                            conflict
                              ? 'bg-primary-soft border-primary-border/60 text-primary'
                              // P21 (fifth-pass): dead ternary removed — both
                              // branches were the identical class string.
                              : 'bg-primary-soft border-primary-border text-primary'
                          }`}
                        >
                          <div className="flex items-center justify-between font-mono font-bold text-[10px]">
                            <span>{l.time}</span>
                            {conflict ? (
                              <span className="inline-flex items-center gap-0.5 text-primary text-[9px] font-black uppercase">
                                <AlertTriangle className="w-2.5 h-2.5" />
                                <span>{t('schedule_conflict')}</span>
                              </span>
                            ) : (
                              <span className="uppercase text-[9px] font-black">{l.type}</span>
                            )}
                          </div>
                          <p className="font-bold text-[11px] truncate mt-0.5">{l.title}</p>
                        </div>
                      );
                    })
                  )}
                </div>

                <button
                  onClick={() => {
                    setSelectedDate(day.dateStr);
                    setIsAddLessonModalOpen(true);
                  }}
                  className="w-full text-xs font-bold text-text-muted hover:text-primary bg-surface-hover hover:bg-primary-soft h-9 p-1.5 rounded-xl border border-dashed border-surface-border transition-all cursor-pointer text-center"
                >
                  + {t('add')}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* 3. MONTH VIEW */}
      {calendarView === 'month' && (
        <div className="bg-surface border border-surface-border rounded-lg p-1.5 sm:p-3 shadow-2xs space-y-2">
          <div className="grid grid-cols-7 gap-1 text-center text-xs font-black text-text-muted/70 uppercase tracking-wider border-b border-surface-border pb-2">
            <span>Mon</span>
            <span>Tue</span>
            <span>Wed</span>
            <span>Thu</span>
            <span>Fri</span>
            <span>Sat</span>
            <span>Sun</span>
          </div>

          <div className="grid grid-cols-7 gap-1 sm:gap-1.5">
            {monthData.gridDays.map((cell, index) => {
              if (!cell) {
                return <div key={`empty_${index}`} className="min-h-[52px] bg-surface-hover/30 rounded-xl" />;
              }

              const isSelected = cell.dateStr === selectedDate;

              return (
                <div
                  key={cell.dateStr}
                  onClick={() => {
                    setSelectedDate(cell.dateStr);
                    setCalendarView('day');
                  }}
                  className={`min-h-[52px] p-1 sm:p-1.5 rounded-xl border transition-all cursor-pointer active:scale-95 active:bg-surface-hover flex flex-col justify-between ${
                    cell.hasConflict
                      ? 'border-primary/50 bg-primary-soft/40'
                      : cell.isToday
                      ? 'bg-primary-soft border-primary font-bold'
                      : isSelected
                      ? 'bg-primary-soft border-primary-border'
                      : 'bg-surface border-surface-border hover:border-primary'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <span className={`text-xs font-mono font-bold ${cell.isToday ? 'text-primary font-black' : 'text-text-main'}`}>
                      {cell.dayNumber}
                    </span>

                    {cell.lessons.length > 0 && (
                      <span className={`text-[9px] font-black px-1 py-0.2 min-w-[18px] justify-center rounded-full flex items-center gap-0.5 shrink-0 ${
                        cell.hasConflict ? 'bg-primary text-white animate-pulse' : 'bg-primary text-white'
                      }`}>
                        {cell.hasConflict && <AlertTriangle className="w-2.5 h-2.5" />}
                        <span>{cell.lessons.length}</span>
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1 flex-wrap mt-1">
                    {cell.lessons.slice(0, 3).map((l) => (
                      <span
                        key={l.id}
                        className="w-2 h-2 rounded-full bg-primary"
                        title={`${l.time} - ${l.title}`}
                      />
                    ))}
                    {cell.lessons.length > 3 && (
                      <span className="text-[8px] font-bold text-text-muted/70">+{cell.lessons.length - 3}</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* RESCHEDULE MODAL */}
      {rescheduleLesson && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-xs z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 pb-0">
          <div className="bg-surface border border-surface-border rounded-t-[28px] sm:rounded-xl pb-safe-bottom sm:pb-0 mb-0 px-5 pb-5 pt-2 sm:p-5 max-w-sm w-full max-h-[92dvh] overflow-y-auto overscroll-contain shadow-2xl space-y-4 font-sans">
        <div data-sheet-handle className="w-12 h-1.5 bg-surface-border rounded-full mx-auto mt-1 mb-1 sm:hidden shrink-0" />
            <div className="flex items-center justify-between border-b border-surface-border pb-3">
              <h3 className="text-sm font-black text-text-main flex items-center gap-2">
                <ArrowLeftRight className="w-4 h-4 text-primary" />
                <span>{t('schedule_reschedule')}</span>
              </h3>
              <button
                onClick={() => setRescheduleLesson(null)}
                aria-label={t('close')}
                className="min-h-[44px] min-w-[44px] p-2 flex items-center justify-center hover:bg-surface-hover rounded-lg text-text-muted/70 cursor-pointer shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="bg-surface-hover/60 p-3 rounded-lg border border-surface-border/80 dark:border-surface-border-soft/80 space-y-1">
              <span className="text-[10px] font-bold text-text-muted/70 uppercase">{rescheduleLesson.title}</span>
              <p className="text-[11px] text-text-muted">{rescheduleLesson.date} • {rescheduleLesson.time}</p>
            </div>

            {rescheduleSuccess && (
              <div className="bg-primary-soft text-primary text-xs font-bold p-3 rounded-lg flex items-center gap-2">
                <Check className="w-4 h-4 text-primary" />
                <span>{rescheduleSuccess}</span>
              </div>
            )}

            {rescheduleZoomWarning && (
              <div className="bg-amber-500/10 dark:bg-amber-500/20 text-amber-900 dark:text-amber-200 text-xs font-bold p-3 rounded-xl border border-amber-500/30 flex items-start gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                <span>{rescheduleZoomWarning}</span>
              </div>
            )}

            <div className="space-y-3">
              <div>
                <label className="text-xs font-bold text-text-main block mb-1">
                  {t('schedule_new_date')}
                </label>
                <input
                  type="date"
                  value={newDate}
                  onChange={(e) => setNewDate(e.target.value)}
                  className="w-full bg-surface-hover text-text-main text-xs font-mono font-bold p-2.5 h-9 rounded-xl border border-surface-border dark:border-surface-border-soft focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>

              <div>
                <label className="text-xs font-bold text-text-main block mb-1">
                  {t('schedule_new_time')}
                </label>
                <input
                  type="time"
                  value={newTime}
                  onChange={(e) => setNewTime(e.target.value)}
                  className="w-full bg-surface-hover text-text-main text-xs font-mono font-bold p-2.5 h-9 rounded-xl border border-surface-border dark:border-surface-border-soft focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>

              {(() => {
                const conflictingWith = rescheduleConflict;
                if (!conflictingWith) return null;
                return (
                  <div className="bg-amber-500/10 dark:bg-amber-500/20 text-amber-900 dark:text-amber-200 text-xs font-bold p-3 rounded-xl border border-amber-500/30 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                    <div className="space-y-0.5">
                      <p className="font-black">{t('schedule_conflict_alert')}</p>
                      <p className="text-[11px] font-normal text-amber-800 dark:text-amber-300">
                        {_t('يتعارض مع حصة:', 'Conflicts with session:', 'Kollidiert mit:')}{' '}
                        <strong className="font-bold underline">{conflictingWith.studentName || conflictingWith.groupName || conflictingWith.title}</strong> ({conflictingWith.time})
                      </p>
                    </div>
                  </div>
                );
              })()}
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                onClick={() => setRescheduleLesson(null)}
                className="px-4 py-2 h-9 min-w-11 inline-flex items-center justify-center text-xs font-bold text-text-muted hover:text-text-main hover:bg-surface-hover rounded-xl cursor-pointer"
              >
                {t('cancel')}
              </button>
              <button
                onClick={handleSaveReschedule}
                disabled={!!rescheduleConflict || isSavingReschedule}
                className={`px-4 py-2 h-9 flex-1 inline-flex items-center justify-center text-xs font-bold rounded-xl transition-all shadow-xs ${rescheduleConflict || isSavingReschedule ? 'bg-surface-border text-text-muted cursor-not-allowed' : 'bg-primary hover:bg-primary-hover text-white cursor-pointer active:scale-95'}`}
              >
                {t('save')}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* START LESSON NOW MODAL */}
      {showStartLessonNowModal && (
        <StartLessonNowModal onClose={() => setShowStartLessonNowModal(false)} />
      )}

      {/* LESSON REMINDER MODAL */}
      {reminderLesson && (
        <LessonReminderModal
          lesson={reminderLesson}
          onClose={() => setReminderLesson(null)}
        />
      )}

      {/* EXPORT MONTHLY CALENDAR MODAL */}
      {isExportMonthlyModalOpen && (
        <ExportMonthlyCalendarModal onClose={() => setIsExportMonthlyModalOpen(false)} />
      )}

      {/* DELETE SESSION CONFIRMATION MODAL */}
      {lessonToDelete && (
        <DeleteSessionConfirmModal
          lesson={lessonToDelete}
          onClose={() => setLessonToDelete(null)}
        />
      )}

      {/* GROUP PROFILE MODAL */}
      {selectedGroupForModal && (
        <React.Suspense fallback={null}>
        <GroupProfileModal
          group={selectedGroupForModal}
          onClose={() => setSelectedGroupForModal(null)}
        />
        </React.Suspense>
      )}

      {/* SELECT PARENT CALL/WHATSAPP MODAL */}
      <SelectParentCallModal
        isOpen={selectParentModalData.isOpen}
        onClose={() => setSelectParentModalData({ isOpen: false, title: '', students: [] })}
        title={selectParentModalData.title}
        students={selectParentModalData.students}
        _t={_t}
        onStartWhatsAppQueue={() => setQueueLesson(selectParentModalData.lesson || null)}
      />

      {/* WHATSAPP DISPATCH QUEUE MODAL */}
      {queueLesson && (
        <WhatsAppDispatchQueueModal
          isOpen={Boolean(queueLesson)}
          onClose={() => setQueueLesson(null)}
          lesson={queueLesson}
        />
      )}
    </div>
  );
};
