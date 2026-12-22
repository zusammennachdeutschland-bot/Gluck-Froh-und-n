import { isGroupPerLesson, calculateSequentialSessionNumber, getLessonSessionNumber, pickAuthoritativeLesson, isEffectivelyOnlineLesson, isEffectivelyOfflineLesson } from "../utils/lessonUtils";
import { getStudentCyclePricing } from "../utils/paymentUtils";
import React, { useState, useEffect, useMemo } from 'react';
import { useApp } from '../context/AppContext';
import { Lesson, Group, Student, LessonReport, AttendanceStatus, PaymentStatus } from '../types';
import { formatLocalDate, parseLocalDate, parseTime, isValidTimeString, parseHumanNumber } from '../utils/timeUtils';
import { getGroupScheduleSlots, getDayNumber, isStudentMatchingLessonWeek, isDateMatchingGroupRecurrence } from '../utils/scheduleUtils';
import { getLessonsForDate, getPendingPastLessons } from '../utils/dailyLessonUtils';
import { storage } from '../services/storageService';
import { 
  CheckCircle2, Clock, PlayCircle, ChevronRight, ChevronDown, ChevronUp, AlertCircle, XCircle, X, Video, MapPin, Users, Check, MessageCircle, Phone, User, Send
} from 'lucide-react';
import { buildWhatsAppUrl, openWhatsAppUrl, buildWhatsAppGroupUrl, resolveGroupInviteLink, resolveStudentWhatsAppContact, cleanPhoneNumberForTel, formatWhatsAppPhone } from '../utils/phoneUtils';
import { motion, AnimatePresence } from 'motion/react';
const GroupProfileModal = React.lazy(() => import('./GroupProfileModal').then(m => ({ default: m.GroupProfileModal }))); // perf: conditional modal, keep jspdf chain out of entry
import { SelectParentCallModal } from './SelectParentCallModal';
import { LessonReminderModal } from './LessonReminderModal';
import { MorningConfirmButton } from './MorningConfirmButton';
import { resolveCanonicalZoomLinkStatus } from '../services/zoomSessionStandardizer';
import { buildOfflineMapsUrl } from '../utils/timelineCardUtils';

// Review23 round26: stored tokens arrive padded/capitalised and
// deleted/archived have several spellings — every timeline read
// below goes through these, so a variant behaves exactly like the
// canonical value and archived/deleted = doesn't exist.
const TOK35: Record<string, string> = { 'تم_استلام_الكاش': 'paid', 'money_is_in': 'paid', 'transfer_arrived': 'paid', 'geld_überwiesen': 'paid', 'قبضت_الفلوس': 'paid', 'bill_still_open': 'not_paid', 'ما_دفعوش_لسه': 'not_paid', 'payment_overdue': 'not_paid', 'دفعت_عشره_في_الميه': 'partial', 'دفعت_عشرة_في_المية': 'partial', 'ten_percent_paid': 'partial', 'zehn_prozent_bezahlt': 'partial', 'دفعت_حته_صغيره': 'partial', 'دفعت_حتة_صغيرة': 'partial', 'جزء_صغير_اتدفع': 'partial', 'كانت_حاضره_في_الحصه': 'present', 'كانت_حاضرة_في_الحصة': 'present', 'attended_the_session': 'present', 'حضرت_من_أول_الحصه': 'present', 'حضرت_من_اول_الحصه': 'present', 'ما_حضرتش_السيشن': 'absent', 'حصه_ويبكس': 'online', 'حصة_ويبكس': 'online', 'webex_lesson': 'online', 'per_webex': 'online', 'facebook_live_lesson': 'online', 'حصه_في_المدرسه': 'offline', 'حصة_في_المدرسة': 'offline', 'in_der_schule': 'offline', 'at_school_lesson': 'offline', 'الحصه_اتلغت_من_عندي': 'cancelled', 'الحصة_اتلغت_من_عندي': 'cancelled', 'lesson_got_cancelled': 'cancelled', 'stunde_wurde_abgesagt': 'cancelled', 'الدرس_اتكنسل': 'cancelled', 'الحصه_دي_هديه': 'exempted', 'الحصة_دي_هدية': 'exempted', 'بدون_مقابل_مادي': 'exempted', 'ohne_bezahlung': 'exempted', 'دروس_خصوصيه': 'income', 'دروس_خصوصية': 'income', 'private_lessons_income': 'income', 'nachhilfeeinnahmen': 'income', 'مصاريف_سفر': 'expense', 'travel_expenses': 'expense', 'reisekosten': 'expense', 'مصاريف_علاج': 'expense', 'كل_سبعتاشر_يوم': 'every_17_days', 'every_seventeen_days': 'every_17_days', 'alle_siebzehn_tage': 'every_17_days', 'كل_سبعتاشر_شهر': 'every_17_months', 'every_seventeen_months': 'every_17_months', 'alle_siebzehn_monate': 'every_17_months', 'كل_تمنتاشر_يوم': 'every_18_days', 'every_eighteen_days': 'every_18_days', 'alle_achtzehn_tage': 'every_18_days', 'كل_سبعين_يوم': 'every_70_days', 'every_seventy_days': 'every_70_days', 'alle_siebzig_tage': 'every_70_days', /* R57 lessons */ 'money_arrived': 'paid', 'payment_went_through': 'paid', 'تمت_عملية_الدفع': 'paid', 'تمت_عمليه_الدفع': 'paid', 'transfer_completed': 'paid', 'التحويل_تم': 'paid', 'استلمت_كاش': 'paid', 'geld_ist_da': 'paid', 'الفلوس_جت': 'paid', 'payment_still_outstanding': 'not_paid', 'لسه_ما_دفعوش': 'not_paid', 'awaiting_transfer': 'not_paid', 'invoice_unpaid': 'not_paid', 'الفاتورة_غير_مدفوعة': 'not_paid', 'الفاتوره_غير_مدفوعه': 'not_paid', 'no_payment_yet': 'not_paid', 'لسه_مفيش_دفع': 'not_paid', 'paid_a_fifth': 'partial', 'دفعت_الخمس': 'partial', 'twenty_percent_paid': 'partial', 'zwanzig_prozent_bezahlt': 'partial', 'دفعت_حتة_منها': 'partial', 'دفعت_حته_منها': 'partial', 'دفع_جزئي_من_المبلغ': 'partial', 'was_in_the_session': 'present', 'كانت_في_السيشن': 'present', 'حضرت_السيشن': 'present', 'joined_the_session': 'present', 'war_in_der_stunde': 'present', 'دخلت_الحصة': 'present', 'دخلت_الحصه': 'present', 'ما_ظهرتش': 'absent', 'غابت_عن_السيشن': 'absent', 'ما_دخلتش_الحصة': 'absent', 'ما_دخلتش_الحصه': 'absent', 'signal_lesson': 'online', 'حصة_سيجنال': 'online', 'حصه_سيجنال': 'online', 'per_signal': 'online', 'حصة_سكايب': 'online', 'حصه_سكايب': 'online', 'per_skype': 'online', 'حصة_أونلاين_على_زووم': 'online', 'حصه_أونلاين_علي_زووم': 'online', 'حصه_اونلاين_علي_زووم': 'online', 'حصة_في_السنتر': 'offline', 'حصه_في_السنتر': 'offline', 'vor_ort_stunde': 'offline', 'حضوري_في_السنتر': 'offline', 'im_zentrum': 'offline', 'حصة_في_المركز': 'offline', 'حصه_في_المركز': 'offline', 'الدرس_اتلغى_النهاردة': 'cancelled', 'الدرس_اتلغي_النهارده': 'cancelled', 'session_was_cancelled': 'cancelled', 'اتكنسلت_الحصة': 'cancelled', 'اتكنسلت_الحصه': 'cancelled', 'unterricht_fällt_aus': 'cancelled', 'no_charge_for_this_lesson': 'exempted', 'الحصة_دي_من_غير_حساب': 'exempted', 'الحصه_دي_من_غير_حساب': 'exempted', 'without_payment': 'exempted', 'بدون_دفع': 'exempted', 'gratis_stunde': 'exempted', 'كل_أربعتاشر_يوم': 'every_14_days', 'كل_اربعتاشر_يوم': 'every_14_days', 'every_fourteen_days': 'every_14_days', 'alle_vierzehn_tage': 'every_14_days', 'كل_أربعتاشر_شهر': 'every_14_months', 'كل_اربعتاشر_شهر': 'every_14_months', 'every_fourteen_months': 'every_14_months', 'alle_vierzehn_monate': 'every_14_months', 'كل_ستاشر_يوم': 'every_16_days', 'every_sixteen_days': 'every_16_days', 'alle_sechzehn_tage': 'every_16_days', 'كل_ستين_يوم': 'every_60_days', 'every_sixty_days': 'every_60_days', 'alle_sechzig_tage': 'every_60_days', 'بيع_مذكرات': 'income', 'notes_sales': 'income', 'skriptverkauf': 'income', 'side_income': 'income', 'دخل_جانبي': 'income', 'صيانة_لابتوب': 'expense', 'صيانه_لابتوب': 'expense', 'laptop_repair': 'expense', 'laptopreparatur': 'expense', 'مصاريف_أكل': 'expense', 'مصاريف_اكل': 'expense', /* R56 lessons */ 'amount_received_in_full': 'paid', 'تم_استلام_المبلغ_كاملا': 'paid', 'received_the_money': 'paid', 'وصلني_المبلغ': 'paid', 'payment_confirmed': 'paid', 'تم_تأكيد_الدفع': 'paid', 'zahlung_bestätigt': 'paid', 'payment_not_yet_received': 'not_paid', 'لسه_الفلوس_ما_وصلتش': 'not_paid', 'still_waiting_for_payment': 'not_paid', 'مستني_الدفع': 'not_paid', 'amount_still_pending': 'not_paid', 'المبلغ_لسه_معلق': 'not_paid', 'paid_a_third': 'partial', 'دفعت_التلت': 'partial', 'paid_one_third': 'partial', 'fifty_percent_paid': 'partial', 'fünfzig_prozent_bezahlt': 'partial', 'دفعت_شوية_منها': 'partial', 'دفعت_شويه_منها': 'partial', 'paid_a_little_of_it': 'partial', 'showed_up_for_class': 'present', 'حضرت_الحصة_كلها': 'present', 'حضرت_الحصه_كلها': 'present', 'كانت_موجودة_في_الحصة': 'present', 'كانت_موجوده_في_الحصه': 'present', 'attended_fully': 'present', 'غابت_عن_الحصة': 'absent', 'غابت_عن_الحصه': 'absent', 'war_abwesend': 'absent', 'ما_جتش_الحصة': 'absent', 'ما_جتش_الحصه': 'absent', 'skipped_the_lesson': 'absent', 'telegram_lesson': 'online', 'حصة_تيليجرام': 'online', 'حصه_تيليجرام': 'online', 'per_telegram': 'online', 'teams_lesson': 'online', 'حصة_تيمز': 'online', 'حصه_تيمز': 'online', 'google_meet_lesson': 'online', 'حصة_وجها_لوجه': 'offline', 'حصه_وجها_لوجه': 'offline', 'vor_ort_unterricht': 'offline', 'lesson_dropped': 'cancelled', 'اتلغت_حصة_النهاردة': 'cancelled', 'اتلغت_حصه_النهارده': 'cancelled', 'unterricht_abgesagt': 'cancelled', 'الحصة_اتكنسلت': 'cancelled', 'الحصه_اتكنسلت': 'cancelled', 'من_غير_مقابل': 'exempted', 'بدون_رسوم': 'exempted', 'مجانا_بالكامل': 'exempted', 'كل_تلاتاشر_يوم': 'every_13_days', 'every_thirteen_days': 'every_13_days', 'alle_dreizehn_tage': 'every_13_days', 'كل_تلاتاشر_شهر': 'every_13_months', 'every_thirteen_months': 'every_13_months', 'alle_dreizehn_monate': 'every_13_months', 'كل_خمستاشر_يوم': 'every_15_days', 'every_fifteen_days': 'every_15_days', 'alle_fünfzehn_tage': 'every_15_days', 'كل_خمسين_يوم': 'every_50_days', 'every_fifty_days': 'every_50_days', 'alle_fünfzig_tage': 'every_50_days', 'extra_income': 'income', 'بيع_كتب': 'income', 'book_sales': 'income', 'buchverkauf': 'income', 'household_expenses': 'expense', 'haushaltskosten': 'expense', 'تصليح_موبايل': 'expense', 'phone_repair': 'expense', 'handyreparatur': 'expense', /* R55 lessons */ 'zahlung_erledigt': 'paid', 'دفعته_خلاص': 'paid', 'paid_successfully': 'paid', 'erfolgreich_bezahlt': 'paid', 'betrag_eingezahlt': 'paid', 'cash_deposited': 'paid', 'أودعت_المبلغ': 'paid', 'اودعت_المبلغ': 'paid', 'balance_still_due': 'not_paid', 'عليها_مبلغ_لسه': 'not_paid', 'outstanding_balance': 'not_paid', 'لسه_ما_خلصش_الحساب': 'not_paid', 'rechnung_noch_offen': 'not_paid', 'المديونيه_لسه_قائمه': 'not_paid', 'المديونية_لسه_قائمة': 'not_paid', 'paid_two_thirds': 'partial', 'zwei_drittel_bezahlt': 'partial', 'دفعت_الربع': 'partial', 'quarter_paid': 'partial', 'ein_viertel_bezahlt': 'partial', 'دفعت_معظمها': 'partial', 'most_of_it_paid': 'partial', 'entered_the_lesson': 'present', 'war_im_unterricht': 'present', 'حضرت_الدرس': 'present', 'attended_the_class': 'present', 'am_unterricht_teilgenommen': 'present', 'nicht_teilgenommen': 'absent', 'ما_حضرتش_الدرس': 'absent', 'missed_the_lesson': 'absent', 'stunde_verpasst': 'absent', 'whatsapp_call_lesson': 'online', 'discord_lesson': 'online', 'حصه_ديسكورد': 'online', 'حصة_ديسكورد': 'online', 'meet_unterricht': 'online', 'حصه_واتساب': 'online', 'حصة_واتساب': 'online', 'per_whatsapp': 'online', 'الحصه_مش_هتتعمل': 'cancelled', 'الحصة_مش_هتتعمل': 'cancelled', 'lesson_will_not_take_place': 'cancelled', 'stunde_entfällt': 'cancelled', 'الدرس_مش_هيتعمل': 'cancelled', 'no_lesson_this_week': 'cancelled', 'مفيش_درس_الأسبوع_ده': 'cancelled', 'أول_حصه_مجانا': 'exempted', 'أول_حصة_مجانا': 'exempted', 'first_lesson_free': 'exempted', 'erste_stunde_gratis': 'exempted', 'حصه_تعارف_مجانيه': 'exempted', 'حصة_تعارف_مجانية': 'exempted', 'intro_lesson_free': 'exempted', 'كل_حداشر_يوم': 'every_11_days', 'every_eleven_days': 'every_11_days', 'alle_elf_tage': 'every_11_days', 'كل_حداشر_شهر': 'every_11_months', 'every_eleven_months': 'every_11_months', 'alle_elf_monate': 'every_11_months', 'كل_اتناشر_شهر': 'every_12_months', 'every_twelve_months': 'every_12_months', 'alle_zwölf_monate': 'every_12_months', 'كل_أربعين_يوم': 'every_40_days', 'كل_اربعين_يوم': 'every_40_days', 'every_forty_days': 'every_40_days', 'alle_vierzig_tage': 'every_40_days', 'هديه_ماليه': 'income', 'هدية_مالية': 'income', 'cash_gift': 'income', 'geldgeschenk': 'income', 'مكافأه_ماليه': 'income', 'مكافأة_مالية': 'income', 'اشتراك_جيم': 'expense', 'gym_membership': 'expense', 'مصاريف_عربيه': 'expense', 'مصاريف_عربية': 'expense', 'car_expenses': 'expense', 'autokosten': 'expense', /* R54 lessons */ 'مدفوع': 'paid', 'معلق': 'pending', 'جزئي': 'partial', 'معفي': 'exempted', 'معفى': 'exempted', 'إعفاء': 'exemption', 'مكتملة': 'completed', 'ملغاة': 'cancelled', 'ملغية': 'cancelled', 'مجدولة': 'scheduled', 'جارية': 'in_progress', 'حاضر': 'present', 'غائب': 'absent', 'متأخر': 'late', 'أونلاين': 'online', 'اونلاين': 'online', 'حضوري': 'offline', 'محذوف': 'deleted', 'مؤرشف': 'archived', 'مدفوعة': 'paid', 'تم_الدفع': 'paid', 'غير_مدفوع': 'not_paid', 'معفية': 'exempted', 'اعفاء': 'exemption', 'جزئيا': 'partial', 'قيد_الانتظار': 'pending', 'مقدم': 'advance_payment', 'مكتمل': 'completed', 'تمت': 'completed', 'ملغي': 'cancelled', 'مجدول': 'scheduled', 'قيد_التنفيذ': 'in_progress', 'جاري': 'in_progress', 'حاضرة': 'present', 'غائبة': 'absent', 'متأخرة': 'late', 'حضور': 'present', 'غياب': 'absent', 'نشط': 'active', 'نشطة': 'active', 'باقة': 'package', 'بالحصة': 'per_lesson', 'شهري': 'monthly', 'أسبوعي': 'weekly', 'بدون': 'none', canceled: 'cancelled', 'مدفوعه': 'paid', 'المدفوع': 'paid', 'paid_off': 'paid', 'معفاه': 'exempted', 'المعفي': 'exempted', 'waived': 'exempted', 'unpaid': 'not_paid', 'غير_مدفوعة': 'not_paid', 'غير_مدفوعه': 'not_paid', 'لم_يدفع': 'not_paid', 'جزئياً': 'partial', 'جزئيه': 'partial', 'ملغاه': 'cancelled', 'الملغاة': 'cancelled', 'اتلغت': 'cancelled', 'مكتمله': 'completed', 'انتهت': 'completed', 'منتهية': 'completed', 'خلصت': 'completed', 'finished': 'completed', 'غايب': 'absent', 'غايبة': 'absent', 'الغائب': 'absent', 'متاخر': 'late', 'متاخرة': 'late', 'حاضره': 'present', 'حضوريه': 'offline', 'وجها_لوجه': 'offline', 'in_person': 'offline', 'onsite': 'offline', 'face_to_face': 'offline', 'حضور_شخصي': 'offline', 'عن_بعد': 'online', 'remote': 'online', 'virtual': 'online', 'نعم': 'yes', 'لا': 'no', 'ايوه': 'yes', 'أيوه': 'yes', 'مجدوله': 'scheduled', 'جاريه': 'in_progress', 'نشطه': 'active', 'مؤرشفه': 'archived', 'محذوفه': 'deleted', 'مسددة': 'paid', 'مسدد': 'paid', 'مسدده': 'paid', 'المسددة': 'paid', 'المسدد': 'paid', 'خالصة': 'paid', 'خالص': 'paid', 'خالصه': 'paid', 'سدد': 'paid', 'تم_السداد': 'paid', settled: 'paid', cleared: 'paid', paid_in_full: 'paid', 'غير_مسددة': 'not_paid', 'غير_مسدد': 'not_paid', 'غير_مسدده': 'not_paid', 'مش_مسدد': 'not_paid', unsettled: 'not_paid', 'مجاناً': 'exempted', 'مجانا': 'exempted', 'مجاني': 'exempted', 'مجانية': 'exempted', 'مجانيه': 'exempted', 'بدون_مقابل': 'exempted', 'بلا_مقابل': 'exempted', free: 'exempted', complimentary: 'exempted', 'معفاة': 'exempted', 'بعذر': 'absent', 'معذور': 'absent', 'معذورة': 'absent', 'معذوره': 'absent', 'غياب_بعذر': 'absent', 'غائب_بعذر': 'absent', 'غائبة_بعذر': 'absent', 'غايب_بعذر': 'absent', 'بدون_عذر': 'absent', 'غير_معذور': 'absent', excused: 'absent', unexcused: 'absent', 'اعتذر': 'absent', 'اعتذار': 'absent', 'مكالمة': 'online', 'مكالمه': 'online', 'فيديو': 'online', 'مكالمة_فيديو': 'online', 'زوم': 'online', zoom: 'online', video: 'online', video_call: 'online', 'حضورية': 'offline', 'جزئية': 'partial', 'مؤرشفة': 'archived', 'محذوفة': 'deleted', 'إلغاء': 'cancelled', 'الغاء': 'cancelled', 'ألغيت': 'cancelled', 'الغيت': 'cancelled', 'منجزة': 'completed', 'منجزه': 'completed', 'أنجزت': 'completed', 'انجزت': 'completed', 'دفعها': 'paid', 'دفعت': 'paid', 'مدفوعاً': 'paid', 'مدفوعا': 'paid', 'سددت': 'paid', 'سددها': 'paid', 'paid_up': 'paid', 'لم_يتم_الدفع': 'not_paid', 'بانتظار_الدفع': 'not_paid', 'مستحق': 'not_paid', 'مستحقة': 'not_paid', 'مستحقه': 'not_paid', 'آجل': 'not_paid', 'اجل': 'not_paid', 'بالآجل': 'not_paid', 'نصف_مدفوع': 'partial', 'مدفوع_جزئياً': 'partial', 'مدفوع_جزئيا': 'partial', 'دفع_جزئي': 'partial', 'half_paid': 'partial', 'partly_paid': 'partial', 'عربون': 'advance_payment', 'دفعة_مقدمة': 'advance_payment', 'دفعه_مقدمه': 'advance_payment', 'مقدماً': 'advance_payment', 'مقدما': 'advance_payment', 'deposit': 'advance_payment', 'حضر': 'present', 'حضرت': 'present', 'موجود': 'present', 'موجودة': 'present', 'موجوده': 'present', 'غاب': 'absent', 'غابت': 'absent', 'لم_يحضر': 'absent', 'لم_تحضر': 'absent', 'غير_حاضر': 'absent', 'مش_حاضر': 'absent', 'ما_حضرش': 'absent', 'محضرش': 'absent', 'no_show': 'absent', 'تأخر': 'late', 'تاخر': 'late', 'تأخرت': 'late', 'وصل_متأخر': 'late', 'حاضر_متأخر': 'late', 'اون_لاين': 'online', 'أون_لاين': 'online', 'إنترنت': 'online', 'انترنت': 'online', 'internet': 'online', 'بالزوم': 'online', 'google_meet': 'online', 'جوجل_ميت': 'online', 'وجهاً_لوجه': 'offline', 'بالحضور': 'offline', 'شخصياً': 'offline', 'شخصيا': 'offline', 'حضور_فعلي': 'offline', 'اكتملت': 'completed', 'اكتمل': 'completed', 'تمت_الحصة': 'completed', 'خلصت_الحصة': 'completed', 'done': 'completed', 'ended': 'completed', 'تم_الإلغاء': 'cancelled', 'تم_الالغاء': 'cancelled', 'ألغيت_الحصة': 'cancelled', 'الغيت_الحصة': 'cancelled', 'اتحذفت': 'deleted', 'انحذفت': 'deleted', 'حذفت': 'deleted', 'أرشفت': 'archived', 'ارشفت': 'archived', 'في_الأرشيف': 'archived', 'قادمة': 'scheduled', 'قادمه': 'scheduled', 'مقررة': 'scheduled', 'مقرره': 'scheduled', 'upcoming': 'scheduled', 'قيد_التحصيل': 'pending', 'بانتظار': 'pending', 'بدأت': 'in_progress', 'بدات': 'in_progress', 'شغالة': 'in_progress', 'شغاله': 'in_progress', 'started': 'in_progress', 'ongoing': 'in_progress', 'كل_حصة': 'per_lesson', 'بالجلسة': 'per_lesson', 'شهرياً': 'monthly', 'شهريا': 'monthly', 'أسبوعياً': 'weekly', 'اسبوعيا': 'weekly', 'سنوياً': 'yearly', 'يومياً': 'daily', 'تم_التحصيل': 'paid', 'محصلة': 'paid', 'محصل': 'paid', 'قبضت': 'paid', 'تم_القبض': 'paid', 'مدفوع_بالكامل': 'paid', 'دفع_بالكامل': 'paid', 'سدد_بالكامل': 'paid', 'تم_استلام_المبلغ': 'paid', 'المدفوعة': 'paid', 'fully_paid': 'paid', 'payment_received': 'paid', 'prepaid': 'paid', 'مدفوع_مقدماً': 'paid', 'مش_دافع': 'not_paid', 'ما_دفعش': 'not_paid', 'مادفعش': 'not_paid', 'لم_يسدد': 'not_paid', 'ما_سددش': 'not_paid', 'مديون': 'not_paid', 'مديونة': 'not_paid', 'عليه_فلوس': 'not_paid', 'مش_مدفوعة': 'not_paid', 'متأخر_في_الدفع': 'not_paid', 'outstanding': 'not_paid', 'overdue': 'not_paid', 'معفيه': 'exempted', 'إعفاء_كامل': 'exempted', 'اعفاء_كامل': 'exempted', 'خصم_كامل': 'exempted', 'free_of_charge': 'exempted', 'no_charge': 'exempted', 'بدون_فلوس': 'exempted', 'من_غير_فلوس': 'exempted', 'على_حسابي': 'exempted', 'دفع_جزء': 'partial', 'جزء_مدفوع': 'partial', 'دفعة_جزئية': 'partial', 'سدد_جزء': 'partial', 'نص_المبلغ': 'partial', 'part_paid': 'partial', 'partially': 'partial', 'دفعة_أولى': 'advance_payment', 'دفعة_اولى': 'advance_payment', 'قسط_مقدم': 'advance_payment', 'مقدم_الحجز': 'advance_payment', 'رصيد_مقدم': 'advance_payment', 'تحت_الحساب': 'advance_payment', 'advance': 'advance_payment', 'دخل_الحصة': 'present', 'دخلت': 'present', 'انضم': 'present', 'انضمت': 'present', 'حضر_الحصة': 'present', 'joined': 'present', 'attended': 'present', 'ماجاش': 'absent', 'ما_جاش': 'absent', 'مجاش': 'absent', 'ما_حضرتش': 'absent', 'تغيب': 'absent', 'تغيبت': 'absent', 'متغيب': 'absent', 'متغيبة': 'absent', 'فاتته_الحصة': 'absent', 'فاتتها_الحصة': 'absent', 'مريض': 'absent', 'مريضة': 'absent', 'عيان': 'absent', 'عيانة': 'absent', 'sick': 'absent', 'جه_متأخر': 'late', 'جت_متأخرة': 'late', 'دخل_متأخر': 'late', 'دخلت_متأخرة': 'late', 'arrived_late': 'late', 'على_الزوم': 'online', 'عن_طريق_الزوم': 'online', 'عبر_الإنترنت': 'online', 'teams': 'online', 'microsoft_teams': 'online', 'تيمز': 'online', 'skype': 'online', 'سكايب': 'online', 'مكالمة_صوتية': 'online', 'هاتفي': 'online', 'في_السنتر': 'offline', 'بالسنتر': 'offline', 'سنتر': 'offline', 'حضور_في_السنتر': 'offline', 'in_centre': 'offline', 'لغيت': 'cancelled', 'لغيتها': 'cancelled', 'ألغيتها': 'cancelled', 'اتكنسلت': 'cancelled', 'كنسلت': 'cancelled', 'ملغيه': 'cancelled', 'الملغية': 'cancelled', 'تم_إلغاؤها': 'cancelled', 'تم_الغاؤها': 'cancelled', 'اتلغت_الحصة': 'cancelled', 'خلصنا': 'completed', 'خلصنا_الحصة': 'completed', 'الحصة_خلصت': 'completed', 'منتهيه': 'completed', 'المنتهية': 'completed', 'taught': 'completed', 'محجوزة': 'scheduled', 'محددة': 'scheduled', 'مخططة': 'scheduled', 'booked': 'scheduled', 'planned': 'scheduled', 'بدأنا': 'in_progress', 'شغالين': 'in_progress', 'في_الحصة': 'in_progress', 'live': 'in_progress', 'إيرادات': 'income', 'مدخول': 'income', 'مقبوضات': 'income', 'إيداع': 'income', 'ايداع': 'income', 'راتب': 'income', 'مرتب': 'income', 'نفقات': 'expense', 'سحب': 'expense', 'withdrawal': 'expense', 'حوالة': 'transfer', 'تحويل_بنكي': 'transfer', 'ربع_سنوي': 'quarterly', 'نصف_سنوي': 'semiannual', 'half_yearly': 'semiannual', 'كل_أسبوعين': 'biweekly', 'كل_اسبوعين': 'biweekly', 'كل_شهرين': 'every_2_months', 'مرتين_شهريا': 'semimonthly', 'مرتين_في_الشهر': 'semimonthly', 'twice_monthly': 'semimonthly', 'المسدده': 'paid', 'الملغاه': 'cancelled', 'غائبه': 'absent', 'متأخره': 'late', 'مكالمه_فيديو': 'online', 'غائبه_بعذر': 'absent', 'تمت_الحصه': 'completed', 'خلصت_الحصه': 'completed', 'ألغيت_الحصه': 'cancelled', 'الغيت_الحصه': 'cancelled', 'كل_حصه': 'per_lesson', 'بالجلسه': 'per_lesson', 'باقه': 'package', 'محفظه': 'wallet', 'تسويه': 'adjustment', 'أسبوعيا': 'weekly', 'سنويا': 'yearly', 'يوميا': 'daily', 'محصله': 'paid', 'المدفوعه': 'paid', 'مدفوع_مقدما': 'paid', 'مديونه': 'not_paid', 'مش_مدفوعه': 'not_paid', 'علي_حسابي': 'exempted', 'دفعه_جزئيه': 'partial', 'دفعه_أولي': 'advance_payment', 'دفعه_اولي': 'advance_payment', 'دخل_الحصه': 'present', 'حضر_الحصه': 'present', 'متغيبه': 'absent', 'فاتته_الحصه': 'absent', 'فاتتها_الحصه': 'absent', 'مريضه': 'absent', 'عيانه': 'absent', 'جت_متأخره': 'late', 'دخلت_متأخره': 'late', 'علي_الزوم': 'online', 'مكالمه_صوتيه': 'online', 'الملغيه': 'cancelled', 'اتلغت_الحصه': 'cancelled', 'خلصنا_الحصه': 'completed', 'الحصه_خلصت': 'completed', 'المنتهيه': 'completed', 'محجوزه': 'scheduled', 'محدده': 'scheduled', 'مخططه': 'scheduled', 'في_الحصه': 'in_progress', 'حواله': 'transfer', 'بالحصه': 'per_lesson', 'غايبه': 'absent', 'متاخره': 'late', 'bezahlt': 'paid', 'vorausbezahlt': 'paid', 'unbezahlt': 'not_paid', 'nicht_bezahlt': 'not_paid', 'offen': 'not_paid', 'fällig': 'not_paid', 'faellig': 'not_paid', 'befreit': 'exempted', 'kostenlos': 'exempted', 'gratis': 'exempted', 'teilzahlung': 'partial', 'teilweise_bezahlt': 'partial', 'anzahlung': 'advance_payment', 'abgesagt': 'cancelled', 'ausgefallen': 'cancelled', 'stattgefunden': 'completed', 'abgeschlossen': 'completed', 'geplant': 'scheduled', 'anwesend': 'present', 'abwesend': 'absent', 'krank': 'absent', 'entschuldigt': 'absent', 'verspätet': 'late', 'präsenz': 'offline', 'praesenz': 'offline', 'المكتمله': 'completed', 'الحاضر': 'present', 'الحاضره': 'present', 'الغائبه': 'absent', 'المتأخر': 'late', 'المعلق': 'pending', 'المؤرشف': 'archived', 'المحذوف': 'deleted', 'النشط': 'active', 'المجدوله': 'scheduled', 'الجاريه': 'in_progress', 'الجزئي': 'partial', 'مدفوعين': 'paid', 'مسددين': 'paid', 'حاضرين': 'present', 'غائبين': 'absent', 'مكتملين': 'completed', 'ملغيين': 'cancelled', 'معفيين': 'exempted', 'متأخرين': 'late', 'استلمت': 'paid', 'وصلني': 'paid', 'تم_الاستلام': 'paid', 'وصل_المبلغ': 'paid', 'دفع_كامل': 'paid', 'سداد_كامل': 'paid', 'تم_الدفع_بنجاح': 'paid', 'خدت_الفلوس': 'paid', 'لسه_ما_دفعش': 'not_paid', 'لسا_مدفعش': 'not_paid', 'باقي_عليه': 'not_paid', 'عليه_مبلغ': 'not_paid', 'دفع_النص': 'partial', 'دفعت_النص': 'partial', 'دفع_نصف_المبلغ': 'partial', 'مجامله': 'exempted', 'دخل': 'income', 'إيراد': 'income', 'ايراد': 'income', 'أرباح': 'income', 'ارباح': 'income', 'einnahmen': 'income', 'einnahme': 'income', 'مصروف': 'expense', 'مصروفات': 'expense', 'مصاريف': 'expense', 'خساره': 'expense', 'ausgaben': 'expense', 'ausgabe': 'expense', 'تحويل': 'transfer', 'überweisung': 'transfer', 'ueberweisung': 'transfer', 'نقدي': 'cash', 'كاش': 'cash', 'bar': 'cash', 'بنك': 'bank', 'سنوي': 'yearly', 'يومي': 'daily', 'كل_شهر': 'monthly', 'كل_أسبوع': 'weekly', 'كل_اسبوع': 'weekly', 'كل_يوم': 'daily', 'كل_سنه': 'yearly', 'نصف_شهري': 'semimonthly', 'fortnightly': 'biweekly', 'every_two_weeks': 'biweekly', 'täglich': 'daily', 'wöchentlich': 'weekly', 'monatlich': 'monthly', 'jährlich': 'yearly', 'vierteljährlich': 'quarterly', 'halbjährlich': 'semiannual', 'مؤجله': 'scheduled', 'مؤجل': 'scheduled', 'المؤجله': 'scheduled', 'اتأجلت': 'scheduled', 'تأجيل': 'scheduled', postponed: 'scheduled', rescheduled: 'scheduled', deferred: 'scheduled', verschoben: 'scheduled', verlegt: 'scheduled', held: 'completed', conducted: 'completed', delivered: 'completed', gehalten: 'completed', 'durchgeführt': 'completed', paid_in_cash: 'paid', cash_paid: 'paid', received: 'paid', collected: 'paid', settled_up: 'paid', erhalten: 'paid', eingegangen: 'paid', partially_paid: 'partial', comped: 'exempted', in_arrears: 'not_paid', balance_due: 'not_paid', amount_due: 'not_paid', 'überfällig': 'not_paid', ueberfaellig: 'not_paid', ausstehend: 'not_paid', payment_pending: 'pending', tardy: 'late', on_time: 'present', 'pünktlich': 'present', puenktlich: 'present', absentee: 'absent', unentschuldigt: 'absent', fehlend: 'absent', distance_learning: 'online', e_learning: 'online', webinar: 'online', on_campus: 'offline', at_center: 'offline', at_centre: 'offline', classroom: 'offline', 'في_الفصل': 'offline', 'بالمدرسه': 'offline', salary: 'income', bonus: 'income', 'مكافأه': 'income', 'استرداد': 'income', rent: 'expense', 'إيجار': 'expense', 'ايجار': 'expense', 'فواتير': 'expense', 'مواصلات': 'expense', every_month: 'monthly', every_week: 'weekly', every_day: 'daily', every_year: 'yearly', alle_zwei_wochen: 'biweekly', zweimal_monatlich: 'semimonthly', '14_tägig': 'biweekly', 'كل_يومين': 'every_2_days', 'مرتين_في_الأسبوع': 'twice_weekly', 'مرتين_في_الاسبوع': 'twice_weekly', 'مرتين_أسبوعيا': 'twice_weekly', 'مرتين_اسبوعيا': 'twice_weekly', twice_a_week: 'twice_weekly', cancelled_by_student: 'cancelled', cancelled_by_teacher: 'cancelled', cancelled_by_parent: 'cancelled', canceled_by_student: 'cancelled', canceled_by_teacher: 'cancelled', canceled_by_parent: 'cancelled', in_session: 'in_progress', left_early: 'present', 'مشي_بدري': 'present', 'حضر_نص_الحصه': 'present', partial_attendance: 'present', refunded: 'not_paid', void: 'not_paid', voided: 'not_paid', 'تم_الاسترداد': 'not_paid', charged: 'not_paid', invoiced: 'not_paid', billed: 'not_paid', to_be_paid: 'not_paid', yet_to_pay: 'not_paid', pay_later: 'not_paid', 'لسه_هيدفع': 'not_paid', 'هيدفع_بعدين': 'not_paid', waived_fee: 'exempted', fee_waived: 'exempted', on_hold: 'pending', paused: 'pending', frozen: 'pending', 'معلقه': 'pending', 'موقوفه': 'pending', 'مجمده': 'pending', every_2_weeks: 'biweekly', every_other_week: 'biweekly', alle_2_wochen: 'biweekly', every_fortnight: 'biweekly', every_other_month: 'every_2_months', semi_annual: 'semiannual', 'كل_نصف_سنه': 'semiannual', 'كل_ربع_سنه': 'quarterly', jeden_monat: 'monthly', jede_woche: 'weekly', jeden_tag: 'daily', jedes_jahr: 'yearly', '3_times_a_week': 'thrice_weekly', three_times_a_week: 'thrice_weekly', 'ثلاث_مرات_أسبوعيا': 'thrice_weekly', 'ثلاث_مرات_اسبوعيا': 'thrice_weekly', 'كل_٣_أيام': 'every_3_days', 'كل_3_أيام': 'every_3_days', 'كل_٣_ايام': 'every_3_days', 'كل_3_ايام': 'every_3_days', 'كل_ثلاثه_أيام': 'every_3_days', 'كل_ثلاثه_ايام': 'every_3_days', gift: 'income', 'هديه': 'income', commission: 'income', 'عموله': 'income', taxes: 'expense', 'ضرائب': 'expense', insurance: 'expense', 'تأمين': 'expense', subscription: 'expense', 'اشتراك': 'expense', utilities: 'expense', 'مرافق': 'expense', 'كهرباء': 'expense', food: 'expense', 'طعام': 'expense', health: 'expense', 'علاج': 'expense', shopping: 'expense', 'تسوق': 'expense', travel: 'expense', 'سفر': 'expense', fees: 'expense', 'رسوم': 'expense', penalty: 'expense', 'غرامه': 'expense', donation: 'expense', 'تبرع': 'expense', fully_settled: 'paid', all_paid: 'paid', payment_complete: 'paid', payment_completed: 'paid', balance_cleared: 'paid', zero_balance: 'paid', no_balance_due: 'paid', nothing_due: 'paid', 'تمت_التسويه': 'paid', 'اتسددت': 'paid', 'اتسدد': 'paid', 'خلص_اللي_عليه': 'paid', 'خلصت_اللي_عليها': 'paid', 'مفيش_عليه_حاجه': 'paid', 'مفيش_عليها_حاجه': 'paid', overpaid: 'paid', 'دفع_زياده': 'paid', 'دفعت_زياده': 'paid', awaiting_payment: 'not_paid', pending_payment: 'not_paid', due_now: 'not_paid', will_pay: 'not_paid', promised_to_pay: 'not_paid', 'وعد_يدفع': 'not_paid', 'وعدت_تدفع': 'not_paid', 'لسه_عليه': 'not_paid', 'لسه_عليها': 'not_paid', 'متبقي_عليه': 'not_paid', 'متبقي_عليها': 'not_paid', refunded_to_parent: 'not_paid', partly_settled: 'partial', 'دفع_جزء_من_المبلغ': 'partial', 'دفعت_جزء_من_المبلغ': 'partial', 'سدد_نصها': 'partial', 'سددت_نصها': 'partial', partially_refunded: 'partial', scholarship: 'exempted', 'منحه': 'exempted', 'منحه_كامله': 'exempted', on_the_house: 'exempted', 'ضيافه': 'exempted', courtesy: 'exempted', called_off: 'cancelled', no_lesson: 'cancelled', 'مفيش_حصه': 'cancelled', 'ما_فيش_حصه': 'cancelled', lesson_done: 'completed', wrapped_up: 'completed', 'تمت_الحصه_بنجاح': 'completed', to_be_held: 'scheduled', 'لسه_هتتاخد': 'scheduled', 'لسه_هيتاخد': 'scheduled', came_late: 'late', 'وصلت_متأخره': 'late', 'وصلت_متاخره': 'late', excused_absence: 'absent', 'غياب_مبرر': 'absent', 'من_البيت': 'online', in_the_classroom: 'offline', cashback: 'income', groceries: 'expense', transportation: 'expense', medical: 'expense', education: 'expense', clothing: 'expense', entertainment: 'expense', charity: 'expense', loan_repayment: 'expense', 'زكاه': 'expense', 'صدقه': 'expense', 'بقاله': 'expense', 'أدويه': 'expense', 'ادويه': 'expense', 'ملابس': 'expense', 'ترفيه': 'expense', 'قسط': 'expense', 'مصاريف_مدرسه': 'expense', twice_a_month: 'semimonthly', once_a_week: 'weekly', once_a_month: 'monthly', 'مره_في_الأسبوع': 'weekly', 'مره_في_الاسبوع': 'weekly', 'مره_في_الشهر': 'monthly', einmal_pro_woche: 'weekly', einmal_im_monat: 'monthly', zweimal_im_monat: 'semimonthly', every_quarter: 'quarterly', twice_a_year: 'semiannual', 'مرتين_في_السنه': 'semiannual', 'تم_الدفع_بالكامل': 'paid', beglichen: 'paid', ausgeglichen: 'paid', unpaid_balance: 'not_paid', still_owes: 'not_paid', 'لسه_مدفعش': 'not_paid', noch_offen: 'not_paid', paid_half: 'partial', 'دفع_النصف': 'partial', 'fällt_aus': 'cancelled', faellt_aus: 'cancelled', fertig: 'completed', 'الجايه': 'scheduled', bevorstehend: 'scheduled', arrived_on_time: 'present', 'حضر_في_معاده': 'present', via_zoom: 'online', per_zoom: 'online', 'علي_زووم': 'online', vor_ort: 'offline', alle_zwei_monate: 'every_2_months', semi_monthly: 'semimonthly', once_a_year: 'yearly', einmal_pro_jahr: 'yearly', '4_times_a_month': 'four_times_monthly', four_times_a_month: 'four_times_monthly', 'أربع_مرات_في_الشهر': 'four_times_monthly', 'اربع_مرات_في_الشهر': 'four_times_monthly', interest: 'income', 'فوائد': 'income', dividend: 'income', pension: 'income', 'معاش': 'income', mortgage: 'expense', 'بنزين': 'expense', fuel: 'expense', parking: 'expense', 'صيانه': 'expense', maintenance: 'expense', 'حضانه': 'expense', childcare: 'expense', 'فاتوره': 'expense', bill: 'expense', 'كهربا': 'expense', 'مياه': 'expense', 'غاز': 'expense', 'تم_تحويل_المبلغ': 'paid', 'حول_المبلغ': 'paid', 'المبلغ_وصل': 'paid', 'استلمت_المبلغ': 'paid', cash_received: 'paid', money_received: 'paid', transfer_received: 'paid', 'لم_يتم_السداد': 'not_paid', payment_outstanding: 'not_paid', balance_outstanding: 'not_paid', still_to_pay: 'not_paid', offener_betrag: 'not_paid', noch_zu_zahlen: 'not_paid', 'غير_مسدد_بعد': 'not_paid', 'دفع_جزء_وباقي_جزء': 'partial', partial_payment_made: 'partial', paid_part: 'partial', 'معفي_من_الدفع': 'exempted', 'لا_يوجد_مبلغ_مستحق': 'exempted', no_fee: 'exempted', fee_exempt: 'exempted', 'gebührenfrei': 'exempted', 'الحصه_اتلغت': 'cancelled', lesson_cancelled: 'cancelled', session_cancelled: 'cancelled', wurde_abgesagt: 'cancelled', findet_nicht_statt: 'cancelled', lesson_finished: 'completed', session_completed: 'completed', 'انتهت_الحصه': 'completed', 'الحصه_انتهت': 'completed', lesson_scheduled: 'scheduled', 'الحصه_الجايه': 'scheduled', steht_an: 'scheduled', was_present: 'present', 'كان_حاضر': 'present', 'حضرت_الحصه': 'present', 'تأخرت_عن_الحصه': 'late', late_arrival: 'late', 'kam_zu_spät': 'late', 'كان_غائب': 'absent', 'لم_يحضر_الحصه': 'absent', was_absent: 'absent', nicht_erschienen: 'absent', online_via_zoom: 'online', zoom_lesson: 'online', 'حصه_أونلاين': 'online', per_video: 'online', 'über_zoom': 'online', via_meet: 'online', 'حصه_حضوريه': 'offline', in_person_lesson: 'offline', offline_lesson: 'offline', im_klassenzimmer: 'offline', 'في_المدرسه': 'offline', every_other_day: 'every_2_days', alle_zwei_tage: 'every_2_days', every_two_months: 'every_2_months', '3_times_a_month': 'three_times_monthly', three_times_a_month: 'three_times_monthly', every_half_year: 'semiannual', semi_annually: 'semiannual', alle_zwei_jahre: 'every_2_years', 'كل_سنتين': 'every_2_years', once_every_two_years: 'every_2_years', alle_drei_wochen: 'every_3_weeks', dreimal_pro_woche: 'thrice_weekly', every_six_months: 'every_6_months', 'عائد': 'income', rental_income: 'income', salary_payment: 'income', 'مرتب_شهري': 'income', supermarket: 'expense', 'سوبر_ماركت': 'expense', restaurant: 'expense', 'مطعم': 'expense', coffee: 'expense', 'قهوه': 'expense', taxi: 'expense', 'تاكسي': 'expense', pharmacy: 'expense', 'صيدليه': 'expense', doctor: 'expense', 'دكتور': 'expense', hospital: 'expense', 'مستشفي': 'expense', internet_bill: 'expense', 'اشتراك_إنترنت': 'expense', mobile_recharge: 'expense', 'شحن_موبايل': 'expense', books: 'expense', 'كتب': 'expense', printing: 'expense', 'طباعه': 'expense', car_repair: 'expense', 'تصليح_العربيه': 'expense', rent_payment: 'expense', 'دفع_الإيجار': 'expense', 'هدايا': 'expense', gifts: 'expense', 'تم_دفع_المبلغ': 'paid', 'دفع_المبلغ_كامل': 'paid', paid_the_amount: 'paid', payment_done: 'paid', 'تم_تحويل_الفلوس': 'paid', 'وصل_التحويل': 'paid', 'überwiesen': 'paid', zahlung_erhalten: 'paid', 'المبلغ_لم_يصل': 'not_paid', 'لسه_ما_وصلش': 'not_paid', not_received_yet: 'not_paid', zahlung_ausstehend: 'not_paid', rechnung_offen: 'not_paid', 'دفع_جزء_من_الفلوس': 'partial', 'جزء_اتدفع': 'partial', half_payment: 'partial', teilbetrag_bezahlt: 'partial', 'من_غير_ما_يدفع': 'exempted', kostenfrei: 'exempted', 'ohne_gebühr': 'exempted', fee_free: 'exempted', 'تم_إلغاء_الحصه': 'cancelled', lesson_was_cancelled: 'cancelled', 'stunde_fällt_aus': 'cancelled', 'الحصه_تمت': 'completed', lesson_over: 'completed', stunde_beendet: 'completed', 'الحصه_القادمه': 'scheduled', upcoming_lesson: 'scheduled', 'nächste_stunde': 'scheduled', 'حضر_في_الوقت': 'present', was_there: 'present', war_da: 'present', 'جاء_متأخر': 'late', 'verspätet_gekommen': 'late', 'ما_حضرش_الحصه': 'absent', did_not_attend: 'absent', nicht_da: 'absent', fehlte: 'absent', 'عن_طريق_الإنترنت': 'online', via_internet: 'online', online_lesson: 'online', im_online_unterricht: 'online', face_to_face_lesson: 'offline', 'حضور_في_المدرسه': 'offline', every_ten_days: 'every_10_days', alle_zehn_tage: 'every_10_days', 'كل_عشره_أيام': 'every_10_days', 'كل_عشره_ايام': 'every_10_days', 'alle_fünf_wochen': 'every_5_weeks', once_every_three_months: 'every_3_months', 'كل_ثلاثه_شهور': 'every_3_months', four_times_a_week: 'four_times_weekly', 'أربع_مرات_أسبوعيا': 'four_times_weekly', 'اربع_مرات_اسبوعيا': 'four_times_weekly', viermal_pro_woche: 'four_times_weekly', every_eighteen_months: 'every_18_months', alle_sechs_monate: 'every_6_months', freelance_income: 'income', 'دخل_إضافي': 'income', 'بيع': 'income', sales: 'income', bus_fare: 'expense', haircut: 'expense', 'حلاقه': 'expense', gym: 'expense', 'جيم': 'expense', petrol: 'expense', school_fees: 'expense', 'مصاريف_المدرسه': 'expense', water_bill: 'expense', 'فاتوره_المياه': 'expense', electricity: 'expense', 'سدد_المبلغ_بالكامل': 'paid', 'خلص_الحساب': 'paid', 'حسابه_خالص': 'paid', paid_the_full_amount: 'paid', fully_paid_up: 'paid', alles_bezahlt: 'paid', betrag_beglichen: 'paid', 'الفلوس_وصلت': 'paid', 'استلمت_الفلوس': 'paid', 'سدد_اللي_عليه': 'paid', 'دفع_اللي_عليه_كله': 'paid', 'ما_عليهوش_حاجه': 'paid', 'رصيده_صفر': 'paid', 'تمت_المحاسبه': 'paid', 'لسه_عليه_فلوس': 'not_paid', 'لسه_مديون': 'not_paid', 'في_ذمته': 'not_paid', outstanding_amount: 'not_paid', betrag_offen: 'not_paid', 'لم_يسدد_بعد': 'not_paid', 'ما_دفعش_لسه': 'not_paid', 'الفلوس_ما_وصلتش': 'not_paid', 'التحويل_ما_وصلش': 'not_paid', waiting_for_payment: 'not_paid', 'في_انتظار_التحويل': 'not_paid', 'سدد_نصف_المبلغ': 'partial', paid_half_the_amount: 'partial', paid_partly: 'partial', 'جزء_من_المبلغ_اتدفع': 'partial', 'دفع_العربون': 'advance_payment', deposit_paid: 'advance_payment', anzahlung_geleistet: 'advance_payment', 'مجاني_تماما': 'exempted', completely_free: 'exempted', lesson_cancelled_today: 'cancelled', stunde_abgesagt: 'cancelled', 'اتأجلت_الحصه': 'scheduled', 'تأجيل_الحصه': 'scheduled', lesson_postponed: 'scheduled', 'الحصه_اتأجلت_لبكره': 'scheduled', stunde_vorbei: 'completed', 'حصه_مجدوله': 'scheduled', 'معاد_الحصه_الجايه': 'scheduled', lesson_booked: 'scheduled', terminiert: 'scheduled', gebucht: 'scheduled', 'حصه_محجوزه': 'scheduled', present_today: 'present', 'تأخر_عن_الحصه': 'late', 'zu_spät': 'late', 'غاب_عن_الحصه': 'absent', absent_today: 'absent', 'مش_موجود': 'absent', remote_lesson: 'online', virtuell: 'online', 'علي_زوم': 'online', semiannually: 'semiannual', twice_yearly: 'semiannual', annually: 'yearly', 'ثلاث_مرات_شهريا': 'three_times_monthly', 'ثلاث_مرات_في_الشهر': 'three_times_monthly', dreimal_im_monat: 'three_times_monthly', rent_income: 'income', 'إيجار_وارد': 'income', 'ايجار_وارد': 'income', refund_received: 'income', 'هديه_وارده': 'income', transport: 'expense', uber: 'expense', 'أوبر': 'expense', medicine: 'expense', 'دواء': 'expense', 'طبيب': 'expense', clothes: 'expense', shoes: 'expense', 'حذاء': 'expense', 'فاتوره_النت': 'expense', phone_bill: 'expense', 'فاتوره_الموبايل': 'expense', stationery: 'expense', 'أدوات_مكتبيه': 'expense', zakat: 'expense', 'سداد_قرض': 'expense', tuition: 'expense', 'مصروفات_دراسيه': 'expense', 'خلصت_حسابها': 'paid', 'حسابها_خلص': 'paid', 'خلص_حسابه': 'paid', paid_in_full_today: 'paid', rechnung_bezahlt: 'paid', 'تم_إرسال_المبلغ': 'paid', 'وصلني_التحويل': 'paid', 'سددت_حسابها': 'paid', 'لسه_ما_سددش': 'not_paid', 'لسه_ما_سددتش': 'not_paid', 'مبلغ_مستحق': 'not_paid', 'الدفع_لم_يصل': 'not_paid', 'دفع_نص': 'partial', 'سددت_نص': 'partial', paid_a_portion: 'partial', 'الحصه_فاتت': 'completed', 'حاضر_النهارده': 'present', 'حاضره_النهارده': 'present', nicht_anwesend: 'absent', online_class: 'online', 'وجه_لوجه': 'offline', 'أسبوع_وأسبوع_لا': 'biweekly', 'كل_أسبوعين_مره': 'biweekly', zweimal_wöchentlich: 'twice_weekly', '٣_مرات_أسبوعيا': 'thrice_weekly', dreimal_wöchentlich: 'thrice_weekly', 'كل_ست_شهور': 'semiannual', 'راتب_وارد': 'income', gehalt: 'income', 'prämie': 'income', 'فوايد_بنك': 'income', zinsen: 'income', lebensmittel: 'expense', electricity_bill: 'expense', 'فاتوره_الكهربا': 'expense', stromrechnung: 'expense', 'فاتوره_الميه': 'expense', wasserrechnung: 'expense', miete: 'expense', benzin: 'expense', doctor_visit: 'expense', arzt: 'expense', apotheke: 'expense', schulgeld: 'expense', tax: 'expense', 'ضرايب': 'expense', steuer: 'expense', versicherung: 'expense', spende: 'expense', repair: 'expense', 'تصليح': 'expense', reparatur: 'expense', friseur: 'expense', 'حولت_الفلوس': 'paid', 'دفعت_كله': 'paid', 'خلاص_دفعت': 'paid', bezahlt_worden: 'paid', geld_erhalten: 'paid', all_paid_up: 'paid', 'أنهت_الدفع': 'paid', 'انهت_الدفع': 'paid', 'لسه_مديونه': 'not_paid', 'عليها_فلوس': 'not_paid', 'المبلغ_لسه_ما_وصلش': 'not_paid', 'ما_وصلش_الدفع': 'not_paid', 'لسه_عليها_حساب': 'not_paid', 'لم_يتم_الدفع_بعد': 'not_paid', 'دفعت_شويه': 'partial', 'جزء_من_المبلغ': 'partial', paid_some: 'partial', 'كانت_موجوده_النهارده': 'present', anwesend_gewesen: 'present', 'ما_جاتش': 'absent', 'غابت_النهارده': 'absent', 'präsenzunterricht': 'offline', stunde_gehalten: 'completed', 'يوم_ويوم_لا': 'every_2_days', jeden_zweiten_tag: 'every_2_days', every_two_days: 'every_2_days', 'كل_تلات_أيام': 'every_3_days', 'كل_تلات_ايام': 'every_3_days', 'نص_سنوي': 'semiannual', provision: 'income', gewinn: 'income', mieteinnahme: 'income', verkauf: 'income', geschenk: 'income', fahrtkosten: 'expense', 'أكل': 'expense', essen: 'expense', kleidung: 'expense', 'موبايل': 'expense', handy: 'expense', 'bücher': 'expense', abo: 'expense', fitnessstudio: 'expense', 'zahlung_eingegangen': 'paid', 'betrag_erhalten': 'paid', 'paid_completely': 'paid', 'vollständig_bezahlt': 'paid', 'اتحصل_المبلغ': 'paid', 'حولت_المبلغ_كامل': 'paid', 'دفعت_الحساب_كله': 'paid', 'لسه_ما_دفعتش': 'not_paid', 'ما_سددتش': 'not_paid', 'لم_تسدد_بعد': 'not_paid', 'offene_rechnung': 'not_paid', 'owes_money': 'not_paid', 'الدفع_متأخر': 'not_paid', 'لسه_الحساب_مفتوح': 'not_paid', 'دفعت_جزء': 'partial', 'سددت_جزء': 'partial', 'partial_payment': 'partial', 'سداد_جزئي': 'partial', 'دفعت_شويه_من_الحساب': 'partial', 'جات_النهارده': 'present', 'كانت_حاضره': 'present', 'war_anwesend': 'present', 'attended_today': 'present', 'showed_up': 'present', 'غايبه_النهارده': 'absent', 'مش_موجوده_النهارده': 'absent', 'war_nicht_da': 'absent', 'failed_to_attend': 'absent', 'fernunterricht': 'online', 'online_unterricht': 'online', 'في_المركز': 'offline', 'stunde_stattgefunden': 'completed', 'unterricht_gehalten': 'completed', 'lesson_held': 'completed', 'الحصه_اتعملت': 'completed', 'تم_عقد_الحصه': 'completed', 'lesson_called_off': 'cancelled', 'كل_أربع_أيام': 'every_4_days', 'كل_اربع_ايام': 'every_4_days', 'alle_drei_tage': 'every_3_days', 'every_three_days': 'every_3_days', 'كل_خمس_أيام': 'every_5_days', 'كل_خمس_ايام': 'every_5_days', 'alle_fünf_tage': 'every_5_days', 'every_five_days': 'every_5_days', 'zweimal_pro_woche': 'twice_weekly', 'كل_تلات_شهور': 'quarterly', 'كل_نص_شهر': 'semimonthly', 'zuschuss': 'income', 'دعم': 'income', 'rückerstattung': 'income', 'dividende': 'income', 'أرباح_أسهم': 'income', 'nebeneinkommen': 'income', 'honorar': 'income', 'أتعاب': 'income', 'fahrkarte': 'expense', 'kaffee': 'expense', 'gasrechnung': 'expense', 'فاتوره_الغاز': 'expense', 'wartung': 'expense', 'büromaterial': 'expense', 'druckkosten': 'expense', 'werbung': 'expense', 'إعلانات': 'expense', 'تسويق': 'expense', 'marketing': 'expense', 'وقود': 'expense', 'reise': 'expense', 'فندق': 'expense', 'hotel': 'expense', 'betrag_überwiesen': 'paid', 'amount_received': 'paid', 'سددت_الحساب': 'paid', 'حسابها_اتسدد': 'paid', 'money_transferred': 'paid', 'الفلوس_اتحولت': 'paid', 'ausstehende_zahlung': 'not_paid', 'الفاتوره_مفتوحه': 'not_paid', 'لسه_الفاتوره_مفتوحه': 'not_paid', 'offener_posten': 'not_paid', 'balance_still_owed': 'not_paid', 'دفعت_نص_الحساب': 'partial', 'سددت_نصف_الحساب': 'partial', 'half_of_it_paid': 'partial', 'دفعت_ربع_المبلغ': 'partial', 'حضرت_النهارده': 'present', 'وصلت_الحصه': 'present', 'sie_war_da': 'present', 'she_attended': 'present', 'ما_جاتش_النهارده': 'absent', 'did_not_show_up': 'absent', 'هي_ما_جاتش': 'absent', 'zoom_unterricht': 'online', 'video_lesson': 'online', 'حصه_فيديو': 'online', 'عن_طريق_النت': 'online', 'الدرس_خلص': 'completed', 'stunde_ausgefallen': 'cancelled', 'free_lesson': 'exempted', 'حصه_مجانيه': 'exempted', 'معفيه_من_الدفع': 'exempted', 'كل_ست_أيام': 'every_6_days', 'كل_ست_ايام': 'every_6_days', 'alle_sechs_tage': 'every_6_days', 'every_six_days': 'every_6_days', 'كل_عشر_أيام': 'every_10_days', 'كل_عشر_ايام': 'every_10_days', 'كل_أربع_شهور': 'every_4_months', 'كل_اربع_شهور': 'every_4_months', 'alle_vier_monate': 'every_4_months', 'every_four_months': 'every_4_months', 'كل_خمس_شهور': 'every_5_months', 'alle_fünf_monate': 'every_5_months', 'every_five_months': 'every_5_months', 'راتب_شهري': 'income', 'gehaltseingang': 'income', 'دخل_شهري': 'income', 'schulmaterial': 'expense', 'أدوات_مدرسيه': 'expense', 'ضريبه': 'expense', 'رسوم_بنكيه': 'expense', 'bankgebühren': 'expense', 'medikamente': 'expense', 'إيجار_شقه': 'expense', 'geschenke': 'expense', 'مصاريف_بيت': 'expense', 'supermarkt': 'expense', 'versicherungsbeitrag': 'expense', 'اشتراك_شهري': 'expense' , payment_cleared: 'paid', 'تم_استلام_الدفع': 'paid', 'überweisung_erhalten': 'paid', cash_handed_over: 'paid', 'betrag_fällig': 'not_paid', 'المبلغ_مستحق': 'not_paid', 'لسه_عليهم_فلوس': 'not_paid', 'دفعت_تلت_المبلغ': 'partial', a_third_paid: 'partial', ein_drittel_bezahlt: 'partial', 'دفعت_معظم_المبلغ': 'partial', 'هي_موجوده': 'present', she_showed_up: 'present', 'حاضره_معانا': 'present', 'هي_غايبه': 'absent', she_was_away: 'absent', fehlte_heute: 'absent', 'حصه_جوجل_ميت': 'online', teams_unterricht: 'online', 'الدرس_اتعمل': 'completed', 'الدرس_اتلغي': 'cancelled', kostenlose_stunde: 'exempted', no_charge_lesson: 'exempted', 'كل_سبع_أيام': 'every_7_days', 'كل_سبع_ايام': 'every_7_days', every_seven_days: 'every_7_days', alle_sieben_tage: 'every_7_days', 'كل_تمن_أيام': 'every_8_days', 'كل_تمن_ايام': 'every_8_days', every_eight_days: 'every_8_days', alle_acht_tage: 'every_8_days', 'كل_سبع_شهور': 'every_7_months', every_seven_months: 'every_7_months', alle_sieben_monate: 'every_7_months', 'كل_تمن_شهور': 'every_8_months', every_eight_months: 'every_8_months', alle_acht_monate: 'every_8_months', bonus_payment: 'income', 'مكافأه_شهريه': 'income', 'كورسات': 'expense', weiterbildung: 'expense', 'أكل_وشرب': 'expense', geld_eingegangen: 'paid', rechnung_beglichen: 'paid', 'دفعت_كاش_النهارده': 'paid', paid_via_instapay: 'paid', 'حولت_انستاباي': 'paid', 'الرصيد_لسه_مفتوح': 'not_paid', 'في_ذمتها_مبلغ': 'not_paid', 'في_ذمته_مبلغ': 'not_paid', 'دفعت_جزء_بسيط': 'partial', small_part_paid: 'partial', einen_teil_bezahlt: 'partial', joined_the_lesson: 'present', 'ما_وصلتش': 'absent', did_not_show: 'absent', skype_lesson: 'online', 'حصه_فيس_تايم': 'online', 'مفيش_حصه_النهارده': 'cancelled', 'حصه_تجريبيه_مجانيه': 'exempted', trial_lesson_free: 'exempted', schnupperstunde_kostenlos: 'exempted', 'كل_تسع_أيام': 'every_9_days', 'كل_تسع_ايام': 'every_9_days', every_nine_days: 'every_9_days', alle_neun_tage: 'every_9_days', 'كل_تسع_شهور': 'every_9_months', every_nine_months: 'every_9_months', alle_neun_monate: 'every_9_months', 'كل_عشر_شهور': 'every_10_months', every_ten_months: 'every_10_months', alle_zehn_monate: 'every_10_months', 'فوايد': 'income', bank_interest: 'income', 'اشتراك_نت': 'expense', internet_subscription: 'expense', handyvertrag: 'expense', 'اشتراك_موبايل': 'expense' /* R53 paid/owing/att/platform/freq/finance-cat */ /* R52 paid/owing/att/platform/freq/finance-cat */ /* R51 paid/owing/att/platform/freq/finance-cat */ /* R50 paid/owing/att/platform/freq/finance-cat */ /* R49 paid/owing/att/platform/freq/finance-cat */ /* R48 paid/owing/att/platform/freq/finance-cat */ /* R47 settled/owing/postponed/att/platform/freq/finance-cat */ /* R46 paid-in-full/owing/att/platform/freq/finance-cat */ /* R45 transfer-received/owing/exempt/cancelled/att/platform/freq/finance-cat */ /* R44 beglichen/owes/fällt-aus/zoom/freq/finance-cat */ /* R43 settled/owing/scholarship/called-off/freq/finance-cat */ /* R42 cancelled-by/refund/on-hold/freq/finance-cat */ /* R41 postponed/held/en-de-pay/att/platform/finance/freq */ /* R40 german/definite/plural/received/finance/freq */ /* R39 folded keys */ /* R39 phrases/folding */ /* R38b verb forms */ }; // R38 settled/free/excused/online
const normTok26 = (v: unknown): string => { const t = typeof v === 'string' ? v.normalize('NFKC').trim().toLowerCase().replace(/[\u064B-\u0652\u0670\u0640\u200B-\u200F\uFEFF]/g, '').replace(/[\s-]+/g, '_').replace(/^[^a-z0-9\u00C0-\u024F\u0600-\u06FF]+/u, '').replace(/[^a-z0-9\u00C0-\u024F\u0600-\u06FF]+$/u, '').replace(/ة/g, 'ه').replace(/ى/g, 'ي') : ''; return TOK35[t] || t; }; // R35 Arabic/synonym tokens
// R32: 'on'/'y'/'1'/نعم flags + archivedAt/Arabic-status tombstones.
const flag26 = (v: unknown): boolean => v === true || v === 1 || ['true', 'yes', 'on', 'y', '1', 'نعم'].includes(normTok26(v));
const trimId26 = (v: unknown): string => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim());
const isGone26 = (e: any): boolean => Boolean(e) && (
  flag26(e.deleted) || flag26(e.isDeleted)
  || (typeof e.deletedAt === 'string' && e.deletedAt.trim() !== '' && !['false', 'no', '0'].includes(normTok26(e.deletedAt)))
  || (typeof e.deletedAt === 'number' && e.deletedAt > 0)
  || ['deleted', 'archived', 'محذوف', 'مؤرشف'].includes(normTok26(e.status))
  || (typeof e.archivedAt === 'string' && e.archivedAt.trim() !== '' && !['false', 'no', '0'].includes(normTok26(e.archivedAt)))
  || (typeof e.archivedAt === 'number' && e.archivedAt > 0)
  || flag26(e.archived) || flag26(e.isArchived));
const isLive26 = (e: any): boolean => Boolean(e) && !isGone26(e);
const money26 = (v: unknown): number => {
  const n = parseHumanNumber(v);
  return Number.isFinite(n) ? Math.max(0, n) : 0;
};
const dedupe26 = <T,>(rows: T[]): T[] => {
  const seen = new Set<string>(); const out: T[] = [];
  for (const r of rows || []) {
    const id = trimId26((r as any)?.id);
    if (id) { if (seen.has(id)) continue; seen.add(id); }
    out.push(r);
  }
  return out;
};
const findTimelineGroup = (lesson: any, groups: Group[]): Group | undefined => {
  const gid = trimId26(lesson?.groupId);
  const gname = normTok26(lesson?.groupName);
  return (groups || []).find(g => isLive26(g) && gid && trimId26(g.id) === gid)
    || (groups || []).find(g => isLive26(g) && ((gid && normTok26(g.name) === gid.toLowerCase())
      || (gname && normTok26(g.name) === gname)));
};
const liveGroupStudents26 = (students: Student[], groupId: unknown): Student[] =>
  dedupe26((students || []).filter(s => isLive26(s) && trimId26(s.groupId) === trimId26(groupId)));
const findTimelineStudent = (lesson: any, students: Student[]): Student | undefined => {
  const sid = trimId26(lesson?.studentId);
  const sname = normTok26(lesson?.studentName);
  return dedupe26(students || []).find(s => isLive26(s)
    && ((sid && trimId26(s.id) === sid) || (!sid && sname && normTok26(s.name) === sname)));
};

export const getLessonEndTime = (timeStr: string, durationMinutes: number = 60): string => {
  if (!timeStr || !isValidTimeString(String(timeStr))) return '';
  const dur = money26(durationMinutes);
  const total = parseTime(String(timeStr)) + (dur > 0 ? dur : 60);
  const endH = Math.floor(total / 60) % 24;
  const endM = Math.floor(total % 60);
  return `${String(endH).padStart(2, '0')}:${String(endM).padStart(2, '0')}`;
};

export type TimelineLessonState = 'completed' | 'cancelled' | 'active' | 'upcoming';
export function summarizeTimelineLessons(lessons: Lesson[], currentMinutes: number) {
  const processedLessons = (lessons || []).filter(Boolean).map(lesson => {
    const status = normTok26((lesson as any).status);
    let state: TimelineLessonState;
    if (status === 'completed') state = 'completed';
    else if (status === 'cancelled') state = 'cancelled';
    else if (status === 'in_progress') state = 'active';
    else if (!isValidTimeString(String((lesson as any).time || ''))) state = 'upcoming';
    else {
      const startMin = parseTime(String((lesson as any).time));
      const dur = money26((lesson as any).durationMinutes);
      state = currentMinutes >= startMin && currentMinutes < startMin + (dur > 0 ? dur : 60)
        ? 'active' : 'upcoming';
    }
    return { lesson, state };
  });
  const finishedIdx = processedLessons
    .map((p, i) => (p.state === 'completed' || p.state === 'cancelled') ? i : -1)
    .filter(i => i >= 0);
  const lastFinishedIdx = finishedIdx.length ? finishedIdx[finishedIdx.length - 1] : -1;
  return {
    processedLessons,
    visibleLessons: processedLessons.filter((p, i) =>
      !(p.state === 'completed' || p.state === 'cancelled') || i === lastFinishedIdx),
    hiddenFinishedCount: Math.max(0, finishedIdx.length - 1),
    completedCount: processedLessons.filter(p => p.state === 'completed').length,
    cancelledCount: processedLessons.filter(p => p.state === 'cancelled').length,
    activeCount: processedLessons.filter(p => p.state === 'active').length,
    upcomingCount: processedLessons.filter(p => p.state === 'upcoming').length,
  };
}

/** Quick-complete payment roll-up: a paid entry counts only with
 * real recorded money — boolean/missing amount is 0, never paid. */
export function summarizeQuickCompletePayments(
  map: Record<string, { status?: unknown; amount?: unknown }> | null | undefined,
): { paymentStatus: 'paid' | 'partial' | 'pending'; amountPaid: number } {
  const entries = Object.values(map || {});
  const paid = entries.filter(sp => normTok26(sp?.status) === 'paid' && money26(sp?.amount) > 0);
  const billable = entries.filter(sp => normTok26(sp?.status) !== 'exempted'); // R35 معفي never blocks, never pays
  return {
    amountPaid: paid.reduce((sum, sp) => sum + money26(sp.amount), 0),
    paymentStatus: billable.length > 0 && paid.length === billable.length
      ? 'paid' : paid.length > 0 ? 'partial' : 'pending',
  };
}

export function resolveOfflineLessonDisplayLocation(
  lesson: Partial<Lesson>,
  group?: Partial<Group> | null,
  fallbackText: string = 'Offline'
): string {
  const isGeneric = (val?: string) => {
    if (!val) return true;
    const t = val.trim().toLowerCase();
    return t === '' || t === 'home' || t === 'center' || t === 'offline';
  };
  if (lesson.location && !isGeneric(lesson.location)) {
    return lesson.location.trim();
  }
  if (lesson.locationAddress && !isGeneric(lesson.locationAddress)) {
    return lesson.locationAddress.trim();
  }
  if (group?.address && !isGeneric(group.address)) {
    return group.address.trim();
  }
  if (lesson.location && lesson.location.trim()) {
    return lesson.location.trim();
  }
  return fallbackText;
}

export function getEffectiveStudentsForLesson(
  targetLesson: Partial<Lesson>,
  groups: Group[],
  students: Student[]
): Student[] {
  const targetGroup = findTimelineGroup(targetLesson, groups || []);
  const groupSts = targetGroup ? liveGroupStudents26(students || [], targetGroup.id) : [];
  const targetStudent = findTimelineStudent(targetLesson, students || []);
  return groupSts.length > 0 ? groupSts : (targetStudent ? [targetStudent] : []);
}

export function getValidStudentContactsForLesson(
  targetLesson: Partial<Lesson>,
  groups: Group[],
  students: Student[]
): Student[] {
  return getEffectiveStudentsForLesson(targetLesson, groups, students).filter(st => {
    const raw = (st.studentPhone || st.studentUsername || '').trim();
    if (!raw || raw === '-' || raw === '—') return false;
    return Boolean(formatWhatsAppPhone(raw));
  });
}

export const TodaysProgressTimeline: React.FC = () => {
  const { lessons, getFullLessonsSnapshot, groups, students, groupWeeklySessions, profile, openLessonControl, saveLessonReport, cancelLesson, dismissedDashboardLessonIds, dismissLessonFromDashboard, t, _t, language, triggerToast } = useApp();
  const [now, setNow] = useState(new Date());
  const [isPastPendingExpanded, setIsPastPendingExpanded] = useState(false);
  const [showAllPastPending, setShowAllPastPending] = useState(false);
  const [showAllToday, setShowAllToday] = useState(false);
  const [selectedGroupForModal, setSelectedGroupForModal] = useState<Group | null>(null);
  const [reminderModalLesson, setReminderModalLesson] = useState<Lesson | null>(null);
  const [expandedLessonIds, setExpandedLessonIds] = useState<string[]>([]);
  const [collapsedLessonIds, setCollapsedLessonIds] = useState<string[]>([]);
  // Outside quick actions confirm in-app: window.confirm can be swallowed
  // in the Android WebView, which made the Home X look dead (2026-12-08).
  const [pendingQuickAction, setPendingQuickAction] = useState<{ type: 'complete' | 'cancel'; lesson: Lesson } | null>(null);
  const [touchStartPos, setTouchStartPos] = useState<{ x: number; y: number; id: string } | null>(null);
  const [selectParentModalData, setSelectParentModalData] = useState<{
    isOpen: boolean;
    title: string;
    students: Student[];
    contactMode?: 'parent' | 'student';
  }>({
    isOpen: false,
    title: '',
    students: [],
    contactMode: 'parent',
  });

  const isLessonExpanded = (lessonId: string, isLiveActive: boolean) => {
    if (collapsedLessonIds.includes(lessonId)) return false;
    if (expandedLessonIds.includes(lessonId)) return true;
    return isLiveActive;
  };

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

    // Detect horizontal swipe gesture (horizontal delta > 35px & vertical delta < 45px)
    if (Math.abs(deltaX) > 35 && Math.abs(deltaY) < 45) {
      if (deltaX > 35) {
        // Swipe Right -> Expand Card!
        setCollapsedLessonIds(prev => prev.filter(id => id !== lessonId));
        setExpandedLessonIds(prev => prev.includes(lessonId) ? prev : [...prev, lessonId]);
      } else if (deltaX < -35) {
        // Swipe Left -> Collapse Card!
        setExpandedLessonIds(prev => prev.filter(id => id !== lessonId));
        setCollapsedLessonIds(prev => prev.includes(lessonId) ? prev : [...prev, lessonId]);
      }
    }

    setTouchStartPos(null);
  };

  const handleQuickCompleteLesson = (e: React.MouseEvent, targetLesson: Lesson) => {
    e.stopPropagation();
    // BUG-08/I2 fix: quick-complete writes a real report — confirm first
    // (in-app; window.confirm can be swallowed on Android).
    setPendingQuickAction({ type: 'complete', lesson: targetLesson });
  };

  const executeQuickCompleteLesson = (targetLesson: Lesson) => {
    const targetGroup = findTimelineGroup(targetLesson, groups);

    const targetStudent = findTimelineStudent(targetLesson, students);

    const groupSts = targetGroup
      ? liveGroupStudents26(students, targetGroup.id)
      : [];
    const matchingWeekGroupSts = groupSts.filter(s => !targetLesson.date || isStudentMatchingLessonWeek(s.scheduleRecurrence, targetLesson.date));
    const activeLessonStudents = targetGroup
      ? (matchingWeekGroupSts.length > 0 ? matchingWeekGroupSts : groupSts)
      : (targetStudent ? [targetStudent] : []);

    const studentAttendanceMap: Record<string, AttendanceStatus> = {};
    for (const [k, v] of Object.entries(targetLesson.report?.studentAttendance || {})) {
      studentAttendanceMap[trimId26(k)] = normTok26(v) as AttendanceStatus;
    }
    const studentHomeworkDoneMap: Record<string, 'yes' | 'no' | 'none'> = { ...(targetLesson.report?.studentHomeworkDone || {}) };
    const studentDictationGradeMap: Record<string, number> = { ...(targetLesson.report?.studentDictationGrade || {}) };
    const studentExamGradeMap: Record<string, number> = { ...(targetLesson.report?.studentExamGrade || {}) };
    const studentNotesMap: Record<string, string> = { ...(targetLesson.report?.studentNotes || {}) };
    const studentPaymentsMap: Record<string, { status: PaymentStatus; amount: number }> = {};

    activeLessonStudents.forEach(st => {
      if (!studentAttendanceMap[st.id]) {
        studentAttendanceMap[st.id] = 'present';
      }
      studentHomeworkDoneMap[st.id] = 'none';
      // BUG-08 fix: NEVER write fake grades. An ungraded student stays
      // ungraded (no dictation/exam key) instead of getting a -1.
      if (studentNotesMap[st.id] === undefined) {
        studentNotesMap[st.id] = '';
      }
      const payEntry = (m: any) => m && typeof m === 'object'
        ? Object.entries(m).find(([k]) => trimId26(k) === trimId26(st.id))?.[1] : undefined;
      const existingPay: any = payEntry(targetLesson.studentPayments) || payEntry(targetLesson.report?.studentPayments);
      if (existingPay) {
        studentPaymentsMap[st.id] = {
          status: (normTok26(existingPay?.paymentStatus || existingPay?.status) || 'pending') as PaymentStatus,
          amount: money26(existingPay?.amountPaid ?? existingPay?.amount)
        };
      } else if (
        isEffectivelyOfflineLesson(targetLesson, targetGroup) &&
        normTok26(studentAttendanceMap[st.id]) !== 'absent'
      ) {
        // Offline auto-paid: quick-complete must not stamp a system
        // 'pending' entry that blocks the rule in Finance (2026-12-09).
        const fee = getStudentCyclePricing(st, targetGroup).pricePerSession || 0;
        if (fee > 0) studentPaymentsMap[st.id] = { status: 'paid', amount: fee };
      }
    });

    const isPerLessonGroup = Boolean(
      isGroupPerLesson(targetGroup) ||
      (targetStudent && (normTok26(targetStudent.paymentPlan) === 'per_lesson' || money26(targetStudent.bundleSize) === 1)) ||
      money26(targetLesson.totalSessionsInPackage) === 1
    );
    const cycleTotalSessions = isPerLessonGroup
      ? 1
      : (money26(targetGroup?.sessionCount) > 1
          ? Math.floor(money26(targetGroup?.sessionCount))
          : (money26(targetLesson.totalSessionsInPackage) > 1 ? Math.floor(money26(targetLesson.totalSessionsInPackage)) : 4));

    // UNIFIED numbering (2026-12-11): show the STORED session number.
    const finalSessionNumber = isPerLessonGroup
      ? 1
      : getLessonSessionNumber(targetLesson, getFullLessonsSnapshot(), {
        group: targetGroup,
        student: targetStudent,
        students
      });

    // BUG-08 fix: leave empty fields empty. The spread above keeps whatever
    // the partial report already had; nothing here invents a homework
    // title/description, a "previous homework", or teacher notes. Only the
    // honest "no homework assigned" state ('none') is recorded.
    const reportData: LessonReport = {
      ...(targetLesson.report || {}),
      attendanceStatus: 'present',
      studentAttendance: studentAttendanceMap,
      homeworkStatus: 'none' as any,
      arabicHomeworkOption: 'none',
      studentHomeworkDone: studentHomeworkDoneMap,
      studentDictationGrade: studentDictationGradeMap,
      studentExamGrade: studentExamGradeMap,
      studentNotes: studentNotesMap,
      paymentStatus: Object.keys(studentPaymentsMap).length > 0
        ? summarizeQuickCompletePayments(studentPaymentsMap).paymentStatus
        : summarizeQuickCompletePayments({ _: { status: targetLesson.paymentStatus, amount: targetLesson.amountPaid } }).paymentStatus,
      amountPaid: Object.keys(studentPaymentsMap).length > 0
        ? summarizeQuickCompletePayments(studentPaymentsMap).amountPaid
        : summarizeQuickCompletePayments({ _: { status: targetLesson.paymentStatus, amount: targetLesson.amountPaid } }).amountPaid,
      ...(Object.keys(studentPaymentsMap).length > 0 ? { studentPayments: studentPaymentsMap } : {}),
      savedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    saveLessonReport(targetLesson.id, reportData, cycleTotalSessions, finalSessionNumber, targetLesson);
    storage.removeItem(`dl_draft_report_${targetLesson.id}`);
  };

  const handleQuickCancelLesson = (e: React.MouseEvent, targetLesson: Lesson) => {
    e.stopPropagation();
    // BUG-08/I2 fix: cancelling a lesson is destructive — confirm first
    // (in-app; window.confirm can be swallowed on Android).
    setPendingQuickAction({ type: 'cancel', lesson: targetLesson });
  };

  const executeQuickCancelLesson = (targetLesson: Lesson) => {
    // Pass the shown lesson: Home may display a projected lesson with no
    // stored row yet; id-only cancel silently no-opped for those.
    cancelLesson(targetLesson.id, undefined, targetLesson);
    storage.removeItem(`dl_draft_report_${targetLesson.id}`);
  };

  const getIsMultiStudent = (targetLesson: Lesson) => {
    const tg = findTimelineGroup(targetLesson, groups);

    const groupSts = tg
      ? liveGroupStudents26(students, tg.id)
      : [];

    const targetStudent = findTimelineStudent(targetLesson, students);

    return (tg ? groupSts.length : (targetStudent ? 1 : 1)) > 1;
  };

  const handleOpenCall = (e: React.MouseEvent, targetLesson: Lesson) => {
    e.stopPropagation();
    const targetGroup = findTimelineGroup(targetLesson, groups);

    const groupSts = targetGroup
      ? liveGroupStudents26(students, targetGroup.id)
      : [];

    const targetStudent = findTimelineStudent(targetLesson, students);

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
    const targetGroup = findTimelineGroup(targetLesson, groups);

    const groupSts = targetGroup
      ? liveGroupStudents26(students, targetGroup.id)
      : [];

    const targetStudent = findTimelineStudent(targetLesson, students);

    const effectiveStudents = groupSts.length > 0 ? groupSts : (targetStudent ? [targetStudent] : []);

    if (effectiveStudents.length > 1) {
      if (resolveGroupInviteLink(targetGroup?.whatsAppGroupLink)) {
        openWhatsAppUrl(buildWhatsAppGroupUrl(targetGroup.whatsAppGroupLink));
      } else {
        setSelectParentModalData({
          isOpen: true,
          title: targetGroup?.name || targetLesson.title || _t('اختيار ولي الأمر', 'Select Parent', 'Elternteil auswählen'),
          students: effectiveStudents,
          contactMode: 'parent',
        });
      }
    } else if (effectiveStudents.length === 1) {
      const st = effectiveStudents[0];
      const contact = resolveStudentWhatsAppContact(st, { targetRecipient: 'parent' });
      const rawPhone = contact.cleanForUrl || st.parentPhone || st.parentUsername || st.phone;
      if (rawPhone && formatWhatsAppPhone(rawPhone)) {
        const url = buildWhatsAppUrl(rawPhone);
        if (url && url !== 'https://wa.me/') {
          openWhatsAppUrl(url);
        }
      } else {
        setSelectParentModalData({
          isOpen: true,
          title: st.name,
          students: effectiveStudents,
          contactMode: 'parent',
        });
      }
    }
  };

  const handleOpenStudentWhatsApp = (e: React.MouseEvent, targetLesson: Lesson) => {
    e.stopPropagation();
    // Abdo (2026-12-10): group lesson must ask who to message. Decide
    // by ALL group students, not only those with a valid student
    // phone — otherwise a group where one student has a number opened
    // that student directly. Picker lists everyone; missing numbers
    // show disabled in SelectParentCallModal.
    const effectiveStudents = getEffectiveStudentsForLesson(targetLesson, groups, students);
    if (effectiveStudents.length === 0) return;

    if (effectiveStudents.length === 1) {
      const st = effectiveStudents[0];
      const rawPhone = (st.studentPhone || st.studentUsername || '').trim();
      if (rawPhone && formatWhatsAppPhone(rawPhone)) {
        const url = buildWhatsAppUrl(rawPhone);
        if (url && url !== 'https://wa.me/') {
          openWhatsAppUrl(url);
        }
      }
      return;
    }

    const targetGroup = findTimelineGroup(targetLesson, groups);

    setSelectParentModalData({
      isOpen: true,
      title: `${targetGroup?.name || targetLesson.title || ''} - ${_t('مراسلة الطالب', 'Message Student', 'Schüler schreiben')}`,
      students: effectiveStudents,
      contactMode: 'student',
    });
  };

  const handleOpenLessonReminder = (e: React.MouseEvent, targetLesson: Lesson) => {
    e.stopPropagation();
    setReminderModalLesson(targetLesson);
  };

  const handleOpenMaps = (e: React.MouseEvent, targetLesson: Lesson) => {
    e.stopPropagation();
    const targetGroup = findTimelineGroup(targetLesson, groups);

    // S8-75: shared builder prefers the address and ignores the old
    // hardcoded central-Cairo placeholder coordinates.
    const mapsUrl = buildOfflineMapsUrl(targetLesson, targetGroup);
    if (mapsUrl !== 'https://www.google.com/maps') {
      window.open(mapsUrl, '_blank');
      return;
    }

    const resolvedLoc = resolveOfflineLessonDisplayLocation(targetLesson, targetGroup, '');
    if (resolvedLoc && resolvedLoc !== 'center' && resolvedLoc !== 'home' && resolvedLoc !== 'Offline') {
      window.open(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(resolvedLoc)}`, '_blank');
      return;
    }

    const nameToSearch = targetGroup?.name || targetLesson.studentName || targetLesson.title || '';
    const searchString = `${nameToSearch} ${resolvedLoc || ''}`.trim();
    if (searchString) {
      window.open(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(searchString)}`, '_blank');
    } else {
      window.open('https://www.google.com/maps', '_blank');
    }
  };

  useEffect(() => {
    // Perf 2026-12-22: display is minute-granularity — only
    // re-render on a minute flip, skip while hidden.
    const timer = setInterval(() => {
      if (document.hidden) return;
      setNow((prev) => {
        const next = new Date();
        return prev.getFullYear() === next.getFullYear()
          && prev.getMonth() === next.getMonth()
          && prev.getDate() === next.getDate()
          && prev.getHours() === next.getHours()
          && prev.getMinutes() === next.getMinutes()
          ? prev
          : next;
      });
    }, 30000);
    return () => clearInterval(timer);
  }, []);

  const todayStr = formatLocalDate(now);
  const currentMinutes = now.getHours() * 60 + now.getMinutes();

  // 1. PAST PENDING LESSONS: previous days with NO final status.
  // Shared helper (dailyLessonUtils): phantom/archived dropped, a
  // cancelled twin does not resolve a re-created live lesson, and
  // same-slot duplicates collapse to one card.
  const pendingPastLessons = useMemo(
    () => getPendingPastLessons(lessons, todayStr, dismissedDashboardLessonIds, students || [], groups),
    [lessons, todayStr, dismissedDashboardLessonIds, students, groups]
  );

  // 2. TODAY'S LESSONS: Resilient shared helper getLessonsForDate (projects recurring groups + normalizes dates/times)
  const todaysLessons = useMemo(() => {
    return getLessonsForDate(
      todayStr,
      getFullLessonsSnapshot(),
      groups,
      groupWeeklySessions,
      {
        includeCancelled: true,
        dismissedLessonIds: dismissedDashboardLessonIds,
        defaultZoomLink: profile.defaultZoomLink,
        // Review #26 (2026-12-06): unstarted 1:1 lessons of archived
        // students are dropped by the resolver (see dailyLessonUtils).
        students: students || [],
      }
    );
  }, [lessons, getFullLessonsSnapshot, groups, groupWeeklySessions, todayStr, dismissedDashboardLessonIds, profile.defaultZoomLink, students]);

  // Abdo 2026-12-18: hide finished lessons, keep only the last
  // finished one; tapping HEUTIGE LEKTIONEN expands all (todo-style).
  // Round26: variant status/time/duration read canonically.
  const timelineSummary = summarizeTimelineLessons(todaysLessons, currentMinutes);
  const processedLessons = timelineSummary.processedLessons;
  const hiddenFinishedCount = timelineSummary.hiddenFinishedCount;
  const visibleLessons = showAllToday ? processedLessons : timelineSummary.visibleLessons;
  const { completedCount, cancelledCount, activeCount, upcomingCount } = timelineSummary;
  const totalCount = processedLessons.length;

  // Closed lessons include completed and cancelled lessons (all scheduled items resolved for today)
  const closedCount = completedCount + cancelledCount;
  const progressPercent = totalCount > 0 ? Math.round((closedCount / totalCount) * 100) : 0;
  const filledUnits = completedCount + activeCount + cancelledCount;
  const filledPercent = totalCount > 0 ? Math.min(100, Math.round((filledUnits / totalCount) * 100)) : 0;

  // Helper to generate a seamless, fluid gradient transition without sharp borders (انسيابي بدون حد)
  // Palette according to user request:
  // - Completed (انشرح): لون الثيم العادي (Abdo 2026-12-12)
  // - Active / In-progress (جاري): الأزرق (Royal Blue)
  // - Cancelled (يتكنسل): أعمق لون من ثيم البرنامج (Abdo 2026-12-12)
  const getSmoothProgressBarGradient = (
    cCount: number,
    aCount: number,
    xCount: number
  ): string => {
    const total = cCount + aCount + xCount;
    if (total === 0) return 'transparent';

    const cRatio = (cCount / total) * 100;
    const aRatio = (aCount / total) * 100;
    const xRatio = (xCount / total) * 100;

    const green = 'var(--primary)';
    const greenDark = 'var(--primary-hover, var(--primary))';
    const blue = 'var(--primary, #ec4899)';
    const blueDark = 'var(--primary-hover, #db2777)';
    const red = 'var(--primary-deepest)';
    const redDark = 'color-mix(in srgb, var(--primary) 18%, #000000)';

    const segments: { color: string; colorDark: string; pct: number }[] = [];
    if (cRatio > 0) segments.push({ color: green, colorDark: greenDark, pct: cRatio });
    if (aRatio > 0) segments.push({ color: blue, colorDark: blueDark, pct: aRatio });
    if (xRatio > 0) segments.push({ color: red, colorDark: redDark, pct: xRatio });

    if (segments.length === 1) {
      return `linear-gradient(90deg, ${segments[0].color} 0%, ${segments[0].colorDark} 100%)`;
    }

    // Build smooth gradient stops with soft, organic blending zones (انسيابي)
    // to eliminate any sharp cutoff line ("حد") between different states
    const stops: string[] = [];
    let currentPos = 0;
    const blendRadius = 1.2; // sharp boundary so cancelled (deepest) reads clearly

    segments.forEach((seg, idx) => {
      const isFirst = idx === 0;
      const isLast = idx === segments.length - 1;
      const nextPos = currentPos + seg.pct;

      if (isFirst) {
        stops.push(`${seg.color} 0%`);
        const solidEnd = Math.max(0, nextPos - blendRadius);
        stops.push(`${seg.color} ${solidEnd.toFixed(1)}%`);
      } else if (isLast) {
        const solidStart = Math.min(100, currentPos + blendRadius);
        stops.push(`${seg.color} ${solidStart.toFixed(1)}%`);
        stops.push(`${seg.colorDark} 100%`);
      } else {
        const solidStart = Math.min(100, currentPos + blendRadius);
        const solidEnd = Math.max(solidStart, nextPos - blendRadius);
        stops.push(`${seg.color} ${solidStart.toFixed(1)}%`);
        stops.push(`${seg.color} ${solidEnd.toFixed(1)}%`);
      }

      currentPos = nextPos;
    });

    return `linear-gradient(90deg, ${stops.join(', ')})`;
  };

  return (
    <div className="space-y-2.5">
      {/* SECTION 2: PAST PENDING LESSONS (Collapsible by default) */}
      {pendingPastLessons.length > 0 && (
        <div className="bg-primary-soft dark:bg-primary-soft border border-primary-border dark:border-primary-border rounded-xl shadow-2xs overflow-hidden transition-all">
          <button
            type="button"
            onClick={() => setIsPastPendingExpanded(prev => !prev)}
            aria-expanded={isPastPendingExpanded}
            className="w-full px-2.5 py-2 flex items-center justify-between gap-1.5 text-left cursor-pointer hover:bg-primary/5 dark:hover:bg-primary/10 transition-colors"
          >
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="text-[11px] font-black uppercase text-primary dark:text-primary tracking-wider flex items-center gap-1.5 truncate">
                <AlertCircle className="w-3.5 h-3.5 text-primary dark:text-primary shrink-0" />
                <span className="truncate">{t('past_pending_lessons_title')} ({pendingPastLessons.length})</span>
              </span>
              <span className="text-[9px] font-extrabold text-primary dark:text-primary bg-primary/15 dark:bg-primary/20 px-1.5 py-0.5 rounded-md shrink-0">
                {t('timeline_requires_action')}
              </span>
            </div>

            <div className="flex items-center gap-1 text-primary shrink-0">
              {isPastPendingExpanded ? (
                <ChevronUp className="w-3.5 h-3.5" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5" />
              )}
            </div>
          </button>

          <AnimatePresence initial={false}>
            {isPastPendingExpanded && (
              <motion.div
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.18, ease: 'easeInOut' }}
                className="overflow-hidden"
              >
                <div className="px-2 sm:px-2.5 pb-2 pt-0.5 border-t border-primary-border/60 dark:border-primary-border/60">
                  <div className="max-h-60 overflow-y-auto divide-y divide-primary-border/60 dark:divide-primary-border/60 pr-1">
                    {(showAllPastPending ? pendingPastLessons : pendingPastLessons.slice(0, 3)).map((pLesson) => {
                      const pGroup = pLesson.groupId ? groups.find(g => g.id === pLesson.groupId) : undefined;
                      const isPExpanded = isLessonExpanded(pLesson.id, false);

                      if (isPExpanded) {
                        return (
                          <div
                            key={pLesson.id}
                            onClick={() => openLessonControl(pLesson)}
                            onTouchStart={(e) => handleCardTouchStart(e, pLesson.id)}
                            onTouchEnd={(e) => handleCardTouchEnd(e, pLesson.id)}
                            className="p-2 sm:p-2.5 my-1.5 rounded-xl border border-primary-border/80 bg-surface shadow-2xs cursor-pointer space-y-1.5 transition-all hover:border-primary"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-1.5">
                                <span className="text-[9.5px] font-bold text-primary bg-primary/10 px-1.5 py-0.2 rounded border border-primary/20">
                                  {pLesson.date}
                                </span>
                                {pGroup && (
                                  <span className="text-[9.5px] font-bold px-1.5 py-0.2 rounded bg-primary-soft text-primary border border-primary-border/40">
                                    {_t('مجموعة', 'Group', 'Gruppe')}
                                  </span>
                                )}
                              </div>

                              <div className="text-xs font-black font-mono text-primary bg-primary/10 px-2 py-0.5 rounded border border-primary/20 flex items-center gap-1">
                                <span>{pLesson.time}</span>
                              </div>
                            </div>

                            <div className="flex items-center justify-between gap-2">
                              <h4 className="text-xs sm:text-sm font-black text-text-main truncate leading-snug">
                                {pGroup ? pGroup.name : (pLesson.studentName || pLesson.groupName || pLesson.title)}
                              </h4>

                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={(e) => handleQuickCompleteLesson(e, pLesson)}
                                  className="w-7 h-7 rounded-lg bg-primary text-white hover:bg-primary-hover flex items-center justify-center transition-all cursor-pointer active:scale-95 shadow-2xs"
                                  title={_t('تمت الحصة (wiederholen + بدون واجب)', 'Mark Completed (wiederholen + no HW)', 'Erledigt (wiederholen + keine HA)')}
                                  aria-label="Mark completed with wiederholen and no homework"
                                >
                                  <Check className="w-4 h-4 stroke-[2.75]" />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => handleQuickCancelLesson(e, pLesson)}
                                  className="w-7 h-7 rounded-lg bg-surface hover:bg-primary-soft text-text-muted hover:text-primary border border-surface-border hover:border-primary-border flex items-center justify-center transition-all cursor-pointer active:scale-95 shadow-2xs"
                                  title={_t('إلغاء الحصة', 'Cancel Lesson', 'Lektion absagen')}
                                  aria-label="Cancel lesson"
                                >
                                  <X className="w-4 h-4 stroke-[2.75]" />
                                </button>
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setExpandedLessonIds(prev => prev.filter(id => id !== pLesson.id));
                                    setCollapsedLessonIds(prev => prev.includes(pLesson.id) ? prev : [...prev, pLesson.id]);
                                  }}
                                  className="p-1 rounded bg-surface hover:bg-primary-soft text-text-muted hover:text-primary border border-surface-border transition-colors cursor-pointer"
                                  title={_t('طي الكارت', 'Collapse Card', 'Einklappen')}
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            </div>
                          </div>
                        );
                      }

                      return (
                        <div
                          key={pLesson.id}
                          onClick={() => openLessonControl(pLesson)}
                          onTouchStart={(e) => handleCardTouchStart(e, pLesson.id)}
                          onTouchEnd={(e) => handleCardTouchEnd(e, pLesson.id)}
                          className="py-1 flex items-center justify-between gap-1.5 cursor-pointer group transition-colors first:pt-0.5 last:pb-0 hover:bg-primary/5 rounded px-1"
                        >
                          <div className="space-y-0.5 min-w-0">
                            <div className="flex items-center gap-1.5">
                              <span className="text-[9px] font-bold text-primary dark:text-primary bg-primary-soft dark:bg-primary-soft px-1.5 py-0.2 rounded">
                                {pLesson.date}
                              </span>
                              <span className="text-[11px] font-mono font-bold text-primary">
                                {pLesson.time}
                              </span>
                            </div>

                            <h4 className="text-xs font-bold text-text-main group-hover:text-primary dark:group-hover:text-primary truncate leading-snug">
                              {pGroup ? pGroup.name : (pLesson.studentName || pLesson.groupName || pLesson.title)}
                            </h4>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              type="button"
                              onClick={(e) => handleQuickCompleteLesson(e, pLesson)}
                              className="w-7 h-7 rounded-lg bg-primary/15 hover:bg-primary text-primary hover:text-white border border-primary-border flex items-center justify-center transition-all cursor-pointer active:scale-95 shadow-2xs"
                              title={_t('تمت الحصة (wiederholen + بدون واجب)', 'Mark Completed (wiederholen + no HW)', 'Erledigt (wiederholen + keine HA)')}
                              aria-label="Mark completed with wiederholen and no homework"
                            >
                              <Check className="w-4 h-4 stroke-[2.5]" />
                            </button>
                            <button
                              type="button"
                              onClick={(e) => handleQuickCancelLesson(e, pLesson)}
                              className="w-7 h-7 rounded-lg bg-surface/80 hover:bg-primary/15 text-text-muted hover:text-primary border border-primary-border/60 flex items-center justify-center transition-all cursor-pointer active:scale-95 shadow-2xs"
                              title={_t('إلغاء الحصة', 'Cancel Lesson', 'Lektion absagen')}
                              aria-label="Cancel lesson"
                            >
                              <X className="w-4 h-4 stroke-[2.5]" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {pendingPastLessons.length > 3 && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setShowAllPastPending(prev => !prev);
                      }}
                      className="w-full mt-1.5 pt-1.5 border-t border-primary-border/40 dark:border-primary-border/40 text-[10.5px] font-extrabold text-primary dark:text-primary flex items-center justify-center gap-1 hover:underline cursor-pointer transition-colors"
                    >
                      {showAllPastPending ? (
                        <>
                          <span>{_t('إظهار أول 3 حصص فقط', 'Show first 3 lessons only', 'Nur erste 3 Lektionen anzeigen')}</span>
                          <ChevronUp className="w-3.5 h-3.5" />
                        </>
                      ) : (
                        <>
                          <span>
                            {_t(
                              `عرض باقي الحصص (${pendingPastLessons.length - 3} إضافية)`,
                              `Show remaining ${pendingPastLessons.length - 3} lessons`,
                              `Weitere ${pendingPastLessons.length - 3} Lektionen anzeigen`
                            )}
                          </span>
                          <ChevronDown className="w-3.5 h-3.5" />
                        </>
                      )}
                    </button>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      {/* SECTION 1: TODAY'S LESSONS */}
      {totalCount === 0 ? (
        <div className="bg-surface border border-surface-border rounded-xl p-2.5 shadow-2xs space-y-1">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-text-main flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-primary" />
              <span>{t('todays_lessons_title')}</span>
            </span>
            <span className="text-[10px] font-mono text-text-muted/70">
              {now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
            </span>
          </div>
          <p className="text-xs text-text-muted text-center py-1 italic">
            {t('timeline_no_lessons')}
          </p>
        </div>
      ) : (
        <div className="bg-surface border border-surface-border rounded-xl p-2.5 shadow-2xs space-y-1.5">
          {/* Timeline Header */}
          <div className="flex items-center justify-between gap-1.5 sm:gap-2">
            <button type="button" onClick={() => setShowAllToday(prev => !prev)} aria-expanded={showAllToday}
              className="flex items-center gap-1.5 sm:gap-2 min-w-0 cursor-pointer text-left"
              title={hiddenFinishedCount > 0 ? _t(`عرض كل الحصص (${hiddenFinishedCount} مخفية)`, `Show all lessons (${hiddenFinishedCount} hidden)`, `Alle Lektionen anzeigen (${hiddenFinishedCount} ausgeblendet)`) : undefined}>
              <Clock className="w-3.5 h-3.5 text-primary dark:text-primary shrink-0" />
              <h3 className="text-xs font-black uppercase tracking-wider text-slate-800 dark:text-slate-200 truncate">
                {t('todays_lessons_title')}
              </h3>
              {hiddenFinishedCount > 0 && (showAllToday
                ? <ChevronUp className="w-3.5 h-3.5 text-primary shrink-0" />
                : <ChevronDown className="w-3.5 h-3.5 text-primary shrink-0" />)}
              <span 
                className={`text-[11px] font-bold font-mono transition-colors whitespace-nowrap ${
                  progressPercent === 100
                    ? 'text-primary'
                    : 'text-text-muted'
                }`}
                title={
                  cancelledCount > 0
                    ? `${completedCount} ${t('status_completed')} + ${cancelledCount} ${t('status_cancelled')}`
                    : undefined
                }
              >
                {closedCount}/{totalCount} ({progressPercent}%)
              </span>
            </button>

            <div className="flex items-center gap-1.5 shrink-0">
              {progressPercent === 100 && totalCount > 0 && (
                <span className="text-[10px] sm:text-[11px] font-bold text-primary flex items-center gap-1 shrink-0 whitespace-nowrap animate-in fade-in duration-300">
                  <span className="font-bold">✓</span>
                  <span>{_t('اكتمل اليوم', 'Day Completed', 'Tag abgeschlossen')}</span>
                </span>
              )}
              {/* Morning confirm icon (Abdo 2026-12-05): small 36px send icon
                  with the remaining-count badge. It hides itself once every
                  sendable parent is confirmed — same rule as the old bar. */}
              <MorningConfirmButton />
            </div>
          </div>

          {/* Progress Bar Visualizer */}
          <div className="space-y-0.5">
            <div className="w-full bg-slate-100 dark:bg-slate-800/80 h-1.5 rounded-full overflow-hidden flex relative">
              {filledUnits > 0 && (
                <div 
                  className="h-full rounded-full transition-all duration-700 ease-out shadow-xs relative overflow-hidden" 
                  style={{ 
                    width: `${filledPercent}%`,
                    background: getSmoothProgressBarGradient(completedCount, activeCount, cancelledCount)
                  }}
                  title={`${completedCount} ${t('status_completed')}, ${activeCount} ${t('status_in_progress')}, ${cancelledCount} ${t('status_cancelled')}`}
                >
                  {cancelledCount > 0 && filledUnits > 0 && (
                    <div aria-hidden className="absolute inset-y-0 right-0 border-l-2 border-white/70 dark:border-black/50" style={{ width: `${(cancelledCount / filledUnits) * 100}%`, background: 'repeating-linear-gradient(45deg, rgba(255,255,255,0.35) 0 2px, transparent 2px 5px)' }} />
                  )}
                </div>
              )}
            </div>

            {/* Status Count Summary Inline (Compact size) */}
            <div className="flex items-center justify-between text-[9.5px] sm:text-[10px] font-bold px-0.5 pt-0.5">
              {/* Completed (theme colour) */}
              <div 
                className={`flex items-center gap-1 transition-colors ${
                  completedCount > 0
                    ? 'text-primary font-bold'
                    : 'text-text-muted/60 font-medium'
                }`}
              >
                <CheckCircle2 className="w-3 h-3 shrink-0" />
                <span>{completedCount} {t('status_completed')}</span>
              </div>

              {/* In Progress */}
              <div 
                className={`flex items-center gap-1 transition-colors ${
                  activeCount > 0
                    ? 'text-primary dark:text-primary-hover font-bold'
                    : 'text-text-muted/60 font-medium'
                }`}
              >
                <PlayCircle className="w-3 h-3 shrink-0" />
                <span>{activeCount} {t('status_in_progress')}</span>
              </div>

              {/* Upcoming (Neutral) */}
              <div 
                className={`flex items-center gap-1 transition-colors ${
                  upcomingCount > 0
                    ? 'text-slate-600 dark:text-slate-400 font-semibold'
                    : 'text-text-muted/60 font-medium'
                }`}
              >
                <Clock className="w-3 h-3 shrink-0" />
                <span>{upcomingCount} {t('timeline_upcoming')}</span>
              </div>

              {/* Cancelled (deepest theme colour) */}
              <div 
                className={`flex items-center gap-1 transition-colors ${
                  cancelledCount > 0
                    ? 'text-primary-deepest font-bold'
                    : 'text-text-muted/60 font-medium'
                }`}
              >
                <XCircle className="w-3 h-3 shrink-0" />
                <span>{cancelledCount} {t('status_cancelled')}</span>
              </div>
            </div>
          </div>

          {/* Lessons List (Material 3 Compact Agenda Cards) */}
          <div className="space-y-1">
            {visibleLessons.map(({ lesson, state }) => {
              const targetGroup = findTimelineGroup(lesson, groups) || null;
              const groupStudents = targetGroup && students ? liveGroupStudents26(students, targetGroup.id) : [];
              const scheduledStudents = groupStudents.filter(s => !lesson.date || isStudentMatchingLessonWeek(s.scheduleRecurrence, lesson.date));
              const isCompletedState = state === 'completed';
              const isCancelledState = state === 'cancelled';
              const endTime = getLessonEndTime(lesson.time, lesson.durationMinutes);
              const isOnlineLesson = isEffectivelyOnlineLesson(lesson, targetGroup);
              const offlineLocationText = !isOnlineLesson
                ? resolveOfflineLessonDisplayLocation(lesson, targetGroup, t('next_action_offline'))
                : '';
              const validStudentContacts = getValidStudentContactsForLesson(lesson, groups, students);
              const hasValidStudentPhone = validStudentContacts.length > 0;

              const isLiveActive = state === 'active' && !isCompletedState && !isCancelledState;
              const isExpanded = isLessonExpanded(lesson.id, isLiveActive);

              if (isExpanded) {
                const cardStyle = isLiveActive
                  ? 'border-2 border-primary/50 bg-gradient-to-br from-primary/[0.06] via-surface to-primary/[0.02] dark:from-primary/15 dark:to-surface shadow-md shadow-primary/10 ring-1 ring-primary/30'
                  : isCompletedState
                  ? 'border-2 border-primary/35 bg-gradient-to-br from-primary/[0.04] via-surface to-primary/[0.01] dark:from-primary/20 dark:to-surface shadow-xs'
                  : isCancelledState
                  ? 'border-2 border-primary-deepest/35 bg-gradient-to-br from-primary-deepest/[0.04] via-surface to-primary-deepest/[0.01] dark:from-primary-deepest/20 dark:to-surface opacity-90 shadow-xs'
                  : 'border-2 border-primary-border bg-surface hover:border-primary/50 shadow-xs';

                return (
                  <div 
                    key={lesson.id}
                    onClick={() => openLessonControl(lesson)}
                    onTouchStart={(e) => handleCardTouchStart(e, lesson.id)}
                    onTouchEnd={(e) => handleCardTouchEnd(e, lesson.id)}
                    className={`group relative flex flex-col p-3 sm:p-3.5 my-2 rounded-2xl cursor-pointer transition-all hover:shadow-md space-y-2 overflow-hidden ${cardStyle}`}
                  >
                    {/* 1. Header: Time Pill & Status/Session Badges */}
                    <div className="flex flex-wrap items-center justify-between gap-1.5 sm:gap-2 w-full">
                      {/* Time Range, Live/Status Badges & Session count */}
                      <div className="flex items-center gap-1.5 flex-wrap min-w-0">
                        {/* Time Range Pill */}
                        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-lg bg-primary/10 text-primary border border-primary/25 text-xs sm:text-sm font-black font-mono tracking-tight shrink-0 shadow-2xs">
                          <Clock className="w-3.5 h-3.5 text-primary stroke-[2.25]" />
                          <span>{lesson.time} – {endTime || `${lesson.durationMinutes || 60}m`}</span>
                        </div>

                        {/* Clear Online vs Offline Badge */}
                        <span
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] sm:text-[10.5px] font-bold bg-primary-soft text-primary border border-primary-border shrink-0"
                          data-lesson-mode={isOnlineLesson ? 'online' : 'offline'}
                        >
                          {isOnlineLesson ? (
                            <>
                              <Video className="w-3 h-3 text-primary shrink-0 stroke-[2.25]" />
                              <span>{t('next_action_online')}</span>
                            </>
                          ) : (
                            <>
                              <MapPin className="w-3 h-3 text-primary shrink-0 stroke-[2.25]" />
                              <span>{t('next_action_offline')}</span>
                            </>
                          )}
                        </span>

                        {isCompletedState ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-bold bg-primary/10 text-primary border border-primary/30 shrink-0">
                            <CheckCircle2 className="w-3.5 h-3.5 text-primary stroke-[2.5]" />
                            <span>{_t('تمت الحصة ✓', 'Completed ✓', 'Abgeschlossen ✓')}</span>
                          </span>
                        ) : isCancelledState ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-bold bg-primary-deepest/10 text-primary-deepest border border-primary-deepest/30 shrink-0">
                            <XCircle className="w-3.5 h-3.5 text-primary-deepest stroke-[2.5]" />
                            <span>{_t('ملغاة ✕', 'Cancelled ✕', 'Abgesagt ✕')}</span>
                          </span>
                        ) : null}

                        {lesson.totalSessionsInPackage && lesson.totalSessionsInPackage > 1 && !isGroupPerLesson(targetGroup) && (
                          <span className="text-[10px] sm:text-[11px] font-mono font-bold text-primary bg-primary/15 dark:bg-primary/25 px-2 py-0.5 rounded-md border border-primary/20 shrink-0">
                            {_t('حصة', 'Session', 'Std.')} {lesson.sessionNumber}/{lesson.totalSessionsInPackage}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* 2. Group / Student Main Title */}
                    <div className="pt-0.5">
                      <h4 dir="auto" title={targetGroup ? targetGroup.name : (lesson.studentName || lesson.groupName || lesson.title)} className="text-base sm:text-lg font-black text-text-main dark:text-white leading-snug line-clamp-2 break-words text-start">
                        {targetGroup ? targetGroup.name : (lesson.studentName || lesson.groupName || lesson.title)}
                      </h4>
                    </div>

                    {/* 3. Unboxed Metadata Strip (Grade · Location/Mode · Student Count & Names) */}
                    <div className="flex items-center gap-1.5 text-xs text-text-muted dark:text-slate-300 font-medium flex-wrap pt-0.5 border-t border-primary-border/40">
                      {lesson.grade && (
                        <span>{lesson.grade}</span>
                      )}
                      
                      {lesson.grade && <span className="opacity-40 select-none">·</span>}
                      
                      <span className="inline-flex items-center gap-1">
                        {isOnlineLesson ? (
                          <>
                            <Video className="w-3 h-3 text-primary shrink-0 stroke-[2.25]" />
                            <span>{t('next_action_online')}</span>
                          </>
                        ) : (
                          <>
                            <MapPin className="w-3 h-3 text-primary shrink-0 stroke-[2.25]" />
                            <span>{offlineLocationText}</span>
                          </>
                        )}
                      </span>

                      {(scheduledStudents.length > 0 || groupStudents.length > 0) && (
                        <>
                          <span className="opacity-40 select-none">·</span>
                          <span className="inline-flex items-center gap-1">
                            <Users className="w-3 h-3 text-primary shrink-0 stroke-[2.25]" />
                            <span>{scheduledStudents.length > 0 ? scheduledStudents.length : groupStudents.length} {_t('طلاب', 'students', 'Schüler')}</span>
                          </span>
                        </>
                      )}

                      {/* Group student names preview if available */}
                      {groupStudents.length > 0 && (
                        <>
                          <span className="opacity-40 select-none">·</span>
                          <span className="truncate max-w-[220px] text-text-muted/80">
                            ({groupStudents.map(s => s.name.split(' ')[0]).join('، ')})
                          </span>
                        </>
                      )}
                    </div>

                    {/* 4. Notes / Topic Preview if available */}
                    {(lesson.notes || lesson.report?.teacherNotes || lesson.report?.homeworkTitle) && (
                      <div className="text-xs text-text-muted bg-surface/80 dark:bg-slate-900/50 p-2 rounded-xl border border-surface-border/80 flex items-start gap-1.5 line-clamp-2">
                        <span className="font-bold text-primary shrink-0">{_t('ملاحظة:', 'Note:', 'Hinweis:')}</span>
                        <span className="truncate">{lesson.notes || lesson.report?.teacherNotes || lesson.report?.homeworkTitle}</span>
                      </div>
                    )}

                    {/* 6. Bottom Action Controls Bar */}
                    <div className="pt-2 border-t border-primary-border/20 flex items-center justify-end gap-1.5 w-full flex-wrap">
                      {/* Join Online Video Meeting OR Open Google Maps Location Button */}
                      {(() => {
                        const zoomStatus = isOnlineLesson
                          ? resolveCanonicalZoomLinkStatus({
                              group: targetGroup,
                              lesson,
                              groupWeeklySessions
                            })
                          : null;

                        if (isOnlineLesson && zoomStatus?.url) {
                          return (
                            <a
                              href={zoomStatus.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="w-7 h-7 rounded-lg bg-surface hover:bg-primary-soft text-text-muted hover:text-primary border border-surface-border hover:border-primary-border flex items-center justify-center transition-all cursor-pointer active:scale-95 shadow-2xs"
                              title={_t('الانضمام للاجتماع أونلاين', 'Join Online Meeting', 'Online-Meeting beitreten')}
                              aria-label="Join Online Meeting"
                            >
                              <Video className="w-3.5 h-3.5 stroke-[2]" />
                            </a>
                          );
                        }

                        if (isOnlineLesson && zoomStatus?.shouldWarn) {
                          const warnText =
                            zoomStatus.status === 'needs_update'
                              ? _t('رابط Zoom لهذا الموعد يحتاج تحديث من إدارة Zoom', 'This slot’s Zoom link needs an update in Zoom Manager', 'Der Zoom-Link für diesen Termin muss im Zoom-Manager aktualisiert werden')
                              : zoomStatus.status === 'error'
                              ? _t('فشلت مزامنة Zoom لهذا الموعد — أعد المزامنة أولاً', 'Zoom sync failed for this slot — resync first', 'Zoom-Synchronisierung für diesen Termin fehlgeschlagen – zuerst erneut synchronisieren')
                              : _t('رابط Zoom غير متزامن لهذا الموعد — زامن من إدارة Zoom', 'Zoom link not synced for this slot — sync in Zoom Manager', 'Zoom-Link für diesen Termin nicht synchronisiert – im Zoom-Manager synchronisieren');
                          return (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                triggerToast(warnText);
                              }}
                              className={`w-7 h-7 rounded-lg flex items-center justify-center transition-all cursor-pointer active:scale-95 shadow-2xs border ${
                                zoomStatus.status === 'error'
                                  ? 'bg-rose-500/10 border-rose-500/35 text-rose-600 dark:text-rose-400'
                                  : 'bg-amber-500/10 border-amber-500/35 text-amber-600 dark:text-amber-400'
                              }`}
                              title={warnText}
                              aria-label={warnText}
                            >
                              <AlertCircle className="w-3.5 h-3.5 stroke-[2]" />
                            </button>
                          );
                        }

                        if (!isOnlineLesson) {
                          return (
                            <button
                              type="button"
                              onClick={(e) => handleOpenMaps(e, lesson)}
                              className="w-7 h-7 rounded-lg bg-surface hover:bg-primary-soft text-text-muted hover:text-primary border border-surface-border hover:border-primary-border flex items-center justify-center transition-all cursor-pointer active:scale-95 shadow-2xs"
                              title={_t('فتح الخرائط لعنوان البيت / المكان', 'Open Google Maps for Home Address', 'In Google Maps öffnen')}
                              aria-label="Open Location in Google Maps"
                            >
                              <MapPin className="w-3.5 h-3.5 stroke-[2]" />
                            </button>
                          );
                        }

                        return null;
                      })()}

                      {/* Online Lesson: Direct Send Lesson Reminder Button */}
                      {isOnlineLesson && (
                        <button
                          type="button"
                          onClick={(e) => handleOpenLessonReminder(e, lesson)}
                          className="w-7 h-7 rounded-lg bg-surface hover:bg-primary-soft text-text-muted hover:text-primary border border-surface-border hover:border-primary-border flex items-center justify-center transition-all cursor-pointer active:scale-95 shadow-2xs"
                          title={_t('إرسال تذكرة بموعد الحصة', 'Send Lesson Reminder', 'Lektionserinnerung senden')}
                          aria-label="Send Lesson Reminder"
                        >
                          <Send className="w-3.5 h-3.5 stroke-[2]" />
                        </button>
                      )}

                      {/* Call Parent Button */}
                      <button
                        type="button"
                        onClick={(e) => handleOpenCall(e, lesson)}
                        className="w-7 h-7 rounded-lg bg-surface hover:bg-primary-soft text-text-muted hover:text-primary border border-surface-border hover:border-primary-border flex items-center justify-center transition-all cursor-pointer active:scale-95 shadow-2xs"
                        title={_t('اتصال بولي الأمر', 'Call Parent', 'Elternteil anrufen')}
                        aria-label="Call Parent"
                      >
                        <Phone className="w-3.5 h-3.5 stroke-[2]" />
                      </button>

                      {/* WhatsApp Parent / Group Button */}
                      <button
                        type="button"
                        onClick={(e) => handleOpenWhatsApp(e, lesson)}
                        className="w-7 h-7 rounded-lg bg-surface hover:bg-primary-soft text-text-muted hover:text-primary border border-surface-border hover:border-primary-border flex items-center justify-center transition-all cursor-pointer active:scale-95 shadow-2xs"
                        title={
                          getIsMultiStudent(lesson)
                            ? _t('فتح مجموعة الواتساب / اختيار ولي الأمر', 'Open WhatsApp Group / Select Parent', 'WhatsApp-Gruppe / Elternteil auswählen')
                            : _t('إرسال واتساب لولي الأمر', 'Send WhatsApp to Parent', 'WhatsApp an Eltern senden')
                        }
                        aria-label="Open WhatsApp"
                      >
                        <MessageCircle className="w-3.5 h-3.5 stroke-[2]" />
                      </button>

                      {/* Message Student Button (only if student has a valid saved phone number) */}
                      {hasValidStudentPhone && (
                        <button
                          type="button"
                          onClick={(e) => handleOpenStudentWhatsApp(e, lesson)}
                          className="w-7 h-7 rounded-lg bg-surface hover:bg-primary-soft text-text-muted hover:text-primary border border-surface-border hover:border-primary-border flex items-center justify-center transition-all cursor-pointer active:scale-95 shadow-2xs"
                          title={_t('إرسال رسالة للطالب', 'Send Message to Student', 'Nachricht an Schüler senden')}
                          aria-label="Send Message to Student"
                        >
                          <User className="w-3.5 h-3.5 stroke-[2]" />
                        </button>
                      )}

                      {!isCompletedState && !isCancelledState && (
                        <>
                          <button
                            type="button"
                            onClick={(e) => handleQuickCompleteLesson(e, lesson)}
                            className="w-7 h-7 rounded-lg bg-surface hover:bg-primary-soft text-text-muted hover:text-primary border border-surface-border hover:border-primary-border flex items-center justify-center transition-all cursor-pointer active:scale-95 shadow-2xs"
                            title={_t('تمت الحصة (wiederholen + بدون واجب)', 'Mark Completed (wiederholen + no HW)', 'Erledigt (wiederholen + keine HA)')}
                            aria-label="Mark completed with wiederholen and no homework"
                          >
                            <Check className="w-3.5 h-3.5 stroke-[2]" />
                          </button>
                          <button
                            type="button"
                            onClick={(e) => handleQuickCancelLesson(e, lesson)}
                            className="w-7 h-7 rounded-lg bg-surface hover:bg-primary-soft text-text-muted hover:text-primary border border-surface-border hover:border-primary-border flex items-center justify-center transition-all cursor-pointer active:scale-95 shadow-2xs"
                            title={_t('إلغاء الحصة', 'Cancel Lesson', 'Lektion absagen')}
                            aria-label="Cancel lesson"
                          >
                            <X className="w-3.5 h-3.5 stroke-[2]" />
                          </button>
                        </>
                      )}
                      {(isCompletedState || isCancelledState) && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            dismissLessonFromDashboard(lesson.id);
                          }}
                          className="w-7 h-7 rounded-lg bg-surface hover:bg-primary-soft text-text-muted hover:text-primary border border-surface-border hover:border-primary-border flex items-center justify-center transition-all cursor-pointer active:scale-95 shadow-2xs"
                          title={t('dismiss_from_dashboard')}
                          aria-label="Hide from dashboard"
                        >
                          <X className="w-3.5 h-3.5 stroke-[2]" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              }

              return (
                <div 
                  key={lesson.id}
                  data-lesson-mode={isOnlineLesson ? 'online' : 'offline'}
                  onClick={() => openLessonControl(lesson)}
                  onTouchStart={(e) => handleCardTouchStart(e, lesson.id)}
                  onTouchEnd={(e) => handleCardTouchEnd(e, lesson.id)}
                  className={`group relative flex items-center gap-1.5 sm:gap-2 px-2 py-1 rounded-lg border transition-all cursor-pointer ${
                    isCompletedState
                      ? 'bg-slate-50/50 dark:bg-slate-900/30 border-slate-200/50 dark:border-slate-800/50'
                      : isCancelledState
                      ? 'bg-primary-deepest/[0.09] dark:bg-primary-deepest/25 border-primary-deepest/55 opacity-90 hover:opacity-100'
                      : 'bg-white dark:bg-slate-900/70 border-slate-200/70 dark:border-surface-border/70 hover:border-slate-300 dark:hover:border-slate-700 hover:shadow-2xs'
                  }`}
                >
                  {/* 1. Time Column */}
                  <div
                    className="flex flex-col justify-center shrink-0 min-w-[44px] sm:min-w-[46px] text-start tabular-nums select-none p-1 rounded-md"
                  >
                    <span className={`text-[11px] sm:text-xs font-bold tracking-tight leading-none ${
                      isCompletedState 
                        ? 'text-text-muted' 
                        : isCancelledState 
                        ? 'text-primary-deepest line-through' 
                        : state === 'active'
                        ? 'text-primary dark:text-primary-hover font-extrabold'
                        : 'text-primary font-black'
                    }`}>
                      {lesson.time}
                    </span>
                    <span className={`text-[9px] sm:text-[9.5px] font-medium leading-none mt-0.5 flex items-center gap-0.5 ${
                      state === 'active' ? 'text-primary/80 dark:text-primary/80 font-semibold' : 'text-text-muted/70'
                    }`}>
                      <span>{endTime || `${lesson.durationMinutes || 60}m`}</span>
                    </span>
                  </div>

                  {/* Hairline Divider between time & details */}
                  <div className="w-px h-6 bg-slate-200/60 dark:bg-slate-800 shrink-0 self-center" />

                  {/* 2. Compact Main Content (Name + Online badge if online; offline address shows only when expanded) */}
                  <div className="flex-1 min-w-0 py-0.5">
                    <div className="flex items-center justify-between gap-1.5 min-w-0">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {isOnlineLesson && (
                            <span
                              className="inline-flex items-center p-0.5 rounded text-primary shrink-0"
                              data-lesson-mode="online"
                              title={t('next_action_online')}
                              aria-label={t('next_action_online')}
                            >
                              <Video className="w-3.5 h-3.5 shrink-0" />
                            </span>
                          )}
                          <h4 dir="auto" title={targetGroup ? targetGroup.name : (lesson.studentName || lesson.groupName || lesson.title)} className={`text-xs sm:text-[12.5px] font-bold line-clamp-2 break-words text-start leading-tight ${
                            isCompletedState
                              ? 'text-text-muted'
                              : isCancelledState
                              ? 'line-through text-primary-deepest'
                              : state === 'active'
                              ? 'text-slate-950 dark:text-white font-extrabold'
                              : 'text-text-main'
                          }`}>
                            {targetGroup ? targetGroup.name : (lesson.studentName || lesson.groupName || lesson.title)}
                          </h4>
                        </div>
                      </div>

                      {/* Compact Action Buttons & Quiet Status Badge */}
                      <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                        {!isOnlineLesson ? (
                          <button
                            type="button"
                            onClick={(e) => handleOpenMaps(e, lesson)}
                            className="w-6 h-6 rounded-md bg-surface hover:bg-primary-soft text-text-muted hover:text-primary border border-surface-border hover:border-primary-border flex items-center justify-center transition-all cursor-pointer active:scale-95"
                            title={_t('فتح الخرائط لعنوان البيت / المكان', 'Open Google Maps for Home Address', 'In Google Maps öffnen')}
                            aria-label="Open Location in Google Maps"
                          >
                            <MapPin className="w-3 h-3 stroke-[2]" />
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={(e) => handleOpenLessonReminder(e, lesson)}
                            className="w-6 h-6 rounded-md bg-surface hover:bg-primary-soft text-text-muted hover:text-primary border border-surface-border hover:border-primary-border flex items-center justify-center transition-all cursor-pointer active:scale-95"
                            title={_t('إرسال تذكرة بموعد الحصة', 'Send Lesson Reminder', 'Lektionserinnerung senden')}
                            aria-label="Send Lesson Reminder"
                          >
                            <Send className="w-3 h-3 stroke-[2]" />
                          </button>
                        )}

                        <button
                          type="button"
                          onClick={(e) => handleOpenCall(e, lesson)}
                          className="w-6 h-6 rounded-md bg-surface hover:bg-primary-soft text-text-muted hover:text-primary border border-surface-border hover:border-primary-border flex items-center justify-center transition-all cursor-pointer active:scale-95"
                          title={_t('اتصال بولي الأمر', 'Call Parent', 'Elternteil anrufen')}
                          aria-label="Call Parent"
                        >
                          <Phone className="w-3 h-3 stroke-[2]" />
                        </button>

                        <button
                          type="button"
                          onClick={(e) => handleOpenWhatsApp(e, lesson)}
                          className="w-6 h-6 rounded-md bg-surface hover:bg-primary-soft text-text-muted hover:text-primary border border-surface-border hover:border-primary-border flex items-center justify-center transition-all cursor-pointer active:scale-95"
                          title={
                            getIsMultiStudent(lesson)
                              ? _t('فتح مجموعة الواتساب / اختيار ولي الأمر', 'Open WhatsApp Group / Select Parent', 'WhatsApp-Gruppe / Elternteil auswählen')
                              : _t('إرسال واتساب لولي الأمر', 'Send WhatsApp to Parent', 'WhatsApp an Eltern senden')
                          }
                          aria-label="Open WhatsApp"
                        >
                          <MessageCircle className="w-3 h-3 stroke-[2]" />
                        </button>

                        {hasValidStudentPhone && (
                          <button
                            type="button"
                            onClick={(e) => handleOpenStudentWhatsApp(e, lesson)}
                            className="w-6 h-6 rounded-md bg-surface hover:bg-primary-soft text-text-muted hover:text-primary border border-surface-border hover:border-primary-border flex items-center justify-center transition-all cursor-pointer active:scale-95"
                            title={_t('إرسال رسالة للطالب', 'Send Message to Student', 'Nachricht an Schüler senden')}
                            aria-label="Send Message to Student"
                          >
                            <User className="w-3 h-3 stroke-[2]" />
                          </button>
                        )}

                        {isCompletedState && (
                          <CheckCircle2 className="w-3.5 h-3.5 text-primary shrink-0 opacity-80" />
                        )}

                        {isCancelledState && (
                          <span className="text-[9px] sm:text-[9.5px] font-semibold text-primary-deepest shrink-0">
                            ({t('status_cancelled')})
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
      {pendingQuickAction && (
        <div
          data-testid="quick-action-confirm"
          className="fixed inset-0 z-[120] flex items-center justify-center bg-black/50 p-4"
          onClick={(e) => { e.stopPropagation(); setPendingQuickAction(null); }}
        >
          <div
            className="w-full max-w-sm rounded-2xl bg-surface border border-surface-border shadow-xl p-4 space-y-3"
            onClick={(e) => e.stopPropagation()}
          >
            <p className="text-sm font-bold text-text-main">
              {pendingQuickAction.type === 'cancel'
                ? _t('إلغاء هذه الحصة؟', 'Cancel this lesson?', 'Diese Stunde absagen?')
                : _t('إتمام هذه الحصة سريعاً وحفظ تقريرها؟ سيُحفظ الحضور والواجب الحالي فقط — بدون درجات أو ملاحظات.', 'Quick-complete this lesson and save its report? Only the current attendance and homework state will be saved — no grades or notes.', 'Diese Stunde schnell abschließen und den Bericht speichern? Nur Anwesenheit und Hausaufgaben-Status werden gespeichert – keine Noten oder Notizen.')}
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingQuickAction(null)}
                className="px-3 py-2 rounded-lg bg-surface hover:bg-primary-soft text-text-main border border-surface-border text-xs font-bold cursor-pointer"
              >
                {_t('رجوع', 'Back', 'Zurück')}
              </button>
              <button
                type="button"
                onClick={() => {
                  const action = pendingQuickAction;
                  setPendingQuickAction(null);
                  if (action.type === 'cancel') executeQuickCancelLesson(action.lesson);
                  else executeQuickCompleteLesson(action.lesson);
                }}
                className={`px-3 py-2 rounded-lg text-white text-xs font-black cursor-pointer active:scale-95 ${pendingQuickAction.type === 'cancel' ? 'bg-red-600 hover:bg-red-700' : 'bg-primary hover:bg-primary-hover'}`}
              >
                {pendingQuickAction.type === 'cancel'
                  ? _t('أيوه، إلغاء الحصة', 'Yes, cancel lesson', 'Ja, Stunde absagen')
                  : _t('أيوه، إتمام الحصة', 'Yes, complete lesson', 'Ja, Stunde abschließen')}
              </button>
            </div>
          </div>
        </div>
      )}
      {selectedGroupForModal && (
        <React.Suspense fallback={null}>
          <GroupProfileModal
            group={selectedGroupForModal}
            onClose={() => setSelectedGroupForModal(null)}
          />
        </React.Suspense>
      )}
      {reminderModalLesson && (
        <LessonReminderModal
          lesson={reminderModalLesson}
          group={
            reminderModalLesson.groupId
              ? groups.find(g => g.id === reminderModalLesson.groupId) || null
              : null
          }
          onClose={() => setReminderModalLesson(null)}
        />
      )}
      <SelectParentCallModal
        isOpen={selectParentModalData.isOpen}
        onClose={() => setSelectParentModalData({ isOpen: false, title: '', students: [], contactMode: 'parent' })}
        title={selectParentModalData.title}
        students={selectParentModalData.students}
        contactMode={selectParentModalData.contactMode}
        _t={_t}
      />
    </div>
  );
};
