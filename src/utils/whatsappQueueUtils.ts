import { Lesson, Student, TeacherProfile, Group } from '../types';
import { getTeacherArabicName, getTeacherEnglishName } from './teacherUtils';
import { formatTimeDisplay, parseLocalDate, getLocalDateStr, formatLocalDate, normalizeDateToISO, isValidTimeString, getCairoDateStr, parseHumanNumber } from './timeUtils';
import { isLikelyFemaleStudent } from './genderUtils';
import { resolveTaughtTodayTopic, resolveReportHomework, resolvePreviousHomeworkStatusText, resolveStudentReportAttendance, isEffectivelyOnlineLesson, normalizeTime } from './lessonUtils';
import { getCairoHour, getTimeBasedGreeting } from './greetingUtils';
import { resolveStudentWhatsAppContact, isWhatsAppUsername, cleanWhatsAppUsername } from './phoneUtils';
import { DuePaymentCycle } from './paymentUtils';
import { buildPaymentMethodLines } from './paymentMethodsUtils';
import { appendParentPortalLinkLine, buildParentPortalLink, buildParentPortalLinkForStudent, insertParentPortalLinkLineAtStudentData, refreshLocalParentPortalTokensFromFirestore } from '../shared/parentPortalService';
import { getVercelPublicDomain } from '../shared/firebaseCloudSync';
import { isValidParentPortalTokenFormat } from '../shared/parentPortalToken';
import { storage } from '../services/storageService';
import { isStudentMatchingLessonWeek } from './scheduleUtils';

// Review23 round20: stored tokens arrive capitalised/padded from
// import/sync — variant must equal canonical on morning/dispatch too.
// R34: Arabic tokens (ملغاة/مكتملة/مجدولة/مؤرشف/محذوف/قيد التنفيذ)
// are the same state on the morning/dispatch surfaces too.
const AR34: Record<string, string> = { 'تم_استلام_الكاش': 'paid', 'money_is_in': 'paid', 'transfer_arrived': 'paid', 'geld_überwiesen': 'paid', 'قبضت_الفلوس': 'paid', 'bill_still_open': 'not_paid', 'ما_دفعوش_لسه': 'not_paid', 'payment_overdue': 'not_paid', 'دفعت_عشره_في_الميه': 'partial', 'دفعت_عشرة_في_المية': 'partial', 'ten_percent_paid': 'partial', 'zehn_prozent_bezahlt': 'partial', 'دفعت_حته_صغيره': 'partial', 'دفعت_حتة_صغيرة': 'partial', 'جزء_صغير_اتدفع': 'partial', 'كانت_حاضره_في_الحصه': 'present', 'كانت_حاضرة_في_الحصة': 'present', 'attended_the_session': 'present', 'حضرت_من_أول_الحصه': 'present', 'حضرت_من_اول_الحصه': 'present', 'ما_حضرتش_السيشن': 'absent', 'حصه_ويبكس': 'online', 'حصة_ويبكس': 'online', 'webex_lesson': 'online', 'per_webex': 'online', 'facebook_live_lesson': 'online', 'حصه_في_المدرسه': 'offline', 'حصة_في_المدرسة': 'offline', 'in_der_schule': 'offline', 'at_school_lesson': 'offline', 'الحصه_اتلغت_من_عندي': 'cancelled', 'الحصة_اتلغت_من_عندي': 'cancelled', 'lesson_got_cancelled': 'cancelled', 'stunde_wurde_abgesagt': 'cancelled', 'الدرس_اتكنسل': 'cancelled', 'الحصه_دي_هديه': 'exempted', 'الحصة_دي_هدية': 'exempted', 'بدون_مقابل_مادي': 'exempted', 'ohne_bezahlung': 'exempted', 'دروس_خصوصيه': 'income', 'دروس_خصوصية': 'income', 'private_lessons_income': 'income', 'nachhilfeeinnahmen': 'income', 'مصاريف_سفر': 'expense', 'travel_expenses': 'expense', 'reisekosten': 'expense', 'مصاريف_علاج': 'expense', 'كل_سبعتاشر_يوم': 'every_17_days', 'every_seventeen_days': 'every_17_days', 'alle_siebzehn_tage': 'every_17_days', 'كل_سبعتاشر_شهر': 'every_17_months', 'every_seventeen_months': 'every_17_months', 'alle_siebzehn_monate': 'every_17_months', 'كل_تمنتاشر_يوم': 'every_18_days', 'every_eighteen_days': 'every_18_days', 'alle_achtzehn_tage': 'every_18_days', 'كل_سبعين_يوم': 'every_70_days', 'every_seventy_days': 'every_70_days', 'alle_siebzig_tage': 'every_70_days', /* R57 lessons */ 'money_arrived': 'paid', 'payment_went_through': 'paid', 'تمت_عملية_الدفع': 'paid', 'تمت_عمليه_الدفع': 'paid', 'transfer_completed': 'paid', 'التحويل_تم': 'paid', 'استلمت_كاش': 'paid', 'geld_ist_da': 'paid', 'الفلوس_جت': 'paid', 'payment_still_outstanding': 'not_paid', 'لسه_ما_دفعوش': 'not_paid', 'awaiting_transfer': 'not_paid', 'invoice_unpaid': 'not_paid', 'الفاتورة_غير_مدفوعة': 'not_paid', 'الفاتوره_غير_مدفوعه': 'not_paid', 'no_payment_yet': 'not_paid', 'لسه_مفيش_دفع': 'not_paid', 'paid_a_fifth': 'partial', 'دفعت_الخمس': 'partial', 'twenty_percent_paid': 'partial', 'zwanzig_prozent_bezahlt': 'partial', 'دفعت_حتة_منها': 'partial', 'دفعت_حته_منها': 'partial', 'دفع_جزئي_من_المبلغ': 'partial', 'was_in_the_session': 'present', 'كانت_في_السيشن': 'present', 'حضرت_السيشن': 'present', 'joined_the_session': 'present', 'war_in_der_stunde': 'present', 'دخلت_الحصة': 'present', 'دخلت_الحصه': 'present', 'ما_ظهرتش': 'absent', 'غابت_عن_السيشن': 'absent', 'ما_دخلتش_الحصة': 'absent', 'ما_دخلتش_الحصه': 'absent', 'signal_lesson': 'online', 'حصة_سيجنال': 'online', 'حصه_سيجنال': 'online', 'per_signal': 'online', 'حصة_سكايب': 'online', 'حصه_سكايب': 'online', 'per_skype': 'online', 'حصة_أونلاين_على_زووم': 'online', 'حصه_أونلاين_علي_زووم': 'online', 'حصه_اونلاين_علي_زووم': 'online', 'حصة_في_السنتر': 'offline', 'حصه_في_السنتر': 'offline', 'vor_ort_stunde': 'offline', 'حضوري_في_السنتر': 'offline', 'im_zentrum': 'offline', 'حصة_في_المركز': 'offline', 'حصه_في_المركز': 'offline', 'الدرس_اتلغى_النهاردة': 'cancelled', 'الدرس_اتلغي_النهارده': 'cancelled', 'session_was_cancelled': 'cancelled', 'اتكنسلت_الحصة': 'cancelled', 'اتكنسلت_الحصه': 'cancelled', 'unterricht_fällt_aus': 'cancelled', 'no_charge_for_this_lesson': 'exempted', 'الحصة_دي_من_غير_حساب': 'exempted', 'الحصه_دي_من_غير_حساب': 'exempted', 'without_payment': 'exempted', 'بدون_دفع': 'exempted', 'gratis_stunde': 'exempted', 'كل_أربعتاشر_يوم': 'every_14_days', 'كل_اربعتاشر_يوم': 'every_14_days', 'every_fourteen_days': 'every_14_days', 'alle_vierzehn_tage': 'every_14_days', 'كل_أربعتاشر_شهر': 'every_14_months', 'كل_اربعتاشر_شهر': 'every_14_months', 'every_fourteen_months': 'every_14_months', 'alle_vierzehn_monate': 'every_14_months', 'كل_ستاشر_يوم': 'every_16_days', 'every_sixteen_days': 'every_16_days', 'alle_sechzehn_tage': 'every_16_days', 'كل_ستين_يوم': 'every_60_days', 'every_sixty_days': 'every_60_days', 'alle_sechzig_tage': 'every_60_days', 'بيع_مذكرات': 'income', 'notes_sales': 'income', 'skriptverkauf': 'income', 'side_income': 'income', 'دخل_جانبي': 'income', 'صيانة_لابتوب': 'expense', 'صيانه_لابتوب': 'expense', 'laptop_repair': 'expense', 'laptopreparatur': 'expense', 'مصاريف_أكل': 'expense', 'مصاريف_اكل': 'expense', /* R56 lessons */ 'amount_received_in_full': 'paid', 'تم_استلام_المبلغ_كاملا': 'paid', 'received_the_money': 'paid', 'وصلني_المبلغ': 'paid', 'payment_confirmed': 'paid', 'تم_تأكيد_الدفع': 'paid', 'zahlung_bestätigt': 'paid', 'payment_not_yet_received': 'not_paid', 'لسه_الفلوس_ما_وصلتش': 'not_paid', 'still_waiting_for_payment': 'not_paid', 'مستني_الدفع': 'not_paid', 'amount_still_pending': 'not_paid', 'المبلغ_لسه_معلق': 'not_paid', 'paid_a_third': 'partial', 'دفعت_التلت': 'partial', 'paid_one_third': 'partial', 'fifty_percent_paid': 'partial', 'fünfzig_prozent_bezahlt': 'partial', 'دفعت_شوية_منها': 'partial', 'دفعت_شويه_منها': 'partial', 'paid_a_little_of_it': 'partial', 'showed_up_for_class': 'present', 'حضرت_الحصة_كلها': 'present', 'حضرت_الحصه_كلها': 'present', 'كانت_موجودة_في_الحصة': 'present', 'كانت_موجوده_في_الحصه': 'present', 'attended_fully': 'present', 'غابت_عن_الحصة': 'absent', 'غابت_عن_الحصه': 'absent', 'war_abwesend': 'absent', 'ما_جتش_الحصة': 'absent', 'ما_جتش_الحصه': 'absent', 'skipped_the_lesson': 'absent', 'telegram_lesson': 'online', 'حصة_تيليجرام': 'online', 'حصه_تيليجرام': 'online', 'per_telegram': 'online', 'teams_lesson': 'online', 'حصة_تيمز': 'online', 'حصه_تيمز': 'online', 'google_meet_lesson': 'online', 'حصة_وجها_لوجه': 'offline', 'حصه_وجها_لوجه': 'offline', 'vor_ort_unterricht': 'offline', 'lesson_dropped': 'cancelled', 'اتلغت_حصة_النهاردة': 'cancelled', 'اتلغت_حصه_النهارده': 'cancelled', 'unterricht_abgesagt': 'cancelled', 'الحصة_اتكنسلت': 'cancelled', 'الحصه_اتكنسلت': 'cancelled', 'من_غير_مقابل': 'exempted', 'بدون_رسوم': 'exempted', 'مجانا_بالكامل': 'exempted', 'كل_تلاتاشر_يوم': 'every_13_days', 'every_thirteen_days': 'every_13_days', 'alle_dreizehn_tage': 'every_13_days', 'كل_تلاتاشر_شهر': 'every_13_months', 'every_thirteen_months': 'every_13_months', 'alle_dreizehn_monate': 'every_13_months', 'كل_خمستاشر_يوم': 'every_15_days', 'every_fifteen_days': 'every_15_days', 'alle_fünfzehn_tage': 'every_15_days', 'كل_خمسين_يوم': 'every_50_days', 'every_fifty_days': 'every_50_days', 'alle_fünfzig_tage': 'every_50_days', 'extra_income': 'income', 'بيع_كتب': 'income', 'book_sales': 'income', 'buchverkauf': 'income', 'household_expenses': 'expense', 'haushaltskosten': 'expense', 'تصليح_موبايل': 'expense', 'phone_repair': 'expense', 'handyreparatur': 'expense', /* R55 lessons */ 'zahlung_erledigt': 'paid', 'دفعته_خلاص': 'paid', 'paid_successfully': 'paid', 'erfolgreich_bezahlt': 'paid', 'betrag_eingezahlt': 'paid', 'cash_deposited': 'paid', 'أودعت_المبلغ': 'paid', 'اودعت_المبلغ': 'paid', 'balance_still_due': 'not_paid', 'عليها_مبلغ_لسه': 'not_paid', 'outstanding_balance': 'not_paid', 'لسه_ما_خلصش_الحساب': 'not_paid', 'rechnung_noch_offen': 'not_paid', 'المديونيه_لسه_قائمه': 'not_paid', 'المديونية_لسه_قائمة': 'not_paid', 'paid_two_thirds': 'partial', 'zwei_drittel_bezahlt': 'partial', 'دفعت_الربع': 'partial', 'quarter_paid': 'partial', 'ein_viertel_bezahlt': 'partial', 'دفعت_معظمها': 'partial', 'most_of_it_paid': 'partial', 'entered_the_lesson': 'present', 'war_im_unterricht': 'present', 'حضرت_الدرس': 'present', 'attended_the_class': 'present', 'am_unterricht_teilgenommen': 'present', 'nicht_teilgenommen': 'absent', 'ما_حضرتش_الدرس': 'absent', 'missed_the_lesson': 'absent', 'stunde_verpasst': 'absent', 'whatsapp_call_lesson': 'online', 'discord_lesson': 'online', 'حصه_ديسكورد': 'online', 'حصة_ديسكورد': 'online', 'meet_unterricht': 'online', 'حصه_واتساب': 'online', 'حصة_واتساب': 'online', 'per_whatsapp': 'online', 'الحصه_مش_هتتعمل': 'cancelled', 'الحصة_مش_هتتعمل': 'cancelled', 'lesson_will_not_take_place': 'cancelled', 'stunde_entfällt': 'cancelled', 'الدرس_مش_هيتعمل': 'cancelled', 'no_lesson_this_week': 'cancelled', 'مفيش_درس_الأسبوع_ده': 'cancelled', 'أول_حصه_مجانا': 'exempted', 'أول_حصة_مجانا': 'exempted', 'first_lesson_free': 'exempted', 'erste_stunde_gratis': 'exempted', 'حصه_تعارف_مجانيه': 'exempted', 'حصة_تعارف_مجانية': 'exempted', 'intro_lesson_free': 'exempted', 'كل_حداشر_يوم': 'every_11_days', 'every_eleven_days': 'every_11_days', 'alle_elf_tage': 'every_11_days', 'كل_حداشر_شهر': 'every_11_months', 'every_eleven_months': 'every_11_months', 'alle_elf_monate': 'every_11_months', 'كل_اتناشر_شهر': 'every_12_months', 'every_twelve_months': 'every_12_months', 'alle_zwölf_monate': 'every_12_months', 'كل_أربعين_يوم': 'every_40_days', 'كل_اربعين_يوم': 'every_40_days', 'every_forty_days': 'every_40_days', 'alle_vierzig_tage': 'every_40_days', 'هديه_ماليه': 'income', 'هدية_مالية': 'income', 'cash_gift': 'income', 'geldgeschenk': 'income', 'مكافأه_ماليه': 'income', 'مكافأة_مالية': 'income', 'اشتراك_جيم': 'expense', 'gym_membership': 'expense', 'مصاريف_عربيه': 'expense', 'مصاريف_عربية': 'expense', 'car_expenses': 'expense', 'autokosten': 'expense', /* R54 lessons */
  'ملغاة': 'cancelled', 'ملغية': 'cancelled', 'مكتملة': 'completed',
  'مكتمل': 'completed', 'مجدولة': 'scheduled', 'قيد_التنفيذ': 'in_progress',
  'مؤرشف': 'archived', 'محذوف': 'deleted', 'معلق': 'pending',
  'مدفوعة': 'paid', 'تم_الدفع': 'paid', 'معفية': 'exempted', 'ملغي': 'cancelled', 'تمت': 'completed', 'حاضرة': 'present', 'غائبة': 'absent', 'متأخرة': 'late', 'حضور': 'present', 'غياب': 'absent', // R36
  'مدفوعه': 'paid', 'المدفوع': 'paid', 'paid_off': 'paid', 'معفاه': 'exempted', 'المعفي': 'exempted', 'waived': 'exempted', 'unpaid': 'not_paid', 'غير_مدفوعة': 'not_paid', 'غير_مدفوعه': 'not_paid', 'لم_يدفع': 'not_paid', 'جزئياً': 'partial', 'جزئيه': 'partial', 'ملغاه': 'cancelled', 'الملغاة': 'cancelled', 'اتلغت': 'cancelled', 'مكتمله': 'completed', 'انتهت': 'completed', 'منتهية': 'completed', 'خلصت': 'completed', 'finished': 'completed', 'غايب': 'absent', 'غايبة': 'absent', 'الغائب': 'absent', 'متاخر': 'late', 'متاخرة': 'late', 'حاضره': 'present', 'حضوريه': 'offline', 'وجها_لوجه': 'offline', 'in_person': 'offline', 'onsite': 'offline', 'face_to_face': 'offline', 'حضور_شخصي': 'offline', 'عن_بعد': 'online', 'remote': 'online', 'virtual': 'online', 'نعم': 'yes', 'لا': 'no', 'ايوه': 'yes', 'أيوه': 'yes', 'مجدوله': 'scheduled', 'جاريه': 'in_progress', 'نشطه': 'active', 'مؤرشفه': 'archived', 'محذوفه': 'deleted', 'اونلاين': 'online', 'معفى': 'exempted', 'جارية': 'in_progress', 'مسددة': 'paid', 'مسدد': 'paid', 'مسدده': 'paid', 'المسددة': 'paid', 'المسدد': 'paid', 'خالصة': 'paid', 'خالص': 'paid', 'خالصه': 'paid', 'سدد': 'paid', 'تم_السداد': 'paid', settled: 'paid', cleared: 'paid', paid_in_full: 'paid', 'غير_مسددة': 'not_paid', 'غير_مسدد': 'not_paid', 'غير_مسدده': 'not_paid', 'مش_مسدد': 'not_paid', unsettled: 'not_paid', 'مجاناً': 'exempted', 'مجانا': 'exempted', 'مجاني': 'exempted', 'مجانية': 'exempted', 'مجانيه': 'exempted', 'بدون_مقابل': 'exempted', 'بلا_مقابل': 'exempted', free: 'exempted', complimentary: 'exempted', 'معفاة': 'exempted', 'بعذر': 'absent', 'معذور': 'absent', 'معذورة': 'absent', 'معذوره': 'absent', 'غياب_بعذر': 'absent', 'غائب_بعذر': 'absent', 'غائبة_بعذر': 'absent', 'غايب_بعذر': 'absent', 'بدون_عذر': 'absent', 'غير_معذور': 'absent', excused: 'absent', unexcused: 'absent', 'اعتذر': 'absent', 'اعتذار': 'absent', 'مكالمة': 'online', 'مكالمه': 'online', 'فيديو': 'online', 'مكالمة_فيديو': 'online', 'زوم': 'online', zoom: 'online', video: 'online', video_call: 'online', 'حضورية': 'offline', 'جزئية': 'partial', 'مؤرشفة': 'archived', 'محذوفة': 'deleted', 'إلغاء': 'cancelled', 'الغاء': 'cancelled', 'ألغيت': 'cancelled', 'الغيت': 'cancelled', 'منجزة': 'completed', 'منجزه': 'completed', 'أنجزت': 'completed', 'انجزت': 'completed', 'دفعها': 'paid', 'دفعت': 'paid', 'مدفوعاً': 'paid', 'مدفوعا': 'paid', 'سددت': 'paid', 'سددها': 'paid', 'paid_up': 'paid', 'لم_يتم_الدفع': 'not_paid', 'بانتظار_الدفع': 'not_paid', 'مستحق': 'not_paid', 'مستحقة': 'not_paid', 'مستحقه': 'not_paid', 'آجل': 'not_paid', 'اجل': 'not_paid', 'بالآجل': 'not_paid', 'نصف_مدفوع': 'partial', 'مدفوع_جزئياً': 'partial', 'مدفوع_جزئيا': 'partial', 'دفع_جزئي': 'partial', 'half_paid': 'partial', 'partly_paid': 'partial', 'عربون': 'advance_payment', 'دفعة_مقدمة': 'advance_payment', 'دفعه_مقدمه': 'advance_payment', 'مقدماً': 'advance_payment', 'مقدما': 'advance_payment', 'deposit': 'advance_payment', 'حضر': 'present', 'حضرت': 'present', 'موجود': 'present', 'موجودة': 'present', 'موجوده': 'present', 'غاب': 'absent', 'غابت': 'absent', 'لم_يحضر': 'absent', 'لم_تحضر': 'absent', 'غير_حاضر': 'absent', 'مش_حاضر': 'absent', 'ما_حضرش': 'absent', 'محضرش': 'absent', 'no_show': 'absent', 'تأخر': 'late', 'تاخر': 'late', 'تأخرت': 'late', 'وصل_متأخر': 'late', 'حاضر_متأخر': 'late', 'اون_لاين': 'online', 'أون_لاين': 'online', 'إنترنت': 'online', 'انترنت': 'online', 'internet': 'online', 'بالزوم': 'online', 'google_meet': 'online', 'جوجل_ميت': 'online', 'وجهاً_لوجه': 'offline', 'بالحضور': 'offline', 'شخصياً': 'offline', 'شخصيا': 'offline', 'حضور_فعلي': 'offline', 'اكتملت': 'completed', 'اكتمل': 'completed', 'تمت_الحصة': 'completed', 'خلصت_الحصة': 'completed', 'done': 'completed', 'ended': 'completed', 'تم_الإلغاء': 'cancelled', 'تم_الالغاء': 'cancelled', 'ألغيت_الحصة': 'cancelled', 'الغيت_الحصة': 'cancelled', 'اتحذفت': 'deleted', 'انحذفت': 'deleted', 'حذفت': 'deleted', 'أرشفت': 'archived', 'ارشفت': 'archived', 'في_الأرشيف': 'archived', 'قادمة': 'scheduled', 'قادمه': 'scheduled', 'مقررة': 'scheduled', 'مقرره': 'scheduled', 'upcoming': 'scheduled', 'قيد_التحصيل': 'pending', 'بانتظار': 'pending', 'بدأت': 'in_progress', 'بدات': 'in_progress', 'شغالة': 'in_progress', 'شغاله': 'in_progress', 'started': 'in_progress', 'ongoing': 'in_progress', 'كل_حصة': 'per_lesson', 'بالجلسة': 'per_lesson', 'شهرياً': 'monthly', 'شهريا': 'monthly', 'أسبوعياً': 'weekly', 'اسبوعيا': 'weekly', 'سنوياً': 'yearly', 'يومياً': 'daily', 'تم_التحصيل': 'paid', 'محصلة': 'paid', 'محصل': 'paid', 'قبضت': 'paid', 'تم_القبض': 'paid', 'مدفوع_بالكامل': 'paid', 'دفع_بالكامل': 'paid', 'سدد_بالكامل': 'paid', 'تم_استلام_المبلغ': 'paid', 'المدفوعة': 'paid', 'fully_paid': 'paid', 'payment_received': 'paid', 'prepaid': 'paid', 'مدفوع_مقدماً': 'paid', 'مش_دافع': 'not_paid', 'ما_دفعش': 'not_paid', 'مادفعش': 'not_paid', 'لم_يسدد': 'not_paid', 'ما_سددش': 'not_paid', 'مديون': 'not_paid', 'مديونة': 'not_paid', 'عليه_فلوس': 'not_paid', 'مش_مدفوعة': 'not_paid', 'متأخر_في_الدفع': 'not_paid', 'outstanding': 'not_paid', 'overdue': 'not_paid', 'معفيه': 'exempted', 'إعفاء_كامل': 'exempted', 'اعفاء_كامل': 'exempted', 'خصم_كامل': 'exempted', 'free_of_charge': 'exempted', 'no_charge': 'exempted', 'بدون_فلوس': 'exempted', 'من_غير_فلوس': 'exempted', 'على_حسابي': 'exempted', 'دفع_جزء': 'partial', 'جزء_مدفوع': 'partial', 'دفعة_جزئية': 'partial', 'سدد_جزء': 'partial', 'نص_المبلغ': 'partial', 'part_paid': 'partial', 'partially': 'partial', 'دفعة_أولى': 'advance_payment', 'دفعة_اولى': 'advance_payment', 'قسط_مقدم': 'advance_payment', 'مقدم_الحجز': 'advance_payment', 'رصيد_مقدم': 'advance_payment', 'تحت_الحساب': 'advance_payment', 'advance': 'advance_payment', 'دخل_الحصة': 'present', 'دخلت': 'present', 'انضم': 'present', 'انضمت': 'present', 'حضر_الحصة': 'present', 'joined': 'present', 'attended': 'present', 'ماجاش': 'absent', 'ما_جاش': 'absent', 'مجاش': 'absent', 'ما_حضرتش': 'absent', 'تغيب': 'absent', 'تغيبت': 'absent', 'متغيب': 'absent', 'متغيبة': 'absent', 'فاتته_الحصة': 'absent', 'فاتتها_الحصة': 'absent', 'مريض': 'absent', 'مريضة': 'absent', 'عيان': 'absent', 'عيانة': 'absent', 'sick': 'absent', 'جه_متأخر': 'late', 'جت_متأخرة': 'late', 'دخل_متأخر': 'late', 'دخلت_متأخرة': 'late', 'arrived_late': 'late', 'على_الزوم': 'online', 'عن_طريق_الزوم': 'online', 'عبر_الإنترنت': 'online', 'teams': 'online', 'microsoft_teams': 'online', 'تيمز': 'online', 'skype': 'online', 'سكايب': 'online', 'مكالمة_صوتية': 'online', 'هاتفي': 'online', 'في_السنتر': 'offline', 'بالسنتر': 'offline', 'سنتر': 'offline', 'حضور_في_السنتر': 'offline', 'in_centre': 'offline', 'لغيت': 'cancelled', 'لغيتها': 'cancelled', 'ألغيتها': 'cancelled', 'اتكنسلت': 'cancelled', 'كنسلت': 'cancelled', 'ملغيه': 'cancelled', 'الملغية': 'cancelled', 'تم_إلغاؤها': 'cancelled', 'تم_الغاؤها': 'cancelled', 'اتلغت_الحصة': 'cancelled', 'خلصنا': 'completed', 'خلصنا_الحصة': 'completed', 'الحصة_خلصت': 'completed', 'منتهيه': 'completed', 'المنتهية': 'completed', 'taught': 'completed', 'محجوزة': 'scheduled', 'محددة': 'scheduled', 'مخططة': 'scheduled', 'booked': 'scheduled', 'planned': 'scheduled', 'بدأنا': 'in_progress', 'شغالين': 'in_progress', 'في_الحصة': 'in_progress', 'live': 'in_progress', 'جاري': 'in_progress', 'إيرادات': 'income', 'مدخول': 'income', 'مقبوضات': 'income', 'إيداع': 'income', 'ايداع': 'income', 'راتب': 'income', 'مرتب': 'income', 'نفقات': 'expense', 'سحب': 'expense', 'withdrawal': 'expense', 'حوالة': 'transfer', 'تحويل_بنكي': 'transfer', 'ربع_سنوي': 'quarterly', 'نصف_سنوي': 'semiannual', 'half_yearly': 'semiannual', 'كل_أسبوعين': 'biweekly', 'كل_اسبوعين': 'biweekly', 'كل_شهرين': 'every_2_months', 'مرتين_شهريا': 'semimonthly', 'مرتين_في_الشهر': 'semimonthly', 'twice_monthly': 'semimonthly', 'المسدده': 'paid', 'الملغاه': 'cancelled', 'غائبه': 'absent', 'متأخره': 'late', 'مكالمه_فيديو': 'online', 'غائبه_بعذر': 'absent', 'تمت_الحصه': 'completed', 'خلصت_الحصه': 'completed', 'ألغيت_الحصه': 'cancelled', 'الغيت_الحصه': 'cancelled', 'كل_حصه': 'per_lesson', 'بالجلسه': 'per_lesson', 'باقه': 'package', 'محفظه': 'wallet', 'تسويه': 'adjustment', 'أسبوعيا': 'weekly', 'سنويا': 'yearly', 'يوميا': 'daily', 'محصله': 'paid', 'المدفوعه': 'paid', 'مدفوع_مقدما': 'paid', 'مديونه': 'not_paid', 'مش_مدفوعه': 'not_paid', 'علي_حسابي': 'exempted', 'دفعه_جزئيه': 'partial', 'دفعه_أولي': 'advance_payment', 'دفعه_اولي': 'advance_payment', 'دخل_الحصه': 'present', 'حضر_الحصه': 'present', 'متغيبه': 'absent', 'فاتته_الحصه': 'absent', 'فاتتها_الحصه': 'absent', 'مريضه': 'absent', 'عيانه': 'absent', 'جت_متأخره': 'late', 'دخلت_متأخره': 'late', 'علي_الزوم': 'online', 'مكالمه_صوتيه': 'online', 'الملغيه': 'cancelled', 'اتلغت_الحصه': 'cancelled', 'خلصنا_الحصه': 'completed', 'الحصه_خلصت': 'completed', 'المنتهيه': 'completed', 'محجوزه': 'scheduled', 'محدده': 'scheduled', 'مخططه': 'scheduled', 'في_الحصه': 'in_progress', 'حواله': 'transfer', 'جزئيا': 'partial', 'غايبه': 'absent', 'متاخره': 'late', 'معفي': 'exempted', 'لا_يوجد': 'none', 'bezahlt': 'paid', 'vorausbezahlt': 'paid', 'unbezahlt': 'not_paid', 'nicht_bezahlt': 'not_paid', 'offen': 'not_paid', 'fällig': 'not_paid', 'faellig': 'not_paid', 'befreit': 'exempted', 'kostenlos': 'exempted', 'gratis': 'exempted', 'teilzahlung': 'partial', 'teilweise_bezahlt': 'partial', 'anzahlung': 'advance_payment', 'abgesagt': 'cancelled', 'ausgefallen': 'cancelled', 'stattgefunden': 'completed', 'abgeschlossen': 'completed', 'geplant': 'scheduled', 'anwesend': 'present', 'abwesend': 'absent', 'krank': 'absent', 'entschuldigt': 'absent', 'verspätet': 'late', 'präsenz': 'offline', 'praesenz': 'offline', 'المكتمله': 'completed', 'الحاضر': 'present', 'الحاضره': 'present', 'الغائبه': 'absent', 'المتأخر': 'late', 'المعلق': 'pending', 'المؤرشف': 'archived', 'المحذوف': 'deleted', 'النشط': 'active', 'المجدوله': 'scheduled', 'الجاريه': 'in_progress', 'الجزئي': 'partial', 'مدفوعين': 'paid', 'مسددين': 'paid', 'حاضرين': 'present', 'غائبين': 'absent', 'مكتملين': 'completed', 'ملغيين': 'cancelled', 'معفيين': 'exempted', 'متأخرين': 'late', 'استلمت': 'paid', 'وصلني': 'paid', 'تم_الاستلام': 'paid', 'وصل_المبلغ': 'paid', 'دفع_كامل': 'paid', 'سداد_كامل': 'paid', 'تم_الدفع_بنجاح': 'paid', 'خدت_الفلوس': 'paid', 'لسه_ما_دفعش': 'not_paid', 'لسا_مدفعش': 'not_paid', 'باقي_عليه': 'not_paid', 'عليه_مبلغ': 'not_paid', 'دفع_النص': 'partial', 'دفعت_النص': 'partial', 'دفع_نصف_المبلغ': 'partial', 'مجامله': 'exempted', 'دخل': 'income', 'إيراد': 'income', 'ايراد': 'income', 'أرباح': 'income', 'ارباح': 'income', 'einnahmen': 'income', 'einnahme': 'income', 'مصروف': 'expense', 'مصروفات': 'expense', 'مصاريف': 'expense', 'خساره': 'expense', 'ausgaben': 'expense', 'ausgabe': 'expense', 'تحويل': 'transfer', 'überweisung': 'transfer', 'ueberweisung': 'transfer', 'نقدي': 'cash', 'كاش': 'cash', 'bar': 'cash', 'بنك': 'bank', 'سنوي': 'yearly', 'يومي': 'daily', 'كل_شهر': 'monthly', 'كل_أسبوع': 'weekly', 'كل_اسبوع': 'weekly', 'كل_يوم': 'daily', 'كل_سنه': 'yearly', 'نصف_شهري': 'semimonthly', 'fortnightly': 'biweekly', 'every_two_weeks': 'biweekly', 'täglich': 'daily', 'wöchentlich': 'weekly', 'monatlich': 'monthly', 'jährlich': 'yearly', 'vierteljährlich': 'quarterly', 'halbjährlich': 'semiannual', 'مؤجله': 'scheduled', 'مؤجل': 'scheduled', 'المؤجله': 'scheduled', 'اتأجلت': 'scheduled', 'تأجيل': 'scheduled', postponed: 'scheduled', rescheduled: 'scheduled', deferred: 'scheduled', verschoben: 'scheduled', verlegt: 'scheduled', held: 'completed', conducted: 'completed', delivered: 'completed', gehalten: 'completed', 'durchgeführt': 'completed', paid_in_cash: 'paid', cash_paid: 'paid', received: 'paid', collected: 'paid', settled_up: 'paid', erhalten: 'paid', eingegangen: 'paid', partially_paid: 'partial', comped: 'exempted', in_arrears: 'not_paid', balance_due: 'not_paid', amount_due: 'not_paid', 'überfällig': 'not_paid', ueberfaellig: 'not_paid', ausstehend: 'not_paid', payment_pending: 'pending', tardy: 'late', on_time: 'present', 'pünktlich': 'present', puenktlich: 'present', absentee: 'absent', unentschuldigt: 'absent', fehlend: 'absent', distance_learning: 'online', e_learning: 'online', webinar: 'online', on_campus: 'offline', at_center: 'offline', at_centre: 'offline', classroom: 'offline', 'في_الفصل': 'offline', 'بالمدرسه': 'offline', salary: 'income', bonus: 'income', 'مكافأه': 'income', 'استرداد': 'income', rent: 'expense', 'إيجار': 'expense', 'ايجار': 'expense', 'فواتير': 'expense', 'مواصلات': 'expense', every_month: 'monthly', every_week: 'weekly', every_day: 'daily', every_year: 'yearly', alle_zwei_wochen: 'biweekly', zweimal_monatlich: 'semimonthly', '14_tägig': 'biweekly', 'كل_يومين': 'every_2_days', 'مرتين_في_الأسبوع': 'twice_weekly', 'مرتين_في_الاسبوع': 'twice_weekly', 'مرتين_أسبوعيا': 'twice_weekly', 'مرتين_اسبوعيا': 'twice_weekly', twice_a_week: 'twice_weekly', cancelled_by_student: 'cancelled', cancelled_by_teacher: 'cancelled', cancelled_by_parent: 'cancelled', canceled_by_student: 'cancelled', canceled_by_teacher: 'cancelled', canceled_by_parent: 'cancelled', in_session: 'in_progress', left_early: 'present', 'مشي_بدري': 'present', 'حضر_نص_الحصه': 'present', partial_attendance: 'present', refunded: 'not_paid', void: 'not_paid', voided: 'not_paid', 'تم_الاسترداد': 'not_paid', charged: 'not_paid', invoiced: 'not_paid', billed: 'not_paid', to_be_paid: 'not_paid', yet_to_pay: 'not_paid', pay_later: 'not_paid', 'لسه_هيدفع': 'not_paid', 'هيدفع_بعدين': 'not_paid', waived_fee: 'exempted', fee_waived: 'exempted', on_hold: 'pending', paused: 'pending', frozen: 'pending', 'معلقه': 'pending', 'موقوفه': 'pending', 'مجمده': 'pending', every_2_weeks: 'biweekly', every_other_week: 'biweekly', alle_2_wochen: 'biweekly', every_fortnight: 'biweekly', every_other_month: 'every_2_months', semi_annual: 'semiannual', 'كل_نصف_سنه': 'semiannual', 'كل_ربع_سنه': 'quarterly', jeden_monat: 'monthly', jede_woche: 'weekly', jeden_tag: 'daily', jedes_jahr: 'yearly', '3_times_a_week': 'thrice_weekly', three_times_a_week: 'thrice_weekly', 'ثلاث_مرات_أسبوعيا': 'thrice_weekly', 'ثلاث_مرات_اسبوعيا': 'thrice_weekly', 'كل_٣_أيام': 'every_3_days', 'كل_3_أيام': 'every_3_days', 'كل_٣_ايام': 'every_3_days', 'كل_3_ايام': 'every_3_days', 'كل_ثلاثه_أيام': 'every_3_days', 'كل_ثلاثه_ايام': 'every_3_days', gift: 'income', 'هديه': 'income', commission: 'income', 'عموله': 'income', taxes: 'expense', 'ضرائب': 'expense', insurance: 'expense', 'تأمين': 'expense', subscription: 'expense', 'اشتراك': 'expense', utilities: 'expense', 'مرافق': 'expense', 'كهرباء': 'expense', food: 'expense', 'طعام': 'expense', health: 'expense', 'علاج': 'expense', shopping: 'expense', 'تسوق': 'expense', travel: 'expense', 'سفر': 'expense', fees: 'expense', 'رسوم': 'expense', penalty: 'expense', 'غرامه': 'expense', donation: 'expense', 'تبرع': 'expense', fully_settled: 'paid', all_paid: 'paid', payment_complete: 'paid', payment_completed: 'paid', balance_cleared: 'paid', zero_balance: 'paid', no_balance_due: 'paid', nothing_due: 'paid', 'تمت_التسويه': 'paid', 'اتسددت': 'paid', 'اتسدد': 'paid', 'خلص_اللي_عليه': 'paid', 'خلصت_اللي_عليها': 'paid', 'مفيش_عليه_حاجه': 'paid', 'مفيش_عليها_حاجه': 'paid', overpaid: 'paid', 'دفع_زياده': 'paid', 'دفعت_زياده': 'paid', awaiting_payment: 'not_paid', pending_payment: 'not_paid', due_now: 'not_paid', will_pay: 'not_paid', promised_to_pay: 'not_paid', 'وعد_يدفع': 'not_paid', 'وعدت_تدفع': 'not_paid', 'لسه_عليه': 'not_paid', 'لسه_عليها': 'not_paid', 'متبقي_عليه': 'not_paid', 'متبقي_عليها': 'not_paid', refunded_to_parent: 'not_paid', partly_settled: 'partial', 'دفع_جزء_من_المبلغ': 'partial', 'دفعت_جزء_من_المبلغ': 'partial', 'سدد_نصها': 'partial', 'سددت_نصها': 'partial', partially_refunded: 'partial', scholarship: 'exempted', 'منحه': 'exempted', 'منحه_كامله': 'exempted', on_the_house: 'exempted', 'ضيافه': 'exempted', courtesy: 'exempted', called_off: 'cancelled', no_lesson: 'cancelled', 'مفيش_حصه': 'cancelled', 'ما_فيش_حصه': 'cancelled', lesson_done: 'completed', wrapped_up: 'completed', 'تمت_الحصه_بنجاح': 'completed', to_be_held: 'scheduled', 'لسه_هتتاخد': 'scheduled', 'لسه_هيتاخد': 'scheduled', came_late: 'late', 'وصلت_متأخره': 'late', 'وصلت_متاخره': 'late', excused_absence: 'absent', 'غياب_مبرر': 'absent', 'من_البيت': 'online', in_the_classroom: 'offline', cashback: 'income', groceries: 'expense', transportation: 'expense', medical: 'expense', education: 'expense', clothing: 'expense', entertainment: 'expense', charity: 'expense', loan_repayment: 'expense', 'زكاه': 'expense', 'صدقه': 'expense', 'بقاله': 'expense', 'أدويه': 'expense', 'ادويه': 'expense', 'ملابس': 'expense', 'ترفيه': 'expense', 'قسط': 'expense', 'مصاريف_مدرسه': 'expense', twice_a_month: 'semimonthly', once_a_week: 'weekly', once_a_month: 'monthly', 'مره_في_الأسبوع': 'weekly', 'مره_في_الاسبوع': 'weekly', 'مره_في_الشهر': 'monthly', einmal_pro_woche: 'weekly', einmal_im_monat: 'monthly', zweimal_im_monat: 'semimonthly', every_quarter: 'quarterly', twice_a_year: 'semiannual', 'مرتين_في_السنه': 'semiannual', 'تم_الدفع_بالكامل': 'paid', beglichen: 'paid', ausgeglichen: 'paid', unpaid_balance: 'not_paid', still_owes: 'not_paid', 'لسه_مدفعش': 'not_paid', noch_offen: 'not_paid', paid_half: 'partial', 'دفع_النصف': 'partial', 'fällt_aus': 'cancelled', faellt_aus: 'cancelled', fertig: 'completed', 'الجايه': 'scheduled', bevorstehend: 'scheduled', arrived_on_time: 'present', 'حضر_في_معاده': 'present', via_zoom: 'online', per_zoom: 'online', 'علي_زووم': 'online', vor_ort: 'offline', alle_zwei_monate: 'every_2_months', semi_monthly: 'semimonthly', once_a_year: 'yearly', einmal_pro_jahr: 'yearly', '4_times_a_month': 'four_times_monthly', four_times_a_month: 'four_times_monthly', 'أربع_مرات_في_الشهر': 'four_times_monthly', 'اربع_مرات_في_الشهر': 'four_times_monthly', interest: 'income', 'فوائد': 'income', dividend: 'income', pension: 'income', 'معاش': 'income', mortgage: 'expense', 'بنزين': 'expense', fuel: 'expense', parking: 'expense', 'صيانه': 'expense', maintenance: 'expense', 'حضانه': 'expense', childcare: 'expense', 'فاتوره': 'expense', bill: 'expense', 'كهربا': 'expense', 'مياه': 'expense', 'غاز': 'expense', 'تم_تحويل_المبلغ': 'paid', 'حول_المبلغ': 'paid', 'المبلغ_وصل': 'paid', 'استلمت_المبلغ': 'paid', cash_received: 'paid', money_received: 'paid', transfer_received: 'paid', 'لم_يتم_السداد': 'not_paid', payment_outstanding: 'not_paid', balance_outstanding: 'not_paid', still_to_pay: 'not_paid', offener_betrag: 'not_paid', noch_zu_zahlen: 'not_paid', 'غير_مسدد_بعد': 'not_paid', 'دفع_جزء_وباقي_جزء': 'partial', partial_payment_made: 'partial', paid_part: 'partial', 'معفي_من_الدفع': 'exempted', 'لا_يوجد_مبلغ_مستحق': 'exempted', no_fee: 'exempted', fee_exempt: 'exempted', 'gebührenfrei': 'exempted', 'الحصه_اتلغت': 'cancelled', lesson_cancelled: 'cancelled', session_cancelled: 'cancelled', wurde_abgesagt: 'cancelled', findet_nicht_statt: 'cancelled', lesson_finished: 'completed', session_completed: 'completed', 'انتهت_الحصه': 'completed', 'الحصه_انتهت': 'completed', lesson_scheduled: 'scheduled', 'الحصه_الجايه': 'scheduled', steht_an: 'scheduled', was_present: 'present', 'كان_حاضر': 'present', 'حضرت_الحصه': 'present', 'تأخرت_عن_الحصه': 'late', late_arrival: 'late', 'kam_zu_spät': 'late', 'كان_غائب': 'absent', 'لم_يحضر_الحصه': 'absent', was_absent: 'absent', nicht_erschienen: 'absent', online_via_zoom: 'online', zoom_lesson: 'online', 'حصه_أونلاين': 'online', per_video: 'online', 'über_zoom': 'online', via_meet: 'online', 'حصه_حضوريه': 'offline', in_person_lesson: 'offline', offline_lesson: 'offline', im_klassenzimmer: 'offline', 'في_المدرسه': 'offline', every_other_day: 'every_2_days', alle_zwei_tage: 'every_2_days', every_two_months: 'every_2_months', '3_times_a_month': 'three_times_monthly', three_times_a_month: 'three_times_monthly', every_half_year: 'semiannual', semi_annually: 'semiannual', alle_zwei_jahre: 'every_2_years', 'كل_سنتين': 'every_2_years', once_every_two_years: 'every_2_years', alle_drei_wochen: 'every_3_weeks', dreimal_pro_woche: 'thrice_weekly', every_six_months: 'every_6_months', 'عائد': 'income', rental_income: 'income', salary_payment: 'income', 'مرتب_شهري': 'income', supermarket: 'expense', 'سوبر_ماركت': 'expense', restaurant: 'expense', 'مطعم': 'expense', coffee: 'expense', 'قهوه': 'expense', taxi: 'expense', 'تاكسي': 'expense', pharmacy: 'expense', 'صيدليه': 'expense', doctor: 'expense', 'دكتور': 'expense', hospital: 'expense', 'مستشفي': 'expense', internet_bill: 'expense', 'اشتراك_إنترنت': 'expense', mobile_recharge: 'expense', 'شحن_موبايل': 'expense', books: 'expense', 'كتب': 'expense', printing: 'expense', 'طباعه': 'expense', car_repair: 'expense', 'تصليح_العربيه': 'expense', rent_payment: 'expense', 'دفع_الإيجار': 'expense', 'هدايا': 'expense', gifts: 'expense', 'تم_دفع_المبلغ': 'paid', 'دفع_المبلغ_كامل': 'paid', paid_the_amount: 'paid', payment_done: 'paid', 'تم_تحويل_الفلوس': 'paid', 'وصل_التحويل': 'paid', 'überwiesen': 'paid', zahlung_erhalten: 'paid', 'المبلغ_لم_يصل': 'not_paid', 'لسه_ما_وصلش': 'not_paid', not_received_yet: 'not_paid', zahlung_ausstehend: 'not_paid', rechnung_offen: 'not_paid', 'دفع_جزء_من_الفلوس': 'partial', 'جزء_اتدفع': 'partial', half_payment: 'partial', teilbetrag_bezahlt: 'partial', 'من_غير_ما_يدفع': 'exempted', kostenfrei: 'exempted', 'ohne_gebühr': 'exempted', fee_free: 'exempted', 'تم_إلغاء_الحصه': 'cancelled', lesson_was_cancelled: 'cancelled', 'stunde_fällt_aus': 'cancelled', 'الحصه_تمت': 'completed', lesson_over: 'completed', stunde_beendet: 'completed', 'الحصه_القادمه': 'scheduled', upcoming_lesson: 'scheduled', 'nächste_stunde': 'scheduled', 'حضر_في_الوقت': 'present', was_there: 'present', war_da: 'present', 'جاء_متأخر': 'late', 'verspätet_gekommen': 'late', 'ما_حضرش_الحصه': 'absent', did_not_attend: 'absent', nicht_da: 'absent', fehlte: 'absent', 'عن_طريق_الإنترنت': 'online', via_internet: 'online', online_lesson: 'online', im_online_unterricht: 'online', face_to_face_lesson: 'offline', 'حضور_في_المدرسه': 'offline', every_ten_days: 'every_10_days', alle_zehn_tage: 'every_10_days', 'كل_عشره_أيام': 'every_10_days', 'كل_عشره_ايام': 'every_10_days', 'alle_fünf_wochen': 'every_5_weeks', once_every_three_months: 'every_3_months', 'كل_ثلاثه_شهور': 'every_3_months', four_times_a_week: 'four_times_weekly', 'أربع_مرات_أسبوعيا': 'four_times_weekly', 'اربع_مرات_اسبوعيا': 'four_times_weekly', viermal_pro_woche: 'four_times_weekly', every_eighteen_months: 'every_18_months', alle_sechs_monate: 'every_6_months', freelance_income: 'income', 'دخل_إضافي': 'income', 'بيع': 'income', sales: 'income', bus_fare: 'expense', haircut: 'expense', 'حلاقه': 'expense', gym: 'expense', 'جيم': 'expense', petrol: 'expense', school_fees: 'expense', 'مصاريف_المدرسه': 'expense', water_bill: 'expense', 'فاتوره_المياه': 'expense', electricity: 'expense', 'سدد_المبلغ_بالكامل': 'paid', 'خلص_الحساب': 'paid', 'حسابه_خالص': 'paid', paid_the_full_amount: 'paid', fully_paid_up: 'paid', alles_bezahlt: 'paid', betrag_beglichen: 'paid', 'الفلوس_وصلت': 'paid', 'استلمت_الفلوس': 'paid', 'سدد_اللي_عليه': 'paid', 'دفع_اللي_عليه_كله': 'paid', 'ما_عليهوش_حاجه': 'paid', 'رصيده_صفر': 'paid', 'تمت_المحاسبه': 'paid', 'لسه_عليه_فلوس': 'not_paid', 'لسه_مديون': 'not_paid', 'في_ذمته': 'not_paid', outstanding_amount: 'not_paid', betrag_offen: 'not_paid', 'لم_يسدد_بعد': 'not_paid', 'ما_دفعش_لسه': 'not_paid', 'الفلوس_ما_وصلتش': 'not_paid', 'التحويل_ما_وصلش': 'not_paid', waiting_for_payment: 'not_paid', 'في_انتظار_التحويل': 'not_paid', 'سدد_نصف_المبلغ': 'partial', paid_half_the_amount: 'partial', paid_partly: 'partial', 'جزء_من_المبلغ_اتدفع': 'partial', 'دفع_العربون': 'advance_payment', deposit_paid: 'advance_payment', anzahlung_geleistet: 'advance_payment', 'مجاني_تماما': 'exempted', completely_free: 'exempted', lesson_cancelled_today: 'cancelled', stunde_abgesagt: 'cancelled', 'اتأجلت_الحصه': 'scheduled', 'تأجيل_الحصه': 'scheduled', lesson_postponed: 'scheduled', 'الحصه_اتأجلت_لبكره': 'scheduled', stunde_vorbei: 'completed', 'حصه_مجدوله': 'scheduled', 'معاد_الحصه_الجايه': 'scheduled', lesson_booked: 'scheduled', terminiert: 'scheduled', gebucht: 'scheduled', 'حصه_محجوزه': 'scheduled', present_today: 'present', 'تأخر_عن_الحصه': 'late', 'zu_spät': 'late', 'غاب_عن_الحصه': 'absent', absent_today: 'absent', 'مش_موجود': 'absent', remote_lesson: 'online', virtuell: 'online', 'علي_زوم': 'online', semiannually: 'semiannual', twice_yearly: 'semiannual', annually: 'yearly', 'ثلاث_مرات_شهريا': 'three_times_monthly', 'ثلاث_مرات_في_الشهر': 'three_times_monthly', dreimal_im_monat: 'three_times_monthly', rent_income: 'income', 'إيجار_وارد': 'income', 'ايجار_وارد': 'income', refund_received: 'income', 'هديه_وارده': 'income', transport: 'expense', uber: 'expense', 'أوبر': 'expense', medicine: 'expense', 'دواء': 'expense', 'طبيب': 'expense', clothes: 'expense', shoes: 'expense', 'حذاء': 'expense', 'فاتوره_النت': 'expense', phone_bill: 'expense', 'فاتوره_الموبايل': 'expense', stationery: 'expense', 'أدوات_مكتبيه': 'expense', zakat: 'expense', 'سداد_قرض': 'expense', tuition: 'expense', 'مصروفات_دراسيه': 'expense', 'خلصت_حسابها': 'paid', 'حسابها_خلص': 'paid', 'خلص_حسابه': 'paid', paid_in_full_today: 'paid', rechnung_bezahlt: 'paid', 'تم_إرسال_المبلغ': 'paid', 'وصلني_التحويل': 'paid', 'سددت_حسابها': 'paid', 'لسه_ما_سددش': 'not_paid', 'لسه_ما_سددتش': 'not_paid', 'مبلغ_مستحق': 'not_paid', 'الدفع_لم_يصل': 'not_paid', 'دفع_نص': 'partial', 'سددت_نص': 'partial', paid_a_portion: 'partial', 'الحصه_فاتت': 'completed', 'حاضر_النهارده': 'present', 'حاضره_النهارده': 'present', nicht_anwesend: 'absent', online_class: 'online', 'وجه_لوجه': 'offline', 'أسبوع_وأسبوع_لا': 'biweekly', 'كل_أسبوعين_مره': 'biweekly', zweimal_wöchentlich: 'twice_weekly', '٣_مرات_أسبوعيا': 'thrice_weekly', dreimal_wöchentlich: 'thrice_weekly', 'كل_ست_شهور': 'semiannual', 'راتب_وارد': 'income', gehalt: 'income', 'prämie': 'income', 'فوايد_بنك': 'income', zinsen: 'income', lebensmittel: 'expense', electricity_bill: 'expense', 'فاتوره_الكهربا': 'expense', stromrechnung: 'expense', 'فاتوره_الميه': 'expense', wasserrechnung: 'expense', miete: 'expense', benzin: 'expense', doctor_visit: 'expense', arzt: 'expense', apotheke: 'expense', schulgeld: 'expense', tax: 'expense', 'ضرايب': 'expense', steuer: 'expense', versicherung: 'expense', spende: 'expense', repair: 'expense', 'تصليح': 'expense', reparatur: 'expense', friseur: 'expense', 'حولت_الفلوس': 'paid', 'دفعت_كله': 'paid', 'خلاص_دفعت': 'paid', bezahlt_worden: 'paid', geld_erhalten: 'paid', all_paid_up: 'paid', 'أنهت_الدفع': 'paid', 'انهت_الدفع': 'paid', 'لسه_مديونه': 'not_paid', 'عليها_فلوس': 'not_paid', 'المبلغ_لسه_ما_وصلش': 'not_paid', 'ما_وصلش_الدفع': 'not_paid', 'لسه_عليها_حساب': 'not_paid', 'لم_يتم_الدفع_بعد': 'not_paid', 'دفعت_شويه': 'partial', 'جزء_من_المبلغ': 'partial', paid_some: 'partial', 'كانت_موجوده_النهارده': 'present', anwesend_gewesen: 'present', 'ما_جاتش': 'absent', 'غابت_النهارده': 'absent', 'präsenzunterricht': 'offline', stunde_gehalten: 'completed', 'يوم_ويوم_لا': 'every_2_days', jeden_zweiten_tag: 'every_2_days', every_two_days: 'every_2_days', 'كل_تلات_أيام': 'every_3_days', 'كل_تلات_ايام': 'every_3_days', 'نص_سنوي': 'semiannual', provision: 'income', gewinn: 'income', mieteinnahme: 'income', verkauf: 'income', geschenk: 'income', fahrtkosten: 'expense', 'أكل': 'expense', essen: 'expense', kleidung: 'expense', 'موبايل': 'expense', handy: 'expense', 'bücher': 'expense', abo: 'expense', fitnessstudio: 'expense', 'zahlung_eingegangen': 'paid', 'betrag_erhalten': 'paid', 'paid_completely': 'paid', 'vollständig_bezahlt': 'paid', 'اتحصل_المبلغ': 'paid', 'حولت_المبلغ_كامل': 'paid', 'دفعت_الحساب_كله': 'paid', 'لسه_ما_دفعتش': 'not_paid', 'ما_سددتش': 'not_paid', 'لم_تسدد_بعد': 'not_paid', 'offene_rechnung': 'not_paid', 'owes_money': 'not_paid', 'الدفع_متأخر': 'not_paid', 'لسه_الحساب_مفتوح': 'not_paid', 'دفعت_جزء': 'partial', 'سددت_جزء': 'partial', 'partial_payment': 'partial', 'سداد_جزئي': 'partial', 'دفعت_شويه_من_الحساب': 'partial', 'جات_النهارده': 'present', 'كانت_حاضره': 'present', 'war_anwesend': 'present', 'attended_today': 'present', 'showed_up': 'present', 'غايبه_النهارده': 'absent', 'مش_موجوده_النهارده': 'absent', 'war_nicht_da': 'absent', 'failed_to_attend': 'absent', 'fernunterricht': 'online', 'online_unterricht': 'online', 'في_المركز': 'offline', 'stunde_stattgefunden': 'completed', 'unterricht_gehalten': 'completed', 'lesson_held': 'completed', 'الحصه_اتعملت': 'completed', 'تم_عقد_الحصه': 'completed', 'lesson_called_off': 'cancelled', 'كل_أربع_أيام': 'every_4_days', 'كل_اربع_ايام': 'every_4_days', 'alle_drei_tage': 'every_3_days', 'every_three_days': 'every_3_days', 'كل_خمس_أيام': 'every_5_days', 'كل_خمس_ايام': 'every_5_days', 'alle_fünf_tage': 'every_5_days', 'every_five_days': 'every_5_days', 'zweimal_pro_woche': 'twice_weekly', 'كل_تلات_شهور': 'quarterly', 'كل_نص_شهر': 'semimonthly', 'zuschuss': 'income', 'دعم': 'income', 'rückerstattung': 'income', 'dividende': 'income', 'أرباح_أسهم': 'income', 'nebeneinkommen': 'income', 'honorar': 'income', 'أتعاب': 'income', 'fahrkarte': 'expense', 'kaffee': 'expense', 'gasrechnung': 'expense', 'فاتوره_الغاز': 'expense', 'wartung': 'expense', 'büromaterial': 'expense', 'druckkosten': 'expense', 'werbung': 'expense', 'إعلانات': 'expense', 'تسويق': 'expense', 'marketing': 'expense', 'وقود': 'expense', 'reise': 'expense', 'فندق': 'expense', 'hotel': 'expense', 'betrag_überwiesen': 'paid', 'amount_received': 'paid', 'سددت_الحساب': 'paid', 'حسابها_اتسدد': 'paid', 'money_transferred': 'paid', 'الفلوس_اتحولت': 'paid', 'ausstehende_zahlung': 'not_paid', 'الفاتوره_مفتوحه': 'not_paid', 'لسه_الفاتوره_مفتوحه': 'not_paid', 'offener_posten': 'not_paid', 'balance_still_owed': 'not_paid', 'دفعت_نص_الحساب': 'partial', 'سددت_نصف_الحساب': 'partial', 'half_of_it_paid': 'partial', 'دفعت_ربع_المبلغ': 'partial', 'حضرت_النهارده': 'present', 'وصلت_الحصه': 'present', 'sie_war_da': 'present', 'she_attended': 'present', 'ما_جاتش_النهارده': 'absent', 'did_not_show_up': 'absent', 'هي_ما_جاتش': 'absent', 'zoom_unterricht': 'online', 'video_lesson': 'online', 'حصه_فيديو': 'online', 'عن_طريق_النت': 'online', 'الدرس_خلص': 'completed', 'stunde_ausgefallen': 'cancelled', 'free_lesson': 'exempted', 'حصه_مجانيه': 'exempted', 'معفيه_من_الدفع': 'exempted', 'كل_ست_أيام': 'every_6_days', 'كل_ست_ايام': 'every_6_days', 'alle_sechs_tage': 'every_6_days', 'every_six_days': 'every_6_days', 'كل_عشر_أيام': 'every_10_days', 'كل_عشر_ايام': 'every_10_days', 'كل_أربع_شهور': 'every_4_months', 'كل_اربع_شهور': 'every_4_months', 'alle_vier_monate': 'every_4_months', 'every_four_months': 'every_4_months', 'كل_خمس_شهور': 'every_5_months', 'alle_fünf_monate': 'every_5_months', 'every_five_months': 'every_5_months', 'راتب_شهري': 'income', 'gehaltseingang': 'income', 'دخل_شهري': 'income', 'schulmaterial': 'expense', 'أدوات_مدرسيه': 'expense', 'ضريبه': 'expense', 'رسوم_بنكيه': 'expense', 'bankgebühren': 'expense', 'medikamente': 'expense', 'إيجار_شقه': 'expense', 'geschenke': 'expense', 'مصاريف_بيت': 'expense', 'supermarkt': 'expense', 'versicherungsbeitrag': 'expense', 'اشتراك_شهري': 'expense' , payment_cleared: 'paid', 'تم_استلام_الدفع': 'paid', 'überweisung_erhalten': 'paid', cash_handed_over: 'paid', 'betrag_fällig': 'not_paid', 'المبلغ_مستحق': 'not_paid', 'لسه_عليهم_فلوس': 'not_paid', 'دفعت_تلت_المبلغ': 'partial', a_third_paid: 'partial', ein_drittel_bezahlt: 'partial', 'دفعت_معظم_المبلغ': 'partial', 'هي_موجوده': 'present', she_showed_up: 'present', 'حاضره_معانا': 'present', 'هي_غايبه': 'absent', she_was_away: 'absent', fehlte_heute: 'absent', 'حصه_جوجل_ميت': 'online', teams_unterricht: 'online', 'الدرس_اتعمل': 'completed', 'الدرس_اتلغي': 'cancelled', kostenlose_stunde: 'exempted', no_charge_lesson: 'exempted', 'كل_سبع_أيام': 'every_7_days', 'كل_سبع_ايام': 'every_7_days', every_seven_days: 'every_7_days', alle_sieben_tage: 'every_7_days', 'كل_تمن_أيام': 'every_8_days', 'كل_تمن_ايام': 'every_8_days', every_eight_days: 'every_8_days', alle_acht_tage: 'every_8_days', 'كل_سبع_شهور': 'every_7_months', every_seven_months: 'every_7_months', alle_sieben_monate: 'every_7_months', 'كل_تمن_شهور': 'every_8_months', every_eight_months: 'every_8_months', alle_acht_monate: 'every_8_months', bonus_payment: 'income', 'مكافأه_شهريه': 'income', 'كورسات': 'expense', weiterbildung: 'expense', 'أكل_وشرب': 'expense', geld_eingegangen: 'paid', rechnung_beglichen: 'paid', 'دفعت_كاش_النهارده': 'paid', paid_via_instapay: 'paid', 'حولت_انستاباي': 'paid', 'الرصيد_لسه_مفتوح': 'not_paid', 'في_ذمتها_مبلغ': 'not_paid', 'في_ذمته_مبلغ': 'not_paid', 'دفعت_جزء_بسيط': 'partial', small_part_paid: 'partial', einen_teil_bezahlt: 'partial', joined_the_lesson: 'present', 'ما_وصلتش': 'absent', did_not_show: 'absent', skype_lesson: 'online', 'حصه_فيس_تايم': 'online', 'مفيش_حصه_النهارده': 'cancelled', 'حصه_تجريبيه_مجانيه': 'exempted', trial_lesson_free: 'exempted', schnupperstunde_kostenlos: 'exempted', 'كل_تسع_أيام': 'every_9_days', 'كل_تسع_ايام': 'every_9_days', every_nine_days: 'every_9_days', alle_neun_tage: 'every_9_days', 'كل_تسع_شهور': 'every_9_months', every_nine_months: 'every_9_months', alle_neun_monate: 'every_9_months', 'كل_عشر_شهور': 'every_10_months', every_ten_months: 'every_10_months', alle_zehn_monate: 'every_10_months', 'فوايد': 'income', bank_interest: 'income', 'اشتراك_نت': 'expense', internet_subscription: 'expense', handyvertrag: 'expense', 'اشتراك_موبايل': 'expense' /* R53 paid/owing/att/platform/freq/finance-cat */ /* R52 paid/owing/att/platform/freq/finance-cat */ /* R51 paid/owing/att/platform/freq/finance-cat */ /* R50 paid/owing/att/platform/freq/finance-cat */ /* R49 paid/owing/att/platform/freq/finance-cat */ /* R48 paid/owing/att/platform/freq/finance-cat */ /* R47 settled/owing/postponed/att/platform/freq/finance-cat */ /* R46 paid-in-full/owing/att/platform/freq/finance-cat */ /* R45 transfer-received/owing/exempt/cancelled/att/platform/freq/finance-cat */ /* R44 beglichen/owes/fällt-aus/zoom/freq/finance-cat */ /* R43 settled/owing/scholarship/called-off/freq/finance-cat */ /* R42 cancelled-by/refund/on-hold/freq/finance-cat */ /* R41 postponed/held/en-de-pay/att/platform/finance/freq */ /* R40 german/definite/plural/received/finance/freq */ /* R39 folded keys */ /* R39 phrases/folding */ /* R38b verb forms */ }; // R38 settled/free/excused/online
const normToken20 = (v: unknown): string => {
  const t = String(v ?? '').normalize('NFKC').trim().toLowerCase().replace(/[\u064B-\u0652\u0670\u0640\u200B-\u200F\uFEFF]/g, '').replace(/[\s-]+/g, '_').replace(/^[^a-z0-9\u00C0-\u024F\u0600-\u06FF]+/u, '').replace(/[^a-z0-9\u00C0-\u024F\u0600-\u06FF]+$/u, '').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
  return AR34[t] || t;
};
const boolish20 = (v: unknown): boolean => v === true || v === 1
  || (typeof v === 'string' && ['true', 'yes', 'on', 'y', '1', 'نعم'].includes(v.trim().toLowerCase()));
const stamp20 = (v: unknown): boolean =>
  (typeof v === 'number' && Number.isFinite(v) && v > 0)
  || (typeof v === 'string' && v.trim() !== ''
    && !['0', 'false', 'null', 'no', 'لا'].includes(v.trim().toLowerCase()));
// R23R23: archived:'true'/isArchived morning students still counted.
const isArchivedStudent20 = (s: any): boolean => !!s
  && (normToken20(s.status) === 'archived' || boolish20(s.archived) || boolish20(s.isArchived) || stamp20(s.archivedAt));
const isDeletedStudent20 = (s: any): boolean => !!s
  && (boolish20(s.deleted) || boolish20(s.isDeleted) || normToken20(s.status) === 'deleted'
    || stamp20(s.deletedAt));
// R34: Arabic/grouped money read NaN through Number(); boolean NaN.
const money20 = (v: unknown): number => parseHumanNumber(v);

// Review 13 #61: placeholder "no homework" texts must never be sent
// as homework to solve/prepare.
const NO_HOMEWORK_REMINDER_TEXTS = new Set([
  'لا يوجد واجب', 'لا يوجد واجب سابق', 'لا يوجد', 'غير محدد',
  'keine hausaufgabe', 'keine hausaufgaben', 'none assigned', 'none', 'no homework'
]);
export function isNoHomeworkReminderText(text: string | null | undefined): boolean {
  return NO_HOMEWORK_REMINDER_TEXTS.has(String(text || '').trim().toLowerCase());
}

export type QueueTemplateType = 'egyptian' | 'streamlined' | 'standard' | 'reminder' | 'custom';

export interface QueueProgressState {
  sentStudentIds: string[];
  skippedStudentIds: string[];
  timestamps: Record<string, string>; // studentId -> '10:35 ص'
  lastActiveStudentId?: string;
}

const ARABIC_DAYS = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

export function getArabicDayFromDate(dateStr?: string, fallbackDay?: string): string {
  if (dateStr) {
    try {
      const d = parseLocalDate(dateStr);
      const dayIdx = d.getDay();
      if (dayIdx >= 0 && dayIdx < 7) {
        return ARABIC_DAYS[dayIdx];
      }
    } catch {}
  }
  if (fallbackDay) {
    const map: Record<string, string> = {
      sunday: 'الأحد', monday: 'الإثنين', tuesday: 'الثلاثاء', wednesday: 'الأربعاء',
      thursday: 'الخميس', friday: 'الجمعة', saturday: 'السبت',
      sonntag: 'الأحد', montag: 'الإثنين', dienstag: 'الثلاثاء', mittwoch: 'الأربعاء',
      donnerstag: 'الخميس', freitag: 'الجمعة', samstag: 'السبت'
    };
    const clean = fallbackDay.toLowerCase().trim();
    if (map[clean]) return map[clean];
  }
  return '';
}

export function formatArabicDateDisplay(dateStr?: string): string {
  if (!dateStr) return '';
  // Review23 round5: split('-') assumed ISO — a stored "21-12-2026"
  // printed "2026/12/21" to parents and "21.12.2026" stayed raw.
  // Normalize first; an unparseable date stays verbatim (never invent).
  const iso = normalizeDateToISO(dateStr);
  if (!iso) return dateStr;
  const parts = iso.split('-');
  return `${parts[2]}/${parts[1]}/${parts[0]}`; // DD/MM/YYYY
}

const ARABIC_MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];

/**
 * "الجمعة 4 ديسمبر" — weekday + day-of-month + month name, from a
 * YYYY-MM-DD date. Same month vocabulary as FinanceDashboard's local
 * monthNamesAr; kept next to ARABIC_DAYS so the reminder header and
 * the per-entry date line can never drift apart. Used by the merged
 * morning reminder's ONE header line (the date is said once there,
 * never per child).
 */
export function formatArabicDayMonth(dateStr?: string, fallbackDay?: string): string {
  if (!dateStr) return getArabicDayFromDate(undefined, fallbackDay);
  // Review23 round5: "21-12-2026" printed "الإثنين 2026 ديسمبر" (the
  // year read as the day) and "21.12.2026" lost day+month entirely.
  const iso = normalizeDateToISO(dateStr);
  if (!iso) return getArabicDayFromDate(dateStr, fallbackDay);
  const parts = iso.split('-');
  const dayNum = parseInt(parts[2], 10);
  const monthName = ARABIC_MONTHS[parseInt(parts[1], 10) - 1] || '';
  const dayName = getArabicDayFromDate(dateStr, fallbackDay);
  return [dayName, Number.isFinite(dayNum) ? String(dayNum) : '', monthName].filter(Boolean).join(' ');
}

export function formatArabicTimeDisplay(timeStr?: string): string {
  if (!timeStr) return '';
  // Review23 round5: the ص/م passthrough printed a corrupt stored
  // "٢٥:٠٠ م" verbatim to parents; formatTimeDisplay now blanks
  // corrupt times, so only a VALID Arabic form passes through raw.
  if (timeStr.includes('م') || timeStr.includes('ص')) {
    return isValidTimeString(timeStr) ? timeStr : '';
  }
  if (timeStr.includes('-')) {
    const parts = timeStr.split('-').map(s => s.trim());
    return parts.map(p => formatTimeDisplay(p, 'ar')).join(' - ');
  }
  return formatTimeDisplay(timeStr, 'ar');
}

export interface MorningReminderEntry {
  student: Student;
  lesson: Lesson;
  group?: Group;
  /** Canonical meeting link (Zoom / Meet) — shown for online lessons only. */
  meetingLink?: string;
  onlineHomeworkTitle?: string;
  onlineHomeworkShareUrl?: string | null;
  /** Finance review #5: homework set in the PREVIOUS lesson, resolved
   * by the caller (findReminderPreviousHomework). When provided
   * (even empty), it is authoritative — today's own report homework
   * is what was assigned today, not what is due today. */
  previousHomework?: string;
}

/**
 * Builds a lesson-time confirmation ("morning reminder") message.
 * One entry = exactly the queue's "reminder" template. Multiple entries
 * (siblings sharing one parent contact) merge into ONE message: a single
 * greeting, ONE header line with the count + day ("🔔 عند حضرتك حصتين
 * ألماني النهاردة الجمعة 4 ديسمبر:" — the date is said once here, never
 * per child), one compact block per child in time order (name + time,
 * group line only when the group is a real named group, link line,
 * homework), a single signature, then one portal-link line per child.
 * (2026-12-04, Abdo's pick: smarter, not just repetition — the old
 * format repeated the date and a "المجموعة: <name>" line per child.)
 */
/**
 * Display name for one message entry, in the message language.
 * Same rule the message builders use (de/en: certificateName /
 * displayNameEn / nameEn, else the stored name; ar: the Arabic name
 * fields, else the stored name) — so a name shown on a button always
 * matches the name inside the message that will be sent. Exported for
 * the dispatch queue's send button: the raw stored name is often Arabic
 * ("بانا"), and embedded mid-German-sentence it is misread at phone
 * size as a Latin name ("Lily"), while the message itself says "Bana".
 */
export function getMorningStudentDisplayName(student: Student, language: 'ar' | 'en' | 'de'): string {
  const rawStudent = student as any;
  const englishStudentName = student.certificateName || rawStudent.displayNameEn || rawStudent.nameEn;
  return (language === 'de' || language === 'en')
    ? (englishStudentName || student.name || 'Student')
    : (rawStudent.displayNameAr || rawStudent.nameAr || student.name || 'الطالب');
}

export function buildMorningReminderMessage(
  entries: MorningReminderEntry[],
  profile: TeacherProfile,
  options?: {
    language?: 'ar' | 'en' | 'de';
    includePortalLinks?: boolean;
    /** Docs-first portal tokens by studentId (server token docs the caller
     * already loaded). The local token map is only a cache and has proven
     * empty on-device with live links — relying on it alone silently
     * dropped the portal line from dispatch messages. */
    portalTokensByStudent?: Record<string, string | null | undefined>;
  }
): string {
  const language = options?.language || 'ar';
  // Group messages NEVER carry portal links (1:1 only — privacy): a
  // group chat is visible to other parents, so each child's personal
  // portal link stays out. Callers pass includePortalLinks: false
  // (see buildGroupReminderMessage). Default true — every existing
  // 1:1 caller keeps its link lines.
  const includePortalLinks = options?.includePortalLinks !== false;
  const isMorning = getCairoHour() < 12;
  const greeting = `السلام عليكم ورحمة الله وبركاته، ${isMorning ? 'صباح الخير يا فندم 👋' : 'مساء الخير يا فندم 👋'}`;

  const teacherArName = getTeacherArabicName(profile, 'المعلم');
  const hasPrefix = /^(أ\.|أ\/|أستاذ|الأستاذ|د\.|د\/|دكتور|م\.|م\/|مهندس)/.test(teacherArName);
  const teacherSig = hasPrefix ? teacherArName : `أ. ${teacherArName}`;
  const closing = `\nمع أطيب التمنيات بالتفوق والتوفيق 🌟\n*${teacherSig}*`;

  if (entries.length === 0) return [greeting, closing].join('\n');

  // Time order (2026-12-04, smarter merged message): the modal hands
  // the entries in queue order, which is not guaranteed to be time
  // order — sort by lesson start so the parent always reads the day
  // chronologically. Unparseable starts keep their relative order last.
  // Review21: the same (student, lesson) handed in twice (queue
  // expansion overlap) printed the child's block twice in one message.
  const uniqueEntries = entries.filter(
    (e, idx) => entries.findIndex((x) => x.student.id === e.student.id && x.lesson.id === e.lesson.id) === idx
  );
  const sorted = [...uniqueEntries].sort((a, b) => {
    const aMs = getLessonStartMs(a.lesson);
    const bMs = getLessonStartMs(b.lesson);
    if (aMs === null && bMs === null) return 0;
    if (aMs === null) return 1;
    if (bMs === null) return -1;
    return aMs - bMs;
  });

  // ONE header line with the count + day (2026-12-04, Abdo's pick):
  // the date is said once here, never per child. First entry's date
  // wins when entries ever disagree (morning mode is one date anyway).
  const first = sorted[0];
  const dayMonth = formatArabicDayMonth(first.lesson.date, (first.lesson as any).dayOfWeek);
  const countWord = sorted.length === 1 ? 'حصة' : sorted.length === 2 ? 'حصتين' : `${sorted.length} حصص`;
  // N9-L9: the header used to hardcode "النهاردة" even for lessons booked
  // tomorrow or later (ScheduleView → future lesson → reminder template).
  // Review23 round5: raw equality + device-local day — a variant
  // stored date ("21.12.2026") or a phone abroad said "يوم" for
  // today's lesson (and "النهاردة" for tomorrow's). Cairo day,
  // normalized lesson date, like every other lesson surface.
  const lessonDate = normalizeDateToISO(first.lesson.date || '') || '';
  const cairoToday = getCairoDateStr();
  const tomorrowDate = parseLocalDate(cairoToday);
  tomorrowDate.setDate(tomorrowDate.getDate() + 1);
  const dayWord = lessonDate === cairoToday
    ? 'النهاردة'
    : lessonDate === formatLocalDate(tomorrowDate)
      ? 'بكرة'
      : 'يوم';
  const header = `🔔 عند حضرتك ${countWord} ألماني ${dayWord}${dayMonth ? ` ${dayMonth}` : ''}:`;

  const blocks = sorted.map((entry) => {
    const { student, lesson, group, meetingLink } = entry;
    const timeFormatted = formatArabicTimeDisplay(lesson.time);

    const studentDisplayName = getMorningStudentDisplayName(student, language);

    const homeworkInfo = resolveReportHomework(lesson.report, lesson.report, language === 'en' || language === 'de' ? language : 'ar');
    const rawReport = (lesson.report || {}) as any;
    const rawBaseHomework = entry.previousHomework !== undefined
      ? entry.previousHomework
      : (rawReport?.previousHomeworkDescription || rawReport?.arabicPreviousHomework ||
        (homeworkInfo.isExplicitNone
          ? ''
          : homeworkInfo.text || rawReport?.homeworkRequired || rawReport?.homeworkDescription || rawReport?.homeworkTitle || ''));
    const baseNextHomework = isNoHomeworkReminderText(rawBaseHomework) ? '' : rawBaseHomework;
    const onlineHwPart = entry.onlineHomeworkShareUrl
      ? `🎯 واجب أونلاين${entry.onlineHomeworkTitle ? `: ${entry.onlineHomeworkTitle}` : ''}\n🔗 رابط الواجب: ${entry.onlineHomeworkShareUrl}`
      : '';
    const nextHomework = [baseNextHomework.trim(), onlineHwPart].filter(Boolean).join('\n');

    // F-P2-1 — unchanged: an online lesson with no synced link gets an
    // explicit "link not available yet" line instead of vanishing from
    // the message, so the parent can see the link is missing (and in
    // morning mode the send gate blocks the send anyway).
    // N22: effective online-ness (R1-7) — a lesson mistyped 'online' for
    // an offline group is offline, so parents never get the false
    // "link not available yet" line for an in-person lesson.
    const zoomLine = isEffectivelyOnlineLesson(lesson, group)
      ? (meetingLink?.trim()
        ? `🔗 لينك الحصة: ${meetingLink.trim()}`
        : `⚠️ لينك الحصة: غير متوفر بعد — سيتم إرساله لاحقاً`)
      : '';

    // The group line is dropped when the group IS the child (1:1 private
    // lesson — the group name just repeats the student name, as in
    // Abdo's screenshot: "المجموعة: Yomna Mourad Hamed" under
    // "Yomna Mourad Hamed"). Kept only for a real named group.
    // Compared against both the display name (Arabic UI may show the
    // Arabic name) and the stored name, so a 1:1 lesson drops the line
    // in every language.
    const groupName = (group?.name || '').trim();
    const isOwnGroup = groupName !== '' && (
      groupName === studentDisplayName.trim() ||
      groupName === (student.name || '').trim()
    );
    const groupLine = !isOwnGroup && groupName ? `👥 المجموعة: ${groupName}` : '';

    return [
      timeFormatted ? `🇩🇪 ${studentDisplayName} — ${timeFormatted}` : `🇩🇪 ${studentDisplayName}`,
      groupLine,
      zoomLine,
      nextHomework ? `📝 برجاء التأكيد على حل الواجب:\n${nextHomework}` : ''
    ].filter(Boolean).join('\n');
  });

  // P1-1 — portal link, one line per child (Abdo's pick: "سطر لكل طفل"):
  // every child with a token gets their own "رابط المتابعة لـ <name>: <link>"
  // line from their own token. A child without a token simply gets no line —
  // the send is never blocked. Appended at the end, so the queue preview
  // shows the line(s) exactly as they will be sent. Skipped entirely for
  // group messages (includePortalLinks: false) — see above.
  // R1-9: one portal line per CHILD — a student with two lessons today
  // has two entries, but their portal link must appear exactly once.
  const portalLinkLines = !includePortalLinks ? [] : sorted
    .filter((entry, idx) => sorted.findIndex((e) => e.student.id === entry.student.id) === idx)
    .map((entry) => {
      const override = options?.portalTokensByStudent?.[entry.student.id];
      const link =
        override && isValidParentPortalTokenFormat(override)
          ? buildParentPortalLink(getVercelPublicDomain(), override)
          : buildParentPortalLinkForStudent(entry.student.id);
      if (!link) {
        // Local map miss with no docs-first override: heal the map from
        // Firestore (throttled to 1/min in the service) so the next
        // preview/send carries the line instead of omitting it forever
        // until the management page happens to load.
        void refreshLocalParentPortalTokensFromFirestore();
        return null;
      }
      return `رابط المتابعة لـ ${getMorningStudentDisplayName(entry.student, language)}: ${link}`;
    })
    .filter((line): line is string => line !== null);
  const body = [header, blocks.join('\n\n')].join('\n\n');
  return [greeting, body, closing, portalLinkLines.join('\n')].filter(Boolean).join('\n');
}

/**
 * ONE single lesson-time reminder for a whole WhatsApp group (all
 * children of one lesson group, one message — NOT one block per child).
 * Exact format of Abdo's own reference message (his 8:53 message to the
 * "Freitag um 9" group, 2026-12-04), which is LessonReminderModal's
 * group message shape:
 *   group greeting (getTimeBasedGreeting, egyptian, isGroup — "بحضراتكم
 *   جميعاً") →
 *   "تذكير وتأكيد بموعد حصتنا إن شاء الله الساعة <time>." (time only —
 *   no date line, no group or student names: the message is sent inside
 *   the group chat) →
 *   shared homework "📝 واجب الحصة السابقة المطلوب تجهيزه:" →
 *   "🔗 لينك الحصة:" for online lessons (or the F-P2-1 warning line
 *   when online with no link synced yet; nothing for offline lessons).
 * Homework is the PREVIOUS lesson's homework, never the next one:
 * the caller resolves it with LessonReminderModal's
 * findReminderPreviousHomework (searches the group's earlier lessons,
 * time-guarded) and passes it as options.previousHomework; the builder
 * itself only falls back to what this lesson's own report already notes
 * (previousHomeworkDescription / arabicPreviousHomework). Omitted when
 * there is no previous homework.
 * Portal links are NEVER included: the group chat is visible to other
 * parents, so each child's personal portal link is 1:1 only. No
 * closing/signature — the reference message ends at the link.
 * All entries share one lesson slot; if they ever disagree on
 * date/time, the first entry's slot wins.
 */
export function buildGroupReminderMessage(
  entries: MorningReminderEntry[],
  profile: TeacherProfile,
  options?: { language?: 'ar' | 'en' | 'de'; previousHomework?: string }
): string {
  if (entries.length === 0) return '';
  // N9-L11: the group reminder is intentionally Arabic-only — the group
  // chat holds Egyptian parents and Abdo's own reference message is
  // Arabic, so options.language (the teacher's UI language) is
  // deliberately NOT applied here. Pinned by queueGroupSend.test.ts
  // (a German UI still gets the Arabic group greeting).
  void options?.language;
  const greeting = getTimeBasedGreeting('ar', { style: 'egyptian', isGroup: true });

  const first = entries[0];
  const lesson = first.lesson;
  const timeFormatted = formatArabicTimeDisplay(lesson.time);
  const timeSentence = timeFormatted
    ? `تذكير وتأكيد بموعد حصتنا إن شاء الله الساعة ${timeFormatted}.`
    : 'تذكير وتأكيد بموعد حصتنا إن شاء الله.';

  const rawReport = (lesson.report || {}) as any;
  const homeworkText = (
    options?.previousHomework ||
    rawReport?.previousHomeworkDescription ||
    rawReport?.arabicPreviousHomework ||
    ''
  ).trim();
  const homeworkSection = homeworkText && !isNoHomeworkReminderText(homeworkText)
    ? `📝 واجب الحصة السابقة المطلوب تجهيزه:\n${homeworkText}`
    : '';

  // F-P2-1 — same rule as the individual card: an online lesson with no
  // synced link gets an explicit "link not available yet" line instead
  // of vanishing from the message.
  // N22: effective online-ness (R1-7) — see the individual card above.
  const meetingLink = (first.meetingLink || '').trim();
  const zoomSection = isEffectivelyOnlineLesson(lesson, first.group)
    ? (meetingLink
      ? `🔗 لينك الحصة:\n${meetingLink}`
      : '⚠️ لينك الحصة: غير متوفر بعد — سيتم إرساله لاحقاً')
    : '';

  void profile;
  return [greeting, timeSentence, homeworkSection, zoomSection].filter(Boolean).join('\n\n');
}

/**
 * Message body for one queue student (all five templates). The exported
 * buildQueueMessageForStudent wraps this and appends the portal link.
 */
function buildQueueMessageBodyForStudent(
  student: Student,
  lesson: Lesson,
  profile: TeacherProfile,
  options: {
    templateType: QueueTemplateType;
    customTemplate?: string;
    language?: 'ar' | 'en' | 'de';
    group?: Group;
    currentSessionNumber?: number;
    totalCycleSessions?: number;
    targetRecipient?: 'parent' | 'student';
    onlineHomeworkTitle?: string;
    onlineHomeworkShareUrl?: string | null;
    previousOnlineResultLines?: string[];
    /** Canonical meeting link (Zoom / Meet) for the lesson — shown in the
     *  reminder template for online lessons only. Resolved by the caller via
     *  resolveCanonicalZoomLinkStatus (same resolver as LessonReminderModal). */
    meetingLink?: string;
    previousHomework?: string;
    portalToken?: string | null;
  }
): string {
  const {
    templateType,
    customTemplate = '',
    language = 'ar',
    group,
    currentSessionNumber = lesson.sessionNumber || 1,
    totalCycleSessions = 4,
    targetRecipient = 'parent',
    onlineHomeworkTitle = '',
    onlineHomeworkShareUrl = null,
    previousOnlineResultLines = [],
    meetingLink = ''
  } = options;

  const isMorning = getCairoHour() < 12;
  // Review23 round5: same Cairo/normalized rule as the morning
  // day-word above — variant dates and foreign device zones read
  // today's report as another day's.
  const isLessonToday = Boolean(lesson.date && normalizeDateToISO(lesson.date) === getCairoDateStr());
  const dayName = getArabicDayFromDate(lesson.date, (lesson as any).dayOfWeek);
  const dateFormatted = formatArabicDateDisplay(lesson.date);
  const timeFormatted = formatArabicTimeDisplay(lesson.time);

  const teacherArName = getTeacherArabicName(profile, 'المعلم');
  const hasPrefix = /^(أ\.|أ\/|أستاذ|الأستاذ|د\.|د\/|دكتور|م\.|م\/|مهندس)/.test(teacherArName);
  const teacherSig = hasPrefix ? teacherArName : `أ. ${teacherArName}`;

  const rawStudent = student as any;
  const englishStudentName = student.certificateName || rawStudent.displayNameEn || rawStudent.nameEn;
  const studentDisplayName = (language === 'de' || language === 'en')
    ? (englishStudentName || student.name || 'Student')
    : (rawStudent.displayNameAr || rawStudent.nameAr || student.name || 'الطالب');
  
  const explicitGender = student.gender || lesson.report?.studentPerformance?.[student.id]?.gender;
  const isFemale = isLikelyFemaleStudent(studentDisplayName, explicitGender);
  const studentRoleLabel = isFemale ? 'الطالبة' : 'الطالب';
  const parentName = student.parentName || 'ولي الأمر المحترم';

  const rawReport = (lesson.report || {}) as any;
  const taughtTodayInfo = resolveTaughtTodayTopic(lesson, lesson.report);
  const taughtToday = taughtTodayInfo.text || rawReport?.topicCovered || rawReport?.topicsExplained || (lesson as any)?.topicCovered || '';
  const homeworkInfo = resolveReportHomework(lesson.report, lesson.report, language === 'en' || language === 'de' ? language : 'ar');
  // Team12: the raw fallback resurrected "غير محدد" as homework text
  // after resolveReportHomework had (correctly) called it missing.
  const rawHwFallback = rawReport?.homeworkRequired || rawReport?.homeworkDescription || rawReport?.homeworkTitle || '';
  const baseNextHomework = homeworkInfo.text ||
    (String(rawHwFallback).trim().replace(/[.!؟?،,؛;]+$/u, '').trim() === 'غير محدد' ? '' : rawHwFallback);
  const onlineHwPart = onlineHomeworkShareUrl
    ? `🎯 واجب أونلاين${onlineHomeworkTitle ? `: ${onlineHomeworkTitle}` : ''}\n🔗 رابط الواجب: ${onlineHomeworkShareUrl}`
    : '';
  const nextHomework = [baseNextHomework.trim(), onlineHwPart].filter(Boolean).join('\n');

  // Attendance & grades
  // N9-L18: pass whether THIS lesson is actually a group lesson — the old
  // unconditional `true` disabled the 'single'/overall attendance
  // fallbacks, so a 1:1 lesson whose absence was recorded only there
  // showed no absence warning (and kept grades visible). A lesson
  // addressed to a group (groupId, no studentId) is a group lesson; a
  // lesson addressed to one student is 1:1 even inside a private group.
  const isGroupLesson = Boolean(lesson.groupId && lesson.groupId !== 'quick_group' && !lesson.studentId);
  const attStatus = resolveStudentReportAttendance(student.id, lesson, lesson.report?.studentAttendance || {}, lesson.report || {}, isGroupLesson);
  const isAbsent = attStatus === 'absent';
  const isLate = attStatus === 'late';

  // R36: padded map keys + Arabic hw tokens + string/Arabic grades
  // were dropped from the parent report.
  const mapVal36 = (map: any): any => {
    if (!map || typeof map !== 'object') return undefined;
    if (map[student.id] !== undefined) return map[student.id];
    const hit = Object.entries(map).find(([k]) => k.trim() === String(student.id).trim());
    return hit?.[1];
  };
  const hwDoneRaw0 = mapVal36(lesson.report?.studentHomeworkDone);
  const hwDoneRaw = ({ 'نعم': 'yes', 'ايوه': 'yes', 'أيوه': 'yes', 'لا': 'no', 'بدون': 'none', 'لا يوجد': 'none' } as Record<string,string>)[String(hwDoneRaw0 || '').trim().toLowerCase()] || (typeof hwDoneRaw0 === 'string' ? hwDoneRaw0.trim().toLowerCase() : hwDoneRaw0);
  // Team12: an invalid hwDone printed an empty status line; invalid
  // grades printed "NaN/10" / "15/10"; performance feedback was shown
  // for an ABSENT student (grades were hidden, feedback was not).
  const hwDone = hwDoneRaw === 'yes' || hwDoneRaw === 'no' || hwDoneRaw === 'none' ? hwDoneRaw : undefined;
  const validGrade = (v: unknown) => {
    if (typeof v === 'boolean' || v === null || v === undefined || v === '') return undefined;
    const num = parseHumanNumber(v);
    return Number.isFinite(num) && num >= 0 && num <= 10 ? num : undefined;
  };
  const dictationGrade = validGrade(mapVal36(lesson.report?.studentDictationGrade));
  const examGrade = validGrade(mapVal36(lesson.report?.studentExamGrade));
  const noteRaw36 = mapVal36(lesson.report?.studentNotes);
  const studentNote = typeof noteRaw36 === 'string' ? noteRaw36.trim() : undefined;
  const perfFeedback = isAbsent
    ? ''
    : lesson.report?.studentPerformance?.[student.id]?.generatedFeedback?.parent?.trim();

  // 1. STREAMLINED REPORT (المنقح: اليوم والتاريخ + اللي اتشرح + الهومورك الجاي فقط)
  if (templateType === 'streamlined') {
    const dayDateLine = dayName && dateFormatted
      ? `📅 اليوم والتاريخ: ${dayName} (${dateFormatted})`
      : dayName
        ? `📅 اليوم: ${dayName}`
        : dateFormatted
          ? `📅 التاريخ: ${dateFormatted}`
          : '';

    const lines: string[] = [];
    if (targetRecipient === 'parent') {
      lines.push(`تقرير حصة ${studentRoleLabel} *${studentDisplayName}* 🇩🇪`);
    } else {
      lines.push(`ملخص حصة الألماني يا *${studentDisplayName}* 🇩🇪`);
    }
    if (dayDateLine) lines.push(dayDateLine);
    // Review21: streamlined omitted absence entirely — an absent
    // student's parent read it as attended (standard/egyptian warn).
    if (isAbsent) lines.push(`❌ تنبيه: غياب عن الحصة.`);
    else if (isLate) lines.push(`⚠️ ملاحظة: حضور متأخر.`);
    if (taughtToday) lines.push(`📖 اللي اتشرح:\n${taughtToday}`);
    if (nextHomework) lines.push(`📝 الهومورك الجاي:\n${nextHomework}`);
    lines.push(`مع تحيات: *${teacherSig}* 🇩🇪`);

    return lines.join('\n\n');
  }

  // 2. NEXT SESSION REMINDER (تذكير بالحصة القادمة)
  // Single-entry case of the shared morning-reminder builder below, so the
  // report queue and the morning button always produce the same text.
  if (templateType === 'reminder') {
    return buildMorningReminderMessage(
      [{
        student,
        lesson,
        group,
        meetingLink,
        onlineHomeworkTitle,
        onlineHomeworkShareUrl,
        previousHomework: options.previousHomework
      }],
      profile,
      { language, portalTokensByStudent: { [student.id]: options.portalToken } }
    );
  }

  // 3. CUSTOM TEMPLATE (رسالة مخصصة مع المتغيرات)
  if (templateType === 'custom' && customTemplate.trim()) {
    // Army10 P3-10: replacer FUNCTION — user text as a replacement
    // string rewrites $&/$$/$' sequences inside names/homework.
    // Cross-fix P3-5: ONE pass with a lookup map — sequential
    // replaces rewrote placeholder text ({الواجب} etc.) that happened
    // to sit inside an earlier-inserted value (a student/group name).
    const templateValues: Record<string, string> = {
      'اسم_الطالب': studentDisplayName,
      'اسم_ولي_الأمر': parentName,
      'المجموعة': group?.name || lesson.title || 'مجموعة الألماني',
      'اسم_المعلم': teacherSig,
      'التاريخ': dateFormatted || '',
      'اليوم': dayName || '',
      'الساعة': timeFormatted || '',
      'الشرح': taughtToday || '—',
      'الواجب': nextHomework || '—',
      // Team12: unrecorded attendance rendered as حاضر in custom templates.
      'الحالة': isAbsent ? 'غائب ❌' : isLate ? 'متأخر ⚠️' : attStatus === 'present' ? 'حاضر ✅' : 'غير مسجل',
    };
    return customTemplate.replace(
      /\{(اسم_الطالب|اسم_ولي_الأمر|المجموعة|اسم_المعلم|التاريخ|اليوم|الساعة|الشرح|الواجب|الحالة)\}/g,
      (_match, key: string) => templateValues[key] ?? _match
    );
  }

  // 4. STANDARD ARABIC FORMULA (فصيح)
  if (templateType === 'standard') {
    const greeting = isMorning ? 'السلام عليكم ورحمة الله وبركاته، صباح الخير يا فندم 👋' : 'السلام عليكم ورحمة الله وبركاته، مساء الخير يا فندم 👋';
    const intro = `📊 تقرير حصة اللغة الألمانية لـ ${studentRoleLabel}: *${studentDisplayName}* 🇩🇪`;
    const dayDateLine = dayName && dateFormatted ? `📅 تاريخ الحصة: ${dayName} (${dateFormatted})` : dateFormatted ? `📅 التاريخ: ${dateFormatted}` : '';
    const timeLine = timeFormatted ? `⏰ التوقيت: ${timeFormatted}` : '';

    let body = `${greeting}\n${intro}\n${[dayDateLine, timeLine].filter(Boolean).join('\n')}\n`;
    if (isAbsent) {
      body += `\n❌ تنبيه: غياب عن الحصة اليوم.`;
    } else {
      if (isLate) body += `\n⚠️ ملاحظة: حضور متأخر.`;
      if (hwDone) body += `\n📝 الواجب السابق: ${resolvePreviousHomeworkStatusText(hwDone, language)}`;
      if (previousOnlineResultLines.length > 0) body += `\n${previousOnlineResultLines.join('\n')}`;
      if (dictationGrade !== undefined && dictationGrade !== null && dictationGrade !== -1) body += `\n✍️ درجة التسميع / الكويز: ${dictationGrade}/10`;
      if (examGrade !== undefined && examGrade !== null && examGrade !== -1) body += `\n🏆 درجة الامتحان: ${examGrade}/10`;
    }
    if (taughtToday) body += `\n\n📖 ما تم شرحه في الحصة:\n${taughtToday}`;
    if (nextHomework) body += `\n\n📝 الواجب المقرر:\n${nextHomework}`;
    if (studentNote) body += `\n\n📌 ملاحظات المعلم:\n• ${studentNote}`;
    if (perfFeedback) body += `\n\n🌟 تقييم المشاركة:\n${perfFeedback}`;
    body += `\n\nمع خالص التقدير،\n*${teacherSig}* 🇩🇪`;

    return body;
  }

  // 5. EGYPTIAN FRIENDLY FORMULA (الصيغة المصرية المعتمدة المحبوبة)
  const egyptianGreeting = isMorning
    ? 'السلام عليكم ورحمة الله وبركاته، صباح الخير يا فندم 👋'
    : 'السلام عليكم ورحمة الله وبركاته، مساء الخير يا فندم 👋';
  const dayDateLine = dayName && dateFormatted ? `📅 موعد الحصة: ${dayName} (${dateFormatted})` : dateFormatted ? `📅 التاريخ: ${dateFormatted}` : '';
  const timeLine = timeFormatted ? `⏰ الساعة: ${timeFormatted}` : '';

  let body = `${egyptianGreeting}\n📊 تقرير حصة الألماني لـ ${studentRoleLabel} *${studentDisplayName}* 🇩🇪\n`;
  const metaLines = [dayDateLine, timeLine].filter(Boolean);
  if (metaLines.length > 0) body += `${metaLines.join('\n')}\n`;

  if (isAbsent) {
    body += `\n❌ تنبيه: ${studentRoleLabel} كان${isFemale ? 'ت' : ''} غائب${isFemale ? 'ة' : ''} عن الحصة.`;
  } else {
    if (isLate) body += `\n⚠️ تنبيه: حضور متأخر للحصة.`;
    if (hwDone) {
      // N9-L10: the status line follows the message language, like the
      // rest of the builder — it was hardcoded Arabic in en/de reports.
      const hwText = resolvePreviousHomeworkStatusText(hwDone, language);
      body += `\n📝 الهومورك السابق: ${hwText}`;
    }
    if (previousOnlineResultLines.length > 0) {
      body += `\n${previousOnlineResultLines.join('\n')}`;
    }
    if (dictationGrade !== undefined && dictationGrade !== null && dictationGrade !== -1) {
      body += `\n✍️ تسميع الكلمات: ${dictationGrade} من 10`;
    }
    if (examGrade !== undefined && examGrade !== null && examGrade !== -1) {
      body += `\n🏆 امتحان الحصة: ${examGrade} من 10`;
    }
  }

  if (taughtToday) {
    body += `\n\n📖 ${isLessonToday ? 'اللي اتشرح النهارده في الحصة' : 'اللي اتشرح في الحصة'}:\n${taughtToday}`;
  }
  if (nextHomework) {
    body += `\n\n📝 الهومورك المطلوب للحصة الجاية:\n${nextHomework}`;
  }
  if (studentNote) {
    body += `\n\n📌 ملاحظة المعلم:\n• ${studentNote}`;
  }
  if (perfFeedback) {
    body += `\n\n🌟 تقييم أداء ${studentRoleLabel} في الحصة:\n${perfFeedback}`;
  }

  body += `\n\nمع تحيات: *${teacherSig}* 🇩🇪`;
  return body;
}

/**
 * Builds the exact personalized message for a student in the WhatsApp dispatch queue.
 *
 * P1-1 — portal link at send time: inserted with the student-data header
 * (2026-12-08: beginning of the report, not the end) on the send
 * copy (the queue preview shows the same text, so Abdo sees the coverage),
 * for 1:1 targets only (parent / student). A group WhatsApp target must
 * never receive an individual portal link. The 'reminder' template is
 * exempt: it delegates to buildMorningReminderMessage, which already
 * appends one line per child. No token = no line, send never blocked.
 */
export function buildQueueMessageForStudent(
  student: Student,
  lesson: Lesson,
  profile: TeacherProfile,
  options: {
    templateType: QueueTemplateType;
    customTemplate?: string;
    language?: 'ar' | 'en' | 'de';
    group?: Group;
    currentSessionNumber?: number;
    totalCycleSessions?: number;
    targetRecipient?: 'parent' | 'student';
    onlineHomeworkTitle?: string;
    onlineHomeworkShareUrl?: string | null;
    previousOnlineResultLines?: string[];
    /** Canonical meeting link (Zoom / Meet) for the lesson — shown in the
     *  reminder template for online lessons only. Resolved by the caller via
     *  resolveCanonicalZoomLinkStatus (same resolver as LessonReminderModal). */
    meetingLink?: string;
    previousHomework?: string;
    /** Docs-first portal token for this student (see
     *  buildMorningReminderMessage) — 1:1 sends only, never group. */
    portalToken?: string | null;
  }
): string {
  const body = buildQueueMessageBodyForStudent(student, lesson, profile, options);
  if (options.templateType === 'reminder') return body;
  const targetRecipient = options.targetRecipient || 'parent';
  if (targetRecipient === 'parent' || targetRecipient === 'student') {
    if (!options.portalToken) void refreshLocalParentPortalTokensFromFirestore();
    return options.portalToken
      ? insertParentPortalLinkLineAtStudentData(body, student.id, options.portalToken)
      : insertParentPortalLinkLineAtStudentData(body, student.id);
  }
  return body;
}

/**
 * Loads saved queue state from localStorage
 */
export function getSavedQueueProgress(queueKey: string): QueueProgressState {
  try {
    const raw = localStorage.getItem(`gluck_queue_${queueKey}`);
    if (raw) {
      // P3-47 (2026-12-15): validate the shape — a corrupt/legacy value
      // (sentStudentIds as a string/object/null, timestamps as a
      // string) crashed the dispatch queue on .forEach/.includes.
      // Keep only well-typed entries; anything else reads as empty.
      const parsed: unknown = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
        return { sentStudentIds: [], skippedStudentIds: [], timestamps: {} };
      }
      const rec = parsed as Record<string, unknown>;
      const stringIds = (v: unknown): string[] =>
        Array.isArray(v) ? v.filter((id): id is string => typeof id === 'string') : [];
      const timestamps: Record<string, string> = {};
      if (rec.timestamps && typeof rec.timestamps === 'object' && !Array.isArray(rec.timestamps)) {
        for (const [id, time] of Object.entries(rec.timestamps as Record<string, unknown>)) {
          if (typeof time === 'string') timestamps[id] = time;
        }
      }
      return {
        sentStudentIds: stringIds(rec.sentStudentIds),
        skippedStudentIds: stringIds(rec.skippedStudentIds),
        timestamps,
        ...(typeof rec.lastActiveStudentId === 'string'
          ? { lastActiveStudentId: rec.lastActiveStudentId }
          : {})
      };
    }
  } catch {}
  return { sentStudentIds: [], skippedStudentIds: [], timestamps: {} };
}

/**
 * Persists queue state to localStorage
 */
export function saveQueueProgress(queueKey: string, state: QueueProgressState): void {
  try {
    localStorage.setItem(`gluck_queue_${queueKey}`, JSON.stringify(state));
  } catch {}
}

/**
 * Clears saved queue state
 */
export function clearQueueProgress(queueKey: string): void {
  const key = `gluck_queue_${queueKey}`;
  try {
    localStorage.removeItem(key);
  } catch {}
  // R16-32: drop the migration copy in IndexedDB too — it was never
  // deleted and orphaned copies accumulated forever.
  try {
    void storage.removeItem(key).catch(() => {});
  } catch {}
}

/**
 * Pending dispatch outbox (MCP teacher commands).
 *
 * The dispatch queue itself is DERIVED live from lessons/students for a
 * date — there is no stored "pending message" list in the app, only
 * sent/skipped progress (`gluck_queue_*`). `prepare_parent_reports` /
 * `send_payment_reminder` must QUEUE messages without sending them, so
 * they persist the fully-built message text here. The teacher still sends
 * each message by hand from the dispatch queue; nothing in this store is
 * ever sent automatically. The dispatch-queue modal does not read this
 * store yet — surfacing pending entries there is follow-up work.
 */
/** Review20 pass2 #2: dispatch-queue membership for a group lesson.
 * A partial attendance snapshot (one student's attendance edited from
 * the single-student report writes 1 key) must never hide the rest of
 * the group. Snapshot is trusted as the day's full membership only
 * when it covers at least the current group size (leavers stay, a
 * later joiner is excluded); a smaller snapshot is partial, so the
 * queue is current members ∪ snapshot ids — nobody is hidden. */
export function resolveDispatchQueueStudentIds(
  snapshotIds: string[],
  currentMemberIds: string[]
): string[] {
  // R23R23: padded/duplicate snapshot ids inflated a partial
  // snapshot into trusted-full and hid a current member; ' Single '
  // counted as a student. Normalise ids before comparing sizes.
  const normIds = (ids: unknown[]): string[] => [...new Set((ids || [])
    .map((id) => (typeof id === 'string' || typeof id === 'number' ? String(id).trim() : ''))
    .filter((id) => id && id.toLowerCase() !== 'single'))];
  const snapshot = normIds(snapshotIds || []);
  const current = normIds(currentMemberIds || []);
  if (snapshot.length === 0) return current;
  if (snapshot.length >= current.length) return snapshot;
  return [...current, ...snapshot.filter(id => !current.includes(id))];
}

export type PendingDispatchKind = 'parent_report' | 'payment_reminder';

export interface PendingDispatchMessage {
  id: string;
  kind: PendingDispatchKind;
  studentId: string;
  studentName: string;
  groupId?: string;
  groupName?: string;
  lessonId?: string;
  /** YYYY-MM-DD the message belongs to. */
  dateStr: string;
  /** Fully-built message text, ready to send. */
  message: string;
  createdAt: string;
  status: 'pending' | 'sent' | 'dismissed';
  /** Transient (never stored): enqueue could not persist the entry
   * (calendar #2 — full localStorage must not read as "queued"). */
  persistFailed?: boolean;
}

export const PENDING_DISPATCH_STORAGE_KEY = 'gluck_pending_dispatch_v1';

// In-memory fallback when localStorage is unavailable (node/tsx tests).
const pendingDispatchMemoryFallback: PendingDispatchMessage[] = [];

// Army10: corrupt stored shapes must read as empty, never crash the
// queue (a null/string entry in the outbox array used to throw in
// pruneExpiredPending on m.status, taking the whole modal down).
function parseStoredRecordMap<T>(raw: string | null | undefined): Record<string, T> {
  try {
    if (!raw) return {};
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
    const out: Record<string, T> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) {
      if (v && typeof v === 'object' && !Array.isArray(v)) out[k] = v as T;
    }
    return out;
  } catch {
    return {};
  }
}

function parseStoredRecord<T>(raw: string | null | undefined): T | null {
  try {
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as T) : null;
  } catch {
    return null;
  }
}

function isValidPendingDispatch(m: unknown): m is PendingDispatchMessage {
  if (!m || typeof m !== 'object' || Array.isArray(m)) return false;
  const r = m as Record<string, unknown>;
  return typeof r.id === 'string' && r.id.length > 0 &&
    (normToken20(r.kind) === 'parent_report' || normToken20(r.kind) === 'payment_reminder') &&
    typeof r.studentId === 'string' && r.studentId.length > 0 &&
    typeof r.dateStr === 'string' &&
    typeof r.message === 'string' &&
    ['pending', 'sent', 'dismissed'].includes(normToken20(r.status));
}

function readPendingDispatchRaw(): PendingDispatchMessage[] {
  try {
    if (typeof localStorage === 'undefined') return pendingDispatchMemoryFallback.filter(isValidPendingDispatch);
    const raw = localStorage.getItem(PENDING_DISPATCH_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter(isValidPendingDispatch) : [];
  } catch {
    return [];
  }
}

function writePendingDispatchRaw(list: PendingDispatchMessage[]): boolean {
  try {
    if (typeof localStorage === 'undefined') {
      pendingDispatchMemoryFallback.length = 0;
      pendingDispatchMemoryFallback.push(...list);
      return true;
    }
    localStorage.setItem(PENDING_DISPATCH_STORAGE_KEY, JSON.stringify(list));
    // calendar #2: verify by read-back — a quota failure must never
    // be reported upstream as a queued message.
    const raw = localStorage.getItem(PENDING_DISPATCH_STORAGE_KEY);
    if (!raw) return list.length === 0;
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) && parsed.length === list.length;
  } catch {
    return false;
  }
}

/** Review20 #16: pending MCP messages expire — a week-old queued
 * reminder (stale amount/report) must not stay sendable forever. */
export const PENDING_DISPATCH_MAX_AGE_DAYS = 7;
function pruneExpiredPending(list: PendingDispatchMessage[], now = new Date()): PendingDispatchMessage[] {
  const cutoff = new Date(now.getTime() - PENDING_DISPATCH_MAX_AGE_DAYS * 24 * 60 * 60 * 1000);
  const cutoffStr = formatLocalDate(cutoff);
  const seenIds = new Set<string>();
  return (list || []).filter(isValidPendingDispatch)
    // Round20: normalise variant kind/status/date on the copy (inputs
    // untouched) or the queued message was silently dropped / never
    // matched its date; duplicate ids were both sendable.
    .map((m) => ({ ...m, kind: normToken20(m.kind) as PendingDispatchKind,
      status: normToken20(m.status) as PendingDispatchMessage['status'],
      dateStr: normalizeDateToISO(m.dateStr) || m.dateStr }))
    .filter((m) => {
    if (seenIds.has(m.id)) return false;
    seenIds.add(m.id);
    if (m.status !== 'pending') return false;
    // Review20 pass2 #5: expiry counts from CREATION, not the lesson
    // date — preparing reports for a day 10 days ago must queue them
    // for a week from now, not delete them on first read.
    const created = Date.parse(m.createdAt || '');
    // Round20: a far-future createdAt (corrupt clock/import) kept a
    // stale amount sendable for a year; >1 day skew is corrupt.
    if (!Number.isNaN(created)) return created >= cutoff.getTime() && created <= now.getTime() + 24 * 60 * 60 * 1000;
    const d = typeof m.dateStr === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(m.dateStr) ? m.dateStr : '';
    return !d || d >= cutoffStr;
  });
}

export function getPendingDispatchMessages(): PendingDispatchMessage[] {
  const raw = readPendingDispatchRaw();
  const kept = pruneExpiredPending(raw);
  if (kept.length !== raw.length) writePendingDispatchRaw(kept);
  return kept;
}

export function enqueuePendingDispatchMessage(
  entry: Omit<PendingDispatchMessage, 'id' | 'createdAt' | 'status'>,
): PendingDispatchMessage {
  const record: PendingDispatchMessage = {
    ...entry,
    id: `pd_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`,
    createdAt: new Date().toISOString(),
    status: 'pending',
  };
  if (!entry || !entry.studentId || typeof entry.message !== 'string' || !entry.dateStr) {
    return { ...record, status: 'dismissed' };
  }
  // Review20 #8 (queue side): a report already confirmed sent must
  // never be re-queued by re-running the MCP command.
  if (normToken20(entry.kind) === 'parent_report' && entry.lessonId &&
      isStudentReportDispatched(entry.studentId, { lessonId: entry.lessonId, dateStr: entry.dateStr, target: 'parent' }).isSent) {
    return { ...record, status: 'dismissed' };
  }
  // Review20 #16: re-queueing replaces the stale pending entry for
  // the same report / same student+group payment reminder (changed
  // amount) instead of leaving both sendable.
  const kept = pruneExpiredPending(readPendingDispatchRaw()).filter((m) => !(
    m.status === 'pending' && m.kind === normToken20(entry.kind) && m.studentId === entry.studentId &&
    m.dateStr === (normalizeDateToISO(entry.dateStr) || entry.dateStr) &&
    (normToken20(entry.kind) === 'parent_report' ? m.lessonId === entry.lessonId : (m.groupId || '') === (entry.groupId || ''))
  ));
  if (!writePendingDispatchRaw([...kept, record])) {
    return { ...record, status: 'dismissed', persistFailed: true };
  }
  return record;
}

export function clearPendingDispatchMessage(id: string): boolean {
  if (!id || typeof id !== 'string') return false;
  return writePendingDispatchRaw(readPendingDispatchRaw().filter((m) => m.id !== id));
}

/**
 * MCP wiring (W4) — which pending outbox entries the dispatch queue
 * shows. The queue is derived live from lessons/students for one date,
 * so an MCP-queued message is only visible when it belongs to the date
 * the teacher is looking at ('all' shows every date). Morning mode
 * never shows them: it confirms today's lesson times only, from its
 * own separate store. Read-only: surfacing never sends or clears
 * anything — the teacher sends or skips each entry by hand.
 */
export function getVisiblePendingDispatchMessages(
  entries: PendingDispatchMessage[],
  options: { dateStr: string; morningMode?: boolean }
): PendingDispatchMessage[] {
  if (options.morningMode) return [];
  return pruneExpiredPending(entries || []).filter(
    (m) =>
      m.status === 'pending' &&
      (options.dateStr === 'all' || m.dateStr === (normalizeDateToISO(options.dateStr) || options.dateStr))
  );
}

/**
 * MCP wiring (W4) — the teacher confirmed they actually sent a pending
 * outbox message on WhatsApp (same BUG-07 rule as the main queue:
 * opening WhatsApp is NOT a send). Clears the outbox entry; a parent
 * report is additionally recorded as dispatched, so the normal queue
 * sees it as sent. A payment reminder clears ONLY — it never marks a
 * parent report as sent and never changes any payment record.
 */
export function applyPendingDispatchConfirmed(
  entry: PendingDispatchMessage,
  timeStr?: string
): void {
  if (!isValidPendingDispatch(entry)) return;
  clearPendingDispatchMessage(entry.id);
  if (normToken20(entry.kind) === 'parent_report') {
    recordStudentReportDispatched(
      entry.lessonId,
      entry.studentId,
      entry.dateStr,
      'parent',
      'queue',
      timeStr
    );
  }
}

/**
 * Date helper: Yesterday in local YYYY-MM-DD
 */
export function getYesterdayLocalDateStr(): string {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return formatLocalDate(d);
}

/**
 * Date helper: 2 days ago in local YYYY-MM-DD
 */
export function getBeforeYesterdayLocalDateStr(): string {
  const d = new Date();
  d.setDate(d.getDate() - 2);
  return formatLocalDate(d);
}

export interface DispatchedRecord {
  time: string; // e.g. '12:30 م'
  lessonId?: string;
  dateStr?: string;
  target?: 'parent' | 'student' | 'group';
  /** Review20 #15: which template was sent (legacy records lack it). */
  templateType?: string;
  source: 'queue' | 'session_modal';
  timestamp: number;
}

/**
 * X-P2-18: key for one entry in the per-date dispatch index.
 * `studentId::lessonId` when the lesson is known, bare `studentId` for
 * legacy entries (or records written without a lesson). The record itself
 * always carries `lessonId`, so reads can scope by lesson either way.
 */
function dateDispatchedKey(studentId: string, lessonId?: string): string {
  return lessonId ? `${studentId}::${lessonId}` : studentId;
}

/**
 * X-P2-18: newest dispatch record for a student inside a parsed date
 * index, scoped to one lesson when a lessonId is given. A record written
 * for another lesson never counts for this one; a legacy record that
 * carries no lessonId (its lesson is unknown) still counts, preserving
 * the old behaviour for data written before this fix.
 */
function findDateDispatchedRecord(
  dateMap: Record<string, DispatchedRecord>,
  studentId: string,
  lessonId?: string
): DispatchedRecord | undefined {
  const candidates: DispatchedRecord[] = [];
  const consider = (rec: DispatchedRecord | undefined) => {
    if (!rec) return;
    if (lessonId && rec.lessonId && rec.lessonId !== lessonId) return;
    candidates.push(rec);
  };
  if (lessonId) consider(dateMap[`${studentId}::${lessonId}`]);
  consider(dateMap[studentId]); // legacy bare-student entry
  if (!lessonId) {
    // Date-only lookup: a record for any of the student's lessons counts.
    for (const [key, rec] of Object.entries(dateMap)) {
      if (key.startsWith(`${studentId}::`)) consider(rec);
    }
  }
  if (candidates.length === 0) return undefined;
  candidates.sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
  return candidates[0];
}

/**
 * X-P2-19 — order-independent hash of a set of student ids (FNV-1a, hex).
 * The queue progress key used to embed the raw student COUNT
 * (`students_all_${n}`), so filtering/adding a student wiped all send
 * progress, and two different selections with the same count collided on
 * one key. The key now embeds this hash instead: the same selection
 * always yields the same key, a different selection a different one —
 * regardless of the count.
 */
export function hashQueueStudentIds(studentIds: string[]): string {
  const uniqueSorted = [...new Set(studentIds.filter(Boolean))].sort();
  let h = 0x811c9dc5;
  for (const id of uniqueSorted) {
    for (let i = 0; i < id.length; i++) {
      h ^= id.charCodeAt(i);
      h = Math.imul(h, 0x01000193);
    }
    h ^= 0x2f; // separator: ['ab', 'c'] must differ from ['a', 'bc']
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16);
}

export interface QueueProgressKeyInput {
  morningMode?: boolean;
  /** Review20 #15: progress is per recipient + template. */
  recipientTarget?: 'parent' | 'student';
  templateType?: string;
  /** 'all' or a YYYY-MM-DD date */
  dateStr: string;
  /** 'all' or a lesson id when the queue is filtered to one session */
  sessionId?: string;
  lessonId?: string;
  groupId?: string;
  studentIds: string[];
}

/**
 * X-P2-19 — builds the localStorage key for a dispatch queue's send
 * progress. 'all' mode keeps its stable lesson/group key when the queue
 * is scoped to one; the old `students_all_${count}` fallback is replaced
 * by a hash of the student ids. Date mode no longer uses a bare
 * `date_X` key shared by every lesson of the day — it is scoped by the
 * same student-id hash, so progress recorded for one day's selection
 * cannot leak into a different selection on that date. Morning mode keys
 * are unchanged (separate store by design).
 */
export function buildQueueProgressKey(input: QueueProgressKeyInput): string {
  const sess = input.sessionId && input.sessionId !== 'all' ? `_sess_${input.sessionId}` : '';
  if (input.morningMode) {
    return input.dateStr === 'all' ? 'morning_all' : `morning_date_${input.dateStr}${sess}`;
  }
  const scope = input.recipientTarget || input.templateType
    ? `_${input.recipientTarget || 'parent'}_${input.templateType || 'egyptian'}`
    : '';
  if (input.dateStr === 'all') {
    return `${input.lessonId || input.groupId || `students_all_${hashQueueStudentIds(input.studentIds)}`}${scope}`;
  }
  return `date_${input.dateStr}_${hashQueueStudentIds(input.studentIds)}${scope}${sess}`;
}

// ============================================================================
// P17 — DISPATCHED / MORNING "SENT" STATE DURABILITY (fifth-pass 2026-12-07)
//
// Every "sent" marker the dispatch queue, the morning button and the
// payment reminders depend on is a raw localStorage entry. None of them
// was in the IndexedDB migration list or in any backup payload, and none
// was ever pruned — one key per day / per lesson, forever. After a
// restore, a new device, or a storage clear, all markers were gone and
// the queue re-offered every already-sent report as unsent.
//
// The helpers below keep the change to key lists + pruning (no storage
// redesign — the record/read functions still use localStorage, so the
// UI behaviour is unchanged):
//  - DISPATCHED_SENT_KEY_PREFIXES: the sent-state key space, used by
//    the migration list (migrationService) and the backup sanitizer
//    (backupEngine) so the markers are copied to IndexedDB and carried
//    in backup files.
//  - collectDispatchedSentState / restoreDispatchedSentState: the
//    backup payload's raw key/value view of the markers; restore merges
//    (never clobbers a newer local marker for the same date/lesson).
//  - pruneStaleDispatchedSentState: drops per-date markers older than
//    ~90 days; runs at most once per session, opportunistically, from
//    the three record functions below.
// ============================================================================

/** Every localStorage key that holds dispatch-queue "sent" state. */
export const DISPATCHED_SENT_KEY_PREFIXES: readonly string[] = [
  'gluck_dispatched_student_',
  'gluck_date_dispatched_',
  'gluck_lesson_dispatched_',
  'gluck_morning_date_',
  'gluck_payment_reminder_',
  'gluck_queue_'
];

/** True when the key holds dispatch-queue "sent" state (any of the prefixes). */
export function isDispatchedSentKey(key: string): boolean {
  if (!key || typeof key !== 'string') return false;
  return DISPATCHED_SENT_KEY_PREFIXES.some((prefix) => key.startsWith(prefix));
}

/** Snapshot of the live localStorage key names (safe when storage is unavailable). */
function listLocalStorageKeys(): string[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key) keys.push(key);
    }
    return keys;
  } catch {
    return [];
  }
}

/**
 * Raw key/value view of all live "sent" markers, for the backup payload.
 * Values are the stored JSON strings, verbatim.
 */
export function collectDispatchedSentState(): Record<string, string> {
  const out: Record<string, string> = {};
  try {
    if (typeof localStorage === 'undefined') return out;
    for (const key of listLocalStorageKeys()) {
      if (!isDispatchedSentKey(key)) continue;
      const value = localStorage.getItem(key);
      if (typeof value === 'string') out[key] = value;
    }
  } catch {}
  return out;
}

type JsonRecord = Record<string, any>;

function isPlainRecord(value: unknown): value is JsonRecord {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

/**
 * Pure merge of an incoming (backup) sent-state map into the live one.
 * Per key: map-valued keys merge per entry, a single-record key
 * (`gluck_dispatched_student_*`) keeps the newer record by timestamp,
 * and a `gluck_queue_*` progress value unions its sent/skipped lists.
 * On a tie or a missing timestamp the LIVE (current) value wins — a
 * restore must never downgrade a newer local marker. Keys the backup
 * does not mention are untouched; malformed incoming values are skipped.
 */
export function mergeDispatchedSentState(
  incoming: Record<string, string>,
  current: Record<string, string>
): Record<string, string> {
  const merged: Record<string, string> = { ...current };
  if (!incoming || typeof incoming !== 'object') return merged;
  for (const [key, rawIncoming] of Object.entries(incoming)) {
    if (!isDispatchedSentKey(key) || typeof rawIncoming !== 'string') continue;
    let incomingValue: unknown;
    try {
      incomingValue = JSON.parse(rawIncoming);
    } catch {
      continue;
    }
    if (!isPlainRecord(incomingValue)) continue;
    const rawCurrent = current[key];
    if (typeof rawCurrent !== 'string') {
      merged[key] = rawIncoming;
      continue;
    }
    let currentValue: unknown;
    try {
      currentValue = JSON.parse(rawCurrent);
    } catch {
      merged[key] = rawIncoming;
      continue;
    }
    if (!isPlainRecord(currentValue)) {
      merged[key] = rawIncoming;
      continue;
    }

    if (key.startsWith('gluck_dispatched_student_')) {
      // Single DispatchedRecord — keep the newer send.
      const incomingTs = Number((incomingValue as JsonRecord).timestamp) || 0;
      const currentTs = Number((currentValue as JsonRecord).timestamp) || 0;
      merged[key] = incomingTs > currentTs ? rawIncoming : rawCurrent;
      continue;
    }

    if (key.startsWith('gluck_queue_')) {
      // QueueProgressState — union the sent/skipped lists, merge timestamps.
      // P3-47: non-array lists / non-record timestamps in a backup value
      // must not throw on spread (or spread a string into char ids).
      const idList = (v: unknown): string[] =>
        Array.isArray(v) ? v.filter((id): id is string => typeof id === 'string') : [];
      const tsRecord = (v: unknown): JsonRecord => (isPlainRecord(v) ? v : {});
      const sent = new Set<string>([
        ...idList((currentValue as JsonRecord).sentStudentIds),
        ...idList((incomingValue as JsonRecord).sentStudentIds)
      ]);
      const skipped = new Set<string>([
        ...idList((currentValue as JsonRecord).skippedStudentIds),
        ...idList((incomingValue as JsonRecord).skippedStudentIds)
      ]);
      for (const id of sent) skipped.delete(id);
      merged[key] = JSON.stringify({
        ...(currentValue as JsonRecord),
        ...(incomingValue as JsonRecord),
        sentStudentIds: Array.from(sent),
        skippedStudentIds: Array.from(skipped),
        timestamps: {
          ...tsRecord((currentValue as JsonRecord).timestamps),
          ...tsRecord((incomingValue as JsonRecord).timestamps)
        }
      });
      continue;
    }

    // Per-date / per-lesson maps (date_dispatched, lesson_dispatched,
    // morning_date, payment_reminder): merge per entry, newer timestamp
    // wins per entry, live wins on a tie / missing timestamp.
    const nextEntries: JsonRecord = { ...(currentValue as JsonRecord) };
    for (const [entryKey, entryIncoming] of Object.entries(incomingValue as JsonRecord)) {
      const entryCurrent = (currentValue as JsonRecord)[entryKey];
      if (!isPlainRecord(entryCurrent) || !isPlainRecord(entryIncoming)) {
        if (entryCurrent === undefined) nextEntries[entryKey] = entryIncoming;
        continue;
      }
      const incomingTs = Number((entryIncoming as JsonRecord).timestamp) || 0;
      const currentTs = Number((entryCurrent as JsonRecord).timestamp) || 0;
      if (incomingTs > currentTs) nextEntries[entryKey] = entryIncoming;
    }
    merged[key] = JSON.stringify(nextEntries);
  }
  return merged;
}

/**
 * Restores backup sent-state into live localStorage (merge, see above)
 * and returns the keys actually written, so the caller can track them
 * for durable-read-back verification. Never throws.
 */
export function restoreDispatchedSentState(
  incoming: Record<string, string>
): string[] {
  try {
    if (!incoming || typeof incoming !== 'object') return [];
    const current = collectDispatchedSentState();
    const merged = mergeDispatchedSentState(incoming, current);
    const written: string[] = [];
    for (const [key, value] of Object.entries(merged)) {
      if (current[key] === value) continue;
      try {
        localStorage.setItem(key, value);
        written.push(key);
      } catch {}
    }
    return written;
  } catch {
    return [];
  }
}

export interface PruneDispatchedSentStateResult {
  /** Whole keys removed (per-date keys past the cutoff, emptied lesson maps). */
  removedKeys: string[];
  /** Individual entries dropped from a surviving per-lesson map. */
  prunedEntries: number;
}

const DISPATCHED_SENT_STATE_MAX_AGE_DAYS = 90;

/**
 * Drops per-date "sent" markers older than `maxAgeDays` (default 90).
 * Per-date keys (`gluck_date_dispatched_*`, `gluck_dispatched_student_*`,
 * `gluck_morning_date_*`, `gluck_payment_reminder_*`) are removed whole;
 * `gluck_lesson_dispatched_*` maps are pruned entry by entry (an entry
 * is dated by its record's `dateStr`, falling back to `timestamp`) and
 * the key is removed only when the map empties. `gluck_queue_*` keys
 * carry no date in the key or the value, so they are left alone — their
 * lessons are pruned by the lesson-cleanup service instead. Entries
 * whose date cannot be determined are always kept (fail-safe: never
 * delete what cannot be dated). Removed keys are also cleared from the
 * IndexedDB mirror copy (best-effort) so the migrated copy does not
 * grow unboundedly behind the pruned localStorage copy.
 */
export function pruneStaleDispatchedSentState(
  maxAgeDays: number = DISPATCHED_SENT_STATE_MAX_AGE_DAYS,
  now: Date = new Date()
): PruneDispatchedSentStateResult {
  const removedKeys: string[] = [];
  let prunedEntries = 0;
  try {
    if (typeof localStorage === 'undefined') return { removedKeys, prunedEntries };
    const cutoffMs = now.getTime() - (Number(maxAgeDays) || 0) * 24 * 60 * 60 * 1000;
    const cutoffDateStr = formatLocalDate(new Date(cutoffMs));
    const trailingDate = /(\d{4}-\d{2}-\d{2})$/;

    const removeKey = (key: string): void => {
      try {
        localStorage.removeItem(key);
      } catch {}
      removedKeys.push(key);
      // Best-effort: keep the IndexedDB mirror (migration copy) in sync.
      try {
        void storage.removeItem(key).catch(() => {});
      } catch {}
    };

    for (const key of listLocalStorageKeys()) {
      if (!isDispatchedSentKey(key)) continue;
      if (key.startsWith('gluck_queue_')) {
        // Review20 #21: dated queue keys (date_YYYY-MM-DD_…,
        // morning_date_YYYY-MM-DD) DO carry their date — prune them
        // like the other per-date markers instead of forever.
        const dated = key.match(/(\d{4}-\d{2}-\d{2})/);
        if (dated && dated[1] < cutoffDateStr) removeKey(key);
        continue;
      }
      if (key.startsWith('gluck_lesson_dispatched_')) {
        let map: unknown;
        try {
          map = JSON.parse(localStorage.getItem(key) || 'null');
        } catch {
          continue;
        }
        if (!isPlainRecord(map)) continue;
        const next: JsonRecord = {};
        let changed = false;
        for (const [studentId, record] of Object.entries(map as JsonRecord)) {
          if (!isPlainRecord(record)) {
            next[studentId] = record;
            continue;
          }
          const dateStr = typeof record.dateStr === 'string' ? record.dateStr : '';
          const entryDateStr = /^\d{4}-\d{2}-\d{2}$/.test(dateStr)
            ? dateStr
            : (typeof record.timestamp === 'number'
              ? formatLocalDate(new Date(record.timestamp))
              : '');
          if (entryDateStr && entryDateStr < cutoffDateStr) {
            changed = true;
            prunedEntries += 1;
            continue;
          }
          next[studentId] = record;
        }
        if (!changed) continue;
        if (Object.keys(next).length === 0) {
          removeKey(key);
        } else {
          try {
            localStorage.setItem(key, JSON.stringify(next));
          } catch {}
          try {
            void storage.setItem(key, next).catch(() => {});
          } catch {}
        }
        continue;
      }
      const match = key.match(trailingDate);
      if (!match) continue;
      if (match[1] < cutoffDateStr) removeKey(key);
    }
  } catch {}
  return { removedKeys, prunedEntries };
}

// Opportunistic pruning: the sent stores grow by one key per day / per
// lesson, so prune at most once per session, on the first sent-marker
// write. The scan is a single localStorage key listing — cheap enough
// to run inline, and the once-per-session guard keeps it off the hot path.
let dispatchedSentStatePrunedThisSession = false;
function maybePruneStaleDispatchedSentState(): void {
  if (dispatchedSentStatePrunedThisSession) return;
  dispatchedSentStatePrunedThisSession = true;
  try {
    pruneStaleDispatchedSentState();
  } catch {}
}

/**
 * Records that a student's report was dispatched (sent via WhatsApp),
 * synchronizing across the session report modal, the dispatch queue, and localStorage.
 */
export function recordStudentReportDispatched(
  lessonId: string | undefined,
  studentId: string,
  dateStr?: string,
  target: 'parent' | 'student' | 'group' = 'parent',
  source: 'queue' | 'session_modal' = 'session_modal',
  customTimeStr?: string,
  templateType?: string
): void {
  // P17: opportunistic once-per-session pruning of stale sent markers.
  maybePruneStaleDispatchedSentState();
  const now = new Date();
  const timeStr = customTimeStr || now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  const effectiveDate = dateStr || getLocalDateStr();

  const record: DispatchedRecord = {
    time: timeStr,
    lessonId,
    dateStr: effectiveDate,
    target,
    templateType,
    source,
    timestamp: now.getTime()
  };

  try {
    // 1. By student & date (direct index)
    localStorage.setItem(`gluck_dispatched_student_${studentId}_${effectiveDate}`, JSON.stringify(record));

    // 2. By date index
    // X-P2-18: keyed by student + lesson, NOT by student alone. A student
    // with two lessons in one day (private + group) used to share one
    // date-map slot, so sending lesson A marked lesson B "sent" as well.
    // Entries written before this fix used the bare student id; reads in
    // isStudentReportDispatched still understand them.
    const dateMap = parseStoredRecordMap<DispatchedRecord>(localStorage.getItem(`gluck_date_dispatched_${effectiveDate}`));
    dateMap[dateDispatchedKey(studentId, lessonId)] = record;
    localStorage.setItem(`gluck_date_dispatched_${effectiveDate}`, JSON.stringify(dateMap));

    // 3. By lesson index (if lessonId present)
    if (lessonId) {
      const lessonMap = parseStoredRecordMap<DispatchedRecord>(localStorage.getItem(`gluck_lesson_dispatched_${lessonId}`));
      lessonMap[studentId] = record;
      localStorage.setItem(`gluck_lesson_dispatched_${lessonId}`, JSON.stringify(lessonMap));

      // Also update standard queue progress for this lesson
      const qState = getSavedQueueProgress(`${lessonId}_${target}_${templateType || 'egyptian'}`);
      if (!qState.sentStudentIds.includes(studentId)) {
        qState.sentStudentIds.push(studentId);
      }
      qState.skippedStudentIds = qState.skippedStudentIds.filter(id => id !== studentId);
      qState.timestamps[studentId] = timeStr;
      saveQueueProgress(`${lessonId}_${target}_${templateType || 'egyptian'}`, qState);
    }

    // 4. Broadcast window event for live two-way reactive UI updates
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('gluck_whatsapp_dispatched', {
          detail: { lessonId, studentId, dateStr: effectiveDate, target, timeStr, source, templateType }
        })
      );
    }
  } catch (err) {
    console.warn('Error saving dispatched report status:', err);
  }
}

/**
 * Checks whether a student's report was already dispatched for a given lesson or date.
 */
export function isStudentReportDispatched(
  studentId: string,
  context?: {
    lessonId?: string;
    dateStr?: string;
    lessonDispatchedStudents?: Record<string, string>;
    /** Review20 #15: only a send to this recipient / with this
     * template counts. Legacy records without the field still count. */
    target?: 'parent' | 'student' | 'group';
    templateType?: string;
  }
): { isSent: boolean; time?: string; source?: 'queue' | 'session_modal'; target?: string } {
  const matchesScope = (rec?: DispatchedRecord | null): boolean =>
    Boolean(rec) && typeof rec === 'object' && !Array.isArray(rec) &&
    (!context?.target || !rec!.target || rec!.target === context.target) &&
    (!context?.templateType || !rec!.templateType || rec!.templateType === context.templateType);
  // 1. Check lessonDispatchedStudents on lesson object itself
  // (no recipient/template recorded there — caller scopes it)
  if (context?.lessonDispatchedStudents && context.lessonDispatchedStudents[studentId]) {
    return {
      isSent: true,
      time: context.lessonDispatchedStudents[studentId],
      source: 'session_modal'
    };
  }

  const effectiveDate = context?.dateStr || getLocalDateStr();

  // 2. Check lesson dispatched map
  if (context?.lessonId) {
    try {
      const lessonMapRaw = localStorage.getItem(`gluck_lesson_dispatched_${context.lessonId}`);
      if (lessonMapRaw) {
        const lessonMap = parseStoredRecordMap<DispatchedRecord>(lessonMapRaw);
        if (lessonMap[studentId] && matchesScope(lessonMap[studentId])) {
          return {
            isSent: true,
            time: lessonMap[studentId].time,
            source: lessonMap[studentId].source,
            target: lessonMap[studentId].target
          };
        }
      }

      // Check saved queue progress for this lesson (scoped keys, with
      // legacy unscoped fallback only when no scope was requested).
      // CROSS165-X2: the lesson/date/direct indexes above hold ONE
      // record per student+lesson, so a later send to another
      // recipient/template overwrites the earlier one there. The
      // scoped queue-progress keys are the surviving per-scope truth:
      // a target-only check must scan every template (not just the
      // 'egyptian' default) and a template-only check every recipient,
      // or an earlier parent/streamlined send reads as never sent and
      // the report gets re-queued/re-sent.
      const qTargets = context.target ? [context.target] : ['parent', 'student', 'group'];
      const qTemplates = context.templateType
        ? [context.templateType]
        : ['egyptian', 'streamlined', 'standard', 'reminder', 'custom'];
      const qKeys = context.target || context.templateType
        ? qTargets.flatMap(t => qTemplates.map(tpl => ({ key: `${context.lessonId}_${t}_${tpl}`, target: t })))
        : [{ key: context.lessonId, target: undefined as string | undefined }];
      for (const { key, target } of qKeys) {
        const qState = getSavedQueueProgress(key);
        if (qState.sentStudentIds.includes(studentId)) {
          return {
            isSent: true,
            time: qState.timestamps[studentId] || 'سابقاً',
            source: 'queue',
            target
          };
        }
      }
    } catch {}
  }

  // 3. Check date dispatched index
  // X-P2-18: scoped by lesson — a record written for lesson A must not
  // mark lesson B (same student, same day) as sent.
  try {
    const dateMapRaw = localStorage.getItem(`gluck_date_dispatched_${effectiveDate}`);
    if (dateMapRaw) {
      const dateMap = parseStoredRecordMap<DispatchedRecord>(dateMapRaw);
      const rec = findDateDispatchedRecord(dateMap, studentId, context?.lessonId);
      if (rec && matchesScope(rec)) {
        return {
          isSent: true,
          time: rec.time,
          source: rec.source,
          target: rec.target
        };
      }
    }

    // 4. Direct student date key — same lesson scoping as step 3. This key
    // holds only the latest send of the day for the student, so a record
    // for another lesson is skipped here (step 2 covers its own lesson).
    const directRaw = localStorage.getItem(`gluck_dispatched_student_${studentId}_${effectiveDate}`);
    if (directRaw) {
      const rec = parseStoredRecord<DispatchedRecord>(directRaw);
      if (rec && (!context?.lessonId || !rec.lessonId || rec.lessonId === context.lessonId) && matchesScope(rec)) {
        return {
          isSent: true,
          time: rec.time,
          source: rec.source,
          target: rec.target
        };
      }
    }
  } catch {}

  return { isSent: false };
}

/**
 * Returns all dispatched students with their send times for a specific date
 * (latest send of the day per student when they had several lessons).
 */
export function getAllDispatchedStudentsForDate(dateStr: string): Record<string, string> {
  const result: Record<string, string> = {};
  try {
    const raw = localStorage.getItem(`gluck_date_dispatched_${dateStr}`);
    if (raw) {
      const map = parseStoredRecordMap<DispatchedRecord>(raw);
      // X-P2-18: keys are `studentId::lessonId` (legacy: bare studentId).
      const bestTs: Record<string, number> = {};
      Object.entries(map).forEach(([key, rec]) => {
        if (typeof rec.time !== 'string') return;
        const stId = key.split('::')[0];
        const ts = rec.timestamp || 0;
        if (!result[stId] || ts >= (bestTs[stId] || 0)) {
          result[stId] = rec.time;
          bestTs[stId] = ts;
        }
      });
    }
  } catch {}
  return result;
}

/**
 * Returns all dispatched students with their send times for a specific lesson
 */
export function getAllDispatchedStudentsForLesson(lessonId: string): Record<string, string> {
  const result: Record<string, string> = {};
  try {
    const raw = localStorage.getItem(`gluck_lesson_dispatched_${lessonId}`);
    if (raw) {
      const map = parseStoredRecordMap<DispatchedRecord>(raw);
      Object.keys(map).forEach(stId => {
        if (typeof map[stId].time === 'string') result[stId] = map[stId].time;
      });
    }
    const qState = getSavedQueueProgress(`${lessonId}_parent_egyptian`);
    const legacyQState = getSavedQueueProgress(lessonId);
    [...legacyQState.sentStudentIds, ...qState.sentStudentIds].forEach(stId => {
      if (!result[stId]) {
        result[stId] = qState.timestamps[stId] || legacyQState.timestamps[stId] || 'سابقاً';
      }
    });
  } catch {}
  return result;
}

// ============================================================================
// MORNING BUTTON — lesson-time confirmations (separate from parent reports)
// ============================================================================

/**
 * Start timestamp (ms) of a lesson from its date + time ("HH:mm", first part
 * when a range like "17:00 - 18:00" is stored). Null when unparseable.
 */
export function getLessonStartMs(lesson: Pick<Lesson, 'date' | 'time'>): number | null {
  if (!lesson.date) return null;
  try {
    const d = parseLocalDate(lesson.date);
    if (Number.isNaN(d.getTime())) return null;
    // S7-6: normalize first so '5:00 م' / '5:00 PM' read as 17:00, not 05:00.
    // Review23 round13: a range carrying the period only at the end
    // ("5:00-6:00 PM") read the start as 05:00 — the lesson dropped
    // out of the morning queue hours before it starts. Carry the
    // trailing period onto a bare start time.
    const rawTime = String(lesson.time || '').trim();
    const rangeParts = rawTime.split('-').map((part) => part.trim());
    let startPart = rangeParts[0] || '';
    if (rangeParts.length > 1 && !/(am|pm|ص|م)\.?$/i.test(startPart)) {
      const period = rangeParts[rangeParts.length - 1].match(/(am|pm|صباحاً|صباحا|صباح|مساءً|مساءا|مساء|ص|م)\.?$/i);
      if (period) startPart = `${startPart} ${period[1]}`;
    }
    const timeToken = normalizeTime(startPart);
    const m = timeToken.match(/(\d{1,2}):(\d{2})/);
    if (!m) return null;
    d.setHours(parseInt(m[1], 10), parseInt(m[2], 10), 0, 0);
    return d.getTime();
  } catch {
    return null;
  }
}

/**
 * Morning queue: a lesson still counts when it is in progress, when its
 * start time has not passed yet — or up to 60 minutes after its start
 * (N9-L15: a teacher running a few minutes late, lesson still
 * 'scheduled', used to find it vanished from the morning queue the
 * instant its start time passed). Lessons without a parseable start time
 * are kept (better to show than to silently hide).
 */
const MORNING_QUEUE_GRACE_MS = 60 * 60 * 1000;
export function isLessonUpcoming(lesson: Lesson, nowMs: number = Date.now()): boolean {
  if (normToken20(lesson.status) === 'in_progress') return true;
  const startMs = getLessonStartMs(lesson);
  if (startMs === null) return true;
  return startMs + MORNING_QUEUE_GRACE_MS >= nowMs;
}

/**
 * Morning-queue lesson filter. The caller passes the day's lessons; this
 * drops deleted / cancelled / already-completed ones and ones whose start
 * time already passed. (The cancelled filter also fixes the parent-report
 * queue, which previously listed cancelled lessons for the day.)
 */
export function filterMorningLessons(lessons: Lesson[], nowMs: number = Date.now()): Lesson[] {
  // Review23 round13: a null lesson row crashed the morning filter.
  return (lessons || []).filter(
    (l) => l && !isDeletedStudent20(l) && !isArchivedStudent20(l) && normToken20(l.status) !== 'cancelled' && normToken20(l.status) !== 'completed' && isLessonUpcoming(l, nowMs) // R34 gone variants
  );
}

/**
 * Canonical key for morning-mode grouping: siblings sharing one resolved
 * WhatsApp contact collapse into a single merged message. Uses the exact
 * same contact resolution as the queue's send flow (parent first, falling
 * back to the student's own number), so the key always matches where the
 * message will actually go. Students with no usable contact get their own
 * key (send stays disabled, as today).
 */
export function getMorningParentKey(
  student: Student,
  targetRecipient: 'parent' | 'student' = 'parent'
): string {
  const contact = targetRecipient === 'student'
    ? resolveStudentWhatsAppContact(student, {
        quickStudentPhone: (student.studentPhone || '').trim(),
        preferStudent: true,
        targetRecipient: 'student'
      })
    : resolveStudentWhatsAppContact(student);
  const clean = (contact.cleanForUrl || contact.contact || '').trim();
  if (clean) return `${targetRecipient}:${clean}`;
  return `none:${student.id}`;
}

export function groupMorningEntriesByParent<T extends { student: Student }>(
  entries: T[],
  targetRecipient: 'parent' | 'student' = 'parent'
): Array<{ parentKey: string; entries: T[] }> {
  const map = new Map<string, T[]>();
  entries.forEach((entry) => {
    const key = getMorningParentKey(entry.student, targetRecipient);
    const list = map.get(key) || [];
    list.push(entry);
    map.set(key, list);
  });
  return Array.from(map.entries()).map(([parentKey, list]) => ({ parentKey, entries: list }));
}

export interface MorningSentRecord {
  time: string; // e.g. '08:15 ص'
  studentIds: string[];
  /** FIX165-B: students covered by a pre-lessonKeys (legacy) message.
   * Kept explicit so unioning a new-format send into a legacy record
   * cannot erase their coverage (studentIds alone stops counting as
   * legacy once lessonKeys exist). */
  legacyStudentIds?: string[];
  /** Review20 #5: exact (student, lesson) pairs the message covered,
   * as `studentId::lessonId`. A lesson added later today is NOT
   * covered. Legacy records lack it and cover their studentIds. */
  lessonKeys?: string[];
  timestamp: number;
}

export function morningLessonKey(studentId: string, lessonId: string): string {
  return `${studentId}::${lessonId}`;
}

/** FIX165-B: session-confirmed queue sends are scoped exactly like the
 * dispatch records (Review20 #15) — confirming to the parent with one
 * template must not mark the student/other templates sent in the same
 * open queue. */
export function sessionConfirmedKey(
  studentId: string,
  lessonId: string,
  recipient: 'parent' | 'student',
  templateType: string
): string {
  return `${studentId}::${lessonId}::${recipient}::${templateType}`;
}

/** Is every current (student, lesson) pair covered by sent records? */
export function isMorningCoverageComplete(
  sentForDate: Record<string, MorningSentRecord>,
  lessonKeys: string[]
): boolean {
  if (lessonKeys.length === 0) return true;
  const coveredKeys = new Set<string>();
  const legacyStudents = new Set<string>();
  for (const rec of Object.values(sentForDate || {})) {
    if (!rec || typeof rec !== 'object' || Array.isArray(rec)) continue;
    const keys = Array.isArray(rec.lessonKeys) ? rec.lessonKeys.filter(k => typeof k === 'string') : [];
    if (keys.length > 0) keys.forEach((k) => coveredKeys.add(k));
    else (Array.isArray(rec.studentIds) ? rec.studentIds : []).forEach((id) => { if (typeof id === 'string') legacyStudents.add(id); });
    // FIX165-B: explicit legacy coverage survives alongside lessonKeys.
    (Array.isArray(rec.legacyStudentIds) ? rec.legacyStudentIds : [])
      .forEach((id) => { if (typeof id === 'string') legacyStudents.add(id); });
  }
  return lessonKeys.every((k) => coveredKeys.has(k) || legacyStudents.has(k.split('::')[0]));
}

/**
 * Morning-reminder sent record — DELIBERATELY separate from
 * recordStudentReportDispatched. A morning confirmation must never mark a
 * parent report as sent (and vice versa). Stored per day, keyed by the
 * parent contact key, so a merged sibling message is one record.
 */
export function recordMorningReminderSent(
  parentKey: string,
  studentIds: string[],
  dateStr?: string,
  timeStr?: string,
  lessonKeys?: string[]
): void {
  // P17: opportunistic once-per-session pruning of stale sent markers.
  maybePruneStaleDispatchedSentState();
  const effectiveDate = dateStr || getLocalDateStr();
  const now = new Date();
  try {
    const map = parseStoredRecordMap<MorningSentRecord>(localStorage.getItem(`gluck_morning_date_${effectiveDate}`));
    // Review20 #5: union with any earlier record for this parent —
    // replacing it dropped the first message's covered students.
    const prev = map[parentKey];
    const prevStudentIds = Array.isArray(prev?.studentIds) ? prev.studentIds.filter(id => typeof id === 'string') : [];
    const prevLessonKeys = Array.isArray(prev?.lessonKeys) ? prev.lessonKeys.filter(k => typeof k === 'string') : [];
    // FIX165-B: a legacy prev record (studentIds, no lessonKeys) covered
    // those students wholesale — preserve that explicitly, or adding
    // lessonKeys below would silently uncover siblings not in this send.
    // A send with no lessonKeys of its own is likewise legacy coverage.
    const legacyStudentIds = [...new Set([
      ...(Array.isArray(prev?.legacyStudentIds) ? prev.legacyStudentIds.filter(id => typeof id === 'string') : []),
      ...(prevLessonKeys.length === 0 ? prevStudentIds : []),
      ...((lessonKeys || []).length === 0 ? studentIds : []),
    ])];
    const record: MorningSentRecord = {
      time: timeStr || now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      studentIds: [...new Set([...prevStudentIds, ...studentIds])],
      ...(legacyStudentIds.length > 0 ? { legacyStudentIds } : {}),
      lessonKeys: [...new Set([...prevLessonKeys, ...(lessonKeys || [])])],
      timestamp: now.getTime()
    };
    map[parentKey] = record;
    localStorage.setItem(`gluck_morning_date_${effectiveDate}`, JSON.stringify(map));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('gluck_morning_reminder_sent', {
          detail: { parentKey, studentIds, lessonKeys: record.lessonKeys, dateStr: effectiveDate, timeStr: record.time }
        })
      );
    }
  } catch (err) {
    console.warn('Error saving morning reminder sent status:', err);
  }
}

export function getMorningSentForDate(dateStr: string): Record<string, MorningSentRecord> {
  try {
    return parseStoredRecordMap<MorningSentRecord>(localStorage.getItem(`gluck_morning_date_${dateStr}`));
  } catch {}
  return {};
}

export function isMorningReminderSent(
  parentKey: string,
  dateStr?: string
): { isSent: boolean; time?: string; studentIds?: string[] } {
  const map = getMorningSentForDate(dateStr || getLocalDateStr());
  const rec = map[parentKey];
  if (!rec) return { isSent: false };
  return { isSent: true, time: rec.time, studentIds: rec.studentIds };
}


/**
 * S7-3: queue reset must clear the sent-marker stores the reopened queue
 * re-derives its state from — clearing only gluck_queue_* progress made
 * reset evaporate on close/reopen. Morning variant: drop the given
 * students from that date's morning records (a merged sibling record
 * survives for siblings not in the reset queue).
 */
export function clearMorningSentForStudents(studentIds: string[], dateStr: string): void {
  const ids = new Set(studentIds || []);
  if (ids.size === 0 || !dateStr) return;
  try {
    const key = `gluck_morning_date_${dateStr}`;
    const raw = localStorage.getItem(key);
    if (!raw) return;
    const map = parseStoredRecordMap<MorningSentRecord>(raw);
    let changed = false;
    for (const [parentKey, rec] of Object.entries(map)) {
      const prevIds = Array.isArray(rec.studentIds) ? rec.studentIds.filter(id => typeof id === 'string') : [];
      const prevKeys = Array.isArray(rec.lessonKeys) ? rec.lessonKeys.filter(k => typeof k === 'string') : [];
      const prevLegacy = Array.isArray(rec.legacyStudentIds) ? rec.legacyStudentIds.filter(id => typeof id === 'string') : [];
      const remaining = prevIds.filter(id => !ids.has(id));
      const remainingKeys = prevKeys.filter(k => !ids.has(k.split('::')[0]));
      const remainingLegacy = prevLegacy.filter(id => !ids.has(id));
      if (remaining.length !== prevIds.length || remainingKeys.length !== prevKeys.length || remainingLegacy.length !== prevLegacy.length) {
        changed = true;
        if (remaining.length === 0 && remainingKeys.length === 0 && remainingLegacy.length === 0) delete map[parentKey];
        else map[parentKey] = { ...rec, studentIds: remaining, lessonKeys: remainingKeys, legacyStudentIds: remainingLegacy };
      }
    }
    if (!changed) return;
    if (Object.keys(map).length === 0) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(map));
  } catch {}
}

/**
 * S7-3: report-queue variant — remove each (student, lesson, date) entry
 * from every dispatch index recordStudentReportDispatched writes
 * (direct student+date key, date index, lesson index, lesson queue
 * progress). Other students/lessons on the same date are untouched.
 */
export function clearReportDispatchedForStudents(
  entries: Array<{ studentId: string; lessonId?: string; dateStr: string }>
): void {
  for (const { studentId, lessonId, dateStr } of entries || []) {
    if (!studentId || !dateStr) continue;
    try {
      const directKey = `gluck_dispatched_student_${studentId}_${dateStr}`;
      const directRaw = localStorage.getItem(directKey);
      if (directRaw) {
        const rec = parseStoredRecord<DispatchedRecord>(directRaw);
        if (!rec || !lessonId || !rec.lessonId || rec.lessonId === lessonId) localStorage.removeItem(directKey);
      }
      const dateKey = `gluck_date_dispatched_${dateStr}`;
      const dateRaw = localStorage.getItem(dateKey);
      if (dateRaw) {
        const dateMap = parseStoredRecordMap<DispatchedRecord>(dateRaw);
        delete dateMap[dateDispatchedKey(studentId, lessonId)];
        if (!lessonId) {
          for (const k of Object.keys(dateMap)) if (k.startsWith(`${studentId}::`)) delete dateMap[k];
        } else if (dateMap[studentId] && (!dateMap[studentId].lessonId || dateMap[studentId].lessonId === lessonId)) {
          delete dateMap[studentId];
        }
        if (Object.keys(dateMap).length === 0) localStorage.removeItem(dateKey);
        else localStorage.setItem(dateKey, JSON.stringify(dateMap));
      }
      if (lessonId) {
        const lessonKey = `gluck_lesson_dispatched_${lessonId}`;
        const lessonRaw = localStorage.getItem(lessonKey);
        if (lessonRaw) {
          const lessonMap = parseStoredRecordMap<DispatchedRecord>(lessonRaw);
          delete lessonMap[studentId];
          if (Object.keys(lessonMap).length === 0) localStorage.removeItem(lessonKey);
          else localStorage.setItem(lessonKey, JSON.stringify(lessonMap));
        }
        // Every recipient x template progress key recordStudentReportDispatched
        // can write — the old list missed streamlined/standard/custom, so
        // reset resurrected those sends on reopen. CROSS165-X2: 'group'
        // too (report-modal group send writes `${lesson}_group_egyptian`).
        const qKeys = [lessonId, ...['parent', 'student', 'group'].flatMap(t =>
          ['egyptian', 'streamlined', 'standard', 'reminder', 'custom'].map(tpl => `${lessonId}_${t}_${tpl}`))];
        for (const qKey of qKeys) {
          const qState = getSavedQueueProgress(qKey);
          if (qState.sentStudentIds.includes(studentId)) {
            qState.sentStudentIds = qState.sentStudentIds.filter(id => id !== studentId);
            delete qState.timestamps[studentId];
            saveQueueProgress(qKey, qState);
          }
        }
      }
    } catch {}
  }
}

// ============================================================================
// A5 — PAYMENT REMINDERS in the dispatch queue
// ============================================================================

/**
 * Builds the payment-due reminder message for one due cycle, in the same
 * style as the other queue templates (greeting, amount, group, signature).
 * Arabic by default; German / English when options.language is 'de' / 'en'.
 * LIST + MESSAGE ONLY — sending this never changes any payment record.
 */
export function buildPaymentReminderBody(
  cycle: DuePaymentCycle,
  profile: TeacherProfile,
  options?: { language?: 'ar' | 'en' | 'de' }
): string {
  const language = options?.language || 'ar';
  const isMorning = getCairoHour() < 12;

  const teacherArName = getTeacherArabicName(profile, 'المعلم');
  const hasPrefix = /^(أ\.|أ\/|أستاذ|الأستاذ|د\.|د\/|دكتور|م\.|م\/|مهندس)/.test(teacherArName);
  const teacherSig = hasPrefix ? teacherArName : `أ. ${teacherArName}`;
  const teacherEnName = getTeacherEnglishName(profile, 'Teacher');

  const studentName = cycle.studentName || 'الطالب';
  const groupName = cycle.groupName || 'مجموعة الألماني';
  // Review23 round13: a non-finite/negative recorded amount printed
  // "Infinity جنيه" to the parent; never invent a figure instead.
  const amountRaw = money20(cycle.amountDue);
  const amount = Number.isFinite(amountRaw) && amountRaw > 0
    ? Math.round(amountRaw * 100) / 100 : '—';
  // Finance review #9: only call it a full package when the due
  // amount really covers the whole cycle. A prorated/half-cycle or
  // partial remainder names the actual lessons it is for.
  // Round20: duplicate lesson ids/dates inflated a 1-lesson remainder
  // into a "full package"; Infinity/boolean cycleLength printed as-is.
  const uniqCount = (v: unknown) => Array.isArray(v) ? new Set(v.filter(Boolean).map(String)).size : 0;
  const actualLessons = uniqCount(cycle.completedLessonDates) || uniqCount(cycle.lessonIds);
  const cycleLenRaw = money20(cycle.cycleLength);
  const cycleLength = Number.isInteger(cycleLenRaw) && cycleLenRaw > 1 ? cycleLenRaw : 0;
  const paidRaw = money20(cycle.amountPaid);
  const isFullPackage = cycleLength > 1 && actualLessons >= cycleLength && !(Number.isFinite(paidRaw) && paidRaw > 0);
  const basisDe = isFullPackage
    ? ` (Paket mit ${cycleLength} Sitzungen)`
    : actualLessons > 0 && cycleLength > 1 ? ` (für ${actualLessons} ${actualLessons === 1 ? 'Sitzung' : 'Sitzungen'})` : '';
  const basisEn = isFullPackage
    ? ` (${cycleLength}-session package)`
    : actualLessons > 0 && cycleLength > 1 ? ` (for ${actualLessons} ${actualLessons === 1 ? 'session' : 'sessions'})` : '';
  const basisAr = isFullPackage
    ? ` (باقة ${cycleLength} حصص)`
    : actualLessons > 0 && cycleLength > 1
      ? ` (عن ${actualLessons === 1 ? 'حصة واحدة' : actualLessons === 2 ? 'حصتين' : `${actualLessons} حصص`})`
      : '';

  // Team15: a reminder that names the amount but no destination
  // leaves the parent unable to pay. List the CONFIGURED payment
  // methods only (never placeholders); none configured = no block.
  const methodLines = buildPaymentMethodLines(profile, language);
  const methodsBlock = methodLines.length === 0 ? null
    : language === 'de' ? `💳 Zahlungsdetails:\n${methodLines.join('\n')}`
    : language === 'en' ? `💳 Payment details:\n${methodLines.join('\n')}`
    : `💳 بيانات التحويل:\n${methodLines.join('\n')}`;

  if (language === 'de') {
    const greeting = isMorning
      ? 'Guten Morgen! 👋'
      : 'Guten Tag! 👋';
    return [
      `${greeting}`,
      `💰 Erinnerung an die fällige Zahlung für den Deutschunterricht von *${studentName}* 🇩🇪`,
      `👥 Gruppe: ${groupName}`,
      `💰 Fälliger Betrag: ${amount} EGP${basisDe}`,
      ...(methodsBlock ? [methodsBlock] : []),
      `Bitte begleichen Sie den Betrag sobald wie möglich. Vielen Dank! 🙏`,
      `Mit freundlichen Grüßen\n*${teacherEnName}* 🇩🇪`
    ].join('\n\n');
  }

  if (language === 'en') {
    const greeting = isMorning
      ? 'Good morning! 👋'
      : 'Good afternoon! 👋';
    return [
      `${greeting}`,
      `💰 Payment reminder for the German lessons of *${studentName}* 🇩🇪`,
      `👥 Group: ${groupName}`,
      `💰 Amount due: ${amount} EGP${basisEn}`,
      ...(methodsBlock ? [methodsBlock] : []),
      `Kindly settle the amount as soon as possible. Thank you! 🙏`,
      `Best regards\n*${teacherEnName}* 🇩🇪`
    ].join('\n\n');
  }

  const greeting = isMorning
    ? 'السلام عليكم ورحمة الله وبركاته، صباح الخير يا فندم 👋'
    : 'السلام عليكم ورحمة الله وبركاته، مساء الخير يا فندم 👋';
  return [
    `${greeting}`,
    `💰 تذكير بالمبلغ المستحق لحصة الألماني لـ الطالب *${studentName}* 🇩🇪`,
    `👥 المجموعة: ${groupName}`,
    `💰 المبلغ المستحق: ${amount} جنيه${basisAr}`,
    ...(methodsBlock ? [methodsBlock] : []),
    `برجاء سداد المبلغ في أقرب وقت، وشكراً لحضرتك 🙏`,
    `مع تحيات: *${teacherSig}* 🇩🇪`
  ].join('\n\n');
}

/**
 * A5 payment reminder for one due cycle.
 *
 * P1-1 — the reminder goes to the parent 1:1, so the portal link belongs
 * here too: the parent gets "you owe X" with a link to see the details.
 * No token = no line, send never blocked.
 */
export function buildPaymentReminderMessage(
  cycle: DuePaymentCycle,
  profile: TeacherProfile,
  options?: { language?: 'ar' | 'en' | 'de'; portalToken?: string | null }
): string {
  return appendParentPortalLinkLine(buildPaymentReminderBody(cycle, profile, options), cycle.studentId, options?.portalToken);
}

export interface PaymentReminderSentRecord {
  time: string; // e.g. '12:30 م'
  studentId: string;
  timestamp: number;
}

/**
 * Payment-reminder sent record — DELIBERATELY separate from
 * recordStudentReportDispatched (and from the morning store). A payment
 * reminder must never mark a parent report as sent (and vice versa).
 * Stored per day, keyed by the due-cycle id, so a reminder sent today
 * does not reappear in the queue until tomorrow.
 */
export function recordPaymentReminderSent(
  cycleId: string,
  studentId: string,
  dateStr?: string,
  timeStr?: string
): void {
  // P17: opportunistic once-per-session pruning of stale sent markers.
  maybePruneStaleDispatchedSentState();
  const effectiveDate = dateStr || getLocalDateStr();
  const now = new Date();
  const record: PaymentReminderSentRecord = {
    time: timeStr || now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    studentId,
    timestamp: now.getTime()
  };
  try {
    const map = parseStoredRecordMap<PaymentReminderSentRecord>(localStorage.getItem(`gluck_payment_reminder_${effectiveDate}`));
    map[cycleId] = record;
    localStorage.setItem(`gluck_payment_reminder_${effectiveDate}`, JSON.stringify(map));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('gluck_payment_reminder_sent', {
          detail: { cycleId, studentId, dateStr: effectiveDate, timeStr: record.time }
        })
      );
    }
  } catch (err) {
    console.warn('Error saving payment reminder sent status:', err);
  }
}

export function getPaymentRemindersSentForDate(dateStr: string): Record<string, PaymentReminderSentRecord> {
  try {
    return parseStoredRecordMap<PaymentReminderSentRecord>(localStorage.getItem(`gluck_payment_reminder_${dateStr}`));
  } catch {}
  return {};
}

export function isPaymentReminderSent(
  cycleId: string,
  dateStr?: string
): { isSent: boolean; time?: string; studentId?: string } {
  const map = getPaymentRemindersSentForDate(dateStr || getLocalDateStr());
  const rec = map[cycleId];
  if (!rec) return { isSent: false };
  return { isSent: true, time: rec.time, studentId: rec.studentId };
}

/**
 * Shared student → parent-key resolution for the morning button. Takes the
 * day's ELIGIBLE morning lessons (already through filterMorningLessons)
 * and returns the set of parent contact keys behind them (siblings sharing
 * one resolved WhatsApp contact collapse into one key — one merged
 * message). Student resolution mirrors the dispatch queue exactly
 * (groupId, then studentId, then studentName), so the button, its
 * remaining count, and the queue can never disagree about who still
 * needs a confirmation. Keys starting with `none:` have no usable
 * number, so they can never be sent.
 */
function collectMorningParentKeys(
  eligibleLessons: Lesson[],
  students: Student[],
  targetRecipient: 'parent' | 'student' = 'parent'
): Map<string, string[]> {
  const parentKeys = new Map<string, string[]>();
  for (const ls of eligibleLessons || []) {
    let lessonStudents: Student[] = [];
    // Review21: a 1:1 lesson carries the student's groupId too
    // (StartLessonNowModal) — studentId wins, or every group parent
    // gets a confirmation for a private lesson their child is not in.
    if (ls.studentId) {
      // Review #26 (2026-12-06): an archived student does not exist right
      // now — a 1:1 lesson must not count them as a parent to confirm.
      // (The group branch above already filters archived students.)
      const st = (students || []).find((s) => s && s.id === ls.studentId && !isDeletedStudent20(s) && !isArchivedStudent20(s)); // R23R23
      if (st) lessonStudents = [st];
    } else if (ls.groupId) {
      // Mirror dispatch expansion: biweekly off-week members get no
      // morning confirmation, unless explicit attendance snapshot
      // membership proves they are in THIS lesson.
      const snapshotIds = new Set([
        ...Object.keys(ls.report?.studentAttendance || {}),
        ...Object.keys((ls as any).attendance || {})
      ]);
      lessonStudents = (students || []).filter(
        (s) => s && !isDeletedStudent20(s) && !isArchivedStudent20(s) && s.groupId === ls.groupId // R23R23
          && (snapshotIds.has(s.id) || !ls.date || isStudentMatchingLessonWeek(s.scheduleRecurrence, ls.date))
      );
    } else if (ls.studentName) {
      const st = (students || []).find(
        (s) => s && !isDeletedStudent20(s) && !isArchivedStudent20(s) && typeof s.name === 'string' // R23R23 && s.name.trim().toLowerCase() === ls.studentName!.trim().toLowerCase()
      );
      if (st) lessonStudents = [st];
    }
    for (const st of lessonStudents) {
      const key = getMorningParentKey(st, targetRecipient);
      const list = parentKeys.get(key) || [];
      const lk = morningLessonKey(st.id, ls.id);
      if (!list.includes(lk)) list.push(lk);
      parentKeys.set(key, list);
    }
  }
  return parentKeys;
}

/**
 * Morning-button remaining count (idea 10): how many sendable parents
 * still have no morning confirmation recorded for today. Counts merged
 * sibling messages once (one key per parent contact), ignores students
 * with no usable number, and hits 0 exactly when isMorningConfirmDone
 * turns true — so the button's label and its hide behaviour can never
 * disagree.
 */
export function getMorningRemainingCount(
  eligibleLessons: Lesson[],
  students: Student[],
  sentForDate: Record<string, MorningSentRecord>,
  targetRecipient: 'parent' | 'student' = 'parent'
): number {
  const parentKeys = collectMorningParentKeys(eligibleLessons, students, targetRecipient);
  let remaining = 0;
  for (const [key, lessonKeys] of parentKeys) {
    if (key.startsWith('none:')) continue;
    // Review20 #5: covered only when every current lesson of this
    // parent was in a sent message — a later-added lesson reopens it.
    const rec = sentForDate[key];
    const covered = rec && isMorningCoverageComplete({ [key]: rec }, lessonKeys);
    if (!covered) remaining++;
  }
  return remaining;
}

/**
 * Morning-button visibility: is there anything left to confirm today?
 * Takes the day's ELIGIBLE morning lessons (already through
 * filterMorningLessons) and today's sent map, and returns true when the
 * button should hide:
 * - no eligible lessons left at all (everything sent, cancelled,
 *   completed, or already past), or
 * - every parent who CAN be messaged (a real WhatsApp contact — keys
 *   starting with `none:` have no usable number, so they can never be
 *   sent and must not keep the button alive) already has a sent record
 *   for today.
 */
export function isMorningConfirmDone(
  eligibleLessons: Lesson[],
  students: Student[],
  sentForDate: Record<string, MorningSentRecord>,
  targetRecipient: 'parent' | 'student' = 'parent'
): boolean {
  return getMorningRemainingCount(eligibleLessons, students, sentForDate, targetRecipient) === 0;
}

