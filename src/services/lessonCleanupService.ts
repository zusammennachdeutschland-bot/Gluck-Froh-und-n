import { Lesson, Group, Student, PaymentRecord, FinanceTransaction, PurgedRecordTombstone } from '../types';
import { calculateDuePaymentCycles } from '../utils/paymentUtils';
import { isGroupPerLesson, normalizeTime, lessonCarriesTeacherData, isGoneLessonRow, isGoneEntityRow } from '../utils/lessonUtils';
import { normalizeDateToISO, parseHumanNumber } from '../utils/timeUtils';
// R34: Arabic/variant tokens + human money on every cleanup read —
// مدفوع proof missed, معلق never blocked, Arabic due>paid pruned as
// settled, boolean money invented 1, deleted:'false' read tombstone.
const AR34: Record<string, string> = { 'تم_استلام_الكاش': 'paid', 'money_is_in': 'paid', 'transfer_arrived': 'paid', 'geld_überwiesen': 'paid', 'قبضت_الفلوس': 'paid', 'bill_still_open': 'not_paid', 'ما_دفعوش_لسه': 'not_paid', 'payment_overdue': 'not_paid', 'دفعت_عشره_في_الميه': 'partial', 'دفعت_عشرة_في_المية': 'partial', 'ten_percent_paid': 'partial', 'zehn_prozent_bezahlt': 'partial', 'دفعت_حته_صغيره': 'partial', 'دفعت_حتة_صغيرة': 'partial', 'جزء_صغير_اتدفع': 'partial', 'كانت_حاضره_في_الحصه': 'present', 'كانت_حاضرة_في_الحصة': 'present', 'attended_the_session': 'present', 'حضرت_من_أول_الحصه': 'present', 'حضرت_من_اول_الحصه': 'present', 'ما_حضرتش_السيشن': 'absent', 'حصه_ويبكس': 'online', 'حصة_ويبكس': 'online', 'webex_lesson': 'online', 'per_webex': 'online', 'facebook_live_lesson': 'online', 'حصه_في_المدرسه': 'offline', 'حصة_في_المدرسة': 'offline', 'in_der_schule': 'offline', 'at_school_lesson': 'offline', 'الحصه_اتلغت_من_عندي': 'cancelled', 'الحصة_اتلغت_من_عندي': 'cancelled', 'lesson_got_cancelled': 'cancelled', 'stunde_wurde_abgesagt': 'cancelled', 'الدرس_اتكنسل': 'cancelled', 'الحصه_دي_هديه': 'exempted', 'الحصة_دي_هدية': 'exempted', 'بدون_مقابل_مادي': 'exempted', 'ohne_bezahlung': 'exempted', 'دروس_خصوصيه': 'income', 'دروس_خصوصية': 'income', 'private_lessons_income': 'income', 'nachhilfeeinnahmen': 'income', 'مصاريف_سفر': 'expense', 'travel_expenses': 'expense', 'reisekosten': 'expense', 'مصاريف_علاج': 'expense', 'كل_سبعتاشر_يوم': 'every_17_days', 'every_seventeen_days': 'every_17_days', 'alle_siebzehn_tage': 'every_17_days', 'كل_سبعتاشر_شهر': 'every_17_months', 'every_seventeen_months': 'every_17_months', 'alle_siebzehn_monate': 'every_17_months', 'كل_تمنتاشر_يوم': 'every_18_days', 'every_eighteen_days': 'every_18_days', 'alle_achtzehn_tage': 'every_18_days', 'كل_سبعين_يوم': 'every_70_days', 'every_seventy_days': 'every_70_days', 'alle_siebzig_tage': 'every_70_days', /* R57 lessons */ 'money_arrived': 'paid', 'payment_went_through': 'paid', 'تمت_عملية_الدفع': 'paid', 'تمت_عمليه_الدفع': 'paid', 'transfer_completed': 'paid', 'التحويل_تم': 'paid', 'استلمت_كاش': 'paid', 'geld_ist_da': 'paid', 'الفلوس_جت': 'paid', 'payment_still_outstanding': 'not_paid', 'لسه_ما_دفعوش': 'not_paid', 'awaiting_transfer': 'not_paid', 'invoice_unpaid': 'not_paid', 'الفاتورة_غير_مدفوعة': 'not_paid', 'الفاتوره_غير_مدفوعه': 'not_paid', 'no_payment_yet': 'not_paid', 'لسه_مفيش_دفع': 'not_paid', 'paid_a_fifth': 'partial', 'دفعت_الخمس': 'partial', 'twenty_percent_paid': 'partial', 'zwanzig_prozent_bezahlt': 'partial', 'دفعت_حتة_منها': 'partial', 'دفعت_حته_منها': 'partial', 'دفع_جزئي_من_المبلغ': 'partial', 'was_in_the_session': 'present', 'كانت_في_السيشن': 'present', 'حضرت_السيشن': 'present', 'joined_the_session': 'present', 'war_in_der_stunde': 'present', 'دخلت_الحصة': 'present', 'دخلت_الحصه': 'present', 'ما_ظهرتش': 'absent', 'غابت_عن_السيشن': 'absent', 'ما_دخلتش_الحصة': 'absent', 'ما_دخلتش_الحصه': 'absent', 'signal_lesson': 'online', 'حصة_سيجنال': 'online', 'حصه_سيجنال': 'online', 'per_signal': 'online', 'حصة_سكايب': 'online', 'حصه_سكايب': 'online', 'per_skype': 'online', 'حصة_أونلاين_على_زووم': 'online', 'حصه_أونلاين_علي_زووم': 'online', 'حصه_اونلاين_علي_زووم': 'online', 'حصة_في_السنتر': 'offline', 'حصه_في_السنتر': 'offline', 'vor_ort_stunde': 'offline', 'حضوري_في_السنتر': 'offline', 'im_zentrum': 'offline', 'حصة_في_المركز': 'offline', 'حصه_في_المركز': 'offline', 'الدرس_اتلغى_النهاردة': 'cancelled', 'الدرس_اتلغي_النهارده': 'cancelled', 'session_was_cancelled': 'cancelled', 'اتكنسلت_الحصة': 'cancelled', 'اتكنسلت_الحصه': 'cancelled', 'unterricht_fällt_aus': 'cancelled', 'no_charge_for_this_lesson': 'exempted', 'الحصة_دي_من_غير_حساب': 'exempted', 'الحصه_دي_من_غير_حساب': 'exempted', 'without_payment': 'exempted', 'بدون_دفع': 'exempted', 'gratis_stunde': 'exempted', 'كل_أربعتاشر_يوم': 'every_14_days', 'كل_اربعتاشر_يوم': 'every_14_days', 'every_fourteen_days': 'every_14_days', 'alle_vierzehn_tage': 'every_14_days', 'كل_أربعتاشر_شهر': 'every_14_months', 'كل_اربعتاشر_شهر': 'every_14_months', 'every_fourteen_months': 'every_14_months', 'alle_vierzehn_monate': 'every_14_months', 'كل_ستاشر_يوم': 'every_16_days', 'every_sixteen_days': 'every_16_days', 'alle_sechzehn_tage': 'every_16_days', 'كل_ستين_يوم': 'every_60_days', 'every_sixty_days': 'every_60_days', 'alle_sechzig_tage': 'every_60_days', 'بيع_مذكرات': 'income', 'notes_sales': 'income', 'skriptverkauf': 'income', 'side_income': 'income', 'دخل_جانبي': 'income', 'صيانة_لابتوب': 'expense', 'صيانه_لابتوب': 'expense', 'laptop_repair': 'expense', 'laptopreparatur': 'expense', 'مصاريف_أكل': 'expense', 'مصاريف_اكل': 'expense', /* R56 lessons */ 'amount_received_in_full': 'paid', 'تم_استلام_المبلغ_كاملا': 'paid', 'received_the_money': 'paid', 'وصلني_المبلغ': 'paid', 'payment_confirmed': 'paid', 'تم_تأكيد_الدفع': 'paid', 'zahlung_bestätigt': 'paid', 'payment_not_yet_received': 'not_paid', 'لسه_الفلوس_ما_وصلتش': 'not_paid', 'still_waiting_for_payment': 'not_paid', 'مستني_الدفع': 'not_paid', 'amount_still_pending': 'not_paid', 'المبلغ_لسه_معلق': 'not_paid', 'paid_a_third': 'partial', 'دفعت_التلت': 'partial', 'paid_one_third': 'partial', 'fifty_percent_paid': 'partial', 'fünfzig_prozent_bezahlt': 'partial', 'دفعت_شوية_منها': 'partial', 'دفعت_شويه_منها': 'partial', 'paid_a_little_of_it': 'partial', 'showed_up_for_class': 'present', 'حضرت_الحصة_كلها': 'present', 'حضرت_الحصه_كلها': 'present', 'كانت_موجودة_في_الحصة': 'present', 'كانت_موجوده_في_الحصه': 'present', 'attended_fully': 'present', 'غابت_عن_الحصة': 'absent', 'غابت_عن_الحصه': 'absent', 'war_abwesend': 'absent', 'ما_جتش_الحصة': 'absent', 'ما_جتش_الحصه': 'absent', 'skipped_the_lesson': 'absent', 'telegram_lesson': 'online', 'حصة_تيليجرام': 'online', 'حصه_تيليجرام': 'online', 'per_telegram': 'online', 'teams_lesson': 'online', 'حصة_تيمز': 'online', 'حصه_تيمز': 'online', 'google_meet_lesson': 'online', 'حصة_وجها_لوجه': 'offline', 'حصه_وجها_لوجه': 'offline', 'vor_ort_unterricht': 'offline', 'lesson_dropped': 'cancelled', 'اتلغت_حصة_النهاردة': 'cancelled', 'اتلغت_حصه_النهارده': 'cancelled', 'unterricht_abgesagt': 'cancelled', 'الحصة_اتكنسلت': 'cancelled', 'الحصه_اتكنسلت': 'cancelled', 'من_غير_مقابل': 'exempted', 'بدون_رسوم': 'exempted', 'مجانا_بالكامل': 'exempted', 'كل_تلاتاشر_يوم': 'every_13_days', 'every_thirteen_days': 'every_13_days', 'alle_dreizehn_tage': 'every_13_days', 'كل_تلاتاشر_شهر': 'every_13_months', 'every_thirteen_months': 'every_13_months', 'alle_dreizehn_monate': 'every_13_months', 'كل_خمستاشر_يوم': 'every_15_days', 'every_fifteen_days': 'every_15_days', 'alle_fünfzehn_tage': 'every_15_days', 'كل_خمسين_يوم': 'every_50_days', 'every_fifty_days': 'every_50_days', 'alle_fünfzig_tage': 'every_50_days', 'extra_income': 'income', 'بيع_كتب': 'income', 'book_sales': 'income', 'buchverkauf': 'income', 'household_expenses': 'expense', 'haushaltskosten': 'expense', 'تصليح_موبايل': 'expense', 'phone_repair': 'expense', 'handyreparatur': 'expense', /* R55 lessons */ 'zahlung_erledigt': 'paid', 'دفعته_خلاص': 'paid', 'paid_successfully': 'paid', 'erfolgreich_bezahlt': 'paid', 'betrag_eingezahlt': 'paid', 'cash_deposited': 'paid', 'أودعت_المبلغ': 'paid', 'اودعت_المبلغ': 'paid', 'balance_still_due': 'not_paid', 'عليها_مبلغ_لسه': 'not_paid', 'outstanding_balance': 'not_paid', 'لسه_ما_خلصش_الحساب': 'not_paid', 'rechnung_noch_offen': 'not_paid', 'المديونيه_لسه_قائمه': 'not_paid', 'المديونية_لسه_قائمة': 'not_paid', 'paid_two_thirds': 'partial', 'zwei_drittel_bezahlt': 'partial', 'دفعت_الربع': 'partial', 'quarter_paid': 'partial', 'ein_viertel_bezahlt': 'partial', 'دفعت_معظمها': 'partial', 'most_of_it_paid': 'partial', 'entered_the_lesson': 'present', 'war_im_unterricht': 'present', 'حضرت_الدرس': 'present', 'attended_the_class': 'present', 'am_unterricht_teilgenommen': 'present', 'nicht_teilgenommen': 'absent', 'ما_حضرتش_الدرس': 'absent', 'missed_the_lesson': 'absent', 'stunde_verpasst': 'absent', 'whatsapp_call_lesson': 'online', 'discord_lesson': 'online', 'حصه_ديسكورد': 'online', 'حصة_ديسكورد': 'online', 'meet_unterricht': 'online', 'حصه_واتساب': 'online', 'حصة_واتساب': 'online', 'per_whatsapp': 'online', 'الحصه_مش_هتتعمل': 'cancelled', 'الحصة_مش_هتتعمل': 'cancelled', 'lesson_will_not_take_place': 'cancelled', 'stunde_entfällt': 'cancelled', 'الدرس_مش_هيتعمل': 'cancelled', 'no_lesson_this_week': 'cancelled', 'مفيش_درس_الأسبوع_ده': 'cancelled', 'أول_حصه_مجانا': 'exempted', 'أول_حصة_مجانا': 'exempted', 'first_lesson_free': 'exempted', 'erste_stunde_gratis': 'exempted', 'حصه_تعارف_مجانيه': 'exempted', 'حصة_تعارف_مجانية': 'exempted', 'intro_lesson_free': 'exempted', 'كل_حداشر_يوم': 'every_11_days', 'every_eleven_days': 'every_11_days', 'alle_elf_tage': 'every_11_days', 'كل_حداشر_شهر': 'every_11_months', 'every_eleven_months': 'every_11_months', 'alle_elf_monate': 'every_11_months', 'كل_اتناشر_شهر': 'every_12_months', 'every_twelve_months': 'every_12_months', 'alle_zwölf_monate': 'every_12_months', 'كل_أربعين_يوم': 'every_40_days', 'كل_اربعين_يوم': 'every_40_days', 'every_forty_days': 'every_40_days', 'alle_vierzig_tage': 'every_40_days', 'هديه_ماليه': 'income', 'هدية_مالية': 'income', 'cash_gift': 'income', 'geldgeschenk': 'income', 'مكافأه_ماليه': 'income', 'مكافأة_مالية': 'income', 'اشتراك_جيم': 'expense', 'gym_membership': 'expense', 'مصاريف_عربيه': 'expense', 'مصاريف_عربية': 'expense', 'car_expenses': 'expense', 'autokosten': 'expense', /* R54 lessons */
  'مدفوع': 'paid', 'مدفوعة': 'paid', 'معلق': 'pending', 'جزئي': 'partial',
  'معفي': 'exempted', 'معفى': 'exempted', 'مكتملة': 'completed',
  'مكتمل': 'completed', 'ملغاة': 'cancelled', 'ملغية': 'cancelled',
  'مجدولة': 'scheduled', 'مؤرشف': 'archived', 'محذوف': 'deleted',
  'دخل': 'income', 'إيراد': 'income',
  'مدفوعه': 'paid', 'المدفوع': 'paid', paid_off: 'paid', 'معفاه': 'exempted', 'المعفي': 'exempted', waived: 'exempted', unpaid: 'not_paid', 'غير_مدفوعة': 'not_paid', 'غير_مدفوعه': 'not_paid', 'لم_يدفع': 'not_paid', 'جزئياً': 'partial', 'جزئيه': 'partial', 'ملغاه': 'cancelled', 'الملغاة': 'cancelled', 'اتلغت': 'cancelled', 'مكتمله': 'completed', 'انتهت': 'completed', 'منتهية': 'completed', 'خلصت': 'completed', finished: 'completed', 'غايب': 'absent', 'غايبة': 'absent', 'الغائب': 'absent', 'متاخر': 'late', 'متاخرة': 'late', 'حاضره': 'present', 'حضوريه': 'offline', 'وجها_لوجه': 'offline', in_person: 'offline', onsite: 'offline', face_to_face: 'offline', 'حضور_شخصي': 'offline', 'عن_بعد': 'online', remote: 'online', virtual: 'online', 'اونلاين': 'online', 'مجدوله': 'scheduled', 'جاريه': 'in_progress', 'جارية': 'in_progress', 'نشطه': 'active', 'مؤرشفه': 'archived', 'محذوفه': 'deleted', 'حاضر': 'present', 'حاضرة': 'present', 'غائب': 'absent', 'غائبة': 'absent', 'متأخر': 'late', 'متأخرة': 'late', 'حضور': 'present', 'غياب': 'absent', 'أونلاين': 'online', 'حضوري': 'offline', 'نشط': 'active', 'نشطة': 'active', 'تم_الدفع': 'paid', 'معفية': 'exempted', 'إعفاء': 'exemption', 'اعفاء': 'exemption', 'مقدم': 'advance_payment', canceled: 'cancelled', 'مسددة': 'paid', 'مسدد': 'paid', 'مسدده': 'paid', 'المسددة': 'paid', 'المسدد': 'paid', 'خالصة': 'paid', 'خالص': 'paid', 'خالصه': 'paid', 'سدد': 'paid', 'تم_السداد': 'paid', settled: 'paid', cleared: 'paid', paid_in_full: 'paid', 'غير_مسددة': 'not_paid', 'غير_مسدد': 'not_paid', 'غير_مسدده': 'not_paid', 'مش_مسدد': 'not_paid', unsettled: 'not_paid', 'مجاناً': 'exempted', 'مجانا': 'exempted', 'مجاني': 'exempted', 'مجانية': 'exempted', 'مجانيه': 'exempted', 'بدون_مقابل': 'exempted', 'بلا_مقابل': 'exempted', free: 'exempted', complimentary: 'exempted', 'معفاة': 'exempted', 'بعذر': 'absent', 'معذور': 'absent', 'معذورة': 'absent', 'معذوره': 'absent', 'غياب_بعذر': 'absent', 'غائب_بعذر': 'absent', 'غائبة_بعذر': 'absent', 'غايب_بعذر': 'absent', 'بدون_عذر': 'absent', 'غير_معذور': 'absent', excused: 'absent', unexcused: 'absent', 'اعتذر': 'absent', 'اعتذار': 'absent', 'مكالمة': 'online', 'مكالمه': 'online', 'فيديو': 'online', 'مكالمة_فيديو': 'online', 'زوم': 'online', zoom: 'online', video: 'online', video_call: 'online', 'حضورية': 'offline', 'جزئية': 'partial', 'مؤرشفة': 'archived', 'محذوفة': 'deleted', 'إلغاء': 'cancelled', 'الغاء': 'cancelled', 'ألغيت': 'cancelled', 'الغيت': 'cancelled', 'منجزة': 'completed', 'منجزه': 'completed', 'أنجزت': 'completed', 'انجزت': 'completed', 'دفعها': 'paid', 'دفعت': 'paid', 'مدفوعاً': 'paid', 'مدفوعا': 'paid', 'سددت': 'paid', 'سددها': 'paid', 'paid_up': 'paid', 'لم_يتم_الدفع': 'not_paid', 'بانتظار_الدفع': 'not_paid', 'مستحق': 'not_paid', 'مستحقة': 'not_paid', 'مستحقه': 'not_paid', 'آجل': 'not_paid', 'اجل': 'not_paid', 'بالآجل': 'not_paid', 'نصف_مدفوع': 'partial', 'مدفوع_جزئياً': 'partial', 'مدفوع_جزئيا': 'partial', 'دفع_جزئي': 'partial', 'half_paid': 'partial', 'partly_paid': 'partial', 'عربون': 'advance_payment', 'دفعة_مقدمة': 'advance_payment', 'دفعه_مقدمه': 'advance_payment', 'مقدماً': 'advance_payment', 'مقدما': 'advance_payment', 'deposit': 'advance_payment', 'حضر': 'present', 'حضرت': 'present', 'موجود': 'present', 'موجودة': 'present', 'موجوده': 'present', 'غاب': 'absent', 'غابت': 'absent', 'لم_يحضر': 'absent', 'لم_تحضر': 'absent', 'غير_حاضر': 'absent', 'مش_حاضر': 'absent', 'ما_حضرش': 'absent', 'محضرش': 'absent', 'no_show': 'absent', 'تأخر': 'late', 'تاخر': 'late', 'تأخرت': 'late', 'وصل_متأخر': 'late', 'حاضر_متأخر': 'late', 'اون_لاين': 'online', 'أون_لاين': 'online', 'إنترنت': 'online', 'انترنت': 'online', 'internet': 'online', 'بالزوم': 'online', 'google_meet': 'online', 'جوجل_ميت': 'online', 'وجهاً_لوجه': 'offline', 'بالحضور': 'offline', 'شخصياً': 'offline', 'شخصيا': 'offline', 'حضور_فعلي': 'offline', 'اكتملت': 'completed', 'اكتمل': 'completed', 'تمت_الحصة': 'completed', 'خلصت_الحصة': 'completed', 'done': 'completed', 'ended': 'completed', 'تم_الإلغاء': 'cancelled', 'تم_الالغاء': 'cancelled', 'ألغيت_الحصة': 'cancelled', 'الغيت_الحصة': 'cancelled', 'اتحذفت': 'deleted', 'انحذفت': 'deleted', 'حذفت': 'deleted', 'أرشفت': 'archived', 'ارشفت': 'archived', 'في_الأرشيف': 'archived', 'قادمة': 'scheduled', 'قادمه': 'scheduled', 'مقررة': 'scheduled', 'مقرره': 'scheduled', 'upcoming': 'scheduled', 'قيد_التحصيل': 'pending', 'بانتظار': 'pending', 'بدأت': 'in_progress', 'بدات': 'in_progress', 'شغالة': 'in_progress', 'شغاله': 'in_progress', 'started': 'in_progress', 'ongoing': 'in_progress', 'كل_حصة': 'per_lesson', 'بالجلسة': 'per_lesson', 'شهرياً': 'monthly', 'شهريا': 'monthly', 'أسبوعياً': 'weekly', 'اسبوعيا': 'weekly', 'سنوياً': 'yearly', 'يومياً': 'daily', 'تم_التحصيل': 'paid', 'محصلة': 'paid', 'محصل': 'paid', 'قبضت': 'paid', 'تم_القبض': 'paid', 'مدفوع_بالكامل': 'paid', 'دفع_بالكامل': 'paid', 'سدد_بالكامل': 'paid', 'تم_استلام_المبلغ': 'paid', 'المدفوعة': 'paid', 'fully_paid': 'paid', 'payment_received': 'paid', 'prepaid': 'paid', 'مدفوع_مقدماً': 'paid', 'مش_دافع': 'not_paid', 'ما_دفعش': 'not_paid', 'مادفعش': 'not_paid', 'لم_يسدد': 'not_paid', 'ما_سددش': 'not_paid', 'مديون': 'not_paid', 'مديونة': 'not_paid', 'عليه_فلوس': 'not_paid', 'مش_مدفوعة': 'not_paid', 'متأخر_في_الدفع': 'not_paid', 'outstanding': 'not_paid', 'overdue': 'not_paid', 'معفيه': 'exempted', 'إعفاء_كامل': 'exempted', 'اعفاء_كامل': 'exempted', 'خصم_كامل': 'exempted', 'free_of_charge': 'exempted', 'no_charge': 'exempted', 'بدون_فلوس': 'exempted', 'من_غير_فلوس': 'exempted', 'على_حسابي': 'exempted', 'دفع_جزء': 'partial', 'جزء_مدفوع': 'partial', 'دفعة_جزئية': 'partial', 'سدد_جزء': 'partial', 'نص_المبلغ': 'partial', 'part_paid': 'partial', 'partially': 'partial', 'دفعة_أولى': 'advance_payment', 'دفعة_اولى': 'advance_payment', 'قسط_مقدم': 'advance_payment', 'مقدم_الحجز': 'advance_payment', 'رصيد_مقدم': 'advance_payment', 'تحت_الحساب': 'advance_payment', 'advance': 'advance_payment', 'دخل_الحصة': 'present', 'دخلت': 'present', 'انضم': 'present', 'انضمت': 'present', 'حضر_الحصة': 'present', 'joined': 'present', 'attended': 'present', 'ماجاش': 'absent', 'ما_جاش': 'absent', 'مجاش': 'absent', 'ما_حضرتش': 'absent', 'تغيب': 'absent', 'تغيبت': 'absent', 'متغيب': 'absent', 'متغيبة': 'absent', 'فاتته_الحصة': 'absent', 'فاتتها_الحصة': 'absent', 'مريض': 'absent', 'مريضة': 'absent', 'عيان': 'absent', 'عيانة': 'absent', 'sick': 'absent', 'جه_متأخر': 'late', 'جت_متأخرة': 'late', 'دخل_متأخر': 'late', 'دخلت_متأخرة': 'late', 'arrived_late': 'late', 'على_الزوم': 'online', 'عن_طريق_الزوم': 'online', 'عبر_الإنترنت': 'online', 'teams': 'online', 'microsoft_teams': 'online', 'تيمز': 'online', 'skype': 'online', 'سكايب': 'online', 'مكالمة_صوتية': 'online', 'هاتفي': 'online', 'في_السنتر': 'offline', 'بالسنتر': 'offline', 'سنتر': 'offline', 'حضور_في_السنتر': 'offline', 'in_centre': 'offline', 'لغيت': 'cancelled', 'لغيتها': 'cancelled', 'ألغيتها': 'cancelled', 'اتكنسلت': 'cancelled', 'كنسلت': 'cancelled', 'ملغيه': 'cancelled', 'الملغية': 'cancelled', 'تم_إلغاؤها': 'cancelled', 'تم_الغاؤها': 'cancelled', 'اتلغت_الحصة': 'cancelled', 'خلصنا': 'completed', 'خلصنا_الحصة': 'completed', 'الحصة_خلصت': 'completed', 'منتهيه': 'completed', 'المنتهية': 'completed', 'taught': 'completed', 'محجوزة': 'scheduled', 'محددة': 'scheduled', 'مخططة': 'scheduled', 'booked': 'scheduled', 'planned': 'scheduled', 'بدأنا': 'in_progress', 'شغالين': 'in_progress', 'في_الحصة': 'in_progress', 'live': 'in_progress', 'جاري': 'in_progress', 'إيرادات': 'income', 'مدخول': 'income', 'مقبوضات': 'income', 'إيداع': 'income', 'ايداع': 'income', 'راتب': 'income', 'مرتب': 'income', 'نفقات': 'expense', 'سحب': 'expense', 'withdrawal': 'expense', 'حوالة': 'transfer', 'تحويل_بنكي': 'transfer', 'ربع_سنوي': 'quarterly', 'نصف_سنوي': 'semiannual', 'half_yearly': 'semiannual', 'كل_أسبوعين': 'biweekly', 'كل_اسبوعين': 'biweekly', 'كل_شهرين': 'every_2_months', 'مرتين_شهريا': 'semimonthly', 'مرتين_في_الشهر': 'semimonthly', 'twice_monthly': 'semimonthly', 'المسدده': 'paid', 'الملغاه': 'cancelled', 'غائبه': 'absent', 'متأخره': 'late', 'مكالمه_فيديو': 'online', 'غائبه_بعذر': 'absent', 'تمت_الحصه': 'completed', 'خلصت_الحصه': 'completed', 'ألغيت_الحصه': 'cancelled', 'الغيت_الحصه': 'cancelled', 'كل_حصه': 'per_lesson', 'بالجلسه': 'per_lesson', 'باقه': 'package', 'محفظه': 'wallet', 'تسويه': 'adjustment', 'أسبوعيا': 'weekly', 'سنويا': 'yearly', 'يوميا': 'daily', 'محصله': 'paid', 'المدفوعه': 'paid', 'مدفوع_مقدما': 'paid', 'مديونه': 'not_paid', 'مش_مدفوعه': 'not_paid', 'علي_حسابي': 'exempted', 'دفعه_جزئيه': 'partial', 'دفعه_أولي': 'advance_payment', 'دفعه_اولي': 'advance_payment', 'دخل_الحصه': 'present', 'حضر_الحصه': 'present', 'متغيبه': 'absent', 'فاتته_الحصه': 'absent', 'فاتتها_الحصه': 'absent', 'مريضه': 'absent', 'عيانه': 'absent', 'جت_متأخره': 'late', 'دخلت_متأخره': 'late', 'علي_الزوم': 'online', 'مكالمه_صوتيه': 'online', 'الملغيه': 'cancelled', 'اتلغت_الحصه': 'cancelled', 'خلصنا_الحصه': 'completed', 'الحصه_خلصت': 'completed', 'المنتهيه': 'completed', 'محجوزه': 'scheduled', 'محدده': 'scheduled', 'مخططه': 'scheduled', 'في_الحصه': 'in_progress', 'حواله': 'transfer', 'جزئيا': 'partial', 'غايبه': 'absent', 'متاخره': 'late', 'bezahlt': 'paid', 'vorausbezahlt': 'paid', 'unbezahlt': 'not_paid', 'nicht_bezahlt': 'not_paid', 'offen': 'not_paid', 'fällig': 'not_paid', 'faellig': 'not_paid', 'befreit': 'exempted', 'kostenlos': 'exempted', 'gratis': 'exempted', 'teilzahlung': 'partial', 'teilweise_bezahlt': 'partial', 'anzahlung': 'advance_payment', 'abgesagt': 'cancelled', 'ausgefallen': 'cancelled', 'stattgefunden': 'completed', 'abgeschlossen': 'completed', 'geplant': 'scheduled', 'anwesend': 'present', 'abwesend': 'absent', 'krank': 'absent', 'entschuldigt': 'absent', 'verspätet': 'late', 'präsenz': 'offline', 'praesenz': 'offline', 'المكتمله': 'completed', 'الحاضر': 'present', 'الحاضره': 'present', 'الغائبه': 'absent', 'المتأخر': 'late', 'المعلق': 'pending', 'المؤرشف': 'archived', 'المحذوف': 'deleted', 'النشط': 'active', 'المجدوله': 'scheduled', 'الجاريه': 'in_progress', 'الجزئي': 'partial', 'مدفوعين': 'paid', 'مسددين': 'paid', 'حاضرين': 'present', 'غائبين': 'absent', 'مكتملين': 'completed', 'ملغيين': 'cancelled', 'معفيين': 'exempted', 'متأخرين': 'late', 'استلمت': 'paid', 'وصلني': 'paid', 'تم_الاستلام': 'paid', 'وصل_المبلغ': 'paid', 'دفع_كامل': 'paid', 'سداد_كامل': 'paid', 'تم_الدفع_بنجاح': 'paid', 'خدت_الفلوس': 'paid', 'لسه_ما_دفعش': 'not_paid', 'لسا_مدفعش': 'not_paid', 'باقي_عليه': 'not_paid', 'عليه_مبلغ': 'not_paid', 'دفع_النص': 'partial', 'دفعت_النص': 'partial', 'دفع_نصف_المبلغ': 'partial', 'مجامله': 'exempted', 'ايراد': 'income', 'أرباح': 'income', 'ارباح': 'income', 'einnahmen': 'income', 'einnahme': 'income', 'مصروف': 'expense', 'مصروفات': 'expense', 'مصاريف': 'expense', 'خساره': 'expense', 'ausgaben': 'expense', 'ausgabe': 'expense', 'تحويل': 'transfer', 'überweisung': 'transfer', 'ueberweisung': 'transfer', 'نقدي': 'cash', 'كاش': 'cash', 'bar': 'cash', 'بنك': 'bank', 'سنوي': 'yearly', 'يومي': 'daily', 'كل_شهر': 'monthly', 'كل_أسبوع': 'weekly', 'كل_اسبوع': 'weekly', 'كل_يوم': 'daily', 'كل_سنه': 'yearly', 'نصف_شهري': 'semimonthly', 'fortnightly': 'biweekly', 'every_two_weeks': 'biweekly', 'täglich': 'daily', 'wöchentlich': 'weekly', 'monatlich': 'monthly', 'jährlich': 'yearly', 'vierteljährlich': 'quarterly', 'halbjährlich': 'semiannual', 'مؤجله': 'scheduled', 'مؤجل': 'scheduled', 'المؤجله': 'scheduled', 'اتأجلت': 'scheduled', 'تأجيل': 'scheduled', postponed: 'scheduled', rescheduled: 'scheduled', deferred: 'scheduled', verschoben: 'scheduled', verlegt: 'scheduled', held: 'completed', conducted: 'completed', delivered: 'completed', gehalten: 'completed', 'durchgeführt': 'completed', paid_in_cash: 'paid', cash_paid: 'paid', received: 'paid', collected: 'paid', settled_up: 'paid', erhalten: 'paid', eingegangen: 'paid', partially_paid: 'partial', comped: 'exempted', in_arrears: 'not_paid', balance_due: 'not_paid', amount_due: 'not_paid', 'überfällig': 'not_paid', ueberfaellig: 'not_paid', ausstehend: 'not_paid', payment_pending: 'pending', tardy: 'late', on_time: 'present', 'pünktlich': 'present', puenktlich: 'present', absentee: 'absent', unentschuldigt: 'absent', fehlend: 'absent', distance_learning: 'online', e_learning: 'online', webinar: 'online', on_campus: 'offline', at_center: 'offline', at_centre: 'offline', classroom: 'offline', 'في_الفصل': 'offline', 'بالمدرسه': 'offline', salary: 'income', bonus: 'income', 'مكافأه': 'income', 'استرداد': 'income', rent: 'expense', 'إيجار': 'expense', 'ايجار': 'expense', 'فواتير': 'expense', 'مواصلات': 'expense', every_month: 'monthly', every_week: 'weekly', every_day: 'daily', every_year: 'yearly', alle_zwei_wochen: 'biweekly', zweimal_monatlich: 'semimonthly', '14_tägig': 'biweekly', 'كل_يومين': 'every_2_days', 'مرتين_في_الأسبوع': 'twice_weekly', 'مرتين_في_الاسبوع': 'twice_weekly', 'مرتين_أسبوعيا': 'twice_weekly', 'مرتين_اسبوعيا': 'twice_weekly', twice_a_week: 'twice_weekly', cancelled_by_student: 'cancelled', cancelled_by_teacher: 'cancelled', cancelled_by_parent: 'cancelled', canceled_by_student: 'cancelled', canceled_by_teacher: 'cancelled', canceled_by_parent: 'cancelled', in_session: 'in_progress', left_early: 'present', 'مشي_بدري': 'present', 'حضر_نص_الحصه': 'present', partial_attendance: 'present', refunded: 'not_paid', void: 'not_paid', voided: 'not_paid', 'تم_الاسترداد': 'not_paid', charged: 'not_paid', invoiced: 'not_paid', billed: 'not_paid', to_be_paid: 'not_paid', yet_to_pay: 'not_paid', pay_later: 'not_paid', 'لسه_هيدفع': 'not_paid', 'هيدفع_بعدين': 'not_paid', waived_fee: 'exempted', fee_waived: 'exempted', on_hold: 'pending', paused: 'pending', frozen: 'pending', 'معلقه': 'pending', 'موقوفه': 'pending', 'مجمده': 'pending', every_2_weeks: 'biweekly', every_other_week: 'biweekly', alle_2_wochen: 'biweekly', every_fortnight: 'biweekly', every_other_month: 'every_2_months', semi_annual: 'semiannual', 'كل_نصف_سنه': 'semiannual', 'كل_ربع_سنه': 'quarterly', jeden_monat: 'monthly', jede_woche: 'weekly', jeden_tag: 'daily', jedes_jahr: 'yearly', '3_times_a_week': 'thrice_weekly', three_times_a_week: 'thrice_weekly', 'ثلاث_مرات_أسبوعيا': 'thrice_weekly', 'ثلاث_مرات_اسبوعيا': 'thrice_weekly', 'كل_٣_أيام': 'every_3_days', 'كل_3_أيام': 'every_3_days', 'كل_٣_ايام': 'every_3_days', 'كل_3_ايام': 'every_3_days', 'كل_ثلاثه_أيام': 'every_3_days', 'كل_ثلاثه_ايام': 'every_3_days', gift: 'income', 'هديه': 'income', commission: 'income', 'عموله': 'income', taxes: 'expense', 'ضرائب': 'expense', insurance: 'expense', 'تأمين': 'expense', subscription: 'expense', 'اشتراك': 'expense', utilities: 'expense', 'مرافق': 'expense', 'كهرباء': 'expense', food: 'expense', 'طعام': 'expense', health: 'expense', 'علاج': 'expense', shopping: 'expense', 'تسوق': 'expense', travel: 'expense', 'سفر': 'expense', fees: 'expense', 'رسوم': 'expense', penalty: 'expense', 'غرامه': 'expense', donation: 'expense', 'تبرع': 'expense', fully_settled: 'paid', all_paid: 'paid', payment_complete: 'paid', payment_completed: 'paid', balance_cleared: 'paid', zero_balance: 'paid', no_balance_due: 'paid', nothing_due: 'paid', 'تمت_التسويه': 'paid', 'اتسددت': 'paid', 'اتسدد': 'paid', 'خلص_اللي_عليه': 'paid', 'خلصت_اللي_عليها': 'paid', 'مفيش_عليه_حاجه': 'paid', 'مفيش_عليها_حاجه': 'paid', overpaid: 'paid', 'دفع_زياده': 'paid', 'دفعت_زياده': 'paid', awaiting_payment: 'not_paid', pending_payment: 'not_paid', due_now: 'not_paid', will_pay: 'not_paid', promised_to_pay: 'not_paid', 'وعد_يدفع': 'not_paid', 'وعدت_تدفع': 'not_paid', 'لسه_عليه': 'not_paid', 'لسه_عليها': 'not_paid', 'متبقي_عليه': 'not_paid', 'متبقي_عليها': 'not_paid', refunded_to_parent: 'not_paid', partly_settled: 'partial', 'دفع_جزء_من_المبلغ': 'partial', 'دفعت_جزء_من_المبلغ': 'partial', 'سدد_نصها': 'partial', 'سددت_نصها': 'partial', partially_refunded: 'partial', scholarship: 'exempted', 'منحه': 'exempted', 'منحه_كامله': 'exempted', on_the_house: 'exempted', 'ضيافه': 'exempted', courtesy: 'exempted', called_off: 'cancelled', no_lesson: 'cancelled', 'مفيش_حصه': 'cancelled', 'ما_فيش_حصه': 'cancelled', lesson_done: 'completed', wrapped_up: 'completed', 'تمت_الحصه_بنجاح': 'completed', to_be_held: 'scheduled', 'لسه_هتتاخد': 'scheduled', 'لسه_هيتاخد': 'scheduled', came_late: 'late', 'وصلت_متأخره': 'late', 'وصلت_متاخره': 'late', excused_absence: 'absent', 'غياب_مبرر': 'absent', 'من_البيت': 'online', in_the_classroom: 'offline', cashback: 'income', groceries: 'expense', transportation: 'expense', medical: 'expense', education: 'expense', clothing: 'expense', entertainment: 'expense', charity: 'expense', loan_repayment: 'expense', 'زكاه': 'expense', 'صدقه': 'expense', 'بقاله': 'expense', 'أدويه': 'expense', 'ادويه': 'expense', 'ملابس': 'expense', 'ترفيه': 'expense', 'قسط': 'expense', 'مصاريف_مدرسه': 'expense', twice_a_month: 'semimonthly', once_a_week: 'weekly', once_a_month: 'monthly', 'مره_في_الأسبوع': 'weekly', 'مره_في_الاسبوع': 'weekly', 'مره_في_الشهر': 'monthly', einmal_pro_woche: 'weekly', einmal_im_monat: 'monthly', zweimal_im_monat: 'semimonthly', every_quarter: 'quarterly', twice_a_year: 'semiannual', 'مرتين_في_السنه': 'semiannual', 'تم_الدفع_بالكامل': 'paid', beglichen: 'paid', ausgeglichen: 'paid', unpaid_balance: 'not_paid', still_owes: 'not_paid', 'لسه_مدفعش': 'not_paid', noch_offen: 'not_paid', paid_half: 'partial', 'دفع_النصف': 'partial', 'fällt_aus': 'cancelled', faellt_aus: 'cancelled', fertig: 'completed', 'الجايه': 'scheduled', bevorstehend: 'scheduled', arrived_on_time: 'present', 'حضر_في_معاده': 'present', via_zoom: 'online', per_zoom: 'online', 'علي_زووم': 'online', vor_ort: 'offline', alle_zwei_monate: 'every_2_months', semi_monthly: 'semimonthly', once_a_year: 'yearly', einmal_pro_jahr: 'yearly', '4_times_a_month': 'four_times_monthly', four_times_a_month: 'four_times_monthly', 'أربع_مرات_في_الشهر': 'four_times_monthly', 'اربع_مرات_في_الشهر': 'four_times_monthly', interest: 'income', 'فوائد': 'income', dividend: 'income', pension: 'income', 'معاش': 'income', mortgage: 'expense', 'بنزين': 'expense', fuel: 'expense', parking: 'expense', 'صيانه': 'expense', maintenance: 'expense', 'حضانه': 'expense', childcare: 'expense', 'فاتوره': 'expense', bill: 'expense', 'كهربا': 'expense', 'مياه': 'expense', 'غاز': 'expense', 'تم_تحويل_المبلغ': 'paid', 'حول_المبلغ': 'paid', 'المبلغ_وصل': 'paid', 'استلمت_المبلغ': 'paid', cash_received: 'paid', money_received: 'paid', transfer_received: 'paid', 'لم_يتم_السداد': 'not_paid', payment_outstanding: 'not_paid', balance_outstanding: 'not_paid', still_to_pay: 'not_paid', offener_betrag: 'not_paid', noch_zu_zahlen: 'not_paid', 'غير_مسدد_بعد': 'not_paid', 'دفع_جزء_وباقي_جزء': 'partial', partial_payment_made: 'partial', paid_part: 'partial', 'معفي_من_الدفع': 'exempted', 'لا_يوجد_مبلغ_مستحق': 'exempted', no_fee: 'exempted', fee_exempt: 'exempted', 'gebührenfrei': 'exempted', 'الحصه_اتلغت': 'cancelled', lesson_cancelled: 'cancelled', session_cancelled: 'cancelled', wurde_abgesagt: 'cancelled', findet_nicht_statt: 'cancelled', lesson_finished: 'completed', session_completed: 'completed', 'انتهت_الحصه': 'completed', 'الحصه_انتهت': 'completed', lesson_scheduled: 'scheduled', 'الحصه_الجايه': 'scheduled', steht_an: 'scheduled', was_present: 'present', 'كان_حاضر': 'present', 'حضرت_الحصه': 'present', 'تأخرت_عن_الحصه': 'late', late_arrival: 'late', 'kam_zu_spät': 'late', 'كان_غائب': 'absent', 'لم_يحضر_الحصه': 'absent', was_absent: 'absent', nicht_erschienen: 'absent', online_via_zoom: 'online', zoom_lesson: 'online', 'حصه_أونلاين': 'online', per_video: 'online', 'über_zoom': 'online', via_meet: 'online', 'حصه_حضوريه': 'offline', in_person_lesson: 'offline', offline_lesson: 'offline', im_klassenzimmer: 'offline', 'في_المدرسه': 'offline', every_other_day: 'every_2_days', alle_zwei_tage: 'every_2_days', every_two_months: 'every_2_months', '3_times_a_month': 'three_times_monthly', three_times_a_month: 'three_times_monthly', every_half_year: 'semiannual', semi_annually: 'semiannual', alle_zwei_jahre: 'every_2_years', 'كل_سنتين': 'every_2_years', once_every_two_years: 'every_2_years', alle_drei_wochen: 'every_3_weeks', dreimal_pro_woche: 'thrice_weekly', every_six_months: 'every_6_months', 'عائد': 'income', rental_income: 'income', salary_payment: 'income', 'مرتب_شهري': 'income', supermarket: 'expense', 'سوبر_ماركت': 'expense', restaurant: 'expense', 'مطعم': 'expense', coffee: 'expense', 'قهوه': 'expense', taxi: 'expense', 'تاكسي': 'expense', pharmacy: 'expense', 'صيدليه': 'expense', doctor: 'expense', 'دكتور': 'expense', hospital: 'expense', 'مستشفي': 'expense', internet_bill: 'expense', 'اشتراك_إنترنت': 'expense', mobile_recharge: 'expense', 'شحن_موبايل': 'expense', books: 'expense', 'كتب': 'expense', printing: 'expense', 'طباعه': 'expense', car_repair: 'expense', 'تصليح_العربيه': 'expense', rent_payment: 'expense', 'دفع_الإيجار': 'expense', 'هدايا': 'expense', gifts: 'expense', 'تم_دفع_المبلغ': 'paid', 'دفع_المبلغ_كامل': 'paid', paid_the_amount: 'paid', payment_done: 'paid', 'تم_تحويل_الفلوس': 'paid', 'وصل_التحويل': 'paid', 'überwiesen': 'paid', zahlung_erhalten: 'paid', 'المبلغ_لم_يصل': 'not_paid', 'لسه_ما_وصلش': 'not_paid', not_received_yet: 'not_paid', zahlung_ausstehend: 'not_paid', rechnung_offen: 'not_paid', 'دفع_جزء_من_الفلوس': 'partial', 'جزء_اتدفع': 'partial', half_payment: 'partial', teilbetrag_bezahlt: 'partial', 'من_غير_ما_يدفع': 'exempted', kostenfrei: 'exempted', 'ohne_gebühr': 'exempted', fee_free: 'exempted', 'تم_إلغاء_الحصه': 'cancelled', lesson_was_cancelled: 'cancelled', 'stunde_fällt_aus': 'cancelled', 'الحصه_تمت': 'completed', lesson_over: 'completed', stunde_beendet: 'completed', 'الحصه_القادمه': 'scheduled', upcoming_lesson: 'scheduled', 'nächste_stunde': 'scheduled', 'حضر_في_الوقت': 'present', was_there: 'present', war_da: 'present', 'جاء_متأخر': 'late', 'verspätet_gekommen': 'late', 'ما_حضرش_الحصه': 'absent', did_not_attend: 'absent', nicht_da: 'absent', fehlte: 'absent', 'عن_طريق_الإنترنت': 'online', via_internet: 'online', online_lesson: 'online', im_online_unterricht: 'online', face_to_face_lesson: 'offline', 'حضور_في_المدرسه': 'offline', every_ten_days: 'every_10_days', alle_zehn_tage: 'every_10_days', 'كل_عشره_أيام': 'every_10_days', 'كل_عشره_ايام': 'every_10_days', 'alle_fünf_wochen': 'every_5_weeks', once_every_three_months: 'every_3_months', 'كل_ثلاثه_شهور': 'every_3_months', four_times_a_week: 'four_times_weekly', 'أربع_مرات_أسبوعيا': 'four_times_weekly', 'اربع_مرات_اسبوعيا': 'four_times_weekly', viermal_pro_woche: 'four_times_weekly', every_eighteen_months: 'every_18_months', alle_sechs_monate: 'every_6_months', freelance_income: 'income', 'دخل_إضافي': 'income', 'بيع': 'income', sales: 'income', bus_fare: 'expense', haircut: 'expense', 'حلاقه': 'expense', gym: 'expense', 'جيم': 'expense', petrol: 'expense', school_fees: 'expense', 'مصاريف_المدرسه': 'expense', water_bill: 'expense', 'فاتوره_المياه': 'expense', electricity: 'expense', 'سدد_المبلغ_بالكامل': 'paid', 'خلص_الحساب': 'paid', 'حسابه_خالص': 'paid', paid_the_full_amount: 'paid', fully_paid_up: 'paid', alles_bezahlt: 'paid', betrag_beglichen: 'paid', 'الفلوس_وصلت': 'paid', 'استلمت_الفلوس': 'paid', 'سدد_اللي_عليه': 'paid', 'دفع_اللي_عليه_كله': 'paid', 'ما_عليهوش_حاجه': 'paid', 'رصيده_صفر': 'paid', 'تمت_المحاسبه': 'paid', 'لسه_عليه_فلوس': 'not_paid', 'لسه_مديون': 'not_paid', 'في_ذمته': 'not_paid', outstanding_amount: 'not_paid', betrag_offen: 'not_paid', 'لم_يسدد_بعد': 'not_paid', 'ما_دفعش_لسه': 'not_paid', 'الفلوس_ما_وصلتش': 'not_paid', 'التحويل_ما_وصلش': 'not_paid', waiting_for_payment: 'not_paid', 'في_انتظار_التحويل': 'not_paid', 'سدد_نصف_المبلغ': 'partial', paid_half_the_amount: 'partial', paid_partly: 'partial', 'جزء_من_المبلغ_اتدفع': 'partial', 'دفع_العربون': 'advance_payment', deposit_paid: 'advance_payment', anzahlung_geleistet: 'advance_payment', 'مجاني_تماما': 'exempted', completely_free: 'exempted', lesson_cancelled_today: 'cancelled', stunde_abgesagt: 'cancelled', 'اتأجلت_الحصه': 'scheduled', 'تأجيل_الحصه': 'scheduled', lesson_postponed: 'scheduled', 'الحصه_اتأجلت_لبكره': 'scheduled', stunde_vorbei: 'completed', 'حصه_مجدوله': 'scheduled', 'معاد_الحصه_الجايه': 'scheduled', lesson_booked: 'scheduled', terminiert: 'scheduled', gebucht: 'scheduled', 'حصه_محجوزه': 'scheduled', present_today: 'present', 'تأخر_عن_الحصه': 'late', 'zu_spät': 'late', 'غاب_عن_الحصه': 'absent', absent_today: 'absent', 'مش_موجود': 'absent', remote_lesson: 'online', virtuell: 'online', 'علي_زوم': 'online', semiannually: 'semiannual', twice_yearly: 'semiannual', annually: 'yearly', 'ثلاث_مرات_شهريا': 'three_times_monthly', 'ثلاث_مرات_في_الشهر': 'three_times_monthly', dreimal_im_monat: 'three_times_monthly', rent_income: 'income', 'إيجار_وارد': 'income', 'ايجار_وارد': 'income', refund_received: 'income', 'هديه_وارده': 'income', transport: 'expense', uber: 'expense', 'أوبر': 'expense', medicine: 'expense', 'دواء': 'expense', 'طبيب': 'expense', clothes: 'expense', shoes: 'expense', 'حذاء': 'expense', 'فاتوره_النت': 'expense', phone_bill: 'expense', 'فاتوره_الموبايل': 'expense', stationery: 'expense', 'أدوات_مكتبيه': 'expense', zakat: 'expense', 'سداد_قرض': 'expense', tuition: 'expense', 'مصروفات_دراسيه': 'expense', 'خلصت_حسابها': 'paid', 'حسابها_خلص': 'paid', 'خلص_حسابه': 'paid', paid_in_full_today: 'paid', rechnung_bezahlt: 'paid', 'تم_إرسال_المبلغ': 'paid', 'وصلني_التحويل': 'paid', 'سددت_حسابها': 'paid', 'لسه_ما_سددش': 'not_paid', 'لسه_ما_سددتش': 'not_paid', 'مبلغ_مستحق': 'not_paid', 'الدفع_لم_يصل': 'not_paid', 'دفع_نص': 'partial', 'سددت_نص': 'partial', paid_a_portion: 'partial', 'الحصه_فاتت': 'completed', 'حاضر_النهارده': 'present', 'حاضره_النهارده': 'present', nicht_anwesend: 'absent', online_class: 'online', 'وجه_لوجه': 'offline', 'أسبوع_وأسبوع_لا': 'biweekly', 'كل_أسبوعين_مره': 'biweekly', zweimal_wöchentlich: 'twice_weekly', '٣_مرات_أسبوعيا': 'thrice_weekly', dreimal_wöchentlich: 'thrice_weekly', 'كل_ست_شهور': 'semiannual', 'راتب_وارد': 'income', gehalt: 'income', 'prämie': 'income', 'فوايد_بنك': 'income', zinsen: 'income', lebensmittel: 'expense', electricity_bill: 'expense', 'فاتوره_الكهربا': 'expense', stromrechnung: 'expense', 'فاتوره_الميه': 'expense', wasserrechnung: 'expense', miete: 'expense', benzin: 'expense', doctor_visit: 'expense', arzt: 'expense', apotheke: 'expense', schulgeld: 'expense', tax: 'expense', 'ضرايب': 'expense', steuer: 'expense', versicherung: 'expense', spende: 'expense', repair: 'expense', 'تصليح': 'expense', reparatur: 'expense', friseur: 'expense', 'حولت_الفلوس': 'paid', 'دفعت_كله': 'paid', 'خلاص_دفعت': 'paid', bezahlt_worden: 'paid', geld_erhalten: 'paid', all_paid_up: 'paid', 'أنهت_الدفع': 'paid', 'انهت_الدفع': 'paid', 'لسه_مديونه': 'not_paid', 'عليها_فلوس': 'not_paid', 'المبلغ_لسه_ما_وصلش': 'not_paid', 'ما_وصلش_الدفع': 'not_paid', 'لسه_عليها_حساب': 'not_paid', 'لم_يتم_الدفع_بعد': 'not_paid', 'دفعت_شويه': 'partial', 'جزء_من_المبلغ': 'partial', paid_some: 'partial', 'كانت_موجوده_النهارده': 'present', anwesend_gewesen: 'present', 'ما_جاتش': 'absent', 'غابت_النهارده': 'absent', 'präsenzunterricht': 'offline', stunde_gehalten: 'completed', 'يوم_ويوم_لا': 'every_2_days', jeden_zweiten_tag: 'every_2_days', every_two_days: 'every_2_days', 'كل_تلات_أيام': 'every_3_days', 'كل_تلات_ايام': 'every_3_days', 'نص_سنوي': 'semiannual', provision: 'income', gewinn: 'income', mieteinnahme: 'income', verkauf: 'income', geschenk: 'income', fahrtkosten: 'expense', 'أكل': 'expense', essen: 'expense', kleidung: 'expense', 'موبايل': 'expense', handy: 'expense', 'bücher': 'expense', abo: 'expense', fitnessstudio: 'expense', 'zahlung_eingegangen': 'paid', 'betrag_erhalten': 'paid', 'paid_completely': 'paid', 'vollständig_bezahlt': 'paid', 'اتحصل_المبلغ': 'paid', 'حولت_المبلغ_كامل': 'paid', 'دفعت_الحساب_كله': 'paid', 'لسه_ما_دفعتش': 'not_paid', 'ما_سددتش': 'not_paid', 'لم_تسدد_بعد': 'not_paid', 'offene_rechnung': 'not_paid', 'owes_money': 'not_paid', 'الدفع_متأخر': 'not_paid', 'لسه_الحساب_مفتوح': 'not_paid', 'دفعت_جزء': 'partial', 'سددت_جزء': 'partial', 'partial_payment': 'partial', 'سداد_جزئي': 'partial', 'دفعت_شويه_من_الحساب': 'partial', 'جات_النهارده': 'present', 'كانت_حاضره': 'present', 'war_anwesend': 'present', 'attended_today': 'present', 'showed_up': 'present', 'غايبه_النهارده': 'absent', 'مش_موجوده_النهارده': 'absent', 'war_nicht_da': 'absent', 'failed_to_attend': 'absent', 'fernunterricht': 'online', 'online_unterricht': 'online', 'في_المركز': 'offline', 'stunde_stattgefunden': 'completed', 'unterricht_gehalten': 'completed', 'lesson_held': 'completed', 'الحصه_اتعملت': 'completed', 'تم_عقد_الحصه': 'completed', 'lesson_called_off': 'cancelled', 'كل_أربع_أيام': 'every_4_days', 'كل_اربع_ايام': 'every_4_days', 'alle_drei_tage': 'every_3_days', 'every_three_days': 'every_3_days', 'كل_خمس_أيام': 'every_5_days', 'كل_خمس_ايام': 'every_5_days', 'alle_fünf_tage': 'every_5_days', 'every_five_days': 'every_5_days', 'zweimal_pro_woche': 'twice_weekly', 'كل_تلات_شهور': 'quarterly', 'كل_نص_شهر': 'semimonthly', 'zuschuss': 'income', 'دعم': 'income', 'rückerstattung': 'income', 'dividende': 'income', 'أرباح_أسهم': 'income', 'nebeneinkommen': 'income', 'honorar': 'income', 'أتعاب': 'income', 'fahrkarte': 'expense', 'kaffee': 'expense', 'gasrechnung': 'expense', 'فاتوره_الغاز': 'expense', 'wartung': 'expense', 'büromaterial': 'expense', 'druckkosten': 'expense', 'werbung': 'expense', 'إعلانات': 'expense', 'تسويق': 'expense', 'marketing': 'expense', 'وقود': 'expense', 'reise': 'expense', 'فندق': 'expense', 'hotel': 'expense', 'betrag_überwiesen': 'paid', 'amount_received': 'paid', 'سددت_الحساب': 'paid', 'حسابها_اتسدد': 'paid', 'money_transferred': 'paid', 'الفلوس_اتحولت': 'paid', 'ausstehende_zahlung': 'not_paid', 'الفاتوره_مفتوحه': 'not_paid', 'لسه_الفاتوره_مفتوحه': 'not_paid', 'offener_posten': 'not_paid', 'balance_still_owed': 'not_paid', 'دفعت_نص_الحساب': 'partial', 'سددت_نصف_الحساب': 'partial', 'half_of_it_paid': 'partial', 'دفعت_ربع_المبلغ': 'partial', 'حضرت_النهارده': 'present', 'وصلت_الحصه': 'present', 'sie_war_da': 'present', 'she_attended': 'present', 'ما_جاتش_النهارده': 'absent', 'did_not_show_up': 'absent', 'هي_ما_جاتش': 'absent', 'zoom_unterricht': 'online', 'video_lesson': 'online', 'حصه_فيديو': 'online', 'عن_طريق_النت': 'online', 'الدرس_خلص': 'completed', 'stunde_ausgefallen': 'cancelled', 'free_lesson': 'exempted', 'حصه_مجانيه': 'exempted', 'معفيه_من_الدفع': 'exempted', 'كل_ست_أيام': 'every_6_days', 'كل_ست_ايام': 'every_6_days', 'alle_sechs_tage': 'every_6_days', 'every_six_days': 'every_6_days', 'كل_عشر_أيام': 'every_10_days', 'كل_عشر_ايام': 'every_10_days', 'كل_أربع_شهور': 'every_4_months', 'كل_اربع_شهور': 'every_4_months', 'alle_vier_monate': 'every_4_months', 'every_four_months': 'every_4_months', 'كل_خمس_شهور': 'every_5_months', 'alle_fünf_monate': 'every_5_months', 'every_five_months': 'every_5_months', 'راتب_شهري': 'income', 'gehaltseingang': 'income', 'دخل_شهري': 'income', 'schulmaterial': 'expense', 'أدوات_مدرسيه': 'expense', 'ضريبه': 'expense', 'رسوم_بنكيه': 'expense', 'bankgebühren': 'expense', 'medikamente': 'expense', 'إيجار_شقه': 'expense', 'geschenke': 'expense', 'مصاريف_بيت': 'expense', 'supermarkt': 'expense', 'versicherungsbeitrag': 'expense', 'اشتراك_شهري': 'expense' , payment_cleared: 'paid', 'تم_استلام_الدفع': 'paid', 'überweisung_erhalten': 'paid', cash_handed_over: 'paid', 'betrag_fällig': 'not_paid', 'المبلغ_مستحق': 'not_paid', 'لسه_عليهم_فلوس': 'not_paid', 'دفعت_تلت_المبلغ': 'partial', a_third_paid: 'partial', ein_drittel_bezahlt: 'partial', 'دفعت_معظم_المبلغ': 'partial', 'هي_موجوده': 'present', she_showed_up: 'present', 'حاضره_معانا': 'present', 'هي_غايبه': 'absent', she_was_away: 'absent', fehlte_heute: 'absent', 'حصه_جوجل_ميت': 'online', teams_unterricht: 'online', 'الدرس_اتعمل': 'completed', 'الدرس_اتلغي': 'cancelled', kostenlose_stunde: 'exempted', no_charge_lesson: 'exempted', 'كل_سبع_أيام': 'every_7_days', 'كل_سبع_ايام': 'every_7_days', every_seven_days: 'every_7_days', alle_sieben_tage: 'every_7_days', 'كل_تمن_أيام': 'every_8_days', 'كل_تمن_ايام': 'every_8_days', every_eight_days: 'every_8_days', alle_acht_tage: 'every_8_days', 'كل_سبع_شهور': 'every_7_months', every_seven_months: 'every_7_months', alle_sieben_monate: 'every_7_months', 'كل_تمن_شهور': 'every_8_months', every_eight_months: 'every_8_months', alle_acht_monate: 'every_8_months', bonus_payment: 'income', 'مكافأه_شهريه': 'income', 'كورسات': 'expense', weiterbildung: 'expense', 'أكل_وشرب': 'expense', geld_eingegangen: 'paid', rechnung_beglichen: 'paid', 'دفعت_كاش_النهارده': 'paid', paid_via_instapay: 'paid', 'حولت_انستاباي': 'paid', 'الرصيد_لسه_مفتوح': 'not_paid', 'في_ذمتها_مبلغ': 'not_paid', 'في_ذمته_مبلغ': 'not_paid', 'دفعت_جزء_بسيط': 'partial', small_part_paid: 'partial', einen_teil_bezahlt: 'partial', joined_the_lesson: 'present', 'ما_وصلتش': 'absent', did_not_show: 'absent', skype_lesson: 'online', 'حصه_فيس_تايم': 'online', 'مفيش_حصه_النهارده': 'cancelled', 'حصه_تجريبيه_مجانيه': 'exempted', trial_lesson_free: 'exempted', schnupperstunde_kostenlos: 'exempted', 'كل_تسع_أيام': 'every_9_days', 'كل_تسع_ايام': 'every_9_days', every_nine_days: 'every_9_days', alle_neun_tage: 'every_9_days', 'كل_تسع_شهور': 'every_9_months', every_nine_months: 'every_9_months', alle_neun_monate: 'every_9_months', 'كل_عشر_شهور': 'every_10_months', every_ten_months: 'every_10_months', alle_zehn_monate: 'every_10_months', 'فوايد': 'income', bank_interest: 'income', 'اشتراك_نت': 'expense', internet_subscription: 'expense', handyvertrag: 'expense', 'اشتراك_موبايل': 'expense' /* R53 paid/owing/att/platform/freq/finance-cat */ /* R52 paid/owing/att/platform/freq/finance-cat */ /* R51 paid/owing/att/platform/freq/finance-cat */ /* R50 paid/owing/att/platform/freq/finance-cat */ /* R49 paid/owing/att/platform/freq/finance-cat */ /* R48 paid/owing/att/platform/freq/finance-cat */ /* R47 settled/owing/postponed/att/platform/freq/finance-cat */ /* R46 paid-in-full/owing/att/platform/freq/finance-cat */ /* R45 transfer-received/owing/exempt/cancelled/att/platform/freq/finance-cat */ /* R44 beglichen/owes/fällt-aus/zoom/freq/finance-cat */ /* R43 settled/owing/scholarship/called-off/freq/finance-cat */ /* R42 cancelled-by/refund/on-hold/freq/finance-cat */ /* R41 postponed/held/en-de-pay/att/platform/finance/freq */ /* R40 german/definite/plural/received/finance/freq */ /* R39 folded keys */ /* R39 phrases/folding */ /* R38b verb forms */, // R37+R38 missed tokens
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
const stamp34 = (v: unknown): boolean =>
  (typeof v === 'number' && Number.isFinite(v) && v > 0)
  || (typeof v === 'string' && v.trim() !== ''
    && !['0', 'false', 'null', 'no', 'لا'].includes(v.trim().toLowerCase()));
const falseFlag34 = (v: unknown): boolean => v === false || v === 0
  || (typeof v === 'string' && ['false', 'no', 'off', 'n', '0', 'لا'].includes(v.trim().toLowerCase()));
import { calculateStudentDueBannerTotals } from './financeService';
import { storage } from './storageService';

export const PRUNED_LESSON_IDS_KEY = 'gluck_pruned_lesson_ids';
/**
 * N26 (review 2026-12-07): the storage-service key for the same
 * tombstone set. performBackup reads this key through the storage
 * service (IndexedDB-first) and importBackupFile writes it the same way,
 * so this is the canonical key — the legacy localStorage key above is
 * kept as a read fallback and a synchronous mirror.
 */
export const PRUNED_LESSON_IDS_STORAGE_KEY = 'dl_pruned_lesson_ids';
export const PRUNED_LESSONS_BACKUP_KEY = 'gluck_pruned_lessons_archive';
export const LAST_CLEANUP_DATE_KEY = 'gluck_last_auto_cleanup_date';
export const FUTURE_TOMBSTONE_REPAIR_FLAG_KEY = 'dl_future_tombstone_repair_v2';
export const FUTURE_TOMBSTONE_REPAIR_REPORT_KEY = 'dl_future_tombstone_repair_report_v2';

export interface PrunedTombstoneRepairReport {
  repairedAt: string;
  todayStr: string;
  removedCount: number;
  keptCount: number;
  removedIds: string[];
  keptFutureIds: string[];
  keptDeletedOrCancelledIds: string[];
  uncertainReviewIds: string[];
  keptHistoricalIdsCount: number;
  /** Team40: repair refused to run (evidence store unreadable). */
  aborted?: boolean;
  abortReason?: string;
}

export interface LessonCleanupAnalysis {
  totalLessons: number;
  // Historical
  historicalEligibleToPrune: Lesson[];
  historicalProtectedCount: number;
  // Historical lessons kept ONLY because they feed the parent portal (P2-24)
  historicalProtectedByReportCount: number;
  // Lessons with no (or no parseable) date — protected, never pruned (L5)
  datelessProtectedCount: number;
  // Future
  futureBloatToPrune: Lesson[];
  futureProtectedCount: number;
  // Totals
  totalToPrune: number;
  totalRemaining: number;
  // Invariant verification
  preTotalRevenue: number;
  postTotalRevenue: number;
  preTotalPayments: number;
  postTotalPayments: number;
  preUnpaidBalancesTotal: number;
  postUnpaidBalancesTotal: number;
  financialInvarianceVerified: boolean;
  thirtyDaysAgoStr: string;
  fourteenDaysAheadStr: string;
}

export interface LessonCleanupResult {
  cleanedLessons: Lesson[];
  prunedLessons: Lesson[];
  prunedCount: number;
  backupArchiveKey: string;
}

/**
 * Helper to format a local Date to YYYY-MM-DD
 */
export function formatLocalDateStr(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function readPrunedIdsFromLocalStorageKey(key: string): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    return new Set(Array.isArray(arr) ? arr.filter((id) => typeof id === 'string') : []);
  } catch {
    return new Set();
  }
}

/**
 * Get the set of IDs that have been explicitly pruned so they are never re-imported or resurrected.
 * N26 (review 2026-12-07): the tombstones used to live in two stores
 * that diverged — cleanup wrote only raw localStorage
 * (gluck_pruned_lesson_ids) while performBackup read the same key through
 * the storage service (dl_pruned_lesson_ids, IndexedDB-first), so backups
 * silently carried the stale set once an import had written a non-empty
 * IndexedDB copy. Readers stay synchronous (the call sites are sync),
 * so this unions both localStorage copies: the storage-service key
 * (which storage.setItem mirrors to localStorage) and the legacy key.
 */
// R20-sync15: in-memory copy of the tombstone set. When localStorage is
// full both LS mirrors silently fail and only the IndexedDB write lands,
// but sync readers only read LS — new ids were invisible and a caller
// re-reading + re-persisting wrote the OLD set over the queued IDB copy.
// Writers update memory first; readers union it; a one-shot async
// hydration merges the IndexedDB copy into memory after boot.
let memoryPrunedIds: Set<string> | null = null;
let prunedHydrationStarted = false;
let prunedHydrationDone = false;
let prunedHydrationPromise: Promise<Set<string>> | null = null;
// Team40: bumped by every exact-set write. If one lands while the
// IndexedDB hydration read is in flight, the hydration must NOT merge
// its (older) snapshot back over the newer exact set.
let prunedExactWriteGeneration = 0;
// Team40: serializes IndexedDB tombstone writes so an add (union) and
// an exact set can never land out of order and shrink the set.
let prunedIdbWriteQueue: Promise<void> = Promise.resolve();

function parsePrunedIdsValue(v: any): string[] {
  const arr = typeof v === 'string' ? (() => { try { return JSON.parse(v); } catch { return []; } })() : v;
  return Array.isArray(arr) ? arr.filter((id) => typeof id === 'string') : [];
}

export function hydratePrunedLessonIds(): Promise<Set<string>> {
  if (prunedHydrationDone) return Promise.resolve(getPrunedLessonIds());
  if (prunedHydrationPromise) return prunedHydrationPromise;
  prunedHydrationStarted = true;
  const generationAtStart = prunedExactWriteGeneration;
  prunedHydrationPromise = storage.getItem(PRUNED_LESSON_IDS_STORAGE_KEY)
    .then((v: any) => {
      prunedHydrationDone = true;
      if (generationAtStart === prunedExactWriteGeneration) {
        const storedIds = parsePrunedIdsValue(v);
        if (!memoryPrunedIds) memoryPrunedIds = new Set();
        let grew = false;
        for (const id of storedIds) {
          if (!memoryPrunedIds.has(id)) { memoryPrunedIds.add(id); grew = true; }
        }
        // Team40: ids added before hydration landed were written to
        // IndexedDB as a subset; persist the union so the fuller set
        // is what survives a restart (the add path also unions at
        // write time — this heals writes from before that guard).
        const storedSet = new Set(storedIds);
        if ([...memoryPrunedIds].some((id) => !storedSet.has(id))) {
          writePrunedLessonIds(new Set(memoryPrunedIds), true);
        } else if (grew) {
          dispatchPrunedLessonIdsChanged();
        }
      }
      return getPrunedLessonIds();
    })
    .catch(() => {
      // Team40: a failed hydration must retry on the next read/add,
      // not latch forever with a possibly-shrunken set.
      prunedHydrationStarted = false;
      prunedHydrationPromise = null;
      return getPrunedLessonIds();
    });
  return prunedHydrationPromise;
}
export function getPrunedLessonIds(): Set<string> {
  if (typeof window === 'undefined') return new Set(memoryPrunedIds ?? []);
  if (!prunedHydrationStarted) void hydratePrunedLessonIds();
  const merged = new Set<string>(memoryPrunedIds ?? []);
  for (const id of readPrunedIdsFromLocalStorageKey(PRUNED_LESSON_IDS_STORAGE_KEY)) merged.add(id);
  for (const id of readPrunedIdsFromLocalStorageKey(PRUNED_LESSON_IDS_KEY)) merged.add(id);
  return merged;
}

/**
 * Single write path for the tombstone set: synchronous localStorage
 * writes first (synchronous readers must see the new ids immediately),
 * then the durable IndexedDB copy through the storage service so
 * performBackup (IndexedDB-first) and the legacy localStorage readers
 * can never diverge again. The storage write is fire-and-forget — the
 * localStorage mirrors are already durable for this tick.
 */
function writePrunedLessonIds(next: Set<string>, unionWithStored = false): void {
  // R20-sync15: memory first — sync readers see the new set even when
  // every localStorage mirror throws quota.
  memoryPrunedIds = new Set(next);
  const arr = Array.from(next);
  try {
    localStorage.setItem(PRUNED_LESSON_IDS_STORAGE_KEY, JSON.stringify(arr));
  } catch {
    // Ignore storage quota — the IndexedDB write below may still land.
  }
  try {
    localStorage.setItem(PRUNED_LESSON_IDS_KEY, JSON.stringify(arr));
  } catch {
    // Ignore storage quota
  }
  // Team40: the IndexedDB write is serialized and, for add-style
  // writes, unions with whatever is already stored before writing —
  // a pre-hydration add can no longer overwrite the fuller stored
  // set with its subset (tombstones vanishing = lessons resurrect).
  // Exact-set writes (repair/restore) replace, but still queue
  // behind pending adds so ordering is preserved. A failed write
  // retries once; memory + localStorage mirrors hold the set meanwhile.
  if (!unionWithStored) {
    // Exact set: write through the storage service immediately so
    // its debounced pending value replaces any stale add-write
    // still pending for the key (the queue below re-writes it in
    // order; a superseded add is generation-skipped).
    try { void storage.setItem(PRUNED_LESSON_IDS_STORAGE_KEY, arr).catch(() => {}); } catch {}
  }
  const generationAtWrite = prunedExactWriteGeneration;
  prunedIdbWriteQueue = prunedIdbWriteQueue.then(async () => {
    // Team40: a newer exact-set write supersedes this queued write —
    // landing it now would resurrect ids the exact set removed
    // (and regress the localStorage mirror sync readers union).
    if (generationAtWrite !== prunedExactWriteGeneration) return;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        let toStore = arr;
        if (unionWithStored) {
          const existing = parsePrunedIdsValue(await storage.getItem(PRUNED_LESSON_IDS_STORAGE_KEY));
          const union = new Set([...existing, ...arr]);
          toStore = Array.from(union);
          if (memoryPrunedIds && toStore.some((id) => !memoryPrunedIds!.has(id))) {
            for (const id of toStore) memoryPrunedIds.add(id);
            dispatchPrunedLessonIdsChanged();
          }
        }
        if (generationAtWrite !== prunedExactWriteGeneration) return;
        await storage.setItem(PRUNED_LESSON_IDS_STORAGE_KEY, toStore);
        return;
      } catch {
        if (attempt === 1) {
          // Leave memory/localStorage as the record; the next add or
          // hydration re-persists the union.
        }
      }
    }
  }).catch(() => {});
}

/**
 * S1 (sixth-pass 2026-12-07): pruned-lesson tombstones travel inside the
 * singleton settings record, which is only re-sent when its timestamp /
 * revision bumps. Adding tombstones used to touch no React state, so the
 * settings memo never recomputed and the peer never learned about the
 * cleanup. Writers below dispatch `gluck-pruned-lessons-changed` — but
 * ONLY when the set actually changed, so applying an already-known set
 * received over P2P does not re-bump the revision and ping-pong the
 * record back forever. AppContext listens and bumps the settings
 * timestamp + sync revision + the memo version counter.
 */
export const PRUNED_LESSON_IDS_CHANGED_EVENT = 'gluck-pruned-lessons-changed';

function dispatchPrunedLessonIdsChanged(): void {
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent(PRUNED_LESSON_IDS_CHANGED_EVENT));
    }
  } catch {
    // Ignore — the tombstones themselves are already written.
  }
}

/**
 * Add IDs to the pruned tombstone set.
 */
export function addPrunedLessonIds(ids: string[]): void {
  if (typeof window === 'undefined' || ids.length === 0) return;
  const current = getPrunedLessonIds();
  const beforeSize = current.size;
  ids.forEach((id) => current.add(id));
  if (current.size === beforeSize) return;
  writePrunedLessonIds(current, true);
  dispatchPrunedLessonIdsChanged();
}

export function setPrunedLessonIds(ids: Iterable<string>): void {
  if (typeof window === 'undefined') return;
  const unique = new Set(Array.from(ids).filter(Boolean));
  const current = getPrunedLessonIds();
  if (current.size === unique.size && Array.from(unique).every((id) => current.has(id))) return;
  prunedExactWriteGeneration++;
  writePrunedLessonIds(unique);
  dispatchPrunedLessonIdsChanged();
}

/**
 * M-G2 (2026-12-08, lesson flip-back): the SAME root cause as the merge
 * drop, on the restart path. The startup load filtered EVERY tombstoned id
 * out of storage, so a save/cancel of a live lesson whose id the cleanup
 * had tombstoned as future bloat vanished again at the next launch — after
 * reopen the lesson came back empty ("فاضية", "ملهاش بيانات"). A tombstone
 * is only valid while the stored record still looks like what the cleanup
 * pruned; the cleanup's own criteria are time- and state-dependent, but
 * the tombstone is permanent and id-based. This predicate re-evaluates the
 * record against the SAME criteria analyzeLessonCleanup uses, so a
 * tombstoned record is dropped at load ONLY while it is still prunable:
 *  - still future bloat: date > today+14, l_auto_, scheduled, unmodified
 *    (no report, no studentPayments, no user content);
 *  - still settled history: date < today-30, completed, no portal-feeding
 *    report (a transient reload of a settled record is re-pruned by the
 *    next cleanup run anyway — the settled check itself is skipped here;
 *    the load sites do not have the payment data handy);
 *  - a deleted record stays dead.
 * Everything else is LIVE — a terminal status (completed/cancelled), a
 * report, payments, user content, a dateless record (L5: protected from
 * pruning), or a date inside the live window — and must LOAD, because the
 * teacher's work on a lesson whose date has arrived is not bloat. The
 * tombstone itself is NOT removed here (a genuinely deleted lesson must
 * stay tombstoned); the record simply survives the load, and the next
 * cleanup re-prunes it if it is still prunable.
 */
export function isTombstonedLessonStillPrunable(
  lesson: Lesson,
  referenceDate: Date = new Date()
): boolean {
  if (!lesson || !lesson.id) return true;
  if (isGoneLessonRow(lesson)) return true; // R34
  // Review21: regex alone accepted impossible dates (2026-02-31,
  // 2026-13-01) and string comparison then pruned them as future/
  // historical. Only a real calendar date places a lesson in a window.
  const dateStr = normalizeDateToISO(typeof lesson.date === 'string' ? lesson.date : '');
  if (!dateStr) return false;
  const today = new Date(referenceDate);
  const fourteenDaysAhead = new Date(today);
  fourteenDaysAhead.setDate(today.getDate() + 14);
  const fourteenDaysAheadStr = formatLocalDateStr(fourteenDaysAhead);
  const thirtyDaysAgo = new Date(today);
  thirtyDaysAgo.setDate(today.getDate() - 30);
  const thirtyDaysAgoStr = formatLocalDateStr(thirtyDaysAgo);
  // Still future bloat (same test as analyzeLessonCleanup's future branch).
  if (dateStr > fourteenDaysAheadStr && isPrunableFutureBloatLesson(lesson)) {
    return true;
  }
  // Still settled history (same test as analyzeLessonCleanup's historical
  // branch, minus the fully-settled check — see the doc comment above).
  // Pass11 cleanup audit: a restored lesson or one carrying user
  // content (notes/recording/homework) is not still-prunable.
  if (
    dateStr < thirtyDaysAgoStr &&
    tok34(lesson.status) === 'completed' && // R34 مكتملة
    !stamp34((lesson as any).restoredAt) && // R34 'لا' is no stamp
    !(lesson.studentPayments && Object.keys(lesson.studentPayments).length > 0) &&
    !hasLessonUserContent(lesson)
  ) {
    return true;
  }
  return false;
}

/**
 * Extracts `{ groupId, date, time }` from an auto-generated lesson ID (`l_auto_<groupId>_<YYYY-MM-DD>_<HHMM>`).
 */
export function extractAutoLessonMetaFromId(id: string): { groupId: string; date: string; time: string } | null {
  if (!id || typeof id !== 'string' || !id.startsWith('l_auto_')) return null;
  const match = id.match(/^l_auto_(.+)_(\d{4}-\d{2}-\d{2})_(\d{3,4})$/);
  if (!match) return null;
  const rawTime = match[3].padStart(4, '0');
  const normTime = `${rawTime.slice(0, 2)}:${rawTime.slice(2, 4)}`;
  // CROSS A: an impossible date/time encoded in the id (2027-02-31,
  // 9999) is unparseable provenance — callers keep the tombstone for
  // review instead of string-comparing it into a window.
  if (normalizeDateToISO(match[2]) !== match[2]
    || Number(rawTime.slice(0, 2)) > 23 || Number(rawTime.slice(2, 4)) > 59) return null;
  return {
    groupId: match[1],
    date: match[2],
    time: normTime
  };
}

/**
 * Extracts YYYY-MM-DD date from an auto-generated lesson ID (`l_auto_<groupId>_<YYYY-MM-DD>_<HHMM>`).
 */
export function extractDateFromAutoLessonId(id: string): string | null {
  return extractAutoLessonMetaFromId(id)?.date || null;
}

export interface TombstoneRepairOptions {
  storedLessons: Lesson[];
  recentlyDeletedLessons?: Array<{ item?: Lesson } | Lesson>;
  purgedRecords?: Array<Partial<PurgedRecordTombstone>>;
  prunedArchiveLessons?: Lesson[];
  dismissedLessonIds?: string[];
  todayStr?: string;
  forceRun?: boolean;
}

/**
 * Safe repair for future `l_auto_` tombstones added by the 14-day cleanup.
 * Relies on ALL authoritative deletion/cancellation stores (`storedLessons`, `recentlyDeletedLessons`,
 * `purgedRecords`, `dismissedLessonIds`) AND positive cleanup provenance (`prunedArchiveLessons`):
 * - Never un-tombstones any ID for dates before `todayStr`.
 * - Keeps the tombstone if the ID OR its normalized `(groupId, date, time)` slot is deleted, cancelled,
 *   dismissed, or purged in ANY authoritative store.
 * - Removes a future `l_auto_` tombstone ONLY when NOT deleted/cancelled/purged AND positive provenance
 *   confirms in `prunedArchiveLessons` that it was pruned as an unmodified future `scheduled` auto-lesson.
 * - If provenance is uncertain (not proven to be cleanup bloat), KEEPS the tombstone and lists it in
 *   `uncertainReviewIds` for explicit review rather than risking resurrecting a user-deleted lesson.
 */
export function repairFutureAutoLessonTombstones(options: TombstoneRepairOptions): PrunedTombstoneRepairReport {
  const todayStr = options.todayStr || formatLocalDateStr(new Date());
  const currentTombstones = getPrunedLessonIds();

  if (typeof window !== 'undefined' && !options.forceRun) {
    try {
      const alreadyDone = localStorage.getItem(FUTURE_TOMBSTONE_REPAIR_FLAG_KEY);
      if (alreadyDone === 'true') {
        const cachedReportRaw = localStorage.getItem(FUTURE_TOMBSTONE_REPAIR_REPORT_KEY);
        if (cachedReportRaw) {
          const cached = JSON.parse(cachedReportRaw);
          // Team40: the cached verdict is only valid for its own day —
          // as today advances, formerly-future tombstones enter the
          // window and must be re-evaluated, not served stale forever.
          if (cached && cached.todayStr === todayStr) return cached;
        }
      }
    } catch {
      // Proceed with repair
    }
  }

  const intentionallyDeletedOrCancelledIds = new Set<string>();
  const intentionallyDeletedOrCancelledSlots = new Set<string>();
  const purgedGroupIds = new Set<string>();

  const registerBlockedLesson = (l?: Partial<Lesson> | null, forceDeleted: boolean = false) => {
    if (!l) return;
    const isBlocked = forceDeleted || isGoneLessonRow(l) || tok34(l.status) === 'cancelled'; // R34
    if (!isBlocked) return;
    if (l.id) {
      intentionallyDeletedOrCancelledIds.add(trimId34(l.id)); // R34 padded
    }
    if (l.groupId && l.date && l.time) {
      const isoDate = normalizeDateToISO(l.date) || l.date.trim();
      const normTime = normalizeTime(l.time) || l.time.trim();
      if (isoDate && normTime) {
        intentionallyDeletedOrCancelledSlots.add(`${trimId34(l.groupId)}_${isoDate}_${normTime}`); // R34
      }
    }
  };

  (options.storedLessons || []).forEach((l) => registerBlockedLesson(l, false));
  (options.recentlyDeletedLessons || []).forEach((entry: any) => {
    if (!entry) return;
    if (entry.item && typeof entry.item === 'object') {
      registerBlockedLesson(entry.item, true);
    } else if (entry.id || (entry.groupId && entry.date)) {
      registerBlockedLesson(entry, true);
    }
  });
  (options.purgedRecords || []).forEach((p) => {
    if (!p || !p.id) return;
    intentionallyDeletedOrCancelledIds.add(p.id);
    if (p.type === 'group') {
      purgedGroupIds.add(p.id);
    }
  });
  (options.dismissedLessonIds || []).forEach((id) => {
    if (id && typeof id === 'string') {
      intentionallyDeletedOrCancelledIds.add(id);
    }
  });

  // Positive provenance: IDs confirmed archived by cleanup as unmodified future `scheduled` auto-lessons
  const verifiedCleanupBloatIds = new Set<string>();
  (options.prunedArchiveLessons || []).forEach((archived) => {
    if (!archived || !archived.id || !archived.id.startsWith('l_auto_')) return;
    // Pass11 cleanup audit: provenance uses the SAME future-bloat
    // definition as the prune itself — a restored/manual/prepaid
    // archived row is not verified bloat.
    if (isPrunableFutureBloatLesson(archived)) {
      verifiedCleanupBloatIds.add(archived.id);
    }
  });

  const nextTombstones = new Set<string>();
  const removedIds: string[] = [];
  const keptFutureIds: string[] = [];
  const keptDeletedOrCancelledIds: string[] = [];
  const uncertainReviewIds: string[] = [];
  let keptHistoricalIdsCount = 0;

  currentTombstones.forEach((id) => {
    if (!id.startsWith('l_auto_')) {
      nextTombstones.add(id);
      keptHistoricalIdsCount++;
      return;
    }

    const meta = extractAutoLessonMetaFromId(id);
    if (!meta) {
      // Cannot parse date/slot with certainty -> keep deleted and list for review
      nextTombstones.add(id);
      keptFutureIds.push(id);
      uncertainReviewIds.push(id);
      return;
    }

    if (meta.date < todayStr) {
      // Never un-tombstone anything for dates before today
      nextTombstones.add(id);
      keptHistoricalIdsCount++;
      return;
    }

    // meta.date >= todayStr
    const slotKey = `${meta.groupId}_${meta.date}_${meta.time}`;
    const isConfirmedBlocked =
      intentionallyDeletedOrCancelledIds.has(id) ||
      purgedGroupIds.has(meta.groupId) ||
      intentionallyDeletedOrCancelledSlots.has(slotKey);

    if (isConfirmedBlocked) {
      nextTombstones.add(id);
      keptFutureIds.push(id);
      keptDeletedOrCancelledIds.push(id);
      return;
    }

    if (verifiedCleanupBloatIds.has(id)) {
      // Positively confirmed as future cleanup bloat and NOT deleted/cancelled/purged anywhere
      removedIds.push(id);
    } else {
      // Provenance is uncertain -> keep tombstone and expose for explicit review
      nextTombstones.add(id);
      keptFutureIds.push(id);
      uncertainReviewIds.push(id);
    }
  });

  setPrunedLessonIds(nextTombstones);

  const report: PrunedTombstoneRepairReport = {
    repairedAt: new Date().toISOString(),
    todayStr,
    removedCount: removedIds.length,
    keptCount: nextTombstones.size,
    removedIds,
    keptFutureIds,
    keptDeletedOrCancelledIds,
    uncertainReviewIds,
    keptHistoricalIdsCount
  };

  if (typeof window !== 'undefined') {
    try {
      localStorage.setItem(FUTURE_TOMBSTONE_REPAIR_FLAG_KEY, 'true');
      localStorage.setItem(FUTURE_TOMBSTONE_REPAIR_REPORT_KEY, JSON.stringify(report));
    } catch {
      // Ignore storage errors
    }
  }

  console.info(
    `[TombstoneRepair] Completed for >= ${todayStr}: removed=${report.removedCount}, kept=${report.keptCount} (confirmedBlocked=${keptDeletedOrCancelledIds.length}, uncertainReview=${uncertainReviewIds.length}, keptHistorical=${keptHistoricalIdsCount})`
  );

  return report;
}

/**
 * Loads all authoritative stores (`dl_lessons`, `dl_recently_deleted`, `gluck_pruned_lessons_archive`,
 * `dl_dismissed_dashboard_lessons`) from storage and merges them with any in-memory/incoming records
 * before running `repairFutureAutoLessonTombstones`.
 */
export async function repairFutureAutoLessonTombstonesFromStorage(
  options?: Partial<TombstoneRepairOptions>
): Promise<PrunedTombstoneRepairReport> {
  // Team40: repair reads the tombstone set and then exact-writes it —
  // it must start from the hydrated (full) set, never a subset.
  await hydratePrunedLessonIds().catch(() => {});
  // Team40: a FAILED evidence read is not empty evidence. The old
  // .catch(() => null) let repair un-tombstone verified bloat while
  // the trash/purge store that might block it was unreadable, then
  // set the permanent done-flag. Any failed read aborts the repair
  // (tombstones untouched, no done-flag) so it retries next boot.
  const readErrors: string[] = [];
  const readStore = async <T,>(key: string): Promise<T | null> => {
    try {
      return await storage.getItem<T>(key);
    } catch {
      readErrors.push(key);
      return null;
    }
  };
  const [storedLessonsFromDb, storedRecentlyDeleted, storedPrunedArchive, storedDismissed] = await Promise.all([
    readStore<Lesson[]>('dl_lessons'),
    readStore<{ lessons?: any[]; purgedRecords?: PurgedRecordTombstone[] }>('dl_recently_deleted'),
    readStore<Lesson[]>(PRUNED_LESSONS_BACKUP_KEY),
    readStore<string[]>('dl_dismissed_dashboard_lessons')
  ]);

  if (readErrors.length > 0) {
    const kept = getPrunedLessonIds();
    return {
      repairedAt: new Date().toISOString(),
      todayStr: options?.todayStr || formatLocalDateStr(new Date()),
      removedCount: 0,
      keptCount: kept.size,
      removedIds: [],
      keptFutureIds: [],
      keptDeletedOrCancelledIds: [],
      uncertainReviewIds: [],
      keptHistoricalIdsCount: kept.size,
      aborted: true,
      abortReason: `evidence-read-failed:${readErrors.join(',')}`
    };
  }

  const combinedStoredLessons: Lesson[] = [
    ...(Array.isArray(storedLessonsFromDb) ? storedLessonsFromDb : []),
    ...(Array.isArray(options?.storedLessons) ? options!.storedLessons : [])
  ];
  const combinedRecentlyDeleted = [
    ...(Array.isArray(storedRecentlyDeleted?.lessons) ? storedRecentlyDeleted!.lessons : []),
    ...(Array.isArray(options?.recentlyDeletedLessons) ? options!.recentlyDeletedLessons : [])
  ];
  const combinedPurgedRecords = [
    ...(Array.isArray(storedRecentlyDeleted?.purgedRecords) ? storedRecentlyDeleted!.purgedRecords : []),
    ...(Array.isArray(options?.purgedRecords) ? options!.purgedRecords : [])
  ];
  const combinedPrunedArchive: Lesson[] = [
    ...(Array.isArray(storedPrunedArchive) ? storedPrunedArchive : []),
    ...(Array.isArray(options?.prunedArchiveLessons) ? options!.prunedArchiveLessons : [])
  ];
  const combinedDismissed: string[] = [
    ...(Array.isArray(storedDismissed) ? storedDismissed : []),
    ...(Array.isArray(options?.dismissedLessonIds) ? options!.dismissedLessonIds : [])
  ];

  return repairFutureAutoLessonTombstones({
    storedLessons: combinedStoredLessons,
    recentlyDeletedLessons: combinedRecentlyDeleted,
    purgedRecords: combinedPurgedRecords,
    prunedArchiveLessons: combinedPrunedArchive,
    dismissedLessonIds: combinedDismissed,
    todayStr: options?.todayStr,
    forceRun: options?.forceRun
  });
}

/**
 * Checks if a historical lesson is strictly 100% paid and free of any student debts.
 * Requires explicit proof of settlement; never defaults to true when payment data is missing.
 * Team40: a 'paid' label never overrides due > paid, at any level.
 */
/**
 * Hang hunt 2026-12-23: analyzeLessonCleanup called
 * isLessonFullySettled for every historical lesson, and each call
 * scanned ALL payment records (x their lessonIds) looking for a
 * paid record covering the lesson — lessons x payments quadratic
 * on the full history, run 5 s after the first open of a new day
 * (2:44 am freeze). Build the covered-id set once per analysis.
 * Same predicate as the per-lesson scan: live record, paid token,
 * trimmed lesson id listed.
 */
export function buildPaidCoveredLessonIds(
  payments: PaymentRecord[] = []
): Set<string> {
  const covered = new Set<string>();
  if (!Array.isArray(payments)) return covered;
  for (const p of payments) {
    if (!p || isGoneEntityRow(p) || tok34(p.status) !== 'paid') continue;
    if (!Array.isArray(p.lessonIds)) continue;
    for (const x of p.lessonIds) {
      // Keep blank entries too: the old scan matched a blank lesson
      // id against a blank listed id.
      covered.add(trimId34(x));
    }
  }
  return covered;
}

export function isLessonFullySettled(
  lesson: Lesson,
  groups: Group[] = [],
  payments: PaymentRecord[] = [],
  paidCoveredLessonIds?: ReadonlySet<string>
): boolean {
  if (isGoneLessonRow(lesson)) return true; // R34 tombstone only, deleted:'false' live

  // If explicitly pending or partial at lesson or report level, it is NOT settled
  const lessonPayTok = tok34(lesson.paymentStatus); // R34
  if (lessonPayTok === 'pending' || lessonPayTok === 'partial') {
    return false;
  }
  const reportPaymentStatus = tok34((lesson.report as any)?.paymentStatus);
  if (reportPaymentStatus === 'pending' || reportPaymentStatus === 'partial') {
    return false;
  }

  // If amountDue is greater than amountPaid, it's not settled
  // R34: Arabic/grouped money counts, boolean is 0 never 1.
  const due34 = money34(lesson.amountDue);
  const paid34 = money34(lesson.amountPaid);
  if (due34 > 0 && paid34 < due34 && lessonPayTok !== 'exempted') {
    return false;
  }

  // Individual lesson check: only per-lesson individual lessons (or lessons explicitly covered by a paid PaymentRecord) are eligible
  const group = groups.find((g) => trimId34(g.id) === trimId34(lesson.groupId)); // R34 padded
  const isIndividualLesson =
    Boolean(lesson.studentId) ||
    Boolean((group as any)?.isIndividual);

  const isCoveredByPaidPaymentRecord = paidCoveredLessonIds
    ? paidCoveredLessonIds.has(trimId34(lesson.id))
    : Array.isArray(payments) &&
      payments.some(
        (p) =>
          !isGoneEntityRow(p) && // R34
          tok34(p.status) === 'paid' &&
          Array.isArray(p.lessonIds) &&
          p.lessonIds.some((x: any) => trimId34(x) === trimId34(lesson.id)) // R34 padded
      );

  if (
    isIndividualLesson &&
    group &&
    !isGroupPerLesson(group) &&
    !isCoveredByPaidPaymentRecord
  ) {
    return false;
  }

  let hasExplicitSettlementProof = false;

  if (
    lessonPayTok === 'paid' ||
    lessonPayTok === 'exempted' ||
    reportPaymentStatus === 'paid' ||
    reportPaymentStatus === 'exempted' ||
    isCoveredByPaidPaymentRecord
  ) {
    hasExplicitSettlementProof = true;
  }

  if (due34 > 0 && paid34 >= due34) { // R34 human money, 0 never proof
    hasExplicitSettlementProof = true;
  }

  // Check studentPayments mapping if present
  if (lesson.studentPayments && typeof lesson.studentPayments === 'object') {
    const entries = Object.entries(lesson.studentPayments);
    if (entries.length > 0) {
      let allEntriesSettled = true;
      for (const [_, sp] of entries) {
        const status = tok34((sp as any)?.paymentStatus || (sp as any)?.status); // R34
        if (status === 'pending' || status === 'partial') {
          return false;
        }
        const due = money34((sp as any)?.amountDue ?? (sp as any)?.amount); // R34 Arabic/boolean
        const paid = money34((sp as any)?.amountPaid);
        // Team40: 'paid' label never overrides due>paid (same as lesson level)
        if (due > 0 && paid < due && status !== 'exempted') {
          return false;
        }
        const entrySettled =
          status === 'paid' ||
          status === 'exempted' ||
          (due > 0 && paid >= due);
        if (!entrySettled) {
          allEntriesSettled = false;
        }
      }
      if (allEntriesSettled) {
        hasExplicitSettlementProof = true;
      }
    }
  }

  // Check report.studentPayments if present
  if (lesson.report?.studentPayments && typeof lesson.report.studentPayments === 'object') {
    const entries = Object.entries(lesson.report.studentPayments);
    if (entries.length > 0) {
      let allEntriesSettled = true;
      for (const [_, sp] of entries) {
        const status = tok34((sp as any)?.paymentStatus || (sp as any)?.status); // R34
        if (status === 'pending' || status === 'partial') {
          return false;
        }
        const due = money34((sp as any)?.amountDue ?? (sp as any)?.amount); // R34 Arabic/boolean
        const paid = money34((sp as any)?.amountPaid);
        // Team40: 'paid' label never overrides due>paid (same as lesson level)
        if (due > 0 && paid < due && status !== 'exempted') {
          return false;
        }
        const entrySettled =
          status === 'paid' ||
          status === 'exempted' ||
          (due > 0 && paid >= due);
        if (!entrySettled) {
          allEntriesSettled = false;
        }
      }
      if (allEntriesSettled) {
        hasExplicitSettlementProof = true;
      }
    }
  }

  return hasExplicitSettlementProof;
}

/**
 * P2-24 (review 2026-12-02): does this lesson feed the parent portal?
 * The portal snapshot counts a lesson only when it carries a report —
 * attendance, homework, grades, recordings and "what was explained" all
 * live in `lesson.report` (see buildParentPortalSnapshotForStudent). A
 * lesson with a report must therefore never be pruned, or the portal's
 * attendance/history silently shrinks after 30 days. Mirrors the
 * publisher's truthy `l.report` gate, so even an (unusual) empty report
 * object protects the lesson. Lesson-level `attendance` is included too.
 */
export function hasPortalFeedingReport(lesson: Lesson): boolean {
  if (lesson.report) return true;
  const att = lesson.attendance;
  return Boolean(att && typeof att === 'object' && Object.keys(att).length > 0);
}

/**
 * L5 (review 2026-12-06): a future lesson the teacher already worked on —
 * attendance taken, a recording linked, homework set, or notes written —
 * is NOT bloat, even if it is auto-generated and still scheduled. Only a
 * pristine auto-generated lesson may be pruned from the future window.
 * (hasPortalFeedingReport covers report + attendance; the rest is here.)
 */
export function hasLessonUserContent(lesson: Lesson): boolean {
  if (hasPortalFeedingReport(lesson)) return true;
  if (lesson.recordingLink || lesson.recordingLink2) return true;
  if (lesson.grainMeta && typeof lesson.grainMeta === 'object' && Object.keys(lesson.grainMeta).length > 0) return true;
  if (lesson.homeworkTitle || lesson.homeworkDescription || lesson.homeworkFollowUpSentAt) return true;
  if (lesson.notes || lesson.quickNotes || lesson.whatWasTaught || lesson.topic) return true;
  return false;
}

/**
 * Pass11 cleanup audit — ONE future-bloat definition for the prune
 * (analyzeLessonCleanup), the load-time tombstone re-check
 * (isTombstonedLessonStillPrunable) and tombstone-repair provenance.
 * The old copies keyed only on the l_auto_ id prefix, so a manual
 * makeup / restored lesson keeping its auto id, a one-off single
 * lesson, and a PREPAID future lesson (paymentStatus/amountPaid —
 * not in hasLessonUserContent) were all pruned as bloat. Only a
 * pristine auto-generated scheduled lesson is bloat; legacy rows
 * with isAutoGenerated undefined keep the old id-based behaviour.
 * Date window is the caller's check.
 */
export function isPrunableFutureBloatLesson(lesson: Lesson): boolean {
  if (!lesson || isGoneLessonRow(lesson)) return false; // R34
  if (stamp34((lesson as any).restoredAt)) return false; // R34
  if (falseFlag34(lesson.isAutoGenerated)) return false; // R34 'false' manual
  if (money34(lesson.totalSessionsInPackage) === 1) return false; // R34 Arabic ١
  if (!String(lesson.id || '').trim().startsWith('l_auto_')) return false;
  if (tok34(lesson.status) !== 'scheduled') return false; // R34 مجدولة
  if (lesson.report && Object.keys(lesson.report).length > 0) return false;
  if (lesson.studentPayments && Object.keys(lesson.studentPayments).length > 0) return false;
  if (hasLessonUserContent(lesson)) return false;
  if (lessonCarriesTeacherData(lesson)) return false;
  return true;
}

/**
 * Analyzes the lessons collection according to the 30-day historical and 14-day future window rules,
 * running a full pre-check and post-check invariant audit on finances and student balances.
 */
export function analyzeLessonCleanup(
  lessons: Lesson[],
  groups: Group[],
  students: Student[],
  payments: PaymentRecord[],
  financeTransactions: FinanceTransaction[] = [],
  referenceDate: Date = new Date()
): LessonCleanupAnalysis {
  const today = new Date(referenceDate);

  // Historical threshold: 30 days ago
  const thirtyDaysAgo = new Date(today);
  thirtyDaysAgo.setDate(today.getDate() - 30);
  const thirtyDaysAgoStr = formatLocalDateStr(thirtyDaysAgo);

  // Future window threshold: 14 days ahead
  const fourteenDaysAhead = new Date(today);
  fourteenDaysAhead.setDate(today.getDate() + 14);
  const fourteenDaysAheadStr = formatLocalDateStr(fourteenDaysAhead);

  const historicalEligibleToPrune: Lesson[] = [];
  let historicalProtectedCount = 0;
  let historicalProtectedByReportCount = 0;
  let datelessProtectedCount = 0;

  const futureBloatToPrune: Lesson[] = [];
  let futureProtectedCount = 0;

  const activeStudents = (students || []).filter((s) => !isGoneEntityRow(s)); // R34 gone variants

  // Pre-calculate student balances before cleanup using Glück's canonical due payment calculator
  let preUnpaidBalancesTotal = 0;
  let preCalcSucceeded = false;
  try {
    const dueCycles = calculateDuePaymentCycles(activeStudents, groups, lessons, payments);
    const banner = calculateStudentDueBannerTotals(dueCycles, payments, students);
    if (typeof banner?.totalAmountDueFromStudents === 'number' && Number.isFinite(banner.totalAmountDueFromStudents)) {
      preUnpaidBalancesTotal = banner.totalAmountDueFromStudents;
      preCalcSucceeded = true;
    }
  } catch (err) {
    console.error('Balance pre-calc error:', err);
    preCalcSucceeded = false;
  }

  // Pre-calculate revenue & payments
  const preTotalRevenue = financeTransactions
    .filter((tx) => !isGoneEntityRow(tx) && tok34(tx.type) === 'income') // R34
    .reduce((sum, tx) => sum + money34(tx.amount), 0); // R34 Arabic/boolean

  const preTotalPayments = payments
    .filter((p) => !isGoneEntityRow(p) && (tok34(p.status) === 'paid' || money34(p.amountPaid) > 0))
    .reduce((sum, p) => sum + money34(p.amountPaid), 0); // R34

  // Hang hunt 2026-12-23: one paid-coverage index for the whole
  // pass instead of a payments scan per historical lesson.
  const paidCoveredLessonIds = buildPaidCoveredLessonIds(payments);

  // Group lessons by criteria
  lessons.forEach((l) => {
    if (isGoneLessonRow(l)) return; // R34

    // Review21: normalize + validate the calendar date (see
    // isTombstonedLessonStillPrunable) — 2026-02-31 is dateless here.
    const lessonDate = normalizeDateToISO(typeof l.date === 'string' ? l.date : '');

    // L5: a lesson with no (or no parseable) date cannot be placed in any
    // window — the old string comparison sorted '' as "historical", so a
    // dateless lesson could be pruned as 30+ days old. Protect it.
    if (!lessonDate) {
      datelessProtectedCount++;
      return;
    }

    // 1. Future lessons beyond 14 days
    if (lessonDate > fourteenDaysAheadStr) {
      // Safe to prune ONLY if it is pristine future bloat (shared
      // definition: auto, scheduled, no report/payments/user
      // content/teacher data, not manual/restored/one-off/prepaid).
      if (isPrunableFutureBloatLesson(l)) {
        futureBloatToPrune.push(l);
      } else {
        futureProtectedCount++;
      }
      return;
    }

    // 2. Historical lessons older than 30 days
    if (lessonDate < thirtyDaysAgoStr) {
      // Safe to prune ONLY if completed AND 100% fully paid / settled
      const isCompleted = tok34(l.status) === 'completed'; // R34
      const isFullySettled = isLessonFullySettled(l, groups, payments, paidCoveredLessonIds);

      if (isCompleted && isFullySettled) {
        // P2-24: a lesson that feeds the parent portal (report / attendance)
        // is NEVER pruned — otherwise the portal's attendance/history
        // silently shrinks after 30 days. Only a completed + settled lesson
        // with no report and no attendance is eligible.
        if (hasPortalFeedingReport(l)) {
          historicalProtectedCount++;
          historicalProtectedByReportCount++;
        } else if (stamp34((l as any).restoredAt) || hasLessonUserContent(l) // R34
          // Team40: per-student payment evidence is archived away on a
          // settled verdict — a lesson carrying studentPayments (no
          // report needed) is protected like a portal-feeding one.
          || (l.studentPayments && Object.keys(l.studentPayments).length > 0)) {
          // Pass11 cleanup audit: explicitly restored history and
          // lessons carrying notes/recording/homework (no report)
          // are kept — pruning them defeats the restore / loses
          // the teacher's content.
          historicalProtectedCount++;
        } else {
          historicalEligibleToPrune.push(l);
        }
      } else {
        historicalProtectedCount++;
      }
      return;
    }

    // Within active window (-30 days to +14 days) -> Protected
    futureProtectedCount++;
  });

  // Team40: duplicate lesson ids — if ANY row sharing an id is
  // protected (or deleted/dateless), the id is not prunable at all:
  // execution filters by id and would drop the protected twin too.
  // Eligible lists are deduped by id; totals count ROWS, matching
  // what execution actually removes.
  const eligibleIdSet = new Set([
    ...historicalEligibleToPrune.map((l) => l.id),
    ...futureBloatToPrune.map((l) => l.id)
  ]);
  const protectedTwinIds = new Set<string>();
  for (const l of lessons) {
    if (!eligibleIdSet.has(l.id)) continue;
    const inHistorical = historicalEligibleToPrune.some((e) => e === l);
    const inFuture = futureBloatToPrune.some((e) => e === l);
    if (!inHistorical && !inFuture) protectedTwinIds.add(l.id);
  }
  const dedupeById = (list: Lesson[]) => {
    const seen = new Set<string>();
    return list.filter((l) => {
      if (protectedTwinIds.has(l.id) || seen.has(l.id)) return false;
      seen.add(l.id);
      return true;
    });
  };
  const historicalDeduped = dedupeById(historicalEligibleToPrune);
  const futureDeduped = dedupeById(futureBloatToPrune);
  historicalEligibleToPrune.length = 0;
  historicalEligibleToPrune.push(...historicalDeduped);
  futureBloatToPrune.length = 0;
  futureBloatToPrune.push(...futureDeduped);

  const prunableIds = new Set([
    ...historicalEligibleToPrune.map((l) => l.id),
    ...futureBloatToPrune.map((l) => l.id)
  ]);

  const simulatedRemainingLessons = lessons.filter((l) => !prunableIds.has(l.id));

  // Post-calculate student balances on simulated remaining lessons.
  // Hang hunt 2026-12-23: when nothing is prunable the simulated
  // list is the same lessons, so the post total IS the pre total —
  // re-running the full due derivation (new array identity, cache
  // miss) doubled the daily-cleanup freeze for zero information.
  let postUnpaidBalancesTotal = 0;
  let postCalcSucceeded = false;
  if (prunableIds.size === 0) {
    postUnpaidBalancesTotal = preUnpaidBalancesTotal;
    postCalcSucceeded = preCalcSucceeded;
  }
  try {
    if (prunableIds.size > 0) {
    const postDueCycles = calculateDuePaymentCycles(activeStudents, groups, simulatedRemainingLessons, payments);
    const postBanner = calculateStudentDueBannerTotals(postDueCycles, payments, students);
    if (
      typeof postBanner?.totalAmountDueFromStudents === 'number' &&
      Number.isFinite(postBanner.totalAmountDueFromStudents)
    ) {
      postUnpaidBalancesTotal = postBanner.totalAmountDueFromStudents;
      postCalcSucceeded = true;
    }
    }
  } catch (err) {
    console.error('Balance post-calc error:', err);
    postCalcSucceeded = false;
  }

  const postTotalRevenue = preTotalRevenue; // Finance transactions are untouched
  const postTotalPayments = preTotalPayments; // Payments are untouched

  // Financial Invariance Check:
  // Both pre and post calculations must succeed without error, and unpaid balances must match.
  const financialInvarianceVerified =
    preCalcSucceeded &&
    postCalcSucceeded &&
    Math.round(preUnpaidBalancesTotal) === Math.round(postUnpaidBalancesTotal) &&
    preTotalRevenue === postTotalRevenue &&
    preTotalPayments === postTotalPayments;

  const totalToPrune = lessons.length - simulatedRemainingLessons.length; // Team40: rows removed, duplicates included
  const totalRemaining = simulatedRemainingLessons.length;

  return {
    totalLessons: lessons.length,
    historicalEligibleToPrune,
    historicalProtectedCount,
    historicalProtectedByReportCount,
    datelessProtectedCount,
    futureBloatToPrune,
    futureProtectedCount,
    totalToPrune,
    totalRemaining,
    preTotalRevenue,
    postTotalRevenue,
    preTotalPayments,
    postTotalPayments,
    preUnpaidBalancesTotal,
    postUnpaidBalancesTotal,
    financialInvarianceVerified,
    thirtyDaysAgoStr,
    fourteenDaysAheadStr
  };
}

/**
 * Downloads a timestamped JSON backup file containing all lessons designated for pruning.
 */
export function exportPrunedLessonsBackupJson(prunedLessons: Lesson[]): void {
  if (typeof window === 'undefined') return;

  const backupData = {
    app: 'Glück German Language Studio',
    backupType: 'pre_cleanup_lessons_archive',
    timestamp: new Date().toISOString(),
    totalArchivedLessons: prunedLessons.length,
    lessons: prunedLessons
  };

  const jsonStr = JSON.stringify(backupData, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  const dateStr = formatLocalDateStr(new Date());
  link.download = `glueck-lessons-pruned-backup-${dateStr}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

/**
 * P2-24 (review 2026-12-02): the automatic daily cleanup only keeps its
 * pruned lessons in the LOCAL archive (`gluck_pruned_lessons_archive`,
 * same device) — there is no external copy. Record what the last automatic
 * run archived so the cleanup card can show it and warn that the archive
 * lives on this device only.
 */
export const LAST_AUTO_CLEANUP_SUMMARY_KEY = 'gluck_last_auto_cleanup_summary';

export interface AutoCleanupSummary {
  date: string; // YYYY-MM-DD of the run
  prunedCount: number;
  prunedLessonIds: string[];
  archiveKey: string;
}

export function getLastAutoCleanupSummary(): AutoCleanupSummary | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = localStorage.getItem(LAST_AUTO_CLEANUP_SUMMARY_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.date !== 'string' || typeof parsed.prunedCount !== 'number') return null;
    return parsed as AutoCleanupSummary;
  } catch {
    return null;
  }
}

export function recordLastAutoCleanupSummary(summary: AutoCleanupSummary): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LAST_AUTO_CLEANUP_SUMMARY_KEY, JSON.stringify(summary));
  } catch {
    // Ignore storage errors — the summary is informational only
  }
}

/**
 * Downloads a timestamped JSON backup of the LOCAL pruned-lessons archive
 * (what the automatic runs removed). Returns how many lessons were in the
 * archive (0 when there is nothing to export). This is the external copy
 * the automatic path never produced on its own.
 */
export async function exportArchiveLessonsBackupJson(): Promise<number> {
  if (typeof window === 'undefined') return 0;
  const archived = (await storage.getItem<Lesson[]>(PRUNED_LESSONS_BACKUP_KEY)) || [];
  if (archived.length === 0) return 0;

  const backupData = {
    app: 'Glück German Language Studio',
    backupType: 'pruned_lessons_archive',
    timestamp: new Date().toISOString(),
    totalArchivedLessons: archived.length,
    lessons: archived
  };

  const jsonStr = JSON.stringify(backupData, null, 2);
  const blob = new Blob([jsonStr], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  const dateStr = formatLocalDateStr(new Date());
  link.download = `glueck-lessons-archive-backup-${dateStr}.json`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
  return archived.length;
}

/**
 * Executes the safe cleanup.
 * 1. Verifies financial invariance passed.
 * 2. Saves pruned lessons to internal archive storage (aborts if backup write fails).
 * 3. Adds IDs to the tombstone set to prevent re-import from Firestore caches.
 * 4. Returns the cleaned lessons array.
 */
export interface LessonCleanupRevalidationContext {
  groups?: Group[];
  students?: Student[];
  payments?: PaymentRecord[];
  financeTransactions?: FinanceTransaction[];
  referenceDate?: Date;
}

// Team40: archive read-modify-write is serialized — two concurrent
// cleanups could each read the old archive and the second write
// dropped the first run's archived lessons.
let cleanupArchiveQueue: Promise<unknown> = Promise.resolve();

export async function executeLessonCleanup(
  currentLessons: Lesson[],
  analysis: LessonCleanupAnalysis,
  onPersist?: (cleanedLessons: Lesson[]) => Promise<void>,
  revalidation?: LessonCleanupRevalidationContext
): Promise<LessonCleanupResult> {
  if (!analysis.financialInvarianceVerified) {
    throw new Error('Cannot execute lesson cleanup: financial invariance verification failed.');
  }

  // Team40: never trust a stale analysis. Re-check every candidate
  // against the CURRENT rows — a lesson that gained a report,
  // payment evidence, user content, or a terminal status after the
  // analysis is protected. With a revalidation context the fresh
  // analysis is authoritative; without one, the same per-row
  // criteria are re-applied against the analysis thresholds.
  const historicalCandidateIds = new Set(analysis.historicalEligibleToPrune.map((l) => l.id));
  const futureCandidateIds = new Set(analysis.futureBloatToPrune.map((l) => l.id));
  let stillHistoricalIds: Set<string>;
  let stillFutureIds: Set<string>;
  if (revalidation && (revalidation.groups || revalidation.students || revalidation.payments)) {
    const fresh = analyzeLessonCleanup(
      currentLessons,
      revalidation.groups || [],
      revalidation.students || [],
      revalidation.payments || [],
      revalidation.financeTransactions || [],
      revalidation.referenceDate || new Date()
    );
    if (!fresh.financialInvarianceVerified) {
      throw new Error('Cannot execute lesson cleanup: financial invariance verification failed on revalidation.');
    }
    stillHistoricalIds = new Set(fresh.historicalEligibleToPrune.map((l) => l.id));
    stillFutureIds = new Set(fresh.futureBloatToPrune.map((l) => l.id));
  } else {
    const rowStillHistorical = (l: Lesson) => {
      const dateStr = normalizeDateToISO(typeof l.date === 'string' ? l.date : '');
      return Boolean(dateStr) && dateStr < analysis.thirtyDaysAgoStr
        && tok34(l.status) === 'completed' // R34
        && !stamp34((l as any).restoredAt)
        && !hasPortalFeedingReport(l)
        && !hasLessonUserContent(l)
        && !(l.studentPayments && Object.keys(l.studentPayments).length > 0)
        && isLessonFullySettled(l, [], []);
    };
    const rowStillFuture = (l: Lesson) => {
      const dateStr = normalizeDateToISO(typeof l.date === 'string' ? l.date : '');
      return Boolean(dateStr) && dateStr > analysis.fourteenDaysAheadStr
        && isPrunableFutureBloatLesson(l);
    };
    // A protected/deleted twin sharing the id protects every row.
    stillHistoricalIds = new Set([...historicalCandidateIds].filter((id) => {
      const rows = currentLessons.filter((l) => l.id === id);
      return rows.length > 0 && rows.every((l) => !isGoneLessonRow(l) && rowStillHistorical(l)); // R34
    }));
    stillFutureIds = new Set([...futureCandidateIds].filter((id) => {
      const rows = currentLessons.filter((l) => l.id === id);
      return rows.length > 0 && rows.every((l) => !isGoneLessonRow(l) && rowStillFuture(l)); // R34
    }));
  }
  const prunableIds = new Set([
    ...[...historicalCandidateIds].filter((id) => stillHistoricalIds.has(id)),
    ...[...futureCandidateIds].filter((id) => stillFutureIds.has(id))
  ]);

  const prunedLessons = currentLessons.filter((l) => prunableIds.has(l.id));
  const cleanedLessons = currentLessons.filter((l) => !prunableIds.has(l.id));

  // 1. Save to local storage archive BEFORE deleting any lessons. If archiving fails, abort cleanup!
  if (prunedLessons.length > 0) {
    const archiveWrite = cleanupArchiveQueue.then(async () => {
      const existingArchive = (await storage.getItem<Lesson[]>(PRUNED_LESSONS_BACKUP_KEY)) || [];
      // Review21: a re-pruned lesson (restored, worked on, pruned
      // again) must archive its CURRENT row — keeping the first
      // archived copy silently lost the newer report/notes.
      const prunedById = new Map(prunedLessons.map((l) => [l.id, l]));
      const combinedArchive = [
        ...existingArchive.map((l) => prunedById.get(l.id) || l),
        ...prunedLessons.filter((l) => !existingArchive.some((a) => a.id === l.id)),
      ];
      // M15 (review 2026-12-06): the old .slice(-1000) silently dropped
      // the OLDEST archived lessons once the archive hit 1,000 items —
      // the very lessons the teacher is most likely to need back. The
      // archive is IndexedDB (no 5 MB cap), grows only by pruned lessons,
      // and the write below already aborts the cleanup if it fails — so
      // the whole archive is kept.
      await storage.setItem(PRUNED_LESSONS_BACKUP_KEY, combinedArchive);
    });
    cleanupArchiveQueue = archiveWrite.catch(() => {});
    try {
      await archiveWrite;
    } catch (err: any) {
      throw new Error(
        `Failed to save pruned lessons archive before deletion (${err?.message || 'Storage error'}). Cleanup aborted.`
      );
    }
  }

  // 2. Team40: tombstones BEFORE onPersist — the old order left a
  // crash window where lessons were gone but un-tombstoned and a
  // peer copy could resurrect them. If onPersist then fails, the
  // archive + tombstone still describe a deliberate prune, and
  // isTombstonedLessonStillPrunable keeps any worked-on row loading.
  // Only historical ids are tombstoned so future auto lessons remain
  // regenerable when entering the 14-day window (C36.A).
  const historicalIdsToTombstone = [...historicalCandidateIds].filter((id) => prunableIds.has(id));
  if (historicalIdsToTombstone.length > 0) {
    addPrunedLessonIds(historicalIdsToTombstone);
  }

  if (onPersist) {
    await onPersist(cleanedLessons);
  }

  // 3. Mark last cleanup date
  try {
    localStorage.setItem(LAST_CLEANUP_DATE_KEY, formatLocalDateStr(new Date()));
  } catch {
    // Ignore
  }

  return {
    cleanedLessons,
    prunedLessons,
    // Review21: actual rows pruned, not stale analysis id count.
    prunedCount: prunedLessons.length,
    backupArchiveKey: PRUNED_LESSONS_BACKUP_KEY
  };
}
