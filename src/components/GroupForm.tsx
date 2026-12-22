import React, { useState } from 'react';
import { Group, GradeLevel, LessonType, PaymentCycle, ScheduleRecurrence } from '../types';
import { PREDEFINED_GRADES, COURSE_LEVELS, SCHOOL_GRADES } from '../data/initialData';
import { useApp } from '../context/AppContext';
import { Video, MapPin, DollarSign, Calendar, Sparkles, Repeat, Check, Info } from 'lucide-react';
import { isGroupPerLesson, resolveDefaultGrade } from '../utils/lessonUtils';
import { getCurrentAlternatingWeek, biweeklyStartsThisWeek } from '../utils/scheduleUtils';
import { detectMeetingLinkPlatform, getGroupOnlinePlatform } from '../utils/groupPlatformUtils';
import { resolveGroupInviteLink } from '../utils/phoneUtils';

export interface GroupFormData {
  name: string;
  grade: GradeLevel;
  type: LessonType;
  paymentCycle: PaymentCycle;
  paymentModel?: 'per_session' | 'package';
  monthlyPackagePrice: number;
  pricePerSession: number;
  sessionCount: number;
  startingSessionNumber: number;
  defaultFinanceAccountId?: string;
  scheduleRecurrence: ScheduleRecurrence;
  scheduleDays: string[];
  scheduleTime: string;
  dayTimes: Record<string, string>;
  zoomLink: string;
  meetLink: string;
  onlinePlatform: 'zoom' | 'meet';
  address: string;
  color: string;
  lessonDurationMinutes: number;
  whatsAppGroupLink: string;
}

interface GroupFormProps {
  initialData?: Partial<Group>;
  onSubmit: (data: GroupFormData) => void;
  isEdit?: boolean;
  children?: React.ReactNode;
  className?: string;
}

// Round22: variant stored tokens seed canonical form state (an
// ' Offline ' group kept its address/link fields straight); boolean
// money/count is never 1, grouped-string money/count reads.
const TOK35: Record<string, string> = { 'تم_استلام_الكاش': 'paid', 'money_is_in': 'paid', 'transfer_arrived': 'paid', 'geld_überwiesen': 'paid', 'قبضت_الفلوس': 'paid', 'bill_still_open': 'not_paid', 'ما_دفعوش_لسه': 'not_paid', 'payment_overdue': 'not_paid', 'دفعت_عشره_في_الميه': 'partial', 'دفعت_عشرة_في_المية': 'partial', 'ten_percent_paid': 'partial', 'zehn_prozent_bezahlt': 'partial', 'دفعت_حته_صغيره': 'partial', 'دفعت_حتة_صغيرة': 'partial', 'جزء_صغير_اتدفع': 'partial', 'كانت_حاضره_في_الحصه': 'present', 'كانت_حاضرة_في_الحصة': 'present', 'attended_the_session': 'present', 'حضرت_من_أول_الحصه': 'present', 'حضرت_من_اول_الحصه': 'present', 'ما_حضرتش_السيشن': 'absent', 'حصه_ويبكس': 'online', 'حصة_ويبكس': 'online', 'webex_lesson': 'online', 'per_webex': 'online', 'facebook_live_lesson': 'online', 'حصه_في_المدرسه': 'offline', 'حصة_في_المدرسة': 'offline', 'in_der_schule': 'offline', 'at_school_lesson': 'offline', 'الحصه_اتلغت_من_عندي': 'cancelled', 'الحصة_اتلغت_من_عندي': 'cancelled', 'lesson_got_cancelled': 'cancelled', 'stunde_wurde_abgesagt': 'cancelled', 'الدرس_اتكنسل': 'cancelled', 'الحصه_دي_هديه': 'exempted', 'الحصة_دي_هدية': 'exempted', 'بدون_مقابل_مادي': 'exempted', 'ohne_bezahlung': 'exempted', 'دروس_خصوصيه': 'income', 'دروس_خصوصية': 'income', 'private_lessons_income': 'income', 'nachhilfeeinnahmen': 'income', 'مصاريف_سفر': 'expense', 'travel_expenses': 'expense', 'reisekosten': 'expense', 'مصاريف_علاج': 'expense', 'كل_سبعتاشر_يوم': 'every_17_days', 'every_seventeen_days': 'every_17_days', 'alle_siebzehn_tage': 'every_17_days', 'كل_سبعتاشر_شهر': 'every_17_months', 'every_seventeen_months': 'every_17_months', 'alle_siebzehn_monate': 'every_17_months', 'كل_تمنتاشر_يوم': 'every_18_days', 'every_eighteen_days': 'every_18_days', 'alle_achtzehn_tage': 'every_18_days', 'كل_سبعين_يوم': 'every_70_days', 'every_seventy_days': 'every_70_days', 'alle_siebzig_tage': 'every_70_days', /* R57 lessons */ 'money_arrived': 'paid', 'payment_went_through': 'paid', 'تمت_عملية_الدفع': 'paid', 'تمت_عمليه_الدفع': 'paid', 'transfer_completed': 'paid', 'التحويل_تم': 'paid', 'استلمت_كاش': 'paid', 'geld_ist_da': 'paid', 'الفلوس_جت': 'paid', 'payment_still_outstanding': 'not_paid', 'لسه_ما_دفعوش': 'not_paid', 'awaiting_transfer': 'not_paid', 'invoice_unpaid': 'not_paid', 'الفاتورة_غير_مدفوعة': 'not_paid', 'الفاتوره_غير_مدفوعه': 'not_paid', 'no_payment_yet': 'not_paid', 'لسه_مفيش_دفع': 'not_paid', 'paid_a_fifth': 'partial', 'دفعت_الخمس': 'partial', 'twenty_percent_paid': 'partial', 'zwanzig_prozent_bezahlt': 'partial', 'دفعت_حتة_منها': 'partial', 'دفعت_حته_منها': 'partial', 'دفع_جزئي_من_المبلغ': 'partial', 'was_in_the_session': 'present', 'كانت_في_السيشن': 'present', 'حضرت_السيشن': 'present', 'joined_the_session': 'present', 'war_in_der_stunde': 'present', 'دخلت_الحصة': 'present', 'دخلت_الحصه': 'present', 'ما_ظهرتش': 'absent', 'غابت_عن_السيشن': 'absent', 'ما_دخلتش_الحصة': 'absent', 'ما_دخلتش_الحصه': 'absent', 'signal_lesson': 'online', 'حصة_سيجنال': 'online', 'حصه_سيجنال': 'online', 'per_signal': 'online', 'حصة_سكايب': 'online', 'حصه_سكايب': 'online', 'per_skype': 'online', 'حصة_أونلاين_على_زووم': 'online', 'حصه_أونلاين_علي_زووم': 'online', 'حصه_اونلاين_علي_زووم': 'online', 'حصة_في_السنتر': 'offline', 'حصه_في_السنتر': 'offline', 'vor_ort_stunde': 'offline', 'حضوري_في_السنتر': 'offline', 'im_zentrum': 'offline', 'حصة_في_المركز': 'offline', 'حصه_في_المركز': 'offline', 'الدرس_اتلغى_النهاردة': 'cancelled', 'الدرس_اتلغي_النهارده': 'cancelled', 'session_was_cancelled': 'cancelled', 'اتكنسلت_الحصة': 'cancelled', 'اتكنسلت_الحصه': 'cancelled', 'unterricht_fällt_aus': 'cancelled', 'no_charge_for_this_lesson': 'exempted', 'الحصة_دي_من_غير_حساب': 'exempted', 'الحصه_دي_من_غير_حساب': 'exempted', 'without_payment': 'exempted', 'بدون_دفع': 'exempted', 'gratis_stunde': 'exempted', 'كل_أربعتاشر_يوم': 'every_14_days', 'كل_اربعتاشر_يوم': 'every_14_days', 'every_fourteen_days': 'every_14_days', 'alle_vierzehn_tage': 'every_14_days', 'كل_أربعتاشر_شهر': 'every_14_months', 'كل_اربعتاشر_شهر': 'every_14_months', 'every_fourteen_months': 'every_14_months', 'alle_vierzehn_monate': 'every_14_months', 'كل_ستاشر_يوم': 'every_16_days', 'every_sixteen_days': 'every_16_days', 'alle_sechzehn_tage': 'every_16_days', 'كل_ستين_يوم': 'every_60_days', 'every_sixty_days': 'every_60_days', 'alle_sechzig_tage': 'every_60_days', 'بيع_مذكرات': 'income', 'notes_sales': 'income', 'skriptverkauf': 'income', 'side_income': 'income', 'دخل_جانبي': 'income', 'صيانة_لابتوب': 'expense', 'صيانه_لابتوب': 'expense', 'laptop_repair': 'expense', 'laptopreparatur': 'expense', 'مصاريف_أكل': 'expense', 'مصاريف_اكل': 'expense', /* R56 lessons */ 'amount_received_in_full': 'paid', 'تم_استلام_المبلغ_كاملا': 'paid', 'received_the_money': 'paid', 'وصلني_المبلغ': 'paid', 'payment_confirmed': 'paid', 'تم_تأكيد_الدفع': 'paid', 'zahlung_bestätigt': 'paid', 'payment_not_yet_received': 'not_paid', 'لسه_الفلوس_ما_وصلتش': 'not_paid', 'still_waiting_for_payment': 'not_paid', 'مستني_الدفع': 'not_paid', 'amount_still_pending': 'not_paid', 'المبلغ_لسه_معلق': 'not_paid', 'paid_a_third': 'partial', 'دفعت_التلت': 'partial', 'paid_one_third': 'partial', 'fifty_percent_paid': 'partial', 'fünfzig_prozent_bezahlt': 'partial', 'دفعت_شوية_منها': 'partial', 'دفعت_شويه_منها': 'partial', 'paid_a_little_of_it': 'partial', 'showed_up_for_class': 'present', 'حضرت_الحصة_كلها': 'present', 'حضرت_الحصه_كلها': 'present', 'كانت_موجودة_في_الحصة': 'present', 'كانت_موجوده_في_الحصه': 'present', 'attended_fully': 'present', 'غابت_عن_الحصة': 'absent', 'غابت_عن_الحصه': 'absent', 'war_abwesend': 'absent', 'ما_جتش_الحصة': 'absent', 'ما_جتش_الحصه': 'absent', 'skipped_the_lesson': 'absent', 'telegram_lesson': 'online', 'حصة_تيليجرام': 'online', 'حصه_تيليجرام': 'online', 'per_telegram': 'online', 'teams_lesson': 'online', 'حصة_تيمز': 'online', 'حصه_تيمز': 'online', 'google_meet_lesson': 'online', 'حصة_وجها_لوجه': 'offline', 'حصه_وجها_لوجه': 'offline', 'vor_ort_unterricht': 'offline', 'lesson_dropped': 'cancelled', 'اتلغت_حصة_النهاردة': 'cancelled', 'اتلغت_حصه_النهارده': 'cancelled', 'unterricht_abgesagt': 'cancelled', 'الحصة_اتكنسلت': 'cancelled', 'الحصه_اتكنسلت': 'cancelled', 'من_غير_مقابل': 'exempted', 'بدون_رسوم': 'exempted', 'مجانا_بالكامل': 'exempted', 'كل_تلاتاشر_يوم': 'every_13_days', 'every_thirteen_days': 'every_13_days', 'alle_dreizehn_tage': 'every_13_days', 'كل_تلاتاشر_شهر': 'every_13_months', 'every_thirteen_months': 'every_13_months', 'alle_dreizehn_monate': 'every_13_months', 'كل_خمستاشر_يوم': 'every_15_days', 'every_fifteen_days': 'every_15_days', 'alle_fünfzehn_tage': 'every_15_days', 'كل_خمسين_يوم': 'every_50_days', 'every_fifty_days': 'every_50_days', 'alle_fünfzig_tage': 'every_50_days', 'extra_income': 'income', 'بيع_كتب': 'income', 'book_sales': 'income', 'buchverkauf': 'income', 'household_expenses': 'expense', 'haushaltskosten': 'expense', 'تصليح_موبايل': 'expense', 'phone_repair': 'expense', 'handyreparatur': 'expense', /* R55 lessons */ 'zahlung_erledigt': 'paid', 'دفعته_خلاص': 'paid', 'paid_successfully': 'paid', 'erfolgreich_bezahlt': 'paid', 'betrag_eingezahlt': 'paid', 'cash_deposited': 'paid', 'أودعت_المبلغ': 'paid', 'اودعت_المبلغ': 'paid', 'balance_still_due': 'not_paid', 'عليها_مبلغ_لسه': 'not_paid', 'outstanding_balance': 'not_paid', 'لسه_ما_خلصش_الحساب': 'not_paid', 'rechnung_noch_offen': 'not_paid', 'المديونيه_لسه_قائمه': 'not_paid', 'المديونية_لسه_قائمة': 'not_paid', 'paid_two_thirds': 'partial', 'zwei_drittel_bezahlt': 'partial', 'دفعت_الربع': 'partial', 'quarter_paid': 'partial', 'ein_viertel_bezahlt': 'partial', 'دفعت_معظمها': 'partial', 'most_of_it_paid': 'partial', 'entered_the_lesson': 'present', 'war_im_unterricht': 'present', 'حضرت_الدرس': 'present', 'attended_the_class': 'present', 'am_unterricht_teilgenommen': 'present', 'nicht_teilgenommen': 'absent', 'ما_حضرتش_الدرس': 'absent', 'missed_the_lesson': 'absent', 'stunde_verpasst': 'absent', 'whatsapp_call_lesson': 'online', 'discord_lesson': 'online', 'حصه_ديسكورد': 'online', 'حصة_ديسكورد': 'online', 'meet_unterricht': 'online', 'حصه_واتساب': 'online', 'حصة_واتساب': 'online', 'per_whatsapp': 'online', 'الحصه_مش_هتتعمل': 'cancelled', 'الحصة_مش_هتتعمل': 'cancelled', 'lesson_will_not_take_place': 'cancelled', 'stunde_entfällt': 'cancelled', 'الدرس_مش_هيتعمل': 'cancelled', 'no_lesson_this_week': 'cancelled', 'مفيش_درس_الأسبوع_ده': 'cancelled', 'أول_حصه_مجانا': 'exempted', 'أول_حصة_مجانا': 'exempted', 'first_lesson_free': 'exempted', 'erste_stunde_gratis': 'exempted', 'حصه_تعارف_مجانيه': 'exempted', 'حصة_تعارف_مجانية': 'exempted', 'intro_lesson_free': 'exempted', 'كل_حداشر_يوم': 'every_11_days', 'every_eleven_days': 'every_11_days', 'alle_elf_tage': 'every_11_days', 'كل_حداشر_شهر': 'every_11_months', 'every_eleven_months': 'every_11_months', 'alle_elf_monate': 'every_11_months', 'كل_اتناشر_شهر': 'every_12_months', 'every_twelve_months': 'every_12_months', 'alle_zwölf_monate': 'every_12_months', 'كل_أربعين_يوم': 'every_40_days', 'كل_اربعين_يوم': 'every_40_days', 'every_forty_days': 'every_40_days', 'alle_vierzig_tage': 'every_40_days', 'هديه_ماليه': 'income', 'هدية_مالية': 'income', 'cash_gift': 'income', 'geldgeschenk': 'income', 'مكافأه_ماليه': 'income', 'مكافأة_مالية': 'income', 'اشتراك_جيم': 'expense', 'gym_membership': 'expense', 'مصاريف_عربيه': 'expense', 'مصاريف_عربية': 'expense', 'car_expenses': 'expense', 'autokosten': 'expense', /* R54 lessons */ 'مدفوع': 'paid', 'معلق': 'pending', 'جزئي': 'partial', 'معفي': 'exempted', 'معفى': 'exempted', 'إعفاء': 'exemption', 'غير مدفوع': 'not_paid', 'مكتملة': 'completed', 'مكتمل': 'completed', 'ملغاة': 'cancelled', 'ملغية': 'cancelled', 'مجدولة': 'scheduled', 'جارية': 'in_progress', 'حاضر': 'present', 'غائب': 'absent', 'متأخر': 'late', 'أونلاين': 'online', 'اونلاين': 'online', 'حضوري': 'offline', 'محذوف': 'deleted', 'مؤرشف': 'archived', 'مصروف': 'expense', 'مصروفات': 'expense', 'دخل': 'income', 'تحويل': 'transfer', 'نقدي': 'cash', 'كاش': 'cash', 'بنك': 'bank', 'محفظة': 'wallet', 'استثمار': 'investment', 'شهري': 'monthly', 'أسبوعي': 'weekly', 'سنوي': 'yearly', 'يومي': 'daily', 'باقة': 'package', 'بالحصة': 'per_lesson', 'مدفوعة': 'paid', 'تم_الدفع': 'paid', 'غير_مدفوع': 'not_paid', 'معفية': 'exempted', 'اعفاء': 'exemption', 'جزئيا': 'partial', 'قيد_الانتظار': 'pending', 'مقدم': 'advance_payment', 'تمت': 'completed', 'ملغي': 'cancelled', 'مجدول': 'scheduled', 'قيد_التنفيذ': 'in_progress', 'جاري': 'in_progress', 'حاضرة': 'present', 'غائبة': 'absent', 'متأخرة': 'late', 'حضور': 'present', 'غياب': 'absent', 'نشط': 'active', 'نشطة': 'active', 'بدون': 'none', canceled: 'cancelled', 'مدفوعه': 'paid', 'المدفوع': 'paid', 'paid_off': 'paid', 'معفاه': 'exempted', 'المعفي': 'exempted', 'waived': 'exempted', 'unpaid': 'not_paid', 'غير_مدفوعة': 'not_paid', 'غير_مدفوعه': 'not_paid', 'لم_يدفع': 'not_paid', 'جزئياً': 'partial', 'جزئيه': 'partial', 'ملغاه': 'cancelled', 'الملغاة': 'cancelled', 'اتلغت': 'cancelled', 'مكتمله': 'completed', 'انتهت': 'completed', 'منتهية': 'completed', 'خلصت': 'completed', 'finished': 'completed', 'غايب': 'absent', 'غايبة': 'absent', 'الغائب': 'absent', 'متاخر': 'late', 'متاخرة': 'late', 'حاضره': 'present', 'حضوريه': 'offline', 'وجها_لوجه': 'offline', 'in_person': 'offline', 'onsite': 'offline', 'face_to_face': 'offline', 'حضور_شخصي': 'offline', 'عن_بعد': 'online', 'remote': 'online', 'virtual': 'online', 'نعم': 'yes', 'لا': 'no', 'ايوه': 'yes', 'أيوه': 'yes', 'مجدوله': 'scheduled', 'جاريه': 'in_progress', 'نشطه': 'active', 'مؤرشفه': 'archived', 'محذوفه': 'deleted', 'مسددة': 'paid', 'مسدد': 'paid', 'مسدده': 'paid', 'المسددة': 'paid', 'المسدد': 'paid', 'خالصة': 'paid', 'خالص': 'paid', 'خالصه': 'paid', 'سدد': 'paid', 'تم_السداد': 'paid', settled: 'paid', cleared: 'paid', paid_in_full: 'paid', 'غير_مسددة': 'not_paid', 'غير_مسدد': 'not_paid', 'غير_مسدده': 'not_paid', 'مش_مسدد': 'not_paid', unsettled: 'not_paid', 'مجاناً': 'exempted', 'مجانا': 'exempted', 'مجاني': 'exempted', 'مجانية': 'exempted', 'مجانيه': 'exempted', 'بدون_مقابل': 'exempted', 'بلا_مقابل': 'exempted', free: 'exempted', complimentary: 'exempted', 'معفاة': 'exempted', 'بعذر': 'absent', 'معذور': 'absent', 'معذورة': 'absent', 'معذوره': 'absent', 'غياب_بعذر': 'absent', 'غائب_بعذر': 'absent', 'غائبة_بعذر': 'absent', 'غايب_بعذر': 'absent', 'بدون_عذر': 'absent', 'غير_معذور': 'absent', excused: 'absent', unexcused: 'absent', 'اعتذر': 'absent', 'اعتذار': 'absent', 'مكالمة': 'online', 'مكالمه': 'online', 'فيديو': 'online', 'مكالمة_فيديو': 'online', 'زوم': 'online', zoom: 'online', video: 'online', video_call: 'online', 'حضورية': 'offline', 'جزئية': 'partial', 'مؤرشفة': 'archived', 'محذوفة': 'deleted', 'إلغاء': 'cancelled', 'الغاء': 'cancelled', 'ألغيت': 'cancelled', 'الغيت': 'cancelled', 'منجزة': 'completed', 'منجزه': 'completed', 'أنجزت': 'completed', 'انجزت': 'completed', 'دفعها': 'paid', 'دفعت': 'paid', 'مدفوعاً': 'paid', 'مدفوعا': 'paid', 'سددت': 'paid', 'سددها': 'paid', 'paid_up': 'paid', 'لم_يتم_الدفع': 'not_paid', 'بانتظار_الدفع': 'not_paid', 'مستحق': 'not_paid', 'مستحقة': 'not_paid', 'مستحقه': 'not_paid', 'آجل': 'not_paid', 'اجل': 'not_paid', 'بالآجل': 'not_paid', 'نصف_مدفوع': 'partial', 'مدفوع_جزئياً': 'partial', 'مدفوع_جزئيا': 'partial', 'دفع_جزئي': 'partial', 'half_paid': 'partial', 'partly_paid': 'partial', 'عربون': 'advance_payment', 'دفعة_مقدمة': 'advance_payment', 'دفعه_مقدمه': 'advance_payment', 'مقدماً': 'advance_payment', 'مقدما': 'advance_payment', 'deposit': 'advance_payment', 'حضر': 'present', 'حضرت': 'present', 'موجود': 'present', 'موجودة': 'present', 'موجوده': 'present', 'غاب': 'absent', 'غابت': 'absent', 'لم_يحضر': 'absent', 'لم_تحضر': 'absent', 'غير_حاضر': 'absent', 'مش_حاضر': 'absent', 'ما_حضرش': 'absent', 'محضرش': 'absent', 'no_show': 'absent', 'تأخر': 'late', 'تاخر': 'late', 'تأخرت': 'late', 'وصل_متأخر': 'late', 'حاضر_متأخر': 'late', 'اون_لاين': 'online', 'أون_لاين': 'online', 'إنترنت': 'online', 'انترنت': 'online', 'internet': 'online', 'بالزوم': 'online', 'google_meet': 'online', 'جوجل_ميت': 'online', 'وجهاً_لوجه': 'offline', 'بالحضور': 'offline', 'شخصياً': 'offline', 'شخصيا': 'offline', 'حضور_فعلي': 'offline', 'اكتملت': 'completed', 'اكتمل': 'completed', 'تمت_الحصة': 'completed', 'خلصت_الحصة': 'completed', 'done': 'completed', 'ended': 'completed', 'تم_الإلغاء': 'cancelled', 'تم_الالغاء': 'cancelled', 'ألغيت_الحصة': 'cancelled', 'الغيت_الحصة': 'cancelled', 'اتحذفت': 'deleted', 'انحذفت': 'deleted', 'حذفت': 'deleted', 'أرشفت': 'archived', 'ارشفت': 'archived', 'في_الأرشيف': 'archived', 'قادمة': 'scheduled', 'قادمه': 'scheduled', 'مقررة': 'scheduled', 'مقرره': 'scheduled', 'upcoming': 'scheduled', 'قيد_التحصيل': 'pending', 'بانتظار': 'pending', 'بدأت': 'in_progress', 'بدات': 'in_progress', 'شغالة': 'in_progress', 'شغاله': 'in_progress', 'started': 'in_progress', 'ongoing': 'in_progress', 'كل_حصة': 'per_lesson', 'بالجلسة': 'per_lesson', 'شهرياً': 'monthly', 'شهريا': 'monthly', 'أسبوعياً': 'weekly', 'اسبوعيا': 'weekly', 'سنوياً': 'yearly', 'يومياً': 'daily', 'تم_التحصيل': 'paid', 'محصلة': 'paid', 'محصل': 'paid', 'قبضت': 'paid', 'تم_القبض': 'paid', 'مدفوع_بالكامل': 'paid', 'دفع_بالكامل': 'paid', 'سدد_بالكامل': 'paid', 'تم_استلام_المبلغ': 'paid', 'المدفوعة': 'paid', 'fully_paid': 'paid', 'payment_received': 'paid', 'prepaid': 'paid', 'مدفوع_مقدماً': 'paid', 'مش_دافع': 'not_paid', 'ما_دفعش': 'not_paid', 'مادفعش': 'not_paid', 'لم_يسدد': 'not_paid', 'ما_سددش': 'not_paid', 'مديون': 'not_paid', 'مديونة': 'not_paid', 'عليه_فلوس': 'not_paid', 'مش_مدفوعة': 'not_paid', 'متأخر_في_الدفع': 'not_paid', 'outstanding': 'not_paid', 'overdue': 'not_paid', 'معفيه': 'exempted', 'إعفاء_كامل': 'exempted', 'اعفاء_كامل': 'exempted', 'خصم_كامل': 'exempted', 'free_of_charge': 'exempted', 'no_charge': 'exempted', 'بدون_فلوس': 'exempted', 'من_غير_فلوس': 'exempted', 'على_حسابي': 'exempted', 'دفع_جزء': 'partial', 'جزء_مدفوع': 'partial', 'دفعة_جزئية': 'partial', 'سدد_جزء': 'partial', 'نص_المبلغ': 'partial', 'part_paid': 'partial', 'partially': 'partial', 'دفعة_أولى': 'advance_payment', 'دفعة_اولى': 'advance_payment', 'قسط_مقدم': 'advance_payment', 'مقدم_الحجز': 'advance_payment', 'رصيد_مقدم': 'advance_payment', 'تحت_الحساب': 'advance_payment', 'advance': 'advance_payment', 'دخل_الحصة': 'present', 'دخلت': 'present', 'انضم': 'present', 'انضمت': 'present', 'حضر_الحصة': 'present', 'joined': 'present', 'attended': 'present', 'ماجاش': 'absent', 'ما_جاش': 'absent', 'مجاش': 'absent', 'ما_حضرتش': 'absent', 'تغيب': 'absent', 'تغيبت': 'absent', 'متغيب': 'absent', 'متغيبة': 'absent', 'فاتته_الحصة': 'absent', 'فاتتها_الحصة': 'absent', 'مريض': 'absent', 'مريضة': 'absent', 'عيان': 'absent', 'عيانة': 'absent', 'sick': 'absent', 'جه_متأخر': 'late', 'جت_متأخرة': 'late', 'دخل_متأخر': 'late', 'دخلت_متأخرة': 'late', 'arrived_late': 'late', 'على_الزوم': 'online', 'عن_طريق_الزوم': 'online', 'عبر_الإنترنت': 'online', 'teams': 'online', 'microsoft_teams': 'online', 'تيمز': 'online', 'skype': 'online', 'سكايب': 'online', 'مكالمة_صوتية': 'online', 'هاتفي': 'online', 'في_السنتر': 'offline', 'بالسنتر': 'offline', 'سنتر': 'offline', 'حضور_في_السنتر': 'offline', 'in_centre': 'offline', 'لغيت': 'cancelled', 'لغيتها': 'cancelled', 'ألغيتها': 'cancelled', 'اتكنسلت': 'cancelled', 'كنسلت': 'cancelled', 'ملغيه': 'cancelled', 'الملغية': 'cancelled', 'تم_إلغاؤها': 'cancelled', 'تم_الغاؤها': 'cancelled', 'اتلغت_الحصة': 'cancelled', 'خلصنا': 'completed', 'خلصنا_الحصة': 'completed', 'الحصة_خلصت': 'completed', 'منتهيه': 'completed', 'المنتهية': 'completed', 'taught': 'completed', 'محجوزة': 'scheduled', 'محددة': 'scheduled', 'مخططة': 'scheduled', 'booked': 'scheduled', 'planned': 'scheduled', 'بدأنا': 'in_progress', 'شغالين': 'in_progress', 'في_الحصة': 'in_progress', 'live': 'in_progress', 'إيرادات': 'income', 'مدخول': 'income', 'مقبوضات': 'income', 'إيداع': 'income', 'ايداع': 'income', 'راتب': 'income', 'مرتب': 'income', 'نفقات': 'expense', 'سحب': 'expense', 'withdrawal': 'expense', 'حوالة': 'transfer', 'تحويل_بنكي': 'transfer', 'ربع_سنوي': 'quarterly', 'نصف_سنوي': 'semiannual', 'half_yearly': 'semiannual', 'كل_أسبوعين': 'biweekly', 'كل_اسبوعين': 'biweekly', 'كل_شهرين': 'every_2_months', 'مرتين_شهريا': 'semimonthly', 'مرتين_في_الشهر': 'semimonthly', 'twice_monthly': 'semimonthly', 'المسدده': 'paid', 'الملغاه': 'cancelled', 'غائبه': 'absent', 'متأخره': 'late', 'مكالمه_فيديو': 'online', 'غائبه_بعذر': 'absent', 'تمت_الحصه': 'completed', 'خلصت_الحصه': 'completed', 'ألغيت_الحصه': 'cancelled', 'الغيت_الحصه': 'cancelled', 'كل_حصه': 'per_lesson', 'بالجلسه': 'per_lesson', 'باقه': 'package', 'محفظه': 'wallet', 'تسويه': 'adjustment', 'أسبوعيا': 'weekly', 'سنويا': 'yearly', 'يوميا': 'daily', 'محصله': 'paid', 'المدفوعه': 'paid', 'مدفوع_مقدما': 'paid', 'مديونه': 'not_paid', 'مش_مدفوعه': 'not_paid', 'علي_حسابي': 'exempted', 'دفعه_جزئيه': 'partial', 'دفعه_أولي': 'advance_payment', 'دفعه_اولي': 'advance_payment', 'دخل_الحصه': 'present', 'حضر_الحصه': 'present', 'متغيبه': 'absent', 'فاتته_الحصه': 'absent', 'فاتتها_الحصه': 'absent', 'مريضه': 'absent', 'عيانه': 'absent', 'جت_متأخره': 'late', 'دخلت_متأخره': 'late', 'علي_الزوم': 'online', 'مكالمه_صوتيه': 'online', 'الملغيه': 'cancelled', 'اتلغت_الحصه': 'cancelled', 'خلصنا_الحصه': 'completed', 'الحصه_خلصت': 'completed', 'المنتهيه': 'completed', 'محجوزه': 'scheduled', 'محدده': 'scheduled', 'مخططه': 'scheduled', 'في_الحصه': 'in_progress', 'حواله': 'transfer', 'بالحصه': 'per_lesson', 'غايبه': 'absent', 'متاخره': 'late', 'bezahlt': 'paid', 'vorausbezahlt': 'paid', 'unbezahlt': 'not_paid', 'nicht_bezahlt': 'not_paid', 'offen': 'not_paid', 'fällig': 'not_paid', 'faellig': 'not_paid', 'befreit': 'exempted', 'kostenlos': 'exempted', 'gratis': 'exempted', 'teilzahlung': 'partial', 'teilweise_bezahlt': 'partial', 'anzahlung': 'advance_payment', 'abgesagt': 'cancelled', 'ausgefallen': 'cancelled', 'stattgefunden': 'completed', 'abgeschlossen': 'completed', 'geplant': 'scheduled', 'anwesend': 'present', 'abwesend': 'absent', 'krank': 'absent', 'entschuldigt': 'absent', 'verspätet': 'late', 'präsenz': 'offline', 'praesenz': 'offline', 'المكتمله': 'completed', 'الحاضر': 'present', 'الحاضره': 'present', 'الغائبه': 'absent', 'المتأخر': 'late', 'المعلق': 'pending', 'المؤرشف': 'archived', 'المحذوف': 'deleted', 'النشط': 'active', 'المجدوله': 'scheduled', 'الجاريه': 'in_progress', 'الجزئي': 'partial', 'مدفوعين': 'paid', 'مسددين': 'paid', 'حاضرين': 'present', 'غائبين': 'absent', 'مكتملين': 'completed', 'ملغيين': 'cancelled', 'معفيين': 'exempted', 'متأخرين': 'late', 'استلمت': 'paid', 'وصلني': 'paid', 'تم_الاستلام': 'paid', 'وصل_المبلغ': 'paid', 'دفع_كامل': 'paid', 'سداد_كامل': 'paid', 'تم_الدفع_بنجاح': 'paid', 'خدت_الفلوس': 'paid', 'لسه_ما_دفعش': 'not_paid', 'لسا_مدفعش': 'not_paid', 'باقي_عليه': 'not_paid', 'عليه_مبلغ': 'not_paid', 'دفع_النص': 'partial', 'دفعت_النص': 'partial', 'دفع_نصف_المبلغ': 'partial', 'مجامله': 'exempted', 'إيراد': 'income', 'ايراد': 'income', 'أرباح': 'income', 'ارباح': 'income', 'einnahmen': 'income', 'einnahme': 'income', 'مصاريف': 'expense', 'خساره': 'expense', 'ausgaben': 'expense', 'ausgabe': 'expense', 'überweisung': 'transfer', 'ueberweisung': 'transfer', 'bar': 'cash', 'كل_شهر': 'monthly', 'كل_أسبوع': 'weekly', 'كل_اسبوع': 'weekly', 'كل_يوم': 'daily', 'كل_سنه': 'yearly', 'نصف_شهري': 'semimonthly', 'fortnightly': 'biweekly', 'every_two_weeks': 'biweekly', 'täglich': 'daily', 'wöchentlich': 'weekly', 'monatlich': 'monthly', 'jährlich': 'yearly', 'vierteljährlich': 'quarterly', 'halbjährlich': 'semiannual', 'مؤجله': 'scheduled', 'مؤجل': 'scheduled', 'المؤجله': 'scheduled', 'اتأجلت': 'scheduled', 'تأجيل': 'scheduled', postponed: 'scheduled', rescheduled: 'scheduled', deferred: 'scheduled', verschoben: 'scheduled', verlegt: 'scheduled', held: 'completed', conducted: 'completed', delivered: 'completed', gehalten: 'completed', 'durchgeführt': 'completed', paid_in_cash: 'paid', cash_paid: 'paid', received: 'paid', collected: 'paid', settled_up: 'paid', erhalten: 'paid', eingegangen: 'paid', partially_paid: 'partial', comped: 'exempted', in_arrears: 'not_paid', balance_due: 'not_paid', amount_due: 'not_paid', 'überfällig': 'not_paid', ueberfaellig: 'not_paid', ausstehend: 'not_paid', payment_pending: 'pending', tardy: 'late', on_time: 'present', 'pünktlich': 'present', puenktlich: 'present', absentee: 'absent', unentschuldigt: 'absent', fehlend: 'absent', distance_learning: 'online', e_learning: 'online', webinar: 'online', on_campus: 'offline', at_center: 'offline', at_centre: 'offline', classroom: 'offline', 'في_الفصل': 'offline', 'بالمدرسه': 'offline', salary: 'income', bonus: 'income', 'مكافأه': 'income', 'استرداد': 'income', rent: 'expense', 'إيجار': 'expense', 'ايجار': 'expense', 'فواتير': 'expense', 'مواصلات': 'expense', every_month: 'monthly', every_week: 'weekly', every_day: 'daily', every_year: 'yearly', alle_zwei_wochen: 'biweekly', zweimal_monatlich: 'semimonthly', '14_tägig': 'biweekly', 'كل_يومين': 'every_2_days', 'مرتين_في_الأسبوع': 'twice_weekly', 'مرتين_في_الاسبوع': 'twice_weekly', 'مرتين_أسبوعيا': 'twice_weekly', 'مرتين_اسبوعيا': 'twice_weekly', twice_a_week: 'twice_weekly', cancelled_by_student: 'cancelled', cancelled_by_teacher: 'cancelled', cancelled_by_parent: 'cancelled', canceled_by_student: 'cancelled', canceled_by_teacher: 'cancelled', canceled_by_parent: 'cancelled', in_session: 'in_progress', left_early: 'present', 'مشي_بدري': 'present', 'حضر_نص_الحصه': 'present', partial_attendance: 'present', refunded: 'not_paid', void: 'not_paid', voided: 'not_paid', 'تم_الاسترداد': 'not_paid', charged: 'not_paid', invoiced: 'not_paid', billed: 'not_paid', to_be_paid: 'not_paid', yet_to_pay: 'not_paid', pay_later: 'not_paid', 'لسه_هيدفع': 'not_paid', 'هيدفع_بعدين': 'not_paid', waived_fee: 'exempted', fee_waived: 'exempted', on_hold: 'pending', paused: 'pending', frozen: 'pending', 'معلقه': 'pending', 'موقوفه': 'pending', 'مجمده': 'pending', every_2_weeks: 'biweekly', every_other_week: 'biweekly', alle_2_wochen: 'biweekly', every_fortnight: 'biweekly', every_other_month: 'every_2_months', semi_annual: 'semiannual', 'كل_نصف_سنه': 'semiannual', 'كل_ربع_سنه': 'quarterly', jeden_monat: 'monthly', jede_woche: 'weekly', jeden_tag: 'daily', jedes_jahr: 'yearly', '3_times_a_week': 'thrice_weekly', three_times_a_week: 'thrice_weekly', 'ثلاث_مرات_أسبوعيا': 'thrice_weekly', 'ثلاث_مرات_اسبوعيا': 'thrice_weekly', 'كل_٣_أيام': 'every_3_days', 'كل_3_أيام': 'every_3_days', 'كل_٣_ايام': 'every_3_days', 'كل_3_ايام': 'every_3_days', 'كل_ثلاثه_أيام': 'every_3_days', 'كل_ثلاثه_ايام': 'every_3_days', gift: 'income', 'هديه': 'income', commission: 'income', 'عموله': 'income', taxes: 'expense', 'ضرائب': 'expense', insurance: 'expense', 'تأمين': 'expense', subscription: 'expense', 'اشتراك': 'expense', utilities: 'expense', 'مرافق': 'expense', 'كهرباء': 'expense', food: 'expense', 'طعام': 'expense', health: 'expense', 'علاج': 'expense', shopping: 'expense', 'تسوق': 'expense', travel: 'expense', 'سفر': 'expense', fees: 'expense', 'رسوم': 'expense', penalty: 'expense', 'غرامه': 'expense', donation: 'expense', 'تبرع': 'expense', fully_settled: 'paid', all_paid: 'paid', payment_complete: 'paid', payment_completed: 'paid', balance_cleared: 'paid', zero_balance: 'paid', no_balance_due: 'paid', nothing_due: 'paid', 'تمت_التسويه': 'paid', 'اتسددت': 'paid', 'اتسدد': 'paid', 'خلص_اللي_عليه': 'paid', 'خلصت_اللي_عليها': 'paid', 'مفيش_عليه_حاجه': 'paid', 'مفيش_عليها_حاجه': 'paid', overpaid: 'paid', 'دفع_زياده': 'paid', 'دفعت_زياده': 'paid', awaiting_payment: 'not_paid', pending_payment: 'not_paid', due_now: 'not_paid', will_pay: 'not_paid', promised_to_pay: 'not_paid', 'وعد_يدفع': 'not_paid', 'وعدت_تدفع': 'not_paid', 'لسه_عليه': 'not_paid', 'لسه_عليها': 'not_paid', 'متبقي_عليه': 'not_paid', 'متبقي_عليها': 'not_paid', refunded_to_parent: 'not_paid', partly_settled: 'partial', 'دفع_جزء_من_المبلغ': 'partial', 'دفعت_جزء_من_المبلغ': 'partial', 'سدد_نصها': 'partial', 'سددت_نصها': 'partial', partially_refunded: 'partial', scholarship: 'exempted', 'منحه': 'exempted', 'منحه_كامله': 'exempted', on_the_house: 'exempted', 'ضيافه': 'exempted', courtesy: 'exempted', called_off: 'cancelled', no_lesson: 'cancelled', 'مفيش_حصه': 'cancelled', 'ما_فيش_حصه': 'cancelled', lesson_done: 'completed', wrapped_up: 'completed', 'تمت_الحصه_بنجاح': 'completed', to_be_held: 'scheduled', 'لسه_هتتاخد': 'scheduled', 'لسه_هيتاخد': 'scheduled', came_late: 'late', 'وصلت_متأخره': 'late', 'وصلت_متاخره': 'late', excused_absence: 'absent', 'غياب_مبرر': 'absent', 'من_البيت': 'online', in_the_classroom: 'offline', cashback: 'income', groceries: 'expense', transportation: 'expense', medical: 'expense', education: 'expense', clothing: 'expense', entertainment: 'expense', charity: 'expense', loan_repayment: 'expense', 'زكاه': 'expense', 'صدقه': 'expense', 'بقاله': 'expense', 'أدويه': 'expense', 'ادويه': 'expense', 'ملابس': 'expense', 'ترفيه': 'expense', 'قسط': 'expense', 'مصاريف_مدرسه': 'expense', twice_a_month: 'semimonthly', once_a_week: 'weekly', once_a_month: 'monthly', 'مره_في_الأسبوع': 'weekly', 'مره_في_الاسبوع': 'weekly', 'مره_في_الشهر': 'monthly', einmal_pro_woche: 'weekly', einmal_im_monat: 'monthly', zweimal_im_monat: 'semimonthly', every_quarter: 'quarterly', twice_a_year: 'semiannual', 'مرتين_في_السنه': 'semiannual', 'تم_الدفع_بالكامل': 'paid', beglichen: 'paid', ausgeglichen: 'paid', unpaid_balance: 'not_paid', still_owes: 'not_paid', 'لسه_مدفعش': 'not_paid', noch_offen: 'not_paid', paid_half: 'partial', 'دفع_النصف': 'partial', 'fällt_aus': 'cancelled', faellt_aus: 'cancelled', fertig: 'completed', 'الجايه': 'scheduled', bevorstehend: 'scheduled', arrived_on_time: 'present', 'حضر_في_معاده': 'present', via_zoom: 'online', per_zoom: 'online', 'علي_زووم': 'online', vor_ort: 'offline', alle_zwei_monate: 'every_2_months', semi_monthly: 'semimonthly', once_a_year: 'yearly', einmal_pro_jahr: 'yearly', '4_times_a_month': 'four_times_monthly', four_times_a_month: 'four_times_monthly', 'أربع_مرات_في_الشهر': 'four_times_monthly', 'اربع_مرات_في_الشهر': 'four_times_monthly', interest: 'income', 'فوائد': 'income', dividend: 'income', pension: 'income', 'معاش': 'income', mortgage: 'expense', 'بنزين': 'expense', fuel: 'expense', parking: 'expense', 'صيانه': 'expense', maintenance: 'expense', 'حضانه': 'expense', childcare: 'expense', 'فاتوره': 'expense', bill: 'expense', 'كهربا': 'expense', 'مياه': 'expense', 'غاز': 'expense', 'تم_تحويل_المبلغ': 'paid', 'حول_المبلغ': 'paid', 'المبلغ_وصل': 'paid', 'استلمت_المبلغ': 'paid', cash_received: 'paid', money_received: 'paid', transfer_received: 'paid', 'لم_يتم_السداد': 'not_paid', payment_outstanding: 'not_paid', balance_outstanding: 'not_paid', still_to_pay: 'not_paid', offener_betrag: 'not_paid', noch_zu_zahlen: 'not_paid', 'غير_مسدد_بعد': 'not_paid', 'دفع_جزء_وباقي_جزء': 'partial', partial_payment_made: 'partial', paid_part: 'partial', 'معفي_من_الدفع': 'exempted', 'لا_يوجد_مبلغ_مستحق': 'exempted', no_fee: 'exempted', fee_exempt: 'exempted', 'gebührenfrei': 'exempted', 'الحصه_اتلغت': 'cancelled', lesson_cancelled: 'cancelled', session_cancelled: 'cancelled', wurde_abgesagt: 'cancelled', findet_nicht_statt: 'cancelled', lesson_finished: 'completed', session_completed: 'completed', 'انتهت_الحصه': 'completed', 'الحصه_انتهت': 'completed', lesson_scheduled: 'scheduled', 'الحصه_الجايه': 'scheduled', steht_an: 'scheduled', was_present: 'present', 'كان_حاضر': 'present', 'حضرت_الحصه': 'present', 'تأخرت_عن_الحصه': 'late', late_arrival: 'late', 'kam_zu_spät': 'late', 'كان_غائب': 'absent', 'لم_يحضر_الحصه': 'absent', was_absent: 'absent', nicht_erschienen: 'absent', online_via_zoom: 'online', zoom_lesson: 'online', 'حصه_أونلاين': 'online', per_video: 'online', 'über_zoom': 'online', via_meet: 'online', 'حصه_حضوريه': 'offline', in_person_lesson: 'offline', offline_lesson: 'offline', im_klassenzimmer: 'offline', 'في_المدرسه': 'offline', every_other_day: 'every_2_days', alle_zwei_tage: 'every_2_days', every_two_months: 'every_2_months', '3_times_a_month': 'three_times_monthly', three_times_a_month: 'three_times_monthly', every_half_year: 'semiannual', semi_annually: 'semiannual', alle_zwei_jahre: 'every_2_years', 'كل_سنتين': 'every_2_years', once_every_two_years: 'every_2_years', alle_drei_wochen: 'every_3_weeks', dreimal_pro_woche: 'thrice_weekly', every_six_months: 'every_6_months', 'عائد': 'income', rental_income: 'income', salary_payment: 'income', 'مرتب_شهري': 'income', supermarket: 'expense', 'سوبر_ماركت': 'expense', restaurant: 'expense', 'مطعم': 'expense', coffee: 'expense', 'قهوه': 'expense', taxi: 'expense', 'تاكسي': 'expense', pharmacy: 'expense', 'صيدليه': 'expense', doctor: 'expense', 'دكتور': 'expense', hospital: 'expense', 'مستشفي': 'expense', internet_bill: 'expense', 'اشتراك_إنترنت': 'expense', mobile_recharge: 'expense', 'شحن_موبايل': 'expense', books: 'expense', 'كتب': 'expense', printing: 'expense', 'طباعه': 'expense', car_repair: 'expense', 'تصليح_العربيه': 'expense', rent_payment: 'expense', 'دفع_الإيجار': 'expense', 'هدايا': 'expense', gifts: 'expense', 'تم_دفع_المبلغ': 'paid', 'دفع_المبلغ_كامل': 'paid', paid_the_amount: 'paid', payment_done: 'paid', 'تم_تحويل_الفلوس': 'paid', 'وصل_التحويل': 'paid', 'überwiesen': 'paid', zahlung_erhalten: 'paid', 'المبلغ_لم_يصل': 'not_paid', 'لسه_ما_وصلش': 'not_paid', not_received_yet: 'not_paid', zahlung_ausstehend: 'not_paid', rechnung_offen: 'not_paid', 'دفع_جزء_من_الفلوس': 'partial', 'جزء_اتدفع': 'partial', half_payment: 'partial', teilbetrag_bezahlt: 'partial', 'من_غير_ما_يدفع': 'exempted', kostenfrei: 'exempted', 'ohne_gebühr': 'exempted', fee_free: 'exempted', 'تم_إلغاء_الحصه': 'cancelled', lesson_was_cancelled: 'cancelled', 'stunde_fällt_aus': 'cancelled', 'الحصه_تمت': 'completed', lesson_over: 'completed', stunde_beendet: 'completed', 'الحصه_القادمه': 'scheduled', upcoming_lesson: 'scheduled', 'nächste_stunde': 'scheduled', 'حضر_في_الوقت': 'present', was_there: 'present', war_da: 'present', 'جاء_متأخر': 'late', 'verspätet_gekommen': 'late', 'ما_حضرش_الحصه': 'absent', did_not_attend: 'absent', nicht_da: 'absent', fehlte: 'absent', 'عن_طريق_الإنترنت': 'online', via_internet: 'online', online_lesson: 'online', im_online_unterricht: 'online', face_to_face_lesson: 'offline', 'حضور_في_المدرسه': 'offline', every_ten_days: 'every_10_days', alle_zehn_tage: 'every_10_days', 'كل_عشره_أيام': 'every_10_days', 'كل_عشره_ايام': 'every_10_days', 'alle_fünf_wochen': 'every_5_weeks', once_every_three_months: 'every_3_months', 'كل_ثلاثه_شهور': 'every_3_months', four_times_a_week: 'four_times_weekly', 'أربع_مرات_أسبوعيا': 'four_times_weekly', 'اربع_مرات_اسبوعيا': 'four_times_weekly', viermal_pro_woche: 'four_times_weekly', every_eighteen_months: 'every_18_months', alle_sechs_monate: 'every_6_months', freelance_income: 'income', 'دخل_إضافي': 'income', 'بيع': 'income', sales: 'income', bus_fare: 'expense', haircut: 'expense', 'حلاقه': 'expense', gym: 'expense', 'جيم': 'expense', petrol: 'expense', school_fees: 'expense', 'مصاريف_المدرسه': 'expense', water_bill: 'expense', 'فاتوره_المياه': 'expense', electricity: 'expense', 'سدد_المبلغ_بالكامل': 'paid', 'خلص_الحساب': 'paid', 'حسابه_خالص': 'paid', paid_the_full_amount: 'paid', fully_paid_up: 'paid', alles_bezahlt: 'paid', betrag_beglichen: 'paid', 'الفلوس_وصلت': 'paid', 'استلمت_الفلوس': 'paid', 'سدد_اللي_عليه': 'paid', 'دفع_اللي_عليه_كله': 'paid', 'ما_عليهوش_حاجه': 'paid', 'رصيده_صفر': 'paid', 'تمت_المحاسبه': 'paid', 'لسه_عليه_فلوس': 'not_paid', 'لسه_مديون': 'not_paid', 'في_ذمته': 'not_paid', outstanding_amount: 'not_paid', betrag_offen: 'not_paid', 'لم_يسدد_بعد': 'not_paid', 'ما_دفعش_لسه': 'not_paid', 'الفلوس_ما_وصلتش': 'not_paid', 'التحويل_ما_وصلش': 'not_paid', waiting_for_payment: 'not_paid', 'في_انتظار_التحويل': 'not_paid', 'سدد_نصف_المبلغ': 'partial', paid_half_the_amount: 'partial', paid_partly: 'partial', 'جزء_من_المبلغ_اتدفع': 'partial', 'دفع_العربون': 'advance_payment', deposit_paid: 'advance_payment', anzahlung_geleistet: 'advance_payment', 'مجاني_تماما': 'exempted', completely_free: 'exempted', lesson_cancelled_today: 'cancelled', stunde_abgesagt: 'cancelled', 'اتأجلت_الحصه': 'scheduled', 'تأجيل_الحصه': 'scheduled', lesson_postponed: 'scheduled', 'الحصه_اتأجلت_لبكره': 'scheduled', stunde_vorbei: 'completed', 'حصه_مجدوله': 'scheduled', 'معاد_الحصه_الجايه': 'scheduled', lesson_booked: 'scheduled', terminiert: 'scheduled', gebucht: 'scheduled', 'حصه_محجوزه': 'scheduled', present_today: 'present', 'تأخر_عن_الحصه': 'late', 'zu_spät': 'late', 'غاب_عن_الحصه': 'absent', absent_today: 'absent', 'مش_موجود': 'absent', remote_lesson: 'online', virtuell: 'online', 'علي_زوم': 'online', semiannually: 'semiannual', twice_yearly: 'semiannual', annually: 'yearly', 'ثلاث_مرات_شهريا': 'three_times_monthly', 'ثلاث_مرات_في_الشهر': 'three_times_monthly', dreimal_im_monat: 'three_times_monthly', rent_income: 'income', 'إيجار_وارد': 'income', 'ايجار_وارد': 'income', refund_received: 'income', 'هديه_وارده': 'income', transport: 'expense', uber: 'expense', 'أوبر': 'expense', medicine: 'expense', 'دواء': 'expense', 'طبيب': 'expense', clothes: 'expense', shoes: 'expense', 'حذاء': 'expense', 'فاتوره_النت': 'expense', phone_bill: 'expense', 'فاتوره_الموبايل': 'expense', stationery: 'expense', 'أدوات_مكتبيه': 'expense', zakat: 'expense', 'سداد_قرض': 'expense', tuition: 'expense', 'مصروفات_دراسيه': 'expense', 'خلصت_حسابها': 'paid', 'حسابها_خلص': 'paid', 'خلص_حسابه': 'paid', paid_in_full_today: 'paid', rechnung_bezahlt: 'paid', 'تم_إرسال_المبلغ': 'paid', 'وصلني_التحويل': 'paid', 'سددت_حسابها': 'paid', 'لسه_ما_سددش': 'not_paid', 'لسه_ما_سددتش': 'not_paid', 'مبلغ_مستحق': 'not_paid', 'الدفع_لم_يصل': 'not_paid', 'دفع_نص': 'partial', 'سددت_نص': 'partial', paid_a_portion: 'partial', 'الحصه_فاتت': 'completed', 'حاضر_النهارده': 'present', 'حاضره_النهارده': 'present', nicht_anwesend: 'absent', online_class: 'online', 'وجه_لوجه': 'offline', 'أسبوع_وأسبوع_لا': 'biweekly', 'كل_أسبوعين_مره': 'biweekly', zweimal_wöchentlich: 'twice_weekly', '٣_مرات_أسبوعيا': 'thrice_weekly', dreimal_wöchentlich: 'thrice_weekly', 'كل_ست_شهور': 'semiannual', 'راتب_وارد': 'income', gehalt: 'income', 'prämie': 'income', 'فوايد_بنك': 'income', zinsen: 'income', lebensmittel: 'expense', electricity_bill: 'expense', 'فاتوره_الكهربا': 'expense', stromrechnung: 'expense', 'فاتوره_الميه': 'expense', wasserrechnung: 'expense', miete: 'expense', benzin: 'expense', doctor_visit: 'expense', arzt: 'expense', apotheke: 'expense', schulgeld: 'expense', tax: 'expense', 'ضرايب': 'expense', steuer: 'expense', versicherung: 'expense', spende: 'expense', repair: 'expense', 'تصليح': 'expense', reparatur: 'expense', friseur: 'expense', 'حولت_الفلوس': 'paid', 'دفعت_كله': 'paid', 'خلاص_دفعت': 'paid', bezahlt_worden: 'paid', geld_erhalten: 'paid', all_paid_up: 'paid', 'أنهت_الدفع': 'paid', 'انهت_الدفع': 'paid', 'لسه_مديونه': 'not_paid', 'عليها_فلوس': 'not_paid', 'المبلغ_لسه_ما_وصلش': 'not_paid', 'ما_وصلش_الدفع': 'not_paid', 'لسه_عليها_حساب': 'not_paid', 'لم_يتم_الدفع_بعد': 'not_paid', 'دفعت_شويه': 'partial', 'جزء_من_المبلغ': 'partial', paid_some: 'partial', 'كانت_موجوده_النهارده': 'present', anwesend_gewesen: 'present', 'ما_جاتش': 'absent', 'غابت_النهارده': 'absent', 'präsenzunterricht': 'offline', stunde_gehalten: 'completed', 'يوم_ويوم_لا': 'every_2_days', jeden_zweiten_tag: 'every_2_days', every_two_days: 'every_2_days', 'كل_تلات_أيام': 'every_3_days', 'كل_تلات_ايام': 'every_3_days', 'نص_سنوي': 'semiannual', provision: 'income', gewinn: 'income', mieteinnahme: 'income', verkauf: 'income', geschenk: 'income', fahrtkosten: 'expense', 'أكل': 'expense', essen: 'expense', kleidung: 'expense', 'موبايل': 'expense', handy: 'expense', 'bücher': 'expense', abo: 'expense', fitnessstudio: 'expense', 'zahlung_eingegangen': 'paid', 'betrag_erhalten': 'paid', 'paid_completely': 'paid', 'vollständig_bezahlt': 'paid', 'اتحصل_المبلغ': 'paid', 'حولت_المبلغ_كامل': 'paid', 'دفعت_الحساب_كله': 'paid', 'لسه_ما_دفعتش': 'not_paid', 'ما_سددتش': 'not_paid', 'لم_تسدد_بعد': 'not_paid', 'offene_rechnung': 'not_paid', 'owes_money': 'not_paid', 'الدفع_متأخر': 'not_paid', 'لسه_الحساب_مفتوح': 'not_paid', 'دفعت_جزء': 'partial', 'سددت_جزء': 'partial', 'partial_payment': 'partial', 'سداد_جزئي': 'partial', 'دفعت_شويه_من_الحساب': 'partial', 'جات_النهارده': 'present', 'كانت_حاضره': 'present', 'war_anwesend': 'present', 'attended_today': 'present', 'showed_up': 'present', 'غايبه_النهارده': 'absent', 'مش_موجوده_النهارده': 'absent', 'war_nicht_da': 'absent', 'failed_to_attend': 'absent', 'fernunterricht': 'online', 'online_unterricht': 'online', 'في_المركز': 'offline', 'stunde_stattgefunden': 'completed', 'unterricht_gehalten': 'completed', 'lesson_held': 'completed', 'الحصه_اتعملت': 'completed', 'تم_عقد_الحصه': 'completed', 'lesson_called_off': 'cancelled', 'كل_أربع_أيام': 'every_4_days', 'كل_اربع_ايام': 'every_4_days', 'alle_drei_tage': 'every_3_days', 'every_three_days': 'every_3_days', 'كل_خمس_أيام': 'every_5_days', 'كل_خمس_ايام': 'every_5_days', 'alle_fünf_tage': 'every_5_days', 'every_five_days': 'every_5_days', 'zweimal_pro_woche': 'twice_weekly', 'كل_تلات_شهور': 'quarterly', 'كل_نص_شهر': 'semimonthly', 'zuschuss': 'income', 'دعم': 'income', 'rückerstattung': 'income', 'dividende': 'income', 'أرباح_أسهم': 'income', 'nebeneinkommen': 'income', 'honorar': 'income', 'أتعاب': 'income', 'fahrkarte': 'expense', 'kaffee': 'expense', 'gasrechnung': 'expense', 'فاتوره_الغاز': 'expense', 'wartung': 'expense', 'büromaterial': 'expense', 'druckkosten': 'expense', 'werbung': 'expense', 'إعلانات': 'expense', 'تسويق': 'expense', 'marketing': 'expense', 'وقود': 'expense', 'reise': 'expense', 'فندق': 'expense', 'hotel': 'expense', 'betrag_überwiesen': 'paid', 'amount_received': 'paid', 'سددت_الحساب': 'paid', 'حسابها_اتسدد': 'paid', 'money_transferred': 'paid', 'الفلوس_اتحولت': 'paid', 'ausstehende_zahlung': 'not_paid', 'الفاتوره_مفتوحه': 'not_paid', 'لسه_الفاتوره_مفتوحه': 'not_paid', 'offener_posten': 'not_paid', 'balance_still_owed': 'not_paid', 'دفعت_نص_الحساب': 'partial', 'سددت_نصف_الحساب': 'partial', 'half_of_it_paid': 'partial', 'دفعت_ربع_المبلغ': 'partial', 'حضرت_النهارده': 'present', 'وصلت_الحصه': 'present', 'sie_war_da': 'present', 'she_attended': 'present', 'ما_جاتش_النهارده': 'absent', 'did_not_show_up': 'absent', 'هي_ما_جاتش': 'absent', 'zoom_unterricht': 'online', 'video_lesson': 'online', 'حصه_فيديو': 'online', 'عن_طريق_النت': 'online', 'الدرس_خلص': 'completed', 'stunde_ausgefallen': 'cancelled', 'free_lesson': 'exempted', 'حصه_مجانيه': 'exempted', 'معفيه_من_الدفع': 'exempted', 'كل_ست_أيام': 'every_6_days', 'كل_ست_ايام': 'every_6_days', 'alle_sechs_tage': 'every_6_days', 'every_six_days': 'every_6_days', 'كل_عشر_أيام': 'every_10_days', 'كل_عشر_ايام': 'every_10_days', 'كل_أربع_شهور': 'every_4_months', 'كل_اربع_شهور': 'every_4_months', 'alle_vier_monate': 'every_4_months', 'every_four_months': 'every_4_months', 'كل_خمس_شهور': 'every_5_months', 'alle_fünf_monate': 'every_5_months', 'every_five_months': 'every_5_months', 'راتب_شهري': 'income', 'gehaltseingang': 'income', 'دخل_شهري': 'income', 'schulmaterial': 'expense', 'أدوات_مدرسيه': 'expense', 'ضريبه': 'expense', 'رسوم_بنكيه': 'expense', 'bankgebühren': 'expense', 'medikamente': 'expense', 'إيجار_شقه': 'expense', 'geschenke': 'expense', 'مصاريف_بيت': 'expense', 'supermarkt': 'expense', 'versicherungsbeitrag': 'expense', 'اشتراك_شهري': 'expense' , payment_cleared: 'paid', 'تم_استلام_الدفع': 'paid', 'überweisung_erhalten': 'paid', cash_handed_over: 'paid', 'betrag_fällig': 'not_paid', 'المبلغ_مستحق': 'not_paid', 'لسه_عليهم_فلوس': 'not_paid', 'دفعت_تلت_المبلغ': 'partial', a_third_paid: 'partial', ein_drittel_bezahlt: 'partial', 'دفعت_معظم_المبلغ': 'partial', 'هي_موجوده': 'present', she_showed_up: 'present', 'حاضره_معانا': 'present', 'هي_غايبه': 'absent', she_was_away: 'absent', fehlte_heute: 'absent', 'حصه_جوجل_ميت': 'online', teams_unterricht: 'online', 'الدرس_اتعمل': 'completed', 'الدرس_اتلغي': 'cancelled', kostenlose_stunde: 'exempted', no_charge_lesson: 'exempted', 'كل_سبع_أيام': 'every_7_days', 'كل_سبع_ايام': 'every_7_days', every_seven_days: 'every_7_days', alle_sieben_tage: 'every_7_days', 'كل_تمن_أيام': 'every_8_days', 'كل_تمن_ايام': 'every_8_days', every_eight_days: 'every_8_days', alle_acht_tage: 'every_8_days', 'كل_سبع_شهور': 'every_7_months', every_seven_months: 'every_7_months', alle_sieben_monate: 'every_7_months', 'كل_تمن_شهور': 'every_8_months', every_eight_months: 'every_8_months', alle_acht_monate: 'every_8_months', bonus_payment: 'income', 'مكافأه_شهريه': 'income', 'كورسات': 'expense', weiterbildung: 'expense', 'أكل_وشرب': 'expense', geld_eingegangen: 'paid', rechnung_beglichen: 'paid', 'دفعت_كاش_النهارده': 'paid', paid_via_instapay: 'paid', 'حولت_انستاباي': 'paid', 'الرصيد_لسه_مفتوح': 'not_paid', 'في_ذمتها_مبلغ': 'not_paid', 'في_ذمته_مبلغ': 'not_paid', 'دفعت_جزء_بسيط': 'partial', small_part_paid: 'partial', einen_teil_bezahlt: 'partial', joined_the_lesson: 'present', 'ما_وصلتش': 'absent', did_not_show: 'absent', skype_lesson: 'online', 'حصه_فيس_تايم': 'online', 'مفيش_حصه_النهارده': 'cancelled', 'حصه_تجريبيه_مجانيه': 'exempted', trial_lesson_free: 'exempted', schnupperstunde_kostenlos: 'exempted', 'كل_تسع_أيام': 'every_9_days', 'كل_تسع_ايام': 'every_9_days', every_nine_days: 'every_9_days', alle_neun_tage: 'every_9_days', 'كل_تسع_شهور': 'every_9_months', every_nine_months: 'every_9_months', alle_neun_monate: 'every_9_months', 'كل_عشر_شهور': 'every_10_months', every_ten_months: 'every_10_months', alle_zehn_monate: 'every_10_months', 'فوايد': 'income', bank_interest: 'income', 'اشتراك_نت': 'expense', internet_subscription: 'expense', handyvertrag: 'expense', 'اشتراك_موبايل': 'expense' /* R53 paid/owing/att/platform/freq/finance-cat */ /* R52 paid/owing/att/platform/freq/finance-cat */ /* R51 paid/owing/att/platform/freq/finance-cat */ /* R50 paid/owing/att/platform/freq/finance-cat */ /* R49 paid/owing/att/platform/freq/finance-cat */ /* R48 paid/owing/att/platform/freq/finance-cat */ /* R47 settled/owing/postponed/att/platform/freq/finance-cat */ /* R46 paid-in-full/owing/att/platform/freq/finance-cat */ /* R45 transfer-received/owing/exempt/cancelled/att/platform/freq/finance-cat */ /* R44 beglichen/owes/fällt-aus/zoom/freq/finance-cat */ /* R43 settled/owing/scholarship/called-off/freq/finance-cat */ /* R42 cancelled-by/refund/on-hold/freq/finance-cat */ /* R41 postponed/held/en-de-pay/att/platform/finance/freq */ /* R40 german/definite/plural/received/finance/freq */ /* R39 folded keys */ /* R39 phrases/folding */ /* R38b verb forms */ }; // R38 settled/free/excused/online
const normTok22 = (v: unknown): string => { const t = typeof v === 'string' ? v.normalize('NFKC').trim().toLowerCase().replace(/[\u064B-\u0652\u0670\u0640\u200B-\u200F\uFEFF]/g, '').replace(/[\s-]+/g, '_').replace(/^[^a-z0-9\u00C0-\u024F\u0600-\u06FF]+/u, '').replace(/[^a-z0-9\u00C0-\u024F\u0600-\u06FF]+$/u, '').replace(/ة/g, 'ه').replace(/ى/g, 'ي') : ''; return TOK35[t] || t; }; // R35 Arabic/synonym tokens
const money22 = (v: unknown): number => {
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
const boolish22 = (v: unknown): boolean => v === true || v === 1
  || (typeof v === 'string' && ['true', 'yes', 'on', 'y', '1', 'نعم'].includes(v.trim().toLowerCase()));
const stamp22 = (v: unknown): boolean => (typeof v === 'number' && Number.isFinite(v) && v > 0)
  || (typeof v === 'string' && v.trim() !== '' && !['0', 'false', 'null', 'no', 'لا'].includes(v.trim().toLowerCase()));
// R32: raw .deleted hid live deleted:'false' rows, missed variants.
const isGone22 = (x: any): boolean => !!x
  && (boolish22(x.deleted) || boolish22(x.isDeleted) || stamp22(x.deletedAt) || stamp22(x.archivedAt)
    || ['deleted', 'archived', 'محذوف', 'مؤرشف'].includes(normTok22(x.status))
    || boolish22(x.archived) || boolish22(x.isArchived));

export const GroupForm: React.FC<GroupFormProps> = ({ initialData, onSubmit, isEdit, children, className }) => {
  const { profile, language, t, _t, groups } = useApp();

  
  const [name, setName] = useState(initialData?.name || '');
  const [grade, setGrade] = useState<GradeLevel>(initialData?.grade || resolveDefaultGrade(groups, profile.defaultGrade));
  const [type, setType] = useState<LessonType>(normTok22(initialData?.type) === 'offline' ? 'offline' : 'online');
  const isInitialPerLesson = isGroupPerLesson(initialData);
  // Review19 #28: a group stored with paymentCycle '4_lessons' /
  // '8_lessons' / '12_lessons' fell into the per-session branch (the
  // form only knew 'monthly' vs 'per_lesson'), hiding the package
  // price; saving then converted the cycle to monthly while the
  // visible per-session edit never touched the package amount. Every
  // non-per-lesson cycle is a package here — sessionCount (8/12/…)
  // carries the cycle length and the package price stays visible
  // and editable.
  const [paymentCycle, setPaymentCycle] = useState<PaymentCycle>(isInitialPerLesson ? 'per_lesson' : 'monthly');
  const [monthlyPackagePrice, setMonthlyPackagePrice] = useState(Math.max(0, money22(initialData?.monthlyPackagePrice)));
  const initialSessionCount = isInitialPerLesson
    ? 1
    : ((Math.floor(money22(initialData?.sessionCount)) > 1)
        ? Math.floor(money22(initialData?.sessionCount))
        // Review19 #28: cycle length may live only in paymentCycle.
        : normTok22(initialData?.paymentCycle) === '8_lessons' ? 8
        : normTok22(initialData?.paymentCycle) === '12_lessons' ? 12
        : 4);
  const [pricePerSession, setPricePerSession] = useState(money22(initialData?.pricePerSession) > 0 ? money22(initialData?.pricePerSession) : (money22(initialData?.monthlyPackagePrice) > 0 ? Math.round(money22(initialData?.monthlyPackagePrice) / Math.max(1, initialSessionCount)) : 0));
  const [sessionCount, setSessionCount] = useState<number>(initialSessionCount);
  const [startingSessionNumber, setStartingSessionNumber] = useState(Math.floor(money22(initialData?.startingSessionNumber)) > 0 ? Math.floor(money22(initialData?.startingSessionNumber)) : 1);
  const { financeAccounts } = useApp();
  // Review20 money F1: a suspended account cannot be a group's
  // default receiving account — seed only a live one (payment
  // surfaces resolve a suspended default away silently otherwise).
  const [defaultFinanceAccountId, setDefaultFinanceAccountId] = useState(
    (initialData?.defaultFinanceAccountId
      && financeAccounts?.some(a => a.id === initialData.defaultFinanceAccountId && !isGone22(a) && !(a.isActive === false || (a.isActive as any) === 0 || ['false','no','off','n','0'].includes(normTok22(a.isActive)))))
      ? initialData.defaultFinanceAccountId
      : (financeAccounts?.find(a => !isGone22(a) && !(a.isActive === false || (a.isActive as any) === 0 || ['false','no','off','n','0'].includes(normTok22(a.isActive))))?.id || '')
  );
  const [scheduleRecurrence, setScheduleRecurrence] = useState<ScheduleRecurrence>((['weekly', 'biweekly_a', 'biweekly_b'].includes(normTok22(initialData?.scheduleRecurrence)) ? normTok22(initialData?.scheduleRecurrence) : 'weekly') as ScheduleRecurrence);
  const [scheduleDays, setScheduleDays] = useState<string[]>(initialData?.scheduleDays || []);
  const [scheduleTime, setScheduleTime] = useState(initialData?.scheduleTime || '17:00');
  const [dayTimes, setDayTimes] = useState<Record<string, string>>(initialData?.scheduleDayTimes || {});
  // Mismatch (2026-12-10): a Meet link stored in the Zoom field opens as
  // Google Meet with that link shown, not as Zoom ignoring it.
  const [zoomLink, setZoomLink] = useState(
    detectMeetingLinkPlatform(initialData?.meetLink) === 'zoom' && !initialData?.zoomLink
      ? initialData?.meetLink || ''
      : initialData?.zoomLink || profile.defaultZoomLink || ''
  );
  const [meetLink, setMeetLink] = useState(
    detectMeetingLinkPlatform(initialData?.zoomLink) === 'meet' && !initialData?.meetLink
      ? initialData?.zoomLink || ''
      : initialData?.meetLink || profile.defaultMeetLink || ''
  );
  const [onlinePlatform, setOnlinePlatform] = useState<'zoom' | 'meet'>(
    initialData ? getGroupOnlinePlatform(initialData) : 'zoom'
  );
  const [formError, setFormError] = useState<string | null>(null);
  const [noDaysAck, setNoDaysAck] = useState(false);
  const [address, setAddress] = useState(initialData?.address || '');
  const [color, setColor] = useState(initialData?.color || '#3B82F6');
  const [lessonDurationMinutes, setLessonDurationMinutes] = useState(money22(initialData?.lessonDurationMinutes) > 0 ? money22(initialData?.lessonDurationMinutes) : 60);
  const [whatsAppGroupLink, setWhatsAppGroupLink] = useState(initialData?.whatsAppGroupLink || '');

  const toggleScheduleDay = (day: string) => {
    setNoDaysAck(false); // Review21: re-warn if days are removed again
    setScheduleDays(prev => {
      if (prev.includes(day)) {
        return prev.filter(d => d !== day);
      } else {
        if (!dayTimes[day]) {
          setDayTimes(dt => ({ ...dt, [day]: scheduleTime || '17:00' }));
        }
        return [...prev, day];
      }
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setFormError(_t('اكتب اسم المجموعة الأول', 'Please enter the group name first', 'Bitte zuerst den Gruppennamen eingeben'));
      return;
    }

    if (type === 'offline' && !address.trim()) {
      setFormError(t('auto_address_location_is_required'));
      return;
    }

    // Q38: a group with no days saves silently with no lessons — warn first, save only on confirmation.
    if (scheduleDays.length === 0 && !noDaysAck) {
      setFormError(_t(
        '⚠️ المجموعة دي من غير أيام — مش هيتولد لها أي حصص. دوس "حفظ" تاني لو متأكد.',
        '⚠️ This group has no days — no lessons will be generated. Press "Save" again if you are sure.',
        '⚠️ Diese Gruppe hat keine Tage — es werden keine Stunden erstellt. Zum Bestätigen erneut speichern.'
      ));
      setNoDaysAck(true);
      return;
    }
    // Review20 pass2 #3: a non-empty WhatsApp group link must be a real
    // chat.whatsapp.com invite — never save an arbitrary URL as the group.
    if (whatsAppGroupLink.trim() && !resolveGroupInviteLink(whatsAppGroupLink)) {
      setFormError(_t(
        'رابط جروب واتساب غير صالح — لازم يكون رابط دعوة chat.whatsapp.com. لم يُحفظ شيء.',
        'Invalid WhatsApp group link — it must be a chat.whatsapp.com invite link. Nothing was saved.',
        'Ungültiger WhatsApp-Gruppenlink – es muss ein chat.whatsapp.com-Einladungslink sein. Nichts wurde gespeichert.'
      ));
      return;
    }
    // Review21: a negative price/duration typed into the number
    // inputs saved as-is and produced negative debts/lesson ends.
    // CrossB: pricePerSession is submitted in BOTH cycles — a stale
    // negative typed under per-lesson then switched to monthly saved.
    const priceToCheck = paymentCycle === 'per_lesson' ? Number(pricePerSession) : Number(monthlyPackagePrice);
    if (!Number.isFinite(priceToCheck) || priceToCheck < 0 || !Number.isFinite(Number(pricePerSession)) || Number(pricePerSession) < 0 || !Number.isFinite(Number(lessonDurationMinutes)) || Number(lessonDurationMinutes) <= 0) {
      setFormError(_t('السعر ومدة الحصة لازم يكونوا أرقام صحيحة غير سالبة — لم يُحفظ شيء.', 'Price and lesson duration must be valid non-negative numbers — nothing was saved.', 'Preis und Dauer müssen gültige, nicht negative Zahlen sein — nichts gespeichert.'));
      return;
    }
    setFormError(null);

    const isPerLesson = paymentCycle === 'per_lesson';
    // DiscoveryA: fractional/huge counts (2.5 sessions, 9999) saved
    // as-is and broke cycle numbering/due math downstream.
    const effectiveSessionCount = isPerLesson ? 1
      : Math.min(100, Math.max(2, Math.floor(Number(sessionCount)) || 4));
    // Review21: store each permanent link in its own platform field
    // and prune day-times of deselected days (stale entries generated
    // lessons on days the teacher had removed).
    const zoomFieldPlatform = detectMeetingLinkPlatform(zoomLink);
    const meetFieldPlatform = detectMeetingLinkPlatform(meetLink);
    // CrossB: both fields holding the SAME platform means that
    // platform (two Meet links saved as Zoom left no usable link);
    // swapped fields (Meet in Zoom box + Zoom in Meet box) keep the
    // toggle — both platforms are genuinely present.
    const presentPlatforms = new Set([zoomFieldPlatform, meetFieldPlatform].filter(Boolean));
    const effectivePlatform: 'zoom' | 'meet' =
      presentPlatforms.size === 1 ? ([...presentPlatforms][0] as 'zoom' | 'meet') : onlinePlatform;
    const storedZoomLink = zoomFieldPlatform === 'zoom' ? zoomLink.trim()
      : meetFieldPlatform === 'zoom' ? meetLink.trim()
      : zoomFieldPlatform === 'meet' ? '' : zoomLink.trim();
    const storedMeetLink = meetFieldPlatform === 'meet' ? meetLink.trim()
      : zoomFieldPlatform === 'meet' ? zoomLink.trim()
      : meetFieldPlatform === 'zoom' ? '' : meetLink.trim();
    const prunedDayTimes = Object.fromEntries(
      Object.entries(dayTimes).filter(([day]) => scheduleDays.includes(day))
    );
    onSubmit({
      name: name.trim(),
      grade,
      type,
      paymentCycle: isPerLesson ? 'per_lesson' : 'monthly',
      paymentModel: isPerLesson ? 'per_session' : 'package',
      monthlyPackagePrice: isPerLesson ? Number(pricePerSession) : Number(monthlyPackagePrice),
      pricePerSession: Number(pricePerSession),
      sessionCount: effectiveSessionCount,
      // In edit mode the cycle anchor is not an editable form field: submit
      // the group's existing anchor unchanged so a routine save can never
      // silently reset it (the adjuster card owns next-lesson numbering).
      startingSessionNumber: isPerLesson
        ? 1
        : Math.min(effectiveSessionCount, Math.max(1, Math.floor(Number(isEdit ? (initialData?.startingSessionNumber ?? startingSessionNumber) : startingSessionNumber)) || 1)),
      defaultFinanceAccountId,
      scheduleRecurrence,
      scheduleDays,
      scheduleTime,
      dayTimes: prunedDayTimes,
      // Store the permanent link in its own platform's field only.
      zoomLink: storedZoomLink,
      meetLink: storedMeetLink,
      onlinePlatform: effectivePlatform,
      address,
      color,
      lessonDurationMinutes: Math.min(600, Math.max(1, Math.round(Number(lessonDurationMinutes)))),
      whatsAppGroupLink: resolveGroupInviteLink(whatsAppGroupLink)
    });
  };

  return (
    <form id="group-form" onSubmit={handleSubmit} className={className || "p-5 space-y-4 max-h-[75vh] overflow-y-auto"}>
      {formError && (
        <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800 rounded-xl p-3 text-xs font-bold text-amber-900 dark:text-amber-200 flex items-start gap-2">
          <Info className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
          <span>{formError}</span>
        </div>
      )}
      {/* AI Import Shortcut is rendered outside by parent if needed */}

      {/* Group Name */}
      <div className="space-y-1">
        <label className="text-xs font-bold text-text-main">
          Gruppen Name (Group Name) *
        </label>
        <input
          type="text"
          required
          placeholder="z. B. Deutsch Gruppe A2"
          value={name}
          onChange={(e) => setName(e.target.value)}
          className="min-h-[44px] w-full px-3.5 py-2.5 bg-surface-hover border border-surface-border dark:border-surface-border-soft rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-primary"
        />
      </div>

      {/* Group Type Selector (Online / Offline) */}
      <div className="space-y-1">
        <label className="text-xs font-bold text-text-main">
          Unterrichtsform (Lesson Type) *
        </label>
        <div className="grid grid-cols-2 gap-2 text-xs">
          <button
            type="button"
            onClick={() => setType('online')}
            className={`min-h-[44px] py-2.5 rounded-xl font-bold border transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              type === 'online'
                ? 'bg-primary text-white border-primary shadow-xs'
                : 'bg-surface-hover text-text-main border-surface-border dark:border-surface-border-soft'
            }`}
          >
            <Video className="w-4 h-4" />
            <span>Online (Zoom / Meet)</span>
          </button>
          <button
            type="button"
            onClick={() => setType('offline')}
            className={`min-h-[44px] py-2.5 rounded-xl font-bold border transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              type === 'offline'
                ? 'bg-primary text-white border-primary-border shadow-xs'
                : 'bg-surface-hover text-text-main border-surface-border dark:border-surface-border-soft'
            }`}
          >
            <MapPin className="w-4 h-4" />
            <span>Offline (Vor Ort)</span>
          </button>
        </div>
      </div>

      {/* Predefined Grade / Course Level */}
      <div className="space-y-1">
        <label className="text-xs font-bold text-text-main">
          {_t('المستوى / الصف الدراسي', 'Grade / Course Level', 'Klassenstufe / Sprachniveau')}
        </label>
        <select
          value={grade}
          onChange={(e) => setGrade(e.target.value as GradeLevel)}
          className="min-h-[44px] w-full px-3.5 py-2.5 bg-surface-hover border border-surface-border dark:border-surface-border-soft rounded-xl text-xs font-semibold focus:outline-none"
        >
          <optgroup label="مستويات الكورسات واللغات (Course Levels)">
            {COURSE_LEVELS.map(g => (
              <option key={g} value={g}>
                {g} - {_t(g === 'A1' ? 'A1 (مبتدئ أول)' : g === 'A2' ? 'A2 (مبتدئ متقدم)' : g === 'B1' ? 'B1 (متوسط أول)' : g === 'B2' ? 'B2 (متوسط متقدم)' : g === 'C1' ? 'C1 (متقدم)' : 'C2 (متقن)', g, g)}
              </option>
            ))}
          </optgroup>
          <optgroup label="الصفوف المدرسية (School Grades)">
            {SCHOOL_GRADES.map(g => (
              <option key={g} value={g}>{g}</option>
            ))}
          </optgroup>
        </select>
      </div>

      {/* Payment Model Selector */}
      <div className="space-y-1">
        <label className="text-xs font-bold text-text-main">
          {_t('نظام المحاسبة والدفع *', 'Payment Option *', 'Abrechnungsmodell *')}
        </label>
        <div className="grid grid-cols-2 gap-2 text-xs">
          <button
            type="button"
            onClick={() => {
              setPaymentCycle('monthly');
              if (sessionCount <= 1) setSessionCount(4);
            }}
            className={`min-h-[44px] py-2.5 px-2 rounded-xl font-bold border transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              paymentCycle === 'monthly'
                ? 'bg-primary text-white border-primary-border shadow-xs'
                : 'bg-surface-hover text-text-main border-surface-border dark:border-surface-border-soft'
            }`}
          >
            <Calendar className="w-4 h-4" />
            <span>{_t('باقة دورية (شهري)', 'Monthly Package', 'Monatspaket (Monthly)')}</span>
          </button>
          <button
            type="button"
            onClick={() => {
              setPaymentCycle('per_lesson');
              setSessionCount(1);
            }}
            className={`min-h-[44px] py-2.5 px-2 rounded-xl font-bold border transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              paymentCycle === 'per_lesson'
                ? 'bg-primary text-white border-primary-border shadow-xs'
                : 'bg-surface-hover text-text-main border-surface-border dark:border-surface-border-soft'
            }`}
          >
            <DollarSign className="w-4 h-4" />
            <span>{_t('محاسبة بالحصة', 'Per Session', 'Pro Sitzung (Per Session)')}</span>
          </button>
        </div>
      </div>

      {/* Group Pricing & Cycle Settings */}
      <div className="space-y-3 bg-surface-hover/80 p-3 rounded-lg border border-surface-border dark:border-surface-border-soft">
        {paymentCycle === 'monthly' ? (
          <div className="grid grid-cols-2 gap-2">
            <div className="space-y-1">
              <label className="text-xs font-bold text-text-main">
                Paket Preis ({profile.currency})
              </label>
              <input
                type="number"
                value={monthlyPackagePrice}
                onChange={(e) => setMonthlyPackagePrice(Number(e.target.value))}
                className="min-h-[44px] w-full px-3 py-2 bg-surface border border-surface-border dark:border-surface-border-soft rounded-xl text-xs font-bold"
              />
            </div>

            <div className="space-y-1">
              <label className="text-xs font-bold text-text-main">
                Zahlungs-Zyklus (Package)
              </label>
              <select
                value={sessionCount <= 1 ? 4 : sessionCount}
                onChange={(e) => setSessionCount(Number(e.target.value))}
                className="min-h-[44px] w-full px-3 py-2 bg-surface border border-surface-border dark:border-surface-border-soft rounded-xl text-xs font-bold"
              >
                {![4, 8, 10, 12, 16, 20, 24].includes(sessionCount) && sessionCount > 1 && (
                  <option value={sessionCount}>Alle {sessionCount} Lektionen (Every {sessionCount})</option>
                )}
                <option value={4}>Alle 4 Lektionen (Every 4)</option>
                <option value={8}>Alle 8 Lektionen (Every 8)</option>
                <option value={10}>Alle 10 Lektionen (Every 10)</option>
                <option value={12}>Alle 12 Lektionen (Every 12)</option>
                <option value={16}>Alle 16 Lektionen (Every 16)</option>
                <option value={20}>Alle 20 Lektionen (Every 20)</option>
                <option value={24}>Alle 24 Lektionen (Every 24)</option>
              </select>
            </div>
          </div>
        ) : (
          <div className="space-y-1">
            <label className="text-xs font-bold text-text-main">
              Preis pro Sitzung ({profile.currency})
            </label>
            <input
              type="number"
              value={pricePerSession}
              onChange={(e) => setPricePerSession(Number(e.target.value))}
              className="min-h-[44px] w-full px-3 py-2 bg-surface border border-surface-border dark:border-surface-border-soft rounded-xl text-xs font-bold"
            />
          </div>
        )}

        {paymentCycle !== 'per_lesson' && (sessionCount > 1 || paymentCycle === 'monthly') ? (
          <div className={`grid grid-cols-1 ${isEdit ? '' : 'sm:grid-cols-2'} gap-2 pt-2 border-t border-surface-border dark:border-surface-border-soft`}>
            {!isEdit && (
              <div className="space-y-1">
                <label className="text-xs font-bold text-text-main flex items-center gap-1.5">
                  <Sparkles className="w-3.5 h-3.5 text-primary shrink-0" />
                  <span>{_t('رقم بداية السايكل', 'Cycle Start Number', 'Startnummer des Zyklus')}</span>
                </label>
                <select
                  value={Math.min(startingSessionNumber, Math.max(1, sessionCount || 4))}
                  onChange={(e) => setStartingSessionNumber(Number(e.target.value))}
                  className="min-h-[44px] w-full px-3 py-1.5 bg-surface border border-surface-border dark:border-surface-border-soft rounded-xl text-xs font-semibold"
                >
                  {Array.from({ length: Math.max(1, sessionCount || 4) }, (_, i) => i + 1).map((num) => (
                    <option key={num} value={num}>
                      {num === 1 ? `${num} (${_t('بداية السايكل', 'Start of Cycle', 'Start')})` : num}
                    </option>
                  ))}
                </select>
                <p className="text-[10px] text-text-muted">
                  {_t('يحدد رقم أول حصة في تاريخ المجموعة', 'Sets the number of the group’s first lesson', 'Legt die Nummer der ersten Stunde der Gruppe fest')}
                </p>
              </div>
            )}

            <div className="space-y-1">
              <label className="text-xs font-bold text-text-main">
                Standard Konto (Default Account):
              </label>
              <select
                value={defaultFinanceAccountId}
                onChange={(e) => setDefaultFinanceAccountId(e.target.value)}
                className="min-h-[44px] w-full px-3 py-1.5 bg-surface border border-surface-border dark:border-surface-border-soft rounded-xl text-xs font-semibold"
              >
                <option value="">{_t('اختر...', 'Choose...', 'Wählen...')}</option>
                {financeAccounts.filter(a => !isGone22(a) && !(a.isActive === false || (a.isActive as any) === 0 || ['false','no','off','n','0'].includes(normTok22(a.isActive)))).map(acc => (
                  <option key={acc.id} value={acc.id}>{acc.name}</option>
                ))}
              </select>
            </div>
          </div>
        ) : (
          <div className="pt-2 border-t border-surface-border dark:border-surface-border-soft">
            <div className="space-y-1">
              <label className="text-xs font-bold text-text-main">
                Standard Konto (Default Account):
              </label>
              <select
                value={defaultFinanceAccountId}
                onChange={(e) => setDefaultFinanceAccountId(e.target.value)}
                className="min-h-[44px] w-full px-3 py-1.5 bg-surface border border-surface-border dark:border-surface-border-soft rounded-xl text-xs font-semibold"
              >
                <option value="">{_t('اختر...', 'Choose...', 'Wählen...')}</option>
                {financeAccounts.filter(a => !isGone22(a) && !(a.isActive === false || (a.isActive as any) === 0 || ['false','no','off','n','0'].includes(normTok22(a.isActive)))).map(acc => (
                  <option key={acc.id} value={acc.id}>{acc.name}</option>
                ))}
              </select>
            </div>
          </div>
        )}
      </div>

      {/* Schedule & Calendar Sync Settings */}
      <div className="space-y-3 p-3 bg-primary/5 border border-primary-border/30 rounded-xl relative overflow-hidden">
        <div className="absolute top-0 right-0 w-24 h-24 bg-primary/10 rounded-full blur-2xl -mr-10 -mt-10 pointer-events-none" />

        <div className="space-y-2 relative z-10">
          <label className="text-xs font-bold text-primary-hover dark:text-primary-hover flex items-center justify-between">
            <span className="flex items-center gap-1.5">
              <Calendar className="w-4 h-4" />
              Tage auswählen (Select Days) *
            </span>
          </label>
          <div className="flex flex-wrap gap-1.5">
            {['Mo', 'Di', 'Mi', 'Do', 'Fr', 'Sa', 'So'].map(day => (
              <button
                key={day}
                type="button"
                onClick={() => toggleScheduleDay(day)}
                className={`min-h-[44px] w-11 h-11 rounded-xl font-bold text-sm transition-all cursor-pointer ${
                  scheduleDays.includes(day)
                    ? 'bg-primary text-white shadow-xs'
                    : 'bg-surface border border-surface-border dark:border-surface-border-soft text-text-main hover:bg-surface-hover'
                }`}
              >
                {day}
              </button>
            ))}
          </div>
        </div>

        {/* Recurrence Mode: Weekly vs Bi-weekly (Alternating Weeks A / B) */}
        <div className="space-y-2 relative z-10 pt-2 border-t border-primary-border/20">
          <div className="flex items-center justify-between">
            <label className="text-xs font-bold text-primary-hover dark:text-primary-hover flex items-center gap-1.5">
              <Repeat className="w-3.5 h-3.5" />
              <span>{_t('نظام التكرار والمواعيد', 'Recurrence Pattern', 'Wiederholungsrhythmus')}</span>
            </label>
            <span className="text-[10px] font-bold text-text-muted">
              {_t('هذا الأسبوع:', 'This week:', 'Diese Woche:')} <span className="font-mono text-primary font-black">{_t('أسبوع', 'Week', 'Woche')} {getCurrentAlternatingWeek()}</span>
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5">
            <button
              type="button"
              onClick={() => setScheduleRecurrence('weekly')}
              className={`min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2 rounded-xl border text-start transition-all cursor-pointer ${
                scheduleRecurrence === 'weekly'
                  ? 'bg-primary text-white border-primary shadow-xs'
                  : 'bg-surface border-surface-border hover:bg-surface-hover text-text-main'
              }`}
            >
              <div className="text-xs font-black flex items-center justify-between">
                <span>🔄 {_t('كل أسبوع', 'Every Week', 'Jede Woche')}</span>
                {scheduleRecurrence === 'weekly' && <Check className="w-3.5 h-3.5" />}
              </div>
              <div className={`text-[10px] mt-0.5 ${scheduleRecurrence === 'weekly' ? 'text-white/80' : 'text-text-muted'}`}>
                {_t('حصة أسبوعية منتظمة', 'Regular weekly', 'Regelmäßig')}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setScheduleRecurrence('biweekly_a')}
              className={`min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2 rounded-xl border text-start transition-all cursor-pointer ${
                scheduleRecurrence === 'biweekly_a'
                  ? 'bg-primary text-white border-primary shadow-xs'
                  : 'bg-surface border-surface-border hover:bg-surface-hover text-text-main'
              }`}
            >
              <div className="text-xs font-black flex items-center justify-between">
                <span>🅰️ {_t('أسبوع وآسبوع (أ)', 'Bi-weekly (A)', 'Alle 2 Wochen (A)')}</span>
                {scheduleRecurrence === 'biweekly_a' && <Check className="w-3.5 h-3.5" />}
              </div>
              <div className={`text-[10px] mt-0.5 ${scheduleRecurrence === 'biweekly_a' ? 'text-white/80' : 'text-text-muted'}`}>
                {biweeklyStartsThisWeek('biweekly_a')
                  ? _t('هذا الأسبوع وكل أسبوعين', 'This week & every 2w', 'Diese Woche & alle 2W')
                  : _t('الأسبوع القادم وكل أسبوعين', 'Next week & every 2w', 'Nächste Woche & alle 2W')}
              </div>
            </button>

            <button
              type="button"
              onClick={() => setScheduleRecurrence('biweekly_b')}
              className={`min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2 rounded-xl border text-start transition-all cursor-pointer ${
                scheduleRecurrence === 'biweekly_b'
                  ? 'bg-primary text-white border-primary shadow-xs'
                  : 'bg-surface border-surface-border hover:bg-surface-hover text-text-main'
              }`}
            >
              <div className="text-xs font-black flex items-center justify-between">
                <span>🅱️ {_t('أسبوع وآسبوع (ب)', 'Bi-weekly (B)', 'Alle 2 Wochen (B)')}</span>
                {scheduleRecurrence === 'biweekly_b' && <Check className="w-3.5 h-3.5" />}
              </div>
              <div className={`text-[10px] mt-0.5 ${scheduleRecurrence === 'biweekly_b' ? 'text-white/80' : 'text-text-muted'}`}>
                {biweeklyStartsThisWeek('biweekly_b')
                  ? _t('هذا الأسبوع وكل أسبوعين', 'This week & every 2w', 'Diese Woche & alle 2W')
                  : _t('الأسبوع القادم وكل أسبوعين', 'Next week & every 2w', 'Nächste Woche & alle 2W')}
              </div>
            </button>
          </div>

          {scheduleRecurrence !== 'weekly' && (
            <div className="p-2 rounded-lg bg-primary/10 border border-primary/20 text-[11px] font-semibold text-primary flex items-start gap-1.5">
              <Info className="w-3.5 h-3.5 shrink-0 mt-0.5 text-primary" />
              <span>
                {scheduleRecurrence === 'biweekly_a'
                  ? (biweeklyStartsThisWeek('biweekly_a')
                      ? _t('الحصص ستُجدول في أسبوع (أ) فقط (يبدأ هذا الأسبوع). يمكنك إضافة طالب أو مجموعة أخرى في أسبوع (ب) لنفس اليوم والساعة دون أي تعارض!', 'Lessons will occur on Week A only (starts this week). You can add another student or group on Week B for the same time slot without conflict!', 'Unterricht findet nur in Woche A statt (beginnt diese Woche). Sie können eine andere Gruppe für Woche B zur selben Zeit anlegen!')
                      : _t('الحصص ستُجدول في أسبوع (أ) فقط (يبدأ الأسبوع القادم). يمكنك إضافة طالب أو مجموعة أخرى في أسبوع (ب) لنفس اليوم والساعة دون أي تعارض!', 'Lessons will occur on Week A only (starts next week). You can add another student or group on Week B for the same time slot without conflict!', 'Unterricht findet nur in Woche A statt (beginnt nächste Woche). Sie können eine andere Gruppe für Woche B zur selben Zeit anlegen!'))
                  : (biweeklyStartsThisWeek('biweekly_b')
                      ? _t('الحصص ستُجدول في أسبوع (ب) فقط (يبدأ هذا الأسبوع). يتيح لك مشاركة نفس الوقت بالتناوب مع طالب أسبوع (أ)!', 'Lessons will occur on Week B only (starts this week). Allows sharing the exact same time slot alternately with Week A!', 'Unterricht findet nur in Woche B statt (beginnt diese Woche). Erlaubt das Teilen des Termins mit Woche A!')
                      : _t('الحصص ستُجدول في أسبوع (ب) فقط (يبدأ الأسبوع القادم). يتيح لك مشاركة نفس الوقت بالتناوب مع طالب أسبوع (أ)!', 'Lessons will occur on Week B only (starts next week). Allows sharing the exact same time slot alternately with Week A!', 'Unterricht findet nur in Woche B statt (beginnt nächste Woche). Erlaubt das Teilen des Termins mit Woche A!'))}
              </span>
            </div>
          )}
        </div>

        {scheduleDays.length > 0 && (
          <div className="space-y-2 relative z-10 pt-2 border-t border-primary-border/20">
            <label className="text-xs font-bold text-primary-hover dark:text-primary-hover">Uhrzeit pro Tag (Time per Day)</label>
            <div className="grid grid-cols-1 min-[480px]:grid-cols-2 gap-2">
              {scheduleDays.map(day => (
                <div key={day} className="flex items-center gap-2 bg-surface p-2 rounded-xl border border-primary-border/20">
                  <span className="text-xs font-bold text-primary shrink-0 truncate">{day}</span>
                  <input
                    type="time"
                    value={dayTimes[day] || scheduleTime || '17:00'}
                    onChange={(e) => setDayTimes(prev => ({ ...prev, [day]: e.target.value }))}
                    className="min-h-[44px] flex-1 min-w-0 bg-transparent text-xs font-mono font-bold focus:outline-none text-slate-800 dark:text-slate-200"
                  />
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Lesson Duration per Group */}
        <div className="pt-2 border-t border-primary-border/60 dark:border-primary-border/60 space-y-1 relative z-10">
          <label className="text-xs font-bold text-primary-hover dark:text-primary/70 flex items-center gap-1.5">
            <span>{t('lesson_duration_label')}:</span>
          </label>
          <select
            value={lessonDurationMinutes}
            onChange={(e) => setLessonDurationMinutes(Number(e.target.value))}
            className="min-h-[44px] w-full px-3 py-2 bg-surface border border-primary-border dark:border-primary-border rounded-xl text-xs font-bold text-primary dark:text-primary/70"
          >
            <option value={60}>60 Min (1 Std / 1 Hour - Default)</option>
            <option value={75}>75 Min (1h 15m)</option>
            <option value={90}>90 Min (1.5 Std / 1.5 Hours)</option>
            <option value={105}>105 Min (1h 45m)</option>
            <option value={120}>120 Min (2 Std / 2 Hours)</option>
            <option value={150}>150 Min (2.5 Std / 2.5 Hours)</option>
            <option value={180}>180 Min (3 Std / 3 Hours)</option>
          </select>
        </div>
      </div>

      {/* Type specific links */}
      {type === 'online' ? (
        <div className="space-y-3">
          <div className="space-y-1">
            <label className="text-xs font-bold text-text-main">
              {_t('منصة الحصة الأونلاين', 'Online lesson platform', 'Online-Plattform')}
            </label>
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setOnlinePlatform('zoom')}
                className={`min-h-[44px] py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                  onlinePlatform === 'zoom'
                    ? 'bg-primary text-white border-primary shadow-2xs'
                    : 'bg-surface-hover text-text-main border-surface-border dark:border-surface-border-soft'
                }`}
              >
                Zoom
              </button>
              <button
                type="button"
                onClick={() => setOnlinePlatform('meet')}
                className={`min-h-[44px] py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                  onlinePlatform === 'meet'
                    ? 'bg-primary text-white border-primary shadow-2xs'
                    : 'bg-surface-hover text-text-main border-surface-border dark:border-surface-border-soft'
                }`}
              >
                Google Meet
              </button>
            </div>
            <p className="text-[10px] text-text-muted font-medium">
              {onlinePlatform === 'meet'
                ? _t('الحصص هتستخدم رابط Google Meet، ومش هيتولد لها اجتماع Zoom.', 'Lessons will use the Google Meet link — no Zoom meeting will be generated.', 'Die Stunden nutzen den Google-Meet-Link — es wird kein Zoom-Meeting erstellt.')
                : _t('الحصص هتستخدم رابط Zoom.', 'Lessons will use the Zoom link.', 'Die Stunden nutzen den Zoom-Link.')}
            </p>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-bold text-text-main flex items-center justify-between">
              <span>
                {onlinePlatform === 'meet'
                  ? _t('رابط Google Meet الدائم (اختياري)', 'Permanent Google Meet Link (Optional)', 'Permanenter Google-Meet-Link (Optional)')
                  : _t('رابط زووم الدائم (اختياري)', 'Permanent Zoom Link (Optional)', 'Permanenter Zoom-Link (Optional)')}
              </span>
              <span className="text-[10px] text-text-muted font-normal">{_t('اختياري', 'Optional', 'Optional')}</span>
            </label>
            <input
              type="url"
              value={onlinePlatform === 'meet' ? meetLink : zoomLink}
              onChange={(e) => {
                const value = e.target.value;
                const detected = detectMeetingLinkPlatform(value);
                // Pasting a Meet link switches the platform (label follows),
                // and vice versa — the link domain is the truth.
                if (detected && detected !== onlinePlatform) {
                  setOnlinePlatform(detected);
                  if (detected === 'meet') setMeetLink(value); else setZoomLink(value);
                  return;
                }
                if (onlinePlatform === 'meet') setMeetLink(value); else setZoomLink(value);
              }}
              placeholder={onlinePlatform === 'meet' ? 'https://meet.google.com/...' : 'https://zoom.us/j/...'}
              className="min-h-[44px] w-full px-3 py-2 bg-surface-hover border border-surface-border dark:border-surface-border-soft rounded-xl text-xs font-mono"
            />
          </div>
        </div>
      ) : (
        <div className="space-y-1">
          <label className="text-xs font-bold text-text-main flex items-center justify-between">
            <span>Standort / Adresse (Location) *</span>
            <span className="text-[10px] text-text-muted font-normal">Required</span>
          </label>
          <textarea
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            rows={2}
            className="min-h-[44px] w-full px-3 py-2 bg-surface-hover border border-surface-border dark:border-surface-border-soft rounded-xl text-xs font-semibold resize-none"
          />
        </div>
      )}

      <div className="pt-2 border-t border-surface-border dark:border-surface-border-soft">
        <div className="space-y-1">
          <label className="text-xs font-bold text-text-main">
            WhatsApp Group Link (Optional)
          </label>
          <input
            type="url"
            value={whatsAppGroupLink}
            onChange={(e) => setWhatsAppGroupLink(e.target.value)}
            placeholder="https://chat.whatsapp.com/..."
            className="min-h-[44px] w-full px-3 py-2 bg-surface-hover border border-surface-border dark:border-surface-border-soft rounded-xl text-xs font-mono"
          />
        </div>
      </div>

      {children}
    </form>
  );
};
