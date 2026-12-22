import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { Group, Student, LessonType, AttendanceStatus, HomeworkStatus, PaymentStatus } from '../types';
import { getDayNumber, getGroupScheduleSlots } from '../utils/scheduleUtils';
import { formatLocalDate, normalizeDateToISO, parseHumanNumber } from '../utils/timeUtils';
import { isDeletedRecord, isLiveActiveRecord } from '../utils/studentGroupGuards';
import { areDuplicateLessons, getGroupCycleInfo, filterSelectableGroups, normalizeTime } from '../utils/lessonUtils';
import { getStudentCyclePricing } from '../utils/paymentUtils';
import { 
  X, Play, Users, User, Clock, Calendar as CalendarIcon, Video, MapPin, 
  CheckCircle2, Sparkles, BookOpen, Award, FileText, Zap, ChevronRight, ArrowLeft
} from 'lucide-react';
import { resolveActiveMeetingLinkForLesson } from '../services/zoomSessionStandardizer';
import { getLessonsForDate } from '../utils/dailyLessonUtils';
import { Lesson } from '../types';

interface StartLessonNowModalProps {
  onClose: () => void;
}

// Review23 round27: variant stored tokens/flags must read as
// canonical here too — archived-variant students were selectable,
// deleted:'false' vanished, variant absent was paid offline, a
// variant completed lesson was reopened, boolean money was due.
const TOK35: Record<string, string> = { 'تم_استلام_الكاش': 'paid', 'money_is_in': 'paid', 'transfer_arrived': 'paid', 'geld_überwiesen': 'paid', 'قبضت_الفلوس': 'paid', 'bill_still_open': 'not_paid', 'ما_دفعوش_لسه': 'not_paid', 'payment_overdue': 'not_paid', 'دفعت_عشره_في_الميه': 'partial', 'دفعت_عشرة_في_المية': 'partial', 'ten_percent_paid': 'partial', 'zehn_prozent_bezahlt': 'partial', 'دفعت_حته_صغيره': 'partial', 'دفعت_حتة_صغيرة': 'partial', 'جزء_صغير_اتدفع': 'partial', 'كانت_حاضره_في_الحصه': 'present', 'كانت_حاضرة_في_الحصة': 'present', 'attended_the_session': 'present', 'حضرت_من_أول_الحصه': 'present', 'حضرت_من_اول_الحصه': 'present', 'ما_حضرتش_السيشن': 'absent', 'حصه_ويبكس': 'online', 'حصة_ويبكس': 'online', 'webex_lesson': 'online', 'per_webex': 'online', 'facebook_live_lesson': 'online', 'حصه_في_المدرسه': 'offline', 'حصة_في_المدرسة': 'offline', 'in_der_schule': 'offline', 'at_school_lesson': 'offline', 'الحصه_اتلغت_من_عندي': 'cancelled', 'الحصة_اتلغت_من_عندي': 'cancelled', 'lesson_got_cancelled': 'cancelled', 'stunde_wurde_abgesagt': 'cancelled', 'الدرس_اتكنسل': 'cancelled', 'الحصه_دي_هديه': 'exempted', 'الحصة_دي_هدية': 'exempted', 'بدون_مقابل_مادي': 'exempted', 'ohne_bezahlung': 'exempted', 'دروس_خصوصيه': 'income', 'دروس_خصوصية': 'income', 'private_lessons_income': 'income', 'nachhilfeeinnahmen': 'income', 'مصاريف_سفر': 'expense', 'travel_expenses': 'expense', 'reisekosten': 'expense', 'مصاريف_علاج': 'expense', 'كل_سبعتاشر_يوم': 'every_17_days', 'every_seventeen_days': 'every_17_days', 'alle_siebzehn_tage': 'every_17_days', 'كل_سبعتاشر_شهر': 'every_17_months', 'every_seventeen_months': 'every_17_months', 'alle_siebzehn_monate': 'every_17_months', 'كل_تمنتاشر_يوم': 'every_18_days', 'every_eighteen_days': 'every_18_days', 'alle_achtzehn_tage': 'every_18_days', 'كل_سبعين_يوم': 'every_70_days', 'every_seventy_days': 'every_70_days', 'alle_siebzig_tage': 'every_70_days', /* R57 lessons */ 'money_arrived': 'paid', 'payment_went_through': 'paid', 'تمت_عملية_الدفع': 'paid', 'تمت_عمليه_الدفع': 'paid', 'transfer_completed': 'paid', 'التحويل_تم': 'paid', 'استلمت_كاش': 'paid', 'geld_ist_da': 'paid', 'الفلوس_جت': 'paid', 'payment_still_outstanding': 'not_paid', 'لسه_ما_دفعوش': 'not_paid', 'awaiting_transfer': 'not_paid', 'invoice_unpaid': 'not_paid', 'الفاتورة_غير_مدفوعة': 'not_paid', 'الفاتوره_غير_مدفوعه': 'not_paid', 'no_payment_yet': 'not_paid', 'لسه_مفيش_دفع': 'not_paid', 'paid_a_fifth': 'partial', 'دفعت_الخمس': 'partial', 'twenty_percent_paid': 'partial', 'zwanzig_prozent_bezahlt': 'partial', 'دفعت_حتة_منها': 'partial', 'دفعت_حته_منها': 'partial', 'دفع_جزئي_من_المبلغ': 'partial', 'was_in_the_session': 'present', 'كانت_في_السيشن': 'present', 'حضرت_السيشن': 'present', 'joined_the_session': 'present', 'war_in_der_stunde': 'present', 'دخلت_الحصة': 'present', 'دخلت_الحصه': 'present', 'ما_ظهرتش': 'absent', 'غابت_عن_السيشن': 'absent', 'ما_دخلتش_الحصة': 'absent', 'ما_دخلتش_الحصه': 'absent', 'signal_lesson': 'online', 'حصة_سيجنال': 'online', 'حصه_سيجنال': 'online', 'per_signal': 'online', 'حصة_سكايب': 'online', 'حصه_سكايب': 'online', 'per_skype': 'online', 'حصة_أونلاين_على_زووم': 'online', 'حصه_أونلاين_علي_زووم': 'online', 'حصه_اونلاين_علي_زووم': 'online', 'حصة_في_السنتر': 'offline', 'حصه_في_السنتر': 'offline', 'vor_ort_stunde': 'offline', 'حضوري_في_السنتر': 'offline', 'im_zentrum': 'offline', 'حصة_في_المركز': 'offline', 'حصه_في_المركز': 'offline', 'الدرس_اتلغى_النهاردة': 'cancelled', 'الدرس_اتلغي_النهارده': 'cancelled', 'session_was_cancelled': 'cancelled', 'اتكنسلت_الحصة': 'cancelled', 'اتكنسلت_الحصه': 'cancelled', 'unterricht_fällt_aus': 'cancelled', 'no_charge_for_this_lesson': 'exempted', 'الحصة_دي_من_غير_حساب': 'exempted', 'الحصه_دي_من_غير_حساب': 'exempted', 'without_payment': 'exempted', 'بدون_دفع': 'exempted', 'gratis_stunde': 'exempted', 'كل_أربعتاشر_يوم': 'every_14_days', 'كل_اربعتاشر_يوم': 'every_14_days', 'every_fourteen_days': 'every_14_days', 'alle_vierzehn_tage': 'every_14_days', 'كل_أربعتاشر_شهر': 'every_14_months', 'كل_اربعتاشر_شهر': 'every_14_months', 'every_fourteen_months': 'every_14_months', 'alle_vierzehn_monate': 'every_14_months', 'كل_ستاشر_يوم': 'every_16_days', 'every_sixteen_days': 'every_16_days', 'alle_sechzehn_tage': 'every_16_days', 'كل_ستين_يوم': 'every_60_days', 'every_sixty_days': 'every_60_days', 'alle_sechzig_tage': 'every_60_days', 'بيع_مذكرات': 'income', 'notes_sales': 'income', 'skriptverkauf': 'income', 'side_income': 'income', 'دخل_جانبي': 'income', 'صيانة_لابتوب': 'expense', 'صيانه_لابتوب': 'expense', 'laptop_repair': 'expense', 'laptopreparatur': 'expense', 'مصاريف_أكل': 'expense', 'مصاريف_اكل': 'expense', /* R56 lessons */ 'amount_received_in_full': 'paid', 'تم_استلام_المبلغ_كاملا': 'paid', 'received_the_money': 'paid', 'وصلني_المبلغ': 'paid', 'payment_confirmed': 'paid', 'تم_تأكيد_الدفع': 'paid', 'zahlung_bestätigt': 'paid', 'payment_not_yet_received': 'not_paid', 'لسه_الفلوس_ما_وصلتش': 'not_paid', 'still_waiting_for_payment': 'not_paid', 'مستني_الدفع': 'not_paid', 'amount_still_pending': 'not_paid', 'المبلغ_لسه_معلق': 'not_paid', 'paid_a_third': 'partial', 'دفعت_التلت': 'partial', 'paid_one_third': 'partial', 'fifty_percent_paid': 'partial', 'fünfzig_prozent_bezahlt': 'partial', 'دفعت_شوية_منها': 'partial', 'دفعت_شويه_منها': 'partial', 'paid_a_little_of_it': 'partial', 'showed_up_for_class': 'present', 'حضرت_الحصة_كلها': 'present', 'حضرت_الحصه_كلها': 'present', 'كانت_موجودة_في_الحصة': 'present', 'كانت_موجوده_في_الحصه': 'present', 'attended_fully': 'present', 'غابت_عن_الحصة': 'absent', 'غابت_عن_الحصه': 'absent', 'war_abwesend': 'absent', 'ما_جتش_الحصة': 'absent', 'ما_جتش_الحصه': 'absent', 'skipped_the_lesson': 'absent', 'telegram_lesson': 'online', 'حصة_تيليجرام': 'online', 'حصه_تيليجرام': 'online', 'per_telegram': 'online', 'teams_lesson': 'online', 'حصة_تيمز': 'online', 'حصه_تيمز': 'online', 'google_meet_lesson': 'online', 'حصة_وجها_لوجه': 'offline', 'حصه_وجها_لوجه': 'offline', 'vor_ort_unterricht': 'offline', 'lesson_dropped': 'cancelled', 'اتلغت_حصة_النهاردة': 'cancelled', 'اتلغت_حصه_النهارده': 'cancelled', 'unterricht_abgesagt': 'cancelled', 'الحصة_اتكنسلت': 'cancelled', 'الحصه_اتكنسلت': 'cancelled', 'من_غير_مقابل': 'exempted', 'بدون_رسوم': 'exempted', 'مجانا_بالكامل': 'exempted', 'كل_تلاتاشر_يوم': 'every_13_days', 'every_thirteen_days': 'every_13_days', 'alle_dreizehn_tage': 'every_13_days', 'كل_تلاتاشر_شهر': 'every_13_months', 'every_thirteen_months': 'every_13_months', 'alle_dreizehn_monate': 'every_13_months', 'كل_خمستاشر_يوم': 'every_15_days', 'every_fifteen_days': 'every_15_days', 'alle_fünfzehn_tage': 'every_15_days', 'كل_خمسين_يوم': 'every_50_days', 'every_fifty_days': 'every_50_days', 'alle_fünfzig_tage': 'every_50_days', 'extra_income': 'income', 'بيع_كتب': 'income', 'book_sales': 'income', 'buchverkauf': 'income', 'household_expenses': 'expense', 'haushaltskosten': 'expense', 'تصليح_موبايل': 'expense', 'phone_repair': 'expense', 'handyreparatur': 'expense', /* R55 lessons */ 'zahlung_erledigt': 'paid', 'دفعته_خلاص': 'paid', 'paid_successfully': 'paid', 'erfolgreich_bezahlt': 'paid', 'betrag_eingezahlt': 'paid', 'cash_deposited': 'paid', 'أودعت_المبلغ': 'paid', 'اودعت_المبلغ': 'paid', 'balance_still_due': 'not_paid', 'عليها_مبلغ_لسه': 'not_paid', 'outstanding_balance': 'not_paid', 'لسه_ما_خلصش_الحساب': 'not_paid', 'rechnung_noch_offen': 'not_paid', 'المديونيه_لسه_قائمه': 'not_paid', 'المديونية_لسه_قائمة': 'not_paid', 'paid_two_thirds': 'partial', 'zwei_drittel_bezahlt': 'partial', 'دفعت_الربع': 'partial', 'quarter_paid': 'partial', 'ein_viertel_bezahlt': 'partial', 'دفعت_معظمها': 'partial', 'most_of_it_paid': 'partial', 'entered_the_lesson': 'present', 'war_im_unterricht': 'present', 'حضرت_الدرس': 'present', 'attended_the_class': 'present', 'am_unterricht_teilgenommen': 'present', 'nicht_teilgenommen': 'absent', 'ما_حضرتش_الدرس': 'absent', 'missed_the_lesson': 'absent', 'stunde_verpasst': 'absent', 'whatsapp_call_lesson': 'online', 'discord_lesson': 'online', 'حصه_ديسكورد': 'online', 'حصة_ديسكورد': 'online', 'meet_unterricht': 'online', 'حصه_واتساب': 'online', 'حصة_واتساب': 'online', 'per_whatsapp': 'online', 'الحصه_مش_هتتعمل': 'cancelled', 'الحصة_مش_هتتعمل': 'cancelled', 'lesson_will_not_take_place': 'cancelled', 'stunde_entfällt': 'cancelled', 'الدرس_مش_هيتعمل': 'cancelled', 'no_lesson_this_week': 'cancelled', 'مفيش_درس_الأسبوع_ده': 'cancelled', 'أول_حصه_مجانا': 'exempted', 'أول_حصة_مجانا': 'exempted', 'first_lesson_free': 'exempted', 'erste_stunde_gratis': 'exempted', 'حصه_تعارف_مجانيه': 'exempted', 'حصة_تعارف_مجانية': 'exempted', 'intro_lesson_free': 'exempted', 'كل_حداشر_يوم': 'every_11_days', 'every_eleven_days': 'every_11_days', 'alle_elf_tage': 'every_11_days', 'كل_حداشر_شهر': 'every_11_months', 'every_eleven_months': 'every_11_months', 'alle_elf_monate': 'every_11_months', 'كل_اتناشر_شهر': 'every_12_months', 'every_twelve_months': 'every_12_months', 'alle_zwölf_monate': 'every_12_months', 'كل_أربعين_يوم': 'every_40_days', 'كل_اربعين_يوم': 'every_40_days', 'every_forty_days': 'every_40_days', 'alle_vierzig_tage': 'every_40_days', 'هديه_ماليه': 'income', 'هدية_مالية': 'income', 'cash_gift': 'income', 'geldgeschenk': 'income', 'مكافأه_ماليه': 'income', 'مكافأة_مالية': 'income', 'اشتراك_جيم': 'expense', 'gym_membership': 'expense', 'مصاريف_عربيه': 'expense', 'مصاريف_عربية': 'expense', 'car_expenses': 'expense', 'autokosten': 'expense', /* R54 lessons */ 'مدفوع': 'paid', 'معلق': 'pending', 'جزئي': 'partial', 'معفي': 'exempted', 'معفى': 'exempted', 'إعفاء': 'exemption', 'غير مدفوع': 'not_paid', 'مكتملة': 'completed', 'مكتمل': 'completed', 'ملغاة': 'cancelled', 'ملغية': 'cancelled', 'مجدولة': 'scheduled', 'جارية': 'in_progress', 'حاضر': 'present', 'غائب': 'absent', 'متأخر': 'late', 'أونلاين': 'online', 'اونلاين': 'online', 'حضوري': 'offline', 'محذوف': 'deleted', 'مؤرشف': 'archived', 'مصروف': 'expense', 'مصروفات': 'expense', 'دخل': 'income', 'تحويل': 'transfer', 'نقدي': 'cash', 'كاش': 'cash', 'بنك': 'bank', 'محفظة': 'wallet', 'استثمار': 'investment', 'شهري': 'monthly', 'أسبوعي': 'weekly', 'سنوي': 'yearly', 'يومي': 'daily', 'باقة': 'package', 'بالحصة': 'per_lesson', 'مدفوعة': 'paid', 'تم_الدفع': 'paid', 'غير_مدفوع': 'not_paid', 'معفية': 'exempted', 'اعفاء': 'exemption', 'جزئيا': 'partial', 'قيد_الانتظار': 'pending', 'مقدم': 'advance_payment', 'تمت': 'completed', 'ملغي': 'cancelled', 'مجدول': 'scheduled', 'قيد_التنفيذ': 'in_progress', 'جاري': 'in_progress', 'حاضرة': 'present', 'غائبة': 'absent', 'متأخرة': 'late', 'حضور': 'present', 'غياب': 'absent', 'نشط': 'active', 'نشطة': 'active', 'بدون': 'none', canceled: 'cancelled', 'مدفوعه': 'paid', 'المدفوع': 'paid', 'paid_off': 'paid', 'معفاه': 'exempted', 'المعفي': 'exempted', 'waived': 'exempted', 'unpaid': 'not_paid', 'غير_مدفوعة': 'not_paid', 'غير_مدفوعه': 'not_paid', 'لم_يدفع': 'not_paid', 'جزئياً': 'partial', 'جزئيه': 'partial', 'ملغاه': 'cancelled', 'الملغاة': 'cancelled', 'اتلغت': 'cancelled', 'مكتمله': 'completed', 'انتهت': 'completed', 'منتهية': 'completed', 'خلصت': 'completed', 'finished': 'completed', 'غايب': 'absent', 'غايبة': 'absent', 'الغائب': 'absent', 'متاخر': 'late', 'متاخرة': 'late', 'حاضره': 'present', 'حضوريه': 'offline', 'وجها_لوجه': 'offline', 'in_person': 'offline', 'onsite': 'offline', 'face_to_face': 'offline', 'حضور_شخصي': 'offline', 'عن_بعد': 'online', 'remote': 'online', 'virtual': 'online', 'نعم': 'yes', 'لا': 'no', 'ايوه': 'yes', 'أيوه': 'yes', 'مجدوله': 'scheduled', 'جاريه': 'in_progress', 'نشطه': 'active', 'مؤرشفه': 'archived', 'محذوفه': 'deleted', 'مسددة': 'paid', 'مسدد': 'paid', 'مسدده': 'paid', 'المسددة': 'paid', 'المسدد': 'paid', 'خالصة': 'paid', 'خالص': 'paid', 'خالصه': 'paid', 'سدد': 'paid', 'تم_السداد': 'paid', settled: 'paid', cleared: 'paid', paid_in_full: 'paid', 'غير_مسددة': 'not_paid', 'غير_مسدد': 'not_paid', 'غير_مسدده': 'not_paid', 'مش_مسدد': 'not_paid', unsettled: 'not_paid', 'مجاناً': 'exempted', 'مجانا': 'exempted', 'مجاني': 'exempted', 'مجانية': 'exempted', 'مجانيه': 'exempted', 'بدون_مقابل': 'exempted', 'بلا_مقابل': 'exempted', free: 'exempted', complimentary: 'exempted', 'معفاة': 'exempted', 'بعذر': 'absent', 'معذور': 'absent', 'معذورة': 'absent', 'معذوره': 'absent', 'غياب_بعذر': 'absent', 'غائب_بعذر': 'absent', 'غائبة_بعذر': 'absent', 'غايب_بعذر': 'absent', 'بدون_عذر': 'absent', 'غير_معذور': 'absent', excused: 'absent', unexcused: 'absent', 'اعتذر': 'absent', 'اعتذار': 'absent', 'مكالمة': 'online', 'مكالمه': 'online', 'فيديو': 'online', 'مكالمة_فيديو': 'online', 'زوم': 'online', zoom: 'online', video: 'online', video_call: 'online', 'حضورية': 'offline', 'جزئية': 'partial', 'مؤرشفة': 'archived', 'محذوفة': 'deleted', 'إلغاء': 'cancelled', 'الغاء': 'cancelled', 'ألغيت': 'cancelled', 'الغيت': 'cancelled', 'منجزة': 'completed', 'منجزه': 'completed', 'أنجزت': 'completed', 'انجزت': 'completed', 'دفعها': 'paid', 'دفعت': 'paid', 'مدفوعاً': 'paid', 'مدفوعا': 'paid', 'سددت': 'paid', 'سددها': 'paid', 'paid_up': 'paid', 'لم_يتم_الدفع': 'not_paid', 'بانتظار_الدفع': 'not_paid', 'مستحق': 'not_paid', 'مستحقة': 'not_paid', 'مستحقه': 'not_paid', 'آجل': 'not_paid', 'اجل': 'not_paid', 'بالآجل': 'not_paid', 'نصف_مدفوع': 'partial', 'مدفوع_جزئياً': 'partial', 'مدفوع_جزئيا': 'partial', 'دفع_جزئي': 'partial', 'half_paid': 'partial', 'partly_paid': 'partial', 'عربون': 'advance_payment', 'دفعة_مقدمة': 'advance_payment', 'دفعه_مقدمه': 'advance_payment', 'مقدماً': 'advance_payment', 'مقدما': 'advance_payment', 'deposit': 'advance_payment', 'حضر': 'present', 'حضرت': 'present', 'موجود': 'present', 'موجودة': 'present', 'موجوده': 'present', 'غاب': 'absent', 'غابت': 'absent', 'لم_يحضر': 'absent', 'لم_تحضر': 'absent', 'غير_حاضر': 'absent', 'مش_حاضر': 'absent', 'ما_حضرش': 'absent', 'محضرش': 'absent', 'no_show': 'absent', 'تأخر': 'late', 'تاخر': 'late', 'تأخرت': 'late', 'وصل_متأخر': 'late', 'حاضر_متأخر': 'late', 'اون_لاين': 'online', 'أون_لاين': 'online', 'إنترنت': 'online', 'انترنت': 'online', 'internet': 'online', 'بالزوم': 'online', 'google_meet': 'online', 'جوجل_ميت': 'online', 'وجهاً_لوجه': 'offline', 'بالحضور': 'offline', 'شخصياً': 'offline', 'شخصيا': 'offline', 'حضور_فعلي': 'offline', 'اكتملت': 'completed', 'اكتمل': 'completed', 'تمت_الحصة': 'completed', 'خلصت_الحصة': 'completed', 'done': 'completed', 'ended': 'completed', 'تم_الإلغاء': 'cancelled', 'تم_الالغاء': 'cancelled', 'ألغيت_الحصة': 'cancelled', 'الغيت_الحصة': 'cancelled', 'اتحذفت': 'deleted', 'انحذفت': 'deleted', 'حذفت': 'deleted', 'أرشفت': 'archived', 'ارشفت': 'archived', 'في_الأرشيف': 'archived', 'قادمة': 'scheduled', 'قادمه': 'scheduled', 'مقررة': 'scheduled', 'مقرره': 'scheduled', 'upcoming': 'scheduled', 'قيد_التحصيل': 'pending', 'بانتظار': 'pending', 'بدأت': 'in_progress', 'بدات': 'in_progress', 'شغالة': 'in_progress', 'شغاله': 'in_progress', 'started': 'in_progress', 'ongoing': 'in_progress', 'كل_حصة': 'per_lesson', 'بالجلسة': 'per_lesson', 'شهرياً': 'monthly', 'شهريا': 'monthly', 'أسبوعياً': 'weekly', 'اسبوعيا': 'weekly', 'سنوياً': 'yearly', 'يومياً': 'daily', 'تم_التحصيل': 'paid', 'محصلة': 'paid', 'محصل': 'paid', 'قبضت': 'paid', 'تم_القبض': 'paid', 'مدفوع_بالكامل': 'paid', 'دفع_بالكامل': 'paid', 'سدد_بالكامل': 'paid', 'تم_استلام_المبلغ': 'paid', 'المدفوعة': 'paid', 'fully_paid': 'paid', 'payment_received': 'paid', 'prepaid': 'paid', 'مدفوع_مقدماً': 'paid', 'مش_دافع': 'not_paid', 'ما_دفعش': 'not_paid', 'مادفعش': 'not_paid', 'لم_يسدد': 'not_paid', 'ما_سددش': 'not_paid', 'مديون': 'not_paid', 'مديونة': 'not_paid', 'عليه_فلوس': 'not_paid', 'مش_مدفوعة': 'not_paid', 'متأخر_في_الدفع': 'not_paid', 'outstanding': 'not_paid', 'overdue': 'not_paid', 'معفيه': 'exempted', 'إعفاء_كامل': 'exempted', 'اعفاء_كامل': 'exempted', 'خصم_كامل': 'exempted', 'free_of_charge': 'exempted', 'no_charge': 'exempted', 'بدون_فلوس': 'exempted', 'من_غير_فلوس': 'exempted', 'على_حسابي': 'exempted', 'دفع_جزء': 'partial', 'جزء_مدفوع': 'partial', 'دفعة_جزئية': 'partial', 'سدد_جزء': 'partial', 'نص_المبلغ': 'partial', 'part_paid': 'partial', 'partially': 'partial', 'دفعة_أولى': 'advance_payment', 'دفعة_اولى': 'advance_payment', 'قسط_مقدم': 'advance_payment', 'مقدم_الحجز': 'advance_payment', 'رصيد_مقدم': 'advance_payment', 'تحت_الحساب': 'advance_payment', 'advance': 'advance_payment', 'دخل_الحصة': 'present', 'دخلت': 'present', 'انضم': 'present', 'انضمت': 'present', 'حضر_الحصة': 'present', 'joined': 'present', 'attended': 'present', 'ماجاش': 'absent', 'ما_جاش': 'absent', 'مجاش': 'absent', 'ما_حضرتش': 'absent', 'تغيب': 'absent', 'تغيبت': 'absent', 'متغيب': 'absent', 'متغيبة': 'absent', 'فاتته_الحصة': 'absent', 'فاتتها_الحصة': 'absent', 'مريض': 'absent', 'مريضة': 'absent', 'عيان': 'absent', 'عيانة': 'absent', 'sick': 'absent', 'جه_متأخر': 'late', 'جت_متأخرة': 'late', 'دخل_متأخر': 'late', 'دخلت_متأخرة': 'late', 'arrived_late': 'late', 'على_الزوم': 'online', 'عن_طريق_الزوم': 'online', 'عبر_الإنترنت': 'online', 'teams': 'online', 'microsoft_teams': 'online', 'تيمز': 'online', 'skype': 'online', 'سكايب': 'online', 'مكالمة_صوتية': 'online', 'هاتفي': 'online', 'في_السنتر': 'offline', 'بالسنتر': 'offline', 'سنتر': 'offline', 'حضور_في_السنتر': 'offline', 'in_centre': 'offline', 'لغيت': 'cancelled', 'لغيتها': 'cancelled', 'ألغيتها': 'cancelled', 'اتكنسلت': 'cancelled', 'كنسلت': 'cancelled', 'ملغيه': 'cancelled', 'الملغية': 'cancelled', 'تم_إلغاؤها': 'cancelled', 'تم_الغاؤها': 'cancelled', 'اتلغت_الحصة': 'cancelled', 'خلصنا': 'completed', 'خلصنا_الحصة': 'completed', 'الحصة_خلصت': 'completed', 'منتهيه': 'completed', 'المنتهية': 'completed', 'taught': 'completed', 'محجوزة': 'scheduled', 'محددة': 'scheduled', 'مخططة': 'scheduled', 'booked': 'scheduled', 'planned': 'scheduled', 'بدأنا': 'in_progress', 'شغالين': 'in_progress', 'في_الحصة': 'in_progress', 'live': 'in_progress', 'إيرادات': 'income', 'مدخول': 'income', 'مقبوضات': 'income', 'إيداع': 'income', 'ايداع': 'income', 'راتب': 'income', 'مرتب': 'income', 'نفقات': 'expense', 'سحب': 'expense', 'withdrawal': 'expense', 'حوالة': 'transfer', 'تحويل_بنكي': 'transfer', 'ربع_سنوي': 'quarterly', 'نصف_سنوي': 'semiannual', 'half_yearly': 'semiannual', 'كل_أسبوعين': 'biweekly', 'كل_اسبوعين': 'biweekly', 'كل_شهرين': 'every_2_months', 'مرتين_شهريا': 'semimonthly', 'مرتين_في_الشهر': 'semimonthly', 'twice_monthly': 'semimonthly', 'المسدده': 'paid', 'الملغاه': 'cancelled', 'غائبه': 'absent', 'متأخره': 'late', 'مكالمه_فيديو': 'online', 'غائبه_بعذر': 'absent', 'تمت_الحصه': 'completed', 'خلصت_الحصه': 'completed', 'ألغيت_الحصه': 'cancelled', 'الغيت_الحصه': 'cancelled', 'كل_حصه': 'per_lesson', 'بالجلسه': 'per_lesson', 'باقه': 'package', 'محفظه': 'wallet', 'تسويه': 'adjustment', 'أسبوعيا': 'weekly', 'سنويا': 'yearly', 'يوميا': 'daily', 'محصله': 'paid', 'المدفوعه': 'paid', 'مدفوع_مقدما': 'paid', 'مديونه': 'not_paid', 'مش_مدفوعه': 'not_paid', 'علي_حسابي': 'exempted', 'دفعه_جزئيه': 'partial', 'دفعه_أولي': 'advance_payment', 'دفعه_اولي': 'advance_payment', 'دخل_الحصه': 'present', 'حضر_الحصه': 'present', 'متغيبه': 'absent', 'فاتته_الحصه': 'absent', 'فاتتها_الحصه': 'absent', 'مريضه': 'absent', 'عيانه': 'absent', 'جت_متأخره': 'late', 'دخلت_متأخره': 'late', 'علي_الزوم': 'online', 'مكالمه_صوتيه': 'online', 'الملغيه': 'cancelled', 'اتلغت_الحصه': 'cancelled', 'خلصنا_الحصه': 'completed', 'الحصه_خلصت': 'completed', 'المنتهيه': 'completed', 'محجوزه': 'scheduled', 'محدده': 'scheduled', 'مخططه': 'scheduled', 'في_الحصه': 'in_progress', 'حواله': 'transfer', 'بالحصه': 'per_lesson', 'غايبه': 'absent', 'متاخره': 'late', 'bezahlt': 'paid', 'vorausbezahlt': 'paid', 'unbezahlt': 'not_paid', 'nicht_bezahlt': 'not_paid', 'offen': 'not_paid', 'fällig': 'not_paid', 'faellig': 'not_paid', 'befreit': 'exempted', 'kostenlos': 'exempted', 'gratis': 'exempted', 'teilzahlung': 'partial', 'teilweise_bezahlt': 'partial', 'anzahlung': 'advance_payment', 'abgesagt': 'cancelled', 'ausgefallen': 'cancelled', 'stattgefunden': 'completed', 'abgeschlossen': 'completed', 'geplant': 'scheduled', 'anwesend': 'present', 'abwesend': 'absent', 'krank': 'absent', 'entschuldigt': 'absent', 'verspätet': 'late', 'präsenz': 'offline', 'praesenz': 'offline', 'المكتمله': 'completed', 'الحاضر': 'present', 'الحاضره': 'present', 'الغائبه': 'absent', 'المتأخر': 'late', 'المعلق': 'pending', 'المؤرشف': 'archived', 'المحذوف': 'deleted', 'النشط': 'active', 'المجدوله': 'scheduled', 'الجاريه': 'in_progress', 'الجزئي': 'partial', 'مدفوعين': 'paid', 'مسددين': 'paid', 'حاضرين': 'present', 'غائبين': 'absent', 'مكتملين': 'completed', 'ملغيين': 'cancelled', 'معفيين': 'exempted', 'متأخرين': 'late', 'استلمت': 'paid', 'وصلني': 'paid', 'تم_الاستلام': 'paid', 'وصل_المبلغ': 'paid', 'دفع_كامل': 'paid', 'سداد_كامل': 'paid', 'تم_الدفع_بنجاح': 'paid', 'خدت_الفلوس': 'paid', 'لسه_ما_دفعش': 'not_paid', 'لسا_مدفعش': 'not_paid', 'باقي_عليه': 'not_paid', 'عليه_مبلغ': 'not_paid', 'دفع_النص': 'partial', 'دفعت_النص': 'partial', 'دفع_نصف_المبلغ': 'partial', 'مجامله': 'exempted', 'إيراد': 'income', 'ايراد': 'income', 'أرباح': 'income', 'ارباح': 'income', 'einnahmen': 'income', 'einnahme': 'income', 'مصاريف': 'expense', 'خساره': 'expense', 'ausgaben': 'expense', 'ausgabe': 'expense', 'überweisung': 'transfer', 'ueberweisung': 'transfer', 'bar': 'cash', 'كل_شهر': 'monthly', 'كل_أسبوع': 'weekly', 'كل_اسبوع': 'weekly', 'كل_يوم': 'daily', 'كل_سنه': 'yearly', 'نصف_شهري': 'semimonthly', 'fortnightly': 'biweekly', 'every_two_weeks': 'biweekly', 'täglich': 'daily', 'wöchentlich': 'weekly', 'monatlich': 'monthly', 'jährlich': 'yearly', 'vierteljährlich': 'quarterly', 'halbjährlich': 'semiannual', 'مؤجله': 'scheduled', 'مؤجل': 'scheduled', 'المؤجله': 'scheduled', 'اتأجلت': 'scheduled', 'تأجيل': 'scheduled', postponed: 'scheduled', rescheduled: 'scheduled', deferred: 'scheduled', verschoben: 'scheduled', verlegt: 'scheduled', held: 'completed', conducted: 'completed', delivered: 'completed', gehalten: 'completed', 'durchgeführt': 'completed', paid_in_cash: 'paid', cash_paid: 'paid', received: 'paid', collected: 'paid', settled_up: 'paid', erhalten: 'paid', eingegangen: 'paid', partially_paid: 'partial', comped: 'exempted', in_arrears: 'not_paid', balance_due: 'not_paid', amount_due: 'not_paid', 'überfällig': 'not_paid', ueberfaellig: 'not_paid', ausstehend: 'not_paid', payment_pending: 'pending', tardy: 'late', on_time: 'present', 'pünktlich': 'present', puenktlich: 'present', absentee: 'absent', unentschuldigt: 'absent', fehlend: 'absent', distance_learning: 'online', e_learning: 'online', webinar: 'online', on_campus: 'offline', at_center: 'offline', at_centre: 'offline', classroom: 'offline', 'في_الفصل': 'offline', 'بالمدرسه': 'offline', salary: 'income', bonus: 'income', 'مكافأه': 'income', 'استرداد': 'income', rent: 'expense', 'إيجار': 'expense', 'ايجار': 'expense', 'فواتير': 'expense', 'مواصلات': 'expense', every_month: 'monthly', every_week: 'weekly', every_day: 'daily', every_year: 'yearly', alle_zwei_wochen: 'biweekly', zweimal_monatlich: 'semimonthly', '14_tägig': 'biweekly', 'كل_يومين': 'every_2_days', 'مرتين_في_الأسبوع': 'twice_weekly', 'مرتين_في_الاسبوع': 'twice_weekly', 'مرتين_أسبوعيا': 'twice_weekly', 'مرتين_اسبوعيا': 'twice_weekly', twice_a_week: 'twice_weekly', cancelled_by_student: 'cancelled', cancelled_by_teacher: 'cancelled', cancelled_by_parent: 'cancelled', canceled_by_student: 'cancelled', canceled_by_teacher: 'cancelled', canceled_by_parent: 'cancelled', in_session: 'in_progress', left_early: 'present', 'مشي_بدري': 'present', 'حضر_نص_الحصه': 'present', partial_attendance: 'present', refunded: 'not_paid', void: 'not_paid', voided: 'not_paid', 'تم_الاسترداد': 'not_paid', charged: 'not_paid', invoiced: 'not_paid', billed: 'not_paid', to_be_paid: 'not_paid', yet_to_pay: 'not_paid', pay_later: 'not_paid', 'لسه_هيدفع': 'not_paid', 'هيدفع_بعدين': 'not_paid', waived_fee: 'exempted', fee_waived: 'exempted', on_hold: 'pending', paused: 'pending', frozen: 'pending', 'معلقه': 'pending', 'موقوفه': 'pending', 'مجمده': 'pending', every_2_weeks: 'biweekly', every_other_week: 'biweekly', alle_2_wochen: 'biweekly', every_fortnight: 'biweekly', every_other_month: 'every_2_months', semi_annual: 'semiannual', 'كل_نصف_سنه': 'semiannual', 'كل_ربع_سنه': 'quarterly', jeden_monat: 'monthly', jede_woche: 'weekly', jeden_tag: 'daily', jedes_jahr: 'yearly', '3_times_a_week': 'thrice_weekly', three_times_a_week: 'thrice_weekly', 'ثلاث_مرات_أسبوعيا': 'thrice_weekly', 'ثلاث_مرات_اسبوعيا': 'thrice_weekly', 'كل_٣_أيام': 'every_3_days', 'كل_3_أيام': 'every_3_days', 'كل_٣_ايام': 'every_3_days', 'كل_3_ايام': 'every_3_days', 'كل_ثلاثه_أيام': 'every_3_days', 'كل_ثلاثه_ايام': 'every_3_days', gift: 'income', 'هديه': 'income', commission: 'income', 'عموله': 'income', taxes: 'expense', 'ضرائب': 'expense', insurance: 'expense', 'تأمين': 'expense', subscription: 'expense', 'اشتراك': 'expense', utilities: 'expense', 'مرافق': 'expense', 'كهرباء': 'expense', food: 'expense', 'طعام': 'expense', health: 'expense', 'علاج': 'expense', shopping: 'expense', 'تسوق': 'expense', travel: 'expense', 'سفر': 'expense', fees: 'expense', 'رسوم': 'expense', penalty: 'expense', 'غرامه': 'expense', donation: 'expense', 'تبرع': 'expense', fully_settled: 'paid', all_paid: 'paid', payment_complete: 'paid', payment_completed: 'paid', balance_cleared: 'paid', zero_balance: 'paid', no_balance_due: 'paid', nothing_due: 'paid', 'تمت_التسويه': 'paid', 'اتسددت': 'paid', 'اتسدد': 'paid', 'خلص_اللي_عليه': 'paid', 'خلصت_اللي_عليها': 'paid', 'مفيش_عليه_حاجه': 'paid', 'مفيش_عليها_حاجه': 'paid', overpaid: 'paid', 'دفع_زياده': 'paid', 'دفعت_زياده': 'paid', awaiting_payment: 'not_paid', pending_payment: 'not_paid', due_now: 'not_paid', will_pay: 'not_paid', promised_to_pay: 'not_paid', 'وعد_يدفع': 'not_paid', 'وعدت_تدفع': 'not_paid', 'لسه_عليه': 'not_paid', 'لسه_عليها': 'not_paid', 'متبقي_عليه': 'not_paid', 'متبقي_عليها': 'not_paid', refunded_to_parent: 'not_paid', partly_settled: 'partial', 'دفع_جزء_من_المبلغ': 'partial', 'دفعت_جزء_من_المبلغ': 'partial', 'سدد_نصها': 'partial', 'سددت_نصها': 'partial', partially_refunded: 'partial', scholarship: 'exempted', 'منحه': 'exempted', 'منحه_كامله': 'exempted', on_the_house: 'exempted', 'ضيافه': 'exempted', courtesy: 'exempted', called_off: 'cancelled', no_lesson: 'cancelled', 'مفيش_حصه': 'cancelled', 'ما_فيش_حصه': 'cancelled', lesson_done: 'completed', wrapped_up: 'completed', 'تمت_الحصه_بنجاح': 'completed', to_be_held: 'scheduled', 'لسه_هتتاخد': 'scheduled', 'لسه_هيتاخد': 'scheduled', came_late: 'late', 'وصلت_متأخره': 'late', 'وصلت_متاخره': 'late', excused_absence: 'absent', 'غياب_مبرر': 'absent', 'من_البيت': 'online', in_the_classroom: 'offline', cashback: 'income', groceries: 'expense', transportation: 'expense', medical: 'expense', education: 'expense', clothing: 'expense', entertainment: 'expense', charity: 'expense', loan_repayment: 'expense', 'زكاه': 'expense', 'صدقه': 'expense', 'بقاله': 'expense', 'أدويه': 'expense', 'ادويه': 'expense', 'ملابس': 'expense', 'ترفيه': 'expense', 'قسط': 'expense', 'مصاريف_مدرسه': 'expense', twice_a_month: 'semimonthly', once_a_week: 'weekly', once_a_month: 'monthly', 'مره_في_الأسبوع': 'weekly', 'مره_في_الاسبوع': 'weekly', 'مره_في_الشهر': 'monthly', einmal_pro_woche: 'weekly', einmal_im_monat: 'monthly', zweimal_im_monat: 'semimonthly', every_quarter: 'quarterly', twice_a_year: 'semiannual', 'مرتين_في_السنه': 'semiannual', 'تم_الدفع_بالكامل': 'paid', beglichen: 'paid', ausgeglichen: 'paid', unpaid_balance: 'not_paid', still_owes: 'not_paid', 'لسه_مدفعش': 'not_paid', noch_offen: 'not_paid', paid_half: 'partial', 'دفع_النصف': 'partial', 'fällt_aus': 'cancelled', faellt_aus: 'cancelled', fertig: 'completed', 'الجايه': 'scheduled', bevorstehend: 'scheduled', arrived_on_time: 'present', 'حضر_في_معاده': 'present', via_zoom: 'online', per_zoom: 'online', 'علي_زووم': 'online', vor_ort: 'offline', alle_zwei_monate: 'every_2_months', semi_monthly: 'semimonthly', once_a_year: 'yearly', einmal_pro_jahr: 'yearly', '4_times_a_month': 'four_times_monthly', four_times_a_month: 'four_times_monthly', 'أربع_مرات_في_الشهر': 'four_times_monthly', 'اربع_مرات_في_الشهر': 'four_times_monthly', interest: 'income', 'فوائد': 'income', dividend: 'income', pension: 'income', 'معاش': 'income', mortgage: 'expense', 'بنزين': 'expense', fuel: 'expense', parking: 'expense', 'صيانه': 'expense', maintenance: 'expense', 'حضانه': 'expense', childcare: 'expense', 'فاتوره': 'expense', bill: 'expense', 'كهربا': 'expense', 'مياه': 'expense', 'غاز': 'expense', 'تم_تحويل_المبلغ': 'paid', 'حول_المبلغ': 'paid', 'المبلغ_وصل': 'paid', 'استلمت_المبلغ': 'paid', cash_received: 'paid', money_received: 'paid', transfer_received: 'paid', 'لم_يتم_السداد': 'not_paid', payment_outstanding: 'not_paid', balance_outstanding: 'not_paid', still_to_pay: 'not_paid', offener_betrag: 'not_paid', noch_zu_zahlen: 'not_paid', 'غير_مسدد_بعد': 'not_paid', 'دفع_جزء_وباقي_جزء': 'partial', partial_payment_made: 'partial', paid_part: 'partial', 'معفي_من_الدفع': 'exempted', 'لا_يوجد_مبلغ_مستحق': 'exempted', no_fee: 'exempted', fee_exempt: 'exempted', 'gebührenfrei': 'exempted', 'الحصه_اتلغت': 'cancelled', lesson_cancelled: 'cancelled', session_cancelled: 'cancelled', wurde_abgesagt: 'cancelled', findet_nicht_statt: 'cancelled', lesson_finished: 'completed', session_completed: 'completed', 'انتهت_الحصه': 'completed', 'الحصه_انتهت': 'completed', lesson_scheduled: 'scheduled', 'الحصه_الجايه': 'scheduled', steht_an: 'scheduled', was_present: 'present', 'كان_حاضر': 'present', 'حضرت_الحصه': 'present', 'تأخرت_عن_الحصه': 'late', late_arrival: 'late', 'kam_zu_spät': 'late', 'كان_غائب': 'absent', 'لم_يحضر_الحصه': 'absent', was_absent: 'absent', nicht_erschienen: 'absent', online_via_zoom: 'online', zoom_lesson: 'online', 'حصه_أونلاين': 'online', per_video: 'online', 'über_zoom': 'online', via_meet: 'online', 'حصه_حضوريه': 'offline', in_person_lesson: 'offline', offline_lesson: 'offline', im_klassenzimmer: 'offline', 'في_المدرسه': 'offline', every_other_day: 'every_2_days', alle_zwei_tage: 'every_2_days', every_two_months: 'every_2_months', '3_times_a_month': 'three_times_monthly', three_times_a_month: 'three_times_monthly', every_half_year: 'semiannual', semi_annually: 'semiannual', alle_zwei_jahre: 'every_2_years', 'كل_سنتين': 'every_2_years', once_every_two_years: 'every_2_years', alle_drei_wochen: 'every_3_weeks', dreimal_pro_woche: 'thrice_weekly', every_six_months: 'every_6_months', 'عائد': 'income', rental_income: 'income', salary_payment: 'income', 'مرتب_شهري': 'income', supermarket: 'expense', 'سوبر_ماركت': 'expense', restaurant: 'expense', 'مطعم': 'expense', coffee: 'expense', 'قهوه': 'expense', taxi: 'expense', 'تاكسي': 'expense', pharmacy: 'expense', 'صيدليه': 'expense', doctor: 'expense', 'دكتور': 'expense', hospital: 'expense', 'مستشفي': 'expense', internet_bill: 'expense', 'اشتراك_إنترنت': 'expense', mobile_recharge: 'expense', 'شحن_موبايل': 'expense', books: 'expense', 'كتب': 'expense', printing: 'expense', 'طباعه': 'expense', car_repair: 'expense', 'تصليح_العربيه': 'expense', rent_payment: 'expense', 'دفع_الإيجار': 'expense', 'هدايا': 'expense', gifts: 'expense', 'تم_دفع_المبلغ': 'paid', 'دفع_المبلغ_كامل': 'paid', paid_the_amount: 'paid', payment_done: 'paid', 'تم_تحويل_الفلوس': 'paid', 'وصل_التحويل': 'paid', 'überwiesen': 'paid', zahlung_erhalten: 'paid', 'المبلغ_لم_يصل': 'not_paid', 'لسه_ما_وصلش': 'not_paid', not_received_yet: 'not_paid', zahlung_ausstehend: 'not_paid', rechnung_offen: 'not_paid', 'دفع_جزء_من_الفلوس': 'partial', 'جزء_اتدفع': 'partial', half_payment: 'partial', teilbetrag_bezahlt: 'partial', 'من_غير_ما_يدفع': 'exempted', kostenfrei: 'exempted', 'ohne_gebühr': 'exempted', fee_free: 'exempted', 'تم_إلغاء_الحصه': 'cancelled', lesson_was_cancelled: 'cancelled', 'stunde_fällt_aus': 'cancelled', 'الحصه_تمت': 'completed', lesson_over: 'completed', stunde_beendet: 'completed', 'الحصه_القادمه': 'scheduled', upcoming_lesson: 'scheduled', 'nächste_stunde': 'scheduled', 'حضر_في_الوقت': 'present', was_there: 'present', war_da: 'present', 'جاء_متأخر': 'late', 'verspätet_gekommen': 'late', 'ما_حضرش_الحصه': 'absent', did_not_attend: 'absent', nicht_da: 'absent', fehlte: 'absent', 'عن_طريق_الإنترنت': 'online', via_internet: 'online', online_lesson: 'online', im_online_unterricht: 'online', face_to_face_lesson: 'offline', 'حضور_في_المدرسه': 'offline', every_ten_days: 'every_10_days', alle_zehn_tage: 'every_10_days', 'كل_عشره_أيام': 'every_10_days', 'كل_عشره_ايام': 'every_10_days', 'alle_fünf_wochen': 'every_5_weeks', once_every_three_months: 'every_3_months', 'كل_ثلاثه_شهور': 'every_3_months', four_times_a_week: 'four_times_weekly', 'أربع_مرات_أسبوعيا': 'four_times_weekly', 'اربع_مرات_اسبوعيا': 'four_times_weekly', viermal_pro_woche: 'four_times_weekly', every_eighteen_months: 'every_18_months', alle_sechs_monate: 'every_6_months', freelance_income: 'income', 'دخل_إضافي': 'income', 'بيع': 'income', sales: 'income', bus_fare: 'expense', haircut: 'expense', 'حلاقه': 'expense', gym: 'expense', 'جيم': 'expense', petrol: 'expense', school_fees: 'expense', 'مصاريف_المدرسه': 'expense', water_bill: 'expense', 'فاتوره_المياه': 'expense', electricity: 'expense', 'سدد_المبلغ_بالكامل': 'paid', 'خلص_الحساب': 'paid', 'حسابه_خالص': 'paid', paid_the_full_amount: 'paid', fully_paid_up: 'paid', alles_bezahlt: 'paid', betrag_beglichen: 'paid', 'الفلوس_وصلت': 'paid', 'استلمت_الفلوس': 'paid', 'سدد_اللي_عليه': 'paid', 'دفع_اللي_عليه_كله': 'paid', 'ما_عليهوش_حاجه': 'paid', 'رصيده_صفر': 'paid', 'تمت_المحاسبه': 'paid', 'لسه_عليه_فلوس': 'not_paid', 'لسه_مديون': 'not_paid', 'في_ذمته': 'not_paid', outstanding_amount: 'not_paid', betrag_offen: 'not_paid', 'لم_يسدد_بعد': 'not_paid', 'ما_دفعش_لسه': 'not_paid', 'الفلوس_ما_وصلتش': 'not_paid', 'التحويل_ما_وصلش': 'not_paid', waiting_for_payment: 'not_paid', 'في_انتظار_التحويل': 'not_paid', 'سدد_نصف_المبلغ': 'partial', paid_half_the_amount: 'partial', paid_partly: 'partial', 'جزء_من_المبلغ_اتدفع': 'partial', 'دفع_العربون': 'advance_payment', deposit_paid: 'advance_payment', anzahlung_geleistet: 'advance_payment', 'مجاني_تماما': 'exempted', completely_free: 'exempted', lesson_cancelled_today: 'cancelled', stunde_abgesagt: 'cancelled', 'اتأجلت_الحصه': 'scheduled', 'تأجيل_الحصه': 'scheduled', lesson_postponed: 'scheduled', 'الحصه_اتأجلت_لبكره': 'scheduled', stunde_vorbei: 'completed', 'حصه_مجدوله': 'scheduled', 'معاد_الحصه_الجايه': 'scheduled', lesson_booked: 'scheduled', terminiert: 'scheduled', gebucht: 'scheduled', 'حصه_محجوزه': 'scheduled', present_today: 'present', 'تأخر_عن_الحصه': 'late', 'zu_spät': 'late', 'غاب_عن_الحصه': 'absent', absent_today: 'absent', 'مش_موجود': 'absent', remote_lesson: 'online', virtuell: 'online', 'علي_زوم': 'online', semiannually: 'semiannual', twice_yearly: 'semiannual', annually: 'yearly', 'ثلاث_مرات_شهريا': 'three_times_monthly', 'ثلاث_مرات_في_الشهر': 'three_times_monthly', dreimal_im_monat: 'three_times_monthly', rent_income: 'income', 'إيجار_وارد': 'income', 'ايجار_وارد': 'income', refund_received: 'income', 'هديه_وارده': 'income', transport: 'expense', uber: 'expense', 'أوبر': 'expense', medicine: 'expense', 'دواء': 'expense', 'طبيب': 'expense', clothes: 'expense', shoes: 'expense', 'حذاء': 'expense', 'فاتوره_النت': 'expense', phone_bill: 'expense', 'فاتوره_الموبايل': 'expense', stationery: 'expense', 'أدوات_مكتبيه': 'expense', zakat: 'expense', 'سداد_قرض': 'expense', tuition: 'expense', 'مصروفات_دراسيه': 'expense', 'خلصت_حسابها': 'paid', 'حسابها_خلص': 'paid', 'خلص_حسابه': 'paid', paid_in_full_today: 'paid', rechnung_bezahlt: 'paid', 'تم_إرسال_المبلغ': 'paid', 'وصلني_التحويل': 'paid', 'سددت_حسابها': 'paid', 'لسه_ما_سددش': 'not_paid', 'لسه_ما_سددتش': 'not_paid', 'مبلغ_مستحق': 'not_paid', 'الدفع_لم_يصل': 'not_paid', 'دفع_نص': 'partial', 'سددت_نص': 'partial', paid_a_portion: 'partial', 'الحصه_فاتت': 'completed', 'حاضر_النهارده': 'present', 'حاضره_النهارده': 'present', nicht_anwesend: 'absent', online_class: 'online', 'وجه_لوجه': 'offline', 'أسبوع_وأسبوع_لا': 'biweekly', 'كل_أسبوعين_مره': 'biweekly', zweimal_wöchentlich: 'twice_weekly', '٣_مرات_أسبوعيا': 'thrice_weekly', dreimal_wöchentlich: 'thrice_weekly', 'كل_ست_شهور': 'semiannual', 'راتب_وارد': 'income', gehalt: 'income', 'prämie': 'income', 'فوايد_بنك': 'income', zinsen: 'income', lebensmittel: 'expense', electricity_bill: 'expense', 'فاتوره_الكهربا': 'expense', stromrechnung: 'expense', 'فاتوره_الميه': 'expense', wasserrechnung: 'expense', miete: 'expense', benzin: 'expense', doctor_visit: 'expense', arzt: 'expense', apotheke: 'expense', schulgeld: 'expense', tax: 'expense', 'ضرايب': 'expense', steuer: 'expense', versicherung: 'expense', spende: 'expense', repair: 'expense', 'تصليح': 'expense', reparatur: 'expense', friseur: 'expense', 'حولت_الفلوس': 'paid', 'دفعت_كله': 'paid', 'خلاص_دفعت': 'paid', bezahlt_worden: 'paid', geld_erhalten: 'paid', all_paid_up: 'paid', 'أنهت_الدفع': 'paid', 'انهت_الدفع': 'paid', 'لسه_مديونه': 'not_paid', 'عليها_فلوس': 'not_paid', 'المبلغ_لسه_ما_وصلش': 'not_paid', 'ما_وصلش_الدفع': 'not_paid', 'لسه_عليها_حساب': 'not_paid', 'لم_يتم_الدفع_بعد': 'not_paid', 'دفعت_شويه': 'partial', 'جزء_من_المبلغ': 'partial', paid_some: 'partial', 'كانت_موجوده_النهارده': 'present', anwesend_gewesen: 'present', 'ما_جاتش': 'absent', 'غابت_النهارده': 'absent', 'präsenzunterricht': 'offline', stunde_gehalten: 'completed', 'يوم_ويوم_لا': 'every_2_days', jeden_zweiten_tag: 'every_2_days', every_two_days: 'every_2_days', 'كل_تلات_أيام': 'every_3_days', 'كل_تلات_ايام': 'every_3_days', 'نص_سنوي': 'semiannual', provision: 'income', gewinn: 'income', mieteinnahme: 'income', verkauf: 'income', geschenk: 'income', fahrtkosten: 'expense', 'أكل': 'expense', essen: 'expense', kleidung: 'expense', 'موبايل': 'expense', handy: 'expense', 'bücher': 'expense', abo: 'expense', fitnessstudio: 'expense', 'zahlung_eingegangen': 'paid', 'betrag_erhalten': 'paid', 'paid_completely': 'paid', 'vollständig_bezahlt': 'paid', 'اتحصل_المبلغ': 'paid', 'حولت_المبلغ_كامل': 'paid', 'دفعت_الحساب_كله': 'paid', 'لسه_ما_دفعتش': 'not_paid', 'ما_سددتش': 'not_paid', 'لم_تسدد_بعد': 'not_paid', 'offene_rechnung': 'not_paid', 'owes_money': 'not_paid', 'الدفع_متأخر': 'not_paid', 'لسه_الحساب_مفتوح': 'not_paid', 'دفعت_جزء': 'partial', 'سددت_جزء': 'partial', 'partial_payment': 'partial', 'سداد_جزئي': 'partial', 'دفعت_شويه_من_الحساب': 'partial', 'جات_النهارده': 'present', 'كانت_حاضره': 'present', 'war_anwesend': 'present', 'attended_today': 'present', 'showed_up': 'present', 'غايبه_النهارده': 'absent', 'مش_موجوده_النهارده': 'absent', 'war_nicht_da': 'absent', 'failed_to_attend': 'absent', 'fernunterricht': 'online', 'online_unterricht': 'online', 'في_المركز': 'offline', 'stunde_stattgefunden': 'completed', 'unterricht_gehalten': 'completed', 'lesson_held': 'completed', 'الحصه_اتعملت': 'completed', 'تم_عقد_الحصه': 'completed', 'lesson_called_off': 'cancelled', 'كل_أربع_أيام': 'every_4_days', 'كل_اربع_ايام': 'every_4_days', 'alle_drei_tage': 'every_3_days', 'every_three_days': 'every_3_days', 'كل_خمس_أيام': 'every_5_days', 'كل_خمس_ايام': 'every_5_days', 'alle_fünf_tage': 'every_5_days', 'every_five_days': 'every_5_days', 'zweimal_pro_woche': 'twice_weekly', 'كل_تلات_شهور': 'quarterly', 'كل_نص_شهر': 'semimonthly', 'zuschuss': 'income', 'دعم': 'income', 'rückerstattung': 'income', 'dividende': 'income', 'أرباح_أسهم': 'income', 'nebeneinkommen': 'income', 'honorar': 'income', 'أتعاب': 'income', 'fahrkarte': 'expense', 'kaffee': 'expense', 'gasrechnung': 'expense', 'فاتوره_الغاز': 'expense', 'wartung': 'expense', 'büromaterial': 'expense', 'druckkosten': 'expense', 'werbung': 'expense', 'إعلانات': 'expense', 'تسويق': 'expense', 'marketing': 'expense', 'وقود': 'expense', 'reise': 'expense', 'فندق': 'expense', 'hotel': 'expense', 'betrag_überwiesen': 'paid', 'amount_received': 'paid', 'سددت_الحساب': 'paid', 'حسابها_اتسدد': 'paid', 'money_transferred': 'paid', 'الفلوس_اتحولت': 'paid', 'ausstehende_zahlung': 'not_paid', 'الفاتوره_مفتوحه': 'not_paid', 'لسه_الفاتوره_مفتوحه': 'not_paid', 'offener_posten': 'not_paid', 'balance_still_owed': 'not_paid', 'دفعت_نص_الحساب': 'partial', 'سددت_نصف_الحساب': 'partial', 'half_of_it_paid': 'partial', 'دفعت_ربع_المبلغ': 'partial', 'حضرت_النهارده': 'present', 'وصلت_الحصه': 'present', 'sie_war_da': 'present', 'she_attended': 'present', 'ما_جاتش_النهارده': 'absent', 'did_not_show_up': 'absent', 'هي_ما_جاتش': 'absent', 'zoom_unterricht': 'online', 'video_lesson': 'online', 'حصه_فيديو': 'online', 'عن_طريق_النت': 'online', 'الدرس_خلص': 'completed', 'stunde_ausgefallen': 'cancelled', 'free_lesson': 'exempted', 'حصه_مجانيه': 'exempted', 'معفيه_من_الدفع': 'exempted', 'كل_ست_أيام': 'every_6_days', 'كل_ست_ايام': 'every_6_days', 'alle_sechs_tage': 'every_6_days', 'every_six_days': 'every_6_days', 'كل_عشر_أيام': 'every_10_days', 'كل_عشر_ايام': 'every_10_days', 'كل_أربع_شهور': 'every_4_months', 'كل_اربع_شهور': 'every_4_months', 'alle_vier_monate': 'every_4_months', 'every_four_months': 'every_4_months', 'كل_خمس_شهور': 'every_5_months', 'alle_fünf_monate': 'every_5_months', 'every_five_months': 'every_5_months', 'راتب_شهري': 'income', 'gehaltseingang': 'income', 'دخل_شهري': 'income', 'schulmaterial': 'expense', 'أدوات_مدرسيه': 'expense', 'ضريبه': 'expense', 'رسوم_بنكيه': 'expense', 'bankgebühren': 'expense', 'medikamente': 'expense', 'إيجار_شقه': 'expense', 'geschenke': 'expense', 'مصاريف_بيت': 'expense', 'supermarkt': 'expense', 'versicherungsbeitrag': 'expense', 'اشتراك_شهري': 'expense' , payment_cleared: 'paid', 'تم_استلام_الدفع': 'paid', 'überweisung_erhalten': 'paid', cash_handed_over: 'paid', 'betrag_fällig': 'not_paid', 'المبلغ_مستحق': 'not_paid', 'لسه_عليهم_فلوس': 'not_paid', 'دفعت_تلت_المبلغ': 'partial', a_third_paid: 'partial', ein_drittel_bezahlt: 'partial', 'دفعت_معظم_المبلغ': 'partial', 'هي_موجوده': 'present', she_showed_up: 'present', 'حاضره_معانا': 'present', 'هي_غايبه': 'absent', she_was_away: 'absent', fehlte_heute: 'absent', 'حصه_جوجل_ميت': 'online', teams_unterricht: 'online', 'الدرس_اتعمل': 'completed', 'الدرس_اتلغي': 'cancelled', kostenlose_stunde: 'exempted', no_charge_lesson: 'exempted', 'كل_سبع_أيام': 'every_7_days', 'كل_سبع_ايام': 'every_7_days', every_seven_days: 'every_7_days', alle_sieben_tage: 'every_7_days', 'كل_تمن_أيام': 'every_8_days', 'كل_تمن_ايام': 'every_8_days', every_eight_days: 'every_8_days', alle_acht_tage: 'every_8_days', 'كل_سبع_شهور': 'every_7_months', every_seven_months: 'every_7_months', alle_sieben_monate: 'every_7_months', 'كل_تمن_شهور': 'every_8_months', every_eight_months: 'every_8_months', alle_acht_monate: 'every_8_months', bonus_payment: 'income', 'مكافأه_شهريه': 'income', 'كورسات': 'expense', weiterbildung: 'expense', 'أكل_وشرب': 'expense', geld_eingegangen: 'paid', rechnung_beglichen: 'paid', 'دفعت_كاش_النهارده': 'paid', paid_via_instapay: 'paid', 'حولت_انستاباي': 'paid', 'الرصيد_لسه_مفتوح': 'not_paid', 'في_ذمتها_مبلغ': 'not_paid', 'في_ذمته_مبلغ': 'not_paid', 'دفعت_جزء_بسيط': 'partial', small_part_paid: 'partial', einen_teil_bezahlt: 'partial', joined_the_lesson: 'present', 'ما_وصلتش': 'absent', did_not_show: 'absent', skype_lesson: 'online', 'حصه_فيس_تايم': 'online', 'مفيش_حصه_النهارده': 'cancelled', 'حصه_تجريبيه_مجانيه': 'exempted', trial_lesson_free: 'exempted', schnupperstunde_kostenlos: 'exempted', 'كل_تسع_أيام': 'every_9_days', 'كل_تسع_ايام': 'every_9_days', every_nine_days: 'every_9_days', alle_neun_tage: 'every_9_days', 'كل_تسع_شهور': 'every_9_months', every_nine_months: 'every_9_months', alle_neun_monate: 'every_9_months', 'كل_عشر_شهور': 'every_10_months', every_ten_months: 'every_10_months', alle_zehn_monate: 'every_10_months', 'فوايد': 'income', bank_interest: 'income', 'اشتراك_نت': 'expense', internet_subscription: 'expense', handyvertrag: 'expense', 'اشتراك_موبايل': 'expense' /* R53 paid/owing/att/platform/freq/finance-cat */ /* R52 paid/owing/att/platform/freq/finance-cat */ /* R51 paid/owing/att/platform/freq/finance-cat */ /* R50 paid/owing/att/platform/freq/finance-cat */ /* R49 paid/owing/att/platform/freq/finance-cat */ /* R48 paid/owing/att/platform/freq/finance-cat */ /* R47 settled/owing/postponed/att/platform/freq/finance-cat */ /* R46 paid-in-full/owing/att/platform/freq/finance-cat */ /* R45 transfer-received/owing/exempt/cancelled/att/platform/freq/finance-cat */ /* R44 beglichen/owes/fällt-aus/zoom/freq/finance-cat */ /* R43 settled/owing/scholarship/called-off/freq/finance-cat */ /* R42 cancelled-by/refund/on-hold/freq/finance-cat */ /* R41 postponed/held/en-de-pay/att/platform/finance/freq */ /* R40 german/definite/plural/received/finance/freq */ /* R39 folded keys */ /* R39 phrases/folding */ /* R38b verb forms */ }; // R38 settled/free/excused/online
const normTok27 = (v: unknown): string => { const t = typeof v === 'string' ? v.normalize('NFKC').trim().toLowerCase().replace(/[\u064B-\u0652\u0670\u0640\u200B-\u200F\uFEFF]/g, '').replace(/[\s-]+/g, '_').replace(/^[^a-z0-9\u00C0-\u024F\u0600-\u06FF]+/u, '').replace(/[^a-z0-9\u00C0-\u024F\u0600-\u06FF]+$/u, '').replace(/ة/g, 'ه').replace(/ى/g, 'ي') : ''; return TOK35[t] || t; }; // R35 Arabic/synonym tokens
const idKey27 = (v: unknown): string => typeof v === 'string' || typeof v === 'number' ? String(v).trim() : '';
const money27 = (v: unknown): number => {
  const n = parseHumanNumber(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const dedupeLive27 = <T extends { id?: unknown }>(rows: T[] | null | undefined): T[] => {
  const seen = new Set<string>();
  return (rows || []).filter((r) => {
    if (!r || !isLiveActiveRecord(r)) return false;
    const key = idKey27(r.id);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};

/** Live selectable students: archived/deleted do not exist,
 *  deleted:'false' is live, duplicate sync rows count once. */
export function selectStartLessonStudents(students: Student[] | null | undefined): Student[] {
  return dedupeLive27(students);
}

/** Recorded amount due for the started lesson. Group target reads
 *  package then per-session; 1:1 reads per-session then package.
 *  Boolean/missing money is 0 — never an invented price. */
export function startLessonAmountDue(
  group: Pick<Group, 'monthlyPackagePrice' | 'pricePerSession'> | null | undefined,
  isStudentTarget: boolean
): number {
  if (!group) return 0;
  const pkg = money27((group as any).monthlyPackagePrice);
  const per = money27((group as any).pricePerSession);
  return isStudentTarget ? (per || pkg) : (pkg || per);
}

/** Offline instant-pay fee for one present student, from recorded
 *  pricing only. A boolean sessionCount/money invents nothing. */
export function resolveStartLessonInstantFee(
  pricing: { cycleLength?: unknown; pricePerSession?: unknown; amountDue?: unknown } | null | undefined,
  group: Pick<Group, 'sessionCount'> | null | undefined,
  fallbackAmountDue: unknown
): number {
  if (!pricing) return money27(fallbackAmountDue);
  const cycleRaw = parseHumanNumber(pricing.cycleLength);
  const cycleLength = Number.isFinite(cycleRaw) && cycleRaw >= 1 ? Math.floor(cycleRaw) : 1;
  const per = money27(pricing.pricePerSession);
  if (cycleLength <= 1) return per;
  const due = money27(pricing.amountDue);
  if (due > 0) return due;
  const countRaw = parseHumanNumber((group as any)?.sessionCount);
  const count = Number.isFinite(countRaw) && countRaw >= 1 ? Math.floor(countRaw) : cycleLength;
  return per * count;
}

/**
 * X-P2-24: which students get the direct-recording attendance control.
 * Groups show their members; an individual ("student" target) shows the
 * one selected student — previously `groupStudents` was empty for a
 * student target, so the attendance section never rendered and an
 * individual lesson was always recorded "present".
 */
export function getDirectRecordingAttendanceStudents(
  targetType: 'group' | 'student',
  groupStudents: Student[],
  selectedStudent: Student | undefined
): Student[] {
  if (targetType === 'student') return dedupeLive27(selectedStudent ? [selectedStudent] : []);
  return dedupeLive27(groupStudents);
}

/**
 * R1-7 (2026-12-06): the lesson type follows the target — a group's own
 * type (offline groups start offline lessons), a 1-on-1 student's group
 * type, 'online' when no target is known. The modal used to hardcode
 * 'online' until the teacher tapped a group, so the pre-selected first
 * group (if offline) silently created an ONLINE lesson — and
 * LessonControl then asked for a Zoom link to link it to Grain.
 */
/**
 * Review18 #12: the attendance actually saved for a directly recorded
 * lesson. The UI shows every listed student as present until tapped,
 * but the map only gained entries when the teacher re-tapped the
 * pre-selected group — recording a completed lesson for that group
 * saved an EMPTY attendance map and (offline) no paid entries, so the
 * lesson read unpaid. Unmarked listed students are present, exactly
 * as shown; explicit marks win; stale ids not in the list are dropped.
 */
export function resolveEffectiveStudentAttendance(
  attendanceStudents: Array<{ id: string }>,
  marked: Record<string, AttendanceStatus>
): Record<string, AttendanceStatus> {
  const effective: Record<string, AttendanceStatus> = {};
  const markedByKey = new Map<string, unknown>();
  for (const [k, v] of Object.entries(marked || {})) markedByKey.set(idKey27(k), v);
  for (const st of attendanceStudents || []) {
    const key = idKey27(st?.id);
    if (!key || key in effective) continue;
    const tok = normTok27(markedByKey.get(key));
    effective[key] = tok === 'absent' || tok === 'late' ? tok : 'present';
  }
  return effective;
}

export function resolveStartLessonTypeForTarget(args: {
  group?: Pick<Group, 'type'> | null;
  studentGroup?: Pick<Group, 'type'> | null;
  fallback?: LessonType;
}): LessonType {
  for (const raw of [args.group?.type, args.studentGroup?.type, args.fallback]) {
    const tok = normTok27(raw);
    if (tok === 'offline' || tok === 'online') return tok;
  }
  return 'online';
}

/**
 * S8-70: the lesson "start now" should open — a stored duplicate, or
 * today's projected weekly slot for the group when starting near it
 * (within one lesson length of its start). The old stored-only search
 * with a "now" start time never matched the projected slot (and
 * areDuplicateLessons' same-group overlap exemption hid stored ones a
 * few minutes off), so a second lesson was created beside the slot.
 * A far-off extra lesson the same day still creates its own row.
 */
export function findExistingLessonForStart(args: {
  lessonsForDate: Lesson[];
  candidate: { groupId?: string; studentId?: string; studentName?: string; title?: string; date: string; time: string; durationMinutes?: number };
  students: Student[];
  isGroupTarget: boolean;
}): Lesson | undefined {
  const { lessonsForDate, candidate, students, isGroupTarget } = args;
  // Review21: a COMPLETED lesson at the exact slot is history, not
  // the lesson to start — returning it flipped it back to
  // in_progress (start_live) or overwrote its report
  // (record_completed). An extra lesson at that time is a new row.
  const candidateDate = normalizeDateToISO(candidate.date) || candidate.date;
  const live = (lessonsForDate || []).filter(
    // CROSS A: a report-completed lesson still carrying status
    // 'scheduled' is history too — reopening it overwrites the report.
    (l) => l && !isDeletedRecord(l) && normTok27(l.status) !== 'cancelled' && normTok27(l.status) !== 'completed'
      && normTok27(l.report?.attendanceStatus) !== 'completed'
      && (normalizeDateToISO(l.date) || l.date) === candidateDate
  );
  const duplicate = live.find((l) => areDuplicateLessons(l, candidate, students));
  if (duplicate) return duplicate;
  if (!isGroupTarget || !candidate.groupId) return undefined;
  const toMins = (t?: string) => {
    // Review21: "5:00 PM" must read 17:00, not 05:00 (duplicate slot).
    const [h, m] = normalizeTime(t).split(':').map(Number);
    // CROSS A: an invalid stored time must not read as ~midnight and
    // get picked as the nearest slot.
    return Number.isInteger(h) && Number.isInteger(m) && h >= 0 && h < 24 && m >= 0 && m < 60
      ? h * 60 + m : -1;
  };
  const candMins = toMins(candidate.time);
  if (candMins < 0) return undefined;
  const slot = live
    .filter(
      (l) =>
        idKey27(l.groupId) === idKey27(candidate.groupId) && toMins(l.time) >= 0 &&
        (normTok27(l.status) === 'scheduled' || normTok27(l.status) === 'in_progress')
    )
    .sort((a, b) => Math.abs(toMins(a.time) - candMins) - Math.abs(toMins(b.time) - candMins))[0];
  if (!slot) return undefined;
  const dur27 = (v: unknown) => {
    const d = parseHumanNumber(v);
    return Number.isFinite(d) && d > 0 ? d : 60;
  };
  const window = Math.max(dur27(candidate.durationMinutes), dur27(slot.durationMinutes));
  return Math.abs(toMins(slot.time) - candMins) <= window ? slot : undefined;
}

/**
 * Review21: day filter reads the canonical standing slots
 * (schedules > scheduleDays), not scheduleDays alone — a group
 * defined only via `schedules` never matched "today".
 */
export function matchGroupDayForStart(
  group: Pick<Group, 'schedules' | 'scheduleDays' | 'scheduleDayTimes' | 'scheduleTime'>,
  dayFilter: string,
  todayDayNum: number
): boolean {
  if (!dayFilter || dayFilter === 'all') return true;
  const targetDayNum = dayFilter === 'today' ? todayDayNum : getDayNumber(dayFilter);
  if (targetDayNum === -1) return true;
  const slots = getGroupScheduleSlots(group as Group);
  if (slots.length > 0) return slots.some((slot) => getDayNumber(slot.day) === targetDayNum);
  if (group.scheduleDayTimes) {
    return Object.keys(group.scheduleDayTimes).some((d) => getDayNumber(d) === targetDayNum);
  }
  return false;
}

export const StartLessonNowModal: React.FC<StartLessonNowModalProps> = ({ onClose }) => {
  const { groups, students, profile, lessons, getFullLessonsSnapshot, groupWeeklySessions, addLesson, updateLesson, openLessonControl, saveLessonReport, startActiveLessonTimer, triggerToast, t, language, _t } = useApp();

  const now = new Date();
  const todayStr = formatLocalDate(now);
  const currentTimeStr = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;

  // Review18 #14: archived AND soft-deleted groups/students are never selectable.
  const activeGroups = filterSelectableGroups(groups);
  const activeStudents = selectStartLessonStudents(students);

  const [selectedGroupId, setSelectedGroupId] = useState<string>(activeGroups[0]?.id || '');
  const [selectedStudentId, setSelectedStudentId] = useState<string>(''); // For 1-on-1 individual
  const [targetType, setTargetType] = useState<'group' | 'student'>('group');
  const [selectedDayFilter, setSelectedDayFilter] = useState<string>('all');

  const GERMAN_WEEKDAYS = [
    { short: 'Mo', full: 'Montag', dayNum: 1 },
    { short: 'Di', full: 'Dienstag', dayNum: 2 },
    { short: 'Mi', full: 'Mittwoch', dayNum: 3 },
    { short: 'Do', full: 'Donnerstag', dayNum: 4 },
    { short: 'Fr', full: 'Freitag', dayNum: 5 },
    { short: 'Sa', full: 'Samstag', dayNum: 6 },
    { short: 'So', full: 'Sonntag', dayNum: 0 },
  ];

  const matchGroupDay = (group: Group, dayFilter: string): boolean =>
    matchGroupDayForStart(group, dayFilter, new Date().getDay());

  const filteredGroups = activeGroups.filter(g => matchGroupDay(g, selectedDayFilter));

  const [lessonDate, setLessonDate] = useState<string>(todayStr);
  const [startTime, setStartTime] = useState<string>(currentTimeStr);
  const [durationMinutes, setDurationMinutes] = useState<number>(60);
  // R1-7: the type starts from the pre-selected first group, not a hardcoded
  // 'online' — an offline first group starts an offline lesson.
  const [lessonType, setLessonType] = useState<LessonType>(
    resolveStartLessonTypeForTarget({ group: activeGroups[0] })
  );

  // Mode: Start Live Stopwatch vs Record Completed Lesson directly
  const [mode, setMode] = useState<'start_live' | 'record_completed'>('start_live');

  // Completion Form State (if recording directly)
  // X-P1-1: direct-recording defaults are 100% on every item, and the
  // homework is vocab memorization / exercise solving — never invented
  // partial grades. There are no score inputs in this modal, so these
  // defaults are saved verbatim.
  // Review18 #12: seed the map for the pre-selected first group so the
  // shown "all present" is what gets saved even without re-tapping it.
  const [studentAttendance, setStudentAttendance] = useState<Record<string, AttendanceStatus>>(() =>
    resolveEffectiveStudentAttendance(
      activeStudents.filter(s => idKey27(s.groupId) === idKey27(activeGroups[0]?.id)),
      {}
    )
  );
  const [homeworkStatus, setHomeworkStatus] = useState<HomeworkStatus>('assigned');
  const [homeworkTitle, setHomeworkTitle] = useState('Wortschatz lernen & Übungen lösen');
  const [homeworkDescription, setHomeworkDescription] = useState('Neue Wörter lernen und Übungen lösen');
  const [quizScore, setQuizScore] = useState<number>(100);
  const [examScore, setExamScore] = useState<number>(100);
  const [teacherNotes, setTeacherNotes] = useState('Spontane Lektion erfolgreich gestartet und durchgeführt.');

  const selectedGroup = activeGroups.find(g => idKey27(g.id) === idKey27(selectedGroupId));
  const selectedStudent = activeStudents.find(s => idKey27(s.id) === idKey27(selectedStudentId));

  const groupStudents = selectedGroupId 
    ? activeStudents.filter(s => idKey27(s.groupId) === idKey27(selectedGroupId))
    : [];

  // X-P2-24: the attendance control also covers an individual student
  // target — groupStudents is empty for a "student" target, so without
  // this the section never rendered for 1-on-1 lessons.
  const attendanceStudents = getDirectRecordingAttendanceStudents(targetType, groupStudents, selectedStudent);

  // Initialize attendance map when group changes
  const handleSelectGroup = (groupId: string) => {
    setSelectedGroupId(groupId);
    setSelectedStudentId('');
    const groupSts = activeStudents.filter(s => idKey27(s.groupId) === idKey27(groupId));
    const initialAtt: Record<string, AttendanceStatus> = {};
    groupSts.forEach(s => {
      initialAtt[s.id] = 'present';
    });
    setStudentAttendance(initialAtt);

    const targetG = activeGroups.find(g => idKey27(g.id) === idKey27(groupId));
    if (targetG) {
      setLessonType(resolveStartLessonTypeForTarget({ group: targetG }));
    }
  };

  const handleSelectStudent = (studentId: string) => {
    setSelectedStudentId(studentId);
    setSelectedGroupId('');
    const st = activeStudents.find(s => idKey27(s.id) === idKey27(studentId));
    if (st) {
      setStudentAttendance({ [st.id]: 'present' });
      // R1-7: a 1-on-1 inherits its student's group type, like a group
      // selection does — picking a student of an offline group must not
      // leave an 'online' lesson behind.
      const studentGroup = st.groupId ? activeGroups.find(g => idKey27(g.id) === idKey27(st.groupId)) : undefined;
      setLessonType(resolveStartLessonTypeForTarget({ studentGroup }));
    }
  };

  const handleStartLesson = (e: React.FormEvent) => {
    e.preventDefault();

    let targetTitle = '';
    let targetGroupId = '';
    let targetGroupName = '';
    let targetStudentId = '';
    let targetStudentName = '';
    let amountDue = 0;
    let grade = selectedGroup?.grade || selectedStudent?.grade || 'Grade 10';

    if (targetType === 'group') {
      if (!selectedGroup) return;
      targetTitle = selectedGroup.name;
      targetGroupId = selectedGroup.id;
      targetGroupName = selectedGroup.name;
      amountDue = startLessonAmountDue(selectedGroup, false);
    } else {
      if (!selectedStudent) return;
      targetTitle = `Einzelunterricht - ${selectedStudent.name}`;
      targetStudentId = selectedStudent.id;
      targetStudentName = selectedStudent.name;
      targetGroupId = selectedStudent.groupId;
      const grp = activeGroups.find(g => idKey27(g.id) === idKey27(selectedStudent.groupId));
      targetGroupName = grp?.name || 'Einzelunterricht';
      amountDue = startLessonAmountDue(grp, true);
    }

    // 1. Check if a lesson already exists on this date & time for the same group/student
    const candidateProbe = {
      id: 'candidate_check',
      groupId: targetGroupId,
      studentId: targetStudentId || undefined,
      studentName: targetStudentName || undefined,
      title: targetTitle,
      date: lessonDate,
      time: startTime,
      durationMinutes: Number(durationMinutes)
    };

    const existingLesson = findExistingLessonForStart({
      lessonsForDate: getLessonsForDate(lessonDate, getFullLessonsSnapshot(), groups, groupWeeklySessions, {
        defaultZoomLink: profile.defaultZoomLink,
        // CROSS165-X1: a phantom lesson is not a startable duplicate.
        students,
      }),
      candidate: candidateProbe,
      students,
      isGroupTarget: targetType === 'group',
    });

    // Review18 #12: save what the UI shows — unmarked listed students
    // are present (pre-selected group never re-tapped included).
    const effectiveStudentAttendance = resolveEffectiveStudentAttendance(
      attendanceStudents,
      studentAttendance
    );

    // P1-5: an offline lesson is paid by rule (cash collected on the spot).
    // The instant save must carry paid studentPayments entries — without
    // them Finance and the portal read the lesson as pending while this
    // modal shows it paid. Absent students are never defaulted to paid.
    // The per-student fee follows the same pricing as the report modal
    // (getStudentCyclePricing): per-lesson fee for per-lesson groups,
    // cycle amount otherwise.
    const instantStudentPayments = (() => {
      if (lessonType !== 'offline') return undefined;
      const entries: Record<string, { status: PaymentStatus; amount: number }> = {};
      for (const [stId, att] of Object.entries(effectiveStudentAttendance)) {
        if (att === 'absent') continue;
        const st = activeStudents.find((s) => idKey27(s.id) === idKey27(stId));
        const grp = selectedGroup || activeGroups.find((g) => idKey27(g.id) === idKey27(st?.groupId));
        const pricing = st ? getStudentCyclePricing(st, grp) : null;
        const fee = resolveStartLessonInstantFee(pricing, grp, amountDue);
        // Round27: no recorded price = no paid entry (missing money
        // is 0, never paid); the lesson stays pending for pricing.
        if (fee > 0) entries[stId] = { status: 'paid', amount: fee };
      }
      return Object.keys(entries).length > 0 ? entries : undefined;
    })();
    const instantPaidCount = instantStudentPayments ? Object.keys(instantStudentPayments).length : 0;
    const instantTotalCount = Object.keys(effectiveStudentAttendance).length;
    const instantPaymentStatus: PaymentStatus =
      instantPaidCount === 0 ? 'pending' : (instantPaidCount >= instantTotalCount ? 'paid' : 'partial');
    const instantAmountPaid = instantStudentPayments
      ? Object.values(instantStudentPayments).reduce((sum, e) => sum + (e.amount || 0), 0)
      : 0;

    // X-P1-1: the saved top-level attendance must follow the per-student
    // map — a group where everyone is marked absent must not be saved
    // as 'present'. An empty map means nobody was marked (the UI shows
    // that as present), so it stays 'present'.
    const recordedAttendance: AttendanceStatus =
      Object.keys(effectiveStudentAttendance).length > 0 &&
      Object.values(effectiveStudentAttendance).every((att) => att === 'absent')
        ? 'absent'
        : 'present';

    if (existingLesson) {
      if (mode === 'start_live') {
        /* confetti removed */
        updateLesson(existingLesson.id, { status: 'in_progress' }, existingLesson);
        // G8: a second live timer is refused while another lesson's timer
        // runs — the lesson still opens (in_progress, 0:00 timer) but the
        // teacher must be told why its timer did not start.
        if (!startActiveLessonTimer(existingLesson)) {
          triggerToast(_t('في حصة تانية شغالة دلوقتي — مؤقتها لسه شغال. خلّصها أو وقّفها الأول وبعدين ابدأ دي.', 'Another lesson timer is still running — finish or pause it first, then start this one.', 'Ein anderer Lektionstimer läuft noch — bitte zuerst beenden oder pausieren.'));
        }
        openLessonControl(existingLesson);
        onClose();
        return;
      } else {
        // Save report to the existing lesson instead of creating duplicate
        saveLessonReport(existingLesson.id, {
          attendanceStatus: recordedAttendance,
          studentAttendance: effectiveStudentAttendance,
          homeworkStatus,
          homeworkTitle,
          homeworkDescription,
          quizScore,
          examScore,
          // R1-11 (2026-12-06): no participation input exists in this modal —
          // a fabricated 100/100 must never be saved. Omitted = no score.
          paymentStatus: instantPaymentStatus,
          amountPaid: instantAmountPaid,
          studentPayments: instantStudentPayments,
          teacherNotes,
          savedAt: new Date().toISOString()
        }, undefined, undefined, existingLesson);
        updateLesson(existingLesson.id, { status: 'completed' }, existingLesson);
        /* confetti removed */
        onClose();
        return;
      }
    }

    // 2. No duplicate exists, create new Lesson object in context with a collision-proof ID
    const randomSuffix = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID().slice(0, 8) : Math.random().toString(36).substring(2, 8);
    const newLessonId = `l_spont_${Date.now()}_${randomSuffix}`;
    const selectedGroupCycle = selectedGroup ? getGroupCycleInfo(selectedGroup, getFullLessonsSnapshot(), language) : null;

    const newLessonData = {
      id: newLessonId,
      groupId: targetGroupId,
      groupName: targetGroupName,
      studentId: targetStudentId || undefined,
      studentName: targetStudentName || undefined,
      title: targetTitle,
      date: lessonDate,
      time: startTime,
      durationMinutes: Number(durationMinutes),
      type: lessonType,
      grade,
      sessionNumber: selectedGroupCycle ? selectedGroupCycle.currentSessionNumber : 1,
      totalSessionsInPackage: selectedGroupCycle ? selectedGroupCycle.sessionCount : (selectedGroup?.sessionCount || 4),
      status: (mode === 'start_live' ? 'in_progress' : 'completed') as any,
      paymentStatus: 'unpaid' as PaymentStatus,
      amountDue,
      amountPaid: 0,
      meetingLink: lessonType === 'online'
        ? resolveActiveMeetingLinkForLesson({
            group: selectedGroup,
            lesson: { groupId: targetGroupId, date: lessonDate, time: startTime },
            groupWeeklySessions,
            defaultZoomLink: profile.defaultZoomLink
          })
        : undefined,
      locationAddress: lessonType === 'offline' ? (selectedGroup?.address || '') : undefined
    };

    // Add directly using custom context dispatch via addLesson logic or custom trigger
    const addedLessons = addLesson(newLessonData, 1);
    const addedLesson = addedLessons[0] || newLessonData;

    if (mode === 'start_live') {
      // Launch live timer & control modal immediately
      /* confetti removed */
      // G8: see the existing-lesson branch above — a refused second timer
      // still opens the lesson, with a toast explaining the timer stayed off.
      if (!startActiveLessonTimer(addedLesson)) {
        triggerToast(_t('في حصة تانية شغالة دلوقتي — مؤقتها لسه شغال. خلّصها أو وقّفها الأول وبعدين ابدأ دي.', 'Another lesson timer is still running — finish or pause it first, then start this one.', 'Ein anderer Lektionstimer läuft noch — bitte zuerst beenden oder pausieren.'));
      }
      openLessonControl(addedLesson);
      onClose();
    } else {
      // Save completed report immediately
      // P2 (fifth-pass 2026-12-07): pass the just-created lesson as the
      // 5th `lessonSnapshot` argument. addLesson persists through the
      // queued updateFullLessonsStorage, so in this same tick the lesson
      // is not yet in fullLessonsRef/lessons state and saveLessonReport
      // would resolve no target and silently drop the whole report. Every
      // other create-then-save call site passes the snapshot
      // (LessonControlModal, TodaysProgressTimeline,
      // teacherCommandExecutors); this was the only one that omitted it.
      saveLessonReport(addedLesson.id, {
        attendanceStatus: recordedAttendance,
        studentAttendance: effectiveStudentAttendance,
        homeworkStatus,
        homeworkTitle,
        homeworkDescription,
        quizScore,
        examScore,
        // R1-11 (2026-12-06): no participation input exists in this modal —
        // a fabricated 100/100 must never be saved. Omitted = no score.
        paymentStatus: instantPaymentStatus,
        amountPaid: instantAmountPaid,
        studentPayments: instantStudentPayments,
        teacherNotes,
        savedAt: new Date().toISOString()
      }, undefined, undefined, addedLesson);

      /* confetti removed */
      onClose();
    }
  };

  return (
    <div 
      onClick={onClose} 
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center pt-[max(24px,env(safe-area-inset-top,24px))] overflow-y-auto p-0 sm:p-4 pb-0"
    >
      <div role="dialog" aria-modal="true" aria-label={t('sofort_title')} 
        onClick={(e) => e.stopPropagation()} 
        className="bg-surface border border-surface-border rounded-t-[28px] sm:rounded-2xl pb-safe-bottom sm:pb-0 mb-0 max-h-[calc(100dvh-max(24px,env(safe-area-inset-top,24px)))] overflow-y-auto overscroll-contain w-full max-w-xl shadow-2xl overflow-x-hidden animate-scale-up space-y-0"
      >
        <div data-sheet-handle className="w-10 h-1 bg-surface-border rounded-full mx-auto mt-2.5 mb-1 sm:hidden shrink-0" />
        
        {/* Header */}
        <div className="bg-surface border-b border-surface-border px-4 py-3 sm:px-5 sm:py-3.5 flex items-center justify-between text-text-main shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 bg-primary-soft text-primary rounded-xl border border-primary-border/60 flex items-center justify-center shrink-0">
              <Zap className="w-4 h-4" />
            </div>
            <div className="flex items-center gap-2">
              <h2 className="text-sm font-bold text-text-main">{t('sofort_title')}</h2>
              <span className="text-[11px] font-semibold text-primary">
                · {t('sofort_badge')}
              </span>
            </div>
          </div>

          <button aria-label={_t('إغلاق', 'Close', 'Schließen')}
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center text-text-muted hover:text-text-main hover:bg-surface-hover rounded-xl transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleStartLesson} className="p-4 sm:p-5 space-y-3.5 sm:space-y-4 max-h-[78vh] overflow-y-auto">
          {/* Target Selector: Group vs Student */}
          <div className="grid grid-cols-2 gap-1 bg-surface-hover p-1 rounded-xl border border-surface-border text-xs font-bold">
            <button
              type="button"
              onClick={() => {
                setTargetType('group');
                if (filteredGroups[0]) handleSelectGroup(filteredGroups[0].id);
                else if (activeGroups[0]) handleSelectGroup(activeGroups[0].id);
              }}
              className={`min-h-[44px] py-1.5 rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer border ${
                targetType === 'group' 
                  ? 'bg-surface border-surface-border text-primary shadow-2xs' 
                  : 'border-transparent text-text-muted hover:text-text-main hover:bg-surface/50'
              }`}
            >
              <Users className="w-4 h-4" />
              <span>{t('students_group')} ({activeGroups.length})</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setTargetType('student');
                if (activeStudents[0]) handleSelectStudent(activeStudents[0].id);
              }}
              className={`min-h-[44px] py-1.5 rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer border ${
                targetType === 'student' 
                  ? 'bg-surface border-surface-border text-primary shadow-2xs' 
                  : 'border-transparent text-text-muted hover:text-text-main hover:bg-surface/50'
              }`}
            >
              <User className="w-4 h-4" />
              <span>{t('students_individual')} ({activeStudents.length})</span>
            </button>
          </div>

          {/* List of Groups / Students */}
          {targetType === 'group' ? (
            <div className="space-y-2">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
                <label className="text-xs font-bold text-text-main">
                  {_t('اختر المجموعة:', 'Select Group:', 'Gruppe auswählen:')}
                </label>
                <span className="text-[11px] text-primary font-bold tabular-nums">
                  {filteredGroups.length} {_t(`من ${activeGroups.length} مجموعة`, `of ${activeGroups.length} groups`, `von ${activeGroups.length} Gruppen`)}
                </span>
              </div>

              {/* DAILY FILTER FOR GROUPS IN MODAL */}
              <div className="flex items-center gap-1 bg-surface-hover p-1 rounded-xl border border-surface-border overflow-x-auto no-scrollbar text-xs font-bold">
                <button
                  type="button"
                  onClick={() => setSelectedDayFilter('all')}
                  className={`min-h-[44px] px-2.5 py-1 rounded-lg text-[11px] transition-all cursor-pointer shrink-0 border ${
                    selectedDayFilter === 'all'
                      ? 'bg-surface border-surface-border text-primary shadow-2xs'
                      : 'border-transparent text-text-muted hover:text-text-main hover:bg-surface/50'
                  }`}
                >
                  {_t('كل الأيام', 'All Days', 'Alle Tage')}
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedDayFilter('today')}
                  className={`min-h-[44px] px-2.5 py-1 rounded-lg text-[11px] transition-all cursor-pointer shrink-0 flex items-center gap-1 border ${
                    selectedDayFilter === 'today'
                      ? 'bg-surface border-surface-border text-primary shadow-2xs'
                      : 'border-transparent text-primary/90 hover:bg-surface/50'
                  }`}
                >
                  <span>{_t('اليوم', 'Today', 'Heute')}</span>
                  <span className="text-[10px] font-mono opacity-80">({GERMAN_WEEKDAYS.find(w => w.dayNum === new Date().getDay())?.short})</span>
                </button>
                {GERMAN_WEEKDAYS.map(w => (
                  <button
                    key={w.short}
                    type="button"
                    onClick={() => setSelectedDayFilter(w.short)}
                    className={`min-h-[44px] px-2.5 py-1 rounded-lg text-[11px] transition-all cursor-pointer shrink-0 border ${
                      selectedDayFilter === w.short || selectedDayFilter === w.full
                        ? 'bg-surface border-surface-border text-primary shadow-2xs'
                        : 'border-transparent text-text-muted hover:text-text-main hover:bg-surface/50'
                    }`}
                  >
                    {w.short}
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-44 overflow-y-auto pr-1">
                {filteredGroups.length === 0 ? (
                  <div className="col-span-2 p-4 text-center text-xs text-text-muted bg-surface-hover/50 rounded-xl border border-surface-border">
                    {_t('لا توجد مجموعات لهذا اليوم المحدد.', 'No groups found for the selected day.', 'Keine Gruppen für den ausgewählten Tag gefunden.')}
                  </div>
                ) : (
                  filteredGroups.map((g) => {
                    const isSelected = selectedGroupId === g.id;
                    const groupStsCount = activeStudents.filter(s => idKey27(s.groupId) === idKey27(g.id)).length;
                    const cycleInfo = getGroupCycleInfo(g, getFullLessonsSnapshot(), language);

                    return (
                      <button
                        key={g.id}
                        type="button"
                        onClick={() => handleSelectGroup(g.id)}
                        className={`p-3 rounded-xl border text-start transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                          isSelected 
                            ? 'bg-primary-soft border-primary-border shadow-2xs' 
                            : 'bg-surface-hover/60 border-surface-border hover:border-primary/40'
                        }`}
                      >
                        <div className="min-w-0 flex-1">
                          <span className="text-xs font-bold text-text-main block truncate">
                            {g.name}
                          </span>
                          <span className="text-[11px] text-text-muted font-medium block mt-0.5 truncate">
                            {g.grade} · {groupStsCount} {language === 'ar' ? 'طلاب' : language === 'de' ? 'Schüler' : 'Students'}
                            {!cycleInfo.isPerLesson ? ` · ${cycleInfo.label}` : ` · ${_t('محاسبة بالحصة', 'Per Session', 'Pro Sitzung')}`}
                          </span>
                        </div>

                        {isSelected && (
                          <CheckCircle2 className="w-4 h-4 text-primary shrink-0" />
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            </div>
          ) : (
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-text-main">
                Wählen Sie den Schüler für Einzelunterricht:
              </label>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-44 overflow-y-auto pr-1">
                {activeStudents.map((s) => {
                  const isSelected = selectedStudentId === s.id;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => handleSelectStudent(s.id)}
                      className={`p-3 rounded-xl border text-start transition-colors cursor-pointer flex items-center justify-between gap-2 ${
                        isSelected 
                          ? 'bg-primary-soft border-primary-border shadow-2xs' 
                          : 'bg-surface-hover/60 border-surface-border hover:border-primary/40'
                      }`}
                    >
                      <div className="min-w-0">
                        <span className="text-xs font-bold text-text-main block truncate">
                          {s.name}
                        </span>
                        <span className="text-[11px] text-text-muted font-medium block">
                          {s.grade}
                        </span>
                      </div>

                      {isSelected && (
                        <CheckCircle2 className="w-4 h-4 text-primary shrink-0" />
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* Time & Configuration Card */}
          <div className="bg-surface-hover/40 p-3.5 rounded-xl border border-surface-border space-y-2.5">
            <h4 className="text-xs font-bold text-text-main flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-primary" />
              <span>Lektions-Einstellungen</span>
            </h4>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div>
                <label htmlFor="fld-startlessonnowmodal-1" className="block text-[11px] font-semibold text-text-muted mb-1">Datum</label>
                <input id="fld-startlessonnowmodal-1"
                  type="date"
                  value={lessonDate}
                  onChange={(e) => setLessonDate(e.target.value)}
                  className="w-full min-h-[44px] p-2 bg-surface border border-surface-border rounded-xl font-semibold text-text-main"
                />
              </div>

              <div>
                <label htmlFor="fld-startlessonnowmodal-2" className="block text-[11px] font-semibold text-text-muted mb-1">Startzeit</label>
                <input id="fld-startlessonnowmodal-2"
                  type="time"
                  value={startTime}
                  onChange={(e) => setStartTime(e.target.value)}
                  className="w-full min-h-[44px] p-2 bg-surface border border-surface-border rounded-xl font-semibold text-text-main"
                />
              </div>

              <div>
                <label htmlFor="fld-startlessonnowmodal-3" className="block text-[11px] font-semibold text-text-muted mb-1">Dauer (Min)</label>
                <select id="fld-startlessonnowmodal-3"
                  value={durationMinutes}
                  onChange={(e) => setDurationMinutes(Number(e.target.value))}
                  className="w-full min-h-[44px] p-2 bg-surface border border-surface-border rounded-xl font-semibold text-text-main"
                >
                  <option value={30}>30 Min</option>
                  <option value={45}>45 Min</option>
                  <option value={60}>60 Min (1 Std)</option>
                  <option value={90}>90 Min (1.5 Std)</option>
                  <option value={120}>120 Min (2 Std)</option>
                </select>
              </div>

              <div>
                <label htmlFor="fld-startlessonnowmodal-4" className="block text-[11px] font-semibold text-text-muted mb-1">Typ</label>
                <select id="fld-startlessonnowmodal-4"
                  value={lessonType}
                  onChange={(e) => setLessonType(e.target.value as LessonType)}
                  className="w-full min-h-[44px] p-2 bg-surface border border-surface-border rounded-xl font-semibold text-text-main"
                >
                  <option value="online">Online (Zoom/Meet)</option>
                  <option value="offline">Präsenz (Offline)</option>
                </select>
              </div>
            </div>
          </div>

          {/* Mode Selector: Live Timer vs Record Directly */}
          <div className="space-y-2">
            <label className="text-xs font-bold text-text-main">
              Aktion ausführen:
            </label>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setMode('start_live')}
                className={`p-3 rounded-xl border text-start transition-colors cursor-pointer ${
                  mode === 'start_live'
                    ? 'bg-primary-soft border-primary-border text-text-main shadow-2xs'
                    : 'bg-surface-hover/40 border-surface-border text-text-muted hover:text-text-main'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-bold">
                  <Play className="w-3.5 h-3.5 text-primary fill-current" />
                  <span>Jetzt Live starten</span>
                </div>
                <p className="text-[11px] text-text-muted mt-1 leading-normal">
                  Öffnet die Live-Stoppuhr und das Lektions-Steuerungscenter.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setMode('record_completed')}
                className={`p-3 rounded-xl border text-start transition-colors cursor-pointer ${
                  mode === 'record_completed'
                    ? 'bg-primary-soft border-primary-border text-text-main shadow-2xs'
                    : 'bg-surface-hover/40 border-surface-border text-text-muted hover:text-text-main'
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-bold">
                  <CheckCircle2 className="w-3.5 h-3.5 text-primary" />
                  <span>Direkt Eintragen</span>
                </div>
                <p className="text-[11px] text-text-muted mt-1 leading-normal">
                  Erfasst die Anwesenheit & Noten direkt in der Historie & Finanzen.
                </p>
              </button>
            </div>
          </div>

          {/* Additional attendance checkboxes if Recording Completed Directly */}
          {mode === 'record_completed' && attendanceStudents.length > 0 && (
            <div className="bg-surface-hover/40 p-3 rounded-xl border border-surface-border space-y-2">
              <span className="text-xs font-bold text-text-main block">
                Anwesenheit der Schüler markieren:
              </span>

              <div className="divide-y divide-surface-border rounded-xl border border-surface-border bg-surface max-h-36 overflow-y-auto">
                {attendanceStudents.map(st => {
                  const currentAtt = studentAttendance[st.id] || 'present';

                  return (
                    <div key={st.id} className="flex items-center justify-between text-xs px-3 py-2">
                      <span className="font-semibold text-text-main">{st.name}</span>

                      <div className="flex items-center gap-1 bg-surface-hover p-0.5 rounded-lg border border-surface-border">
                        <button
                          type="button"
                          onClick={() => setStudentAttendance(prev => ({ ...prev, [st.id]: 'present' }))}
                          className={`min-h-[44px] px-2.5 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                            currentAtt === 'present' 
                              ? 'bg-surface text-primary shadow-2xs' 
                              : 'text-text-muted hover:text-text-main'
                          }`}
                        >
                          Anwesend
                        </button>

                        <button
                          type="button"
                          onClick={() => setStudentAttendance(prev => ({ ...prev, [st.id]: 'absent' }))}
                          className={`min-h-[44px] px-2.5 rounded-md text-[11px] font-bold transition-colors cursor-pointer ${
                            currentAtt === 'absent' 
                              ? 'bg-surface text-rose-600 dark:text-rose-400 shadow-2xs' 
                              : 'text-text-muted hover:text-text-main'
                          }`}
                        >
                          Abwesend
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {/* Action Button */}
          <button
            type="submit"
            className="w-full min-h-[44px] py-2.5 bg-primary hover:bg-primary-hover text-primary-fg font-bold text-xs rounded-xl shadow-2xs transition-all flex items-center justify-center gap-2 cursor-pointer active:scale-[0.99]"
          >
            <Zap className="w-3.5 h-3.5 fill-current" />
            <span>
              {mode === 'start_live' ? 'Lektion Jetzt Live Starten' : 'Lektion Speichern & in Finanzen/Historie Buchen'}
            </span>
          </button>
        </form>

      </div>
    </div>
  );
};
