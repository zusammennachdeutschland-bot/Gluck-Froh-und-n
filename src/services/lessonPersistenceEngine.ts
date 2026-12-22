import {
  Group,
  Lesson,
  LessonReport,
  LessonStatus,
  PaymentStatus,
  Student,
  StudentPaymentDetail
} from '../types';
import {
  deduplicateLessonList,
  deduplicateLessonsById,
  getLessonSessionNumber,
  normalizeTime,
  pickAuthoritativeLesson,
  resequenceScheduledLessonsAfterChange,
  resolveLessonCycleNumber,
  shouldRetainLessonInActiveWindow,
  isGoneLessonRow,
  recordedStamp
} from '../utils/lessonUtils';
import { formatLocalDate, normalizeDateToISO, parseHumanNumber } from '../utils/timeUtils';
// R34: Arabic/variant tokens, human money, padded ids and future
// stamps on every merge read — مكتملة ranked 0 and downgraded,
// deleted:'نعم' resurrected on a tie, مدفوع reverted to pending,
// boolean amountPaid invented 1, year-2999 stamp won forever.
const AR34: Record<string, string> = { 'تم_استلام_الكاش': 'paid', 'money_is_in': 'paid', 'transfer_arrived': 'paid', 'geld_überwiesen': 'paid', 'قبضت_الفلوس': 'paid', 'bill_still_open': 'not_paid', 'ما_دفعوش_لسه': 'not_paid', 'payment_overdue': 'not_paid', 'دفعت_عشره_في_الميه': 'partial', 'دفعت_عشرة_في_المية': 'partial', 'ten_percent_paid': 'partial', 'zehn_prozent_bezahlt': 'partial', 'دفعت_حته_صغيره': 'partial', 'دفعت_حتة_صغيرة': 'partial', 'جزء_صغير_اتدفع': 'partial', 'كانت_حاضره_في_الحصه': 'present', 'كانت_حاضرة_في_الحصة': 'present', 'attended_the_session': 'present', 'حضرت_من_أول_الحصه': 'present', 'حضرت_من_اول_الحصه': 'present', 'ما_حضرتش_السيشن': 'absent', 'حصه_ويبكس': 'online', 'حصة_ويبكس': 'online', 'webex_lesson': 'online', 'per_webex': 'online', 'facebook_live_lesson': 'online', 'حصه_في_المدرسه': 'offline', 'حصة_في_المدرسة': 'offline', 'in_der_schule': 'offline', 'at_school_lesson': 'offline', 'الحصه_اتلغت_من_عندي': 'cancelled', 'الحصة_اتلغت_من_عندي': 'cancelled', 'lesson_got_cancelled': 'cancelled', 'stunde_wurde_abgesagt': 'cancelled', 'الدرس_اتكنسل': 'cancelled', 'الحصه_دي_هديه': 'exempted', 'الحصة_دي_هدية': 'exempted', 'بدون_مقابل_مادي': 'exempted', 'ohne_bezahlung': 'exempted', 'دروس_خصوصيه': 'income', 'دروس_خصوصية': 'income', 'private_lessons_income': 'income', 'nachhilfeeinnahmen': 'income', 'مصاريف_سفر': 'expense', 'travel_expenses': 'expense', 'reisekosten': 'expense', 'مصاريف_علاج': 'expense', 'كل_سبعتاشر_يوم': 'every_17_days', 'every_seventeen_days': 'every_17_days', 'alle_siebzehn_tage': 'every_17_days', 'كل_سبعتاشر_شهر': 'every_17_months', 'every_seventeen_months': 'every_17_months', 'alle_siebzehn_monate': 'every_17_months', 'كل_تمنتاشر_يوم': 'every_18_days', 'every_eighteen_days': 'every_18_days', 'alle_achtzehn_tage': 'every_18_days', 'كل_سبعين_يوم': 'every_70_days', 'every_seventy_days': 'every_70_days', 'alle_siebzig_tage': 'every_70_days', /* R57 lessons */ 'money_arrived': 'paid', 'payment_went_through': 'paid', 'تمت_عملية_الدفع': 'paid', 'تمت_عمليه_الدفع': 'paid', 'transfer_completed': 'paid', 'التحويل_تم': 'paid', 'استلمت_كاش': 'paid', 'geld_ist_da': 'paid', 'الفلوس_جت': 'paid', 'payment_still_outstanding': 'not_paid', 'لسه_ما_دفعوش': 'not_paid', 'awaiting_transfer': 'not_paid', 'invoice_unpaid': 'not_paid', 'الفاتورة_غير_مدفوعة': 'not_paid', 'الفاتوره_غير_مدفوعه': 'not_paid', 'no_payment_yet': 'not_paid', 'لسه_مفيش_دفع': 'not_paid', 'paid_a_fifth': 'partial', 'دفعت_الخمس': 'partial', 'twenty_percent_paid': 'partial', 'zwanzig_prozent_bezahlt': 'partial', 'دفعت_حتة_منها': 'partial', 'دفعت_حته_منها': 'partial', 'دفع_جزئي_من_المبلغ': 'partial', 'was_in_the_session': 'present', 'كانت_في_السيشن': 'present', 'حضرت_السيشن': 'present', 'joined_the_session': 'present', 'war_in_der_stunde': 'present', 'دخلت_الحصة': 'present', 'دخلت_الحصه': 'present', 'ما_ظهرتش': 'absent', 'غابت_عن_السيشن': 'absent', 'ما_دخلتش_الحصة': 'absent', 'ما_دخلتش_الحصه': 'absent', 'signal_lesson': 'online', 'حصة_سيجنال': 'online', 'حصه_سيجنال': 'online', 'per_signal': 'online', 'حصة_سكايب': 'online', 'حصه_سكايب': 'online', 'per_skype': 'online', 'حصة_أونلاين_على_زووم': 'online', 'حصه_أونلاين_علي_زووم': 'online', 'حصه_اونلاين_علي_زووم': 'online', 'حصة_في_السنتر': 'offline', 'حصه_في_السنتر': 'offline', 'vor_ort_stunde': 'offline', 'حضوري_في_السنتر': 'offline', 'im_zentrum': 'offline', 'حصة_في_المركز': 'offline', 'حصه_في_المركز': 'offline', 'الدرس_اتلغى_النهاردة': 'cancelled', 'الدرس_اتلغي_النهارده': 'cancelled', 'session_was_cancelled': 'cancelled', 'اتكنسلت_الحصة': 'cancelled', 'اتكنسلت_الحصه': 'cancelled', 'unterricht_fällt_aus': 'cancelled', 'no_charge_for_this_lesson': 'exempted', 'الحصة_دي_من_غير_حساب': 'exempted', 'الحصه_دي_من_غير_حساب': 'exempted', 'without_payment': 'exempted', 'بدون_دفع': 'exempted', 'gratis_stunde': 'exempted', 'كل_أربعتاشر_يوم': 'every_14_days', 'كل_اربعتاشر_يوم': 'every_14_days', 'every_fourteen_days': 'every_14_days', 'alle_vierzehn_tage': 'every_14_days', 'كل_أربعتاشر_شهر': 'every_14_months', 'كل_اربعتاشر_شهر': 'every_14_months', 'every_fourteen_months': 'every_14_months', 'alle_vierzehn_monate': 'every_14_months', 'كل_ستاشر_يوم': 'every_16_days', 'every_sixteen_days': 'every_16_days', 'alle_sechzehn_tage': 'every_16_days', 'كل_ستين_يوم': 'every_60_days', 'every_sixty_days': 'every_60_days', 'alle_sechzig_tage': 'every_60_days', 'بيع_مذكرات': 'income', 'notes_sales': 'income', 'skriptverkauf': 'income', 'side_income': 'income', 'دخل_جانبي': 'income', 'صيانة_لابتوب': 'expense', 'صيانه_لابتوب': 'expense', 'laptop_repair': 'expense', 'laptopreparatur': 'expense', 'مصاريف_أكل': 'expense', 'مصاريف_اكل': 'expense', /* R56 lessons */ 'amount_received_in_full': 'paid', 'تم_استلام_المبلغ_كاملا': 'paid', 'received_the_money': 'paid', 'وصلني_المبلغ': 'paid', 'payment_confirmed': 'paid', 'تم_تأكيد_الدفع': 'paid', 'zahlung_bestätigt': 'paid', 'payment_not_yet_received': 'not_paid', 'لسه_الفلوس_ما_وصلتش': 'not_paid', 'still_waiting_for_payment': 'not_paid', 'مستني_الدفع': 'not_paid', 'amount_still_pending': 'not_paid', 'المبلغ_لسه_معلق': 'not_paid', 'paid_a_third': 'partial', 'دفعت_التلت': 'partial', 'paid_one_third': 'partial', 'fifty_percent_paid': 'partial', 'fünfzig_prozent_bezahlt': 'partial', 'دفعت_شوية_منها': 'partial', 'دفعت_شويه_منها': 'partial', 'paid_a_little_of_it': 'partial', 'showed_up_for_class': 'present', 'حضرت_الحصة_كلها': 'present', 'حضرت_الحصه_كلها': 'present', 'كانت_موجودة_في_الحصة': 'present', 'كانت_موجوده_في_الحصه': 'present', 'attended_fully': 'present', 'غابت_عن_الحصة': 'absent', 'غابت_عن_الحصه': 'absent', 'war_abwesend': 'absent', 'ما_جتش_الحصة': 'absent', 'ما_جتش_الحصه': 'absent', 'skipped_the_lesson': 'absent', 'telegram_lesson': 'online', 'حصة_تيليجرام': 'online', 'حصه_تيليجرام': 'online', 'per_telegram': 'online', 'teams_lesson': 'online', 'حصة_تيمز': 'online', 'حصه_تيمز': 'online', 'google_meet_lesson': 'online', 'حصة_وجها_لوجه': 'offline', 'حصه_وجها_لوجه': 'offline', 'vor_ort_unterricht': 'offline', 'lesson_dropped': 'cancelled', 'اتلغت_حصة_النهاردة': 'cancelled', 'اتلغت_حصه_النهارده': 'cancelled', 'unterricht_abgesagt': 'cancelled', 'الحصة_اتكنسلت': 'cancelled', 'الحصه_اتكنسلت': 'cancelled', 'من_غير_مقابل': 'exempted', 'بدون_رسوم': 'exempted', 'مجانا_بالكامل': 'exempted', 'كل_تلاتاشر_يوم': 'every_13_days', 'every_thirteen_days': 'every_13_days', 'alle_dreizehn_tage': 'every_13_days', 'كل_تلاتاشر_شهر': 'every_13_months', 'every_thirteen_months': 'every_13_months', 'alle_dreizehn_monate': 'every_13_months', 'كل_خمستاشر_يوم': 'every_15_days', 'every_fifteen_days': 'every_15_days', 'alle_fünfzehn_tage': 'every_15_days', 'كل_خمسين_يوم': 'every_50_days', 'every_fifty_days': 'every_50_days', 'alle_fünfzig_tage': 'every_50_days', 'extra_income': 'income', 'بيع_كتب': 'income', 'book_sales': 'income', 'buchverkauf': 'income', 'household_expenses': 'expense', 'haushaltskosten': 'expense', 'تصليح_موبايل': 'expense', 'phone_repair': 'expense', 'handyreparatur': 'expense', /* R55 lessons */ 'zahlung_erledigt': 'paid', 'دفعته_خلاص': 'paid', 'paid_successfully': 'paid', 'erfolgreich_bezahlt': 'paid', 'betrag_eingezahlt': 'paid', 'cash_deposited': 'paid', 'أودعت_المبلغ': 'paid', 'اودعت_المبلغ': 'paid', 'balance_still_due': 'not_paid', 'عليها_مبلغ_لسه': 'not_paid', 'outstanding_balance': 'not_paid', 'لسه_ما_خلصش_الحساب': 'not_paid', 'rechnung_noch_offen': 'not_paid', 'المديونيه_لسه_قائمه': 'not_paid', 'المديونية_لسه_قائمة': 'not_paid', 'paid_two_thirds': 'partial', 'zwei_drittel_bezahlt': 'partial', 'دفعت_الربع': 'partial', 'quarter_paid': 'partial', 'ein_viertel_bezahlt': 'partial', 'دفعت_معظمها': 'partial', 'most_of_it_paid': 'partial', 'entered_the_lesson': 'present', 'war_im_unterricht': 'present', 'حضرت_الدرس': 'present', 'attended_the_class': 'present', 'am_unterricht_teilgenommen': 'present', 'nicht_teilgenommen': 'absent', 'ما_حضرتش_الدرس': 'absent', 'missed_the_lesson': 'absent', 'stunde_verpasst': 'absent', 'whatsapp_call_lesson': 'online', 'discord_lesson': 'online', 'حصه_ديسكورد': 'online', 'حصة_ديسكورد': 'online', 'meet_unterricht': 'online', 'حصه_واتساب': 'online', 'حصة_واتساب': 'online', 'per_whatsapp': 'online', 'الحصه_مش_هتتعمل': 'cancelled', 'الحصة_مش_هتتعمل': 'cancelled', 'lesson_will_not_take_place': 'cancelled', 'stunde_entfällt': 'cancelled', 'الدرس_مش_هيتعمل': 'cancelled', 'no_lesson_this_week': 'cancelled', 'مفيش_درس_الأسبوع_ده': 'cancelled', 'أول_حصه_مجانا': 'exempted', 'أول_حصة_مجانا': 'exempted', 'first_lesson_free': 'exempted', 'erste_stunde_gratis': 'exempted', 'حصه_تعارف_مجانيه': 'exempted', 'حصة_تعارف_مجانية': 'exempted', 'intro_lesson_free': 'exempted', 'كل_حداشر_يوم': 'every_11_days', 'every_eleven_days': 'every_11_days', 'alle_elf_tage': 'every_11_days', 'كل_حداشر_شهر': 'every_11_months', 'every_eleven_months': 'every_11_months', 'alle_elf_monate': 'every_11_months', 'كل_اتناشر_شهر': 'every_12_months', 'every_twelve_months': 'every_12_months', 'alle_zwölf_monate': 'every_12_months', 'كل_أربعين_يوم': 'every_40_days', 'كل_اربعين_يوم': 'every_40_days', 'every_forty_days': 'every_40_days', 'alle_vierzig_tage': 'every_40_days', 'هديه_ماليه': 'income', 'هدية_مالية': 'income', 'cash_gift': 'income', 'geldgeschenk': 'income', 'مكافأه_ماليه': 'income', 'مكافأة_مالية': 'income', 'اشتراك_جيم': 'expense', 'gym_membership': 'expense', 'مصاريف_عربيه': 'expense', 'مصاريف_عربية': 'expense', 'car_expenses': 'expense', 'autokosten': 'expense', /* R54 lessons */
  'مكتملة': 'completed', 'مكتمل': 'completed', 'ملغاة': 'cancelled',
  'ملغية': 'cancelled', 'مجدولة': 'scheduled', 'قيد_التنفيذ': 'in_progress',
  'مدفوع': 'paid', 'مدفوعة': 'paid', 'معلق': 'pending', 'جزئي': 'partial',
  'معفي': 'exempted', 'معفى': 'exempted', 'غير_مدفوع': 'not_paid',
  'مدفوعه': 'paid', 'المدفوع': 'paid', paid_off: 'paid', 'معفاه': 'exempted', 'المعفي': 'exempted', waived: 'exempted', unpaid: 'not_paid', 'غير_مدفوعة': 'not_paid', 'غير_مدفوعه': 'not_paid', 'لم_يدفع': 'not_paid', 'جزئياً': 'partial', 'جزئيه': 'partial', 'ملغاه': 'cancelled', 'الملغاة': 'cancelled', 'اتلغت': 'cancelled', 'مكتمله': 'completed', 'انتهت': 'completed', 'منتهية': 'completed', 'خلصت': 'completed', finished: 'completed', 'غايب': 'absent', 'غايبة': 'absent', 'الغائب': 'absent', 'متاخر': 'late', 'متاخرة': 'late', 'حاضره': 'present', 'حضوريه': 'offline', 'وجها_لوجه': 'offline', in_person: 'offline', onsite: 'offline', face_to_face: 'offline', 'حضور_شخصي': 'offline', 'عن_بعد': 'online', remote: 'online', virtual: 'online', 'اونلاين': 'online', 'مجدوله': 'scheduled', 'جاريه': 'in_progress', 'جارية': 'in_progress', 'نشطه': 'active', 'مؤرشفه': 'archived', 'محذوفه': 'deleted', 'حاضر': 'present', 'حاضرة': 'present', 'غائب': 'absent', 'غائبة': 'absent', 'متأخر': 'late', 'متأخرة': 'late', 'حضور': 'present', 'غياب': 'absent', 'أونلاين': 'online', 'حضوري': 'offline', 'نشط': 'active', 'نشطة': 'active', 'تم_الدفع': 'paid', 'معفية': 'exempted', 'إعفاء': 'exemption', 'اعفاء': 'exemption', 'مقدم': 'advance_payment', canceled: 'cancelled', 'مسددة': 'paid', 'مسدد': 'paid', 'مسدده': 'paid', 'المسددة': 'paid', 'المسدد': 'paid', 'خالصة': 'paid', 'خالص': 'paid', 'خالصه': 'paid', 'سدد': 'paid', 'تم_السداد': 'paid', settled: 'paid', cleared: 'paid', paid_in_full: 'paid', 'غير_مسددة': 'not_paid', 'غير_مسدد': 'not_paid', 'غير_مسدده': 'not_paid', 'مش_مسدد': 'not_paid', unsettled: 'not_paid', 'مجاناً': 'exempted', 'مجانا': 'exempted', 'مجاني': 'exempted', 'مجانية': 'exempted', 'مجانيه': 'exempted', 'بدون_مقابل': 'exempted', 'بلا_مقابل': 'exempted', free: 'exempted', complimentary: 'exempted', 'معفاة': 'exempted', 'بعذر': 'absent', 'معذور': 'absent', 'معذورة': 'absent', 'معذوره': 'absent', 'غياب_بعذر': 'absent', 'غائب_بعذر': 'absent', 'غائبة_بعذر': 'absent', 'غايب_بعذر': 'absent', 'بدون_عذر': 'absent', 'غير_معذور': 'absent', excused: 'absent', unexcused: 'absent', 'اعتذر': 'absent', 'اعتذار': 'absent', 'مكالمة': 'online', 'مكالمه': 'online', 'فيديو': 'online', 'مكالمة_فيديو': 'online', 'زوم': 'online', zoom: 'online', video: 'online', video_call: 'online', 'حضورية': 'offline', 'جزئية': 'partial', 'مؤرشفة': 'archived', 'محذوفة': 'deleted', 'إلغاء': 'cancelled', 'الغاء': 'cancelled', 'ألغيت': 'cancelled', 'الغيت': 'cancelled', 'منجزة': 'completed', 'منجزه': 'completed', 'أنجزت': 'completed', 'انجزت': 'completed', 'دفعها': 'paid', 'دفعت': 'paid', 'مدفوعاً': 'paid', 'مدفوعا': 'paid', 'سددت': 'paid', 'سددها': 'paid', 'paid_up': 'paid', 'لم_يتم_الدفع': 'not_paid', 'بانتظار_الدفع': 'not_paid', 'مستحق': 'not_paid', 'مستحقة': 'not_paid', 'مستحقه': 'not_paid', 'آجل': 'not_paid', 'اجل': 'not_paid', 'بالآجل': 'not_paid', 'نصف_مدفوع': 'partial', 'مدفوع_جزئياً': 'partial', 'مدفوع_جزئيا': 'partial', 'دفع_جزئي': 'partial', 'half_paid': 'partial', 'partly_paid': 'partial', 'عربون': 'advance_payment', 'دفعة_مقدمة': 'advance_payment', 'دفعه_مقدمه': 'advance_payment', 'مقدماً': 'advance_payment', 'مقدما': 'advance_payment', 'deposit': 'advance_payment', 'حضر': 'present', 'حضرت': 'present', 'موجود': 'present', 'موجودة': 'present', 'موجوده': 'present', 'غاب': 'absent', 'غابت': 'absent', 'لم_يحضر': 'absent', 'لم_تحضر': 'absent', 'غير_حاضر': 'absent', 'مش_حاضر': 'absent', 'ما_حضرش': 'absent', 'محضرش': 'absent', 'no_show': 'absent', 'تأخر': 'late', 'تاخر': 'late', 'تأخرت': 'late', 'وصل_متأخر': 'late', 'حاضر_متأخر': 'late', 'اون_لاين': 'online', 'أون_لاين': 'online', 'إنترنت': 'online', 'انترنت': 'online', 'internet': 'online', 'بالزوم': 'online', 'google_meet': 'online', 'جوجل_ميت': 'online', 'وجهاً_لوجه': 'offline', 'بالحضور': 'offline', 'شخصياً': 'offline', 'شخصيا': 'offline', 'حضور_فعلي': 'offline', 'اكتملت': 'completed', 'اكتمل': 'completed', 'تمت_الحصة': 'completed', 'خلصت_الحصة': 'completed', 'done': 'completed', 'ended': 'completed', 'تم_الإلغاء': 'cancelled', 'تم_الالغاء': 'cancelled', 'ألغيت_الحصة': 'cancelled', 'الغيت_الحصة': 'cancelled', 'اتحذفت': 'deleted', 'انحذفت': 'deleted', 'حذفت': 'deleted', 'أرشفت': 'archived', 'ارشفت': 'archived', 'في_الأرشيف': 'archived', 'قادمة': 'scheduled', 'قادمه': 'scheduled', 'مقررة': 'scheduled', 'مقرره': 'scheduled', 'upcoming': 'scheduled', 'قيد_التحصيل': 'pending', 'بانتظار': 'pending', 'بدأت': 'in_progress', 'بدات': 'in_progress', 'شغالة': 'in_progress', 'شغاله': 'in_progress', 'started': 'in_progress', 'ongoing': 'in_progress', 'كل_حصة': 'per_lesson', 'بالجلسة': 'per_lesson', 'شهرياً': 'monthly', 'شهريا': 'monthly', 'أسبوعياً': 'weekly', 'اسبوعيا': 'weekly', 'سنوياً': 'yearly', 'يومياً': 'daily', 'تم_التحصيل': 'paid', 'محصلة': 'paid', 'محصل': 'paid', 'قبضت': 'paid', 'تم_القبض': 'paid', 'مدفوع_بالكامل': 'paid', 'دفع_بالكامل': 'paid', 'سدد_بالكامل': 'paid', 'تم_استلام_المبلغ': 'paid', 'المدفوعة': 'paid', 'fully_paid': 'paid', 'payment_received': 'paid', 'prepaid': 'paid', 'مدفوع_مقدماً': 'paid', 'مش_دافع': 'not_paid', 'ما_دفعش': 'not_paid', 'مادفعش': 'not_paid', 'لم_يسدد': 'not_paid', 'ما_سددش': 'not_paid', 'مديون': 'not_paid', 'مديونة': 'not_paid', 'عليه_فلوس': 'not_paid', 'مش_مدفوعة': 'not_paid', 'متأخر_في_الدفع': 'not_paid', 'outstanding': 'not_paid', 'overdue': 'not_paid', 'معفيه': 'exempted', 'إعفاء_كامل': 'exempted', 'اعفاء_كامل': 'exempted', 'خصم_كامل': 'exempted', 'free_of_charge': 'exempted', 'no_charge': 'exempted', 'بدون_فلوس': 'exempted', 'من_غير_فلوس': 'exempted', 'على_حسابي': 'exempted', 'دفع_جزء': 'partial', 'جزء_مدفوع': 'partial', 'دفعة_جزئية': 'partial', 'سدد_جزء': 'partial', 'نص_المبلغ': 'partial', 'part_paid': 'partial', 'partially': 'partial', 'دفعة_أولى': 'advance_payment', 'دفعة_اولى': 'advance_payment', 'قسط_مقدم': 'advance_payment', 'مقدم_الحجز': 'advance_payment', 'رصيد_مقدم': 'advance_payment', 'تحت_الحساب': 'advance_payment', 'advance': 'advance_payment', 'دخل_الحصة': 'present', 'دخلت': 'present', 'انضم': 'present', 'انضمت': 'present', 'حضر_الحصة': 'present', 'joined': 'present', 'attended': 'present', 'ماجاش': 'absent', 'ما_جاش': 'absent', 'مجاش': 'absent', 'ما_حضرتش': 'absent', 'تغيب': 'absent', 'تغيبت': 'absent', 'متغيب': 'absent', 'متغيبة': 'absent', 'فاتته_الحصة': 'absent', 'فاتتها_الحصة': 'absent', 'مريض': 'absent', 'مريضة': 'absent', 'عيان': 'absent', 'عيانة': 'absent', 'sick': 'absent', 'جه_متأخر': 'late', 'جت_متأخرة': 'late', 'دخل_متأخر': 'late', 'دخلت_متأخرة': 'late', 'arrived_late': 'late', 'على_الزوم': 'online', 'عن_طريق_الزوم': 'online', 'عبر_الإنترنت': 'online', 'teams': 'online', 'microsoft_teams': 'online', 'تيمز': 'online', 'skype': 'online', 'سكايب': 'online', 'مكالمة_صوتية': 'online', 'هاتفي': 'online', 'في_السنتر': 'offline', 'بالسنتر': 'offline', 'سنتر': 'offline', 'حضور_في_السنتر': 'offline', 'in_centre': 'offline', 'لغيت': 'cancelled', 'لغيتها': 'cancelled', 'ألغيتها': 'cancelled', 'اتكنسلت': 'cancelled', 'كنسلت': 'cancelled', 'ملغيه': 'cancelled', 'الملغية': 'cancelled', 'تم_إلغاؤها': 'cancelled', 'تم_الغاؤها': 'cancelled', 'اتلغت_الحصة': 'cancelled', 'خلصنا': 'completed', 'خلصنا_الحصة': 'completed', 'الحصة_خلصت': 'completed', 'منتهيه': 'completed', 'المنتهية': 'completed', 'taught': 'completed', 'محجوزة': 'scheduled', 'محددة': 'scheduled', 'مخططة': 'scheduled', 'booked': 'scheduled', 'planned': 'scheduled', 'بدأنا': 'in_progress', 'شغالين': 'in_progress', 'في_الحصة': 'in_progress', 'live': 'in_progress', 'جاري': 'in_progress', 'إيرادات': 'income', 'مدخول': 'income', 'مقبوضات': 'income', 'إيداع': 'income', 'ايداع': 'income', 'راتب': 'income', 'مرتب': 'income', 'نفقات': 'expense', 'سحب': 'expense', 'withdrawal': 'expense', 'حوالة': 'transfer', 'تحويل_بنكي': 'transfer', 'ربع_سنوي': 'quarterly', 'نصف_سنوي': 'semiannual', 'half_yearly': 'semiannual', 'كل_أسبوعين': 'biweekly', 'كل_اسبوعين': 'biweekly', 'كل_شهرين': 'every_2_months', 'مرتين_شهريا': 'semimonthly', 'مرتين_في_الشهر': 'semimonthly', 'twice_monthly': 'semimonthly', 'المسدده': 'paid', 'الملغاه': 'cancelled', 'غائبه': 'absent', 'متأخره': 'late', 'مكالمه_فيديو': 'online', 'غائبه_بعذر': 'absent', 'تمت_الحصه': 'completed', 'خلصت_الحصه': 'completed', 'ألغيت_الحصه': 'cancelled', 'الغيت_الحصه': 'cancelled', 'كل_حصه': 'per_lesson', 'بالجلسه': 'per_lesson', 'باقه': 'package', 'محفظه': 'wallet', 'تسويه': 'adjustment', 'أسبوعيا': 'weekly', 'سنويا': 'yearly', 'يوميا': 'daily', 'محصله': 'paid', 'المدفوعه': 'paid', 'مدفوع_مقدما': 'paid', 'مديونه': 'not_paid', 'مش_مدفوعه': 'not_paid', 'علي_حسابي': 'exempted', 'دفعه_جزئيه': 'partial', 'دفعه_أولي': 'advance_payment', 'دفعه_اولي': 'advance_payment', 'دخل_الحصه': 'present', 'حضر_الحصه': 'present', 'متغيبه': 'absent', 'فاتته_الحصه': 'absent', 'فاتتها_الحصه': 'absent', 'مريضه': 'absent', 'عيانه': 'absent', 'جت_متأخره': 'late', 'دخلت_متأخره': 'late', 'علي_الزوم': 'online', 'مكالمه_صوتيه': 'online', 'الملغيه': 'cancelled', 'اتلغت_الحصه': 'cancelled', 'خلصنا_الحصه': 'completed', 'الحصه_خلصت': 'completed', 'المنتهيه': 'completed', 'محجوزه': 'scheduled', 'محدده': 'scheduled', 'مخططه': 'scheduled', 'في_الحصه': 'in_progress', 'حواله': 'transfer', 'جزئيا': 'partial', 'غايبه': 'absent', 'متاخره': 'late', 'bezahlt': 'paid', 'vorausbezahlt': 'paid', 'unbezahlt': 'not_paid', 'nicht_bezahlt': 'not_paid', 'offen': 'not_paid', 'fällig': 'not_paid', 'faellig': 'not_paid', 'befreit': 'exempted', 'kostenlos': 'exempted', 'gratis': 'exempted', 'teilzahlung': 'partial', 'teilweise_bezahlt': 'partial', 'anzahlung': 'advance_payment', 'abgesagt': 'cancelled', 'ausgefallen': 'cancelled', 'stattgefunden': 'completed', 'abgeschlossen': 'completed', 'geplant': 'scheduled', 'anwesend': 'present', 'abwesend': 'absent', 'krank': 'absent', 'entschuldigt': 'absent', 'verspätet': 'late', 'präsenz': 'offline', 'praesenz': 'offline', 'المكتمله': 'completed', 'الحاضر': 'present', 'الحاضره': 'present', 'الغائبه': 'absent', 'المتأخر': 'late', 'المعلق': 'pending', 'المؤرشف': 'archived', 'المحذوف': 'deleted', 'النشط': 'active', 'المجدوله': 'scheduled', 'الجاريه': 'in_progress', 'الجزئي': 'partial', 'مدفوعين': 'paid', 'مسددين': 'paid', 'حاضرين': 'present', 'غائبين': 'absent', 'مكتملين': 'completed', 'ملغيين': 'cancelled', 'معفيين': 'exempted', 'متأخرين': 'late', 'استلمت': 'paid', 'وصلني': 'paid', 'تم_الاستلام': 'paid', 'وصل_المبلغ': 'paid', 'دفع_كامل': 'paid', 'سداد_كامل': 'paid', 'تم_الدفع_بنجاح': 'paid', 'خدت_الفلوس': 'paid', 'لسه_ما_دفعش': 'not_paid', 'لسا_مدفعش': 'not_paid', 'باقي_عليه': 'not_paid', 'عليه_مبلغ': 'not_paid', 'دفع_النص': 'partial', 'دفعت_النص': 'partial', 'دفع_نصف_المبلغ': 'partial', 'مجامله': 'exempted', 'دخل': 'income', 'إيراد': 'income', 'ايراد': 'income', 'أرباح': 'income', 'ارباح': 'income', 'einnahmen': 'income', 'einnahme': 'income', 'مصروف': 'expense', 'مصروفات': 'expense', 'مصاريف': 'expense', 'خساره': 'expense', 'ausgaben': 'expense', 'ausgabe': 'expense', 'تحويل': 'transfer', 'überweisung': 'transfer', 'ueberweisung': 'transfer', 'نقدي': 'cash', 'كاش': 'cash', 'bar': 'cash', 'بنك': 'bank', 'سنوي': 'yearly', 'يومي': 'daily', 'كل_شهر': 'monthly', 'كل_أسبوع': 'weekly', 'كل_اسبوع': 'weekly', 'كل_يوم': 'daily', 'كل_سنه': 'yearly', 'نصف_شهري': 'semimonthly', 'fortnightly': 'biweekly', 'every_two_weeks': 'biweekly', 'täglich': 'daily', 'wöchentlich': 'weekly', 'monatlich': 'monthly', 'jährlich': 'yearly', 'vierteljährlich': 'quarterly', 'halbjährlich': 'semiannual', 'مؤجله': 'scheduled', 'مؤجل': 'scheduled', 'المؤجله': 'scheduled', 'اتأجلت': 'scheduled', 'تأجيل': 'scheduled', postponed: 'scheduled', rescheduled: 'scheduled', deferred: 'scheduled', verschoben: 'scheduled', verlegt: 'scheduled', held: 'completed', conducted: 'completed', delivered: 'completed', gehalten: 'completed', 'durchgeführt': 'completed', paid_in_cash: 'paid', cash_paid: 'paid', received: 'paid', collected: 'paid', settled_up: 'paid', erhalten: 'paid', eingegangen: 'paid', partially_paid: 'partial', comped: 'exempted', in_arrears: 'not_paid', balance_due: 'not_paid', amount_due: 'not_paid', 'überfällig': 'not_paid', ueberfaellig: 'not_paid', ausstehend: 'not_paid', payment_pending: 'pending', tardy: 'late', on_time: 'present', 'pünktlich': 'present', puenktlich: 'present', absentee: 'absent', unentschuldigt: 'absent', fehlend: 'absent', distance_learning: 'online', e_learning: 'online', webinar: 'online', on_campus: 'offline', at_center: 'offline', at_centre: 'offline', classroom: 'offline', 'في_الفصل': 'offline', 'بالمدرسه': 'offline', salary: 'income', bonus: 'income', 'مكافأه': 'income', 'استرداد': 'income', rent: 'expense', 'إيجار': 'expense', 'ايجار': 'expense', 'فواتير': 'expense', 'مواصلات': 'expense', every_month: 'monthly', every_week: 'weekly', every_day: 'daily', every_year: 'yearly', alle_zwei_wochen: 'biweekly', zweimal_monatlich: 'semimonthly', '14_tägig': 'biweekly', 'كل_يومين': 'every_2_days', 'مرتين_في_الأسبوع': 'twice_weekly', 'مرتين_في_الاسبوع': 'twice_weekly', 'مرتين_أسبوعيا': 'twice_weekly', 'مرتين_اسبوعيا': 'twice_weekly', twice_a_week: 'twice_weekly', cancelled_by_student: 'cancelled', cancelled_by_teacher: 'cancelled', cancelled_by_parent: 'cancelled', canceled_by_student: 'cancelled', canceled_by_teacher: 'cancelled', canceled_by_parent: 'cancelled', in_session: 'in_progress', left_early: 'present', 'مشي_بدري': 'present', 'حضر_نص_الحصه': 'present', partial_attendance: 'present', refunded: 'not_paid', void: 'not_paid', voided: 'not_paid', 'تم_الاسترداد': 'not_paid', charged: 'not_paid', invoiced: 'not_paid', billed: 'not_paid', to_be_paid: 'not_paid', yet_to_pay: 'not_paid', pay_later: 'not_paid', 'لسه_هيدفع': 'not_paid', 'هيدفع_بعدين': 'not_paid', waived_fee: 'exempted', fee_waived: 'exempted', on_hold: 'pending', paused: 'pending', frozen: 'pending', 'معلقه': 'pending', 'موقوفه': 'pending', 'مجمده': 'pending', every_2_weeks: 'biweekly', every_other_week: 'biweekly', alle_2_wochen: 'biweekly', every_fortnight: 'biweekly', every_other_month: 'every_2_months', semi_annual: 'semiannual', 'كل_نصف_سنه': 'semiannual', 'كل_ربع_سنه': 'quarterly', jeden_monat: 'monthly', jede_woche: 'weekly', jeden_tag: 'daily', jedes_jahr: 'yearly', '3_times_a_week': 'thrice_weekly', three_times_a_week: 'thrice_weekly', 'ثلاث_مرات_أسبوعيا': 'thrice_weekly', 'ثلاث_مرات_اسبوعيا': 'thrice_weekly', 'كل_٣_أيام': 'every_3_days', 'كل_3_أيام': 'every_3_days', 'كل_٣_ايام': 'every_3_days', 'كل_3_ايام': 'every_3_days', 'كل_ثلاثه_أيام': 'every_3_days', 'كل_ثلاثه_ايام': 'every_3_days', gift: 'income', 'هديه': 'income', commission: 'income', 'عموله': 'income', taxes: 'expense', 'ضرائب': 'expense', insurance: 'expense', 'تأمين': 'expense', subscription: 'expense', 'اشتراك': 'expense', utilities: 'expense', 'مرافق': 'expense', 'كهرباء': 'expense', food: 'expense', 'طعام': 'expense', health: 'expense', 'علاج': 'expense', shopping: 'expense', 'تسوق': 'expense', travel: 'expense', 'سفر': 'expense', fees: 'expense', 'رسوم': 'expense', penalty: 'expense', 'غرامه': 'expense', donation: 'expense', 'تبرع': 'expense', fully_settled: 'paid', all_paid: 'paid', payment_complete: 'paid', payment_completed: 'paid', balance_cleared: 'paid', zero_balance: 'paid', no_balance_due: 'paid', nothing_due: 'paid', 'تمت_التسويه': 'paid', 'اتسددت': 'paid', 'اتسدد': 'paid', 'خلص_اللي_عليه': 'paid', 'خلصت_اللي_عليها': 'paid', 'مفيش_عليه_حاجه': 'paid', 'مفيش_عليها_حاجه': 'paid', overpaid: 'paid', 'دفع_زياده': 'paid', 'دفعت_زياده': 'paid', awaiting_payment: 'not_paid', pending_payment: 'not_paid', due_now: 'not_paid', will_pay: 'not_paid', promised_to_pay: 'not_paid', 'وعد_يدفع': 'not_paid', 'وعدت_تدفع': 'not_paid', 'لسه_عليه': 'not_paid', 'لسه_عليها': 'not_paid', 'متبقي_عليه': 'not_paid', 'متبقي_عليها': 'not_paid', refunded_to_parent: 'not_paid', partly_settled: 'partial', 'دفع_جزء_من_المبلغ': 'partial', 'دفعت_جزء_من_المبلغ': 'partial', 'سدد_نصها': 'partial', 'سددت_نصها': 'partial', partially_refunded: 'partial', scholarship: 'exempted', 'منحه': 'exempted', 'منحه_كامله': 'exempted', on_the_house: 'exempted', 'ضيافه': 'exempted', courtesy: 'exempted', called_off: 'cancelled', no_lesson: 'cancelled', 'مفيش_حصه': 'cancelled', 'ما_فيش_حصه': 'cancelled', lesson_done: 'completed', wrapped_up: 'completed', 'تمت_الحصه_بنجاح': 'completed', to_be_held: 'scheduled', 'لسه_هتتاخد': 'scheduled', 'لسه_هيتاخد': 'scheduled', came_late: 'late', 'وصلت_متأخره': 'late', 'وصلت_متاخره': 'late', excused_absence: 'absent', 'غياب_مبرر': 'absent', 'من_البيت': 'online', in_the_classroom: 'offline', cashback: 'income', groceries: 'expense', transportation: 'expense', medical: 'expense', education: 'expense', clothing: 'expense', entertainment: 'expense', charity: 'expense', loan_repayment: 'expense', 'زكاه': 'expense', 'صدقه': 'expense', 'بقاله': 'expense', 'أدويه': 'expense', 'ادويه': 'expense', 'ملابس': 'expense', 'ترفيه': 'expense', 'قسط': 'expense', 'مصاريف_مدرسه': 'expense', twice_a_month: 'semimonthly', once_a_week: 'weekly', once_a_month: 'monthly', 'مره_في_الأسبوع': 'weekly', 'مره_في_الاسبوع': 'weekly', 'مره_في_الشهر': 'monthly', einmal_pro_woche: 'weekly', einmal_im_monat: 'monthly', zweimal_im_monat: 'semimonthly', every_quarter: 'quarterly', twice_a_year: 'semiannual', 'مرتين_في_السنه': 'semiannual', 'تم_الدفع_بالكامل': 'paid', beglichen: 'paid', ausgeglichen: 'paid', unpaid_balance: 'not_paid', still_owes: 'not_paid', 'لسه_مدفعش': 'not_paid', noch_offen: 'not_paid', paid_half: 'partial', 'دفع_النصف': 'partial', 'fällt_aus': 'cancelled', faellt_aus: 'cancelled', fertig: 'completed', 'الجايه': 'scheduled', bevorstehend: 'scheduled', arrived_on_time: 'present', 'حضر_في_معاده': 'present', via_zoom: 'online', per_zoom: 'online', 'علي_زووم': 'online', vor_ort: 'offline', alle_zwei_monate: 'every_2_months', semi_monthly: 'semimonthly', once_a_year: 'yearly', einmal_pro_jahr: 'yearly', '4_times_a_month': 'four_times_monthly', four_times_a_month: 'four_times_monthly', 'أربع_مرات_في_الشهر': 'four_times_monthly', 'اربع_مرات_في_الشهر': 'four_times_monthly', interest: 'income', 'فوائد': 'income', dividend: 'income', pension: 'income', 'معاش': 'income', mortgage: 'expense', 'بنزين': 'expense', fuel: 'expense', parking: 'expense', 'صيانه': 'expense', maintenance: 'expense', 'حضانه': 'expense', childcare: 'expense', 'فاتوره': 'expense', bill: 'expense', 'كهربا': 'expense', 'مياه': 'expense', 'غاز': 'expense', 'تم_تحويل_المبلغ': 'paid', 'حول_المبلغ': 'paid', 'المبلغ_وصل': 'paid', 'استلمت_المبلغ': 'paid', cash_received: 'paid', money_received: 'paid', transfer_received: 'paid', 'لم_يتم_السداد': 'not_paid', payment_outstanding: 'not_paid', balance_outstanding: 'not_paid', still_to_pay: 'not_paid', offener_betrag: 'not_paid', noch_zu_zahlen: 'not_paid', 'غير_مسدد_بعد': 'not_paid', 'دفع_جزء_وباقي_جزء': 'partial', partial_payment_made: 'partial', paid_part: 'partial', 'معفي_من_الدفع': 'exempted', 'لا_يوجد_مبلغ_مستحق': 'exempted', no_fee: 'exempted', fee_exempt: 'exempted', 'gebührenfrei': 'exempted', 'الحصه_اتلغت': 'cancelled', lesson_cancelled: 'cancelled', session_cancelled: 'cancelled', wurde_abgesagt: 'cancelled', findet_nicht_statt: 'cancelled', lesson_finished: 'completed', session_completed: 'completed', 'انتهت_الحصه': 'completed', 'الحصه_انتهت': 'completed', lesson_scheduled: 'scheduled', 'الحصه_الجايه': 'scheduled', steht_an: 'scheduled', was_present: 'present', 'كان_حاضر': 'present', 'حضرت_الحصه': 'present', 'تأخرت_عن_الحصه': 'late', late_arrival: 'late', 'kam_zu_spät': 'late', 'كان_غائب': 'absent', 'لم_يحضر_الحصه': 'absent', was_absent: 'absent', nicht_erschienen: 'absent', online_via_zoom: 'online', zoom_lesson: 'online', 'حصه_أونلاين': 'online', per_video: 'online', 'über_zoom': 'online', via_meet: 'online', 'حصه_حضوريه': 'offline', in_person_lesson: 'offline', offline_lesson: 'offline', im_klassenzimmer: 'offline', 'في_المدرسه': 'offline', every_other_day: 'every_2_days', alle_zwei_tage: 'every_2_days', every_two_months: 'every_2_months', '3_times_a_month': 'three_times_monthly', three_times_a_month: 'three_times_monthly', every_half_year: 'semiannual', semi_annually: 'semiannual', alle_zwei_jahre: 'every_2_years', 'كل_سنتين': 'every_2_years', once_every_two_years: 'every_2_years', alle_drei_wochen: 'every_3_weeks', dreimal_pro_woche: 'thrice_weekly', every_six_months: 'every_6_months', 'عائد': 'income', rental_income: 'income', salary_payment: 'income', 'مرتب_شهري': 'income', supermarket: 'expense', 'سوبر_ماركت': 'expense', restaurant: 'expense', 'مطعم': 'expense', coffee: 'expense', 'قهوه': 'expense', taxi: 'expense', 'تاكسي': 'expense', pharmacy: 'expense', 'صيدليه': 'expense', doctor: 'expense', 'دكتور': 'expense', hospital: 'expense', 'مستشفي': 'expense', internet_bill: 'expense', 'اشتراك_إنترنت': 'expense', mobile_recharge: 'expense', 'شحن_موبايل': 'expense', books: 'expense', 'كتب': 'expense', printing: 'expense', 'طباعه': 'expense', car_repair: 'expense', 'تصليح_العربيه': 'expense', rent_payment: 'expense', 'دفع_الإيجار': 'expense', 'هدايا': 'expense', gifts: 'expense', 'تم_دفع_المبلغ': 'paid', 'دفع_المبلغ_كامل': 'paid', paid_the_amount: 'paid', payment_done: 'paid', 'تم_تحويل_الفلوس': 'paid', 'وصل_التحويل': 'paid', 'überwiesen': 'paid', zahlung_erhalten: 'paid', 'المبلغ_لم_يصل': 'not_paid', 'لسه_ما_وصلش': 'not_paid', not_received_yet: 'not_paid', zahlung_ausstehend: 'not_paid', rechnung_offen: 'not_paid', 'دفع_جزء_من_الفلوس': 'partial', 'جزء_اتدفع': 'partial', half_payment: 'partial', teilbetrag_bezahlt: 'partial', 'من_غير_ما_يدفع': 'exempted', kostenfrei: 'exempted', 'ohne_gebühr': 'exempted', fee_free: 'exempted', 'تم_إلغاء_الحصه': 'cancelled', lesson_was_cancelled: 'cancelled', 'stunde_fällt_aus': 'cancelled', 'الحصه_تمت': 'completed', lesson_over: 'completed', stunde_beendet: 'completed', 'الحصه_القادمه': 'scheduled', upcoming_lesson: 'scheduled', 'nächste_stunde': 'scheduled', 'حضر_في_الوقت': 'present', was_there: 'present', war_da: 'present', 'جاء_متأخر': 'late', 'verspätet_gekommen': 'late', 'ما_حضرش_الحصه': 'absent', did_not_attend: 'absent', nicht_da: 'absent', fehlte: 'absent', 'عن_طريق_الإنترنت': 'online', via_internet: 'online', online_lesson: 'online', im_online_unterricht: 'online', face_to_face_lesson: 'offline', 'حضور_في_المدرسه': 'offline', every_ten_days: 'every_10_days', alle_zehn_tage: 'every_10_days', 'كل_عشره_أيام': 'every_10_days', 'كل_عشره_ايام': 'every_10_days', 'alle_fünf_wochen': 'every_5_weeks', once_every_three_months: 'every_3_months', 'كل_ثلاثه_شهور': 'every_3_months', four_times_a_week: 'four_times_weekly', 'أربع_مرات_أسبوعيا': 'four_times_weekly', 'اربع_مرات_اسبوعيا': 'four_times_weekly', viermal_pro_woche: 'four_times_weekly', every_eighteen_months: 'every_18_months', alle_sechs_monate: 'every_6_months', freelance_income: 'income', 'دخل_إضافي': 'income', 'بيع': 'income', sales: 'income', bus_fare: 'expense', haircut: 'expense', 'حلاقه': 'expense', gym: 'expense', 'جيم': 'expense', petrol: 'expense', school_fees: 'expense', 'مصاريف_المدرسه': 'expense', water_bill: 'expense', 'فاتوره_المياه': 'expense', electricity: 'expense', 'سدد_المبلغ_بالكامل': 'paid', 'خلص_الحساب': 'paid', 'حسابه_خالص': 'paid', paid_the_full_amount: 'paid', fully_paid_up: 'paid', alles_bezahlt: 'paid', betrag_beglichen: 'paid', 'الفلوس_وصلت': 'paid', 'استلمت_الفلوس': 'paid', 'سدد_اللي_عليه': 'paid', 'دفع_اللي_عليه_كله': 'paid', 'ما_عليهوش_حاجه': 'paid', 'رصيده_صفر': 'paid', 'تمت_المحاسبه': 'paid', 'لسه_عليه_فلوس': 'not_paid', 'لسه_مديون': 'not_paid', 'في_ذمته': 'not_paid', outstanding_amount: 'not_paid', betrag_offen: 'not_paid', 'لم_يسدد_بعد': 'not_paid', 'ما_دفعش_لسه': 'not_paid', 'الفلوس_ما_وصلتش': 'not_paid', 'التحويل_ما_وصلش': 'not_paid', waiting_for_payment: 'not_paid', 'في_انتظار_التحويل': 'not_paid', 'سدد_نصف_المبلغ': 'partial', paid_half_the_amount: 'partial', paid_partly: 'partial', 'جزء_من_المبلغ_اتدفع': 'partial', 'دفع_العربون': 'advance_payment', deposit_paid: 'advance_payment', anzahlung_geleistet: 'advance_payment', 'مجاني_تماما': 'exempted', completely_free: 'exempted', lesson_cancelled_today: 'cancelled', stunde_abgesagt: 'cancelled', 'اتأجلت_الحصه': 'scheduled', 'تأجيل_الحصه': 'scheduled', lesson_postponed: 'scheduled', 'الحصه_اتأجلت_لبكره': 'scheduled', stunde_vorbei: 'completed', 'حصه_مجدوله': 'scheduled', 'معاد_الحصه_الجايه': 'scheduled', lesson_booked: 'scheduled', terminiert: 'scheduled', gebucht: 'scheduled', 'حصه_محجوزه': 'scheduled', present_today: 'present', 'تأخر_عن_الحصه': 'late', 'zu_spät': 'late', 'غاب_عن_الحصه': 'absent', absent_today: 'absent', 'مش_موجود': 'absent', remote_lesson: 'online', virtuell: 'online', 'علي_زوم': 'online', semiannually: 'semiannual', twice_yearly: 'semiannual', annually: 'yearly', 'ثلاث_مرات_شهريا': 'three_times_monthly', 'ثلاث_مرات_في_الشهر': 'three_times_monthly', dreimal_im_monat: 'three_times_monthly', rent_income: 'income', 'إيجار_وارد': 'income', 'ايجار_وارد': 'income', refund_received: 'income', 'هديه_وارده': 'income', transport: 'expense', uber: 'expense', 'أوبر': 'expense', medicine: 'expense', 'دواء': 'expense', 'طبيب': 'expense', clothes: 'expense', shoes: 'expense', 'حذاء': 'expense', 'فاتوره_النت': 'expense', phone_bill: 'expense', 'فاتوره_الموبايل': 'expense', stationery: 'expense', 'أدوات_مكتبيه': 'expense', zakat: 'expense', 'سداد_قرض': 'expense', tuition: 'expense', 'مصروفات_دراسيه': 'expense', 'خلصت_حسابها': 'paid', 'حسابها_خلص': 'paid', 'خلص_حسابه': 'paid', paid_in_full_today: 'paid', rechnung_bezahlt: 'paid', 'تم_إرسال_المبلغ': 'paid', 'وصلني_التحويل': 'paid', 'سددت_حسابها': 'paid', 'لسه_ما_سددش': 'not_paid', 'لسه_ما_سددتش': 'not_paid', 'مبلغ_مستحق': 'not_paid', 'الدفع_لم_يصل': 'not_paid', 'دفع_نص': 'partial', 'سددت_نص': 'partial', paid_a_portion: 'partial', 'الحصه_فاتت': 'completed', 'حاضر_النهارده': 'present', 'حاضره_النهارده': 'present', nicht_anwesend: 'absent', online_class: 'online', 'وجه_لوجه': 'offline', 'أسبوع_وأسبوع_لا': 'biweekly', 'كل_أسبوعين_مره': 'biweekly', zweimal_wöchentlich: 'twice_weekly', '٣_مرات_أسبوعيا': 'thrice_weekly', dreimal_wöchentlich: 'thrice_weekly', 'كل_ست_شهور': 'semiannual', 'راتب_وارد': 'income', gehalt: 'income', 'prämie': 'income', 'فوايد_بنك': 'income', zinsen: 'income', lebensmittel: 'expense', electricity_bill: 'expense', 'فاتوره_الكهربا': 'expense', stromrechnung: 'expense', 'فاتوره_الميه': 'expense', wasserrechnung: 'expense', miete: 'expense', benzin: 'expense', doctor_visit: 'expense', arzt: 'expense', apotheke: 'expense', schulgeld: 'expense', tax: 'expense', 'ضرايب': 'expense', steuer: 'expense', versicherung: 'expense', spende: 'expense', repair: 'expense', 'تصليح': 'expense', reparatur: 'expense', friseur: 'expense', 'حولت_الفلوس': 'paid', 'دفعت_كله': 'paid', 'خلاص_دفعت': 'paid', bezahlt_worden: 'paid', geld_erhalten: 'paid', all_paid_up: 'paid', 'أنهت_الدفع': 'paid', 'انهت_الدفع': 'paid', 'لسه_مديونه': 'not_paid', 'عليها_فلوس': 'not_paid', 'المبلغ_لسه_ما_وصلش': 'not_paid', 'ما_وصلش_الدفع': 'not_paid', 'لسه_عليها_حساب': 'not_paid', 'لم_يتم_الدفع_بعد': 'not_paid', 'دفعت_شويه': 'partial', 'جزء_من_المبلغ': 'partial', paid_some: 'partial', 'كانت_موجوده_النهارده': 'present', anwesend_gewesen: 'present', 'ما_جاتش': 'absent', 'غابت_النهارده': 'absent', 'präsenzunterricht': 'offline', stunde_gehalten: 'completed', 'يوم_ويوم_لا': 'every_2_days', jeden_zweiten_tag: 'every_2_days', every_two_days: 'every_2_days', 'كل_تلات_أيام': 'every_3_days', 'كل_تلات_ايام': 'every_3_days', 'نص_سنوي': 'semiannual', provision: 'income', gewinn: 'income', mieteinnahme: 'income', verkauf: 'income', geschenk: 'income', fahrtkosten: 'expense', 'أكل': 'expense', essen: 'expense', kleidung: 'expense', 'موبايل': 'expense', handy: 'expense', 'bücher': 'expense', abo: 'expense', fitnessstudio: 'expense', 'zahlung_eingegangen': 'paid', 'betrag_erhalten': 'paid', 'paid_completely': 'paid', 'vollständig_bezahlt': 'paid', 'اتحصل_المبلغ': 'paid', 'حولت_المبلغ_كامل': 'paid', 'دفعت_الحساب_كله': 'paid', 'لسه_ما_دفعتش': 'not_paid', 'ما_سددتش': 'not_paid', 'لم_تسدد_بعد': 'not_paid', 'offene_rechnung': 'not_paid', 'owes_money': 'not_paid', 'الدفع_متأخر': 'not_paid', 'لسه_الحساب_مفتوح': 'not_paid', 'دفعت_جزء': 'partial', 'سددت_جزء': 'partial', 'partial_payment': 'partial', 'سداد_جزئي': 'partial', 'دفعت_شويه_من_الحساب': 'partial', 'جات_النهارده': 'present', 'كانت_حاضره': 'present', 'war_anwesend': 'present', 'attended_today': 'present', 'showed_up': 'present', 'غايبه_النهارده': 'absent', 'مش_موجوده_النهارده': 'absent', 'war_nicht_da': 'absent', 'failed_to_attend': 'absent', 'fernunterricht': 'online', 'online_unterricht': 'online', 'في_المركز': 'offline', 'stunde_stattgefunden': 'completed', 'unterricht_gehalten': 'completed', 'lesson_held': 'completed', 'الحصه_اتعملت': 'completed', 'تم_عقد_الحصه': 'completed', 'lesson_called_off': 'cancelled', 'كل_أربع_أيام': 'every_4_days', 'كل_اربع_ايام': 'every_4_days', 'alle_drei_tage': 'every_3_days', 'every_three_days': 'every_3_days', 'كل_خمس_أيام': 'every_5_days', 'كل_خمس_ايام': 'every_5_days', 'alle_fünf_tage': 'every_5_days', 'every_five_days': 'every_5_days', 'zweimal_pro_woche': 'twice_weekly', 'كل_تلات_شهور': 'quarterly', 'كل_نص_شهر': 'semimonthly', 'zuschuss': 'income', 'دعم': 'income', 'rückerstattung': 'income', 'dividende': 'income', 'أرباح_أسهم': 'income', 'nebeneinkommen': 'income', 'honorar': 'income', 'أتعاب': 'income', 'fahrkarte': 'expense', 'kaffee': 'expense', 'gasrechnung': 'expense', 'فاتوره_الغاز': 'expense', 'wartung': 'expense', 'büromaterial': 'expense', 'druckkosten': 'expense', 'werbung': 'expense', 'إعلانات': 'expense', 'تسويق': 'expense', 'marketing': 'expense', 'وقود': 'expense', 'reise': 'expense', 'فندق': 'expense', 'hotel': 'expense', 'betrag_überwiesen': 'paid', 'amount_received': 'paid', 'سددت_الحساب': 'paid', 'حسابها_اتسدد': 'paid', 'money_transferred': 'paid', 'الفلوس_اتحولت': 'paid', 'ausstehende_zahlung': 'not_paid', 'الفاتوره_مفتوحه': 'not_paid', 'لسه_الفاتوره_مفتوحه': 'not_paid', 'offener_posten': 'not_paid', 'balance_still_owed': 'not_paid', 'دفعت_نص_الحساب': 'partial', 'سددت_نصف_الحساب': 'partial', 'half_of_it_paid': 'partial', 'دفعت_ربع_المبلغ': 'partial', 'حضرت_النهارده': 'present', 'وصلت_الحصه': 'present', 'sie_war_da': 'present', 'she_attended': 'present', 'ما_جاتش_النهارده': 'absent', 'did_not_show_up': 'absent', 'هي_ما_جاتش': 'absent', 'zoom_unterricht': 'online', 'video_lesson': 'online', 'حصه_فيديو': 'online', 'عن_طريق_النت': 'online', 'الدرس_خلص': 'completed', 'stunde_ausgefallen': 'cancelled', 'free_lesson': 'exempted', 'حصه_مجانيه': 'exempted', 'معفيه_من_الدفع': 'exempted', 'كل_ست_أيام': 'every_6_days', 'كل_ست_ايام': 'every_6_days', 'alle_sechs_tage': 'every_6_days', 'every_six_days': 'every_6_days', 'كل_عشر_أيام': 'every_10_days', 'كل_عشر_ايام': 'every_10_days', 'كل_أربع_شهور': 'every_4_months', 'كل_اربع_شهور': 'every_4_months', 'alle_vier_monate': 'every_4_months', 'every_four_months': 'every_4_months', 'كل_خمس_شهور': 'every_5_months', 'alle_fünf_monate': 'every_5_months', 'every_five_months': 'every_5_months', 'راتب_شهري': 'income', 'gehaltseingang': 'income', 'دخل_شهري': 'income', 'schulmaterial': 'expense', 'أدوات_مدرسيه': 'expense', 'ضريبه': 'expense', 'رسوم_بنكيه': 'expense', 'bankgebühren': 'expense', 'medikamente': 'expense', 'إيجار_شقه': 'expense', 'geschenke': 'expense', 'مصاريف_بيت': 'expense', 'supermarkt': 'expense', 'versicherungsbeitrag': 'expense', 'اشتراك_شهري': 'expense' , payment_cleared: 'paid', 'تم_استلام_الدفع': 'paid', 'überweisung_erhalten': 'paid', cash_handed_over: 'paid', 'betrag_fällig': 'not_paid', 'المبلغ_مستحق': 'not_paid', 'لسه_عليهم_فلوس': 'not_paid', 'دفعت_تلت_المبلغ': 'partial', a_third_paid: 'partial', ein_drittel_bezahlt: 'partial', 'دفعت_معظم_المبلغ': 'partial', 'هي_موجوده': 'present', she_showed_up: 'present', 'حاضره_معانا': 'present', 'هي_غايبه': 'absent', she_was_away: 'absent', fehlte_heute: 'absent', 'حصه_جوجل_ميت': 'online', teams_unterricht: 'online', 'الدرس_اتعمل': 'completed', 'الدرس_اتلغي': 'cancelled', kostenlose_stunde: 'exempted', no_charge_lesson: 'exempted', 'كل_سبع_أيام': 'every_7_days', 'كل_سبع_ايام': 'every_7_days', every_seven_days: 'every_7_days', alle_sieben_tage: 'every_7_days', 'كل_تمن_أيام': 'every_8_days', 'كل_تمن_ايام': 'every_8_days', every_eight_days: 'every_8_days', alle_acht_tage: 'every_8_days', 'كل_سبع_شهور': 'every_7_months', every_seven_months: 'every_7_months', alle_sieben_monate: 'every_7_months', 'كل_تمن_شهور': 'every_8_months', every_eight_months: 'every_8_months', alle_acht_monate: 'every_8_months', bonus_payment: 'income', 'مكافأه_شهريه': 'income', 'كورسات': 'expense', weiterbildung: 'expense', 'أكل_وشرب': 'expense', geld_eingegangen: 'paid', rechnung_beglichen: 'paid', 'دفعت_كاش_النهارده': 'paid', paid_via_instapay: 'paid', 'حولت_انستاباي': 'paid', 'الرصيد_لسه_مفتوح': 'not_paid', 'في_ذمتها_مبلغ': 'not_paid', 'في_ذمته_مبلغ': 'not_paid', 'دفعت_جزء_بسيط': 'partial', small_part_paid: 'partial', einen_teil_bezahlt: 'partial', joined_the_lesson: 'present', 'ما_وصلتش': 'absent', did_not_show: 'absent', skype_lesson: 'online', 'حصه_فيس_تايم': 'online', 'مفيش_حصه_النهارده': 'cancelled', 'حصه_تجريبيه_مجانيه': 'exempted', trial_lesson_free: 'exempted', schnupperstunde_kostenlos: 'exempted', 'كل_تسع_أيام': 'every_9_days', 'كل_تسع_ايام': 'every_9_days', every_nine_days: 'every_9_days', alle_neun_tage: 'every_9_days', 'كل_تسع_شهور': 'every_9_months', every_nine_months: 'every_9_months', alle_neun_monate: 'every_9_months', 'كل_عشر_شهور': 'every_10_months', every_ten_months: 'every_10_months', alle_zehn_monate: 'every_10_months', 'فوايد': 'income', bank_interest: 'income', 'اشتراك_نت': 'expense', internet_subscription: 'expense', handyvertrag: 'expense', 'اشتراك_موبايل': 'expense' /* R53 paid/owing/att/platform/freq/finance-cat */ /* R52 paid/owing/att/platform/freq/finance-cat */ /* R51 paid/owing/att/platform/freq/finance-cat */ /* R50 paid/owing/att/platform/freq/finance-cat */ /* R49 paid/owing/att/platform/freq/finance-cat */ /* R48 paid/owing/att/platform/freq/finance-cat */ /* R47 settled/owing/postponed/att/platform/freq/finance-cat */ /* R46 paid-in-full/owing/att/platform/freq/finance-cat */ /* R45 transfer-received/owing/exempt/cancelled/att/platform/freq/finance-cat */ /* R44 beglichen/owes/fällt-aus/zoom/freq/finance-cat */ /* R43 settled/owing/scholarship/called-off/freq/finance-cat */ /* R42 cancelled-by/refund/on-hold/freq/finance-cat */ /* R41 postponed/held/en-de-pay/att/platform/finance/freq */ /* R40 german/definite/plural/received/finance/freq */ /* R39 folded keys */ /* R39 phrases/folding */ /* R38b verb forms */, // R37+R38 missed tokens
};
const tok34 = (v: unknown): string => {
  const t = String(v ?? '').normalize('NFKC').trim().toLowerCase().replace(/[\u064B-\u0652\u0670\u0640\u200B-\u200F\uFEFF]/g, '').replace(/[\s-]+/g, '_').replace(/^[^a-z0-9\u00C0-\u024F\u0600-\u06FF]+/u, '').replace(/[^a-z0-9\u00C0-\u024F\u0600-\u06FF]+$/u, '').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
  return AR34[t] || t;
};
const money34 = (v: unknown): number => {
  const n = parseHumanNumber(v);
  return Number.isFinite(n) ? n : 0;
};
const trimId34 = (v: unknown): string => typeof v === 'string' ? v.trim()
  : (typeof v === 'number' && Number.isFinite(v) ? String(v) : '');
const trueFlag34 = (v: unknown): boolean => v === true || v === 1
  || (typeof v === 'string' && ['true', 'yes', 'on', 'y', '1', 'نعم'].includes(v.trim().toLowerCase()));
import { isTombstonedLessonStillPrunable } from './lessonCleanupService';

export type LessonMergeMode = 'react_sync' | 'cloud_sync';

function getLessonStatusRank(status?: LessonStatus | string): number {
  switch (tok34(status)) { // R34 Arabic/variant rank
    case 'completed':
      return 100;
    case 'cancelled':
      return 80;
    case 'in_progress':
      return 60;
    case 'pending_action':
      return 40;
    case 'scheduled':
      return 20;
    default:
      return 0;
  }
}

function getNumericTimestamp(val: unknown): number {
  return recordedStamp(val); // R34 numeric/Arabic/seconds/Firestore/future-clamped
}

/**
 * Normalizes student payment entries from either LessonReport `{ status, amount }`
 * or canonical `StudentPaymentDetail` into canonical `StudentPaymentDetail` records.
 *
 * F-P2-10 (BUG-09): a lesson with no recorded price must NEVER be stamped
 * with an invented fee. The fallback for an unknown amountDue is 0
 * ("no fee recorded") — `resolveHistoricalLessonFeeForStudent` only trusts
 * amountDue > 0, so 0 falls through to the real historical sources instead
 * of being treated as a 200 EGP price.
 */
export function normalizeStudentPaymentsForLesson(
  rawPayments: Record<string, any> | undefined,
  students: Student[],
  fallbackAmountDue = 0
): Record<string, StudentPaymentDetail> | undefined {
  // Review23 round12: an array's indices became student ids.
  if (!rawPayments || typeof rawPayments !== 'object' || Array.isArray(rawPayments)) return undefined;
  const safeFallback = money34(fallbackAmountDue) > 0 ? money34(fallbackAmountDue) : 0; // R34
  const entries = Object.entries(rawPayments);
  if (entries.length === 0) return undefined;

  const result: Record<string, StudentPaymentDetail> = {};
  for (const [rawKey, raw] of entries) {
    if (!raw || typeof raw !== 'object') continue;
    const stId = trimId34(rawKey); // R34 padded key
    if (!stId) continue;
    const stObj = students.find((s) => trimId34(s.id) === stId);
    // Round12: bogus status strings, negative amounts, a NaN
    // fallback, and a studentId disagreeing with its map key all
    // rode into money math / per-student lookups verbatim.
    const rawStatus = tok34(raw.paymentStatus || raw.status); // R34 مدفوع
    const paymentStatus: PaymentStatus =
      (['paid', 'pending', 'partial', 'exempted', 'not_paid', 'due'] as const)
        .includes(rawStatus as any) ? rawStatus as PaymentStatus : 'pending';
    const amountPaid = money34(raw.amountPaid ?? raw.amount); // R34 Arabic/boolean
    const amountDue = raw.amountDue === undefined || raw.amountDue === null
      ? safeFallback : money34(raw.amountDue);
    result[stId] = {
      studentId: stId,
      studentName: typeof raw.studentName === 'string' && raw.studentName
        ? raw.studentName : stObj?.name || 'Schüler',
      paymentStatus,
      amountPaid: amountPaid > 0 ? amountPaid : 0,
      amountDue: amountDue >= 0 ? amountDue : safeFallback,
      ...(raw.paidAt ? { paidAt: raw.paidAt } : {})
    };
  }

  return Object.keys(result).length > 0 ? result : undefined;
}

/**
 * Merges two versions of the SAME lesson ID monotonically so a stale React state render
 * or stale cloud sync snapshot can NEVER overwrite a newer completion, report, payment,
 * recording link, or timestamp.
 */
export function mergeLessonRecordMonotonically(
  existing: Lesson,
  incoming: Lesson,
  mode: LessonMergeMode
): Lesson {
  if (!existing) return incoming;
  if (!incoming) return existing;

  const existingTs = getNumericTimestamp(existing.updatedAt);
  const incomingTs = getNumericTimestamp(incoming.updatedAt);
  const existingRank = getLessonStatusRank(existing.status);
  const incomingRank = getLessonStatusRank(incoming.status);

  // Stale React render snapshot guard:
  // If `existing` in fullLessonsRef/storage is strictly newer than `incoming` from a stale
  // React render, NEVER let the stale render revert it.
  if (mode === 'react_sync') {
    if (existingTs > incomingTs) {
      return existing;
    }
    // Even if timestamps are equal (e.g. same millisecond rapid completions A + B),
    // never downgrade a completed/cancelled/deleted lesson back to scheduled!
    if (existingTs === incomingTs) {
      if (isGoneLessonRow(existing) && !isGoneLessonRow(incoming)) return existing; // R34
      if (existingRank > incomingRank) return existing;
      if (tok34(existing.status) === 'completed' && !incoming.report && existing.report) {
        return existing;
      }
    }
    return incoming;
  }

  // Cloud sync reconciliation guard:
  // A stale remote `scheduled` record must never overwrite a locally `completed` lesson
  // unless the remote record explicitly carries a strictly newer status timestamp.
  const existingStatusTs = getNumericTimestamp((existing as any).fieldTimestamps?.status) || existingTs;
  const incomingStatusTs = getNumericTimestamp((incoming as any).fieldTimestamps?.status) || incomingTs;

  if (tok34(existing.status) === 'completed' && tok34(incoming.status) === 'scheduled' && incomingStatusTs <= existingStatusTs) { // R34
    return existing;
  }

  // Review21: equal timestamps are ambiguous, so the handled state
  // wins (same rule react_sync already had) — a same-millisecond
  // cloud copy must not resurrect a deleted/cancelled lesson or
  // downgrade completed -> cancelled/scheduled. A deliberate
  // restore/un-cancel carries a strictly newer timestamp.
  // CROSS A: an explicit restore stamp after the purge wins even
  // when updatedAt ties (the restore is the newer teacher intent).
  const incomingRestored = !isGoneLessonRow(incoming) // R34
    && getNumericTimestamp((incoming as any).restoredAt) > existingTs;
  if (incomingTs === existingTs && !incomingRestored) {
    if (isGoneLessonRow(existing) && !isGoneLessonRow(incoming)) return existing; // R34
    if (existingRank > incomingRank) return existing;
    if (existing.report && !incoming.report) return existing;
  }

  if (existingTs > incomingTs) {
    const merged: Lesson = {
      ...incoming,
      ...existing,
      report: existing.report || incoming.report,
      recordingLink: existing.recordingLink || incoming.recordingLink,
      recordingLink2: existing.recordingLink2 || incoming.recordingLink2,
      zoomMeetingLink: existing.zoomMeetingLink || incoming.zoomMeetingLink,
      // Round12: explicit undefined on the newer record spread over
      // (erased) the older side's payment map / Grain meta — the
      // same local-only fields the incoming-newer branch preserves.
      studentPayments: mergeLessonStudentPaymentsPreservingPaid(
        incoming.studentPayments,
        existing.studentPayments,
        incomingTs,
        existingTs,
      ),
      grainMeta: existing.grainMeta || incoming.grainMeta
    };
    return merged;
  }

  // Incoming is newer or equal: keep incoming, but preserve paid/report data if incoming lacked them
  if (tok34(incoming.status) === 'completed' && tok34(existing.status) === 'completed') { // R34
    return pickAuthoritativeLesson(incoming, existing).survivor as Lesson;
  }

  // M4: incoming is newer, but it may lack data attached locally that the
  // other device never had (report, recording links, studentPayments,
  // grainMeta). Returning it wholesale drops those silently — e.g. a Grain
  // link attached locally vanishes when the other device merely touches
  // the lesson and bumps updatedAt. Keep incoming as the base, but fill in
  // the valuable local-only fields it lacks. Paid state is sticky, like
  // pickAuthoritativeLesson: a newer remote record that simply lacks
  // payment data must never revert a locally recorded payment.
  const existingPaid = // R34 مدفوع sticky
    tok34(existing.paymentStatus) === 'paid' || tok34(existing.report?.paymentStatus) === 'paid';
  const incomingPaid =
    tok34(incoming.paymentStatus) === 'paid' || tok34(incoming.report?.paymentStatus) === 'paid';
  return {
    ...incoming,
    report: incoming.report || existing.report,
    recordingLink: incoming.recordingLink || existing.recordingLink,
    recordingLink2: incoming.recordingLink2 || existing.recordingLink2,
    zoomMeetingLink: incoming.zoomMeetingLink || existing.zoomMeetingLink,
    studentPayments: mergeLessonStudentPaymentsPreservingPaid(
      existing.studentPayments,
      incoming.studentPayments,
      existingTs,
      incomingTs,
    ),
    grainMeta: incoming.grainMeta || existing.grainMeta,
    ...(existingPaid && !incomingPaid
      ? {
          paymentStatus: existing.paymentStatus,
          // N38: same rule as the per-student merge below — a strictly
          // newer non-zero amount wins over the stale max, so a deliberate
          // downward correction is not reverted by the peer's older copy.
          amountPaid: newerPaymentAmountWins(
            money34(existing.amountPaid), // R34 Arabic/boolean
            money34(incoming.amountPaid),
            existingTs,
            incomingTs,
          )
        }
      : {})
  };
}

/**
 * N38: timestamp of one per-student payment entry — its own paidAt /
 * updatedAt when present, floored by the lesson record's updatedAt (a
 * correction bumps the lesson, so the entry cannot be older than the
 * record that carries it). Entries with no timestamp at all read 0.
 */
function paymentEntryTimestamp(entry: Record<string, any>, lessonTs: number): number {
  return Math.max(getNumericTimestamp(entry?.paidAt ?? entry?.updatedAt), lessonTs);
}

/**
 * N38: pick the amountPaid that survives a merge. A strictly newer side
 * wins — but only with a non-zero amount, so a newer copy that simply
 * never recorded a payment (amount 0) cannot zero a recorded one. When
 * neither side is strictly newer, max() is the tie-break (the old rule).
 */
function newerPaymentAmountWins(
  existingAmount: number,
  incomingAmount: number,
  existingTs: number,
  incomingTs: number,
): number {
  if (incomingTs > existingTs && incomingAmount > 0) return incomingAmount;
  if (existingTs > incomingTs && existingAmount > 0) return existingAmount;
  return Math.max(existingAmount, incomingAmount);
}

/**
 * Merges per-student payment maps so a paid student stays paid no matter
 * which side recorded it (mirrors pickAuthoritativeLesson's rule): paid
 * wins per student, other fields prefer the incoming (newer) record and
 * fall back to the existing one. N38: amountPaid is NOT an unconditional
 * max anymore — a strictly newer side's (non-zero) amount wins, so a
 * deliberate downward correction (1600 → 1200) is not reverted by the
 * peer's stale 1600 copy; max() survives only as the tie-break when
 * neither side is strictly newer (per-entry paidAt/updatedAt, floored by
 * each lesson's updatedAt — see paymentEntryTimestamp).
 */
function mergeLessonStudentPaymentsPreservingPaid(
  existingPayments: Lesson['studentPayments'],
  incomingPayments: Lesson['studentPayments'],
  existingLessonTs = 0,
  incomingLessonTs = 0,
): Lesson['studentPayments'] {
  const existing = existingPayments || {};
  const incoming = incomingPayments || {};
  const byTrimmed = (m: Record<string, any>) => {
    const out: Record<string, any> = {};
    for (const [k, v] of Object.entries(m)) { const id = trimId34(k); if (id) out[id] = v; }
    return out;
  };
  const existingById = byTrimmed(existing as Record<string, any>); // R34 padded keys
  const incomingById = byTrimmed(incoming as Record<string, any>);
  const allIds = new Set([...Object.keys(existingById), ...Object.keys(incomingById)]);
  if (allIds.size === 0) return incomingPayments;
  const merged: Record<string, any> = {};
  for (const stId of allIds) {
    const spExisting = existingById[stId];
    const spIncoming = incomingById[stId];
    if (spExisting && spIncoming) {
      const isPaid = // R34 مدفوع
        tok34(spExisting.paymentStatus) === 'paid' || tok34(spExisting.status) === 'paid' ||
        tok34(spIncoming.paymentStatus) === 'paid' || tok34(spIncoming.status) === 'paid';
      merged[stId] = {
        ...spExisting,
        ...spIncoming,
        paymentStatus: isPaid ? 'paid' : (spIncoming.paymentStatus || spExisting.paymentStatus || 'pending'),
        status: isPaid ? 'paid' : (spIncoming.status || spExisting.status || 'pending'),
        amountPaid: newerPaymentAmountWins(
          money34(spExisting.amountPaid ?? spExisting.amount), // R34
          money34(spIncoming.amountPaid ?? spIncoming.amount),
          paymentEntryTimestamp(spExisting, existingLessonTs),
          paymentEntryTimestamp(spIncoming, incomingLessonTs),
        )
      };
    } else {
      merged[stId] = spIncoming || spExisting;
    }
  }
  return merged;
}

/**
 * Merges an incoming active/cloud lesson array into the authoritative full lesson list
 * without losing historical lessons and without allowing stale snapshots to revert newer writes.
 */
export function mergeLessonListsMonotonically(
  existingList: Lesson[],
  incomingList: Lesson[],
  prunedIds: Set<string>,
  mode: LessonMergeMode
): Lesson[] {
  const safeExisting = Array.isArray(existingList) ? existingList : [];
  const safeIncoming = Array.isArray(incomingList) ? incomingList : [];

  // M-G1 (2026-12-08, lesson flip-back — Build #855 diag log): an id
  // present on BOTH sides is live data both sides agree on, NOT a stale
  // resurrection, so a tombstone must NEVER drop it. The cleanup tombstones
  // future l_auto_ ids permanently (dl_pruned_lesson_ids), but the SAME
  // deterministic id (l_auto_<group>_<date>_<time>) denotes the LIVE lesson
  // once its date arrives; the projector keeps showing it, the teacher
  // saves/cancels it, and the old code dropped it here on EVERY
  // [lessons]-effect run (~600ms after the save) — the ~1 s flip, and the
  // projector then re-created it fresh/scheduled/empty ("مسح و تسجيل الحصة
  // نفسها"). A tombstone may only suppress an id present on ONE side only
  // (a stale snapshot trying to resurrect pruned bloat/history).
  const prunedTrimmed = new Set([...(prunedIds || [])].map((x) => trimId34(x))); // R34 padded
  const existingIds = new Set<string>();
  for (const l of safeExisting) if (l && trimId34(l.id)) existingIds.add(trimId34(l.id));
  const incomingIds = new Set<string>();
  for (const l of safeIncoming) if (l && trimId34(l.id)) incomingIds.add(trimId34(l.id));
  const bothSidesIds = new Set<string>(
    [...existingIds].filter((id) => incomingIds.has(id))
  );
  const isSuppressedByTombstone = (id: string): boolean =>
    prunedTrimmed.has(trimId34(id)) && !bothSidesIds.has(trimId34(id));

  const incomingMap = new Map<string, Lesson>();
  for (const item of safeIncoming) {
    if (item && trimId34(item.id) && !isSuppressedByTombstone(item.id)) {
      const prev = incomingMap.get(trimId34(item.id));
      incomingMap.set(trimId34(item.id), prev ? mergeLessonRecordMonotonically(prev, item, mode) : item);
    }
  }

  const seen = new Set<string>();
  const merged: Lesson[] = [];

  for (const existing of safeExisting) {
    if (!existing || !trimId34(existing.id) || isSuppressedByTombstone(existing.id)) continue;
    if (seen.has(trimId34(existing.id))) continue;
    seen.add(trimId34(existing.id));

    const inc = incomingMap.get(trimId34(existing.id));
    if (inc) {
      merged.push(mergeLessonRecordMonotonically(existing, inc, mode));
    } else {
      // Preserve historical / off-window / unmentioned lessons in storage
      merged.push(existing);
    }
  }

  for (const [id, inc] of incomingMap.entries()) {
    if (!seen.has(id)) {
      seen.add(id);
      merged.push(inc);
    }
  }

  return merged;
}

/**
 * Filters lessons to the active RAM window while deduplicating ONLY exact same-slot
 * collisions (normalized groupId + date + non-empty time). Distinct times on the same
 * date are ALWAYS preserved, and `completed` strictly outranks `cancelled`/`scheduled`.
 */
export function filterActiveLessonsList(
  raw: Lesson[],
  students: Student[],
  groups: Group[],
  referenceDate: Date = new Date()
): Lesson[] {
  const sixtyDaysAgo = new Date(referenceDate.getTime());
  sixtyDaysAgo.setDate(sixtyDaysAgo.getDate() - 60);
  const cutoffStr = formatLocalDate(sixtyDaysAgo);

  const oneYearAgo = new Date(referenceDate.getTime());
  oneYearAgo.setDate(oneYearAgo.getDate() - 365);
  const maxCutoffStr = formatLocalDate(oneYearAgo);

  const filtered = (Array.isArray(raw) ? raw : []).filter((l) =>
    shouldRetainLessonInActiveWindow(l, cutoffStr, maxCutoffStr, students, groups)
  );

  const getSlotKey = (lesson: Lesson): string | null => {
    if (!trimId34(lesson.groupId) || trimId34(lesson.groupId) === 'quick_group') return null; // R34 padded
    const normDate = normalizeDateToISO(lesson.date) || (lesson.date || '').trim();
    const normTime = normalizeTime(lesson.time);
    // Only collapse lessons that share the EXACT same group, normalized date, AND non-empty normalized time.
    // Distinct times (or untimed distinct records) must NEVER be collapsed into each other.
    if (!normDate || !normTime) return null;
    return `${trimId34(lesson.groupId)}_${normDate}_${normTime}`; // R34
  };

  const bestBySlot = new Map<string, Lesson>();
  for (const lesson of filtered) {
    if (!lesson || !trimId34(lesson.id)) continue; // R34
    const key = getSlotKey(lesson);
    if (!key) continue;
    const existingBest = bestBySlot.get(key);
    if (!existingBest) {
      bestBySlot.set(key, lesson);
    } else {
      bestBySlot.set(key, pickAuthoritativeLesson(existingBest, lesson).survivor as Lesson);
    }
  }

  const seenIds = new Set<string>();
  const result: Lesson[] = [];
  for (const lesson of filtered) {
    if (!lesson || !trimId34(lesson.id) || seenIds.has(trimId34(lesson.id))) continue; // R34 padded dup
    const key = getSlotKey(lesson);
    if (key) {
      const winner = bestBySlot.get(key);
      if (!winner || trimId34(winner.id) !== trimId34(lesson.id)) continue;
      seenIds.add(trimId34(winner.id));
      result.push(winner);
      continue;
    }
    seenIds.add(trimId34(lesson.id));
    result.push(lesson);
  }

  return result;
}

export interface LessonStorageAdapter {
  getItem: <T>(key: string) => Promise<T | null>;
  setItem: (key: string, value: any) => Promise<void>;
}

export interface LessonPersistenceControllerDeps {
  storage: LessonStorageAdapter;
  getGroups: () => Group[];
  getStudents: () => Student[];
  getPrunedLessonIds: () => Set<string>;
  wrapMutation: <T extends Record<string, any>>(item: T) => T;
  stampFieldTimestamps: <T extends Record<string, any>>(prev: T | undefined, next: T) => T;
  onActiveLessonsChanged?: (activeLessons: Lesson[], fullLessons: Lesson[]) => void;
}

/**
 * Shared production lesson persistence controller used directly by AppContext (and verified
 * end-to-end by integration tests). Guarantees serialized writes, monotonic merges,
 * zero cross-lesson completion regressions, and full metadata preservation across storage reloads.
 */
export function createLessonPersistenceController(deps: LessonPersistenceControllerDeps) {
  let fullLessons: Lesson[] = [];
  let queue: Promise<any> = Promise.resolve();

  // L-D2 (2026-12-08, lesson flip-back): same-id repeats keep the
  // AUTHORITATIVE copy (pickAuthoritativeLesson), not the last occurrence —
  // the same shared helper AppContext's updateFullLessonsStorage uses, so
  // the testable controller and the production path cannot drift apart.
  const dedupeStrictById = (list: Lesson[]): Lesson[] => deduplicateLessonsById(list);

  const enqueue = <T>(work: () => Promise<T>): Promise<T> => {
    const run = queue.then(work, work);
    // Keep queue alive even if a single operation throws so subsequent saves are never blocked
    queue = run.catch(() => {});
    return run;
  };

  const hydrateFromStorage = async (): Promise<{ full: Lesson[]; active: Lesson[] }> => {
    return enqueue(async () => {
      const saved = await deps.storage.getItem<Lesson[]>('dl_lessons');
      const raw = Array.isArray(saved) ? saved : [];
      const prunedIds = deps.getPrunedLessonIds();
      // M-G2 (2026-12-08, lesson flip-back): same rule as AppContext's
      // startup load — a tombstoned id is dropped ONLY while the stored
      // record is still prunable; a tombstoned-but-live lesson loads.
      const prunedTrimmed = new Set([...(prunedIds || [])].map((x) => trimId34(x))); // R34
      const filtered = raw.filter(
        (l) => l && trimId34(l.id) && !(prunedTrimmed.has(trimId34(l.id)) && isTombstonedLessonStillPrunable(l))
      );
      const { deduplicated } = deduplicateLessonList(dedupeStrictById(filtered), deps.getStudents());
      fullLessons = deduplicated;
      const active = filterActiveLessonsList(deduplicated, deps.getStudents(), deps.getGroups());
      deps.onActiveLessonsChanged?.(active, deduplicated);
      return { full: deduplicated, active };
    });
  };

  const updateFullLessons = async (
    updater: (allLessons: Lesson[]) => Lesson[],
    fallbackLessons: Lesson[] = []
  ): Promise<Lesson[]> => {
    return enqueue(async () => {
      const base =
        fullLessons.length > 0
          ? fullLessons
          : (await deps.storage.getItem<Lesson[]>('dl_lessons')) || fallbackLessons;
      const rawUpdated = updater(Array.isArray(base) ? base : []);
      const dedupedById = dedupeStrictById(rawUpdated);
      const { deduplicated } = deduplicateLessonList(dedupedById, deps.getStudents());
      fullLessons = deduplicated;
      const active = filterActiveLessonsList(deduplicated, deps.getStudents(), deps.getGroups());
      deps.onActiveLessonsChanged?.(active, deduplicated);
      await deps.storage.setItem('dl_lessons', deduplicated);
      return deduplicated;
    });
  };

  const syncActiveSnapshot = async (activeSnapshot: Lesson[]): Promise<Lesson[]> => {
    return enqueue(async () => {
      const persisted =
        fullLessons.length > 0
          ? fullLessons
          : (await deps.storage.getItem<Lesson[]>('dl_lessons')) || [];
      const merged = mergeLessonListsMonotonically(
        persisted,
        activeSnapshot,
        deps.getPrunedLessonIds(),
        'react_sync'
      );
      const { deduplicated } = deduplicateLessonList(dedupeStrictById(merged), deps.getStudents());
      fullLessons = deduplicated;
      await deps.storage.setItem('dl_lessons', deduplicated);
      return deduplicated;
    });
  };

  const reconcileCloudSnapshot = async (incomingCloudLessons: Lesson[]): Promise<Lesson[]> => {
    return enqueue(async () => {
      const persisted =
        fullLessons.length > 0
          ? fullLessons
          : (await deps.storage.getItem<Lesson[]>('dl_lessons')) || [];
      const merged = mergeLessonListsMonotonically(
        persisted,
        incomingCloudLessons,
        deps.getPrunedLessonIds(),
        'cloud_sync'
      );
      const { deduplicated } = deduplicateLessonList(dedupeStrictById(merged), deps.getStudents());
      fullLessons = deduplicated;
      const active = filterActiveLessonsList(deduplicated, deps.getStudents(), deps.getGroups());
      deps.onActiveLessonsChanged?.(active, deduplicated);
      await deps.storage.setItem('dl_lessons', deduplicated);
      return deduplicated;
    });
  };

  const saveLessonReport = async (params: {
    lessonId: string;
    report: LessonReport;
    packageCount?: number;
    sessionNumber?: number;
    lessonSnapshot?: Lesson;
    extraLessonUpdates?: Partial<Lesson>;
  }): Promise<{ lessons: Lesson[]; completedLesson?: Lesson }> => {
    let completedLesson: Lesson | undefined;
    const nextLessons = await updateFullLessons((allLessons) => {
      const groups = deps.getGroups();
      const students = deps.getStudents();
      const targetLesson =
        allLessons.find((l) => l.id === params.lessonId) || params.lessonSnapshot;
      if (!targetLesson) return allLessons;

      const targetGroup = groups.find(
        (g) =>
          g.id === targetLesson.groupId ||
          (g.name &&
            targetLesson.groupId &&
            g.name.trim().toLowerCase() === targetLesson.groupId.trim().toLowerCase())
      );
      const targetStudentObj = students.find(
        (s) =>
          (targetLesson.studentId && s.id === targetLesson.studentId) ||
          (targetLesson.studentName && s.name === targetLesson.studentName)
      );

      const cycleRes = resolveLessonCycleNumber(targetLesson, allLessons, {
        group: targetGroup,
        student: targetStudentObj,
        students
      });
      const isPerLesson = cycleRes.isPerLesson;
      // UNIFIED numbering (2026-12-11): completing a lesson keeps its STORED
      // number; the engine is only the fallback when it has none.
      const finalSessionNumber = isPerLesson
        ? 1
        : params.sessionNumber !== undefined && params.sessionNumber > 0
        ? params.sessionNumber
        : getLessonSessionNumber(targetLesson, allLessons, {
          group: targetGroup,
          student: targetStudentObj,
          students
        });
      const updatedTotalSessions = isPerLesson
        ? 1
        : targetGroup?.sessionCount || params.packageCount || cycleRes.totalCycleSessions || 4;

      const normalizedPayments = normalizeStudentPaymentsForLesson(
        params.report.studentPayments as any,
        students,
        // F-P2-10: never invent a 200 EGP fee for a lesson with no price.
        targetLesson.amountDue ?? 0
      );

      const extraUpdates = params.extraLessonUpdates || {};
      const safeExtraUpdates: Partial<Lesson> = { ...extraUpdates };
      if (safeExtraUpdates.studentPayments) {
        const normalizedExtra = normalizeStudentPaymentsForLesson(
          safeExtraUpdates.studentPayments as any,
          students,
          // F-P2-10: never invent a 200 EGP fee for a lesson with no price.
          targetLesson.amountDue ?? 0
        );
        if (normalizedExtra) {
          safeExtraUpdates.studentPayments = normalizedExtra;
        } else {
          delete safeExtraUpdates.studentPayments;
        }
      }

      const buildCompleted = (base: Lesson): Lesson => {
        const mutated = deps.wrapMutation({
          ...base,
          ...safeExtraUpdates,
          status: 'completed' as LessonStatus,
          isAutoGenerated: false,
          sessionNumber: finalSessionNumber,
          totalSessionsInPackage: updatedTotalSessions,
          topic: params.report.arabicTopicsExplained || params.report.teacherNotes || (base as any).topic,
          paymentStatus:
            params.report.paymentStatus !== undefined
              ? params.report.paymentStatus
              : base.paymentStatus || 'pending',
          amountPaid:
            params.report.amountPaid !== undefined
              ? params.report.amountPaid
              : base.amountPaid ?? 0,
          recordingLink:
            safeExtraUpdates.recordingLink !== undefined
              ? safeExtraUpdates.recordingLink
              : params.report.recordingLink !== undefined
              ? params.report.recordingLink
              : base.recordingLink,
          recordingLink2:
            safeExtraUpdates.recordingLink2 !== undefined
              ? safeExtraUpdates.recordingLink2
              : params.report.recordingLink2 !== undefined
              ? params.report.recordingLink2
              : base.recordingLink2,
          studentPayments: normalizedPayments || safeExtraUpdates.studentPayments || base.studentPayments,
          report: params.report
        } as Lesson);
        return deps.stampFieldTimestamps(base, mutated);
      };

      let found = false;
      const updated = allLessons.map((l) => {
        if (l.id === params.lessonId) {
          found = true;
          completedLesson = buildCompleted(l);
          return completedLesson;
        }
        return l;
      });

      const withCompleted = !found
        ? (() => {
            completedLesson = buildCompleted(targetLesson);
            return [completedLesson, ...updated];
          })()
        : updated;

      const sequenceChanged =
        !found ||
        targetLesson.sessionNumber !== finalSessionNumber ||
        targetLesson.totalSessionsInPackage !== updatedTotalSessions;

      if (!sequenceChanged) {
        return withCompleted;
      }

      return resequenceScheduledLessonsAfterChange(withCompleted, completedLesson, {
        group: targetGroup,
        student: targetStudentObj,
        students,
        wrapMutation: deps.wrapMutation
      });
    });

    return { lessons: nextLessons, completedLesson };
  };

  const updateLesson = async (params: {
    lessonId: string;
    updates: Partial<Lesson>;
    lessonSnapshot?: Lesson;
  }): Promise<Lesson[]> => {
    return updateFullLessons((allLessons) => {
      const groups = deps.getGroups();
      const students = deps.getStudents();
      const sanitizedUpdates: Partial<Lesson> = { ...params.updates };
      if (sanitizedUpdates.studentPayments) {
        const normalized = normalizeStudentPaymentsForLesson(
          sanitizedUpdates.studentPayments as any,
          students
        );
        if (normalized) {
          sanitizedUpdates.studentPayments = normalized;
        } else {
          delete sanitizedUpdates.studentPayments;
        }
      }

      let found = false;
      let targetItem: Lesson | undefined;
      let previousStatus: LessonStatus | undefined;
      let previousDate: string | undefined;
      let previousTime: string | undefined;
      let previousGroupId: string | undefined;
      let previousGroupName: string | undefined;

      // Review21: twin of AppContext CROSS165-X1 — value-blind
      // explicit-edit flipped an auto series lesson to manual on a
      // no-op date/time/status write; a series move
      // (isAutoGenerated:true) is not a manual reschedule either.
      const isSeriesMove = trueFlag34(sanitizedUpdates.isAutoGenerated); // R34 'true'
      // CROSS A: format-variant same value ('19.12.2026' vs ISO,
      // '5:00:00 PM' vs '17:00') is still a no-op, not a manual move.
      const sameDateValue = (a?: string, b?: string) =>
        (normalizeDateToISO(a || '') || a || '') === (normalizeDateToISO(b || '') || b || '');
      const sameTimeValue = (a?: string, b?: string) =>
        (normalizeTime(a) || a || '') === (normalizeTime(b) || b || '');
      const dateChanged = (prevDate?: string) =>
        sanitizedUpdates.date !== undefined && !sameDateValue(sanitizedUpdates.date, prevDate);
      const timeChanged = (prevTime?: string) =>
        sanitizedUpdates.time !== undefined && !sameTimeValue(sanitizedUpdates.time, prevTime);
      const isExplicitFieldEditFor = (prev: Lesson) =>
        !isSeriesMove && (
        (sanitizedUpdates.status !== undefined && tok34(sanitizedUpdates.status) !== tok34(prev.status)) || // R34 variant no-op
        dateChanged(prev.date) ||
        timeChanged(prev.time) ||
        sanitizedUpdates.report !== undefined);

      let updated = allLessons.map((l) => {
        if (l.id === params.lessonId) {
          found = true;
          previousStatus = l.status;
          previousDate = l.date;
          previousTime = l.time;
          previousGroupId = l.groupId;
          previousGroupName = l.groupName;
          // Team10 replacement: completed cannot be cancelled via
          // the generic update (see AppContext twin).
          const effectiveUpdates = tok34(l.status) === 'completed' && tok34(sanitizedUpdates.status) === 'cancelled' // R34
            ? { ...sanitizedUpdates, status: undefined } : sanitizedUpdates;
          const nextRaw = {
            ...l,
            ...effectiveUpdates,
            ...(isExplicitFieldEditFor(l) ? { isAutoGenerated: false } : {})
          } as Lesson;
          const mutated = deps.stampFieldTimestamps(l, deps.wrapMutation(nextRaw));
          targetItem = mutated;
          return mutated;
        }
        return l;
      });

      if (!found && params.lessonSnapshot) {
        const base = params.lessonSnapshot;
        previousStatus = base.status;
        previousDate = base.date;
        previousTime = base.time;
        previousGroupId = base.groupId;
        previousGroupName = base.groupName;
        const effectiveUpdates = tok34(base.status) === 'completed' && tok34(sanitizedUpdates.status) === 'cancelled' // R34
          ? { ...sanitizedUpdates, status: undefined } : sanitizedUpdates;
        const nextRaw = {
          ...base,
          ...effectiveUpdates,
          ...(isExplicitFieldEditFor(base) ? { isAutoGenerated: false } : {})
        } as Lesson;
        const mutated = deps.stampFieldTimestamps(base, deps.wrapMutation(nextRaw));
        targetItem = mutated;
        updated = [mutated, ...updated];
      }

      // Review21: twin of AppContext S7-1 — moving a projected
      // l_auto_ lesson off its slot must tombstone that slot or the
      // projector recreates it beside the moved lesson.
      if (
        !isSeriesMove && targetItem && previousDate && previousTime &&
        params.lessonId.startsWith('l_auto_') &&
        (dateChanged(previousDate) || timeChanged(previousTime)) &&
        !updated.some(l => isGoneLessonRow(l) && trimId34(l.groupId) === trimId34(targetItem!.groupId) // R34
          && sameDateValue(l.date, previousDate) && sameTimeValue(l.time, previousTime))
      ) {
        updated = [deps.wrapMutation({
          ...targetItem,
          id: `${params.lessonId}__slot_tombstone`,
          date: previousDate,
          time: previousTime,
          status: 'scheduled' as LessonStatus,
          isAutoGenerated: true,
          deleted: true,
          report: undefined,
          studentPayments: undefined,
          amountPaid: 0,
        } as Lesson), ...updated];
      }

      const effectiveStatusUpdate = tok34(previousStatus) === 'completed' && tok34(sanitizedUpdates.status) === 'cancelled' // R34
        ? undefined : (sanitizedUpdates.status === undefined ? undefined : tok34(sanitizedUpdates.status));
      const requiresResequence =
        effectiveStatusUpdate === 'cancelled' ||
        (tok34(previousStatus) === 'cancelled' && Boolean(effectiveStatusUpdate)) || // R34
        dateChanged(previousDate) ||
        timeChanged(previousTime) ||
        sanitizedUpdates.groupId !== undefined ||
        sanitizedUpdates.studentId !== undefined;

      if (requiresResequence && targetItem) {
        if (sanitizedUpdates.groupId !== undefined && previousGroupId && sanitizedUpdates.groupId !== previousGroupId) {
          const prevGrp = groups.find(
            (g) => g.id === previousGroupId || (previousGroupName && g.name === previousGroupName)
          );
          const cancelGroupMovePivot = tok34(previousStatus) !== 'cancelled' // R34
            && effectiveStatusUpdate === 'cancelled' && targetItem
            ? { ...targetItem, groupId: previousGroupId, groupName: previousGroupName, date: previousDate || targetItem.date, time: previousTime || targetItem.time }
            : null;
          updated = resequenceScheduledLessonsAfterChange(
            updated,
            cancelGroupMovePivot || { groupId: previousGroupId, groupName: prevGrp?.name || previousGroupName },
            { group: prevGrp, students, wrapMutation: deps.wrapMutation }
          );
        }
        const grp = groups.find(
          (g) =>
            (targetItem?.groupId && g.id === targetItem.groupId) ||
            (targetItem?.groupName && g.name === targetItem.groupName)
        );
        const st = students.find(
          (s) =>
            (targetItem?.studentId && s.id === targetItem.studentId) ||
            (targetItem?.studentName && s.name === targetItem.studentName)
        );
        // CANCEL COMPACTION inverse (2026-12-11): re-activating a cancelled
        // lesson (un-cancel) takes its old number back and shifts the tail
        // back UP by one. A plain reschedule / group move never passes this.
        const isUncancel =
          tok34(previousStatus) === 'cancelled' && // R34
          Boolean(effectiveStatusUpdate) &&
          effectiveStatusUpdate !== 'cancelled';
        // Team10 2026-12-21: cancel+move compacts from the ORIGINAL
        // slot, not the moved row's new position (see AppContext).
        const isCancelMove =
          tok34(previousStatus) !== 'cancelled' && // R34
          effectiveStatusUpdate === 'cancelled' &&
          (dateChanged(previousDate) || timeChanged(previousTime)) &&
          Boolean(previousDate);
        const resequencePivot = isCancelMove
          ? { ...targetItem, date: previousDate!, time: previousTime || targetItem.time }
          : targetItem;
        updated = resequenceScheduledLessonsAfterChange(updated, resequencePivot, {
          group: grp,
          student: st,
          students,
          wrapMutation: deps.wrapMutation,
          uncancelShiftUp: isUncancel,
          suppressCancelCompaction: (tok34(previousStatus) === 'cancelled' // R34
            && (!effectiveStatusUpdate || effectiveStatusUpdate === 'cancelled'))
            || (tok34(previousStatus) !== 'cancelled' && effectiveStatusUpdate === 'cancelled'
              && sanitizedUpdates.groupId !== undefined && Boolean(previousGroupId)
              && sanitizedUpdates.groupId !== previousGroupId)
        });
      }

      return updated;
    });
  };

  return {
    getFullLessons: () => fullLessons,
    setInitialFullLessons: (list: Lesson[]) => {
      fullLessons = Array.isArray(list) ? list : [];
    },
    hydrateFromStorage,
    updateFullLessons,
    syncActiveSnapshot,
    reconcileCloudSnapshot,
    saveLessonReport,
    updateLesson
  };
}
