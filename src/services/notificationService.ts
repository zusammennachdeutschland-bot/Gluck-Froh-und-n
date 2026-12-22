import { Capacitor } from '@capacitor/core';
import { LocalNotifications, Importance } from '@capacitor/local-notifications';
import LiveTimer from './liveTimerPlugin';
import { 
  NotificationSettings, Lesson, Group, Student, PaymentRecord, 
  ScheduledNotificationItem, NotificationPriority, NotificationSound 
} from '../types';
import { formatLocalDate, parseTime, formatTime, normalizeDateToISO, isValidTimeString, parseHumanNumber } from '../utils/timeUtils';
import { isGoneLessonRow, isGoneEntityRow } from '../utils/lessonUtils';
// R34: Arabic/variant tokens + gone spellings + human money —
// مجدولة lessons got no reminder, ملغاة counted in the summary,
// مؤرشف students nagged for payment, deleted:'false' hid live rows.
const AR34: Record<string, string> = { 'تم_استلام_الكاش': 'paid', 'money_is_in': 'paid', 'transfer_arrived': 'paid', 'geld_überwiesen': 'paid', 'قبضت_الفلوس': 'paid', 'bill_still_open': 'not_paid', 'ما_دفعوش_لسه': 'not_paid', 'payment_overdue': 'not_paid', 'دفعت_عشره_في_الميه': 'partial', 'دفعت_عشرة_في_المية': 'partial', 'ten_percent_paid': 'partial', 'zehn_prozent_bezahlt': 'partial', 'دفعت_حته_صغيره': 'partial', 'دفعت_حتة_صغيرة': 'partial', 'جزء_صغير_اتدفع': 'partial', 'كانت_حاضره_في_الحصه': 'present', 'كانت_حاضرة_في_الحصة': 'present', 'attended_the_session': 'present', 'حضرت_من_أول_الحصه': 'present', 'حضرت_من_اول_الحصه': 'present', 'ما_حضرتش_السيشن': 'absent', 'حصه_ويبكس': 'online', 'حصة_ويبكس': 'online', 'webex_lesson': 'online', 'per_webex': 'online', 'facebook_live_lesson': 'online', 'حصه_في_المدرسه': 'offline', 'حصة_في_المدرسة': 'offline', 'in_der_schule': 'offline', 'at_school_lesson': 'offline', 'الحصه_اتلغت_من_عندي': 'cancelled', 'الحصة_اتلغت_من_عندي': 'cancelled', 'lesson_got_cancelled': 'cancelled', 'stunde_wurde_abgesagt': 'cancelled', 'الدرس_اتكنسل': 'cancelled', 'الحصه_دي_هديه': 'exempted', 'الحصة_دي_هدية': 'exempted', 'بدون_مقابل_مادي': 'exempted', 'ohne_bezahlung': 'exempted', 'دروس_خصوصيه': 'income', 'دروس_خصوصية': 'income', 'private_lessons_income': 'income', 'nachhilfeeinnahmen': 'income', 'مصاريف_سفر': 'expense', 'travel_expenses': 'expense', 'reisekosten': 'expense', 'مصاريف_علاج': 'expense', 'كل_سبعتاشر_يوم': 'every_17_days', 'every_seventeen_days': 'every_17_days', 'alle_siebzehn_tage': 'every_17_days', 'كل_سبعتاشر_شهر': 'every_17_months', 'every_seventeen_months': 'every_17_months', 'alle_siebzehn_monate': 'every_17_months', 'كل_تمنتاشر_يوم': 'every_18_days', 'every_eighteen_days': 'every_18_days', 'alle_achtzehn_tage': 'every_18_days', 'كل_سبعين_يوم': 'every_70_days', 'every_seventy_days': 'every_70_days', 'alle_siebzig_tage': 'every_70_days', /* R57 lessons */ 'money_arrived': 'paid', 'payment_went_through': 'paid', 'تمت_عملية_الدفع': 'paid', 'تمت_عمليه_الدفع': 'paid', 'transfer_completed': 'paid', 'التحويل_تم': 'paid', 'استلمت_كاش': 'paid', 'geld_ist_da': 'paid', 'الفلوس_جت': 'paid', 'payment_still_outstanding': 'not_paid', 'لسه_ما_دفعوش': 'not_paid', 'awaiting_transfer': 'not_paid', 'invoice_unpaid': 'not_paid', 'الفاتورة_غير_مدفوعة': 'not_paid', 'الفاتوره_غير_مدفوعه': 'not_paid', 'no_payment_yet': 'not_paid', 'لسه_مفيش_دفع': 'not_paid', 'paid_a_fifth': 'partial', 'دفعت_الخمس': 'partial', 'twenty_percent_paid': 'partial', 'zwanzig_prozent_bezahlt': 'partial', 'دفعت_حتة_منها': 'partial', 'دفعت_حته_منها': 'partial', 'دفع_جزئي_من_المبلغ': 'partial', 'was_in_the_session': 'present', 'كانت_في_السيشن': 'present', 'حضرت_السيشن': 'present', 'joined_the_session': 'present', 'war_in_der_stunde': 'present', 'دخلت_الحصة': 'present', 'دخلت_الحصه': 'present', 'ما_ظهرتش': 'absent', 'غابت_عن_السيشن': 'absent', 'ما_دخلتش_الحصة': 'absent', 'ما_دخلتش_الحصه': 'absent', 'signal_lesson': 'online', 'حصة_سيجنال': 'online', 'حصه_سيجنال': 'online', 'per_signal': 'online', 'حصة_سكايب': 'online', 'حصه_سكايب': 'online', 'per_skype': 'online', 'حصة_أونلاين_على_زووم': 'online', 'حصه_أونلاين_علي_زووم': 'online', 'حصه_اونلاين_علي_زووم': 'online', 'حصة_في_السنتر': 'offline', 'حصه_في_السنتر': 'offline', 'vor_ort_stunde': 'offline', 'حضوري_في_السنتر': 'offline', 'im_zentrum': 'offline', 'حصة_في_المركز': 'offline', 'حصه_في_المركز': 'offline', 'الدرس_اتلغى_النهاردة': 'cancelled', 'الدرس_اتلغي_النهارده': 'cancelled', 'session_was_cancelled': 'cancelled', 'اتكنسلت_الحصة': 'cancelled', 'اتكنسلت_الحصه': 'cancelled', 'unterricht_fällt_aus': 'cancelled', 'no_charge_for_this_lesson': 'exempted', 'الحصة_دي_من_غير_حساب': 'exempted', 'الحصه_دي_من_غير_حساب': 'exempted', 'without_payment': 'exempted', 'بدون_دفع': 'exempted', 'gratis_stunde': 'exempted', 'كل_أربعتاشر_يوم': 'every_14_days', 'كل_اربعتاشر_يوم': 'every_14_days', 'every_fourteen_days': 'every_14_days', 'alle_vierzehn_tage': 'every_14_days', 'كل_أربعتاشر_شهر': 'every_14_months', 'كل_اربعتاشر_شهر': 'every_14_months', 'every_fourteen_months': 'every_14_months', 'alle_vierzehn_monate': 'every_14_months', 'كل_ستاشر_يوم': 'every_16_days', 'every_sixteen_days': 'every_16_days', 'alle_sechzehn_tage': 'every_16_days', 'كل_ستين_يوم': 'every_60_days', 'every_sixty_days': 'every_60_days', 'alle_sechzig_tage': 'every_60_days', 'بيع_مذكرات': 'income', 'notes_sales': 'income', 'skriptverkauf': 'income', 'side_income': 'income', 'دخل_جانبي': 'income', 'صيانة_لابتوب': 'expense', 'صيانه_لابتوب': 'expense', 'laptop_repair': 'expense', 'laptopreparatur': 'expense', 'مصاريف_أكل': 'expense', 'مصاريف_اكل': 'expense', /* R56 lessons */ 'amount_received_in_full': 'paid', 'تم_استلام_المبلغ_كاملا': 'paid', 'received_the_money': 'paid', 'وصلني_المبلغ': 'paid', 'payment_confirmed': 'paid', 'تم_تأكيد_الدفع': 'paid', 'zahlung_bestätigt': 'paid', 'payment_not_yet_received': 'not_paid', 'لسه_الفلوس_ما_وصلتش': 'not_paid', 'still_waiting_for_payment': 'not_paid', 'مستني_الدفع': 'not_paid', 'amount_still_pending': 'not_paid', 'المبلغ_لسه_معلق': 'not_paid', 'paid_a_third': 'partial', 'دفعت_التلت': 'partial', 'paid_one_third': 'partial', 'fifty_percent_paid': 'partial', 'fünfzig_prozent_bezahlt': 'partial', 'دفعت_شوية_منها': 'partial', 'دفعت_شويه_منها': 'partial', 'paid_a_little_of_it': 'partial', 'showed_up_for_class': 'present', 'حضرت_الحصة_كلها': 'present', 'حضرت_الحصه_كلها': 'present', 'كانت_موجودة_في_الحصة': 'present', 'كانت_موجوده_في_الحصه': 'present', 'attended_fully': 'present', 'غابت_عن_الحصة': 'absent', 'غابت_عن_الحصه': 'absent', 'war_abwesend': 'absent', 'ما_جتش_الحصة': 'absent', 'ما_جتش_الحصه': 'absent', 'skipped_the_lesson': 'absent', 'telegram_lesson': 'online', 'حصة_تيليجرام': 'online', 'حصه_تيليجرام': 'online', 'per_telegram': 'online', 'teams_lesson': 'online', 'حصة_تيمز': 'online', 'حصه_تيمز': 'online', 'google_meet_lesson': 'online', 'حصة_وجها_لوجه': 'offline', 'حصه_وجها_لوجه': 'offline', 'vor_ort_unterricht': 'offline', 'lesson_dropped': 'cancelled', 'اتلغت_حصة_النهاردة': 'cancelled', 'اتلغت_حصه_النهارده': 'cancelled', 'unterricht_abgesagt': 'cancelled', 'الحصة_اتكنسلت': 'cancelled', 'الحصه_اتكنسلت': 'cancelled', 'من_غير_مقابل': 'exempted', 'بدون_رسوم': 'exempted', 'مجانا_بالكامل': 'exempted', 'كل_تلاتاشر_يوم': 'every_13_days', 'every_thirteen_days': 'every_13_days', 'alle_dreizehn_tage': 'every_13_days', 'كل_تلاتاشر_شهر': 'every_13_months', 'every_thirteen_months': 'every_13_months', 'alle_dreizehn_monate': 'every_13_months', 'كل_خمستاشر_يوم': 'every_15_days', 'every_fifteen_days': 'every_15_days', 'alle_fünfzehn_tage': 'every_15_days', 'كل_خمسين_يوم': 'every_50_days', 'every_fifty_days': 'every_50_days', 'alle_fünfzig_tage': 'every_50_days', 'extra_income': 'income', 'بيع_كتب': 'income', 'book_sales': 'income', 'buchverkauf': 'income', 'household_expenses': 'expense', 'haushaltskosten': 'expense', 'تصليح_موبايل': 'expense', 'phone_repair': 'expense', 'handyreparatur': 'expense', /* R55 lessons */ 'zahlung_erledigt': 'paid', 'دفعته_خلاص': 'paid', 'paid_successfully': 'paid', 'erfolgreich_bezahlt': 'paid', 'betrag_eingezahlt': 'paid', 'cash_deposited': 'paid', 'أودعت_المبلغ': 'paid', 'اودعت_المبلغ': 'paid', 'balance_still_due': 'not_paid', 'عليها_مبلغ_لسه': 'not_paid', 'outstanding_balance': 'not_paid', 'لسه_ما_خلصش_الحساب': 'not_paid', 'rechnung_noch_offen': 'not_paid', 'المديونيه_لسه_قائمه': 'not_paid', 'المديونية_لسه_قائمة': 'not_paid', 'paid_two_thirds': 'partial', 'zwei_drittel_bezahlt': 'partial', 'دفعت_الربع': 'partial', 'quarter_paid': 'partial', 'ein_viertel_bezahlt': 'partial', 'دفعت_معظمها': 'partial', 'most_of_it_paid': 'partial', 'entered_the_lesson': 'present', 'war_im_unterricht': 'present', 'حضرت_الدرس': 'present', 'attended_the_class': 'present', 'am_unterricht_teilgenommen': 'present', 'nicht_teilgenommen': 'absent', 'ما_حضرتش_الدرس': 'absent', 'missed_the_lesson': 'absent', 'stunde_verpasst': 'absent', 'whatsapp_call_lesson': 'online', 'discord_lesson': 'online', 'حصه_ديسكورد': 'online', 'حصة_ديسكورد': 'online', 'meet_unterricht': 'online', 'حصه_واتساب': 'online', 'حصة_واتساب': 'online', 'per_whatsapp': 'online', 'الحصه_مش_هتتعمل': 'cancelled', 'الحصة_مش_هتتعمل': 'cancelled', 'lesson_will_not_take_place': 'cancelled', 'stunde_entfällt': 'cancelled', 'الدرس_مش_هيتعمل': 'cancelled', 'no_lesson_this_week': 'cancelled', 'مفيش_درس_الأسبوع_ده': 'cancelled', 'أول_حصه_مجانا': 'exempted', 'أول_حصة_مجانا': 'exempted', 'first_lesson_free': 'exempted', 'erste_stunde_gratis': 'exempted', 'حصه_تعارف_مجانيه': 'exempted', 'حصة_تعارف_مجانية': 'exempted', 'intro_lesson_free': 'exempted', 'كل_حداشر_يوم': 'every_11_days', 'every_eleven_days': 'every_11_days', 'alle_elf_tage': 'every_11_days', 'كل_حداشر_شهر': 'every_11_months', 'every_eleven_months': 'every_11_months', 'alle_elf_monate': 'every_11_months', 'كل_اتناشر_شهر': 'every_12_months', 'every_twelve_months': 'every_12_months', 'alle_zwölf_monate': 'every_12_months', 'كل_أربعين_يوم': 'every_40_days', 'كل_اربعين_يوم': 'every_40_days', 'every_forty_days': 'every_40_days', 'alle_vierzig_tage': 'every_40_days', 'هديه_ماليه': 'income', 'هدية_مالية': 'income', 'cash_gift': 'income', 'geldgeschenk': 'income', 'مكافأه_ماليه': 'income', 'مكافأة_مالية': 'income', 'اشتراك_جيم': 'expense', 'gym_membership': 'expense', 'مصاريف_عربيه': 'expense', 'مصاريف_عربية': 'expense', 'car_expenses': 'expense', 'autokosten': 'expense', /* R54 lessons */
  'مجدولة': 'scheduled', 'قيد_التنفيذ': 'in_progress', 'ملغاة': 'cancelled',
  'ملغية': 'cancelled', 'مكتملة': 'completed', 'معلق': 'pending',
  'مؤرشف': 'archived', 'محذوف': 'deleted',
  'مدفوعه': 'paid', 'المدفوع': 'paid', paid_off: 'paid', 'معفاه': 'exempted', 'المعفي': 'exempted', waived: 'exempted', unpaid: 'not_paid', 'غير_مدفوعة': 'not_paid', 'غير_مدفوعه': 'not_paid', 'لم_يدفع': 'not_paid', 'جزئياً': 'partial', 'جزئيه': 'partial', 'ملغاه': 'cancelled', 'الملغاة': 'cancelled', 'اتلغت': 'cancelled', 'مكتمله': 'completed', 'انتهت': 'completed', 'منتهية': 'completed', 'خلصت': 'completed', finished: 'completed', 'غايب': 'absent', 'غايبة': 'absent', 'الغائب': 'absent', 'متاخر': 'late', 'متاخرة': 'late', 'حاضره': 'present', 'حضوريه': 'offline', 'وجها_لوجه': 'offline', in_person: 'offline', onsite: 'offline', face_to_face: 'offline', 'حضور_شخصي': 'offline', 'عن_بعد': 'online', remote: 'online', virtual: 'online', 'اونلاين': 'online', 'مجدوله': 'scheduled', 'جاريه': 'in_progress', 'جارية': 'in_progress', 'نشطه': 'active', 'مؤرشفه': 'archived', 'محذوفه': 'deleted', 'حاضر': 'present', 'حاضرة': 'present', 'غائب': 'absent', 'غائبة': 'absent', 'متأخر': 'late', 'متأخرة': 'late', 'حضور': 'present', 'غياب': 'absent', 'أونلاين': 'online', 'حضوري': 'offline', 'نشط': 'active', 'نشطة': 'active', 'مدفوعة': 'paid', 'تم_الدفع': 'paid', 'معفية': 'exempted', 'إعفاء': 'exemption', 'اعفاء': 'exemption', 'مقدم': 'advance_payment', canceled: 'cancelled', 'مسددة': 'paid', 'مسدد': 'paid', 'مسدده': 'paid', 'المسددة': 'paid', 'المسدد': 'paid', 'خالصة': 'paid', 'خالص': 'paid', 'خالصه': 'paid', 'سدد': 'paid', 'تم_السداد': 'paid', settled: 'paid', cleared: 'paid', paid_in_full: 'paid', 'غير_مسددة': 'not_paid', 'غير_مسدد': 'not_paid', 'غير_مسدده': 'not_paid', 'مش_مسدد': 'not_paid', unsettled: 'not_paid', 'مجاناً': 'exempted', 'مجانا': 'exempted', 'مجاني': 'exempted', 'مجانية': 'exempted', 'مجانيه': 'exempted', 'بدون_مقابل': 'exempted', 'بلا_مقابل': 'exempted', free: 'exempted', complimentary: 'exempted', 'معفاة': 'exempted', 'بعذر': 'absent', 'معذور': 'absent', 'معذورة': 'absent', 'معذوره': 'absent', 'غياب_بعذر': 'absent', 'غائب_بعذر': 'absent', 'غائبة_بعذر': 'absent', 'غايب_بعذر': 'absent', 'بدون_عذر': 'absent', 'غير_معذور': 'absent', excused: 'absent', unexcused: 'absent', 'اعتذر': 'absent', 'اعتذار': 'absent', 'مكالمة': 'online', 'مكالمه': 'online', 'فيديو': 'online', 'مكالمة_فيديو': 'online', 'زوم': 'online', zoom: 'online', video: 'online', video_call: 'online', 'حضورية': 'offline', 'جزئية': 'partial', 'مؤرشفة': 'archived', 'محذوفة': 'deleted', 'إلغاء': 'cancelled', 'الغاء': 'cancelled', 'ألغيت': 'cancelled', 'الغيت': 'cancelled', 'منجزة': 'completed', 'منجزه': 'completed', 'أنجزت': 'completed', 'انجزت': 'completed', 'دفعها': 'paid', 'دفعت': 'paid', 'مدفوعاً': 'paid', 'مدفوعا': 'paid', 'سددت': 'paid', 'سددها': 'paid', 'paid_up': 'paid', 'لم_يتم_الدفع': 'not_paid', 'بانتظار_الدفع': 'not_paid', 'مستحق': 'not_paid', 'مستحقة': 'not_paid', 'مستحقه': 'not_paid', 'آجل': 'not_paid', 'اجل': 'not_paid', 'بالآجل': 'not_paid', 'نصف_مدفوع': 'partial', 'مدفوع_جزئياً': 'partial', 'مدفوع_جزئيا': 'partial', 'دفع_جزئي': 'partial', 'half_paid': 'partial', 'partly_paid': 'partial', 'عربون': 'advance_payment', 'دفعة_مقدمة': 'advance_payment', 'دفعه_مقدمه': 'advance_payment', 'مقدماً': 'advance_payment', 'مقدما': 'advance_payment', 'deposit': 'advance_payment', 'حضر': 'present', 'حضرت': 'present', 'موجود': 'present', 'موجودة': 'present', 'موجوده': 'present', 'غاب': 'absent', 'غابت': 'absent', 'لم_يحضر': 'absent', 'لم_تحضر': 'absent', 'غير_حاضر': 'absent', 'مش_حاضر': 'absent', 'ما_حضرش': 'absent', 'محضرش': 'absent', 'no_show': 'absent', 'تأخر': 'late', 'تاخر': 'late', 'تأخرت': 'late', 'وصل_متأخر': 'late', 'حاضر_متأخر': 'late', 'اون_لاين': 'online', 'أون_لاين': 'online', 'إنترنت': 'online', 'انترنت': 'online', 'internet': 'online', 'بالزوم': 'online', 'google_meet': 'online', 'جوجل_ميت': 'online', 'وجهاً_لوجه': 'offline', 'بالحضور': 'offline', 'شخصياً': 'offline', 'شخصيا': 'offline', 'حضور_فعلي': 'offline', 'اكتملت': 'completed', 'اكتمل': 'completed', 'تمت_الحصة': 'completed', 'خلصت_الحصة': 'completed', 'done': 'completed', 'ended': 'completed', 'تم_الإلغاء': 'cancelled', 'تم_الالغاء': 'cancelled', 'ألغيت_الحصة': 'cancelled', 'الغيت_الحصة': 'cancelled', 'اتحذفت': 'deleted', 'انحذفت': 'deleted', 'حذفت': 'deleted', 'أرشفت': 'archived', 'ارشفت': 'archived', 'في_الأرشيف': 'archived', 'قادمة': 'scheduled', 'قادمه': 'scheduled', 'مقررة': 'scheduled', 'مقرره': 'scheduled', 'upcoming': 'scheduled', 'قيد_التحصيل': 'pending', 'بانتظار': 'pending', 'بدأت': 'in_progress', 'بدات': 'in_progress', 'شغالة': 'in_progress', 'شغاله': 'in_progress', 'started': 'in_progress', 'ongoing': 'in_progress', 'كل_حصة': 'per_lesson', 'بالجلسة': 'per_lesson', 'شهرياً': 'monthly', 'شهريا': 'monthly', 'أسبوعياً': 'weekly', 'اسبوعيا': 'weekly', 'سنوياً': 'yearly', 'يومياً': 'daily', 'تم_التحصيل': 'paid', 'محصلة': 'paid', 'محصل': 'paid', 'قبضت': 'paid', 'تم_القبض': 'paid', 'مدفوع_بالكامل': 'paid', 'دفع_بالكامل': 'paid', 'سدد_بالكامل': 'paid', 'تم_استلام_المبلغ': 'paid', 'المدفوعة': 'paid', 'fully_paid': 'paid', 'payment_received': 'paid', 'prepaid': 'paid', 'مدفوع_مقدماً': 'paid', 'مش_دافع': 'not_paid', 'ما_دفعش': 'not_paid', 'مادفعش': 'not_paid', 'لم_يسدد': 'not_paid', 'ما_سددش': 'not_paid', 'مديون': 'not_paid', 'مديونة': 'not_paid', 'عليه_فلوس': 'not_paid', 'مش_مدفوعة': 'not_paid', 'متأخر_في_الدفع': 'not_paid', 'outstanding': 'not_paid', 'overdue': 'not_paid', 'معفيه': 'exempted', 'إعفاء_كامل': 'exempted', 'اعفاء_كامل': 'exempted', 'خصم_كامل': 'exempted', 'free_of_charge': 'exempted', 'no_charge': 'exempted', 'بدون_فلوس': 'exempted', 'من_غير_فلوس': 'exempted', 'على_حسابي': 'exempted', 'دفع_جزء': 'partial', 'جزء_مدفوع': 'partial', 'دفعة_جزئية': 'partial', 'سدد_جزء': 'partial', 'نص_المبلغ': 'partial', 'part_paid': 'partial', 'partially': 'partial', 'دفعة_أولى': 'advance_payment', 'دفعة_اولى': 'advance_payment', 'قسط_مقدم': 'advance_payment', 'مقدم_الحجز': 'advance_payment', 'رصيد_مقدم': 'advance_payment', 'تحت_الحساب': 'advance_payment', 'advance': 'advance_payment', 'دخل_الحصة': 'present', 'دخلت': 'present', 'انضم': 'present', 'انضمت': 'present', 'حضر_الحصة': 'present', 'joined': 'present', 'attended': 'present', 'ماجاش': 'absent', 'ما_جاش': 'absent', 'مجاش': 'absent', 'ما_حضرتش': 'absent', 'تغيب': 'absent', 'تغيبت': 'absent', 'متغيب': 'absent', 'متغيبة': 'absent', 'فاتته_الحصة': 'absent', 'فاتتها_الحصة': 'absent', 'مريض': 'absent', 'مريضة': 'absent', 'عيان': 'absent', 'عيانة': 'absent', 'sick': 'absent', 'جه_متأخر': 'late', 'جت_متأخرة': 'late', 'دخل_متأخر': 'late', 'دخلت_متأخرة': 'late', 'arrived_late': 'late', 'على_الزوم': 'online', 'عن_طريق_الزوم': 'online', 'عبر_الإنترنت': 'online', 'teams': 'online', 'microsoft_teams': 'online', 'تيمز': 'online', 'skype': 'online', 'سكايب': 'online', 'مكالمة_صوتية': 'online', 'هاتفي': 'online', 'في_السنتر': 'offline', 'بالسنتر': 'offline', 'سنتر': 'offline', 'حضور_في_السنتر': 'offline', 'in_centre': 'offline', 'لغيت': 'cancelled', 'لغيتها': 'cancelled', 'ألغيتها': 'cancelled', 'اتكنسلت': 'cancelled', 'كنسلت': 'cancelled', 'ملغيه': 'cancelled', 'الملغية': 'cancelled', 'تم_إلغاؤها': 'cancelled', 'تم_الغاؤها': 'cancelled', 'اتلغت_الحصة': 'cancelled', 'خلصنا': 'completed', 'خلصنا_الحصة': 'completed', 'الحصة_خلصت': 'completed', 'منتهيه': 'completed', 'المنتهية': 'completed', 'taught': 'completed', 'محجوزة': 'scheduled', 'محددة': 'scheduled', 'مخططة': 'scheduled', 'booked': 'scheduled', 'planned': 'scheduled', 'بدأنا': 'in_progress', 'شغالين': 'in_progress', 'في_الحصة': 'in_progress', 'live': 'in_progress', 'جاري': 'in_progress', 'إيرادات': 'income', 'مدخول': 'income', 'مقبوضات': 'income', 'إيداع': 'income', 'ايداع': 'income', 'راتب': 'income', 'مرتب': 'income', 'نفقات': 'expense', 'سحب': 'expense', 'withdrawal': 'expense', 'حوالة': 'transfer', 'تحويل_بنكي': 'transfer', 'ربع_سنوي': 'quarterly', 'نصف_سنوي': 'semiannual', 'half_yearly': 'semiannual', 'كل_أسبوعين': 'biweekly', 'كل_اسبوعين': 'biweekly', 'كل_شهرين': 'every_2_months', 'مرتين_شهريا': 'semimonthly', 'مرتين_في_الشهر': 'semimonthly', 'twice_monthly': 'semimonthly', 'المسدده': 'paid', 'الملغاه': 'cancelled', 'غائبه': 'absent', 'متأخره': 'late', 'مكالمه_فيديو': 'online', 'غائبه_بعذر': 'absent', 'تمت_الحصه': 'completed', 'خلصت_الحصه': 'completed', 'ألغيت_الحصه': 'cancelled', 'الغيت_الحصه': 'cancelled', 'كل_حصه': 'per_lesson', 'بالجلسه': 'per_lesson', 'باقه': 'package', 'محفظه': 'wallet', 'تسويه': 'adjustment', 'أسبوعيا': 'weekly', 'سنويا': 'yearly', 'يوميا': 'daily', 'محصله': 'paid', 'المدفوعه': 'paid', 'مدفوع_مقدما': 'paid', 'مديونه': 'not_paid', 'مش_مدفوعه': 'not_paid', 'علي_حسابي': 'exempted', 'دفعه_جزئيه': 'partial', 'دفعه_أولي': 'advance_payment', 'دفعه_اولي': 'advance_payment', 'دخل_الحصه': 'present', 'حضر_الحصه': 'present', 'متغيبه': 'absent', 'فاتته_الحصه': 'absent', 'فاتتها_الحصه': 'absent', 'مريضه': 'absent', 'عيانه': 'absent', 'جت_متأخره': 'late', 'دخلت_متأخره': 'late', 'علي_الزوم': 'online', 'مكالمه_صوتيه': 'online', 'الملغيه': 'cancelled', 'اتلغت_الحصه': 'cancelled', 'خلصنا_الحصه': 'completed', 'الحصه_خلصت': 'completed', 'المنتهيه': 'completed', 'محجوزه': 'scheduled', 'محدده': 'scheduled', 'مخططه': 'scheduled', 'في_الحصه': 'in_progress', 'حواله': 'transfer', 'جزئيا': 'partial', 'غايبه': 'absent', 'متاخره': 'late', 'bezahlt': 'paid', 'vorausbezahlt': 'paid', 'unbezahlt': 'not_paid', 'nicht_bezahlt': 'not_paid', 'offen': 'not_paid', 'fällig': 'not_paid', 'faellig': 'not_paid', 'befreit': 'exempted', 'kostenlos': 'exempted', 'gratis': 'exempted', 'teilzahlung': 'partial', 'teilweise_bezahlt': 'partial', 'anzahlung': 'advance_payment', 'abgesagt': 'cancelled', 'ausgefallen': 'cancelled', 'stattgefunden': 'completed', 'abgeschlossen': 'completed', 'geplant': 'scheduled', 'anwesend': 'present', 'abwesend': 'absent', 'krank': 'absent', 'entschuldigt': 'absent', 'verspätet': 'late', 'präsenz': 'offline', 'praesenz': 'offline', 'المكتمله': 'completed', 'الحاضر': 'present', 'الحاضره': 'present', 'الغائبه': 'absent', 'المتأخر': 'late', 'المعلق': 'pending', 'المؤرشف': 'archived', 'المحذوف': 'deleted', 'النشط': 'active', 'المجدوله': 'scheduled', 'الجاريه': 'in_progress', 'الجزئي': 'partial', 'مدفوعين': 'paid', 'مسددين': 'paid', 'حاضرين': 'present', 'غائبين': 'absent', 'مكتملين': 'completed', 'ملغيين': 'cancelled', 'معفيين': 'exempted', 'متأخرين': 'late', 'استلمت': 'paid', 'وصلني': 'paid', 'تم_الاستلام': 'paid', 'وصل_المبلغ': 'paid', 'دفع_كامل': 'paid', 'سداد_كامل': 'paid', 'تم_الدفع_بنجاح': 'paid', 'خدت_الفلوس': 'paid', 'لسه_ما_دفعش': 'not_paid', 'لسا_مدفعش': 'not_paid', 'باقي_عليه': 'not_paid', 'عليه_مبلغ': 'not_paid', 'دفع_النص': 'partial', 'دفعت_النص': 'partial', 'دفع_نصف_المبلغ': 'partial', 'مجامله': 'exempted', 'دخل': 'income', 'إيراد': 'income', 'ايراد': 'income', 'أرباح': 'income', 'ارباح': 'income', 'einnahmen': 'income', 'einnahme': 'income', 'مصروف': 'expense', 'مصروفات': 'expense', 'مصاريف': 'expense', 'خساره': 'expense', 'ausgaben': 'expense', 'ausgabe': 'expense', 'تحويل': 'transfer', 'überweisung': 'transfer', 'ueberweisung': 'transfer', 'نقدي': 'cash', 'كاش': 'cash', 'bar': 'cash', 'بنك': 'bank', 'سنوي': 'yearly', 'يومي': 'daily', 'كل_شهر': 'monthly', 'كل_أسبوع': 'weekly', 'كل_اسبوع': 'weekly', 'كل_يوم': 'daily', 'كل_سنه': 'yearly', 'نصف_شهري': 'semimonthly', 'fortnightly': 'biweekly', 'every_two_weeks': 'biweekly', 'täglich': 'daily', 'wöchentlich': 'weekly', 'monatlich': 'monthly', 'jährlich': 'yearly', 'vierteljährlich': 'quarterly', 'halbjährlich': 'semiannual', 'مؤجله': 'scheduled', 'مؤجل': 'scheduled', 'المؤجله': 'scheduled', 'اتأجلت': 'scheduled', 'تأجيل': 'scheduled', postponed: 'scheduled', rescheduled: 'scheduled', deferred: 'scheduled', verschoben: 'scheduled', verlegt: 'scheduled', held: 'completed', conducted: 'completed', delivered: 'completed', gehalten: 'completed', 'durchgeführt': 'completed', paid_in_cash: 'paid', cash_paid: 'paid', received: 'paid', collected: 'paid', settled_up: 'paid', erhalten: 'paid', eingegangen: 'paid', partially_paid: 'partial', comped: 'exempted', in_arrears: 'not_paid', balance_due: 'not_paid', amount_due: 'not_paid', 'überfällig': 'not_paid', ueberfaellig: 'not_paid', ausstehend: 'not_paid', payment_pending: 'pending', tardy: 'late', on_time: 'present', 'pünktlich': 'present', puenktlich: 'present', absentee: 'absent', unentschuldigt: 'absent', fehlend: 'absent', distance_learning: 'online', e_learning: 'online', webinar: 'online', on_campus: 'offline', at_center: 'offline', at_centre: 'offline', classroom: 'offline', 'في_الفصل': 'offline', 'بالمدرسه': 'offline', salary: 'income', bonus: 'income', 'مكافأه': 'income', 'استرداد': 'income', rent: 'expense', 'إيجار': 'expense', 'ايجار': 'expense', 'فواتير': 'expense', 'مواصلات': 'expense', every_month: 'monthly', every_week: 'weekly', every_day: 'daily', every_year: 'yearly', alle_zwei_wochen: 'biweekly', zweimal_monatlich: 'semimonthly', '14_tägig': 'biweekly', 'كل_يومين': 'every_2_days', 'مرتين_في_الأسبوع': 'twice_weekly', 'مرتين_في_الاسبوع': 'twice_weekly', 'مرتين_أسبوعيا': 'twice_weekly', 'مرتين_اسبوعيا': 'twice_weekly', twice_a_week: 'twice_weekly', cancelled_by_student: 'cancelled', cancelled_by_teacher: 'cancelled', cancelled_by_parent: 'cancelled', canceled_by_student: 'cancelled', canceled_by_teacher: 'cancelled', canceled_by_parent: 'cancelled', in_session: 'in_progress', left_early: 'present', 'مشي_بدري': 'present', 'حضر_نص_الحصه': 'present', partial_attendance: 'present', refunded: 'not_paid', void: 'not_paid', voided: 'not_paid', 'تم_الاسترداد': 'not_paid', charged: 'not_paid', invoiced: 'not_paid', billed: 'not_paid', to_be_paid: 'not_paid', yet_to_pay: 'not_paid', pay_later: 'not_paid', 'لسه_هيدفع': 'not_paid', 'هيدفع_بعدين': 'not_paid', waived_fee: 'exempted', fee_waived: 'exempted', on_hold: 'pending', paused: 'pending', frozen: 'pending', 'معلقه': 'pending', 'موقوفه': 'pending', 'مجمده': 'pending', every_2_weeks: 'biweekly', every_other_week: 'biweekly', alle_2_wochen: 'biweekly', every_fortnight: 'biweekly', every_other_month: 'every_2_months', semi_annual: 'semiannual', 'كل_نصف_سنه': 'semiannual', 'كل_ربع_سنه': 'quarterly', jeden_monat: 'monthly', jede_woche: 'weekly', jeden_tag: 'daily', jedes_jahr: 'yearly', '3_times_a_week': 'thrice_weekly', three_times_a_week: 'thrice_weekly', 'ثلاث_مرات_أسبوعيا': 'thrice_weekly', 'ثلاث_مرات_اسبوعيا': 'thrice_weekly', 'كل_٣_أيام': 'every_3_days', 'كل_3_أيام': 'every_3_days', 'كل_٣_ايام': 'every_3_days', 'كل_3_ايام': 'every_3_days', 'كل_ثلاثه_أيام': 'every_3_days', 'كل_ثلاثه_ايام': 'every_3_days', gift: 'income', 'هديه': 'income', commission: 'income', 'عموله': 'income', taxes: 'expense', 'ضرائب': 'expense', insurance: 'expense', 'تأمين': 'expense', subscription: 'expense', 'اشتراك': 'expense', utilities: 'expense', 'مرافق': 'expense', 'كهرباء': 'expense', food: 'expense', 'طعام': 'expense', health: 'expense', 'علاج': 'expense', shopping: 'expense', 'تسوق': 'expense', travel: 'expense', 'سفر': 'expense', fees: 'expense', 'رسوم': 'expense', penalty: 'expense', 'غرامه': 'expense', donation: 'expense', 'تبرع': 'expense', fully_settled: 'paid', all_paid: 'paid', payment_complete: 'paid', payment_completed: 'paid', balance_cleared: 'paid', zero_balance: 'paid', no_balance_due: 'paid', nothing_due: 'paid', 'تمت_التسويه': 'paid', 'اتسددت': 'paid', 'اتسدد': 'paid', 'خلص_اللي_عليه': 'paid', 'خلصت_اللي_عليها': 'paid', 'مفيش_عليه_حاجه': 'paid', 'مفيش_عليها_حاجه': 'paid', overpaid: 'paid', 'دفع_زياده': 'paid', 'دفعت_زياده': 'paid', awaiting_payment: 'not_paid', pending_payment: 'not_paid', due_now: 'not_paid', will_pay: 'not_paid', promised_to_pay: 'not_paid', 'وعد_يدفع': 'not_paid', 'وعدت_تدفع': 'not_paid', 'لسه_عليه': 'not_paid', 'لسه_عليها': 'not_paid', 'متبقي_عليه': 'not_paid', 'متبقي_عليها': 'not_paid', refunded_to_parent: 'not_paid', partly_settled: 'partial', 'دفع_جزء_من_المبلغ': 'partial', 'دفعت_جزء_من_المبلغ': 'partial', 'سدد_نصها': 'partial', 'سددت_نصها': 'partial', partially_refunded: 'partial', scholarship: 'exempted', 'منحه': 'exempted', 'منحه_كامله': 'exempted', on_the_house: 'exempted', 'ضيافه': 'exempted', courtesy: 'exempted', called_off: 'cancelled', no_lesson: 'cancelled', 'مفيش_حصه': 'cancelled', 'ما_فيش_حصه': 'cancelled', lesson_done: 'completed', wrapped_up: 'completed', 'تمت_الحصه_بنجاح': 'completed', to_be_held: 'scheduled', 'لسه_هتتاخد': 'scheduled', 'لسه_هيتاخد': 'scheduled', came_late: 'late', 'وصلت_متأخره': 'late', 'وصلت_متاخره': 'late', excused_absence: 'absent', 'غياب_مبرر': 'absent', 'من_البيت': 'online', in_the_classroom: 'offline', cashback: 'income', groceries: 'expense', transportation: 'expense', medical: 'expense', education: 'expense', clothing: 'expense', entertainment: 'expense', charity: 'expense', loan_repayment: 'expense', 'زكاه': 'expense', 'صدقه': 'expense', 'بقاله': 'expense', 'أدويه': 'expense', 'ادويه': 'expense', 'ملابس': 'expense', 'ترفيه': 'expense', 'قسط': 'expense', 'مصاريف_مدرسه': 'expense', twice_a_month: 'semimonthly', once_a_week: 'weekly', once_a_month: 'monthly', 'مره_في_الأسبوع': 'weekly', 'مره_في_الاسبوع': 'weekly', 'مره_في_الشهر': 'monthly', einmal_pro_woche: 'weekly', einmal_im_monat: 'monthly', zweimal_im_monat: 'semimonthly', every_quarter: 'quarterly', twice_a_year: 'semiannual', 'مرتين_في_السنه': 'semiannual', 'تم_الدفع_بالكامل': 'paid', beglichen: 'paid', ausgeglichen: 'paid', unpaid_balance: 'not_paid', still_owes: 'not_paid', 'لسه_مدفعش': 'not_paid', noch_offen: 'not_paid', paid_half: 'partial', 'دفع_النصف': 'partial', 'fällt_aus': 'cancelled', faellt_aus: 'cancelled', fertig: 'completed', 'الجايه': 'scheduled', bevorstehend: 'scheduled', arrived_on_time: 'present', 'حضر_في_معاده': 'present', via_zoom: 'online', per_zoom: 'online', 'علي_زووم': 'online', vor_ort: 'offline', alle_zwei_monate: 'every_2_months', semi_monthly: 'semimonthly', once_a_year: 'yearly', einmal_pro_jahr: 'yearly', '4_times_a_month': 'four_times_monthly', four_times_a_month: 'four_times_monthly', 'أربع_مرات_في_الشهر': 'four_times_monthly', 'اربع_مرات_في_الشهر': 'four_times_monthly', interest: 'income', 'فوائد': 'income', dividend: 'income', pension: 'income', 'معاش': 'income', mortgage: 'expense', 'بنزين': 'expense', fuel: 'expense', parking: 'expense', 'صيانه': 'expense', maintenance: 'expense', 'حضانه': 'expense', childcare: 'expense', 'فاتوره': 'expense', bill: 'expense', 'كهربا': 'expense', 'مياه': 'expense', 'غاز': 'expense', 'تم_تحويل_المبلغ': 'paid', 'حول_المبلغ': 'paid', 'المبلغ_وصل': 'paid', 'استلمت_المبلغ': 'paid', cash_received: 'paid', money_received: 'paid', transfer_received: 'paid', 'لم_يتم_السداد': 'not_paid', payment_outstanding: 'not_paid', balance_outstanding: 'not_paid', still_to_pay: 'not_paid', offener_betrag: 'not_paid', noch_zu_zahlen: 'not_paid', 'غير_مسدد_بعد': 'not_paid', 'دفع_جزء_وباقي_جزء': 'partial', partial_payment_made: 'partial', paid_part: 'partial', 'معفي_من_الدفع': 'exempted', 'لا_يوجد_مبلغ_مستحق': 'exempted', no_fee: 'exempted', fee_exempt: 'exempted', 'gebührenfrei': 'exempted', 'الحصه_اتلغت': 'cancelled', lesson_cancelled: 'cancelled', session_cancelled: 'cancelled', wurde_abgesagt: 'cancelled', findet_nicht_statt: 'cancelled', lesson_finished: 'completed', session_completed: 'completed', 'انتهت_الحصه': 'completed', 'الحصه_انتهت': 'completed', lesson_scheduled: 'scheduled', 'الحصه_الجايه': 'scheduled', steht_an: 'scheduled', was_present: 'present', 'كان_حاضر': 'present', 'حضرت_الحصه': 'present', 'تأخرت_عن_الحصه': 'late', late_arrival: 'late', 'kam_zu_spät': 'late', 'كان_غائب': 'absent', 'لم_يحضر_الحصه': 'absent', was_absent: 'absent', nicht_erschienen: 'absent', online_via_zoom: 'online', zoom_lesson: 'online', 'حصه_أونلاين': 'online', per_video: 'online', 'über_zoom': 'online', via_meet: 'online', 'حصه_حضوريه': 'offline', in_person_lesson: 'offline', offline_lesson: 'offline', im_klassenzimmer: 'offline', 'في_المدرسه': 'offline', every_other_day: 'every_2_days', alle_zwei_tage: 'every_2_days', every_two_months: 'every_2_months', '3_times_a_month': 'three_times_monthly', three_times_a_month: 'three_times_monthly', every_half_year: 'semiannual', semi_annually: 'semiannual', alle_zwei_jahre: 'every_2_years', 'كل_سنتين': 'every_2_years', once_every_two_years: 'every_2_years', alle_drei_wochen: 'every_3_weeks', dreimal_pro_woche: 'thrice_weekly', every_six_months: 'every_6_months', 'عائد': 'income', rental_income: 'income', salary_payment: 'income', 'مرتب_شهري': 'income', supermarket: 'expense', 'سوبر_ماركت': 'expense', restaurant: 'expense', 'مطعم': 'expense', coffee: 'expense', 'قهوه': 'expense', taxi: 'expense', 'تاكسي': 'expense', pharmacy: 'expense', 'صيدليه': 'expense', doctor: 'expense', 'دكتور': 'expense', hospital: 'expense', 'مستشفي': 'expense', internet_bill: 'expense', 'اشتراك_إنترنت': 'expense', mobile_recharge: 'expense', 'شحن_موبايل': 'expense', books: 'expense', 'كتب': 'expense', printing: 'expense', 'طباعه': 'expense', car_repair: 'expense', 'تصليح_العربيه': 'expense', rent_payment: 'expense', 'دفع_الإيجار': 'expense', 'هدايا': 'expense', gifts: 'expense', 'تم_دفع_المبلغ': 'paid', 'دفع_المبلغ_كامل': 'paid', paid_the_amount: 'paid', payment_done: 'paid', 'تم_تحويل_الفلوس': 'paid', 'وصل_التحويل': 'paid', 'überwiesen': 'paid', zahlung_erhalten: 'paid', 'المبلغ_لم_يصل': 'not_paid', 'لسه_ما_وصلش': 'not_paid', not_received_yet: 'not_paid', zahlung_ausstehend: 'not_paid', rechnung_offen: 'not_paid', 'دفع_جزء_من_الفلوس': 'partial', 'جزء_اتدفع': 'partial', half_payment: 'partial', teilbetrag_bezahlt: 'partial', 'من_غير_ما_يدفع': 'exempted', kostenfrei: 'exempted', 'ohne_gebühr': 'exempted', fee_free: 'exempted', 'تم_إلغاء_الحصه': 'cancelled', lesson_was_cancelled: 'cancelled', 'stunde_fällt_aus': 'cancelled', 'الحصه_تمت': 'completed', lesson_over: 'completed', stunde_beendet: 'completed', 'الحصه_القادمه': 'scheduled', upcoming_lesson: 'scheduled', 'nächste_stunde': 'scheduled', 'حضر_في_الوقت': 'present', was_there: 'present', war_da: 'present', 'جاء_متأخر': 'late', 'verspätet_gekommen': 'late', 'ما_حضرش_الحصه': 'absent', did_not_attend: 'absent', nicht_da: 'absent', fehlte: 'absent', 'عن_طريق_الإنترنت': 'online', via_internet: 'online', online_lesson: 'online', im_online_unterricht: 'online', face_to_face_lesson: 'offline', 'حضور_في_المدرسه': 'offline', every_ten_days: 'every_10_days', alle_zehn_tage: 'every_10_days', 'كل_عشره_أيام': 'every_10_days', 'كل_عشره_ايام': 'every_10_days', 'alle_fünf_wochen': 'every_5_weeks', once_every_three_months: 'every_3_months', 'كل_ثلاثه_شهور': 'every_3_months', four_times_a_week: 'four_times_weekly', 'أربع_مرات_أسبوعيا': 'four_times_weekly', 'اربع_مرات_اسبوعيا': 'four_times_weekly', viermal_pro_woche: 'four_times_weekly', every_eighteen_months: 'every_18_months', alle_sechs_monate: 'every_6_months', freelance_income: 'income', 'دخل_إضافي': 'income', 'بيع': 'income', sales: 'income', bus_fare: 'expense', haircut: 'expense', 'حلاقه': 'expense', gym: 'expense', 'جيم': 'expense', petrol: 'expense', school_fees: 'expense', 'مصاريف_المدرسه': 'expense', water_bill: 'expense', 'فاتوره_المياه': 'expense', electricity: 'expense', 'سدد_المبلغ_بالكامل': 'paid', 'خلص_الحساب': 'paid', 'حسابه_خالص': 'paid', paid_the_full_amount: 'paid', fully_paid_up: 'paid', alles_bezahlt: 'paid', betrag_beglichen: 'paid', 'الفلوس_وصلت': 'paid', 'استلمت_الفلوس': 'paid', 'سدد_اللي_عليه': 'paid', 'دفع_اللي_عليه_كله': 'paid', 'ما_عليهوش_حاجه': 'paid', 'رصيده_صفر': 'paid', 'تمت_المحاسبه': 'paid', 'لسه_عليه_فلوس': 'not_paid', 'لسه_مديون': 'not_paid', 'في_ذمته': 'not_paid', outstanding_amount: 'not_paid', betrag_offen: 'not_paid', 'لم_يسدد_بعد': 'not_paid', 'ما_دفعش_لسه': 'not_paid', 'الفلوس_ما_وصلتش': 'not_paid', 'التحويل_ما_وصلش': 'not_paid', waiting_for_payment: 'not_paid', 'في_انتظار_التحويل': 'not_paid', 'سدد_نصف_المبلغ': 'partial', paid_half_the_amount: 'partial', paid_partly: 'partial', 'جزء_من_المبلغ_اتدفع': 'partial', 'دفع_العربون': 'advance_payment', deposit_paid: 'advance_payment', anzahlung_geleistet: 'advance_payment', 'مجاني_تماما': 'exempted', completely_free: 'exempted', lesson_cancelled_today: 'cancelled', stunde_abgesagt: 'cancelled', 'اتأجلت_الحصه': 'scheduled', 'تأجيل_الحصه': 'scheduled', lesson_postponed: 'scheduled', 'الحصه_اتأجلت_لبكره': 'scheduled', stunde_vorbei: 'completed', 'حصه_مجدوله': 'scheduled', 'معاد_الحصه_الجايه': 'scheduled', lesson_booked: 'scheduled', terminiert: 'scheduled', gebucht: 'scheduled', 'حصه_محجوزه': 'scheduled', present_today: 'present', 'تأخر_عن_الحصه': 'late', 'zu_spät': 'late', 'غاب_عن_الحصه': 'absent', absent_today: 'absent', 'مش_موجود': 'absent', remote_lesson: 'online', virtuell: 'online', 'علي_زوم': 'online', semiannually: 'semiannual', twice_yearly: 'semiannual', annually: 'yearly', 'ثلاث_مرات_شهريا': 'three_times_monthly', 'ثلاث_مرات_في_الشهر': 'three_times_monthly', dreimal_im_monat: 'three_times_monthly', rent_income: 'income', 'إيجار_وارد': 'income', 'ايجار_وارد': 'income', refund_received: 'income', 'هديه_وارده': 'income', transport: 'expense', uber: 'expense', 'أوبر': 'expense', medicine: 'expense', 'دواء': 'expense', 'طبيب': 'expense', clothes: 'expense', shoes: 'expense', 'حذاء': 'expense', 'فاتوره_النت': 'expense', phone_bill: 'expense', 'فاتوره_الموبايل': 'expense', stationery: 'expense', 'أدوات_مكتبيه': 'expense', zakat: 'expense', 'سداد_قرض': 'expense', tuition: 'expense', 'مصروفات_دراسيه': 'expense', 'خلصت_حسابها': 'paid', 'حسابها_خلص': 'paid', 'خلص_حسابه': 'paid', paid_in_full_today: 'paid', rechnung_bezahlt: 'paid', 'تم_إرسال_المبلغ': 'paid', 'وصلني_التحويل': 'paid', 'سددت_حسابها': 'paid', 'لسه_ما_سددش': 'not_paid', 'لسه_ما_سددتش': 'not_paid', 'مبلغ_مستحق': 'not_paid', 'الدفع_لم_يصل': 'not_paid', 'دفع_نص': 'partial', 'سددت_نص': 'partial', paid_a_portion: 'partial', 'الحصه_فاتت': 'completed', 'حاضر_النهارده': 'present', 'حاضره_النهارده': 'present', nicht_anwesend: 'absent', online_class: 'online', 'وجه_لوجه': 'offline', 'أسبوع_وأسبوع_لا': 'biweekly', 'كل_أسبوعين_مره': 'biweekly', zweimal_wöchentlich: 'twice_weekly', '٣_مرات_أسبوعيا': 'thrice_weekly', dreimal_wöchentlich: 'thrice_weekly', 'كل_ست_شهور': 'semiannual', 'راتب_وارد': 'income', gehalt: 'income', 'prämie': 'income', 'فوايد_بنك': 'income', zinsen: 'income', lebensmittel: 'expense', electricity_bill: 'expense', 'فاتوره_الكهربا': 'expense', stromrechnung: 'expense', 'فاتوره_الميه': 'expense', wasserrechnung: 'expense', miete: 'expense', benzin: 'expense', doctor_visit: 'expense', arzt: 'expense', apotheke: 'expense', schulgeld: 'expense', tax: 'expense', 'ضرايب': 'expense', steuer: 'expense', versicherung: 'expense', spende: 'expense', repair: 'expense', 'تصليح': 'expense', reparatur: 'expense', friseur: 'expense', 'حولت_الفلوس': 'paid', 'دفعت_كله': 'paid', 'خلاص_دفعت': 'paid', bezahlt_worden: 'paid', geld_erhalten: 'paid', all_paid_up: 'paid', 'أنهت_الدفع': 'paid', 'انهت_الدفع': 'paid', 'لسه_مديونه': 'not_paid', 'عليها_فلوس': 'not_paid', 'المبلغ_لسه_ما_وصلش': 'not_paid', 'ما_وصلش_الدفع': 'not_paid', 'لسه_عليها_حساب': 'not_paid', 'لم_يتم_الدفع_بعد': 'not_paid', 'دفعت_شويه': 'partial', 'جزء_من_المبلغ': 'partial', paid_some: 'partial', 'كانت_موجوده_النهارده': 'present', anwesend_gewesen: 'present', 'ما_جاتش': 'absent', 'غابت_النهارده': 'absent', 'präsenzunterricht': 'offline', stunde_gehalten: 'completed', 'يوم_ويوم_لا': 'every_2_days', jeden_zweiten_tag: 'every_2_days', every_two_days: 'every_2_days', 'كل_تلات_أيام': 'every_3_days', 'كل_تلات_ايام': 'every_3_days', 'نص_سنوي': 'semiannual', provision: 'income', gewinn: 'income', mieteinnahme: 'income', verkauf: 'income', geschenk: 'income', fahrtkosten: 'expense', 'أكل': 'expense', essen: 'expense', kleidung: 'expense', 'موبايل': 'expense', handy: 'expense', 'bücher': 'expense', abo: 'expense', fitnessstudio: 'expense', 'zahlung_eingegangen': 'paid', 'betrag_erhalten': 'paid', 'paid_completely': 'paid', 'vollständig_bezahlt': 'paid', 'اتحصل_المبلغ': 'paid', 'حولت_المبلغ_كامل': 'paid', 'دفعت_الحساب_كله': 'paid', 'لسه_ما_دفعتش': 'not_paid', 'ما_سددتش': 'not_paid', 'لم_تسدد_بعد': 'not_paid', 'offene_rechnung': 'not_paid', 'owes_money': 'not_paid', 'الدفع_متأخر': 'not_paid', 'لسه_الحساب_مفتوح': 'not_paid', 'دفعت_جزء': 'partial', 'سددت_جزء': 'partial', 'partial_payment': 'partial', 'سداد_جزئي': 'partial', 'دفعت_شويه_من_الحساب': 'partial', 'جات_النهارده': 'present', 'كانت_حاضره': 'present', 'war_anwesend': 'present', 'attended_today': 'present', 'showed_up': 'present', 'غايبه_النهارده': 'absent', 'مش_موجوده_النهارده': 'absent', 'war_nicht_da': 'absent', 'failed_to_attend': 'absent', 'fernunterricht': 'online', 'online_unterricht': 'online', 'في_المركز': 'offline', 'stunde_stattgefunden': 'completed', 'unterricht_gehalten': 'completed', 'lesson_held': 'completed', 'الحصه_اتعملت': 'completed', 'تم_عقد_الحصه': 'completed', 'lesson_called_off': 'cancelled', 'كل_أربع_أيام': 'every_4_days', 'كل_اربع_ايام': 'every_4_days', 'alle_drei_tage': 'every_3_days', 'every_three_days': 'every_3_days', 'كل_خمس_أيام': 'every_5_days', 'كل_خمس_ايام': 'every_5_days', 'alle_fünf_tage': 'every_5_days', 'every_five_days': 'every_5_days', 'zweimal_pro_woche': 'twice_weekly', 'كل_تلات_شهور': 'quarterly', 'كل_نص_شهر': 'semimonthly', 'zuschuss': 'income', 'دعم': 'income', 'rückerstattung': 'income', 'dividende': 'income', 'أرباح_أسهم': 'income', 'nebeneinkommen': 'income', 'honorar': 'income', 'أتعاب': 'income', 'fahrkarte': 'expense', 'kaffee': 'expense', 'gasrechnung': 'expense', 'فاتوره_الغاز': 'expense', 'wartung': 'expense', 'büromaterial': 'expense', 'druckkosten': 'expense', 'werbung': 'expense', 'إعلانات': 'expense', 'تسويق': 'expense', 'marketing': 'expense', 'وقود': 'expense', 'reise': 'expense', 'فندق': 'expense', 'hotel': 'expense', 'betrag_überwiesen': 'paid', 'amount_received': 'paid', 'سددت_الحساب': 'paid', 'حسابها_اتسدد': 'paid', 'money_transferred': 'paid', 'الفلوس_اتحولت': 'paid', 'ausstehende_zahlung': 'not_paid', 'الفاتوره_مفتوحه': 'not_paid', 'لسه_الفاتوره_مفتوحه': 'not_paid', 'offener_posten': 'not_paid', 'balance_still_owed': 'not_paid', 'دفعت_نص_الحساب': 'partial', 'سددت_نصف_الحساب': 'partial', 'half_of_it_paid': 'partial', 'دفعت_ربع_المبلغ': 'partial', 'حضرت_النهارده': 'present', 'وصلت_الحصه': 'present', 'sie_war_da': 'present', 'she_attended': 'present', 'ما_جاتش_النهارده': 'absent', 'did_not_show_up': 'absent', 'هي_ما_جاتش': 'absent', 'zoom_unterricht': 'online', 'video_lesson': 'online', 'حصه_فيديو': 'online', 'عن_طريق_النت': 'online', 'الدرس_خلص': 'completed', 'stunde_ausgefallen': 'cancelled', 'free_lesson': 'exempted', 'حصه_مجانيه': 'exempted', 'معفيه_من_الدفع': 'exempted', 'كل_ست_أيام': 'every_6_days', 'كل_ست_ايام': 'every_6_days', 'alle_sechs_tage': 'every_6_days', 'every_six_days': 'every_6_days', 'كل_عشر_أيام': 'every_10_days', 'كل_عشر_ايام': 'every_10_days', 'كل_أربع_شهور': 'every_4_months', 'كل_اربع_شهور': 'every_4_months', 'alle_vier_monate': 'every_4_months', 'every_four_months': 'every_4_months', 'كل_خمس_شهور': 'every_5_months', 'alle_fünf_monate': 'every_5_months', 'every_five_months': 'every_5_months', 'راتب_شهري': 'income', 'gehaltseingang': 'income', 'دخل_شهري': 'income', 'schulmaterial': 'expense', 'أدوات_مدرسيه': 'expense', 'ضريبه': 'expense', 'رسوم_بنكيه': 'expense', 'bankgebühren': 'expense', 'medikamente': 'expense', 'إيجار_شقه': 'expense', 'geschenke': 'expense', 'مصاريف_بيت': 'expense', 'supermarkt': 'expense', 'versicherungsbeitrag': 'expense', 'اشتراك_شهري': 'expense' , payment_cleared: 'paid', 'تم_استلام_الدفع': 'paid', 'überweisung_erhalten': 'paid', cash_handed_over: 'paid', 'betrag_fällig': 'not_paid', 'المبلغ_مستحق': 'not_paid', 'لسه_عليهم_فلوس': 'not_paid', 'دفعت_تلت_المبلغ': 'partial', a_third_paid: 'partial', ein_drittel_bezahlt: 'partial', 'دفعت_معظم_المبلغ': 'partial', 'هي_موجوده': 'present', she_showed_up: 'present', 'حاضره_معانا': 'present', 'هي_غايبه': 'absent', she_was_away: 'absent', fehlte_heute: 'absent', 'حصه_جوجل_ميت': 'online', teams_unterricht: 'online', 'الدرس_اتعمل': 'completed', 'الدرس_اتلغي': 'cancelled', kostenlose_stunde: 'exempted', no_charge_lesson: 'exempted', 'كل_سبع_أيام': 'every_7_days', 'كل_سبع_ايام': 'every_7_days', every_seven_days: 'every_7_days', alle_sieben_tage: 'every_7_days', 'كل_تمن_أيام': 'every_8_days', 'كل_تمن_ايام': 'every_8_days', every_eight_days: 'every_8_days', alle_acht_tage: 'every_8_days', 'كل_سبع_شهور': 'every_7_months', every_seven_months: 'every_7_months', alle_sieben_monate: 'every_7_months', 'كل_تمن_شهور': 'every_8_months', every_eight_months: 'every_8_months', alle_acht_monate: 'every_8_months', bonus_payment: 'income', 'مكافأه_شهريه': 'income', 'كورسات': 'expense', weiterbildung: 'expense', 'أكل_وشرب': 'expense', geld_eingegangen: 'paid', rechnung_beglichen: 'paid', 'دفعت_كاش_النهارده': 'paid', paid_via_instapay: 'paid', 'حولت_انستاباي': 'paid', 'الرصيد_لسه_مفتوح': 'not_paid', 'في_ذمتها_مبلغ': 'not_paid', 'في_ذمته_مبلغ': 'not_paid', 'دفعت_جزء_بسيط': 'partial', small_part_paid: 'partial', einen_teil_bezahlt: 'partial', joined_the_lesson: 'present', 'ما_وصلتش': 'absent', did_not_show: 'absent', skype_lesson: 'online', 'حصه_فيس_تايم': 'online', 'مفيش_حصه_النهارده': 'cancelled', 'حصه_تجريبيه_مجانيه': 'exempted', trial_lesson_free: 'exempted', schnupperstunde_kostenlos: 'exempted', 'كل_تسع_أيام': 'every_9_days', 'كل_تسع_ايام': 'every_9_days', every_nine_days: 'every_9_days', alle_neun_tage: 'every_9_days', 'كل_تسع_شهور': 'every_9_months', every_nine_months: 'every_9_months', alle_neun_monate: 'every_9_months', 'كل_عشر_شهور': 'every_10_months', every_ten_months: 'every_10_months', alle_zehn_monate: 'every_10_months', 'فوايد': 'income', bank_interest: 'income', 'اشتراك_نت': 'expense', internet_subscription: 'expense', handyvertrag: 'expense', 'اشتراك_موبايل': 'expense' /* R53 paid/owing/att/platform/freq/finance-cat */ /* R52 paid/owing/att/platform/freq/finance-cat */ /* R51 paid/owing/att/platform/freq/finance-cat */ /* R50 paid/owing/att/platform/freq/finance-cat */ /* R49 paid/owing/att/platform/freq/finance-cat */ /* R48 paid/owing/att/platform/freq/finance-cat */ /* R47 settled/owing/postponed/att/platform/freq/finance-cat */ /* R46 paid-in-full/owing/att/platform/freq/finance-cat */ /* R45 transfer-received/owing/exempt/cancelled/att/platform/freq/finance-cat */ /* R44 beglichen/owes/fällt-aus/zoom/freq/finance-cat */ /* R43 settled/owing/scholarship/called-off/freq/finance-cat */ /* R42 cancelled-by/refund/on-hold/freq/finance-cat */ /* R41 postponed/held/en-de-pay/att/platform/finance/freq */ /* R40 german/definite/plural/received/finance/freq */ /* R39 folded keys */ /* R39 phrases/folding */ /* R38b verb forms */, // R37+R38 missed tokens
};
const tok34 = (v: unknown): string => {
  const t = String(v ?? '').normalize('NFKC').trim().toLowerCase().replace(/[\u064B-\u0652\u0670\u0640\u200B-\u200F\uFEFF]/g, '').replace(/[\s-]+/g, '_').replace(/^[^a-z0-9\u00C0-\u024F\u0600-\u06FF]+/u, '').replace(/[^a-z0-9\u00C0-\u024F\u0600-\u06FF]+$/u, '').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
  return AR34[t] || t;
};
const trimId34 = (v: unknown): string => typeof v === 'string' ? v.trim()
  : (typeof v === 'number' && Number.isFinite(v) ? String(v) : '');
const money34 = (v: unknown): number => { const n = parseHumanNumber(v); return Number.isFinite(n) ? n : 0; };
import { normalizeDigits } from '../utils/phoneUtils';
import { getSchoolSettings, calculatePeriodsTimings } from '../utils/schoolUtils';
import {
  dexieCacheAvailable, dexieCacheClearTombstone, dexieCacheDeleteWithTombstone, dexieCachePutVerified,
  migrateLocalStorageJsonToDexie, safeLocalStorageRemove,
} from './dexieCacheDb';
import { getProjectedLessonsForRange, isPhantomLesson } from '../utils/scheduleUtils';
import { alarmAudioService } from './alarmAudioService';
// Review20 P2-7 (worship parts): master-off / cancel-all / wipe must
// also stop worship alerts, and a master-on rebuild must resync them.
import { cancelWorshipNotifications } from './worship/worshipNotifications';
import { cancelFullAdhanAlarms, clearPrayerWidgetData } from './worship/adhanNative';
import { syncWorshipSchedules } from './worship/worshipSync';

// Helper to construct Date object for Africa/Cairo wall clock times
export function getCairoDateWithTime(dateStr: string, timeStr: string): Date {
  // R17-12: stored times may be 12-hour / Arabic-numeral ("5:00 PM",
  // "٥:٠٠ م") and dates Arabic-numeral — interpolating them raw built
  // an Invalid Date, so no reminder was ever scheduled for the lesson.
  // Normalise both to canonical YYYY-MM-DD / HH:MM first.
  const isoDate = normalizeDateToISO(normalizeDigits(String(dateStr || '').trim())) || String(dateStr || '');
  // Team37: corrupt wall times/dates must not silently roll or clamp
  // into a real alarm ("25:99" rang at 23:59, "2026-02-31" on Mar 3).
  // parseTime clamps by design for sorting/display; scheduling needs
  // a real time on a real calendar day, else no reminder at all.
  if (!isValidTimeString(String(timeStr || '').trim())) return new Date(NaN);
  const dateParts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!dateParts) return new Date(NaN);
  const checkDay = new Date(Date.UTC(+dateParts[1], +dateParts[2] - 1, +dateParts[3]));
  if (checkDay.getUTCFullYear() !== +dateParts[1]
    || checkDay.getUTCMonth() !== +dateParts[2] - 1
    || checkDay.getUTCDate() !== +dateParts[3]) return new Date(NaN);
  const cleanTime = formatTime(parseTime(String(timeStr || '00:00')));
  dateStr = isoDate;
  timeStr = cleanTime;
  const localDateStr = `${dateStr}T${timeStr.padStart(5, '0')}:00`;
  const targetDate = new Date(localDateStr);
  try {
    const formatter = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Africa/Cairo',
      year: 'numeric', month: 'numeric', day: 'numeric',
      hour: 'numeric', minute: 'numeric', second: 'numeric',
      hour12: false
    });
    const parts = formatter.formatToParts(targetDate);
    const cairoParts: Record<string, number> = {};
    parts.forEach(p => {
      if (p.type !== 'literal') {
        cairoParts[p.type] = parseInt(p.value, 10);
      }
    });
    const cairoDate = new Date(
      cairoParts.year,
      cairoParts.month - 1,
      cairoParts.day,
      cairoParts.hour === 24 ? 0 : cairoParts.hour,
      cairoParts.minute,
      cairoParts.second || 0
    );
    const [y, m, d] = dateStr.split('-').map(Number);
    const [hrs, mins] = timeStr.split(':').map(Number);
    const desiredDate = new Date(y, m - 1, d, hrs, mins, 0);
    const diffMs = desiredDate.getTime() - cairoDate.getTime();
    return new Date(targetDate.getTime() + diffMs);
  } catch (err) {
    return targetDate;
  }
}

/** Today's date (YYYY-MM-DD) in Africa/Cairo, whatever the phone zone. */
export function getCairoDateStr(now: Date = new Date()): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit'
    }).format(now);
  } catch {
    return formatLocalDate(now);
  }
}

/** R18-34: today + minutes-since-midnight in Africa/Cairo. The
 * instant lesson reminder used the DEVICE zone, so a phone abroad
 * rang at the wrong hour (lesson times are Cairo wall time). */
export function getCairoNowParts(now: Date = new Date()): { dateStr: string; minutes: number } {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', hour12: false
    }).formatToParts(now);
    const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
    const hour = Number(get('hour')) % 24;
    return {
      dateStr: `${get('year')}-${get('month')}-${get('day')}`,
      minutes: hour * 60 + Number(get('minute'))
    };
  } catch {
    return { dateStr: formatLocalDate(now), minutes: now.getHours() * 60 + now.getMinutes() };
  }
}

/** dateStr + n days (pure calendar arithmetic on the date string). */
export function addDaysToDateStr(dateStr: string, days: number): string {
  // Team37: garbage input threw RangeError (toISOString on Invalid
  // Date) and "2026-02-31" rolled into March. '' = no usable date;
  // downstream Cairo conversion of '' is Invalid and schedules nothing.
  const parts = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(dateStr || ''));
  if (!parts || !Number.isFinite(days)) return '';
  const [y, m, d] = [Number(parts[1]), Number(parts[2]), Number(parts[3])];
  const base = new Date(Date.UTC(y, m - 1, d));
  if (base.getUTCFullYear() !== y || base.getUTCMonth() !== m - 1 || base.getUTCDate() !== d) return '';
  const dt = new Date(Date.UTC(y, m - 1, d + Math.trunc(days)));
  return dt.toISOString().slice(0, 10);
}

export interface NotificationActionHandler {
  onEndLesson?: () => void;
  onOpenLesson?: () => void;
  onCancelLesson?: () => void;
}

let activeNotification: any = null;
let isChannelCreated = false;

// Helper to convert priority level to Android Importance enum/value
const getImportanceFromPriority = (priority: NotificationPriority): Importance => {
  switch (priority) {
    case 'low': return 2 as Importance;
    case 'normal': return 3 as Importance;
    case 'high': return 4 as Importance;
    case 'max': return 5 as Importance;
    default: return 3 as Importance;
  }
};

let activeChannelSettings: NotificationSettings | undefined;

// R18-33: sound choices were dead settings — every channel was
// created with sound: undefined (Android default) whatever Abdo
// picked. Map each choice to its bundled raw resource name
// (android/app/src/main/res/raw/<name>.wav); 'default' stays
// undefined so Android uses the device default. A missing resource
// also falls back to the default sound, never silence.
export const getSoundFilename = (sound: NotificationSound): string | undefined => {
  switch (sound) {
    case 'beep': return 'notif_beep';
    case 'chime': return 'notif_chime';
    case 'bell': return 'notif_bell';
    case 'gentle': return 'notif_gentle';
    default: return undefined;
  }
};

/** R18-33: alarm-tone choice -> bundled raw resource for the
 * lesson-alarm channel (the tone used to play only in the preview). */
export const getAlarmToneFilename = (tone: string | undefined): string => {
  switch (tone) {
    case 'loud_bell': return 'alarm_loud_bell';
    case 'radar': return 'alarm_radar';
    case 'gentle_chime': return 'alarm_gentle_chime';
    default: return 'alarm_digital';
  }
};

/** R18-33: in-app playback mapping — when a notification is
 * delivered while the app is alive, ring the CHOSEN sound/tone via
 * the synthesizer instead of relying on the one-shot system sound. */
export const notificationSoundToAlarmTone = (
  sound: NotificationSound | undefined
): 'digital' | 'loud_bell' | 'gentle_chime' | null => {
  switch (sound) {
    case 'beep': return 'digital';
    case 'bell': return 'loud_bell';
    case 'chime': return 'gentle_chime';
    case 'gentle': return 'gentle_chime';
    default: return null;
  }
};

/**
 * Spontaneous-alarm guard (2026-12-17, "صوت منبه بيشتغل مرة لوحده"):
 * Capacitor's LocalNotifications plugin fires
 * localNotificationReceived with retainUntilConsumed=true, so a
 * notification delivered while no JS listener was registered (app
 * starting, listener re-registering) is REPLAYED to the next
 * listener — and this in-app ring then played the alarm on app
 * open, long after the notification itself. The old fallback also
 * mapped every unknown channel (worship adhan/before-prayer/azkar,
 * app-update, OTA's channel-less notification, generic system
 * notifications on the reminders channel) to the lesson-reminder
 * sound, so those rang the digital alarm in-app on top of their
 * own channel sound. Only a FRESH delivery on a known lesson
 * channel may ring in-app now; channel sounds and the native
 * full-adhan exact alarm are untouched.
 */
export const IN_APP_NOTIFICATION_SOUND_FRESH_MS = 180000;

const IN_APP_SOUND_CHANNEL_PREFIXES = [
  'lesson_alarm',
  'lessons_reminders',
  'lesson_start',
  'payment_due',
  'daily_summary',
  'attendance_reminder'
] as const;

export interface InAppNotificationSoundInput {
  id?: number;
  title?: string;
  body?: string;
  channelId?: string;
  extra?: Record<string, any>;
  schedule?: { at?: string | number | Date };
}

function notificationScheduledAtMs(
  notification: InAppNotificationSoundInput
): number {
  const raw = notification.extra?.atEpoch ?? notification.schedule?.at;
  if (raw instanceof Date) return raw.getTime();
  if (typeof raw === 'number') return raw;
  if (typeof raw === 'string' && raw) return new Date(raw).getTime();
  return NaN;
}

export function shouldPlayInAppNotificationSound(
  notification: InAppNotificationSoundInput | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!notification) return false;
  const channelId = String(notification.channelId || '');
  const extra = notification.extra || {};
  // Worship rings through its own channels / the native adhan
  // alarm — never through the lesson-alarm synthesizer.
  if (extra.worship === true || channelId.startsWith('worship_')) return false;
  if (typeof notification.id === 'number'
    && ((notification.id >= 20000000 && notification.id <= 20999999)
      // Reserved update/timer ids (RESERVED_NOTIFICATION_IDS below).
      || notification.id === 9999
      || notification.id === 777001
      || notification.id === 987001)) {
    return false;
  }
  if (!IN_APP_SOUND_CHANNEL_PREFIXES.some(prefix => channelId.startsWith(prefix))) {
    return false;
  }
  // Generic system notifications (daily inspiration, past-pending
  // lessons) ride the lessons_reminders channel but are not lesson
  // reminders — their short channel sound is enough, no alarm tone.
  if (channelId.startsWith('lessons_reminders')
    && !extra.category && !extra.lessonId && !extra.isAlarm) {
    return false;
  }
  // Retained/stale replay: the notification already rang at its
  // scheduled time; opening the app must not ring it again.
  const atMs = notificationScheduledAtMs(notification);
  // Team37: no usable delivery timestamp = cannot prove freshness.
  // The old code rang anyway, so a retained replay of an instant /
  // snoozed alarm (extras carried no atEpoch) rang on app open hours
  // later. Channel sound already rang at delivery; in-app ring is
  // only for provably fresh deliveries. All current schedulers now
  // stamp extra.atEpoch.
  if (!Number.isFinite(atMs) || !Number.isFinite(nowMs)) return false;
  if (nowMs - atMs > IN_APP_NOTIFICATION_SOUND_FRESH_MS
    || atMs - nowMs > 60000) {
    return false;
  }
  return true;
}

const claimedInAppSoundAt = new Map<string, number>();

/** shouldPlay + one ring per delivery (duplicate listeners from
 * effect re-registration used to restart the alarm). */
export function claimInAppNotificationSound(
  notification: InAppNotificationSoundInput | null | undefined,
  nowMs: number = Date.now()
): boolean {
  if (!shouldPlayInAppNotificationSound(notification, nowMs)) return false;
  const n = notification as InAppNotificationSoundInput;
  const atMs = notificationScheduledAtMs(n);
  const key = [
    typeof n.id === 'number' ? n.id : `${n.title || ''}|${n.body || ''}`,
    Number.isFinite(atMs) ? atMs : '',
    String(n.channelId || '')
  ].join('|');
  for (const [claimedKey, claimedAt] of Array.from(claimedInAppSoundAt.entries())) {
    if (nowMs - claimedAt > IN_APP_NOTIFICATION_SOUND_FRESH_MS) claimedInAppSoundAt.delete(claimedKey);
  }
  const lastClaimedAt = claimedInAppSoundAt.get(key);
  // Team37: 5s dedupe let the same retained delivery ring again on
  // a listener re-register 10s later. One delivery (same id+atEpoch)
  // rings once inside the whole freshness window; a genuinely new
  // delivery carries a new atEpoch and a different key.
  if (lastClaimedAt !== undefined
    && nowMs - lastClaimedAt < IN_APP_NOTIFICATION_SOUND_FRESH_MS) return false;
  claimedInAppSoundAt.set(key, nowMs);
  return true;
}

export function playChosenNotificationSound(channelId: string, isAlarm: boolean): void {
  const eff = activeChannelSettings;
  if (!eff || eff.masterEnabled === false) return;
  // Defense in depth (see guard above): unknown/worship/update
  // channels never fall back to the lesson-reminder alarm tone.
  if (!IN_APP_SOUND_CHANNEL_PREFIXES.some(prefix => channelId.startsWith(prefix))) return;
  try {
    if (isAlarm || channelId.startsWith('lesson_alarm')) {
      // Team37: a stale pending alarm delivered after the reminder
      // category was switched off must not ring in-app either.
      if (eff.lessonReminder?.enabled === false) return;
      if (eff.alarmModeEnabled === false) {
        const tone = notificationSoundToAlarmTone(eff.lessonReminder?.sound);
        if (tone) alarmAudioService.startAlarm(tone, 5);
        return;
      }
      alarmAudioService.startAlarm(
        eff.alarmTone || 'digital',
        eff.alarmDurationSeconds || 60
      );
      return;
    }
    const category = channelId.startsWith('lesson_start') ? eff.lessonStart
      : channelId.startsWith('payment_due') ? eff.paymentDue
      : channelId.startsWith('daily_summary') ? eff.dailySummary
      : channelId.startsWith('attendance_reminder') ? eff.attendanceReminder
      : eff.lessonReminder;
    if (category?.enabled === false) return;
    const tone = notificationSoundToAlarmTone(category?.sound);
    if (tone) alarmAudioService.startAlarm(tone, 5);
  } catch { /* audio is best-effort */ }
}

let lastChannelSettingsSignature: string | null = null;

export const getNotificationChannelSettingsSignature = (settings?: NotificationSettings): string => {
  if (!settings) return 'default';
  return [
    `alarm:${settings.alarmModeEnabled !== false ? '1' : '0'}:${settings.alarmTone || 'digital'}`,
    `rem:${settings.lessonReminder?.priority || 'high'}:${settings.lessonReminder?.sound || 'default'}`,
    `start:${settings.lessonStart?.priority || 'high'}:${settings.lessonStart?.sound || 'default'}`,
    `pay:${settings.paymentDue?.priority || 'default'}:${settings.paymentDue?.sound || 'default'}`,
    `sum:${settings.dailySummary?.priority || 'default'}:${settings.dailySummary?.sound || 'default'}`,
    `att:${settings.attendanceReminder?.priority || 'default'}:${settings.attendanceReminder?.sound || 'default'}`
  ].join('|');
};

export const resolveNotificationChannelId = (
  baseChannelId: string,
  settings?: NotificationSettings
): string => {
  const eff = settings || activeChannelSettings;
  if (!eff) return baseChannelId;

  switch (baseChannelId) {
    case 'lesson_alarm':
      return `lesson_alarm_v2_${eff.alarmModeEnabled !== false ? 'max' : (eff.lessonReminder?.priority || 'high')}_${eff.alarmModeEnabled !== false ? (eff.alarmTone || 'digital') : (eff.lessonReminder?.sound || 'default')}`;
    case 'lessons_reminders':
      return `lessons_reminders_v2_${eff.lessonReminder?.priority || 'high'}_${eff.lessonReminder?.sound || 'default'}`;
    case 'lesson_start':
      return `lesson_start_v2_${eff.lessonStart?.priority || 'high'}_${eff.lessonStart?.sound || 'default'}`;
    case 'payment_due':
      return `payment_due_v2_${eff.paymentDue?.priority || 'default'}_${eff.paymentDue?.sound || 'default'}`;
    case 'daily_summary':
      return `daily_summary_v2_${eff.dailySummary?.priority || 'default'}_${eff.dailySummary?.sound || 'default'}`;
    case 'attendance_reminder':
      return `attendance_reminder_v2_${eff.attendanceReminder?.priority || 'default'}_${eff.attendanceReminder?.sound || 'default'}`;
    default:
      return baseChannelId;
  }
};

// Initialize Notification Channels for Android 8.0+
export const initNotificationChannels = async (settings?: NotificationSettings) => {
  if (settings) {
    activeChannelSettings = settings;
  }
  const currentSignature = getNotificationChannelSettingsSignature(settings || activeChannelSettings);
  if (lastChannelSettingsSignature !== currentSignature) {
    isChannelCreated = false;
  }

  if (Capacitor.isNativePlatform() && !isChannelCreated) {
    try {
      const eff = settings || activeChannelSettings;
      // 0. High-Priority Pre-Lesson Alarm Channel (Heads-up banner outside app + Lock screen)
      await LocalNotifications.createChannel({
        id: resolveNotificationChannelId('lesson_alarm', eff),
        name: 'منبه مواعيد الحصص المسبقة (Lesson Alarms)',
        description: 'منبهات بارزة ورنين عالي لمواعيد الحصص القادمة تظهر فوق التطبيقات وعلى شاشة القفل',
        importance: (eff && eff.alarmModeEnabled === false ? getImportanceFromPriority(eff.lessonReminder?.priority) : 5) as Importance,
        visibility: 1 as any, // VISIBILITY_PUBLIC -> On lock screen
        vibration: true,
        lights: true,
        lightColor: '#EF4444',
        // R18-33: alarm mode rings the chosen alarm tone, not default.
        sound: eff
          ? (eff.alarmModeEnabled !== false
              ? getAlarmToneFilename(eff.alarmTone)
              : getSoundFilename(eff.lessonReminder?.sound))
          : undefined
      });

      // 1. Lesson Reminders Channel
      await LocalNotifications.createChannel({
        id: resolveNotificationChannelId('lessons_reminders', eff),
        name: 'Lesson Reminders & Active Timers',
        description: 'Notifications for class reminders and running lesson timer',
        importance: (eff ? getImportanceFromPriority(eff.lessonReminder?.priority) : 5) as Importance,
        visibility: 1 as any,
        vibration: true,
        lights: true,
        lightColor: '#3B82F6',
        sound: eff ? getSoundFilename(eff.lessonReminder?.sound) : undefined
      });

      // 2. Lesson Start Channel
      await LocalNotifications.createChannel({
        id: resolveNotificationChannelId('lesson_start', eff),
        name: 'Lesson Start Alerts',
        description: 'Notifications when a lesson time arrives',
        importance: (eff ? getImportanceFromPriority(eff.lessonStart?.priority) : 5) as Importance,
        visibility: 1 as any,
        vibration: true,
        lights: true,
        lightColor: '#10B981',
        sound: eff ? getSoundFilename(eff.lessonStart?.sound) : undefined
      });

      // 3. Payment Due Channel
      await LocalNotifications.createChannel({
        id: resolveNotificationChannelId('payment_due', eff),
        name: 'Payment Due Reminders',
        description: 'Notifications for student pending payments and package renewals',
        importance: eff ? getImportanceFromPriority(eff.paymentDue?.priority) : 3,
        visibility: 1 as any,
        vibration: true,
        sound: eff ? getSoundFilename(eff.paymentDue?.sound) : undefined
      });

      // 4. Daily Summary Channel
      await LocalNotifications.createChannel({
        id: resolveNotificationChannelId('daily_summary', eff),
        name: 'Daily Summary Reports',
        description: 'Notifications for daily teacher schedule and earnings summary',
        importance: eff ? getImportanceFromPriority(eff.dailySummary?.priority) : 3,
        visibility: 1 as any,
        vibration: true,
        sound: eff ? getSoundFilename(eff.dailySummary?.sound) : undefined
      });

      // 5. Attendance Reminder Channel
      await LocalNotifications.createChannel({
        id: resolveNotificationChannelId('attendance_reminder', eff),
        name: 'Attendance Reminders',
        description: 'Reminders to log student attendance after class',
        importance: eff ? getImportanceFromPriority(eff.attendanceReminder?.priority) : 3,
        visibility: 1 as any,
        vibration: true,
        sound: eff ? getSoundFilename(eff.attendanceReminder?.sound) : undefined
      });

      // Register interactive action buttons for notifications appearing outside the app
      try {
        await LocalNotifications.registerActionTypes({
          types: [
            {
              id: 'LESSON_ALARM_ACTIONS',
              actions: [
                {
                  id: 'START_LESSON',
                  title: '▶️ بدء الحصة',
                  foreground: true,
                },
                {
                  id: 'SNOOZE_ALARM',
                  title: '⏰ غفوة 5 د',
                  foreground: false,
                },
                {
                  id: 'DISMISS_ALARM',
                  title: '✖️ إيقاف',
                  destructive: true,
                  foreground: false,
                }
              ]
            }
          ]
        });
      } catch (e) {
        console.warn('registerActionTypes notice:', e);
      }

      isChannelCreated = true;
      lastChannelSettingsSignature = currentSignature;
    } catch (err) {
      console.warn('Failed to create notification channels:', err);
    }
  }
};

/**
 * Checks if exact alarm permission is granted on Android (for reliable alarms outside the app).
 */
export const checkExactAlarmPermission = async (): Promise<boolean> => {
  if (Capacitor.isNativePlatform() && typeof (LocalNotifications as any).checkExactNotificationSetting === 'function') {
    try {
      const res = await (LocalNotifications as any).checkExactNotificationSetting();
      return res?.exact_alarm === 'granted';
    } catch {
      return true;
    }
  }
  return true;
};

/**
 * Opens the Android system settings screen to allow setting exact alarms.
 */
export const openExactAlarmSettings = async () => {
  if (Capacitor.isNativePlatform() && typeof (LocalNotifications as any).changeExactNotificationSetting === 'function') {
    try {
      await (LocalNotifications as any).changeExactNotificationSetting();
    } catch (err) {
      console.warn('Failed to open exact alarm settings:', err);
    }
  }
};

export const isNotificationSupported = (): boolean => {
  if (Capacitor.isNativePlatform()) return true;
  try {
    return typeof window !== 'undefined' && 'Notification' in window && !!window.Notification;
  } catch {
    return false;
  }
};

export const getNotificationPermission = async (): Promise<string> => {
  if (Capacitor.isNativePlatform()) {
    try {
      const status = await LocalNotifications.checkPermissions();
      return status.display; // 'granted' | 'denied' | 'prompt'
    } catch {
      return 'denied';
    }
  }

  try {
    if (!isNotificationSupported()) return 'denied';
    return Notification.permission;
  } catch {
    return 'denied';
  }
};

export const requestNotificationPermission = async (): Promise<boolean> => {
  if (Capacitor.isNativePlatform()) {
    try {
      await initNotificationChannels();
      const status = await LocalNotifications.requestPermissions();
      return status.display === 'granted';
    } catch (err) {
      console.warn('Failed to request native notification permissions:', err);
      return false;
    }
  }

  try {
    if (!isNotificationSupported()) return false;
    if (Notification.permission === 'granted') {
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        navigator.serviceWorker.register('/sw.js').catch(() => {});
      }
      return true;
    }
    if (Notification.permission === 'denied') return false;

    if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    }

    const result = await Notification.requestPermission();
    return result === 'granted';
  } catch (err) {
    console.warn('Failed to request notification permission:', err);
    return false;
  }
};

export const openAndroidNotificationSettings = async () => {
  if (Capacitor.isNativePlatform()) {
    try {
      if (typeof (LocalNotifications as any).changeExactNotificationSetting === 'function') {
        await (LocalNotifications as any).changeExactNotificationSetting();
      } else {
        await LocalNotifications.requestPermissions();
      }
    } catch (e) {
      console.warn('Could not open Android settings:', e);
    }
  }
};

// Fix165 K (team18 P3): overlay permission stubs removed with the
// manifest permission — no overlay window exists to grant for.

const clearMediaSession = () => {
  if (typeof navigator !== 'undefined' && 'mediaSession' in navigator) {
    try {
      navigator.mediaSession.playbackState = 'none';
    } catch {}
  }
};

export const clearActiveLessonNotification = async () => {
  if (Capacitor.isNativePlatform()) {
    try {
      await LocalNotifications.cancel({ notifications: [{ id: 9999 }] });
    } catch {}
  } else {
    try {
      if (activeNotification) {
        try {
          activeNotification.close();
        } catch {}
        activeNotification = null;
      }

      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator && navigator.serviceWorker.controller) {
        navigator.serviceWorker.ready.then(reg => {
          reg.getNotifications({ tag: 'active-lesson-timer' }).then(notifs => {
            notifs.forEach(n => n.close());
          }).catch(() => {});
        }).catch(() => {});
      }
    } catch {}
  }

  clearMediaSession();
};

/**
 * System notification helpers for alerts and reminders
 */
export const computeSystemNotificationIdentity = (
  tag: string = 'general',
  title: string = '',
  body: string = '',
  extra?: Record<string, any>
): { notifId: number; uniqueTag: string } => {
  const baseTag = (tag || 'general').trim() || 'general';
  const entityId =
    extra?.lessonId ||
    extra?.paymentId ||
    extra?.studentId ||
    extra?.id ||
    '';
  const discriminator = entityId
    ? String(entityId)
    : `${title.trim()}|${body.trim()}`;
  const compositeKey = discriminator ? `${baseTag}::${discriminator}` : baseTag;
  const notifId = generateDeterministicId(compositeKey, 5000);
  const uniqueTag = entityId
    ? `${baseTag}_${String(entityId)}`
    : `${baseTag}_${notifId}`;
  return { notifId, uniqueTag };
};

/** Team37: master/category switches gate immediate system alerts
 * too, not only the scheduled rebuild. addAppNotification mirrors
 * inspiration / cycle-payment / 30-min lesson alerts through here,
 * so master OFF (or paymentDue OFF) still rang the phone. Settings
 * come from the last rebuild/init; before the first rebuild, fall
 * back to the stored settings (same read worshipSync uses). The
 * explicit settings test notification (extra.isTest) always fires. */
export const isSystemNotificationAllowed = (
  tag: string,
  extra?: Record<string, any>,
  settings?: NotificationSettings | null
): boolean => {
  if (extra?.isTest === true) return true;
  let eff: any = settings ?? activeChannelSettings;
  if (!eff) {
    try {
      const raw = typeof localStorage !== 'undefined'
        ? localStorage.getItem('dl_notification_settings') : null;
      if (raw) eff = JSON.parse(raw);
    } catch { eff = undefined; }
  }
  if (!eff || typeof eff !== 'object') return true;
  if (eff.masterEnabled === false) return false;
  const t = typeof tag === 'string' ? tag : '';
  const category = t === 'payment' ? eff.paymentDue
    : t === 'lessonStart' ? eff.lessonStart
    : t === 'attendance' ? eff.attendanceReminder
    : (t.startsWith('upcoming-') || t === 'lesson_alarm') ? eff.lessonReminder
    : undefined;
  return category?.enabled !== false;
};

export const sendSystemNotification = async (
  title: string, 
  body: string, 
  tag: string = 'general',
  extra?: Record<string, any>,
  actionTypeId?: string
): Promise<boolean> => {
  const safeTag = typeof tag === 'string' && tag ? tag : 'general';
  if (!isSystemNotificationAllowed(safeTag, extra)) return false;
  const identity = computeSystemNotificationIdentity(safeTag, String(title ?? ''), String(body ?? ''), extra);
  // S8-29: callers may pin the SAME id the scheduled reminder uses, so
  // an immediate catch-up replaces it instead of duplicating it.
  // Team37: a pinned id must never land on a reserved update/timer
  // id or in the worship band (it would replace that alert), and
  // must be a positive integer Capacitor can schedule.
  const pinnedId = extra?.notificationId;
  const notifId =
    typeof pinnedId === 'number' && Number.isInteger(pinnedId) && pinnedId > 0
      && !RESERVED_NOTIFICATION_IDS.has(pinnedId)
      && !(pinnedId >= 20000000 && pinnedId <= 20999999)
      ? pinnedId
      : identity.notifId;
  // Team37: stamp delivery time so a retained replay hours later is
  // provably stale and does not ring the in-app alarm on app open.
  const stampedExtra = { ...(extra || {}), atEpoch: Date.now() };
  const uniqueTag = identity.uniqueTag;

  if (Capacitor.isNativePlatform()) {
    try {
      await initNotificationChannels();
      
      let baseChannelId = 'lessons_reminders';
      if (safeTag === 'payment') baseChannelId = 'payment_due';
      if (safeTag === 'lessonStart') baseChannelId = 'lesson_start';
      if (safeTag === 'attendance') baseChannelId = 'attendance_reminder';
      if (safeTag.startsWith('upcoming-') || safeTag === 'lesson_alarm') baseChannelId = 'lesson_alarm';
      const channelId = resolveNotificationChannelId(baseChannelId);
      
      await LocalNotifications.schedule({
        notifications: [
          {
            id: notifId,
            title,
            body,
            channelId,
            smallIcon: 'ic_stat_glueck',
            largeIcon: 'ic_notif_large',
            iconColor: '#D4AF37',
            schedule: { at: new Date(Date.now() + 100) },
            actionTypeId: actionTypeId || (safeTag.startsWith('upcoming-') || safeTag === 'lesson_alarm' ? 'LESSON_ALARM_ACTIONS' : undefined),
            extra: stampedExtra,
            autoCancel: true,
            ongoing: false
          }
        ]
      });
      return true;
    } catch (err) {
      console.warn('Native sendSystemNotification failed:', err);
      return false;
    }
  } else {
    try {
      let perm = await getNotificationPermission();
      if (perm !== 'granted') {
        const granted = await requestNotificationPermission();
        if (!granted) return false;
        perm = 'granted';
      }

      // Check for ServiceWorker showNotification to present system-level OS banner outside browser tab
      if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
        try {
          let reg = await navigator.serviceWorker.getRegistration();
          if (!reg) {
            reg = await navigator.serviceWorker.ready;
          }
          if (reg && reg.showNotification) {
            const isAlarm = safeTag.startsWith('upcoming-') || safeTag === 'lesson_alarm';
            const swOptions: any = {
              body,
              tag: uniqueTag,
              icon: '/icon.png',
              badge: '/notification-badge.png',
              requireInteraction: true, // Crucial: forces notification to stay on screen outside browser
              silent: false,
              renotify: true,
              vibrate: [500, 200, 500, 200, 500, 200, 800],
              data: { ...stampedExtra, lessonId: extra?.lessonId, url: window.location.href, tag: safeTag, uniqueTag },
              actions: isAlarm ? [
                { action: 'start', title: '▶️ بدء الحصة' },
                { action: 'snooze', title: '⏰ غفوة 5 دقائق' },
                { action: 'dismiss', title: '✖️ إيقاف' }
              ] : undefined
            };
            await reg.showNotification(title, swOptions);
            return true;
          }
        } catch (swErr) {
          console.warn('ServiceWorker showNotification failed, trying fallback:', swErr);
        }
      }

      let dispatched = false;
      if (typeof Notification !== 'undefined') {
        try {
          const notif = new Notification(title, {
            body,
            tag: uniqueTag,
            icon: '/icon.png',
            badge: '/notification-badge.png',
            requireInteraction: true
          });

          notif.onclick = () => {
            try {
              window.focus();
              notif.close();
            } catch {}
          };
          dispatched = true;
        } catch (notifErr) {
          console.warn('Direct Notification constructor failed:', notifErr);
        }
      }

      if (dispatched && typeof navigator !== 'undefined' && 'vibrate' in navigator) {
        try {
          navigator.vibrate([500, 200, 500, 200, 500]);
        } catch {}
      }
      return dispatched;
    } catch (err) {
      console.warn('Browser notification error:', err);
      return false;
    }
  }
};

/**
 * Integrates MediaSession API so lockscreen / audio bar displays running lesson
 */
const updateMediaSessionLockscreen = (
  title: string, 
  body: string, 
  handlers?: NotificationActionHandler
) => {
  try {
    if (
      typeof window === 'undefined' || 
      !('mediaSession' in navigator) || 
      !('MediaMetadata' in window) ||
      !window.MediaMetadata
    ) {
      return;
    }

    // @ts-ignore
    navigator.mediaSession.metadata = new window.MediaMetadata({
      title,
      artist: body,
      album: 'Glück fröhlich und froh',
      artwork: [
        { src: '/pwa-192x192.png', sizes: '192x192', type: 'image/png' },
        { src: '/pwa-512x512.png', sizes: '512x512', type: 'image/png' }
      ]
    });

    navigator.mediaSession.setActionHandler('pause', () => {
      try {
        if (handlers?.onEndLesson) handlers.onEndLesson();
      } catch {}
    });
    navigator.mediaSession.setActionHandler('stop', () => {
      try {
        if (handlers?.onEndLesson) handlers.onEndLesson();
      } catch {}
    });
  } catch (e) {
    console.warn('MediaSession update failed:', e);
  }
};

// Deterministic numeric ID generator from string.
// Review16 #8: each purpose (offset) gets a DISJOINT 1,000,000-wide
// band starting at 1,000,000, so a reminder/start/attendance/school/
// snooze/system id can never collide with another purpose's id, nor
// with the fixed ids below 1,000,000 (active timer 9999, payment
// 40001, daily summary 50001, app-update 777001, OTA 987001) — the
// old `hash % 800000 + 100000 + offset` ranges overlapped almost
// completely, so one purpose could replace/cancel another's
// notification. Same key + purpose still yields the same stable id.
// Existing callers pass offsets 5000/10000/20000/30000/40000/60000.
const generateDeterministicId = (str: string, offset: number = 0): number => {
  let hash = 0;
  for (let i = 0; i < str.length; i++) {
    hash = (hash << 5) - hash + str.charCodeAt(i);
    hash |= 0;
  }
  const band = Math.max(1, Math.round(offset / 5000));
  return band * 1000000 + ((hash >>> 0) % 900000);
};

/** S8-29: the one id for a lesson's reminder, scheduled or immediate. */
export const lessonReminderNotificationId = (lessonId: string): number =>
  generateDeterministicId(`rem_${lessonId}`, 10000);

/** R18-34: the INSTANT (in-app catch-up) reminder gets its OWN id
 * band. Sharing the scheduled reminder's id meant the instant one
 * replaced/cancelled the pending scheduled notification, which then
 * never rang at its correct time. */
export const instantLessonReminderNotificationId = (lessonId: string): number =>
  generateDeterministicId(`rem_instant_${lessonId}`, 70000);

/** R15-32: the one id for a lesson's snoozed alarm. */
export const snoozedLessonAlarmId = (lessonId: string): number =>
  generateDeterministicId(`snooze_${lessonId}`, 60000);

// R15-32: web snoozes are plain timers — track them so turning
// notifications off / cancelling the lesson can actually stop them
// (previously the timer was untracked and always fired).
const webSnoozeTimers = new Map<string, ReturnType<typeof setTimeout>>();
export function __hasWebSnoozeTimerForTests(lessonId: string): boolean {
  return webSnoozeTimers.has(lessonId);
}

/** R15-32: cancel pending snoozed alarms. With lessonIds, only
 * those lessons'; without, all of them. Native: by pending extra
 * (and deterministic id when lessonIds are known, in case the
 * extra was lost). Web: clear the tracked timers. */
export const cancelSnoozedLessonAlarms = async (
  lessonIds?: string[] | null
): Promise<boolean> => {
  const wanted = lessonIds ? new Set(lessonIds.map(String)) : null;
  for (const [lessonId, timer] of Array.from(webSnoozeTimers.entries())) {
    if (!wanted || wanted.has(lessonId)) {
      clearTimeout(timer);
      webSnoozeTimers.delete(lessonId);
    }
  }
  if (!Capacitor.isNativePlatform()) return true;
  try {
    const pending = await LocalNotifications.getPending();
    const ids = new Set<number>();
    for (const n of pending.notifications || []) {
      const extra: any = (n as any).extra || {};
      if (!extra.snoozed) continue;
      if (wanted && !wanted.has(String(extra.lessonId || ''))) continue;
      ids.add(n.id);
    }
    if (wanted) {
      for (const lessonId of wanted) ids.add(snoozedLessonAlarmId(lessonId));
    }
    if (ids.size > 0) {
      await LocalNotifications.cancel({
        notifications: Array.from(ids).map((id) => ({ id }))
      });
    }
    return true;
  } catch (err) {
    console.warn('cancelSnoozedLessonAlarms failed:', err);
    return false;
  }
};

/**
 * S8-28: remove already-delivered lesson alarm notifications (the
 * scheduled ones previously had no autoCancel, so Snooze/Dismiss left
 * them sitting in the shade). Matches by lessonId when given.
 */
export const cancelDeliveredLessonNotifications = async (lessonId?: string): Promise<void> => {
  if (!Capacitor.isNativePlatform()) return;
  try {
    const delivered = await LocalNotifications.getDeliveredNotifications();
    const matches = (delivered.notifications || []).filter((n: any) => {
      const extra = n?.extra || {};
      const isLessonAlarm =
        extra.category === 'lessonReminder' ||
        extra.category === 'lessonStart' ||
        extra.isAlarm === true ||
        n?.actionTypeId === 'LESSON_ALARM_ACTIONS';
      if (!isLessonAlarm) return false;
      return !lessonId || String(extra.lessonId || '') === String(lessonId);
    });
    if (matches.length > 0) {
      await LocalNotifications.removeDeliveredNotifications({ notifications: matches as any });
    }
  } catch (err) {
    console.warn('cancelDeliveredLessonNotifications failed:', err);
  }
};

/**
 * R15-32: cancel snoozed alarms whose lesson is no longer active
 * (cancelled / deleted / completed / gone). Active = scheduled or
 * in-progress in the current rebuild's lesson set.
 */
export const pruneStaleSnoozedAlarms = async (
  activeLessonIds: Set<string>
): Promise<void> => {
  const staleWebIds = Array.from(webSnoozeTimers.keys())
    .filter((lessonId) => !activeLessonIds.has(lessonId));
  if (staleWebIds.length > 0) {
    await cancelSnoozedLessonAlarms(staleWebIds);
  }
  if (!Capacitor.isNativePlatform()) return;
  try {
    const pending = await LocalNotifications.getPending();
    const staleIds = (pending.notifications || [])
      .filter((n: any) => n.extra?.snoozed && !activeLessonIds.has(String(n.extra?.lessonId || '')))
      .map((n: any) => ({ id: n.id }));
    if (staleIds.length > 0) {
      await LocalNotifications.cancel({ notifications: staleIds });
    }
  } catch (err) {
    console.warn('pruneStaleSnoozedAlarms failed:', err);
  }
};

/**
 * S8-28: actually reschedule a snoozed lesson alarm. Previously snooze
 * only wrote an in-memory map nothing read, so it never re-fired.
 */
export const scheduleSnoozedLessonAlarm = async (params: {
  lessonId: string;
  title: string;
  body: string;
  minutes: number;
}): Promise<boolean> => {
  // Team37: NaN minutes scheduled at an Invalid Date natively and
  // fired in 1ms on web (setTimeout NaN/overflow) — an instant alarm
  // instead of a snooze. Huge values overflowed the web timer the
  // same way. Master OFF means off, snoozes included (R15-32).
  if (!params?.lessonId || !Number.isFinite(params.minutes)) return false;
  if (activeChannelSettings?.masterEnabled === false) return false;
  const delayMs = Math.min(120, Math.max(1, Math.round(params.minutes))) * 60 * 1000;
  const atEpoch = Date.now() + delayMs;
  if (Capacitor.isNativePlatform()) {
    try {
      await initNotificationChannels();
      await LocalNotifications.schedule({
        notifications: [
          {
            // Distinct from the original reminder id so the rebuild
            // cancelling scheduled reminders does not eat the snooze…
            // (rebuild cancels by pending list; see note in AppContext).
            id: snoozedLessonAlarmId(params.lessonId),
            title: params.title,
            body: params.body,
            channelId: resolveNotificationChannelId('lesson_alarm'),
            smallIcon: 'ic_stat_glueck',
            largeIcon: 'ic_notif_large',
            iconColor: '#D4AF37',
            schedule: { at: new Date(Date.now() + delayMs) },
            actionTypeId: 'LESSON_ALARM_ACTIONS',
            extra: { lessonId: params.lessonId, isAlarm: true, category: 'lessonReminder', snoozed: true, atEpoch },
            autoCancel: true,
            ongoing: false
          }
        ]
      });
      return true;
    } catch (err) {
      console.warn('scheduleSnoozedLessonAlarm failed:', err);
      return false;
    }
  }
  // Web: no scheduled-notification API — re-fire while the page lives.
  const existing = webSnoozeTimers.get(params.lessonId);
  if (existing) clearTimeout(existing);
  const timer = setTimeout(() => {
    webSnoozeTimers.delete(params.lessonId);
    void sendSystemNotification(params.title, params.body, `upcoming-${params.lessonId}`, {
      lessonId: params.lessonId,
      isAlarm: true
    }, 'LESSON_ALARM_ACTIONS');
  }, delayMs);
  webSnoozeTimers.set(params.lessonId, timer);
  return true;
};

// Key for web fallback scheduled notifications
const WEB_SCHEDULED_NOTIFS_KEY = 'dl_web_scheduled_notifications';

// Team 2 (2026-12-21): the web scheduled-notification list (up to
// 100 items, rewritten on every schedule rebuild) moved to Dexie;
// localStorage is essentially full and this was a hot write. Legacy
// copies migrate with read-back verification before the localStorage
// copy is dropped; when IndexedDB is unavailable the guarded
// localStorage write remains the fallback. The generation counter +
// tombstone stop a cancel-all that lands mid-write from being undone
// by the in-flight save resurrecting the cancelled list.
let webNotifsGeneration = 0;
// Serialize load/save/clear: two overlapping saves used to let the
// older one's generation-mismatch cleanup delete the newer list.
let webNotifsQueue: Promise<unknown> = Promise.resolve();
function enqueueWebNotifsOp<T>(fn: () => Promise<T>): Promise<T> {
  const run = webNotifsQueue.then(fn, fn);
  webNotifsQueue = run.catch(() => {});
  return run;
}

function loadWebScheduledNotifications(): Promise<ScheduledNotificationItem[]> {
  return enqueueWebNotifsOp(async () => {
  try {
    const { value } = await migrateLocalStorageJsonToDexie(WEB_SCHEDULED_NOTIFS_KEY);
    return Array.isArray(value) ? (value as ScheduledNotificationItem[]) : [];
  } catch {
    return [];
  }
  });
}

function saveWebScheduledNotifications(items: ScheduledNotificationItem[]): Promise<boolean> {
  return enqueueWebNotifsOp(async () => {
  const generation = ++webNotifsGeneration;
  if (await dexieCachePutVerified(WEB_SCHEDULED_NOTIFS_KEY, items)) {
    if (generation !== webNotifsGeneration) {
      // A cancel landed while this save was in flight: the cancelled
      // state wins, never resurrect the list.
      await dexieCacheDeleteWithTombstone(WEB_SCHEDULED_NOTIFS_KEY);
      safeLocalStorageRemove(WEB_SCHEDULED_NOTIFS_KEY);
      return false;
    }
    safeLocalStorageRemove(WEB_SCHEDULED_NOTIFS_KEY);
    return true;
  }
  // Team24: a successful fallback write is a post-delete rewrite —
  // clear any tombstone or the next migration eats this newer list.
  // TEST-FIX4: write localStorage directly here, NOT via
  // safeLocalStorageSetItem — R46 made this key "heavy", so the
  // guarded writer refuses it outright (returns savedInPrimaryDb=
  // false) and, with Dexie unavailable, every web reminder was lost
  // behind a "Failed to save" error. This fallback is the sole copy
  // in that case, not a mirror; quota failure still reports false.
  let fallbackSaved = false;
  try {
    if (typeof localStorage !== 'undefined') {
      const serialized = JSON.stringify(items);
      localStorage.setItem(WEB_SCHEDULED_NOTIFS_KEY, serialized);
      fallbackSaved = localStorage.getItem(WEB_SCHEDULED_NOTIFS_KEY) === serialized;
    }
  } catch { fallbackSaved = false; }
  if (fallbackSaved) await dexieCacheClearTombstone(WEB_SCHEDULED_NOTIFS_KEY).catch(() => false);
  return fallbackSaved;
  });
}

function clearWebScheduledNotifications(): Promise<boolean> {
  return enqueueWebNotifsOp(async () => {
  webNotifsGeneration++;
  const dexieOk = dexieCacheAvailable()
    ? await dexieCacheDeleteWithTombstone(WEB_SCHEDULED_NOTIFS_KEY)
    : true; // no IndexedDB: nothing to clear there
  const localOk = safeLocalStorageRemove(WEB_SCHEDULED_NOTIFS_KEY)
    || typeof localStorage === 'undefined';
  return dexieOk && localOk;
  });
}


/**
 * Pass3 P3-5: the settings queue lists lesson/general alerts only.
 * Worship owns up to ~330 pending (azkar every few minutes) and
 * buried the lesson alerts + inflated the counter; deleting one
 * there also resurrected on the next worship sync. Worship is
 * managed from worship settings; reserved update/timer alerts are
 * not user-deletable either.
 */
export const isDisplayableScheduledNotification = (
  n: { id: number; extra?: any },
): boolean => {
  if (n.id === 9999 || n.id === 777001 || n.id === 987001) return false;
  if (n.id >= 20000000 && n.id <= 20999999) return false;
  if (n.extra?.worship) return false;
  return true;
};

/**
 * Get all pending scheduled local notifications (display scope:
 * lesson/general — see isDisplayableScheduledNotification)
 */
export const getPendingScheduledNotifications = async (): Promise<ScheduledNotificationItem[]> => {
  if (Capacitor.isNativePlatform()) {
    try {
      const pending = await LocalNotifications.getPending();
      const seenIds = new Set<number>();
      const result: ScheduledNotificationItem[] = [];
      for (const n of pending.notifications) {
        if (isDisplayableScheduledNotification(n as any) && !seenIds.has(n.id)) {
          seenIds.add(n.id);
          result.push({
            id: n.id,
            title: n.title || 'تنبيه مجدول',
            body: n.body || '',
            scheduledAt: n.schedule?.at ? new Date(n.schedule.at).toLocaleString('ar-EG') : 'قريباً',
            category: n.extra?.category || 'general',
            extra: n.extra
          });
        }
      }
      // Team37: OS pending order is arbitrary — the queue UI showed
      // alerts out of chronological order.
      return result.sort((a, b) =>
        (Number((a.extra as any)?.atEpoch) || 0) - (Number((b.extra as any)?.atEpoch) || 0));
    } catch (err) {
      console.warn('Failed to fetch pending native notifications:', err);
      return [];
    }
  }

  try {
    const items = await loadWebScheduledNotifications();
    const now = Date.now();
    const seenIds = new Set<number>();
    const result: ScheduledNotificationItem[] = [];
    // Filter out past items and deduplicate by ID. Team37: one
    // corrupt/null entry used to throw and hide the whole queue,
    // and legacy items without extra.atEpoch (only a scheduledAt
    // string) were invisible and uncancellable from the list.
    for (const item of items) {
      if (!item || typeof item !== 'object' || !Number.isFinite(item.id)) continue;
      const atMs = Number(item.extra?.atEpoch)
        || new Date(item.scheduledAt || 0).getTime();
      if (isDisplayableScheduledNotification(item)
        && atMs > now && !seenIds.has(item.id)) {
        seenIds.add(item.id);
        result.push(item);
      }
    }
    return result.sort((a, b) =>
      (Number(a.extra?.atEpoch) || new Date(a.scheduledAt || 0).getTime() || 0)
      - (Number(b.extra?.atEpoch) || new Date(b.scheduledAt || 0).getTime() || 0));
  } catch {
    return [];
  }
};

/**
 * Cancel a specific scheduled notification by ID
 */
export const cancelScheduledNotification = async (id: number): Promise<boolean> => {
  // Team37: the queue lists lesson/general alerts only; cancelling a
  // reserved update/timer or worship id by number must not succeed
  // through this path, and a failed native cancel must not report
  // success (Boody told Abdo the alert was cancelled while it rang).
  if (!Number.isInteger(id) || id <= 0) return false;
  if (RESERVED_NOTIFICATION_IDS.has(id) || (id >= 20000000 && id <= 20999999)) return false;
  let nativeOk = true;
  if (Capacitor.isNativePlatform()) {
    try {
      await LocalNotifications.cancel({ notifications: [{ id }] });
    } catch (err) {
      console.warn('Failed to cancel native notification:', err);
      nativeOk = false;
    }
  }

  try {
    const items = await loadWebScheduledNotifications();
    let webOk = true;
    if (items.length > 0) {
      webOk = await saveWebScheduledNotifications(items.filter(item => item?.id !== id));
    }
    return Capacitor.isNativePlatform() ? nativeOk : webOk;
  } catch {
    return false;
  }
};

/**
 * R16-29: notifications owned by other subsystems, scheduled to fire
 * ~immediately (APK update 777001, OTA update 987001, active-lesson
 * timer 9999). A schedule rebuild landing in that sub-second window
 * used to cancel them before delivery — and the APK alert's
 * once-per-version flag was already set, so it never re-fired.
 * Rebuilds preserve them; only an explicit cancel-all / wipe
 * (includeReserved) removes them.
 */
export const RESERVED_NOTIFICATION_IDS: ReadonlySet<number> = new Set([9999, 777001, 987001]);

export const shouldCancelPendingNotification = (
  n: { id: number; extra?: any },
  options?: { includeSnoozed?: boolean; includeReserved?: boolean }
): boolean => {
  if (RESERVED_NOTIFICATION_IDS.has(n.id) && options?.includeReserved !== true) return false;
  // Worship (prayer/azkar) notifications own the 20M id band and are
  // rescheduled by worshipSync; lesson rebuilds must not eat them.
  if (n.id >= 20000000 && n.id <= 20999999 && options?.includeReserved !== true) return false;
  if ((n as any).extra?.worship && options?.includeReserved !== true) return false;
  if ((n as any).extra?.snoozed && options?.includeSnoozed !== true) return false;
  return true;
};

/**
 * Cancel all pending scheduled notifications (excluding reserved
 * update/timer notifications and snoozes, unless explicitly included)
 */
export const cancelAllScheduledNotifications = async (
  options?: { includeSnoozed?: boolean; includeReserved?: boolean }
): Promise<boolean> => {
  // R15-32: an explicit cancel-all (settings / wipe / master off)
  // must also stop web snooze timers, not only native pending ones.
  let snoozeOk = true;
  if (options?.includeSnoozed === true) {
    snoozeOk = await cancelSnoozedLessonAlarms();
  }
  let nativeOk = true;
  if (Capacitor.isNativePlatform()) {
    try {
      const pending = await LocalNotifications.getPending();
      // S8-28: a pending snooze survives schedule rebuilds (which run
      // on app open / foreground / data change); only an explicit
      // cancel-all from settings includes it. R16-29: same for the
      // reserved update/timer notifications.
      const toCancel = pending.notifications
        .filter(n => shouldCancelPendingNotification(n as any, options))
        .map(n => ({ id: n.id }));
      if (toCancel.length > 0) {
        await LocalNotifications.cancel({ notifications: toCancel });
      }
    } catch (err) {
      console.warn('Failed to cancel all native notifications:', err);
      nativeOk = false;
    }
  }

  // Review20 P2-7: explicit cancel-all/wipe (includeReserved) also
  // cancels the native full-adhan alarms (not Capacitor notifications,
  // so the pending-cancel above never touched them) and clears the
  // prayer widget data. Ordinary rebuilds must NOT do this.
  if (options?.includeReserved === true && Capacitor.isNativePlatform()) {
    await cancelFullAdhanAlarms();
    await clearPrayerWidgetData();
  }

  const webOk = await clearWebScheduledNotifications().catch(() => false);
  // R19-22: report the failure that matters on this platform —
  // a web-store cleanup failure on native must not read as a
  // failed native cancel (and vice versa).
  return snoozeOk && (Capacitor.isNativePlatform() ? nativeOk : webOk);
};

/**
 * Rebuilds all notification schedules based on current notification settings and app data.
 * Guarantees no duplicates, persists schedules across reboots/restarts, and respects all toggles.
 */
export const MAX_SCHEDULED_NOTIFICATIONS = 100;
export const LESSON_NOTIFICATION_WINDOW_DAYS = 14;
export const RESERVED_DAILY_SUMMARY_SLOTS = 7;
export const RESERVED_PAYMENT_DUE_SLOTS = 7;
/** R14-47: daily summary + payment reminders are scheduled this many
 * days ahead, so they keep firing if the app is not opened. */
export const RECURRING_NOTIFICATION_DAYS = 7;

/**
 * Selects up to `maxLimit` notifications while guaranteeing reserved slots
 * for `dailySummary` and `paymentDue` so lesson notifications never crowd them out.
 */
export const selectPrioritizedNotificationBatch = <T>(
  items: T[],
  getEpoch: (item: T) => number,
  getCategory: (item: T) => string | undefined,
  maxLimit: number = MAX_SCHEDULED_NOTIFICATIONS
): T[] => {
  // Team37: a limit below the reserved-slot count (or NaN/negative)
  // returned MORE than the cap — the OS alarm limit this exists for.
  const limit = Number.isFinite(maxLimit) ? Math.max(0, Math.floor(maxLimit)) : MAX_SCHEDULED_NOTIFICATIONS;
  const sortedAll = [...items].sort((a, b) =>
    (Number.isFinite(getEpoch(a)) ? getEpoch(a) : 0)
    - (Number.isFinite(getEpoch(b)) ? getEpoch(b) : 0));
  if (sortedAll.length <= limit) {
    return sortedAll;
  }
  if (limit === 0) return [];

  const dailySummaryItems = sortedAll
    .filter(item => getCategory(item) === 'dailySummary')
    .slice(0, RESERVED_DAILY_SUMMARY_SLOTS);
  const paymentDueItems = sortedAll
    .filter(item => getCategory(item) === 'paymentDue')
    .slice(0, RESERVED_PAYMENT_DUE_SLOTS);

  const reservedSet = new Set<T>(
    [...dailySummaryItems, ...paymentDueItems]
      .sort((a, b) => getEpoch(a) - getEpoch(b))
      .slice(0, limit)
  );
  const remainingSlots = Math.max(0, limit - reservedSet.size);
  const otherItems = sortedAll
    .filter(item => !reservedSet.has(item))
    .slice(0, remainingSlots);

  return [...reservedSet, ...otherItems].sort((a, b) => getEpoch(a) - getEpoch(b));
};

let rebuildScheduleQueue: Promise<{ count: number; nextScheduledTime: string | null; error?: string }> = Promise.resolve({
  count: 0,
  nextScheduledTime: null
});

/**
 * Rebuilds all notification schedules based on current notification settings and app data.
 * Guarantees no duplicates, serializes concurrent calls, uses a 14-day rolling window,
 * and caps scheduled alarms at MAX_SCHEDULED_NOTIFICATIONS (100).
 */
export const rebuildAllNotificationSchedules = (
  settings: NotificationSettings,
  lessons: Lesson[],
  groups: Group[],
  students: Student[],
  payments: PaymentRecord[],
  profile?: any,
  language?: string
): Promise<{ count: number; nextScheduledTime: string | null; error?: string }> => {
  const nextTask = rebuildScheduleQueue
    .catch(() => ({ count: 0, nextScheduledTime: null }))
    .then(() =>
      rebuildAllNotificationSchedulesInternal(
        settings,
        lessons,
        groups,
        students,
        payments,
        profile,
        language
      )
    );
  rebuildScheduleQueue = nextTask;
  return nextTask;
};

const rebuildAllNotificationSchedulesInternal = async (
  settings: NotificationSettings,
  lessons: Lesson[],
  groups: Group[],
  students: Student[],
  payments: PaymentRecord[],
  profile?: any,
  language?: string
): Promise<{ count: number; nextScheduledTime: string | null; error?: string }> => {
  // R14-16: build the new batch FIRST. The old order cancelled every
  // pending reminder up front, then swallowed a schedule failure and
  // reported the web batch size as success — reminders gone, report fine.
  if (!settings || !settings.masterEnabled) {
    // Team37: record the OFF settings — activeChannelSettings kept
    // the previous ON copy, so immediate alerts and the in-app ring
    // still fired after master was switched off.
    if (settings) activeChannelSettings = settings;
    // R15-32: master OFF means off — a snoozed alarm used to survive
    // this rebuild (cancel-all excluded snoozed by default) and ring
    // anyway minutes later.
    const cancelled = await cancelAllScheduledNotifications({ includeSnoozed: true });
    // Review20 P2-7: master OFF also stops worship (adhan/before/
    // azkar/sahoor + native full-adhan alarms), which the lesson
    // cancel above deliberately exempts.
    if (Capacitor.isNativePlatform()) {
      await cancelWorshipNotifications();
      await cancelFullAdhanAlarms();
    }
    // R19-22: master OFF with a failed cancel means old reminders
    // may still ring — report it, never a clean "off".
    return cancelled
      ? { count: 0, nextScheduledTime: null }
      : { count: 0, nextScheduledTime: null, error: 'Failed to cancel existing notifications; some reminders may still fire.' };
  }

  // Team37: settings/collections arrive from storage, sync and
  // backup restore — a missing category or null collection used to
  // throw here, rejecting the rebuild and leaving the previous
  // (stale) schedule armed. Missing category = its default (on);
  // only an explicit enabled:false silences a category.
  const safeLessons = (Array.isArray(lessons) ? lessons : []).filter(l => l && typeof l === 'object');
  const safeGroups = (Array.isArray(groups) ? groups : []).filter(g => g && typeof g === 'object');
  const safeStudents = (Array.isArray(students) ? students : []).filter(st => st && typeof st === 'object');
  const catOn = (c: any) => c?.enabled !== false;
  const minutesBefore = Number.isFinite(settings.lessonReminderMinutesBefore)
    ? Math.min(720, Math.max(1, Math.round(settings.lessonReminderMinutesBefore)))
    : 15;

  // 3. Re-init native channels with configured priority & sound
  await initNotificationChannels(settings);

  const nativeNotifsToSchedule: any[] = [];
  const webNotifsStore: ScheduledNotificationItem[] = [];
  const scheduledIds = new Set<number>();
  const now = Date.now();
  const maxHorizonEpoch = now + LESSON_NOTIFICATION_WINDOW_DAYS * 24 * 60 * 60 * 1000;
  let earliestEpoch: number | null = null;

  // Helper to register a notification
  const addNotification = (
    id: number,
    title: string,
    body: string,
    scheduleDate: Date,
    channelId: string,
    category: 'lessonReminder' | 'lessonStart' | 'paymentDue' | 'dailySummary' | 'attendanceReminder' | 'schoolLessonReminder',
    extraData: Record<string, any> = {},
    actionTypeId?: string
  ) => {
    const atEpoch = scheduleDate.getTime();
    if (!Number.isFinite(atEpoch) || atEpoch <= now) return; // past/invalid

    if (earliestEpoch === null || atEpoch < earliestEpoch) {
      earliestEpoch = atEpoch;
    }

    let uniqueId = id;
    while (scheduledIds.has(uniqueId)) {
      uniqueId += 1;
    }
    scheduledIds.add(uniqueId);

    nativeNotifsToSchedule.push({
      id: uniqueId,
      title,
      body,
      channelId: resolveNotificationChannelId(channelId, settings),
      smallIcon: 'ic_stat_glueck',
      largeIcon: 'ic_notif_large',
      iconColor: '#D4AF37',
      schedule: { at: scheduleDate },
      actionTypeId,
      extra: { ...extraData, category, atEpoch },
      // S8-28: tapping / acting on the notification dismisses it.
      autoCancel: true,
      ongoing: false
    });

    const notifLocale = language === 'ar' ? 'ar-EG' : language === 'de' ? 'de-DE' : 'en-US';
    webNotifsStore.push({
      id: uniqueId,
      title,
      body,
      scheduledAt: scheduleDate.toLocaleString(notifLocale, {
        weekday: 'short',
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      }),
      category,
      extra: { ...extraData, atEpoch }
    });
  };

  const lang = language || 'en';
  const isAr = lang === 'ar';
  const isDe = lang === 'de';

  // -------------------------------------------------------------
  // A. LESSON REMINDERS, LESSON START & ATTENDANCE REMINDERS
  // -------------------------------------------------------------
  // R14-18: projected weekly lessons remind too — only stored lessons
  // were scheduled, so a group whose next lessons exist only as weekly
  // projections got no native reminder until a lesson row materialized.
  let projectedLessons: Lesson[] = [];
  try {
    const rangeStart = addDaysToDateStr(getCairoDateStr(new Date(now)), -1);
    const rangeEnd = addDaysToDateStr(getCairoDateStr(new Date(now)), LESSON_NOTIFICATION_WINDOW_DAYS);
    projectedLessons = getProjectedLessonsForRange(rangeStart, rangeEnd, safeGroups, safeLessons)
      .filter(l => typeof l.id === 'string' && l.id.startsWith('l_auto_'));
  } catch { projectedLessons = []; }
  const upcomingLessons = [...safeLessons, ...projectedLessons]
    .filter(l => l && (tok34(l.status) === 'scheduled' || tok34(l.status) === 'in_progress') && !isGoneLessonRow(l)) // R34
    // CROSS165-X1 (neighbour of FIX165-A 21-P2): native reminders
    // still rang for an archived student's phantom lesson (and an
    // archived group's unstarted lessons) — students/groups were
    // already parameters here, just never consulted in this section.
    .filter(l => !isPhantomLesson(l, safeStudents, safeGroups));
  // R15-32: a snooze for a lesson that has since been cancelled,
  // deleted or completed must not ring. Rebuilds run on data change
  // (debounced) and on foreground, well inside the 5-minute snooze.
  await pruneStaleSnoozedAlarms(new Set(upcomingLessons.map(l => String(l.id))));
  const seenLessonSlotKeys = new Set<string>();

  for (const lesson of upcomingLessons) {
    if (!lesson.date || !lesson.time) continue;

    // Parse lesson date & time (e.g. "2026-08-11" & "15:00")
    const cleanTime = formatTime(parseTime(lesson.time)); // R17-12 canonical HH:MM
    // R14-17: lesson wall time is Africa/Cairo, not the phone zone.
    const lessonStartEpoch = getCairoDateWithTime(lesson.date, cleanTime).getTime();

    if (isNaN(lessonStartEpoch)) continue;
    // Rolling 14-day window check so 365-day lessons don't flood storage or exceed OS alarm limits (#11)
    if (lessonStartEpoch > maxHorizonEpoch || lessonStartEpoch < now - 4 * 60 * 60 * 1000) continue;

    // Deduplicate lessons occupying the exact same target + date + time (#10)
    const slotTarget = lesson.groupId || lesson.studentId || lesson.studentName || lesson.id;
    const lessonSlotKey = `${slotTarget}_${lesson.date}_${cleanTime.padStart(5, '0')}`;
    if (seenLessonSlotKeys.has(lessonSlotKey)) continue;
    seenLessonSlotKeys.add(lessonSlotKey);

    const lessonDisplayName = lesson.studentName || (lesson.groupName && lesson.groupName !== 'Quick Lesson' ? lesson.groupName : '') || lesson.title || (isAr ? 'الحصّة' : isDe ? 'Lektion' : 'Lesson');

    // 1. Lesson Reminder (X minutes before)
    if (catOn(settings.lessonReminder)) {
      const reminderEpoch = lessonStartEpoch - minutesBefore * 60 * 1000;
      if (reminderEpoch > now) {
        const isAlarm = settings.alarmModeEnabled !== false;
        const title = isAlarm
          ? (isAr ? `⏰ منبه موعد الحصّة: ${lessonDisplayName}` : isDe ? `⏰ Alarm für Lektion: ${lessonDisplayName}` : `⏰ Lesson Alarm: ${lessonDisplayName}`)
          : (isAr ? `⏰ تذكير بموعد الحصّة: ${lessonDisplayName}` : isDe ? `⏰ Erinnerung an Lektion: ${lessonDisplayName}` : `⏰ Lesson Reminder: ${lessonDisplayName}`);
        const body = isAr
          ? `حصّة ${lessonDisplayName} تبدأ بعد ${minutesBefore} دقيقة (الساعة ${lesson.time})`
          : isDe
          ? `Lektion ${lessonDisplayName} beginnt in ${minutesBefore} Minuten (${lesson.time} Uhr)`
          : `Lesson ${lessonDisplayName} starts in ${minutesBefore} mins (at ${lesson.time})`;

        addNotification(
          generateDeterministicId(`rem_${lesson.id}`, 10000),
          title,
          body,
          new Date(reminderEpoch),
          isAlarm ? 'lesson_alarm' : 'lessons_reminders',
          'lessonReminder',
          { lessonId: lesson.id, groupName: lessonDisplayName, isAlarm },
          'LESSON_ALARM_ACTIONS'
        );
      }
    }

    // 2. Lesson Start Alert
    if (catOn(settings.lessonStart)) {
      if (lessonStartEpoch > now) {
        const startTitle = isAr
          ? `🔔 حان موعد حصّة: ${lessonDisplayName}`
          : isDe
          ? `🔔 Zeit für Lektion: ${lessonDisplayName}`
          : `🔔 Time for Lesson: ${lessonDisplayName}`;
        const startBody = isAr
          ? `بدأت الآن حصّة ${lessonDisplayName} (الساعة ${lesson.time})`
          : isDe
          ? `Lektion ${lessonDisplayName} startet jetzt (${lesson.time} Uhr)`
          : `Lesson ${lessonDisplayName} is starting now (at ${lesson.time})`;

        addNotification(
          generateDeterministicId(`start_${lesson.id}`, 20000),
          startTitle,
          startBody,
          new Date(lessonStartEpoch),
          'lesson_start',
          'lessonStart',
          { lessonId: lesson.id, groupName: lessonDisplayName },
          'LESSON_ALARM_ACTIONS'
        );
      }
    }

    // 3. Attendance Logging Reminder
    if (catOn(settings.attendanceReminder)) {
      // Team37: corrupt duration rang attendance before the lesson
      // (negative) or years later, eating a cap slot (huge).
      const duration = Number.isFinite(lesson.durationMinutes) && lesson.durationMinutes > 0
        ? Math.min(720, lesson.durationMinutes) : 60;
      const attendanceRemEpoch = lessonStartEpoch + duration * 60 * 1000;
      if (attendanceRemEpoch > now) {
        const attTitle = isAr
          ? `📝 تذكير بتسجيل الحضور والغياب: ${lessonDisplayName}`
          : isDe
          ? `📝 Anwesenheit erfassen: ${lessonDisplayName}`
          : `📝 Log Attendance: ${lessonDisplayName}`;
        const attBody = isAr
          ? `لا تنسَ تسجيل حضور وغياب الطلاب لحصّة ${lessonDisplayName}`
          : isDe
          ? `Vergessen Sie nicht, die Anwesenheit für ${lessonDisplayName} einzutragen.`
          : `Don't forget to mark student attendance for ${lessonDisplayName}.`;

        addNotification(
          generateDeterministicId(`att_${lesson.id}`, 30000),
          attTitle,
          attBody,
          new Date(attendanceRemEpoch),
          'attendance_reminder',
          'attendanceReminder',
          { lessonId: lesson.id, groupName: lessonDisplayName }
        );
      }
    }
  }

  // -------------------------------------------------------------
  // B. PAYMENT DUE REMINDERS (R14-47: 7 days ahead, Cairo 10:00)
  // -------------------------------------------------------------
  if (catOn(settings.paymentDue)) {
    const pendingStudents = safeStudents.filter(s =>
      // Team37: deleted students still counted, and a zero
      // totalLessonsCount made progress>=0 true forever (daily
      // payment alert for a student who owes nothing).
      !isGoneEntityRow(s) && // R34
      (tok34(s.paymentStatus) === 'pending' // R34 معلق
        || (money34(s.totalLessonsCount ?? 8) > 0 // R34 Arabic counts
          && money34(s.packageProgress) >= money34(s.totalLessonsCount ?? 8)))
    );
    if (pendingStudents.length > 0) {
      const payTitle = isAr
        ? `💰 تذكير بالمدفوعات المستحقة (${pendingStudents.length} طلاب)`
        : isDe
        ? `💰 Fällige Zahlungen (${pendingStudents.length} Schüler)`
        : `💰 Pending Payments Due (${pendingStudents.length} students)`;
      const payBody = isAr
        ? `توجد مدفوعات وتجديدات اشتراك مستحقة لـ ${pendingStudents.length} من الطلاب.`
        : isDe
        ? `Es gibt fällige Zahlungen und Paket-Verlängerungen für ${pendingStudents.length} Schüler.`
        : `There are pending fees and renewals due for ${pendingStudents.length} students.`;
      const todayCairo = getCairoDateStr(new Date(now));
      for (let day = 0; day < RECURRING_NOTIFICATION_DAYS; day++) {
        const slot = getCairoDateWithTime(addDaysToDateStr(todayCairo, day), '10:00');
        if (slot.getTime() <= now) continue;
        addNotification(40001 + day, payTitle, payBody, slot, 'payment_due', 'paymentDue',
          { studentCount: pendingStudents.length });
      }
    }
  }

  // -------------------------------------------------------------
  // C. DAILY SUMMARY (R14-47: 7 days ahead, Cairo wall time)
  // -------------------------------------------------------------
  if (catOn(settings.dailySummary)) {
    const timeStr = settings.dailySummaryTime || '20:00';
    // R17-12: "8:00 PM" / Arabic numerals must not collapse to 08:00/NaN.
    // Team37: "25:99" clamped to a 23:59 nightly summary — invalid
    // times fall back to the 20:00 default instead.
    const summaryTime = isValidTimeString(String(timeStr).trim())
      ? formatTime(parseTime(String(timeStr)))
      : '20:00';
    const todayCairo = getCairoDateStr(new Date(now));
    // R17-37: archived students are gone — the payment-due section above
    // already excludes them; the daily summary count must too.
    const pendingCount = new Set(safeStudents.filter(s => !isGoneEntityRow(s) && tok34(s.paymentStatus) === 'pending').map(s => trimId34(s.id) || s)).size; // R34 dup/padded
    const sumTitle = isAr ? `📊 الملخص اليومي للمعلم` : isDe ? `📊 Tägliche Lehrerübersicht` : `📊 Teacher's Daily Summary`;
    for (let day = 0; day < RECURRING_NOTIFICATION_DAYS; day++) {
      const summaryDateStr = addDaysToDateStr(todayCairo, day);
      const summaryDate = getCairoDateWithTime(summaryDateStr, summaryTime);
      if (summaryDate.getTime() <= now) continue;
      // Count that day's lessons incl. projected weekly ones.
      const dayLessons = [...safeLessons, ...projectedLessons].filter(
        // Team37: archived/phantom lessons inflated the count, and
        // "5:00 PM" vs "17:00" duplicates counted twice.
        l => l && normalizeDateToISO(l.date || '') === summaryDateStr && !isGoneLessonRow(l) && tok34(l.status) !== 'cancelled' // R34
          && !isPhantomLesson(l, safeStudents, safeGroups)
      );
      const seenSlots = new Set<string>();
      const summaryLessonCount = dayLessons.filter(l => {
        const key = `${l.groupId || l.studentId || l.id}_${formatTime(parseTime(String(l.time || '')))}`;
        if (seenSlots.has(key)) return false;
        seenSlots.add(key);
        return true;
      }).length;
      let summaryText = isAr ? 'ملخص اليوم: ' : isDe ? 'Tagesübersicht: ' : 'Daily Summary: ';
      const parts: string[] = [];
      if (settings.dailySummaryIncludeLessons) {
        parts.push(isAr ? `${summaryLessonCount} حصص` : isDe ? `${summaryLessonCount} Lektionen` : `${summaryLessonCount} lessons`);
      }
      if (settings.dailySummaryIncludePendingPayments) {
        parts.push(isAr ? `${pendingCount} مدفوعات معلقة` : isDe ? `${pendingCount} offene Zahlungen` : `${pendingCount} pending payments`);
      }
      summaryText += parts.join(' • ') || (isAr ? 'تأكد من مراجعة جدول الغد' : isDe ? 'Morgigen Zeitplan prüfen' : 'Check tomorrow’s schedule');
      addNotification(50001 + day, sumTitle, summaryText, summaryDate, 'daily_summary', 'dailySummary');
    }
  }

  // -------------------------------------------------------------
  // D. SCHOOL LESSON REMINDERS (5 MINUTES BEFORE)
  // -------------------------------------------------------------
  const schoolConfig = settings.schoolLessonReminder || { enabled: true, sound: 'beep', priority: 'high' };
  // Team37: corrupt school settings threw out of the whole rebuild,
  // leaving every lesson reminder on the stale previous schedule.
  try {
  if (schoolConfig.enabled !== false && profile) {
    const schoolSettings = getSchoolSettings(profile);
    const periods = calculatePeriodsTimings(schoolSettings.periodSettings);
    
    for (let dayOffset = 0; dayOffset < 7; dayOffset++) {
      // R17-33: the school day is a Cairo day. Deriving the weekday /
      // date from the phone zone picked the wrong school day near
      // midnight on a phone set to another zone, then scheduled that
      // wrong day at Cairo wall time.
      const dateStr = addDaysToDateStr(getCairoDateStr(new Date(now)), dayOffset);
      const [cy, cm, cd] = dateStr.split('-').map(Number);
      const dayKey = String(new Date(Date.UTC(cy, cm - 1, cd)).getUTCDay());
      const isDayActive = schoolSettings.presence[dayKey]?.active;
      const todayRecords = schoolSettings.schedule[dayKey] || [];
      const scheduledRecords = todayRecords.filter(r => r.subjectName || r.className);
      
      if (isDayActive && scheduledRecords.length > 0) {

        for (const record of scheduledRecords) {
          const period = periods.find(p => p.periodNumber === record.periodNumber);
          if (!period) continue;
          
          const startTime = period.startTime; // "HH:MM"
          const cleanTime = formatTime(parseTime(startTime)); // R17-12 canonical HH:MM
          const lessonStartDate = getCairoDateWithTime(dateStr, cleanTime);
          
          // Reminder should be 5 minutes before start
          const reminderDate = new Date(lessonStartDate.getTime() - 5 * 60 * 1000);
          
          if (reminderDate.getTime() > now) {
            const labelSubject = record.subjectName || '';
            const labelClass = record.className || '';
            const displayTitle = language === 'ar' 
              ? `🏫 الحصة القادمة بعد 5 دقائق` 
              : (language === 'de' ? `🏫 Nächste Stunde in 5 Min.` : `🏫 Next Lesson in 5 mins`);
            const displayBody = `${labelClass}${labelSubject ? ` · ${labelSubject}` : ''}\n${period.startTime} - ${period.endTime}`;
            
            addNotification(
              generateDeterministicId(`school_rem_${dayKey}_${record.periodNumber}_${dateStr}`, 40000),
              displayTitle,
              displayBody,
              reminderDate,
              'lessons_reminders',
              'schoolLessonReminder',
              { className: labelClass, subjectName: labelSubject }
            );
          }
        }
      }
    }
  }
  } catch (err) {
    console.warn('School lesson reminders skipped:', err);
  }

  // -------------------------------------------------------------
  // SCHEDULE NATIVELY OR SAVE TO WEB STORAGE (WITH RESERVED SLOTS)
  // -------------------------------------------------------------
  const sortedNativeBatch = selectPrioritizedNotificationBatch(
    nativeNotifsToSchedule,
    item => (item.schedule?.at ? new Date(item.schedule.at).getTime() : 0),
    item => item.extra?.category,
    MAX_SCHEDULED_NOTIFICATIONS
  );

  const sortedWebBatch = selectPrioritizedNotificationBatch(
    webNotifsStore,
    item => item.extra?.atEpoch || 0,
    item => item.category,
    MAX_SCHEDULED_NOTIFICATIONS
  );

  // R14-16: swap old for new only now that the batch is built. If the
  // native schedule fails, restore the previous pending set and report
  // the failure — never a success count for reminders that do not exist.
  let scheduleError: string | null = null;
  let scheduledCount = sortedWebBatch.length;
  if (Capacitor.isNativePlatform()) {
    let previousPending: any[] = [];
    try {
      const pending = await LocalNotifications.getPending();
      previousPending = (pending.notifications || []).filter(
        (n: any) => shouldCancelPendingNotification(n)
      );
    } catch { previousPending = []; }
    const cancelledOld = await cancelAllScheduledNotifications();
    if (!cancelledOld) {
      // R19-22: scheduling the new batch over a failed cancel
      // left cancelled/rescheduled lessons' old reminders in the
      // OS queue to ring later, beside the new set. Keep the old
      // set (still mostly valid), schedule nothing, report it.
      return {
        count: 0,
        nextScheduledTime: null,
        error: 'Failed to cancel existing notifications; new schedule was not applied.'
      };
    }
    if (sortedNativeBatch.length > 0) {
      try {
        await LocalNotifications.schedule({ notifications: sortedNativeBatch });
        scheduledCount = sortedNativeBatch.length;
      } catch (err) {
        console.warn('Native LocalNotifications.schedule error:', err);
        scheduleError = String((err as Error)?.message || err);
        scheduledCount = 0;
        const restorable = previousPending.filter(
          (n: any) => n.schedule?.at && new Date(n.schedule.at).getTime() > Date.now()
        );
        if (restorable.length > 0) {
          try {
            await LocalNotifications.schedule({ notifications: restorable });
            scheduledCount = restorable.length;
          } catch { /* both failed: count stays 0, error reported */ }
        }
      }
    } else {
      scheduledCount = 0;
    }
  } else {
    const cancelledOld = await cancelAllScheduledNotifications();
    if (!cancelledOld) {
      scheduleError = 'Failed to cancel existing notifications; new schedule was not applied.';
      scheduledCount = 0;
    }
  }

  if (!scheduleError) {
    try {
      const savedWeb = await saveWebScheduledNotifications(sortedWebBatch);
      // Team37: on web the store IS the schedule — a failed save
      // after cancelling the old list reported a success count for
      // reminders that do not exist. Native count comes from the OS.
      if (!savedWeb && !Capacitor.isNativePlatform()
        && (typeof localStorage !== 'undefined' || dexieCacheAvailable())) {
        scheduleError = 'Failed to save scheduled notifications; reminders were not applied.';
        scheduledCount = 0;
      }
    } catch (err) {
      console.warn('Failed to save web scheduled notifications:', err);
      if (!Capacitor.isNativePlatform()
        && (typeof localStorage !== 'undefined' || dexieCacheAvailable())) {
        scheduleError = 'Failed to save scheduled notifications; reminders were not applied.';
        scheduledCount = 0;
      }
    }
  }

  const nextScheduledTimeStr = !scheduleError && earliestEpoch
    ? new Date(earliestEpoch).toLocaleString('ar-EG', {
        weekday: 'short',
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      })
    : null;

  // Review20 P2-7: master back ON (or any rebuild) resyncs worship
  // schedules too — turning master on used to leave worship dead
  // until the next app start/settings change. Fire-and-forget: the
  // lesson result must not wait on the worship scheduler.
  void syncWorshipSchedules().catch(() => undefined);

  return {
    count: scheduledCount,
    nextScheduledTime: nextScheduledTimeStr,
    ...(scheduleError ? { error: scheduleError } : {})
  };
};

/**
 * Setup listeners for notification clicks and action buttons when user interacts from outside the app
 */
export const setupNotificationActionListener = (
  onAction: (action: { actionId: string; lessonId?: string; extra?: any }) => void
) => {
  const cleanups: (() => void)[] = [];

  if (Capacitor.isNativePlatform()) {
    try {
      const perfSub = LocalNotifications.addListener('localNotificationActionPerformed', (notificationAction) => {
        const actionId = notificationAction.actionId; // 'tap', 'START_LESSON', 'SNOOZE_ALARM', 'DISMISS_ALARM'
        const extra = notificationAction.notification.extra || {};
        const lessonId = extra.lessonId;
        onAction({ actionId, lessonId, extra });
      });

      const recSub = LocalNotifications.addListener('localNotificationReceived', (notification) => {
        const extra = notification.extra || {};
        const channelId = String(notification.channelId || '');
        // R18-33: ring the chosen sound/alarm tone in-app — but only
        // for a fresh lesson-channel delivery. Capacitor retains
        // this event until a listener registers, so an unguarded
        // ring replayed the alarm spontaneously on app open, and
        // worship/update notifications rang the lesson alarm too.
        if (claimInAppNotificationSound(notification as any)) {
          playChosenNotificationSound(channelId, Boolean(extra.isAlarm));
        }
        // If an alarm notification is received
        if (extra.isAlarm || channelId.startsWith('lesson_alarm')) {
          onAction({ actionId: 'ALARM_RECEIVED', lessonId: extra.lessonId, extra });
        }
      });

      cleanups.push(() => {
        perfSub.then(sub => sub.remove()).catch(() => {});
        recSub.then(sub => sub.remove()).catch(() => {});
      });
    } catch (e) {
      console.warn('Failed to register notification action listener:', e);
    }
  }

  // Web / PWA Service Worker message listener for outside-the-app clicks
  if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
    const messageHandler = (event: MessageEvent) => {
      if (event.data && event.data.type === 'NOTIFICATION_ACTION') {
        const actionMap: Record<string, string> = {
          start: 'START_LESSON',
          snooze: 'SNOOZE_ALARM',
          dismiss: 'DISMISS_ALARM'
        };
        const mappedAction = actionMap[event.data.action] || event.data.action || 'tap';
        onAction({
          actionId: mappedAction,
          lessonId: event.data.lessonId,
          extra: event.data.extra
        });
      }
    };
    navigator.serviceWorker.addEventListener('message', messageHandler);
    cleanups.push(() => {
      navigator.serviceWorker.removeEventListener('message', messageHandler);
    });
  }

  return () => {
    cleanups.forEach(fn => fn());
  };
};

/**
 * Triggers a test notification designed to pop up outside the app (Heads-Up Banner + Sound + Actions)
 */
export const sendTestOutsideNotification = async (language?: string) => {
  const isAr = language === 'ar';
  const isDe = language === 'de';
  const title = isAr
    ? '⏰ تجربة منبه موعد الحصة خارج البرنامج'
    : isDe
    ? '⏰ Test-Alarm für Lektion außerhalb der App'
    : '⏰ Test Lesson Alarm Outside App';
  const body = isAr
    ? 'هكذا يظهر منبه الحصة في أعلى الشاشة وعلى شاشة القفل عند تصغير التطبيق أو قفل الهاتف.'
    : isDe
    ? 'So erscheint der Lektionsalarm am oberen Bildschirmrand und auf dem Sperrbildschirm.'
    : 'This is how the lesson alarm appears at the top banner and lock screen when minimized.';

  await sendSystemNotification(
    title,
    body,
    'lesson_alarm',
    { isTest: true },
    'LESSON_ALARM_ACTIONS'
  );
};

