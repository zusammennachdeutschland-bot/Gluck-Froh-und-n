import React, { useState, useMemo, useEffect } from 'react';
import { useApp } from '../../context/AppContext';
import { PaymentRecord, Student, Group, Lesson } from '../../types';
import { getStudentCyclePricing, calculateDuePaymentCycles, DuePaymentCycle, applyAdvanceCreditCoverage, calculateEstimatedPastDate, extractLessonLabelIsoDate, getRealPricePerSession, isLessonBeforeStudentJoinedGroup, ESTIMATED_LESSON_DATE_MARKER, freshShareBundleSize, whatsappNoticeLessonCount, whatsappNoticeLessonDates, isGrouplessPaidOnZeroLesson } from '../../utils/paymentUtils';
import { computeStudentPaymentGains, computeStudentDueShares, resolveFinanceAccountId, resolveGroupDefaultFinanceAccountId } from '../../services/financeService';
import { isLessonEffectivelyPaidForStudent, cleanSelectLabelName } from '../../utils/lessonUtils';
import { getAdvanceBadgeInfo, isDueCycleOverdue, selectUnpaidSingleLessons } from '../../utils/moneyUi20261215';
import { formatLocalDate, formatLocalTimeCompact, normalizeDateToISO } from '../../utils/timeUtils';
import { buildWhatsAppUrl, openWhatsAppUrl, resolveStudentWhatsAppContact, isWhatsAppUsername, cleanWhatsAppUsername } from '../../utils/phoneUtils';
import { getTimeBasedGreeting } from '../../utils/greetingUtils';
import { normalizeSearchText } from '../../utils/nameUtils';
import { copyText } from '../../shared/clipboard';
import { 
  DollarSign, CheckCircle2, Clock, Send, Search,
  Check, CheckCheck, X, Sparkles, History, Calendar, AlertCircle, TrendingUp, ChevronRight,
  Landmark, Wallet, CreditCard, Layers, BookOpen, ChevronDown, Coins, ShieldX, ShieldCheck, Minus, Plus,
  Users, Filter, AtSign, Globe, Percent
} from 'lucide-react';
import { Pagination } from '../common/Pagination';
// Hang hunt team 5 (2026-12-24): GroupProfileModal (284 KB chunk +
// StudentProfileModal chain) is tap-opened only; lazy so first entry
// into this tab does not parse it.
const GroupProfileModal = React.lazy(() =>
  import('../GroupProfileModal').then(m => ({ default: m.GroupProfileModal })));
import { AutoPaymentDetectionCard } from './AutoPaymentDetectionCard';
import { saveToPhoneSubfolderAndRegister } from '../../services/downloadedFilesService';
import { releaseDeferredSingleton } from '../../shared/deferredTabSwitch';

// Review23 round21: variant stored tokens / flag spellings / boolean
// money must read as canonical (boolean is not 1 EGP).
const TOK35: Record<string, string> = { 'تم_استلام_الكاش': 'paid', 'money_is_in': 'paid', 'transfer_arrived': 'paid', 'geld_überwiesen': 'paid', 'قبضت_الفلوس': 'paid', 'bill_still_open': 'not_paid', 'ما_دفعوش_لسه': 'not_paid', 'payment_overdue': 'not_paid', 'دفعت_عشره_في_الميه': 'partial', 'دفعت_عشرة_في_المية': 'partial', 'ten_percent_paid': 'partial', 'zehn_prozent_bezahlt': 'partial', 'دفعت_حته_صغيره': 'partial', 'دفعت_حتة_صغيرة': 'partial', 'جزء_صغير_اتدفع': 'partial', 'كانت_حاضره_في_الحصه': 'present', 'كانت_حاضرة_في_الحصة': 'present', 'attended_the_session': 'present', 'حضرت_من_أول_الحصه': 'present', 'حضرت_من_اول_الحصه': 'present', 'ما_حضرتش_السيشن': 'absent', 'حصه_ويبكس': 'online', 'حصة_ويبكس': 'online', 'webex_lesson': 'online', 'per_webex': 'online', 'facebook_live_lesson': 'online', 'حصه_في_المدرسه': 'offline', 'حصة_في_المدرسة': 'offline', 'in_der_schule': 'offline', 'at_school_lesson': 'offline', 'الحصه_اتلغت_من_عندي': 'cancelled', 'الحصة_اتلغت_من_عندي': 'cancelled', 'lesson_got_cancelled': 'cancelled', 'stunde_wurde_abgesagt': 'cancelled', 'الدرس_اتكنسل': 'cancelled', 'الحصه_دي_هديه': 'exempted', 'الحصة_دي_هدية': 'exempted', 'بدون_مقابل_مادي': 'exempted', 'ohne_bezahlung': 'exempted', 'دروس_خصوصيه': 'income', 'دروس_خصوصية': 'income', 'private_lessons_income': 'income', 'nachhilfeeinnahmen': 'income', 'مصاريف_سفر': 'expense', 'travel_expenses': 'expense', 'reisekosten': 'expense', 'مصاريف_علاج': 'expense', 'كل_سبعتاشر_يوم': 'every_17_days', 'every_seventeen_days': 'every_17_days', 'alle_siebzehn_tage': 'every_17_days', 'كل_سبعتاشر_شهر': 'every_17_months', 'every_seventeen_months': 'every_17_months', 'alle_siebzehn_monate': 'every_17_months', 'كل_تمنتاشر_يوم': 'every_18_days', 'every_eighteen_days': 'every_18_days', 'alle_achtzehn_tage': 'every_18_days', 'كل_سبعين_يوم': 'every_70_days', 'every_seventy_days': 'every_70_days', 'alle_siebzig_tage': 'every_70_days', /* R57 lessons */ 'money_arrived': 'paid', 'payment_went_through': 'paid', 'تمت_عملية_الدفع': 'paid', 'تمت_عمليه_الدفع': 'paid', 'transfer_completed': 'paid', 'التحويل_تم': 'paid', 'استلمت_كاش': 'paid', 'geld_ist_da': 'paid', 'الفلوس_جت': 'paid', 'payment_still_outstanding': 'not_paid', 'لسه_ما_دفعوش': 'not_paid', 'awaiting_transfer': 'not_paid', 'invoice_unpaid': 'not_paid', 'الفاتورة_غير_مدفوعة': 'not_paid', 'الفاتوره_غير_مدفوعه': 'not_paid', 'no_payment_yet': 'not_paid', 'لسه_مفيش_دفع': 'not_paid', 'paid_a_fifth': 'partial', 'دفعت_الخمس': 'partial', 'twenty_percent_paid': 'partial', 'zwanzig_prozent_bezahlt': 'partial', 'دفعت_حتة_منها': 'partial', 'دفعت_حته_منها': 'partial', 'دفع_جزئي_من_المبلغ': 'partial', 'was_in_the_session': 'present', 'كانت_في_السيشن': 'present', 'حضرت_السيشن': 'present', 'joined_the_session': 'present', 'war_in_der_stunde': 'present', 'دخلت_الحصة': 'present', 'دخلت_الحصه': 'present', 'ما_ظهرتش': 'absent', 'غابت_عن_السيشن': 'absent', 'ما_دخلتش_الحصة': 'absent', 'ما_دخلتش_الحصه': 'absent', 'signal_lesson': 'online', 'حصة_سيجنال': 'online', 'حصه_سيجنال': 'online', 'per_signal': 'online', 'حصة_سكايب': 'online', 'حصه_سكايب': 'online', 'per_skype': 'online', 'حصة_أونلاين_على_زووم': 'online', 'حصه_أونلاين_علي_زووم': 'online', 'حصه_اونلاين_علي_زووم': 'online', 'حصة_في_السنتر': 'offline', 'حصه_في_السنتر': 'offline', 'vor_ort_stunde': 'offline', 'حضوري_في_السنتر': 'offline', 'im_zentrum': 'offline', 'حصة_في_المركز': 'offline', 'حصه_في_المركز': 'offline', 'الدرس_اتلغى_النهاردة': 'cancelled', 'الدرس_اتلغي_النهارده': 'cancelled', 'session_was_cancelled': 'cancelled', 'اتكنسلت_الحصة': 'cancelled', 'اتكنسلت_الحصه': 'cancelled', 'unterricht_fällt_aus': 'cancelled', 'no_charge_for_this_lesson': 'exempted', 'الحصة_دي_من_غير_حساب': 'exempted', 'الحصه_دي_من_غير_حساب': 'exempted', 'without_payment': 'exempted', 'بدون_دفع': 'exempted', 'gratis_stunde': 'exempted', 'كل_أربعتاشر_يوم': 'every_14_days', 'كل_اربعتاشر_يوم': 'every_14_days', 'every_fourteen_days': 'every_14_days', 'alle_vierzehn_tage': 'every_14_days', 'كل_أربعتاشر_شهر': 'every_14_months', 'كل_اربعتاشر_شهر': 'every_14_months', 'every_fourteen_months': 'every_14_months', 'alle_vierzehn_monate': 'every_14_months', 'كل_ستاشر_يوم': 'every_16_days', 'every_sixteen_days': 'every_16_days', 'alle_sechzehn_tage': 'every_16_days', 'كل_ستين_يوم': 'every_60_days', 'every_sixty_days': 'every_60_days', 'alle_sechzig_tage': 'every_60_days', 'بيع_مذكرات': 'income', 'notes_sales': 'income', 'skriptverkauf': 'income', 'side_income': 'income', 'دخل_جانبي': 'income', 'صيانة_لابتوب': 'expense', 'صيانه_لابتوب': 'expense', 'laptop_repair': 'expense', 'laptopreparatur': 'expense', 'مصاريف_أكل': 'expense', 'مصاريف_اكل': 'expense', /* R56 lessons */ 'amount_received_in_full': 'paid', 'تم_استلام_المبلغ_كاملا': 'paid', 'received_the_money': 'paid', 'وصلني_المبلغ': 'paid', 'payment_confirmed': 'paid', 'تم_تأكيد_الدفع': 'paid', 'zahlung_bestätigt': 'paid', 'payment_not_yet_received': 'not_paid', 'لسه_الفلوس_ما_وصلتش': 'not_paid', 'still_waiting_for_payment': 'not_paid', 'مستني_الدفع': 'not_paid', 'amount_still_pending': 'not_paid', 'المبلغ_لسه_معلق': 'not_paid', 'paid_a_third': 'partial', 'دفعت_التلت': 'partial', 'paid_one_third': 'partial', 'fifty_percent_paid': 'partial', 'fünfzig_prozent_bezahlt': 'partial', 'دفعت_شوية_منها': 'partial', 'دفعت_شويه_منها': 'partial', 'paid_a_little_of_it': 'partial', 'showed_up_for_class': 'present', 'حضرت_الحصة_كلها': 'present', 'حضرت_الحصه_كلها': 'present', 'كانت_موجودة_في_الحصة': 'present', 'كانت_موجوده_في_الحصه': 'present', 'attended_fully': 'present', 'غابت_عن_الحصة': 'absent', 'غابت_عن_الحصه': 'absent', 'war_abwesend': 'absent', 'ما_جتش_الحصة': 'absent', 'ما_جتش_الحصه': 'absent', 'skipped_the_lesson': 'absent', 'telegram_lesson': 'online', 'حصة_تيليجرام': 'online', 'حصه_تيليجرام': 'online', 'per_telegram': 'online', 'teams_lesson': 'online', 'حصة_تيمز': 'online', 'حصه_تيمز': 'online', 'google_meet_lesson': 'online', 'حصة_وجها_لوجه': 'offline', 'حصه_وجها_لوجه': 'offline', 'vor_ort_unterricht': 'offline', 'lesson_dropped': 'cancelled', 'اتلغت_حصة_النهاردة': 'cancelled', 'اتلغت_حصه_النهارده': 'cancelled', 'unterricht_abgesagt': 'cancelled', 'الحصة_اتكنسلت': 'cancelled', 'الحصه_اتكنسلت': 'cancelled', 'من_غير_مقابل': 'exempted', 'بدون_رسوم': 'exempted', 'مجانا_بالكامل': 'exempted', 'كل_تلاتاشر_يوم': 'every_13_days', 'every_thirteen_days': 'every_13_days', 'alle_dreizehn_tage': 'every_13_days', 'كل_تلاتاشر_شهر': 'every_13_months', 'every_thirteen_months': 'every_13_months', 'alle_dreizehn_monate': 'every_13_months', 'كل_خمستاشر_يوم': 'every_15_days', 'every_fifteen_days': 'every_15_days', 'alle_fünfzehn_tage': 'every_15_days', 'كل_خمسين_يوم': 'every_50_days', 'every_fifty_days': 'every_50_days', 'alle_fünfzig_tage': 'every_50_days', 'extra_income': 'income', 'بيع_كتب': 'income', 'book_sales': 'income', 'buchverkauf': 'income', 'household_expenses': 'expense', 'haushaltskosten': 'expense', 'تصليح_موبايل': 'expense', 'phone_repair': 'expense', 'handyreparatur': 'expense', /* R55 lessons */ 'zahlung_erledigt': 'paid', 'دفعته_خلاص': 'paid', 'paid_successfully': 'paid', 'erfolgreich_bezahlt': 'paid', 'betrag_eingezahlt': 'paid', 'cash_deposited': 'paid', 'أودعت_المبلغ': 'paid', 'اودعت_المبلغ': 'paid', 'balance_still_due': 'not_paid', 'عليها_مبلغ_لسه': 'not_paid', 'outstanding_balance': 'not_paid', 'لسه_ما_خلصش_الحساب': 'not_paid', 'rechnung_noch_offen': 'not_paid', 'المديونيه_لسه_قائمه': 'not_paid', 'المديونية_لسه_قائمة': 'not_paid', 'paid_two_thirds': 'partial', 'zwei_drittel_bezahlt': 'partial', 'دفعت_الربع': 'partial', 'quarter_paid': 'partial', 'ein_viertel_bezahlt': 'partial', 'دفعت_معظمها': 'partial', 'most_of_it_paid': 'partial', 'entered_the_lesson': 'present', 'war_im_unterricht': 'present', 'حضرت_الدرس': 'present', 'attended_the_class': 'present', 'am_unterricht_teilgenommen': 'present', 'nicht_teilgenommen': 'absent', 'ما_حضرتش_الدرس': 'absent', 'missed_the_lesson': 'absent', 'stunde_verpasst': 'absent', 'whatsapp_call_lesson': 'online', 'discord_lesson': 'online', 'حصه_ديسكورد': 'online', 'حصة_ديسكورد': 'online', 'meet_unterricht': 'online', 'حصه_واتساب': 'online', 'حصة_واتساب': 'online', 'per_whatsapp': 'online', 'الحصه_مش_هتتعمل': 'cancelled', 'الحصة_مش_هتتعمل': 'cancelled', 'lesson_will_not_take_place': 'cancelled', 'stunde_entfällt': 'cancelled', 'الدرس_مش_هيتعمل': 'cancelled', 'no_lesson_this_week': 'cancelled', 'مفيش_درس_الأسبوع_ده': 'cancelled', 'أول_حصه_مجانا': 'exempted', 'أول_حصة_مجانا': 'exempted', 'first_lesson_free': 'exempted', 'erste_stunde_gratis': 'exempted', 'حصه_تعارف_مجانيه': 'exempted', 'حصة_تعارف_مجانية': 'exempted', 'intro_lesson_free': 'exempted', 'كل_حداشر_يوم': 'every_11_days', 'every_eleven_days': 'every_11_days', 'alle_elf_tage': 'every_11_days', 'كل_حداشر_شهر': 'every_11_months', 'every_eleven_months': 'every_11_months', 'alle_elf_monate': 'every_11_months', 'كل_اتناشر_شهر': 'every_12_months', 'every_twelve_months': 'every_12_months', 'alle_zwölf_monate': 'every_12_months', 'كل_أربعين_يوم': 'every_40_days', 'كل_اربعين_يوم': 'every_40_days', 'every_forty_days': 'every_40_days', 'alle_vierzig_tage': 'every_40_days', 'هديه_ماليه': 'income', 'هدية_مالية': 'income', 'cash_gift': 'income', 'geldgeschenk': 'income', 'مكافأه_ماليه': 'income', 'مكافأة_مالية': 'income', 'اشتراك_جيم': 'expense', 'gym_membership': 'expense', 'مصاريف_عربيه': 'expense', 'مصاريف_عربية': 'expense', 'car_expenses': 'expense', 'autokosten': 'expense', /* R54 lessons */ 'مدفوع': 'paid', 'معلق': 'pending', 'جزئي': 'partial', 'معفي': 'exempted', 'معفى': 'exempted', 'إعفاء': 'exemption', 'غير مدفوع': 'not_paid', 'مكتملة': 'completed', 'مكتمل': 'completed', 'ملغاة': 'cancelled', 'ملغية': 'cancelled', 'مجدولة': 'scheduled', 'جارية': 'in_progress', 'حاضر': 'present', 'غائب': 'absent', 'متأخر': 'late', 'أونلاين': 'online', 'اونلاين': 'online', 'حضوري': 'offline', 'محذوف': 'deleted', 'مؤرشف': 'archived', 'مصروف': 'expense', 'مصروفات': 'expense', 'دخل': 'income', 'تحويل': 'transfer', 'نقدي': 'cash', 'كاش': 'cash', 'بنك': 'bank', 'محفظة': 'wallet', 'استثمار': 'investment', 'شهري': 'monthly', 'أسبوعي': 'weekly', 'سنوي': 'yearly', 'يومي': 'daily', 'باقة': 'package', 'بالحصة': 'per_lesson', 'مدفوعة': 'paid', 'تم_الدفع': 'paid', 'غير_مدفوع': 'not_paid', 'معفية': 'exempted', 'اعفاء': 'exemption', 'جزئيا': 'partial', 'قيد_الانتظار': 'pending', 'مقدم': 'advance_payment', 'تمت': 'completed', 'ملغي': 'cancelled', 'مجدول': 'scheduled', 'قيد_التنفيذ': 'in_progress', 'جاري': 'in_progress', 'حاضرة': 'present', 'غائبة': 'absent', 'متأخرة': 'late', 'حضور': 'present', 'غياب': 'absent', 'نشط': 'active', 'نشطة': 'active', 'بدون': 'none', canceled: 'cancelled', 'مدفوعه': 'paid', 'المدفوع': 'paid', 'paid_off': 'paid', 'معفاه': 'exempted', 'المعفي': 'exempted', 'waived': 'exempted', 'unpaid': 'not_paid', 'غير_مدفوعة': 'not_paid', 'غير_مدفوعه': 'not_paid', 'لم_يدفع': 'not_paid', 'جزئياً': 'partial', 'جزئيه': 'partial', 'ملغاه': 'cancelled', 'الملغاة': 'cancelled', 'اتلغت': 'cancelled', 'مكتمله': 'completed', 'انتهت': 'completed', 'منتهية': 'completed', 'خلصت': 'completed', 'finished': 'completed', 'غايب': 'absent', 'غايبة': 'absent', 'الغائب': 'absent', 'متاخر': 'late', 'متاخرة': 'late', 'حاضره': 'present', 'حضوريه': 'offline', 'وجها_لوجه': 'offline', 'in_person': 'offline', 'onsite': 'offline', 'face_to_face': 'offline', 'حضور_شخصي': 'offline', 'عن_بعد': 'online', 'remote': 'online', 'virtual': 'online', 'نعم': 'yes', 'لا': 'no', 'ايوه': 'yes', 'أيوه': 'yes', 'مجدوله': 'scheduled', 'جاريه': 'in_progress', 'نشطه': 'active', 'مؤرشفه': 'archived', 'محذوفه': 'deleted', 'مسددة': 'paid', 'مسدد': 'paid', 'مسدده': 'paid', 'المسددة': 'paid', 'المسدد': 'paid', 'خالصة': 'paid', 'خالص': 'paid', 'خالصه': 'paid', 'سدد': 'paid', 'تم_السداد': 'paid', settled: 'paid', cleared: 'paid', paid_in_full: 'paid', 'غير_مسددة': 'not_paid', 'غير_مسدد': 'not_paid', 'غير_مسدده': 'not_paid', 'مش_مسدد': 'not_paid', unsettled: 'not_paid', 'مجاناً': 'exempted', 'مجانا': 'exempted', 'مجاني': 'exempted', 'مجانية': 'exempted', 'مجانيه': 'exempted', 'بدون_مقابل': 'exempted', 'بلا_مقابل': 'exempted', free: 'exempted', complimentary: 'exempted', 'معفاة': 'exempted', 'بعذر': 'absent', 'معذور': 'absent', 'معذورة': 'absent', 'معذوره': 'absent', 'غياب_بعذر': 'absent', 'غائب_بعذر': 'absent', 'غائبة_بعذر': 'absent', 'غايب_بعذر': 'absent', 'بدون_عذر': 'absent', 'غير_معذور': 'absent', excused: 'absent', unexcused: 'absent', 'اعتذر': 'absent', 'اعتذار': 'absent', 'مكالمة': 'online', 'مكالمه': 'online', 'فيديو': 'online', 'مكالمة_فيديو': 'online', 'زوم': 'online', zoom: 'online', video: 'online', video_call: 'online', 'حضورية': 'offline', 'جزئية': 'partial', 'مؤرشفة': 'archived', 'محذوفة': 'deleted', 'إلغاء': 'cancelled', 'الغاء': 'cancelled', 'ألغيت': 'cancelled', 'الغيت': 'cancelled', 'منجزة': 'completed', 'منجزه': 'completed', 'أنجزت': 'completed', 'انجزت': 'completed', 'دفعها': 'paid', 'دفعت': 'paid', 'مدفوعاً': 'paid', 'مدفوعا': 'paid', 'سددت': 'paid', 'سددها': 'paid', 'paid_up': 'paid', 'لم_يتم_الدفع': 'not_paid', 'بانتظار_الدفع': 'not_paid', 'مستحق': 'not_paid', 'مستحقة': 'not_paid', 'مستحقه': 'not_paid', 'آجل': 'not_paid', 'اجل': 'not_paid', 'بالآجل': 'not_paid', 'نصف_مدفوع': 'partial', 'مدفوع_جزئياً': 'partial', 'مدفوع_جزئيا': 'partial', 'دفع_جزئي': 'partial', 'half_paid': 'partial', 'partly_paid': 'partial', 'عربون': 'advance_payment', 'دفعة_مقدمة': 'advance_payment', 'دفعه_مقدمه': 'advance_payment', 'مقدماً': 'advance_payment', 'مقدما': 'advance_payment', 'deposit': 'advance_payment', 'حضر': 'present', 'حضرت': 'present', 'موجود': 'present', 'موجودة': 'present', 'موجوده': 'present', 'غاب': 'absent', 'غابت': 'absent', 'لم_يحضر': 'absent', 'لم_تحضر': 'absent', 'غير_حاضر': 'absent', 'مش_حاضر': 'absent', 'ما_حضرش': 'absent', 'محضرش': 'absent', 'no_show': 'absent', 'تأخر': 'late', 'تاخر': 'late', 'تأخرت': 'late', 'وصل_متأخر': 'late', 'حاضر_متأخر': 'late', 'اون_لاين': 'online', 'أون_لاين': 'online', 'إنترنت': 'online', 'انترنت': 'online', 'internet': 'online', 'بالزوم': 'online', 'google_meet': 'online', 'جوجل_ميت': 'online', 'وجهاً_لوجه': 'offline', 'بالحضور': 'offline', 'شخصياً': 'offline', 'شخصيا': 'offline', 'حضور_فعلي': 'offline', 'اكتملت': 'completed', 'اكتمل': 'completed', 'تمت_الحصة': 'completed', 'خلصت_الحصة': 'completed', 'done': 'completed', 'ended': 'completed', 'تم_الإلغاء': 'cancelled', 'تم_الالغاء': 'cancelled', 'ألغيت_الحصة': 'cancelled', 'الغيت_الحصة': 'cancelled', 'اتحذفت': 'deleted', 'انحذفت': 'deleted', 'حذفت': 'deleted', 'أرشفت': 'archived', 'ارشفت': 'archived', 'في_الأرشيف': 'archived', 'قادمة': 'scheduled', 'قادمه': 'scheduled', 'مقررة': 'scheduled', 'مقرره': 'scheduled', 'upcoming': 'scheduled', 'قيد_التحصيل': 'pending', 'بانتظار': 'pending', 'بدأت': 'in_progress', 'بدات': 'in_progress', 'شغالة': 'in_progress', 'شغاله': 'in_progress', 'started': 'in_progress', 'ongoing': 'in_progress', 'كل_حصة': 'per_lesson', 'بالجلسة': 'per_lesson', 'شهرياً': 'monthly', 'شهريا': 'monthly', 'أسبوعياً': 'weekly', 'اسبوعيا': 'weekly', 'سنوياً': 'yearly', 'يومياً': 'daily', 'تم_التحصيل': 'paid', 'محصلة': 'paid', 'محصل': 'paid', 'قبضت': 'paid', 'تم_القبض': 'paid', 'مدفوع_بالكامل': 'paid', 'دفع_بالكامل': 'paid', 'سدد_بالكامل': 'paid', 'تم_استلام_المبلغ': 'paid', 'المدفوعة': 'paid', 'fully_paid': 'paid', 'payment_received': 'paid', 'prepaid': 'paid', 'مدفوع_مقدماً': 'paid', 'مش_دافع': 'not_paid', 'ما_دفعش': 'not_paid', 'مادفعش': 'not_paid', 'لم_يسدد': 'not_paid', 'ما_سددش': 'not_paid', 'مديون': 'not_paid', 'مديونة': 'not_paid', 'عليه_فلوس': 'not_paid', 'مش_مدفوعة': 'not_paid', 'متأخر_في_الدفع': 'not_paid', 'outstanding': 'not_paid', 'overdue': 'not_paid', 'معفيه': 'exempted', 'إعفاء_كامل': 'exempted', 'اعفاء_كامل': 'exempted', 'خصم_كامل': 'exempted', 'free_of_charge': 'exempted', 'no_charge': 'exempted', 'بدون_فلوس': 'exempted', 'من_غير_فلوس': 'exempted', 'على_حسابي': 'exempted', 'دفع_جزء': 'partial', 'جزء_مدفوع': 'partial', 'دفعة_جزئية': 'partial', 'سدد_جزء': 'partial', 'نص_المبلغ': 'partial', 'part_paid': 'partial', 'partially': 'partial', 'دفعة_أولى': 'advance_payment', 'دفعة_اولى': 'advance_payment', 'قسط_مقدم': 'advance_payment', 'مقدم_الحجز': 'advance_payment', 'رصيد_مقدم': 'advance_payment', 'تحت_الحساب': 'advance_payment', 'advance': 'advance_payment', 'دخل_الحصة': 'present', 'دخلت': 'present', 'انضم': 'present', 'انضمت': 'present', 'حضر_الحصة': 'present', 'joined': 'present', 'attended': 'present', 'ماجاش': 'absent', 'ما_جاش': 'absent', 'مجاش': 'absent', 'ما_حضرتش': 'absent', 'تغيب': 'absent', 'تغيبت': 'absent', 'متغيب': 'absent', 'متغيبة': 'absent', 'فاتته_الحصة': 'absent', 'فاتتها_الحصة': 'absent', 'مريض': 'absent', 'مريضة': 'absent', 'عيان': 'absent', 'عيانة': 'absent', 'sick': 'absent', 'جه_متأخر': 'late', 'جت_متأخرة': 'late', 'دخل_متأخر': 'late', 'دخلت_متأخرة': 'late', 'arrived_late': 'late', 'على_الزوم': 'online', 'عن_طريق_الزوم': 'online', 'عبر_الإنترنت': 'online', 'teams': 'online', 'microsoft_teams': 'online', 'تيمز': 'online', 'skype': 'online', 'سكايب': 'online', 'مكالمة_صوتية': 'online', 'هاتفي': 'online', 'في_السنتر': 'offline', 'بالسنتر': 'offline', 'سنتر': 'offline', 'حضور_في_السنتر': 'offline', 'in_centre': 'offline', 'لغيت': 'cancelled', 'لغيتها': 'cancelled', 'ألغيتها': 'cancelled', 'اتكنسلت': 'cancelled', 'كنسلت': 'cancelled', 'ملغيه': 'cancelled', 'الملغية': 'cancelled', 'تم_إلغاؤها': 'cancelled', 'تم_الغاؤها': 'cancelled', 'اتلغت_الحصة': 'cancelled', 'خلصنا': 'completed', 'خلصنا_الحصة': 'completed', 'الحصة_خلصت': 'completed', 'منتهيه': 'completed', 'المنتهية': 'completed', 'taught': 'completed', 'محجوزة': 'scheduled', 'محددة': 'scheduled', 'مخططة': 'scheduled', 'booked': 'scheduled', 'planned': 'scheduled', 'بدأنا': 'in_progress', 'شغالين': 'in_progress', 'في_الحصة': 'in_progress', 'live': 'in_progress', 'إيرادات': 'income', 'مدخول': 'income', 'مقبوضات': 'income', 'إيداع': 'income', 'ايداع': 'income', 'راتب': 'income', 'مرتب': 'income', 'نفقات': 'expense', 'سحب': 'expense', 'withdrawal': 'expense', 'حوالة': 'transfer', 'تحويل_بنكي': 'transfer', 'ربع_سنوي': 'quarterly', 'نصف_سنوي': 'semiannual', 'half_yearly': 'semiannual', 'كل_أسبوعين': 'biweekly', 'كل_اسبوعين': 'biweekly', 'كل_شهرين': 'every_2_months', 'مرتين_شهريا': 'semimonthly', 'مرتين_في_الشهر': 'semimonthly', 'twice_monthly': 'semimonthly', 'المسدده': 'paid', 'الملغاه': 'cancelled', 'غائبه': 'absent', 'متأخره': 'late', 'مكالمه_فيديو': 'online', 'غائبه_بعذر': 'absent', 'تمت_الحصه': 'completed', 'خلصت_الحصه': 'completed', 'ألغيت_الحصه': 'cancelled', 'الغيت_الحصه': 'cancelled', 'كل_حصه': 'per_lesson', 'بالجلسه': 'per_lesson', 'باقه': 'package', 'محفظه': 'wallet', 'تسويه': 'adjustment', 'أسبوعيا': 'weekly', 'سنويا': 'yearly', 'يوميا': 'daily', 'محصله': 'paid', 'المدفوعه': 'paid', 'مدفوع_مقدما': 'paid', 'مديونه': 'not_paid', 'مش_مدفوعه': 'not_paid', 'علي_حسابي': 'exempted', 'دفعه_جزئيه': 'partial', 'دفعه_أولي': 'advance_payment', 'دفعه_اولي': 'advance_payment', 'دخل_الحصه': 'present', 'حضر_الحصه': 'present', 'متغيبه': 'absent', 'فاتته_الحصه': 'absent', 'فاتتها_الحصه': 'absent', 'مريضه': 'absent', 'عيانه': 'absent', 'جت_متأخره': 'late', 'دخلت_متأخره': 'late', 'علي_الزوم': 'online', 'مكالمه_صوتيه': 'online', 'الملغيه': 'cancelled', 'اتلغت_الحصه': 'cancelled', 'خلصنا_الحصه': 'completed', 'الحصه_خلصت': 'completed', 'المنتهيه': 'completed', 'محجوزه': 'scheduled', 'محدده': 'scheduled', 'مخططه': 'scheduled', 'في_الحصه': 'in_progress', 'حواله': 'transfer', 'بالحصه': 'per_lesson', 'غايبه': 'absent', 'متاخره': 'late', 'bezahlt': 'paid', 'vorausbezahlt': 'paid', 'unbezahlt': 'not_paid', 'nicht_bezahlt': 'not_paid', 'offen': 'not_paid', 'fällig': 'not_paid', 'faellig': 'not_paid', 'befreit': 'exempted', 'kostenlos': 'exempted', 'gratis': 'exempted', 'teilzahlung': 'partial', 'teilweise_bezahlt': 'partial', 'anzahlung': 'advance_payment', 'abgesagt': 'cancelled', 'ausgefallen': 'cancelled', 'stattgefunden': 'completed', 'abgeschlossen': 'completed', 'geplant': 'scheduled', 'anwesend': 'present', 'abwesend': 'absent', 'krank': 'absent', 'entschuldigt': 'absent', 'verspätet': 'late', 'präsenz': 'offline', 'praesenz': 'offline', 'المكتمله': 'completed', 'الحاضر': 'present', 'الحاضره': 'present', 'الغائبه': 'absent', 'المتأخر': 'late', 'المعلق': 'pending', 'المؤرشف': 'archived', 'المحذوف': 'deleted', 'النشط': 'active', 'المجدوله': 'scheduled', 'الجاريه': 'in_progress', 'الجزئي': 'partial', 'مدفوعين': 'paid', 'مسددين': 'paid', 'حاضرين': 'present', 'غائبين': 'absent', 'مكتملين': 'completed', 'ملغيين': 'cancelled', 'معفيين': 'exempted', 'متأخرين': 'late', 'استلمت': 'paid', 'وصلني': 'paid', 'تم_الاستلام': 'paid', 'وصل_المبلغ': 'paid', 'دفع_كامل': 'paid', 'سداد_كامل': 'paid', 'تم_الدفع_بنجاح': 'paid', 'خدت_الفلوس': 'paid', 'لسه_ما_دفعش': 'not_paid', 'لسا_مدفعش': 'not_paid', 'باقي_عليه': 'not_paid', 'عليه_مبلغ': 'not_paid', 'دفع_النص': 'partial', 'دفعت_النص': 'partial', 'دفع_نصف_المبلغ': 'partial', 'مجامله': 'exempted', 'إيراد': 'income', 'ايراد': 'income', 'أرباح': 'income', 'ارباح': 'income', 'einnahmen': 'income', 'einnahme': 'income', 'مصاريف': 'expense', 'خساره': 'expense', 'ausgaben': 'expense', 'ausgabe': 'expense', 'überweisung': 'transfer', 'ueberweisung': 'transfer', 'bar': 'cash', 'كل_شهر': 'monthly', 'كل_أسبوع': 'weekly', 'كل_اسبوع': 'weekly', 'كل_يوم': 'daily', 'كل_سنه': 'yearly', 'نصف_شهري': 'semimonthly', 'fortnightly': 'biweekly', 'every_two_weeks': 'biweekly', 'täglich': 'daily', 'wöchentlich': 'weekly', 'monatlich': 'monthly', 'jährlich': 'yearly', 'vierteljährlich': 'quarterly', 'halbjährlich': 'semiannual', 'مؤجله': 'scheduled', 'مؤجل': 'scheduled', 'المؤجله': 'scheduled', 'اتأجلت': 'scheduled', 'تأجيل': 'scheduled', postponed: 'scheduled', rescheduled: 'scheduled', deferred: 'scheduled', verschoben: 'scheduled', verlegt: 'scheduled', held: 'completed', conducted: 'completed', delivered: 'completed', gehalten: 'completed', 'durchgeführt': 'completed', paid_in_cash: 'paid', cash_paid: 'paid', received: 'paid', collected: 'paid', settled_up: 'paid', erhalten: 'paid', eingegangen: 'paid', partially_paid: 'partial', comped: 'exempted', in_arrears: 'not_paid', balance_due: 'not_paid', amount_due: 'not_paid', 'überfällig': 'not_paid', ueberfaellig: 'not_paid', ausstehend: 'not_paid', payment_pending: 'pending', tardy: 'late', on_time: 'present', 'pünktlich': 'present', puenktlich: 'present', absentee: 'absent', unentschuldigt: 'absent', fehlend: 'absent', distance_learning: 'online', e_learning: 'online', webinar: 'online', on_campus: 'offline', at_center: 'offline', at_centre: 'offline', classroom: 'offline', 'في_الفصل': 'offline', 'بالمدرسه': 'offline', salary: 'income', bonus: 'income', 'مكافأه': 'income', 'استرداد': 'income', rent: 'expense', 'إيجار': 'expense', 'ايجار': 'expense', 'فواتير': 'expense', 'مواصلات': 'expense', every_month: 'monthly', every_week: 'weekly', every_day: 'daily', every_year: 'yearly', alle_zwei_wochen: 'biweekly', zweimal_monatlich: 'semimonthly', '14_tägig': 'biweekly', 'كل_يومين': 'every_2_days', 'مرتين_في_الأسبوع': 'twice_weekly', 'مرتين_في_الاسبوع': 'twice_weekly', 'مرتين_أسبوعيا': 'twice_weekly', 'مرتين_اسبوعيا': 'twice_weekly', twice_a_week: 'twice_weekly', cancelled_by_student: 'cancelled', cancelled_by_teacher: 'cancelled', cancelled_by_parent: 'cancelled', canceled_by_student: 'cancelled', canceled_by_teacher: 'cancelled', canceled_by_parent: 'cancelled', in_session: 'in_progress', left_early: 'present', 'مشي_بدري': 'present', 'حضر_نص_الحصه': 'present', partial_attendance: 'present', refunded: 'not_paid', void: 'not_paid', voided: 'not_paid', 'تم_الاسترداد': 'not_paid', charged: 'not_paid', invoiced: 'not_paid', billed: 'not_paid', to_be_paid: 'not_paid', yet_to_pay: 'not_paid', pay_later: 'not_paid', 'لسه_هيدفع': 'not_paid', 'هيدفع_بعدين': 'not_paid', waived_fee: 'exempted', fee_waived: 'exempted', on_hold: 'pending', paused: 'pending', frozen: 'pending', 'معلقه': 'pending', 'موقوفه': 'pending', 'مجمده': 'pending', every_2_weeks: 'biweekly', every_other_week: 'biweekly', alle_2_wochen: 'biweekly', every_fortnight: 'biweekly', every_other_month: 'every_2_months', semi_annual: 'semiannual', 'كل_نصف_سنه': 'semiannual', 'كل_ربع_سنه': 'quarterly', jeden_monat: 'monthly', jede_woche: 'weekly', jeden_tag: 'daily', jedes_jahr: 'yearly', '3_times_a_week': 'thrice_weekly', three_times_a_week: 'thrice_weekly', 'ثلاث_مرات_أسبوعيا': 'thrice_weekly', 'ثلاث_مرات_اسبوعيا': 'thrice_weekly', 'كل_٣_أيام': 'every_3_days', 'كل_3_أيام': 'every_3_days', 'كل_٣_ايام': 'every_3_days', 'كل_3_ايام': 'every_3_days', 'كل_ثلاثه_أيام': 'every_3_days', 'كل_ثلاثه_ايام': 'every_3_days', gift: 'income', 'هديه': 'income', commission: 'income', 'عموله': 'income', taxes: 'expense', 'ضرائب': 'expense', insurance: 'expense', 'تأمين': 'expense', subscription: 'expense', 'اشتراك': 'expense', utilities: 'expense', 'مرافق': 'expense', 'كهرباء': 'expense', food: 'expense', 'طعام': 'expense', health: 'expense', 'علاج': 'expense', shopping: 'expense', 'تسوق': 'expense', travel: 'expense', 'سفر': 'expense', fees: 'expense', 'رسوم': 'expense', penalty: 'expense', 'غرامه': 'expense', donation: 'expense', 'تبرع': 'expense', fully_settled: 'paid', all_paid: 'paid', payment_complete: 'paid', payment_completed: 'paid', balance_cleared: 'paid', zero_balance: 'paid', no_balance_due: 'paid', nothing_due: 'paid', 'تمت_التسويه': 'paid', 'اتسددت': 'paid', 'اتسدد': 'paid', 'خلص_اللي_عليه': 'paid', 'خلصت_اللي_عليها': 'paid', 'مفيش_عليه_حاجه': 'paid', 'مفيش_عليها_حاجه': 'paid', overpaid: 'paid', 'دفع_زياده': 'paid', 'دفعت_زياده': 'paid', awaiting_payment: 'not_paid', pending_payment: 'not_paid', due_now: 'not_paid', will_pay: 'not_paid', promised_to_pay: 'not_paid', 'وعد_يدفع': 'not_paid', 'وعدت_تدفع': 'not_paid', 'لسه_عليه': 'not_paid', 'لسه_عليها': 'not_paid', 'متبقي_عليه': 'not_paid', 'متبقي_عليها': 'not_paid', refunded_to_parent: 'not_paid', partly_settled: 'partial', 'دفع_جزء_من_المبلغ': 'partial', 'دفعت_جزء_من_المبلغ': 'partial', 'سدد_نصها': 'partial', 'سددت_نصها': 'partial', partially_refunded: 'partial', scholarship: 'exempted', 'منحه': 'exempted', 'منحه_كامله': 'exempted', on_the_house: 'exempted', 'ضيافه': 'exempted', courtesy: 'exempted', called_off: 'cancelled', no_lesson: 'cancelled', 'مفيش_حصه': 'cancelled', 'ما_فيش_حصه': 'cancelled', lesson_done: 'completed', wrapped_up: 'completed', 'تمت_الحصه_بنجاح': 'completed', to_be_held: 'scheduled', 'لسه_هتتاخد': 'scheduled', 'لسه_هيتاخد': 'scheduled', came_late: 'late', 'وصلت_متأخره': 'late', 'وصلت_متاخره': 'late', excused_absence: 'absent', 'غياب_مبرر': 'absent', 'من_البيت': 'online', in_the_classroom: 'offline', cashback: 'income', groceries: 'expense', transportation: 'expense', medical: 'expense', education: 'expense', clothing: 'expense', entertainment: 'expense', charity: 'expense', loan_repayment: 'expense', 'زكاه': 'expense', 'صدقه': 'expense', 'بقاله': 'expense', 'أدويه': 'expense', 'ادويه': 'expense', 'ملابس': 'expense', 'ترفيه': 'expense', 'قسط': 'expense', 'مصاريف_مدرسه': 'expense', twice_a_month: 'semimonthly', once_a_week: 'weekly', once_a_month: 'monthly', 'مره_في_الأسبوع': 'weekly', 'مره_في_الاسبوع': 'weekly', 'مره_في_الشهر': 'monthly', einmal_pro_woche: 'weekly', einmal_im_monat: 'monthly', zweimal_im_monat: 'semimonthly', every_quarter: 'quarterly', twice_a_year: 'semiannual', 'مرتين_في_السنه': 'semiannual', 'تم_الدفع_بالكامل': 'paid', beglichen: 'paid', ausgeglichen: 'paid', unpaid_balance: 'not_paid', still_owes: 'not_paid', 'لسه_مدفعش': 'not_paid', noch_offen: 'not_paid', paid_half: 'partial', 'دفع_النصف': 'partial', 'fällt_aus': 'cancelled', faellt_aus: 'cancelled', fertig: 'completed', 'الجايه': 'scheduled', bevorstehend: 'scheduled', arrived_on_time: 'present', 'حضر_في_معاده': 'present', via_zoom: 'online', per_zoom: 'online', 'علي_زووم': 'online', vor_ort: 'offline', alle_zwei_monate: 'every_2_months', semi_monthly: 'semimonthly', once_a_year: 'yearly', einmal_pro_jahr: 'yearly', '4_times_a_month': 'four_times_monthly', four_times_a_month: 'four_times_monthly', 'أربع_مرات_في_الشهر': 'four_times_monthly', 'اربع_مرات_في_الشهر': 'four_times_monthly', interest: 'income', 'فوائد': 'income', dividend: 'income', pension: 'income', 'معاش': 'income', mortgage: 'expense', 'بنزين': 'expense', fuel: 'expense', parking: 'expense', 'صيانه': 'expense', maintenance: 'expense', 'حضانه': 'expense', childcare: 'expense', 'فاتوره': 'expense', bill: 'expense', 'كهربا': 'expense', 'مياه': 'expense', 'غاز': 'expense', 'تم_تحويل_المبلغ': 'paid', 'حول_المبلغ': 'paid', 'المبلغ_وصل': 'paid', 'استلمت_المبلغ': 'paid', cash_received: 'paid', money_received: 'paid', transfer_received: 'paid', 'لم_يتم_السداد': 'not_paid', payment_outstanding: 'not_paid', balance_outstanding: 'not_paid', still_to_pay: 'not_paid', offener_betrag: 'not_paid', noch_zu_zahlen: 'not_paid', 'غير_مسدد_بعد': 'not_paid', 'دفع_جزء_وباقي_جزء': 'partial', partial_payment_made: 'partial', paid_part: 'partial', 'معفي_من_الدفع': 'exempted', 'لا_يوجد_مبلغ_مستحق': 'exempted', no_fee: 'exempted', fee_exempt: 'exempted', 'gebührenfrei': 'exempted', 'الحصه_اتلغت': 'cancelled', lesson_cancelled: 'cancelled', session_cancelled: 'cancelled', wurde_abgesagt: 'cancelled', findet_nicht_statt: 'cancelled', lesson_finished: 'completed', session_completed: 'completed', 'انتهت_الحصه': 'completed', 'الحصه_انتهت': 'completed', lesson_scheduled: 'scheduled', 'الحصه_الجايه': 'scheduled', steht_an: 'scheduled', was_present: 'present', 'كان_حاضر': 'present', 'حضرت_الحصه': 'present', 'تأخرت_عن_الحصه': 'late', late_arrival: 'late', 'kam_zu_spät': 'late', 'كان_غائب': 'absent', 'لم_يحضر_الحصه': 'absent', was_absent: 'absent', nicht_erschienen: 'absent', online_via_zoom: 'online', zoom_lesson: 'online', 'حصه_أونلاين': 'online', per_video: 'online', 'über_zoom': 'online', via_meet: 'online', 'حصه_حضوريه': 'offline', in_person_lesson: 'offline', offline_lesson: 'offline', im_klassenzimmer: 'offline', 'في_المدرسه': 'offline', every_other_day: 'every_2_days', alle_zwei_tage: 'every_2_days', every_two_months: 'every_2_months', '3_times_a_month': 'three_times_monthly', three_times_a_month: 'three_times_monthly', every_half_year: 'semiannual', semi_annually: 'semiannual', alle_zwei_jahre: 'every_2_years', 'كل_سنتين': 'every_2_years', once_every_two_years: 'every_2_years', alle_drei_wochen: 'every_3_weeks', dreimal_pro_woche: 'thrice_weekly', every_six_months: 'every_6_months', 'عائد': 'income', rental_income: 'income', salary_payment: 'income', 'مرتب_شهري': 'income', supermarket: 'expense', 'سوبر_ماركت': 'expense', restaurant: 'expense', 'مطعم': 'expense', coffee: 'expense', 'قهوه': 'expense', taxi: 'expense', 'تاكسي': 'expense', pharmacy: 'expense', 'صيدليه': 'expense', doctor: 'expense', 'دكتور': 'expense', hospital: 'expense', 'مستشفي': 'expense', internet_bill: 'expense', 'اشتراك_إنترنت': 'expense', mobile_recharge: 'expense', 'شحن_موبايل': 'expense', books: 'expense', 'كتب': 'expense', printing: 'expense', 'طباعه': 'expense', car_repair: 'expense', 'تصليح_العربيه': 'expense', rent_payment: 'expense', 'دفع_الإيجار': 'expense', 'هدايا': 'expense', gifts: 'expense', 'تم_دفع_المبلغ': 'paid', 'دفع_المبلغ_كامل': 'paid', paid_the_amount: 'paid', payment_done: 'paid', 'تم_تحويل_الفلوس': 'paid', 'وصل_التحويل': 'paid', 'überwiesen': 'paid', zahlung_erhalten: 'paid', 'المبلغ_لم_يصل': 'not_paid', 'لسه_ما_وصلش': 'not_paid', not_received_yet: 'not_paid', zahlung_ausstehend: 'not_paid', rechnung_offen: 'not_paid', 'دفع_جزء_من_الفلوس': 'partial', 'جزء_اتدفع': 'partial', half_payment: 'partial', teilbetrag_bezahlt: 'partial', 'من_غير_ما_يدفع': 'exempted', kostenfrei: 'exempted', 'ohne_gebühr': 'exempted', fee_free: 'exempted', 'تم_إلغاء_الحصه': 'cancelled', lesson_was_cancelled: 'cancelled', 'stunde_fällt_aus': 'cancelled', 'الحصه_تمت': 'completed', lesson_over: 'completed', stunde_beendet: 'completed', 'الحصه_القادمه': 'scheduled', upcoming_lesson: 'scheduled', 'nächste_stunde': 'scheduled', 'حضر_في_الوقت': 'present', was_there: 'present', war_da: 'present', 'جاء_متأخر': 'late', 'verspätet_gekommen': 'late', 'ما_حضرش_الحصه': 'absent', did_not_attend: 'absent', nicht_da: 'absent', fehlte: 'absent', 'عن_طريق_الإنترنت': 'online', via_internet: 'online', online_lesson: 'online', im_online_unterricht: 'online', face_to_face_lesson: 'offline', 'حضور_في_المدرسه': 'offline', every_ten_days: 'every_10_days', alle_zehn_tage: 'every_10_days', 'كل_عشره_أيام': 'every_10_days', 'كل_عشره_ايام': 'every_10_days', 'alle_fünf_wochen': 'every_5_weeks', once_every_three_months: 'every_3_months', 'كل_ثلاثه_شهور': 'every_3_months', four_times_a_week: 'four_times_weekly', 'أربع_مرات_أسبوعيا': 'four_times_weekly', 'اربع_مرات_اسبوعيا': 'four_times_weekly', viermal_pro_woche: 'four_times_weekly', every_eighteen_months: 'every_18_months', alle_sechs_monate: 'every_6_months', freelance_income: 'income', 'دخل_إضافي': 'income', 'بيع': 'income', sales: 'income', bus_fare: 'expense', haircut: 'expense', 'حلاقه': 'expense', gym: 'expense', 'جيم': 'expense', petrol: 'expense', school_fees: 'expense', 'مصاريف_المدرسه': 'expense', water_bill: 'expense', 'فاتوره_المياه': 'expense', electricity: 'expense', 'سدد_المبلغ_بالكامل': 'paid', 'خلص_الحساب': 'paid', 'حسابه_خالص': 'paid', paid_the_full_amount: 'paid', fully_paid_up: 'paid', alles_bezahlt: 'paid', betrag_beglichen: 'paid', 'الفلوس_وصلت': 'paid', 'استلمت_الفلوس': 'paid', 'سدد_اللي_عليه': 'paid', 'دفع_اللي_عليه_كله': 'paid', 'ما_عليهوش_حاجه': 'paid', 'رصيده_صفر': 'paid', 'تمت_المحاسبه': 'paid', 'لسه_عليه_فلوس': 'not_paid', 'لسه_مديون': 'not_paid', 'في_ذمته': 'not_paid', outstanding_amount: 'not_paid', betrag_offen: 'not_paid', 'لم_يسدد_بعد': 'not_paid', 'ما_دفعش_لسه': 'not_paid', 'الفلوس_ما_وصلتش': 'not_paid', 'التحويل_ما_وصلش': 'not_paid', waiting_for_payment: 'not_paid', 'في_انتظار_التحويل': 'not_paid', 'سدد_نصف_المبلغ': 'partial', paid_half_the_amount: 'partial', paid_partly: 'partial', 'جزء_من_المبلغ_اتدفع': 'partial', 'دفع_العربون': 'advance_payment', deposit_paid: 'advance_payment', anzahlung_geleistet: 'advance_payment', 'مجاني_تماما': 'exempted', completely_free: 'exempted', lesson_cancelled_today: 'cancelled', stunde_abgesagt: 'cancelled', 'اتأجلت_الحصه': 'scheduled', 'تأجيل_الحصه': 'scheduled', lesson_postponed: 'scheduled', 'الحصه_اتأجلت_لبكره': 'scheduled', stunde_vorbei: 'completed', 'حصه_مجدوله': 'scheduled', 'معاد_الحصه_الجايه': 'scheduled', lesson_booked: 'scheduled', terminiert: 'scheduled', gebucht: 'scheduled', 'حصه_محجوزه': 'scheduled', present_today: 'present', 'تأخر_عن_الحصه': 'late', 'zu_spät': 'late', 'غاب_عن_الحصه': 'absent', absent_today: 'absent', 'مش_موجود': 'absent', remote_lesson: 'online', virtuell: 'online', 'علي_زوم': 'online', semiannually: 'semiannual', twice_yearly: 'semiannual', annually: 'yearly', 'ثلاث_مرات_شهريا': 'three_times_monthly', 'ثلاث_مرات_في_الشهر': 'three_times_monthly', dreimal_im_monat: 'three_times_monthly', rent_income: 'income', 'إيجار_وارد': 'income', 'ايجار_وارد': 'income', refund_received: 'income', 'هديه_وارده': 'income', transport: 'expense', uber: 'expense', 'أوبر': 'expense', medicine: 'expense', 'دواء': 'expense', 'طبيب': 'expense', clothes: 'expense', shoes: 'expense', 'حذاء': 'expense', 'فاتوره_النت': 'expense', phone_bill: 'expense', 'فاتوره_الموبايل': 'expense', stationery: 'expense', 'أدوات_مكتبيه': 'expense', zakat: 'expense', 'سداد_قرض': 'expense', tuition: 'expense', 'مصروفات_دراسيه': 'expense', 'خلصت_حسابها': 'paid', 'حسابها_خلص': 'paid', 'خلص_حسابه': 'paid', paid_in_full_today: 'paid', rechnung_bezahlt: 'paid', 'تم_إرسال_المبلغ': 'paid', 'وصلني_التحويل': 'paid', 'سددت_حسابها': 'paid', 'لسه_ما_سددش': 'not_paid', 'لسه_ما_سددتش': 'not_paid', 'مبلغ_مستحق': 'not_paid', 'الدفع_لم_يصل': 'not_paid', 'دفع_نص': 'partial', 'سددت_نص': 'partial', paid_a_portion: 'partial', 'الحصه_فاتت': 'completed', 'حاضر_النهارده': 'present', 'حاضره_النهارده': 'present', nicht_anwesend: 'absent', online_class: 'online', 'وجه_لوجه': 'offline', 'أسبوع_وأسبوع_لا': 'biweekly', 'كل_أسبوعين_مره': 'biweekly', zweimal_wöchentlich: 'twice_weekly', '٣_مرات_أسبوعيا': 'thrice_weekly', dreimal_wöchentlich: 'thrice_weekly', 'كل_ست_شهور': 'semiannual', 'راتب_وارد': 'income', gehalt: 'income', 'prämie': 'income', 'فوايد_بنك': 'income', zinsen: 'income', lebensmittel: 'expense', electricity_bill: 'expense', 'فاتوره_الكهربا': 'expense', stromrechnung: 'expense', 'فاتوره_الميه': 'expense', wasserrechnung: 'expense', miete: 'expense', benzin: 'expense', doctor_visit: 'expense', arzt: 'expense', apotheke: 'expense', schulgeld: 'expense', tax: 'expense', 'ضرايب': 'expense', steuer: 'expense', versicherung: 'expense', spende: 'expense', repair: 'expense', 'تصليح': 'expense', reparatur: 'expense', friseur: 'expense', 'حولت_الفلوس': 'paid', 'دفعت_كله': 'paid', 'خلاص_دفعت': 'paid', bezahlt_worden: 'paid', geld_erhalten: 'paid', all_paid_up: 'paid', 'أنهت_الدفع': 'paid', 'انهت_الدفع': 'paid', 'لسه_مديونه': 'not_paid', 'عليها_فلوس': 'not_paid', 'المبلغ_لسه_ما_وصلش': 'not_paid', 'ما_وصلش_الدفع': 'not_paid', 'لسه_عليها_حساب': 'not_paid', 'لم_يتم_الدفع_بعد': 'not_paid', 'دفعت_شويه': 'partial', 'جزء_من_المبلغ': 'partial', paid_some: 'partial', 'كانت_موجوده_النهارده': 'present', anwesend_gewesen: 'present', 'ما_جاتش': 'absent', 'غابت_النهارده': 'absent', 'präsenzunterricht': 'offline', stunde_gehalten: 'completed', 'يوم_ويوم_لا': 'every_2_days', jeden_zweiten_tag: 'every_2_days', every_two_days: 'every_2_days', 'كل_تلات_أيام': 'every_3_days', 'كل_تلات_ايام': 'every_3_days', 'نص_سنوي': 'semiannual', provision: 'income', gewinn: 'income', mieteinnahme: 'income', verkauf: 'income', geschenk: 'income', fahrtkosten: 'expense', 'أكل': 'expense', essen: 'expense', kleidung: 'expense', 'موبايل': 'expense', handy: 'expense', 'bücher': 'expense', abo: 'expense', fitnessstudio: 'expense', 'zahlung_eingegangen': 'paid', 'betrag_erhalten': 'paid', 'paid_completely': 'paid', 'vollständig_bezahlt': 'paid', 'اتحصل_المبلغ': 'paid', 'حولت_المبلغ_كامل': 'paid', 'دفعت_الحساب_كله': 'paid', 'لسه_ما_دفعتش': 'not_paid', 'ما_سددتش': 'not_paid', 'لم_تسدد_بعد': 'not_paid', 'offene_rechnung': 'not_paid', 'owes_money': 'not_paid', 'الدفع_متأخر': 'not_paid', 'لسه_الحساب_مفتوح': 'not_paid', 'دفعت_جزء': 'partial', 'سددت_جزء': 'partial', 'partial_payment': 'partial', 'سداد_جزئي': 'partial', 'دفعت_شويه_من_الحساب': 'partial', 'جات_النهارده': 'present', 'كانت_حاضره': 'present', 'war_anwesend': 'present', 'attended_today': 'present', 'showed_up': 'present', 'غايبه_النهارده': 'absent', 'مش_موجوده_النهارده': 'absent', 'war_nicht_da': 'absent', 'failed_to_attend': 'absent', 'fernunterricht': 'online', 'online_unterricht': 'online', 'في_المركز': 'offline', 'stunde_stattgefunden': 'completed', 'unterricht_gehalten': 'completed', 'lesson_held': 'completed', 'الحصه_اتعملت': 'completed', 'تم_عقد_الحصه': 'completed', 'lesson_called_off': 'cancelled', 'كل_أربع_أيام': 'every_4_days', 'كل_اربع_ايام': 'every_4_days', 'alle_drei_tage': 'every_3_days', 'every_three_days': 'every_3_days', 'كل_خمس_أيام': 'every_5_days', 'كل_خمس_ايام': 'every_5_days', 'alle_fünf_tage': 'every_5_days', 'every_five_days': 'every_5_days', 'zweimal_pro_woche': 'twice_weekly', 'كل_تلات_شهور': 'quarterly', 'كل_نص_شهر': 'semimonthly', 'zuschuss': 'income', 'دعم': 'income', 'rückerstattung': 'income', 'dividende': 'income', 'أرباح_أسهم': 'income', 'nebeneinkommen': 'income', 'honorar': 'income', 'أتعاب': 'income', 'fahrkarte': 'expense', 'kaffee': 'expense', 'gasrechnung': 'expense', 'فاتوره_الغاز': 'expense', 'wartung': 'expense', 'büromaterial': 'expense', 'druckkosten': 'expense', 'werbung': 'expense', 'إعلانات': 'expense', 'تسويق': 'expense', 'marketing': 'expense', 'وقود': 'expense', 'reise': 'expense', 'فندق': 'expense', 'hotel': 'expense', 'betrag_überwiesen': 'paid', 'amount_received': 'paid', 'سددت_الحساب': 'paid', 'حسابها_اتسدد': 'paid', 'money_transferred': 'paid', 'الفلوس_اتحولت': 'paid', 'ausstehende_zahlung': 'not_paid', 'الفاتوره_مفتوحه': 'not_paid', 'لسه_الفاتوره_مفتوحه': 'not_paid', 'offener_posten': 'not_paid', 'balance_still_owed': 'not_paid', 'دفعت_نص_الحساب': 'partial', 'سددت_نصف_الحساب': 'partial', 'half_of_it_paid': 'partial', 'دفعت_ربع_المبلغ': 'partial', 'حضرت_النهارده': 'present', 'وصلت_الحصه': 'present', 'sie_war_da': 'present', 'she_attended': 'present', 'ما_جاتش_النهارده': 'absent', 'did_not_show_up': 'absent', 'هي_ما_جاتش': 'absent', 'zoom_unterricht': 'online', 'video_lesson': 'online', 'حصه_فيديو': 'online', 'عن_طريق_النت': 'online', 'الدرس_خلص': 'completed', 'stunde_ausgefallen': 'cancelled', 'free_lesson': 'exempted', 'حصه_مجانيه': 'exempted', 'معفيه_من_الدفع': 'exempted', 'كل_ست_أيام': 'every_6_days', 'كل_ست_ايام': 'every_6_days', 'alle_sechs_tage': 'every_6_days', 'every_six_days': 'every_6_days', 'كل_عشر_أيام': 'every_10_days', 'كل_عشر_ايام': 'every_10_days', 'كل_أربع_شهور': 'every_4_months', 'كل_اربع_شهور': 'every_4_months', 'alle_vier_monate': 'every_4_months', 'every_four_months': 'every_4_months', 'كل_خمس_شهور': 'every_5_months', 'alle_fünf_monate': 'every_5_months', 'every_five_months': 'every_5_months', 'راتب_شهري': 'income', 'gehaltseingang': 'income', 'دخل_شهري': 'income', 'schulmaterial': 'expense', 'أدوات_مدرسيه': 'expense', 'ضريبه': 'expense', 'رسوم_بنكيه': 'expense', 'bankgebühren': 'expense', 'medikamente': 'expense', 'إيجار_شقه': 'expense', 'geschenke': 'expense', 'مصاريف_بيت': 'expense', 'supermarkt': 'expense', 'versicherungsbeitrag': 'expense', 'اشتراك_شهري': 'expense' , payment_cleared: 'paid', 'تم_استلام_الدفع': 'paid', 'überweisung_erhalten': 'paid', cash_handed_over: 'paid', 'betrag_fällig': 'not_paid', 'المبلغ_مستحق': 'not_paid', 'لسه_عليهم_فلوس': 'not_paid', 'دفعت_تلت_المبلغ': 'partial', a_third_paid: 'partial', ein_drittel_bezahlt: 'partial', 'دفعت_معظم_المبلغ': 'partial', 'هي_موجوده': 'present', she_showed_up: 'present', 'حاضره_معانا': 'present', 'هي_غايبه': 'absent', she_was_away: 'absent', fehlte_heute: 'absent', 'حصه_جوجل_ميت': 'online', teams_unterricht: 'online', 'الدرس_اتعمل': 'completed', 'الدرس_اتلغي': 'cancelled', kostenlose_stunde: 'exempted', no_charge_lesson: 'exempted', 'كل_سبع_أيام': 'every_7_days', 'كل_سبع_ايام': 'every_7_days', every_seven_days: 'every_7_days', alle_sieben_tage: 'every_7_days', 'كل_تمن_أيام': 'every_8_days', 'كل_تمن_ايام': 'every_8_days', every_eight_days: 'every_8_days', alle_acht_tage: 'every_8_days', 'كل_سبع_شهور': 'every_7_months', every_seven_months: 'every_7_months', alle_sieben_monate: 'every_7_months', 'كل_تمن_شهور': 'every_8_months', every_eight_months: 'every_8_months', alle_acht_monate: 'every_8_months', bonus_payment: 'income', 'مكافأه_شهريه': 'income', 'كورسات': 'expense', weiterbildung: 'expense', 'أكل_وشرب': 'expense', geld_eingegangen: 'paid', rechnung_beglichen: 'paid', 'دفعت_كاش_النهارده': 'paid', paid_via_instapay: 'paid', 'حولت_انستاباي': 'paid', 'الرصيد_لسه_مفتوح': 'not_paid', 'في_ذمتها_مبلغ': 'not_paid', 'في_ذمته_مبلغ': 'not_paid', 'دفعت_جزء_بسيط': 'partial', small_part_paid: 'partial', einen_teil_bezahlt: 'partial', joined_the_lesson: 'present', 'ما_وصلتش': 'absent', did_not_show: 'absent', skype_lesson: 'online', 'حصه_فيس_تايم': 'online', 'مفيش_حصه_النهارده': 'cancelled', 'حصه_تجريبيه_مجانيه': 'exempted', trial_lesson_free: 'exempted', schnupperstunde_kostenlos: 'exempted', 'كل_تسع_أيام': 'every_9_days', 'كل_تسع_ايام': 'every_9_days', every_nine_days: 'every_9_days', alle_neun_tage: 'every_9_days', 'كل_تسع_شهور': 'every_9_months', every_nine_months: 'every_9_months', alle_neun_monate: 'every_9_months', 'كل_عشر_شهور': 'every_10_months', every_ten_months: 'every_10_months', alle_zehn_monate: 'every_10_months', 'فوايد': 'income', bank_interest: 'income', 'اشتراك_نت': 'expense', internet_subscription: 'expense', handyvertrag: 'expense', 'اشتراك_موبايل': 'expense' /* R53 paid/owing/att/platform/freq/finance-cat */ /* R52 paid/owing/att/platform/freq/finance-cat */ /* R51 paid/owing/att/platform/freq/finance-cat */ /* R50 paid/owing/att/platform/freq/finance-cat */ /* R49 paid/owing/att/platform/freq/finance-cat */ /* R48 paid/owing/att/platform/freq/finance-cat */ /* R47 settled/owing/postponed/att/platform/freq/finance-cat */ /* R46 paid-in-full/owing/att/platform/freq/finance-cat */ /* R45 transfer-received/owing/exempt/cancelled/att/platform/freq/finance-cat */ /* R44 beglichen/owes/fällt-aus/zoom/freq/finance-cat */ /* R43 settled/owing/scholarship/called-off/freq/finance-cat */ /* R42 cancelled-by/refund/on-hold/freq/finance-cat */ /* R41 postponed/held/en-de-pay/att/platform/finance/freq */ /* R40 german/definite/plural/received/finance/freq */ /* R39 folded keys */ /* R39 phrases/folding */ /* R38b verb forms */ }; // R38 settled/free/excused/online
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


export const FinanceStudentPayments: React.FC = () => {
  const { 
    students, groups, lessons, payments, profile, 
    markCyclePaymentPaid, markCyclePaymentNotYet, updateLessonPaymentStatus,
    recordAdvancePayment, exemptCyclePayment, exemptSingleLesson,
    t, _t, financeAccounts, reportLanguage, setReportLanguage, triggerToast,
    globalSearchTarget, setGlobalSearchTarget
  } = useApp();

  const [selectedGroupForProfile, setSelectedGroupForProfile] = useState<Group | null>(null);
  const openStudentGroup = (studentId?: string, groupId?: string, groupName?: string) => {
    const foundGrp = groups.find(g => g && !isGone21(g) && !isArchived21(g) && (
      (groupId && g.id === groupId) ||
      (studentId && g.students?.includes(studentId)) ||
      (groupName && g.name === groupName)
    ));
    if (foundGrp) {
      setSelectedGroupForProfile(foundGrp);
    }
  };

  const [activeTab, setActiveTab] = useState<'cycles' | 'single_lessons' | 'in_progress' | 'history'>('cycles');
  const [searchTerm, setSearchTerm] = useState('');

  // R15-36: surface the exact payment a global-search result pointed at:
  // paid ones live in history, open ones in due cycles; filter to its
  // student so the payment itself is on screen.
  useEffect(() => {
    if (globalSearchTarget?.kind !== 'payment') return;
    const payment = payments.find((pay) => pay.id === globalSearchTarget.id && !isGone21(pay));
    if (payment) {
      setActiveTab(normTok21(payment.status) === 'paid' ? 'history' : normTok21(payment.status) === 'partial' ? 'in_progress' : 'cycles');
      setSelectedGroupId('all');
      setHistoryAccountId('all');
      setSearchTerm(payment.studentName || payment.groupName || '');
    }
    setGlobalSearchTarget(null);
    // Pass11 P3-1: a payment target only filters this list (no
    // modal to close), so consumption itself releases the search
    // singleton for the next queued tap.
    releaseDeferredSingleton('search');
  }, [globalSearchTarget, payments, setGlobalSearchTarget]);
  const [selectedGroupId, setSelectedGroupId] = useState<string>('all');
  const [selectedAccountId, setSelectedAccountId] = useState<string>('');
  const [historyAccountId, setHistoryAccountId] = useState<string>('all');

  // Pagination states (default 15 items per page)
  const [cyclesPage, setCyclesPage] = useState(1);
  const [cyclesPageSize, setCyclesPageSize] = useState(15);
  // Bulk "mark all as paid" (cycles tab): two-step confirm — first tap arms
  // the button, second tap executes. Armed state is reset by the effect
  // below whenever the filtered list (or its page) changes.
  const [markAllPaidArmed, setMarkAllPaidArmed] = useState(false);

  const [singleLessonsPage, setSingleLessonsPage] = useState(1);
  const [singleLessonsPageSize, setSingleLessonsPageSize] = useState(15);

  const [inProgressPage, setInProgressPage] = useState(1);
  const [inProgressPageSize, setInProgressPageSize] = useState(15);

  const [historyPage, setHistoryPage] = useState(1);
  const [historyPageSize, setHistoryPageSize] = useState(15);

  // Reset pagination on filter or search changes
  React.useEffect(() => {
    setCyclesPage(1);
    setSingleLessonsPage(1);
    setInProgressPage(1);
    setHistoryPage(1);
  }, [searchTerm, selectedGroupId, historyAccountId]);

  // Per-card selected receiving account mapping
  const [cardAccountMap, setCardAccountMap] = useState<Record<string, string>>({});

  // Advance Payment Modal State
  const [advanceModalOpen, setAdvanceModalOpen] = useState(false);
  const [advanceStudentId, setAdvanceStudentId] = useState('');
  const [advanceLessonsCount, setAdvanceLessonsCount] = useState(4);
  const [advanceCustomAmount, setAdvanceCustomAmount] = useState(0);
  const [advanceAccountId, setAdvanceAccountId] = useState('');
  const [advanceNotes, setAdvanceNotes] = useState('');

  // Exemption Modal State
  const [exemptModalCycle, setExemptModalCycle] = useState<DuePaymentCycle | null>(null);
  const [exemptModalLesson, setExemptModalLesson] = useState<Lesson | null>(null);
  const [exemptNotes, setExemptNotes] = useState('');
  // Sandbox 2026-12-22: partial payment / discount on a due cycle had
  // NO manual entry (only full PAID, advance, or full exemption).
  const [partialModalCycle, setPartialModalCycle] = useState<DuePaymentCycle | null>(null);
  const [partialCash, setPartialCash] = useState('');
  const [partialDiscount, setPartialDiscount] = useState('');

  // Set default account ID
  React.useEffect(() => {
    if (financeAccounts.length > 0 && !selectedAccountId) {
      // N9-F3: default to the DEFAULT cash account (M22), never the first
      // account in the list — the first live account may be a bank or
      // investment account, and cycle payments would land there.
      if (financeAccounts.some(a => !isGone21(a))) {
        setSelectedAccountId(resolveFinanceAccountId(undefined, financeAccounts));
      }
    }
  }, [financeAccounts, selectedAccountId]);

  // Helper to determine the target account for a cycle or lesson card
  const getCardAccountId = (itemId: string, groupId?: string) => {
    // Round21: a card/selected account that was since deleted or
    // suspended must not receive the money invisibly (the select
    // lists live accounts only, so it displayed one and booked another).
    const liveAccount = (id?: string) => !!id
      && financeAccounts.some(a => a.id === id && !isGone21(a) && isActive21(a.isActive));
    if (liveAccount(cardAccountMap[itemId])) return cardAccountMap[itemId];
    if (groupId) {
      const grp = groups.find(g => g.id === groupId);
      // Review20 money F1: a suspended group default must not be the
      // card's account (the select lists live accounts only, so it
      // displayed one account and booked another).
      if (grp?.defaultFinanceAccountId
        && financeAccounts.some(a => a.id === grp.defaultFinanceAccountId && !isGone21(a) && isActive21(a.isActive))) {
        return grp.defaultFinanceAccountId;
      }
      if (grp?.defaultFinanceAccountId) {
        return resolveGroupDefaultFinanceAccountId(grp.defaultFinanceAccountId, financeAccounts);
      }
    }
    // N9-F3: no explicit selection/group default → the DEFAULT cash
    // account (M22), never the first account in the list.
    return liveAccount(selectedAccountId) ? selectedAccountId : resolveFinanceAccountId(undefined, financeAccounts);
  };

  // Gains Summary Modal State
  const [selectedGainPeriod, setSelectedGainPeriod] = useState<'daily' | 'weekly' | 'monthly' | null>(null);

  // WhatsApp Parent Message Modal state
  const [selectedCycleForWhatsApp, setSelectedCycleForWhatsApp] = useState<DuePaymentCycle | null>(null);
  const [copiedSuccess, setCopiedSuccess] = useState(false);
  const [noticeLanguage, setNoticeLanguage] = useState<'ar' | 'en' | 'de'>(() => reportLanguage || 'ar');

  React.useEffect(() => {
    if (reportLanguage) {
      setNoticeLanguage(reportLanguage);
    }
  }, [reportLanguage]);

  // Flexible Prorate Modal State
  const [prorateModalItem, setProrateModalItem] = useState<DuePaymentCycle | null>(null);
  const [customProrateAmount, setCustomProrateAmount] = useState<number>(0);
  // Review 2026-12-16 (13th) P2 — Abdo's choice when billing a
  // half-finished cycle: 'existing' bills only the lessons done so
  // far (the rest stay billable later), 'whole' bills the full cycle.
  // Default 'existing' — the prorated amount the card already shows.
  const [prorateScope, setProrateScope] = useState<'existing' | 'whole'>('existing');
  const [prorateAccountId, setProrateAccountId] = useState<string>('');

  const currency = profile.currency || 'EGP';
  const todayStr = formatLocalDate();

  // Helper to format YYYY-MM-DD -> DD/MM/YYYY
  // Review23 round3: variant stored dates mangled ("21-12-2026" ->
  // "2026/12/21", zoned ISO -> "21T23:30:00.000Z/12/2026").
  const formatDateDisplay = (dateStr: string) => {
    if (!dateStr) return '';
    const iso = normalizeDateToISO(String(dateStr));
    if (!iso) return dateStr;
    const parts = iso.split('-');
    return `${parts[2]}/${parts[1]}/${parts[0]}`;
  };

  // Helper to extract clean date DD/MM/YYYY
  const extractCleanDate = (dateInput?: string | string[]) => {
    const list = Array.isArray(dateInput) ? dateInput : (dateInput ? [dateInput] : []);
    // Find the latest valid entry containing real date digits.
    // Review23 round3: DD.MM.YYYY / DD-MM-YYYY labels matched
    // nothing and the card showed TODAY as the cycle date.
    // Review23 round4: Arabic-Indic digit labels extracted nothing.
    const dateIn = (d: string) => extractLessonLabelIsoDate(d);
    const validWithDigits = [...list].reverse().find(d => dateIn(d));
    if (validWithDigits) {
      // R1-21: an estimated date keeps its marker — never show it as a
      // bare real date on the cycle card.
      const estimatedSuffix = validWithDigits.includes(ESTIMATED_LESSON_DATE_MARKER) ? ESTIMATED_LESSON_DATE_MARKER : '';
      return formatDateDisplay(dateIn(validWithDigits)) + estimatedSuffix;
    }
    return formatDateDisplay(todayStr);
  };

  const formatLessonDateChip = (dateStr: string, baseDueDate?: string, bundleSize: number = 4) => {
    if (!dateStr) return '';
    // Review23 round3: a real DD.MM.YYYY/ISO label was replaced by
    // an estimated walk-back date (sanitizePaymentLessonDates twin).
    if (extractLessonLabelIsoDate(dateStr)) { // round4: incl. Arabic digits
      return dateStr;
    }
    const match = dateStr.match(/Session (\d+)\/(\d+)/i);
    if (match) {
      const sessNum = parseInt(match[1], 10);
      const totalSess = parseInt(match[2], 10) || bundleSize;
      const pastDate = calculateEstimatedPastDate(baseDueDate || todayStr, sessNum, totalSess);
      // R1-21: this date is estimated (no real lesson behind it) — mark it
      // so it never reads as a real lesson date in Finance.
      return `${formatDateDisplay(pastDate)} (Session ${sessNum}/${totalSess})${ESTIMATED_LESSON_DATE_MARKER}`;
    }
    return dateStr.replace('Offline', _t('حصة سابقة', 'Prior Session', 'Vorherige Sitzung'));
  };

  const handleSingleLessonWhatsApp = (lesson: Lesson) => {
    // P7: never send a payment notice for a cancelled lesson.
    if (normTok21(lesson.status) === 'cancelled') return;
    const student = students.find(s => Boolean(lesson.studentId) && s.id === lesson.studentId);
    if (student && (isGone21(student) || isArchived21(student))) return; // archived = does not exist
    const phone = student?.parentPhone || student?.studentPhone || '';
    // X-P1-7 (extended P2-3, re-review 2026-12-01): never ask a parent for
    // an invented amount. A lesson with no recorded price blocks here,
    // like marking it paid does (BUG-09) — and a price of 0 IS "no price",
    // so it blocks too instead of sending a "0 جنيه" notice.
    if (money21(lesson.amountDue) <= 0) {
      triggerToast(_t('لا يوجد سعر مسجّل لهذه الحصة — أدخل السعر قبل إرسال إشعار الدفع', 'This lesson has no price recorded — enter its price before sending a payment notice', 'Für diese Stunde ist kein Preis hinterlegt – bitte zuerst den Preis eintragen.'));
      return;
    }
    const due = Math.max(0, money21(lesson.amountDue) - money21(lesson.amountPaid));
    if (due <= 0) return; // already settled — no payment notice
    const dummyCycle: DuePaymentCycle = {
      id: `lesson_${lesson.id}`,
      studentId: lesson.studentId || student?.id || '',
      studentName: lesson.studentName || student?.name || lesson.title,
      groupId: lesson.groupId || '',
      groupName: lesson.groupName || '',
      cycleLength: 1,
      amountDue: due,
      lessonDates: [formatDateDisplay(lesson.date)],
      lessonIds: [lesson.id],
      status: 'due',
      parentPhone: phone,
    };
    setSelectedCycleForWhatsApp(dummyCycle);
  };

  // --------------------------------------------------------------------------
  // GAIN COMPUTATIONS (DAILY, WEEKLY, MONTHLY)
  // --------------------------------------------------------------------------
  // Review19 #10: partial payments are collected money — gains count
  // them on their paidDate instead of showing 0 until completion.
  const { dailyPayments, weeklyPayments, monthlyPayments, dailyTotal, weeklyTotal, monthlyTotal } = useMemo(
    () => computeStudentPaymentGains(payments, todayStr),
    [payments, todayStr]
  );

  // --------------------------------------------------------------------------
  // CALCULATE DUE PAYMENT CYCLES (ONLY STUDENTS WHO REACHED END OF CYCLE)
  // --------------------------------------------------------------------------
  const dueCycles = useMemo(() => {
    return calculateDuePaymentCycles(students, groups, lessons, payments);
  }, [students, groups, lessons, payments]);

  // Sandbox 2026-12-22: the Finance overview totals due cycles PLUS
  // standalone open records (computeStudentDueShares, the banner
  // computation), while this page listed/totalled due cycles only —
  // overview showed 100 EGP due, this page showed no package due.
  // Standalone records now list here as due rows at exactly their
  // overview share, and every total below sums the same shares, so
  // the two surfaces cannot disagree again.
  const dueShares = useMemo(
    () => computeStudentDueShares(dueCycles, payments, students),
    [dueCycles, payments, students]
  );
  const standaloneDueCycles = useMemo<DuePaymentCycle[]>(() => dueShares.standaloneShares.map(({ payment: rec, amountDue }) => {
    const student = students.find(st => st.id === rec.studentId);
    const grp = groups.find(g => g.id === rec.groupId);
    const lessonIds = [...new Set([...(rec.lessonIds || []), ...(rec.lessonId ? [rec.lessonId] : [])]
      .filter(id => id && !id.startsWith('virtual_')))];
    return {
      id: rec.id,
      studentId: rec.studentId || student?.id || '',
      studentName: student?.name || rec.studentName || '', // Live Team A: live name, not stale snapshot
      groupId: rec.groupId || student?.groupId || '',
      groupName: grp?.name || rec.groupName || '',
      cycleLength: Math.max(1, money21(rec.bundleSize) || lessonIds.length || 1),
      amountDue,
      originalAmountDue: money21(rec.amountDue),
      amountPaid: money21(rec.amountPaid),
      discountAmount: money21(rec.discountAmount),
      lessonDates: (rec.lessonDates && rec.lessonDates.length > 0)
        ? rec.lessonDates
        : (rec.dueDate ? [formatDateDisplay(rec.dueDate)] : []),
      completedLessonDates: rec.lessonDates || [],
      lessonIds,
      status: 'due' as const,
      parentPhone: student?.parentPhone || student?.studentPhone || '',
      existingPaymentRecordId: rec.id,
    };
  }), [dueShares, students, groups]);
  // Listed-row share lookup: cycles carry their prorated share here
  // (their amountDue is the pre-prorate net); standalone rows already
  // carry their share as amountDue.
  const cycleShareById = useMemo(
    () => new Map(dueShares.cycleShares.map(share => [share.cycle.id, share.amountDue])),
    [dueShares]
  );
  const standaloneDueIds = useMemo(
    () => new Set(standaloneDueCycles.map(item => item.id)),
    [standaloneDueCycles]
  );
  const sumListedDueShares = (items: DuePaymentCycle[]): number => {
    const seen = new Set<string>();
    let total = 0;
    for (const item of items) {
      if (item.id) {
        if (seen.has(item.id)) continue; // duplicate sync-echo row: banner counts it once
        seen.add(item.id);
      }
      total += standaloneDueIds.has(item.id)
        ? money21(item.amountDue)
        : (cycleShareById.get(item.id) ?? money21(item.amountDue));
    }
    return Math.round(total * 100) / 100;
  };

  // Filtered Due Cycles based on search & group filter
  const filteredDueCycles = useMemo(() => {
    return [...dueCycles, ...standaloneDueCycles].filter(item => {
      const sTerm = normalizeSearchText(searchTerm); // Fix165-L
      const matchesSearch = !sTerm ||
                            normalizeSearchText(item.studentName).includes(sTerm) ||
                            normalizeSearchText(item.groupName).includes(sTerm);
      const matchesGroup = selectedGroupId === 'all' || item.groupId === selectedGroupId;
      return matchesSearch && matchesGroup;
    });
  }, [dueCycles, standaloneDueCycles, searchTerm, selectedGroupId]);

  // CALCULATE IN PROGRESS CYCLES FOR FLEXIBLE & PRORATED BILLING
  const inProgressCycles = useMemo(() => {
    const list: DuePaymentCycle[] = [];
    // S8-58 (eighth review): same live-record filters as the due cycles
    // (calculateDuePaymentCycles) — archived/deleted students, deleted
    // lessons and deleted payments never enter an in-progress cycle.
    // Round21: duplicate rows (sync echo) billed the same student /
    // lesson twice in-progress; first live row wins.
    const dedupeById21 = <T extends { id?: string }>(rows: T[]): T[] => {
      const seen = new Set<string>();
      return rows.filter(r => {
        const id = typeof r?.id === 'string' ? r.id.trim() : r?.id == null ? '' : String(r.id).trim(); // R32 padded dup
        if (!id) return Boolean(r);
        if (seen.has(id)) return false;
        seen.add(id);
        return true;
      });
    };
    const activeStudents = dedupeById21(students.filter(st => st && !isGone21(st) && !isArchived21(st)));
    const activeLessons = dedupeById21(lessons.filter(l => l && !isGone21(l)));
    const activePayments = dedupeById21(payments.filter(p => p && !isGone21(p)));

    // Perf 2026-12-22: index lessons by normalized date + by group/
    // student — the billed-lesson matching below filtered ALL lessons
    // for every payment date, and the per-student pass filtered all
    // lessons for every student.
    const lessonsByIsoDate = new Map<string, typeof activeLessons>();
    const lessonsByGroupId = new Map<string, typeof activeLessons>();
    const lessonsByStudentId = new Map<string, typeof activeLessons>();
    const grouplessLessonsByName = new Map<string, typeof activeLessons>();
    const lessonOrder = new Map<any, number>();
    activeLessons.forEach((l, idx) => {
      lessonOrder.set(l, idx);
      const iso = normalizeDateToISO(l.date || '');
      if (iso) { const a = lessonsByIsoDate.get(iso); if (a) a.push(l); else lessonsByIsoDate.set(iso, [l]); }
      if (l.groupId) { const a = lessonsByGroupId.get(l.groupId); if (a) a.push(l); else lessonsByGroupId.set(l.groupId, [l]); }
      else if (l.studentName) { const a = grouplessLessonsByName.get(l.studentName); if (a) a.push(l); else grouplessLessonsByName.set(l.studentName, [l]); }
      if (l.studentId) { const a = lessonsByStudentId.get(l.studentId); if (a) a.push(l); else lessonsByStudentId.set(l.studentId, [l]); }
    });

    // Map studentId -> Set of billed lesson IDs for fast lookup
    const studentBilledLessons = new Map<string, Set<string>>();
    activePayments.forEach(p => {
      const ids: string[] = [];
      if (p.lessonIds && p.lessonIds.length > 0) ids.push(...p.lessonIds);
      if (p.lessonId && !ids.includes(p.lessonId)) ids.push(p.lessonId);

      // Also map dates from lessonDates to matching lessons
      if (p.lessonDates && Array.isArray(p.lessonDates)) {
        p.lessonDates.forEach(dStr => {
          if (!dStr || typeof dStr !== 'string') return;
          // Review23 round4: slash-only regex missed DD.MM/DD-MM/
          // Arabic-digit labels — billed lessons re-entered the
          // in-progress cycle here while due cycles excluded them.
          const dateNormalized = extractLessonLabelIsoDate(dStr);
          if (dateNormalized) {
            const matchedLessons = (lessonsByIsoDate.get(dateNormalized) || []).filter(l =>
              ((p.studentId && (l.studentId === p.studentId || l.studentName === p.studentName)) || (p.groupId && l.groupId === p.groupId))
            );
            matchedLessons.forEach(ml => {
              if (!ids.includes(ml.id)) ids.push(ml.id);
            });
          }
        });
      }

      if (ids.length > 0) {
        const stId = p.studentId;
        if (stId) {
          if (!studentBilledLessons.has(stId)) {
            studentBilledLessons.set(stId, new Set<string>());
          }
          ids.forEach(id => studentBilledLessons.get(stId)!.add(id));
        }
      }
    });

    activeStudents.forEach(st => {
      // Find assigned group
      const grp = groups.find(g => g.id === st.groupId || (st.groupId && g.name && g.name.trim().toLowerCase() === st.groupId.trim().toLowerCase()));
      // Archived/deleted group = does not exist: no in-progress cycle.
      if (grp && (isGone21(grp) || isArchived21(grp))) return;

      // Determine cycle length (N) and package price (P) using canonical pricing utility
      const { cycleLength, amountDue } = getStudentCyclePricing(st, grp);
      const billedIds = studentBilledLessons.get(st.id) || new Set<string>();

      // Collect all completed attended lessons for this student that have NOT been billed yet (neither paid nor unpaid)
      const candidatePool = [
        ...(grp?.id ? lessonsByGroupId.get(grp.id) || [] : []),
        ...(st.groupId && st.groupId !== grp?.id ? lessonsByGroupId.get(st.groupId) || [] : []),
        ...(lessonsByStudentId.get(st.id) || []),
        ...(grouplessLessonsByName.get(st.name) || []),
      ].sort((a, b) => (lessonOrder.get(a) ?? 0) - (lessonOrder.get(b) ?? 0))
        .filter((l, i, arr) => i === 0 || arr[i - 1] !== l);
      const stCompletedLessons = candidatePool.filter(l => {
        if (normTok21(l.status) !== 'completed') return false;
        // Review19 #4: a future-dated "completed" lesson has not
        // happened — same exclusion as calculateDuePaymentCycles.
        const lessonIso = normalizeDateToISO(l.date || '');
        if (lessonIso && lessonIso > todayStr) return false;
        // A stale top-level 'exempted' stamp does not settle a student
        // with an explicit unpaid entry (due-cycle parity below).
        if (normTok21(l.paymentStatus) === 'exempted'
          && isLessonEffectivelyPaidForStudent(l, st.id, { group: grp, hasPrice: amountDue > 0 })) return false;
        // S8-58: due-cycle matching — a group lesson belongs via its
        // group (or an explicit studentId inside that group); the NAME
        // only identifies a groupless 1:1 lesson with no studentId.
        // The old name match pulled other groups' lessons (a same-named
        // student elsewhere) into this student's cycle.
        const matchesGroup = grp ? l.groupId === grp.id : (Boolean(st.groupId) && l.groupId === st.groupId);
        const matchesStudent = !l.groupId && (l.studentId ? l.studentId === st.id : (!!l.studentName && l.studentName === st.name));
        const matchesStudentInCurrentGroup = matchesGroup || matchesStudent || (Boolean(l.studentId && l.studentId === st.id) && (!l.groupId || l.groupId === (grp?.id || st.groupId)));
        if (!matchesStudentInCurrentGroup) return false;

        // X-P1-5: a group lesson completed before the student joined the group
        // is not theirs — it must not count toward (or be billed in) a cycle.
        if (isLessonBeforeStudentJoinedGroup(l, st, grp?.id)) return false;

        // Attendance check
        const att = l.report?.studentAttendance?.[st.id] || l.report?.attendanceStatus || 'present';
        if (normTok21(att) === 'absent') return false;

        // Check if this lesson ID has already been billed
        if (billedIds.has(l.id)) return false;

        // Exclude effectively paid lessons (offline auto-paid / report-card
        // paid), same rule as the due-cycles derivation — except a
        // groupless paid-on-0 stamp, which settles nothing.
        if (!isGrouplessPaidOnZeroLesson(l, st.id)
          && isLessonEffectivelyPaidForStudent(l, st.id, { group: grp, hasPrice: amountDue > 0 })) return false;

        return true;
      });

      // Sort chronologically
      stCompletedLessons.sort((a, b) => a.date.localeCompare(b.date));

      const hasUnpaidRec = activePayments.some(p => p.studentId === st.id && normTok21(p.status) !== 'paid');

      // Determine if we need to apply starting session number offset
      // Review19 #4: mirror calculateDuePaymentCycles — only a paid
      // BILLING record for THIS group ends first-cycle prorating. An
      // old payment outside the group used to zero the virtual offset
      // here while the due list kept it, so the same lessons showed
      // as a due cycle AND a billable in-progress cycle (double bill).
      const prorateGroupId = grp?.id || st.groupId || '';
      const hasPaidPayments = activePayments.some(p =>
        p.studentId === st.id && normTok21(p.status) === 'paid'
        && normTok21(p.paymentType) !== 'advance_payment' && normTok21(p.paymentType) !== 'exemption'
        && (money21(p.amountPaid)) > 0
        && (prorateGroupId ? p.groupId === prorateGroupId : !p.groupId));
      const startSess = money21(grp?.startingSessionNumber) || 1;
      // Review 2026-12-14: cap the virtual offset inside the cycle
      // (same bound as calculateDuePaymentCycles) — a starting session
      // beyond the cycle length must not invent a whole extra cycle.
      const virtualOffset = !hasPaidPayments && startSess > 1 && cycleLength > 1
        ? Math.min(startSess - 1, cycleLength - 1)
        : 0;

      // S8-59 (eighth review): prepaid credit covers only lessons
      // dated on/after its purchase (applyAdvanceCreditCoverage, the
      // due-cycle H7/N11 rule) — never slice the oldest lessons off
      // regardless of date, which swallowed pre-purchase lessons.
      // Review19 #4: lessons already in a DUE cycle for this student
      // are never billable again here — the in-progress list must not
      // duplicate a due cycle.
      const dueLessonIds = new Set(
        dueCycles.filter(c => c.studentId === st.id)
          .flatMap(c => (c.lessonIds || []).filter(id => id && !id.startsWith('virtual_')))
      );
      const billableLessons = applyAdvanceCreditCoverage(st.id, activePayments, activeLessons, stCompletedLessons, { amountDue, cycleLength })
        .filter(l => !dueLessonIds.has(l.id));

      // Review 2026-12-14 (#2 mirror): a virtual slot may borrow a real
      // lesson's DATE only, from a bounded donor — completed, attended,
      // non-exempt, in this student's scope, not pre-join, not already
      // billable/billed here, and dated inside this cycle's window
      // (on/before the latest billable lesson; first-cycle virtual slots
      // strictly before the first real lesson). The old unbounded match
      // let a scheduled/cancelled/absent or next-cycle lesson lend its
      // date to this cycle.
      const billableLessonIds = new Set(billableLessons.map(l => l.id));
      const latestBillableIso = normalizeDateToISO(billableLessons[billableLessons.length - 1]?.date || '') || '';
      const earliestBillableIso = normalizeDateToISO(billableLessons[0]?.date || '') || null;
      const findVirtualSlotDate = (sessionNum: number, beforeIso: string | null): string | null => {
        const matched = activeLessons.find(l => {
          if (!l || isGone21(l) || normTok21(l.status) !== 'completed') return false; // R32
          if (money21(l.sessionNumber) !== sessionNum) return false;
          const inScope = grp?.id || st.groupId
            ? l.groupId === (grp?.id || st.groupId)
            : (!l.groupId && l.studentId === st.id);
          if (!inScope) return false;
          if (billableLessonIds.has(l.id) || billedIds.has(l.id)) return false;
          if (normTok21(l.paymentStatus) === 'exempted') return false;
          const att = l.report?.studentAttendance?.[st.id] || l.report?.attendanceStatus || 'present';
          if (normTok21(att) === 'absent') return false;
          if (isLessonBeforeStudentJoinedGroup(l, st, grp?.id)) return false;
          const lessonIso = normalizeDateToISO(l.date || '') || '';
          if (!lessonIso || (latestBillableIso && lessonIso > latestBillableIso)) return false;
          if (beforeIso && lessonIso >= beforeIso) return false;
          return true;
        });
        return matched?.date || null;
      };

      const totalCompletedCount = billableLessons.length + virtualOffset;
      const maxCompletedSessionNum = Math.max(0, ...billableLessons.map(l => money21(l.sessionNumber)));
      const reachedCycleBySessionNum = maxCompletedSessionNum > 0 && cycleLength > 1 && (maxCompletedSessionNum >= cycleLength || maxCompletedSessionNum % cycleLength === 0);
      const isCycleFinished = totalCompletedCount >= cycleLength || reachedCycleBySessionNum;

      // If they have completed some lessons but cycle is NOT finished (e.g. Session 2/4)
      if (totalCompletedCount > 0 && !isCycleFinished) {
        const lessonDates: string[] = [];
        for (let i = 1; i <= virtualOffset; i++) {
          const donorDate = findVirtualSlotDate(i, earliestBillableIso);
          lessonDates.push(donorDate
            ? `${formatDateDisplay(donorDate)} (Session ${i}/${cycleLength})`
            : `حصة سابقة (Session ${i}/${cycleLength})`
          );
        }
        billableLessons.forEach(l => {
          lessonDates.push(`${formatDateDisplay(l.date)} (Session ${money21(l.sessionNumber) || 1}/${cycleLength})`);
        });

        // If teacher set session number higher, fill missing offline sessions
        if (maxCompletedSessionNum > 1 && lessonDates.length < maxCompletedSessionNum) {
          const existingNums = new Set<number>();
          lessonDates.forEach(d => {
            const m = d.match(/Session (\d+)\//);
            if (m) existingNums.add(parseInt(m[1], 10));
          });
          for (let i = 1; i <= maxCompletedSessionNum; i++) {
            if (!existingNums.has(i)) {
              const donorDate = findVirtualSlotDate(i, null);
              lessonDates.push(donorDate
                ? `${formatDateDisplay(donorDate)} (Session ${i}/${cycleLength})`
                : `حصة سابقة (Session ${i}/${cycleLength})`
              );
            }
          }
          lessonDates.sort((a, b) => {
            const na = parseInt(a.match(/Session (\d+)\//)?.[1] || '0', 10);
            const nb = parseInt(b.match(/Session (\d+)\//)?.[1] || '0', 10);
            return na - nb;
          });
        }

        const lessonIds = billableLessons.map(l => l.id);

        // Prorated calculations based on actual billable completed lessons in the app
        const pricePerSession = amountDue / cycleLength;
        const proratedAmount = Math.round(pricePerSession * billableLessons.length);

        list.push({
          id: `in_progress_cycle_${st.id}_${billableLessons[0]?.id || Date.now()}_st_${st.name.replace(/\s+/g, '_')}`,
          studentId: st.id,
          studentName: st.name,
          groupId: st.groupId || grp?.id || '',
          groupName: grp?.name || 'Gruppe',
          cycleLength,
          amountDue: proratedAmount, // default to prorated (lessons done so far)
          originalAmountDue: amountDue, // full-cycle price, for the whole-cycle choice
          lessonDates,
          lessonIds,
          // Review19 #11: real completed lessons only (no virtual slots).
          completedLessonDates: billableLessons.map(l =>
            `${formatDateDisplay(l.date)} (Session ${money21(l.sessionNumber) || 1}/${cycleLength})`),
          status: 'not_yet',
          parentPhone: st.parentPhone || st.studentPhone || '',
        });
      }
    });

    return list;
  }, [students, groups, lessons, payments, dueCycles, todayStr]);

  const filteredInProgressCycles = useMemo(() => {
    return inProgressCycles.filter(item => {
      const sTerm = normalizeSearchText(searchTerm); // Fix165-L
      const matchesSearch = !sTerm ||
                            normalizeSearchText(item.studentName).includes(sTerm) ||
                            normalizeSearchText(item.groupName).includes(sTerm);
      const matchesGroup = selectedGroupId === 'all' || item.groupId === selectedGroupId;
      return matchesSearch && matchesGroup;
    });
  }, [inProgressCycles, searchTerm, selectedGroupId]);

  // Paid Payment History
  const paidHistory = useMemo(() => {
    const seenPaidIds = new Set<string>();
    return payments
      .filter(p => {
        if (!p || normTok21(p.status) !== 'paid' || isGone21(p)) return false; // Fix165-L
        if (p.id) {
          if (seenPaidIds.has(p.id)) return false; // round21 duplicate row once
          seenPaidIds.add(p.id);
        }
        return true;
      })
      .filter(p => {
        const sTerm = normalizeSearchText(searchTerm); // Fix165-L
        const matchesSearch = !sTerm ||
                              normalizeSearchText(p.studentName).includes(sTerm) ||
                              normalizeSearchText(p.groupName).includes(sTerm);
        const matchesGroup = selectedGroupId === 'all' || p.groupId === selectedGroupId;
        return matchesSearch && matchesGroup;
      })
      .sort((a, b) => (normalizeDateToISO(String(b.paidDate || b.dueDate || '')) || '').localeCompare(normalizeDateToISO(String(a.paidDate || a.dueDate || '')) || ''));
  }, [payments, searchTerm, selectedGroupId]);

  // Total Due Calculation: the SAME shares the Finance overview
  // sums (computeStudentDueShares — due cycles prorated per P2-18
  // plus standalone open records), scoped to the current filter.
  // Unfiltered, this equals the overview total exactly.
  const totalAmountDue = useMemo(
    () => sumListedDueShares(filteredDueCycles),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filteredDueCycles, cycleShareById, standaloneDueIds]
  );
  // Review20 money P1: bulk-pay label counts only what bulk-pay will
  // actually settle (pricing-review cycles excluded).
  const bulkPayableCycles = useMemo(
    () => filteredDueCycles.filter(item => !item.needsPricingReview),
    [filteredDueCycles]
  );
  const bulkPayableTotal = useMemo(
    () => sumListedDueShares(bulkPayableCycles),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [bulkPayableCycles, cycleShareById, standaloneDueIds]
  );

  // Review20 money P3: overdue = latest lesson date before today
  // (the old 'not_yet' status filter matched nothing, always 0).
  const overdueTotal = useMemo(
    () => sumListedDueShares(filteredDueCycles.filter(item => isDueCycleOverdue(item, formatLocalDate()))),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [filteredDueCycles, cycleShareById, standaloneDueIds]
  );

  // Unpaid Individual Lessons calculation (P2-12: one advance credit
  // or one date signature must not hide every unpaid single — see
  // selectUnpaidSingleLessons).
  const unpaidSingleLessons = useMemo(
    () => selectUnpaidSingleLessons({ lessons, payments, groups, students, searchTerm, selectedGroupId }),
    [lessons, payments, searchTerm, selectedGroupId, groups, students]
  );

  const filteredPaidHistory = useMemo(() => {
    return paidHistory.filter(p => {
      const matchesAcc = historyAccountId === 'all' || p.financeAccountId === historyAccountId;
      return matchesAcc;
    });
  }, [paidHistory, historyAccountId]);

  // Tab 1: Cycles Pagination
  const totalCyclesPages = Math.max(1, Math.ceil(filteredDueCycles.length / cyclesPageSize));
  const safeCyclesPage = Math.min(Math.max(1, cyclesPage), totalCyclesPages);
  const paginatedDueCycles = useMemo(() => {
    const start = (safeCyclesPage - 1) * cyclesPageSize;
    return filteredDueCycles.slice(start, start + cyclesPageSize);
  }, [filteredDueCycles, safeCyclesPage, cyclesPageSize]);

  // Tab 2: Single Lessons Pagination
  const totalSingleLessonsPages = Math.max(1, Math.ceil(unpaidSingleLessons.length / singleLessonsPageSize));
  const safeSingleLessonsPage = Math.min(Math.max(1, singleLessonsPage), totalSingleLessonsPages);
  const paginatedSingleLessons = useMemo(() => {
    const start = (safeSingleLessonsPage - 1) * singleLessonsPageSize;
    return unpaidSingleLessons.slice(start, start + singleLessonsPageSize);
  }, [unpaidSingleLessons, safeSingleLessonsPage, singleLessonsPageSize]);

  // Tab 3: In-Progress Pagination
  const totalInProgressPages = Math.max(1, Math.ceil(filteredInProgressCycles.length / inProgressPageSize));
  const safeInProgressPage = Math.min(Math.max(1, inProgressPage), totalInProgressPages);
  const paginatedInProgressCycles = useMemo(() => {
    const start = (safeInProgressPage - 1) * inProgressPageSize;
    return filteredInProgressCycles.slice(start, start + inProgressPageSize);
  }, [filteredInProgressCycles, safeInProgressPage, inProgressPageSize]);

  // Tab 4: History Pagination
  const totalHistoryPages = Math.max(1, Math.ceil(filteredPaidHistory.length / historyPageSize));
  const safeHistoryPage = Math.min(Math.max(1, historyPage), totalHistoryPages);
  const paginatedPaidHistory = useMemo(() => {
    const start = (safeHistoryPage - 1) * historyPageSize;
    return filteredPaidHistory.slice(start, start + historyPageSize);
  }, [filteredPaidHistory, safeHistoryPage, historyPageSize]);

  // --------------------------------------------------------------------------
  // Bulk "mark all as paid": the two-step confirm must disarm whenever the
  // filtered list (or its page) changes, so an armed confirm never applies
  // to a different set of cycles than the one the teacher saw. Execution
  // itself also shrinks the list (paid cycles leave it), which disarms too.
  useEffect(() => {
    setMarkAllPaidArmed(false);
  }, [searchTerm, selectedGroupId, selectedAccountId, cyclesPage, cyclesPageSize, filteredDueCycles.length]);

  // Bulk "mark all as paid" (cycles tab): marks EVERY filtered cycle across
  // all pages — each item keeps its own card account via handleMarkPaid.
  // Two-step confirm: first tap arms, second tap executes, then one toast.
  // 2026-11-30 P1-11: the toast counts REAL outcomes — every item is
  // attempted inside try/catch and successes/failures are counted, so a
  // partial failure can no longer be reported as "all N cycles paid".
  // F-P2-18: the outcome is awaited per item — markCyclePaymentPaid
  // resolves only after its storage writes settle, so a storage-layer
  // failure is counted as failed instead of being reported as paid.
  const handleMarkAllPaid = async () => {
    if (filteredDueCycles.length === 0) return;
    if (!markAllPaidArmed) {
      setMarkAllPaidArmed(true);
      return;
    }
    // Review20 money P1: needsPricingReview cycles are never bulk-paid
    // at their incomplete amount — they stay for pricing review.
    const items = filteredDueCycles.filter(item => !item.needsPricingReview);
    const count = items.length;
    if (count === 0) {
      setMarkAllPaidArmed(false);
      triggerToast(_t('كل الدورات المعروضة تحتاج مراجعة سعر أولاً — لا يمكن تعليمها مدفوعة بمبلغ ناقص', 'Every listed cycle needs a pricing review first — none can be marked paid at an incomplete amount', 'Alle Zyklen brauchen zuerst eine Preisprüfung'));
      return;
    }
    let succeeded = 0;
    let failed = 0;
    let succeededTotal = 0;
    for (const item of items) {
      try {
        const res = await handleMarkPaid(item);
        if (res.ok) {
          succeeded += 1;
          succeededTotal += money21(item.amountDue);
        } else {
          failed += 1;
        }
      } catch {
        failed += 1;
      }
    }
    setMarkAllPaidArmed(false);
    if (failed === 0) {
      triggerToast(_t(
        `تم تعليم ${count} دورة مدفوعة — إجمالي ${succeededTotal} EGP`,
        `Marked ${count} cycles as paid — total ${succeededTotal} EGP`,
        `${count} Zyklen als bezahlt markiert — gesamt ${succeededTotal} EGP`
      ));
    } else {
      triggerToast(_t(
        `تم تعليم ${succeeded} من ${count} دورة مدفوعة (إجمالي ${succeededTotal} EGP) — تعذّر تعليم ${failed} دورة، أعد المحاولة`,
        `Marked ${succeeded} of ${count} cycles as paid (total ${succeededTotal} EGP) — ${failed} cycle(s) could not be marked, please retry`,
        `${succeeded} von ${count} Zyklen als bezahlt markiert (gesamt ${succeededTotal} EGP) — ${failed} Zyklus/Zyklen konnten nicht markiert werden, bitte erneut versuchen`
      ));
    }
  };

  // ACTIONS
  // --------------------------------------------------------------------------
  const handleMarkPaid = (item: DuePaymentCycle) => {
    // P2-3 (re-review 2026-12-01): a cycle with no amount due is "no
    // price", never "0 due" — it must never be markable as paid. (Due
    // cycles exclude zero cycles, so this is defence in depth.)
    // Review20 money P1: a needsPricingReview cycle's amount excludes
    // lessons whose fee is unknown — paying it would settle ALL its
    // lessons at the incomplete sum and erase the missing fee.
    if (item.needsPricingReview) {
      triggerToast(_t('لا يمكن تعليم هذه الدورة مدفوعة — سعر بعض حصصها غير معروف والمبلغ المعروض ناقص. سجّل السعر أولاً.', 'Cannot mark this cycle paid — some lesson fees are unknown and the shown amount is incomplete. Record the price first.', 'Dieser Zyklus kann nicht bezahlt werden – einige Preise sind unbekannt und der Betrag ist unvollständig.'));
      return Promise.resolve({ ok: false, error: 'pricing-review' });
    }
    if (money21(item.amountDue) <= 0) {
      triggerToast(_t('لا يمكن تعليم الدورة مدفوعة — لا يوجد سعر مسجّل لها. أدخل السعر أولاً.', 'Cannot mark this cycle paid — it has no price recorded. Enter the price first.', 'Dieser Zyklus kann nicht als bezahlt markiert werden – es ist kein Preis hinterlegt. Bitte zuerst den Preis eintragen.'));
      return Promise.resolve({ ok: false, error: 'no-price' });
    }
    const targetAccountId = getCardAccountId(item.id, item.groupId);
    // F-P2-18: return the outcome promise so the bulk handler can count
    // real storage results; single-item callers ignore it (it never rejects).
    return markCyclePaymentPaid({
      studentId: item.studentId,
      studentName: item.studentName,
      groupId: item.groupId,
      groupName: item.groupName,
      amountDue: money21(item.amountDue),
      amountPaid: money21(item.amountDue),
      lessonDates: item.lessonDates,
      lessonIds: item.lessonIds,
      existingPaymentRecordId: item.existingPaymentRecordId,
      // P4: a fresh-lesson share shrinks the record to those lessons
      // so paying it closes the record instead of re-demanding it.
      bundleSize: freshShareBundleSize(item),
      notes: `سداد اشتراك (${item.cycleLength}/${item.cycleLength} حصص)`,
      accountId: targetAccountId
    });
    /* confetti removed */
  };

  // BUG-09 fix (extended P2-3, re-review 2026-12-01): a lesson with no
  // recorded price is NEVER assumed to cost 200 EGP. Block with an
  // explicit error instead of a fictional payment — and a price of 0 IS
  // "no price", so it blocks too instead of marking paid for 0.
  const handleMarkSingleLessonPaid = (lesson: Lesson) => {
    // P7: a cancelled lesson is never payable.
    if (normTok21(lesson.status) === 'cancelled') return;
    if (money21(lesson.amountDue) <= 0) {
      triggerToast(_t('لا يوجد سعر مسجّل لهذه الحصة — أدخل السعر قبل تعليمها مدفوعة', 'This lesson has no price recorded — enter its price before marking it paid', 'Für diese Stunde ist kein Preis hinterlegt – bitte zuerst den Preis eintragen.'));
      return;
    }
    const owner = students.find(s => Boolean(lesson.studentId) && s.id === lesson.studentId);
    if (owner && (isGone21(owner) || isArchived21(owner))) return;
    const targetAccId = getCardAccountId(`lesson_${lesson.id}`, lesson.groupId);
    const due = money21(lesson.amountDue);
    updateLessonPaymentStatus(lesson.id, 'paid', due, targetAccId);
    /* confetti removed */
  };

  const handleMarkNotYet = (item: DuePaymentCycle) => {
    markCyclePaymentNotYet({
      studentId: item.studentId,
      studentName: item.studentName,
      groupId: item.groupId,
      groupName: item.groupName,
      amountDue: money21(item.amountDue),
      lessonDates: item.lessonDates,
      lessonIds: item.lessonIds,
      existingPaymentRecordId: item.existingPaymentRecordId,
      bundleSize: freshShareBundleSize(item)
    });
  };

  // Open Advance Payment Modal
  const openAdvanceModal = (targetStudentId?: string) => {
    const activeSts = students.filter(s => !isGone21(s) && !isArchived21(s));
    const stId = targetStudentId || (activeSts.length > 0 ? activeSts[0].id : '');
    setAdvanceStudentId(stId);
    setAdvanceLessonsCount(4);
    
    const targetStudent = activeSts.find(s => s.id === stId);
    const grp = groups.find(g => g.id === targetStudent?.groupId);
    // X-P1-7: prefill only from a RECORDED price; 0 when unknown (the amount
    // field is editable) — never invent 200 per lesson.
    const unitPrice = targetStudent ? (getRealPricePerSession(targetStudent, grp) ?? 0) : 0;
    setAdvanceCustomAmount(unitPrice * 4);
    
    const defaultAcc = getCardAccountId(`adv_${stId}`, targetStudent?.groupId);
    setAdvanceAccountId(defaultAcc);
    setAdvanceNotes(`سداد مقدماً (عدد 4 حصص)`);
    setAdvanceModalOpen(true);
  };

  const handleUpdateAdvanceLessonsCount = (count: number) => {
    const validCount = Math.max(1, count);
    setAdvanceLessonsCount(validCount);
    const targetStudent = students.find(s => s.id === advanceStudentId);
    const grp = groups.find(g => g.id === targetStudent?.groupId);
    // X-P1-7: prefill only from a RECORDED price; 0 when unknown — never invent 200.
    const unitPrice = targetStudent ? (getRealPricePerSession(targetStudent, grp) ?? 0) : 0;
    setAdvanceCustomAmount(unitPrice * validCount);
    setAdvanceNotes(`سداد مقدماً (عدد ${validCount} حصص)`);
  };

  const handleSelectAdvanceStudent = (stId: string) => {
    setAdvanceStudentId(stId);
    const targetStudent = students.find(s => s.id === stId);
    const grp = groups.find(g => g.id === targetStudent?.groupId);
    // X-P1-7: prefill only from a RECORDED price; 0 when unknown — never invent 200.
    const unitPrice = targetStudent ? (getRealPricePerSession(targetStudent, grp) ?? 0) : 0;
    setAdvanceCustomAmount(unitPrice * advanceLessonsCount);
    const defaultAcc = getCardAccountId(`adv_${stId}`, targetStudent?.groupId);
    setAdvanceAccountId(defaultAcc);
  };

  const handleConfirmAdvancePayment = () => {
    // S8-60: a zero/negative advance is not a payment — never confirm it.
    if (!(advanceCustomAmount > 0)) return;
    const targetStudent = students.find(s => s.id === advanceStudentId);
    if (!targetStudent || isGone21(targetStudent) || isArchived21(targetStudent)) return;
    const grp = groups.find(g => g.id === targetStudent.groupId);
    if (grp && (isGone21(grp) || isArchived21(grp))) return;

    recordAdvancePayment({
      studentId: targetStudent.id,
      studentName: targetStudent.name,
      groupId: targetStudent.groupId || grp?.id || '',
      groupName: grp?.name || 'مجموعة عامة',
      numberOfLessons: advanceLessonsCount,
      amount: advanceCustomAmount,
      accountId: resolveFinanceAccountId(advanceAccountId || selectedAccountId, financeAccounts),
      notes: advanceNotes
    });

    setAdvanceModalOpen(false);
  };

  const handleConfirmPartialCycle = async () => {
    if (!partialModalCycle) return;
    const cash = Math.max(0, Number(partialCash) || 0);
    const discount = Math.max(0, Number(partialDiscount) || 0);
    if (cash <= 0 && discount <= 0) return;
    const res = await markCyclePaymentPaid({
      studentId: partialModalCycle.studentId,
      studentName: partialModalCycle.studentName,
      groupId: partialModalCycle.groupId,
      groupName: partialModalCycle.groupName,
      amountDue: money21(partialModalCycle.amountDue),
      amountPaid: cash,
      discountAmount: discount,
      lessonDates: partialModalCycle.lessonDates,
      lessonIds: partialModalCycle.lessonIds,
      existingPaymentRecordId: partialModalCycle.existingPaymentRecordId,
      bundleSize: freshShareBundleSize(partialModalCycle),
      notes: discount > 0 ? `سداد جزئي ${cash} + خصم ${discount}` : `سداد جزئي ${cash}`,
      accountId: getCardAccountId(partialModalCycle.id, partialModalCycle.groupId),
    });
    if (res.ok) {
      setPartialModalCycle(null);
      setPartialCash('');
      setPartialDiscount('');
    }
  };

  const handleConfirmExemptCycle = () => {
    if (!exemptModalCycle) return;
    exemptCyclePayment({
      studentId: exemptModalCycle.studentId,
      studentName: exemptModalCycle.studentName,
      groupId: exemptModalCycle.groupId,
      groupName: exemptModalCycle.groupName,
      lessonIds: exemptModalCycle.lessonIds,
      existingPaymentRecordId: exemptModalCycle.existingPaymentRecordId,
      notes: exemptNotes || 'إعفاء من الدفع ومسح الاستحقاق'
    });
    setExemptModalCycle(null);
    setExemptNotes('');
  };

  const handleConfirmExemptLesson = () => {
    if (!exemptModalLesson) return;
    exemptSingleLesson(exemptModalLesson.id, exemptNotes || 'إعفاء من الدفع للحصة الفردية ومسح الاستحقاق');
    setExemptModalLesson(null);
    setExemptNotes('');
  };

  // WhatsApp Parent Message Generator with dynamic language selection
  const generateWhatsAppMessage = (item: DuePaymentCycle, lang: 'ar' | 'en' | 'de' = noticeLanguage) => {
    // Review19 #11: only REAL completed lessons reach the parent —
    // virtual mid-package slots (estimated dates) never pose as
    // completed, and the lesson count matches the amount.
    const noticeDates = whatsappNoticeLessonDates(item);
    const noticeLessonCount = whatsappNoticeLessonCount(item);
    const datesFormatted = noticeDates.length > 0
      ? noticeDates.map(d => {
          const chip = formatLessonDateChip(d);
          if (lang === 'ar') {
            return `• ${chip.replace(/Session/gi, 'حصة')}`;
          }
          if (lang === 'de') {
            return `• ${chip.replace(/Session/gi, 'Lektion')}`;
          }
          return `• ${chip}`;
        }).join('\n')
      : (lang === 'ar' ? 'تواريخ الحصص المكتملة' : lang === 'en' ? 'Completed lesson dates' : 'Abgeschlossene Lektionstermine');

    const isSingle = noticeLessonCount <= 1;
    const stObj = students.find(s => Boolean(item.studentId) && s.id === item.studentId);
    const targetGrp = groups.find(g => g.id === item.groupId);
    const effRecurrence = stObj?.scheduleRecurrence || targetGrp?.scheduleRecurrence;
    const recTagEn = effRecurrence === 'biweekly_a' ? ' (Bi-weekly A)' : effRecurrence === 'biweekly_b' ? ' (Bi-weekly B)' : '';
    const recTagDe = effRecurrence === 'biweekly_a' ? ' (Alle 2 Wochen A)' : effRecurrence === 'biweekly_b' ? ' (Alle 2 Wochen B)' : '';
    const recTagAr = effRecurrence === 'biweekly_a' ? ' (أسبوع أ)' : effRecurrence === 'biweekly_b' ? ' (أسبوع ب)' : '';

    const englishStudentName = stObj?.certificateName || stObj?.displayNameEn || stObj?.nameEn;
    const studentDisplayName = (lang === 'en' || lang === 'de')
      ? (englishStudentName || item.studentName)
      : (stObj?.displayNameAr || stObj?.nameAr || item.studentName);

    if (lang === 'en') {
      const enG = getTimeBasedGreeting('en', { recipientName: 'Dear Parent' });
      return `${enG}\n\nNotice of ${isSingle ? 'Lesson Payment Due' : 'Course Cycle Completion & Payment Due'} 📚\n\nStudent: ${studentDisplayName}\n${item.groupName ? `Group: ${item.groupName}${recTagEn}\n` : ''}Amount Due: ${money21(item.amountDue)} ${currency} (${noticeLessonCount} lesson${noticeLessonCount > 1 ? 's' : ''})\n\nCompleted Lesson Dates:\n${datesFormatted}\n\nThank you for your cooperation!`;
    }

    if (lang === 'de') {
      const deG = getTimeBasedGreeting('de', { recipientName: 'Sehr geehrte Eltern' });
      return `${deG}\n\nBenachrichtigung über ${isSingle ? 'Lektionsfälligkeit' : 'Kurssitzungsabschluss & Fälligkeit'} 📚\n\nSchüler/in: ${studentDisplayName}\n${item.groupName ? `Gruppe: ${item.groupName}${recTagDe}\n` : ''}Fälliger Betrag: ${money21(item.amountDue)} ${currency} (${noticeLessonCount} Lektion${noticeLessonCount > 1 ? 'en' : ''})\n\nAbgeschlossene Termine:\n${datesFormatted}\n\nVielen Dank für Ihre Zusammenarbeit!`;
    }

    const arG = getTimeBasedGreeting('ar', { style: 'egyptian' });
    return `${arG}\n\nإشعار ${isSingle ? 'استحقاق سداد الحصة الدراسية' : 'اكتمال الدورة الدراسية واستحقاق السداد'} 📚\n\nالطالب/ة: ${studentDisplayName}\n${item.groupName ? `المجموعة: ${item.groupName}${recTagAr}\n` : ''}المبلغ المستحق: ${money21(item.amountDue)} ${currency} (${noticeLessonCount > 1 ? `عدد ${noticeLessonCount} حصص` : 'حصة واحدة'})\n\nتاريخ الحصص المكتملة:\n${datesFormatted}\n\nشاكرين ومقدرين حسن تعاونكم معنا للتسديد.`;
  };

  const handleCopyMessage = async (msg: string) => {
    if (!(await copyText(msg))) { triggerToast(_t('تعذّر النسخ — انسخ النص يدوياً', 'Copy failed — copy the text manually', 'Kopieren fehlgeschlagen – Text manuell kopieren')); return; }
    setCopiedSuccess(true);
    setTimeout(() => setCopiedSuccess(false), 2500);
  };

  const handleOpenWhatsApp = async (phone: string, msg: string) => {
    const stName = selectedCycleForWhatsApp?.studentName || 'طالب';
    await saveToPhoneSubfolderAndRegister({
      title: `إشعار استحقاق سداد (واتساب): ${stName}`,
      fileName: `Payment_Notice_${stName}_${formatLocalDate()}_${formatLocalTimeCompact()}.txt`,
      category: 'finance',
      actionType: 'whatsapp',
      format: 'txt',
      textContent: msg,
      studentId: selectedCycleForWhatsApp?.studentId,
      studentName: stName,
      groupId: selectedCycleForWhatsApp?.groupId,
      groupName: selectedCycleForWhatsApp?.groupName,
      recipientPhone: phone,
      showNativeToast: true
    });
    const url = buildWhatsAppUrl(phone, msg);
    openWhatsAppUrl(url);
  };

  return (
    <div className="space-y-2 sm:space-y-2.5 font-sans w-full">
      {/* Auto Payment Detection — Phase 1 (2026-12-11): manual InstaPay
          scan + one confirmation card per transfer. Recording happens
          ONLY from the teacher's tap, via the existing markCyclePaymentPaid
          path — never automatically. */}
      <AutoPaymentDetectionCard
        students={students}
        dueCycles={dueCycles}
        financeAccounts={financeAccounts}
        markCyclePaymentPaid={markCyclePaymentPaid}
        triggerToast={triggerToast}
        _t={_t}
      />
      {/* 1. TABS STRIP (HOD HUB STYLE) + COMPACT PREPAID BUTTON */}
      <div className="flex w-full items-center justify-between gap-1 sm:gap-1.5 bg-surface p-1 rounded-xl border border-surface-border shadow-2xs">
        {/* Tabs */}
        <div className="flex items-center gap-1 flex-1 min-w-0 overflow-x-auto no-scrollbar">
          {[
            {
              id: 'cycles' as const,
              title: _t('الدورات', 'Due Cycles', 'Fällige Zyklen'),
              icon: Clock,
            },
            {
              id: 'single_lessons' as const,
              title: _t('فردية', 'Single Lessons', 'Einzellektionen'),
              icon: BookOpen,
            },
            {
              id: 'in_progress' as const,
              title: _t('مرنة', 'In-Progress', 'Laufend'),
              icon: Sparkles,
            },
            {
              id: 'history' as const,
              title: _t('السجل', 'History', 'Historie'),
              icon: History,
            },
          ].map((tab) => {
            const isActive = activeTab === tab.id;
            const Icon = tab.icon;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`relative h-11 flex items-center justify-center rounded-lg transition-all duration-200 cursor-pointer select-none ${
                  isActive
                    ? 'bg-primary text-white px-2.5 sm:px-3 gap-1.5 shadow-xs font-black shrink-0'
                    : 'flex-1 min-w-0 text-text-muted hover:bg-surface-hover hover:text-text-main'
                }`}
                title={tab.title}
                aria-label={tab.title}
              >
                <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                {isActive && (
                  <span className="text-[11px] font-bold whitespace-nowrap overflow-hidden">
                    {tab.title}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Small Prepaid Button */}
        <button
          type="button"
          onClick={() => openAdvanceModal()}
          className="h-11 px-2.5 sm:px-3 bg-primary-soft hover:bg-primary/20 active:scale-95 text-primary border border-primary-border rounded-lg text-xs font-black flex items-center gap-1.5 shrink-0 transition-all cursor-pointer"
          title={_t('سداد حصص مقدماً (Prepaid)', 'Prepaid Lessons', 'Vorauszahlung')}
        >
          <Coins className="w-3.5 h-3.5 text-primary shrink-0" />
          <span className="text-[11px] font-bold hidden xs:inline whitespace-nowrap">
            {_t('دفع مقدم', 'Prepaid', 'Voraus')}
          </span>
        </button>
      </div>

      {/* 2. COMPACT SEARCH & FILTER BAR (SINGLE ULTRA-SLIM ROW) */}
      <div className="flex items-center gap-1.5 p-1 bg-surface rounded-xl border border-surface-border shadow-2xs text-xs">
        {/* Live Search */}
        <div className="relative flex-1 min-w-0">
          <Search className="w-3.5 h-3.5 text-text-muted absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder={_t('بحث...', 'Search...', 'Suchen...')}
            className="w-full h-11 pr-7 pl-6 bg-background border border-surface-border rounded-lg text-[11px] font-bold text-text-main placeholder:text-text-muted/60 focus:outline-none focus:ring-1 focus:ring-primary transition-all"
          />
          {searchTerm && (
            <button
              type="button"
              onClick={() => setSearchTerm('')}
              className="absolute left-1.5 top-1/2 -translate-y-1/2 p-0.5 text-text-muted hover:text-text-main rounded cursor-pointer"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        {/* Filter by Group */}
        {groups.length > 0 && (
          <select
            value={selectedGroupId}
            onChange={(e) => setSelectedGroupId(e.target.value)}
            className="h-11 px-1.5 bg-background border border-surface-border rounded-lg text-[11px] font-bold text-text-main focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer max-w-[85px] xs:max-w-[110px] sm:max-w-[140px] truncate"
            title={_t('تصفية حسب المجموعة', 'Filter by group', 'Nach Gruppe filtern')}
          >
            <option value="all">{_t('كل المجموعات', 'All Groups', 'Alle')}</option>
            {groups.filter(g => g && !isGone21(g) && !isArchived21(g)).map((g) => (
              <option key={g.id} value={g.id}>
                {g.name}
              </option>
            ))}
          </select>
        )}

        {/* Filter / Destination Account */}
        {activeTab === 'history' ? (
          <select
            value={historyAccountId}
            onChange={(e) => setHistoryAccountId(e.target.value)}
            className="h-11 px-1.5 bg-background border border-surface-border rounded-lg text-[11px] font-bold text-text-main focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer max-w-[90px] xs:max-w-[115px] sm:max-w-[150px] truncate"
            title={_t('تصفية حسب الخزينة', 'Filter by account', 'Nach Konto filtern')}
          >
            <option value="all">{_t('كل الحسابات', 'All Accounts', 'Alle Konten')}</option>
            {financeAccounts.filter((a) => !isGone21(a) && isActive21(a.isActive)).map((acc) => (
              <option key={acc.id} value={acc.id}>
                {normTok21(acc.type) === 'cash' ? '💵 ' : normTok21(acc.type) === 'wallet' ? '📱 ' : normTok21(acc.type) === 'bank' ? '🏦 ' : '💳 '}
                {acc.name}
              </option>
            ))}
          </select>
        ) : (
          financeAccounts.length > 0 && (
            <select
              value={selectedAccountId}
              onChange={(e) => setSelectedAccountId(e.target.value)}
              className="h-11 px-1.5 bg-background border border-surface-border rounded-lg text-[11px] font-bold text-text-main focus:outline-none focus:ring-1 focus:ring-primary cursor-pointer max-w-[90px] xs:max-w-[115px] sm:max-w-[150px] truncate"
              title={_t('الحساب الافتراضي للتحصيل', 'Default collection account', 'Standard-Konto')}
            >
              {financeAccounts.filter((a) => !isGone21(a) && isActive21(a.isActive)).map((acc) => (
                <option key={acc.id} value={acc.id}>
                  {normTok21(acc.type) === 'cash' ? '💵 ' : normTok21(acc.type) === 'wallet' ? '📱 ' : normTok21(acc.type) === 'bank' ? '🏦 ' : '💳 '}
                  {acc.name}
                </option>
              ))}
            </select>
          )
        )}
      </div>

      {/* ========================================================================= */}
      {/* PAYMENT CARDS SECTION (ON TOP)                                            */}
      {/* ========================================================================= */}

      {/* TAB 1: DUE PAYMENT CYCLES */}
      {activeTab === 'cycles' && (
        <div className="space-y-3">
          {filteredDueCycles.length === 0 ? (
            <div className="py-10 sm:py-16 text-center flex flex-col items-center justify-center space-y-3 bg-surface border border-surface-border rounded-2xl">
              <div className="relative mb-1">
                <div className="absolute inset-0 bg-primary/20 rounded-full blur-xl pointer-events-none" />
                <div className="w-14 h-14 bg-primary-soft text-primary rounded-2xl flex items-center justify-center mx-auto relative z-10 shadow-2xs border border-primary-border/30 rotate-2">
                  <CheckCircle2 className="w-7 h-7 -rotate-2" />
                </div>
              </div>
              <div className="space-y-1 relative z-10">
                <h3 className="text-sm sm:text-base font-black text-text-main tracking-tight">
                  {t('payments_no_due_title') || t('payments_no_due')}
                </h3>
                <p className="text-xs text-text-muted max-w-md mx-auto leading-relaxed">
                  {t('payments_no_due_desc') || t('payments_no_due_sub')}
                </p>
              </div>
            </div>
          ) : (
            <>
              {/* Bulk "mark all as paid": summary of the current FILTERED list
                  (all pages) + two-step confirm button. */}
              <div className="flex flex-wrap items-center gap-2 bg-surface border border-surface-border rounded-2xl px-3 py-2.5">
                <div className="flex-1 min-w-[140px] text-xs sm:text-sm font-black text-text-main">
                  {_t(
                    `${filteredDueCycles.length} دورة مستحقة — إجمالي ${totalAmountDue} EGP`,
                    `${filteredDueCycles.length} due cycles — total ${totalAmountDue} EGP`,
                    `${filteredDueCycles.length} fällige Zyklen — gesamt ${totalAmountDue} EGP`
                  )}
                </div>
                <button
                  type="button"
                  onClick={handleMarkAllPaid}
                  className={markAllPaidArmed
                    ? "min-h-11 px-3 bg-amber-500 hover:bg-amber-600 active:scale-95 text-white rounded-xl font-black text-xs shadow-2xs transition-all cursor-pointer flex items-center justify-center gap-1.5"
                    : "min-h-11 px-3 bg-primary hover:bg-primary-hover active:scale-95 text-white rounded-xl font-black text-xs shadow-2xs transition-all cursor-pointer flex items-center justify-center gap-1.5"}
                  title={markAllPaidArmed
                    ? _t('اضغط مرة أخرى للتأكيد', 'Tap again to confirm', 'Zum Bestätigen erneut tippen')
                    : _t('تعليم كل الدورات الظاهرة كمدفوعة', 'Mark all shown cycles as paid', 'Alle angezeigten Zyklen als bezahlt markieren')}
                >
                  <CheckCheck className="w-4 h-4 stroke-[3] shrink-0" />
                  <span>
                    {markAllPaidArmed
                      ? _t(
                          `تأكيد؟ تعليم ${bulkPayableCycles.length} دورة مدفوعة — ${bulkPayableTotal} EGP`,
                          `Confirm? Mark ${bulkPayableCycles.length} cycles as paid — ${bulkPayableTotal} EGP`,
                          `Bestätigen? ${bulkPayableCycles.length} Zyklen als bezahlt markieren — ${bulkPayableTotal} EGP`
                        )
                      : _t('تعليم الكل كمدفوع', 'Mark all as paid', 'Alle als bezahlt markieren')}
                  </span>
                </button>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5 sm:gap-3">
                {paginatedDueCycles.map((item, idx) => {
                const studentAdvanceInfo = getAdvanceBadgeInfo(students.find(s => s.id === item.studentId), item.studentId, payments, lessons, undefined, groups);
                const targetAccountId = getCardAccountId(item.id, item.groupId);
                const grp = groups.find(g => g.id === item.groupId);
                const duration = grp?.duration || 60;
                const rawDate = item.lessonDates[item.lessonDates.length - 1] || item.lessonDates[0] || todayStr;
                const cleanDate = extractCleanDate(item.lessonDates.length > 0 ? item.lessonDates : rawDate);
                const latestSessionNum = (() => {
                  if (!item.lessonDates || item.lessonDates.length === 0) return item.cycleLength;
                  const lastDate = item.lessonDates[item.lessonDates.length - 1];
                  const match = lastDate.match(/Session (\d+)\//);
                  if (match) return parseInt(match[1], 10);
                  return Math.min(item.cycleLength, item.lessonDates.length);
                })();

                const sessionText = item.cycleLength > 1 
                  ? `${latestSessionNum}/${item.cycleLength}`
                  : '1/1';

                return (
                  <div
                    key={`${item.id}_${idx}`}
                    className="bg-surface p-3 rounded-[16px] border border-surface-border hover:border-primary/40 transition-all shadow-2xs space-y-2 flex flex-col justify-between"
                  >
                    {/* 1. CARD HEADER */}
                    <div className="flex items-baseline justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => openStudentGroup(item.studentId, item.groupId, item.groupName)}
                          className="min-w-0 flex-1 text-sm font-black text-text-main truncate hover:text-primary hover:underline text-right cursor-pointer bg-transparent border-0 p-0"
                          title="عرض مجموعة الطالب"
                        >
                          {item.studentName}
                        </button>
                        {(() => {
                          const itemSt = students.find(s => s.id === item.studentId || (s.name && item.studentName && s.name.trim().toLowerCase() === item.studentName.trim().toLowerCase()));
                          const itemRec = itemSt?.scheduleRecurrence || groups.find(g => g.id === item.groupId)?.scheduleRecurrence;
                          return (
                            <span 
                              onClick={() => openStudentGroup(item.studentId, item.groupId, item.groupName)}
                              className="px-1.5 py-0.5 rounded-full bg-surface-hover text-text-muted text-[10px] font-bold shrink-0 truncate max-w-[140px] border border-surface-border/40 cursor-pointer hover:bg-primary-soft hover:text-primary transition-colors"
                              title="عرض تفاصيل المجموعة"
                            >
                              {item.groupName}
                              {itemRec === 'biweekly_a' && ' 🅰️'}
                              {itemRec === 'biweekly_b' && ' 🅱️'}
                            </span>
                          );
                        })()}
                      </div>
                      <div className="text-right shrink-0">
                        <span className="text-base sm:text-lg font-black text-primary font-mono leading-none">
                          {money21(item.amountDue)}
                        </span>
                        <span className="text-[10.5px] font-bold text-text-muted ml-1">
                          {currency}
                        </span>
                      </div>
                    </div>

                    {/* 2. ACCOUNT & CREDITS ROW */}
                    {(studentAdvanceInfo.remainingAdvanceLessons > 0 || financeAccounts.length > 0) && (
                      <div className="flex items-center justify-between gap-2 min-h-9">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {studentAdvanceInfo.remainingAdvanceLessons > 0 && (
                            <span className="h-6 px-1.5 rounded-md bg-primary-soft text-primary font-bold text-[9.5px] border border-primary-border flex items-center gap-1 shrink-0">
                              <Coins className="w-2.5 h-2.5 text-primary shrink-0" />
                              <span>{studentAdvanceInfo.remainingAdvanceLessons} {_t('حصص رصيد', 'credits', 'Guthaben')}</span>
                            </span>
                          )}
                        </div>

                        {/* 6. ACCOUNT INLINE CHIP */}
                        {financeAccounts.length > 0 && (
                          <div className="relative inline-flex items-center shrink-0">
                            <select
                              value={targetAccountId}
                              onChange={(e) => setCardAccountMap(prev => ({ ...prev, [item.id]: e.target.value }))}
                              className="h-9 pl-1.5 pr-4 bg-surface-hover/80 hover:bg-surface-hover border border-surface-border rounded-lg text-[10.5px] font-bold text-text-muted hover:text-text-main appearance-none cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors max-w-[130px] truncate"
                              title={_t('تغيير حساب الإيداع', 'Change deposit account', 'Konto ändern')}
                            >
                              {financeAccounts.filter(a => !isGone21(a) && isActive21(a.isActive)).map(acc => (
                                <option key={acc.id} value={acc.id}>
                                  {normTok21(acc.type) === 'cash' ? '💵' : normTok21(acc.type) === 'wallet' ? '📱' : normTok21(acc.type) === 'bank' ? '🏦' : '💳'} {acc.name}
                                </option>
                              ))}
                            </select>
                            <ChevronDown className="w-2.5 h-2.5 text-text-muted absolute right-1 pointer-events-none" />
                          </div>
                        )}
                      </div>
                    )}

                    {/* 3. LESSON INFO ROW */}
                    <div className="flex items-center gap-3 text-[11px] font-mono text-text-muted">
                      <span className="flex items-center gap-1 shrink-0">
                        <span>📅</span>
                        <span>{cleanDate}</span>
                      </span>
                      <span className="flex items-center gap-1 shrink-0">
                        <span>📖</span>
                        <span>Session {sessionText}</span>
                      </span>
                      <span className="flex items-center gap-1 shrink-0">
                        <span>⏱</span>
                        <span>{duration}m</span>
                      </span>
                    </div>

                    {/* Review20 money P1: incomplete historical price warning */}
                    {item.needsPricingReview && (
                      <p className="text-[10.5px] font-bold text-amber-600 dark:text-amber-400 bg-amber-500/10 border border-amber-500/30 rounded-lg px-2 py-1.5" role="alert">
                        {_t('⚠️ سعر بعض الحصص غير معروف — المبلغ المعروض ناقص ولا يمكن تعليمه مدفوعاً حتى تسجيل السعر', '⚠️ Some lesson fees are unknown — the shown amount is incomplete and cannot be marked paid until the price is recorded', '⚠️ Einige Preise sind unbekannt – der Betrag ist unvollständig')}
                        {item.pricingReviewReason ? <span className="block font-semibold opacity-80">{item.pricingReviewReason}</span> : null}
                      </p>
                    )}

                    {/* 5. PROGRESS BAR (SHOW ONLY IF TOTAL LESSONS > 1) */}
                    {item.cycleLength > 1 && (
                      <div className="w-full h-1 bg-surface-hover rounded-full overflow-hidden">
                        <div className="h-full bg-primary rounded-full w-full" />
                      </div>
                    )}

                    {/* 7. ACTION BUTTONS: [ PAID ] + [ Parent Icon ] [ Advance Icon ] [ Exempt Icon ] */}
                    <div className="flex items-center gap-1.5 pt-1">
                      {/* PAID button (Primary, full width) */}
                      <button
                        type="button"
                        onClick={() => handleMarkPaid(item)}
                        disabled={!!item.needsPricingReview}
                        className="flex-1 h-11 px-3 bg-primary hover:bg-primary-hover active:scale-95 text-white rounded-xl font-black text-xs shadow-2xs transition-all cursor-pointer flex items-center justify-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed"
                        title={item.needsPricingReview ? _t('سعر بعض الحصص غير معروف — سجّل السعر أولاً', 'Some lesson fees are unknown — record the price first', 'Einige Preise sind unbekannt') : t('payments_paid_btn')}
                      >
                        <Check className="w-4 h-4 stroke-[3] shrink-0" />
                        <span>{_t('تم السداد', 'PAID', 'Bezahlt')}</span>
                      </button>

                      {/* Parent WhatsApp button (Icon only) */}
                      <button
                        type="button"
                        disabled={!!item.needsPricingReview}
                        onClick={() => setSelectedCycleForWhatsApp(item)}
                        className="w-11 h-11 shrink-0 bg-surface hover:bg-primary-soft text-text-muted hover:text-primary active:scale-95 border border-surface-border hover:border-primary-border rounded-xl transition-all cursor-pointer flex items-center justify-center"
                        title={t('payments_parent_notice')}
                      >
                        <Send className="w-4 h-4 shrink-0" />
                      </button>

                      {/* Advance button (Icon only) */}
                      <button
                        type="button"
                        onClick={() => openAdvanceModal(item.studentId)}
                        className="w-11 h-11 shrink-0 bg-surface hover:bg-primary-soft text-text-muted hover:text-primary active:scale-95 border border-surface-border hover:border-primary-border rounded-xl transition-all cursor-pointer flex items-center justify-center"
                        title={_t('تسجيل حصص مدفوعة مقدماً', 'Pay lessons in advance', 'Vorauszahlung')}
                      >
                        <Coins className="w-4 h-4 shrink-0" />
                      </button>

                      {/* Partial / discount button (Icon only) */}
                      <button
                        type="button"
                        disabled={!!item.needsPricingReview}
                        onClick={() => { setPartialModalCycle(item); setPartialCash(''); setPartialDiscount(''); }}
                        className="w-11 h-11 shrink-0 bg-surface hover:bg-primary-soft text-text-muted hover:text-primary active:scale-95 border border-surface-border hover:border-primary-border rounded-xl transition-all cursor-pointer flex items-center justify-center disabled:opacity-40"
                        title={_t('سداد جزئي أو خصم', 'Partial payment or discount', 'Teilzahlung oder Rabatt')}
                        aria-label={_t('سداد جزئي أو خصم', 'Partial payment or discount', 'Teilzahlung oder Rabatt')}
                      >
                        <Percent className="w-4 h-4 shrink-0" />
                      </button>

                      {/* Exempt button (Icon only) */}
                      <button
                        type="button"
                        onClick={() => {
                          setExemptModalCycle(item);
                          setExemptNotes('');
                        }}
                        className="w-11 h-11 shrink-0 bg-surface hover:bg-primary-soft text-text-muted hover:text-primary active:scale-95 border border-surface-border hover:border-primary-border rounded-xl transition-all cursor-pointer flex items-center justify-center"
                        title={_t('إعفاء من الدفع ومسح الاستحقاق', 'Exempt and clear due', 'Von Zahlung befreien')}
                      >
                        <ShieldX className="w-4 h-4 shrink-0" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <Pagination
              currentPage={safeCyclesPage}
              totalPages={totalCyclesPages}
              totalItems={filteredDueCycles.length}
              pageSize={cyclesPageSize}
              onPageChange={(page) => setCyclesPage(page)}
              onPageSizeChange={(size) => setCyclesPageSize(size)}
              pageSizeOptions={[9, 15, 24, 48]}
              itemName={_t('دورة مستحقة', 'due cycles', 'fällige Zyklen')}
              className="mt-3"
            />
          </>
          )}
        </div>
      )}

      {/* TAB 2: INDIVIDUAL DUE LESSONS */}
      {activeTab === 'single_lessons' && (
        <div className="space-y-3">
          {unpaidSingleLessons.length === 0 ? (
            <div className="py-10 sm:py-16 text-center flex flex-col items-center justify-center space-y-3 bg-surface border border-surface-border rounded-2xl">
              <div className="w-12 h-12 bg-primary-soft text-primary rounded-2xl flex items-center justify-center mx-auto shadow-2xs">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-sm sm:text-base font-black text-text-main">
                  {_t('لا توجد حصص فردية مستحقة السداد', 'No individual lessons due for payment', 'Keine fälligen Einzellektionen')}
                </h3>
                <p className="text-xs text-text-muted max-w-md mx-auto">
                  {_t('جميع الحصص الفردية مسددة بالكامل أو مضافة للدورات المستحقة.', 'All individual lessons are settled or tracked in cycles.', 'Alle Einzellektionen sind bezahlt.')}
                </p>
              </div>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5 sm:gap-3">
                {paginatedSingleLessons.map((lesson) => {
                // X-P1-7: no recorded price → no invented 200; the card shows '—'
                // (the due filter already keeps unpriced lessons out — this is
                // defence in depth, so no path can render a made-up amount).
                const due = lesson.amountDue !== undefined && lesson.amountDue !== null && typeof lesson.amountDue !== 'boolean' && money21(lesson.amountDue) > 0 ? money21(lesson.amountDue) : null;
                const paid = money21(lesson.amountPaid);
                const remaining = due === null ? null : Math.max(0, due - paid);
                const cardKey = `lesson_${lesson.id}`;
                const targetAccountId = getCardAccountId(cardKey, lesson.groupId);
                const student = students.find(s => s.id === lesson.studentId || s.name === lesson.studentName);
                const studentAdvanceInfo = getAdvanceBadgeInfo(student, lesson.studentId || student?.id, payments, lessons, undefined, groups);
                const cleanDate = extractCleanDate(formatDateDisplay(lesson.date));
                const duration = lesson.duration || 60;
                const displayName = lesson.studentName || student?.name || lesson.groupName || lesson.title;
                const groupLabel = lesson.groupName || (lesson.isQuickLesson ? _t('سريعة', 'Quick', 'Schnell') : _t('فردية', 'Private', 'Einzel'));

                return (
                  <div
                    key={lesson.id}
                    className="bg-surface p-3 rounded-[16px] border border-surface-border hover:border-primary/40 transition-all shadow-2xs space-y-2 flex flex-col justify-between"
                  >
                    {/* 1. CARD HEADER */}
                    <div className="flex items-baseline justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => openStudentGroup(lesson.studentId, lesson.groupId, lesson.groupName)}
                          className="min-w-0 flex-1 text-sm font-black text-text-main truncate hover:text-primary hover:underline text-right cursor-pointer bg-transparent border-0 p-0"
                          title="عرض مجموعة الطالب"
                        >
                          {displayName}
                        </button>
                        <span 
                          onClick={() => openStudentGroup(lesson.studentId, lesson.groupId, lesson.groupName)}
                          className="px-1.5 py-0.5 rounded-full bg-surface-hover text-text-muted text-[10px] font-bold shrink-0 truncate max-w-[120px] border border-surface-border/40 cursor-pointer hover:bg-primary-soft hover:text-primary transition-colors"
                          title="عرض تفاصيل المجموعة"
                        >
                          {groupLabel}
                        </span>
                      </div>
                      <div className="text-right shrink-0">
                        <span className="text-base sm:text-lg font-black text-primary font-mono leading-none">
                          {remaining ?? '—'}
                        </span>
                        <span className="text-[10.5px] font-bold text-text-muted ml-1">
                          {remaining === null ? _t('سعر ناقص', 'no price', 'kein Preis') : currency}
                        </span>
                      </div>
                    </div>

                    {/* 2. ACCOUNT & CREDITS ROW */}
                    {(studentAdvanceInfo.remainingAdvanceLessons > 0 || financeAccounts.length > 0) && (
                      <div className="flex items-center justify-between gap-2 min-h-9">
                        <div className="flex items-center gap-1.5 min-w-0">
                          {studentAdvanceInfo.remainingAdvanceLessons > 0 && (
                            <span className="h-6 px-1.5 rounded-md bg-primary-soft text-primary font-bold text-[9.5px] border border-primary-border flex items-center gap-1 shrink-0">
                              <Coins className="w-2.5 h-2.5 text-primary shrink-0" />
                              <span>{studentAdvanceInfo.remainingAdvanceLessons} {_t('حصص رصيد', 'credits', 'Guthaben')}</span>
                            </span>
                          )}
                        </div>

                        {/* 6. ACCOUNT INLINE CHIP */}
                        {financeAccounts.length > 0 && (
                          <div className="relative inline-flex items-center shrink-0">
                            <select
                              value={targetAccountId}
                              onChange={(e) => setCardAccountMap(prev => ({ ...prev, [cardKey]: e.target.value }))}
                              className="h-9 pl-1.5 pr-4 bg-surface-hover/80 hover:bg-surface-hover border border-surface-border rounded-lg text-[10.5px] font-bold text-text-muted hover:text-text-main appearance-none cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-colors max-w-[130px] truncate"
                              title={_t('تغيير حساب الإيداع', 'Change deposit account', 'Konto ändern')}
                            >
                              {financeAccounts.filter(a => !isGone21(a) && isActive21(a.isActive)).map(acc => (
                                <option key={acc.id} value={acc.id}>
                                  {normTok21(acc.type) === 'cash' ? '💵' : normTok21(acc.type) === 'wallet' ? '📱' : normTok21(acc.type) === 'bank' ? '🏦' : '💳'} {acc.name}
                                </option>
                              ))}
                            </select>
                            <ChevronDown className="w-2.5 h-2.5 text-text-muted absolute right-1 pointer-events-none" />
                          </div>
                        )}
                      </div>
                    )}

                    {/* 3. LESSON INFO ROW */}
                    <div className="flex items-center gap-3 text-[11px] font-mono text-text-muted">
                      <span className="flex items-center gap-1 shrink-0">
                        <span>📅</span>
                        <span>{cleanDate}</span>
                      </span>
                      <span className="flex items-center gap-1 shrink-0">
                        <span>📖</span>
                        <span>Session 1/1</span>
                      </span>
                      <span className="flex items-center gap-1 shrink-0">
                        <span>⏱</span>
                        <span>{duration}m</span>
                      </span>
                    </div>

                    {/* 5. PROGRESS BAR: HIDE COMPLETELY FOR 1 LESSON (RULE 5) */}

                    {/* 7. ACTION BUTTONS: [ PAID ] + [ Parent Icon ] [ Advance Icon ] [ Exempt Icon ] */}
                    <div className="flex items-center gap-1.5 pt-1">
                      {/* PAID button (Primary, full width) */}
                      <button
                        type="button"
                        onClick={() => handleMarkSingleLessonPaid(lesson)}
                        className="flex-1 h-11 px-3 bg-primary hover:bg-primary-hover active:scale-95 text-white rounded-xl font-black text-xs shadow-2xs transition-all cursor-pointer flex items-center justify-center gap-1.5"
                        title={_t('سداد الحصة الآن', 'Mark Lesson as Paid', 'Als bezahlt markieren')}
                      >
                        <Check className="w-4 h-4 stroke-[3] shrink-0" />
                        <span>{_t('تم السداد', 'PAID', 'Bezahlt')}</span>
                      </button>

                      {/* Parent WhatsApp button (Icon only) */}
                      <button
                        type="button"
                        onClick={() => handleSingleLessonWhatsApp(lesson)}
                        className="w-11 h-11 shrink-0 bg-surface hover:bg-primary-soft text-text-muted hover:text-primary active:scale-95 border border-surface-border hover:border-primary-border rounded-xl transition-all cursor-pointer flex items-center justify-center"
                        title={t('payments_parent_notice')}
                      >
                        <Send className="w-4 h-4 shrink-0" />
                      </button>

                      {/* Advance button (Icon only) */}
                      <button
                        type="button"
                        onClick={() => openAdvanceModal(lesson.studentId || student?.id || '')}
                        className="w-11 h-11 shrink-0 bg-surface hover:bg-primary-soft text-text-muted hover:text-primary active:scale-95 border border-surface-border hover:border-primary-border rounded-xl transition-all cursor-pointer flex items-center justify-center"
                        title={_t('تسجيل حصص مدفوعة مقدماً', 'Pay lessons in advance', 'Vorauszahlung')}
                      >
                        <Coins className="w-4 h-4 shrink-0" />
                      </button>

                      {/* Exempt button (Icon only) */}
                      <button
                        type="button"
                        onClick={() => {
                          setExemptModalLesson(lesson);
                          setExemptNotes('');
                        }}
                        className="w-11 h-11 shrink-0 bg-surface hover:bg-primary-soft text-text-muted hover:text-primary active:scale-95 border border-surface-border hover:border-primary-border rounded-xl transition-all cursor-pointer flex items-center justify-center"
                        title={_t('إعفاء من الدفع ومسح الحصة', 'Exempt and clear lesson', 'Lektion befreien')}
                      >
                        <ShieldX className="w-4 h-4 shrink-0" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            <Pagination
              currentPage={safeSingleLessonsPage}
              totalPages={totalSingleLessonsPages}
              totalItems={unpaidSingleLessons.length}
              pageSize={singleLessonsPageSize}
              onPageChange={(page) => setSingleLessonsPage(page)}
              onPageSizeChange={(size) => setSingleLessonsPageSize(size)}
              pageSizeOptions={[9, 15, 24, 48]}
              itemName={_t('حصة فردية مستحقة', 'due single lessons', 'fällige Einzellektionen')}
              className="mt-3"
            />
          </>
          )}
        </div>
      )}

      {/* TAB 3: IN-PROGRESS / PRORATED BILLING */}
      {activeTab === 'in_progress' && (
        <div className="space-y-3">
          <div className="bg-surface-hover/30 p-3 rounded-xl border border-surface-border flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-primary shrink-0" />
            <p className="text-xs text-text-muted">
              {_t('يمكنك إنهاء الدورة الحالية للطالب قبل موعدها وإصدار فاتورة نسبية حسب عدد الحصص المحضورة بالفعل.', 'End current cycle early and bill proportionally based on attended lessons.', 'Zyklus vorzeitig beenden und anteilig abrechnen.')}
            </p>
          </div>

          {filteredInProgressCycles.length === 0 ? (
            <div className="bg-surface p-8 rounded-2xl text-center border border-surface-border">
              <p className="text-xs text-text-muted font-bold">
                {t('auto_there_are_currently_no_student')}
              </p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5 sm:gap-3">
                {paginatedInProgressCycles.map((item, idx) => (
                  <div key={`${item.id}_${idx}`} className="bg-surface border border-surface-border hover:border-primary/40 transition-all p-3 rounded-[16px] space-y-2 shadow-2xs flex flex-col justify-between">
                    <div className="flex items-baseline justify-between gap-2">
                      <div className="flex items-center gap-1.5 min-w-0 flex-1">
                        <button
                          type="button"
                          onClick={() => openStudentGroup(item.studentId, item.groupId, item.groupName)}
                          className="min-w-0 flex-1 text-sm font-black text-text-main truncate hover:text-primary hover:underline text-right cursor-pointer bg-transparent border-0 p-0"
                          title="عرض مجموعة الطالب"
                        >
                          {item.studentName}
                        </button>
                        {(() => {
                          const itemSt = students.find(s => s.id === item.studentId || (s.name && item.studentName && s.name.trim().toLowerCase() === item.studentName.trim().toLowerCase()));
                          const itemRec = itemSt?.scheduleRecurrence || groups.find(g => g.id === item.groupId)?.scheduleRecurrence;
                          return (
                            <span 
                              onClick={() => openStudentGroup(item.studentId, item.groupId, item.groupName)}
                              className="px-1.5 py-0.5 rounded-full bg-surface-hover text-text-muted text-[10px] font-bold shrink-0 truncate max-w-[140px] border border-surface-border/40 cursor-pointer hover:bg-primary-soft hover:text-primary transition-colors"
                              title="عرض تفاصيل المجموعة"
                            >
                              {item.groupName}
                              {itemRec === 'biweekly_a' && ' 🅰️'}
                              {itemRec === 'biweekly_b' && ' 🅱️'}
                            </span>
                          );
                        })()}
                      </div>
                      <div className="text-right shrink-0">
                        <span className="text-base sm:text-lg font-black text-primary font-mono leading-none">
                          {money21(item.amountDue)}
                        </span>
                        <span className="text-[10.5px] font-bold text-text-muted ml-1">
                          {currency}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center justify-between text-[11px] font-mono text-text-muted">
                      <span className="flex items-center gap-1">
                        <span>📖</span>
                        <span>{item.lessonDates.length} / {item.cycleLength} {t('auto_lessons')}</span>
                      </span>
                      <span className="text-[10px] text-text-muted font-bold">
                        {Math.round((item.lessonDates.length / Math.max(1, item.cycleLength)) * 100)}%
                      </span>
                    </div>

                    {item.cycleLength > 1 && (
                      <div className="w-full h-1 bg-surface-hover rounded-full overflow-hidden">
                        <div 
                          className="h-full bg-primary rounded-full" 
                          style={{ width: `${Math.min(100, Math.round((item.lessonDates.length / Math.max(1, item.cycleLength)) * 100))}%` }}
                        />
                      </div>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setProrateModalItem(item);
                        setProrateScope('existing');
                        setCustomProrateAmount(money21(item.amountDue));
                        setProrateAccountId(getCardAccountId(item.id, item.groupId));
                      }}
                      className="w-full h-[42px] bg-primary-soft text-primary hover:bg-primary/20 active:scale-95 transition-all text-xs font-black rounded-xl border border-primary-border flex items-center justify-center gap-1.5 cursor-pointer"
                    >
                      <Sparkles className="w-3.5 h-3.5 text-primary" />
                      <span>{t('auto_force_cycle_bill')}</span>
                    </button>
                  </div>
                ))}
              </div>

              <Pagination
                currentPage={safeInProgressPage}
                totalPages={totalInProgressPages}
                totalItems={filteredInProgressCycles.length}
                pageSize={inProgressPageSize}
                onPageChange={(page) => setInProgressPage(page)}
                onPageSizeChange={(size) => setInProgressPageSize(size)}
                pageSizeOptions={[9, 15, 24, 48]}
                itemName={_t('دورة مرنة', 'in-progress cycles', 'laufende Zyklen')}
                className="mt-3"
              />
            </>
          )}
        </div>
      )}

      {/* TAB 4: PAYMENT HISTORY */}
      {activeTab === 'history' && (
        <div className="space-y-3">
          {filteredPaidHistory.length === 0 ? (
            <div className="bg-surface p-10 rounded-2xl border border-surface-border text-center space-y-1">
              <p className="text-sm font-bold text-text-main">{t('payments_no_history')}</p>
              <p className="text-xs text-text-muted/70">{t('payments_history_sub')}</p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3.5">
                {paginatedPaidHistory.map(p => {
                  const targetAcc = financeAccounts.find(a => a.id === p.financeAccountId);

                  return (
                    <div
                      key={p.id}
                      className="bg-surface p-4 sm:p-5 rounded-2xl border border-surface-border hover:border-primary/40 flex flex-col justify-between gap-3 shadow-2xs hover:shadow-xs transition-all"
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <button
                            type="button"
                            onClick={() => openStudentGroup(p.studentId, p.groupId, p.groupName)}
                            className="min-w-0 flex-1 text-sm font-black text-text-main truncate hover:text-primary hover:underline text-right cursor-pointer bg-transparent border-0 p-0"
                            title="عرض مجموعة الطالب"
                          >
                            {p.studentName}
                          </button>
                          <div className="flex items-center gap-1 min-w-0">
                            {normTok21(p.paymentType) === 'advance_payment' && (
                              <span className="shrink-0 text-[10px] font-bold px-2 py-0.5 rounded-md bg-primary-soft text-primary border border-primary-border flex items-center gap-1">
                                <Coins className="w-3 h-3 text-primary" />
                                <span>{_t('سداد مقدم', 'Advance', 'Voraus')} ({p.bundleSize || 1} {_t('حصص', 'lessons', 'Lekt.')})</span>
                              </span>
                            )}
                            <span 
                              onClick={() => openStudentGroup(p.studentId, p.groupId, p.groupName)}
                              className="min-w-0 truncate max-w-[120px] text-[10px] font-bold px-2 py-0.5 rounded-md bg-surface-hover text-text-muted cursor-pointer hover:bg-primary-soft hover:text-primary transition-colors"
                              title="عرض تفاصيل المجموعة"
                            >
                              {p.groupName}
                            </span>
                          </div>
                        </div>

                        {p.lessonDates && p.lessonDates.length > 0 && (
                          <div className="flex flex-wrap items-center gap-1 pt-0.5">
                            {p.lessonDates.map((d, i) => (
                              <span key={i} className="text-[10px] font-mono bg-surface-hover/80 px-2 py-0.5 rounded border border-surface-border text-text-main">
                                {formatLessonDateChip(d)}
                              </span>
                            ))}
                          </div>
                        )}

                        {/* Account Paid Into Badge */}
                        <div className="flex items-center gap-1.5 text-xs text-text-muted pt-1">
                          <Landmark className="w-3.5 h-3.5 text-primary shrink-0" />
                          <span className="font-bold text-text-main">
                            {_t('أودع في:', 'Deposited into:', 'Eingezahlt in:')}
                          </span>
                          <span className="px-2 py-0.5 rounded-md bg-primary-soft text-primary font-bold text-[11px]">
                            {targetAcc?.name || _t('الخزينة الرئيسية (كاش)', 'Main Cash', 'Hauptkasse')}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center justify-between pt-2.5 border-t border-surface-border">
                        <span className="text-[11px] text-text-muted">
                          {t('payments_paid_on')}: {p.paidDate || p.dueDate}
                        </span>
                        <span className="text-sm font-black text-primary font-mono flex items-center gap-1">
                          <Check className="w-3.5 h-3.5 stroke-[3]" />
                          <span>{money21(p.amountPaid)} {currency}</span>
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>

              <Pagination
                currentPage={safeHistoryPage}
                totalPages={totalHistoryPages}
                totalItems={filteredPaidHistory.length}
                pageSize={historyPageSize}
                onPageChange={(page) => setHistoryPage(page)}
                onPageSizeChange={(size) => setHistoryPageSize(size)}
                pageSizeOptions={[9, 15, 24, 48]}
                itemName={_t('سجل سداد', 'payment records', 'Zahlungseinträge')}
                className="mt-3"
              />
            </>
          )}
        </div>
      )}

      {/* ========================================================================= */}
      {/* FINANCIAL SUMMARY & STATISTICS SECTION (ON BOTTOM)                        */}
      {/* ========================================================================= */}
      <div className="pt-6 border-t border-surface-border space-y-3.5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-xl bg-primary-soft text-primary flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-black text-text-main">
                {_t('الملخص المالي ومؤشرات التحصيل', 'Financial Summary & Collection Metrics', 'Finanzübersicht & Kennzahlen')}
              </h3>
              <p className="text-[11px] text-text-muted">
                {_t('إجمالي التحصيلات والمستحقات ومعدلات الإيراد اليومية والأسبوعية والشهرية', 'Totals of collections, pending dues, and revenue gains', 'Einnahmen, fällige Beträge und Ertragsraten')}
              </p>
            </div>
          </div>
        </div>

        {/* 4 Metric Cards Grid */}
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          {/* Collected */}
          <div className="bg-surface hover:bg-surface-hover transition-colors p-3.5 rounded-2xl border border-surface-border flex flex-col justify-between relative overflow-hidden shadow-2xs">
            <div className="absolute -right-2 -top-2 w-12 h-12 bg-primary/10 rounded-full blur-xl pointer-events-none" />
            <span className="text-[10px] font-black text-primary uppercase tracking-wider mb-1 flex items-center gap-1">
              <CheckCircle2 className="w-3.5 h-3.5 text-primary" />
              {t('payments_total_collected') || 'Collected'}
            </span>
            <div>
              <span className="text-lg sm:text-xl font-black text-primary font-mono">{monthlyTotal}</span>
              <span className="text-xs text-text-muted font-normal mr-1">{currency}</span>
            </div>
          </div>

          {/* Pending Due */}
          <div className="bg-surface hover:bg-surface-hover transition-colors p-3.5 rounded-2xl border border-surface-border flex flex-col justify-between relative overflow-hidden shadow-2xs">
            <div className="absolute -right-2 -top-2 w-12 h-12 bg-primary/10 rounded-full blur-xl pointer-events-none" />
            <span className="text-[10px] font-black text-text-muted uppercase tracking-wider mb-1 flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-primary" />
              {t('payments_total_pending') || 'Pending'}
            </span>
            <div>
              <span className="text-lg sm:text-xl font-black text-text-main font-mono">{totalAmountDue}</span>
              <span className="text-xs text-text-muted font-normal mr-1">{currency}</span>
            </div>
          </div>

          {/* Overdue / Postponed */}
          <div className="bg-surface hover:bg-surface-hover transition-colors p-3.5 rounded-2xl border border-surface-border flex flex-col justify-between relative overflow-hidden shadow-2xs">
            <div className="absolute -right-2 -top-2 w-12 h-12 bg-primary/10 rounded-full blur-xl pointer-events-none" />
            <span className="text-[10px] font-black text-text-muted uppercase tracking-wider mb-1 flex items-center gap-1">
              <AlertCircle className="w-3.5 h-3.5 text-primary" />
              {t('payments_overdue')}
            </span>
            <div>
              <span className="text-lg sm:text-xl font-black text-text-main font-mono">{overdueTotal}</span>
              <span className="text-xs text-text-muted font-normal mr-1">{currency}</span>
            </div>
          </div>

          {/* Expected Total */}
          <div className="bg-surface hover:bg-surface-hover transition-colors p-3.5 rounded-2xl border border-surface-border flex flex-col justify-between relative overflow-hidden shadow-2xs">
            <div className="absolute -right-2 -top-2 w-12 h-12 bg-primary/10 rounded-full blur-xl pointer-events-none" />
            <span className="text-[10px] font-black text-primary uppercase tracking-wider mb-1 flex items-center gap-1">
              <DollarSign className="w-3.5 h-3.5 text-primary" />
              {t('payments_expected')}
            </span>
            <div>
              <span className="text-lg sm:text-xl font-black text-primary font-mono">{totalAmountDue + monthlyTotal}</span>
              <span className="text-xs text-text-muted font-normal mr-1">{currency}</span>
            </div>
          </div>
        </div>

        {/* Interactive Revenue Overview Breakdown Card */}
        <div className="bg-surface border border-surface-border p-3.5 sm:p-4 rounded-2xl shadow-2xs relative overflow-hidden">
          <div className="flex items-center justify-between mb-2.5">
            <div className="flex items-center gap-1.5">
              <div className="p-1 bg-primary/10 rounded-lg">
                <TrendingUp className="w-4 h-4 text-primary" />
              </div>
              <h4 className="text-xs font-black text-text-main uppercase tracking-wider">
                {t('payments_revenue_overview')}
              </h4>
            </div>
            <span className="text-[11px] text-text-muted">
              {_t('انقر على أي فترة لعرض تفاصيل المعاملات المسددة', 'Click any period for detailed breakdown', 'Klicken für Details')}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => setSelectedGainPeriod('daily')}
              className="flex flex-col items-center p-2.5 bg-surface-hover/60 hover:bg-primary-soft transition-all rounded-xl border border-surface-border cursor-pointer group active:scale-95"
            >
              <span className="text-[10px] font-bold text-text-muted uppercase tracking-wider mb-1 group-hover:text-primary transition-colors">
                {t('payments_daily_gain_title') || 'Today'}
              </span>
              <span className="text-base sm:text-lg font-black text-text-main font-mono">
                {dailyTotal} <span className="text-xs font-normal text-text-muted">{currency}</span>
              </span>
              <div className="mt-1 flex items-center justify-center text-[9px] text-primary font-bold bg-primary-soft border border-primary-border/40 px-1.5 py-0.5 rounded-full">
                <TrendingUp className="w-2.5 h-2.5 mr-0.5" />
                <span>{dailyPayments.length} {_t('دفعات', 'payments', 'Zahl.')}</span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setSelectedGainPeriod('weekly')}
              className="flex flex-col items-center p-2.5 bg-surface-hover/60 hover:bg-primary-soft transition-all rounded-xl border border-surface-border cursor-pointer group active:scale-95"
            >
              <span className="text-[10px] font-bold text-text-muted uppercase tracking-wider mb-1 group-hover:text-primary transition-colors">
                {t('payments_weekly_gain_title') || 'Weekly'}
              </span>
              <span className="text-base sm:text-lg font-black text-text-main font-mono">
                {weeklyTotal} <span className="text-xs font-normal text-text-muted">{currency}</span>
              </span>
              <div className="mt-1 flex items-center justify-center text-[9px] text-primary font-bold bg-primary-soft border border-primary-border/40 px-1.5 py-0.5 rounded-full">
                <TrendingUp className="w-2.5 h-2.5 mr-0.5" />
                <span>{weeklyPayments.length} {_t('دفعات', 'payments', 'Zahl.')}</span>
              </div>
            </button>

            <button
              type="button"
              onClick={() => setSelectedGainPeriod('monthly')}
              className="flex flex-col items-center p-2.5 bg-surface-hover/60 hover:bg-primary-soft transition-all rounded-xl border border-surface-border cursor-pointer group active:scale-95"
            >
              <span className="text-[10px] font-bold text-text-muted uppercase tracking-wider mb-1 group-hover:text-primary transition-colors">
                {t('payments_monthly_gain_title') || 'Monthly'}
              </span>
              <span className="text-base sm:text-lg font-black text-text-main font-mono">
                {monthlyTotal} <span className="text-xs font-normal text-text-muted">{currency}</span>
              </span>
              <div className="mt-1 flex items-center justify-center text-[9px] text-primary font-bold bg-primary-soft border border-primary-border/40 px-1.5 py-0.5 rounded-full">
                <TrendingUp className="w-2.5 h-2.5 mr-0.5" />
                <span>{monthlyPayments.length} {_t('دفعات', 'payments', 'Zahl.')}</span>
              </div>
            </button>
          </div>
        </div>
      </div>

      {/* WHATSAPP RECEIPT / NOTICE MODAL */}
      {selectedCycleForWhatsApp && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 pb-0">
          <div className="bg-surface rounded-t-[28px] sm:rounded-xl pb-safe-bottom sm:pb-0 mb-0 max-w-md w-full p-4 border border-surface-border shadow-2xl space-y-3.5 animate-scale-up">
            <div data-sheet-handle className="w-12 h-1.5 bg-surface-border rounded-full mx-auto mt-2 mb-1 sm:hidden shrink-0" />
            
            <div className="flex items-center justify-between">
              <h2 className="text-base font-black text-text-main flex items-center gap-2">
                <Send className="w-5 h-5 text-primary" />
                <span>{t('payments_parent_notice')}</span>
              </h2>
              <button
                onClick={() => setSelectedCycleForWhatsApp(null)}
                className="p-1.5 rounded-xl text-text-muted/70 hover:bg-surface-hover hover:text-text-main cursor-pointer transition-colors"
                title={_t('إغلاق', 'Close', 'Schließen')}
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Language Selector Bar */}
            <div className="flex items-center justify-between gap-1.5 p-1.5 bg-surface-hover rounded-xl border border-surface-border">
              <span className="text-[11px] font-bold text-text-muted flex items-center gap-1 px-1 shrink-0 select-none">
                <Globe className="w-3.5 h-3.5 text-primary shrink-0" />
                <span>{_t('لغة التقرير:', 'Report Language:', 'Sprache:')}</span>
              </span>
              <div className="flex items-center gap-1">
                {[
                  { code: 'ar' as const, label: 'العربية', flag: '🇪🇬' },
                  { code: 'de' as const, label: 'Deutsch', flag: '🇩🇪' },
                  { code: 'en' as const, label: 'English', flag: '🇬🇧' },
                ].map((opt) => {
                  const isActive = noticeLanguage === opt.code;
                  return (
                    <button
                      key={opt.code}
                      type="button"
                      onClick={() => {
                        setNoticeLanguage(opt.code);
                        setReportLanguage(opt.code);
                      }}
                      className={`px-2 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer flex items-center gap-1 active:scale-95 ${
                        isActive
                          ? 'bg-primary text-white shadow-2xs font-black'
                          : 'bg-surface hover:bg-surface-hover text-text-muted hover:text-text-main border border-surface-border'
                      }`}
                    >
                      <span className="text-[11px] leading-none">{opt.flag}</span>
                      <span>{opt.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Message Preview Box */}
            <div 
              dir={noticeLanguage === 'ar' ? 'rtl' : 'ltr'}
              className="p-3.5 bg-primary-soft/60 rounded-xl border border-primary-border text-text-main text-xs font-mono whitespace-pre-wrap leading-relaxed max-h-[45vh] overflow-y-auto"
            >
              {generateWhatsAppMessage(selectedCycleForWhatsApp, noticeLanguage)}
            </div>

            {/* Action Buttons */}
            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => handleCopyMessage(generateWhatsAppMessage(selectedCycleForWhatsApp, noticeLanguage))}
                className="flex-1 py-2.5 bg-surface-hover hover:bg-surface text-text-main rounded-xl font-bold text-xs cursor-pointer border border-surface-border flex items-center justify-center gap-1.5 transition-colors active:scale-95"
              >
                <span>{copiedSuccess ? `${t('reports_copied')} ✓` : t('payments_copy_text')}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  const student = students.find(s => s.id === selectedCycleForWhatsApp.studentId);
                  const resolved = resolveStudentWhatsAppContact(student, {
                    quickParentPhone: selectedCycleForWhatsApp.parentPhone
                  });
                  handleOpenWhatsApp(
                    resolved.contact || selectedCycleForWhatsApp.parentPhone || '',
                    generateWhatsAppMessage(selectedCycleForWhatsApp, noticeLanguage)
                  );
                }}
                className="flex-1 py-2.5 bg-primary hover:bg-primary-hover active:scale-95 text-white rounded-xl font-bold text-xs cursor-pointer shadow-sm flex items-center justify-center gap-1.5 transition-all"
              >
                <Send className="w-4 h-4" />
                <span>
                  {t('payments_open_whatsapp')}
                  {(() => {
                    const student = students.find(s => s.id === selectedCycleForWhatsApp.studentId);
                    const resolved = resolveStudentWhatsAppContact(student, {
                      quickParentPhone: selectedCycleForWhatsApp.parentPhone
                    });
                    return resolved.isUsername ? ` (${resolved.display})` : '';
                  })()}
                </span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* GAIN SUMMARY MODAL */}
      {selectedGainPeriod && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 pb-0">
          <div className="bg-surface rounded-t-[28px] sm:rounded-xl pb-safe-bottom sm:pb-0 mb-0 max-w-lg w-full p-4 border border-surface-border shadow-2xl space-y-4 animate-scale-up">
            <div data-sheet-handle className="w-12 h-1.5 bg-surface-border rounded-full mx-auto mt-3 mb-1 sm:hidden shrink-0" />
            <div className="flex items-center justify-between border-b border-surface-border pb-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-lg bg-primary-soft text-primary flex items-center justify-center font-bold">
                  <TrendingUp className="w-5 h-5" />
                </div>
                <div>
                  <h2 className="text-base font-black text-text-main">
                    {selectedGainPeriod === 'daily' && t('payments_daily_summary')}
                    {selectedGainPeriod === 'weekly' && t('payments_weekly_summary')}
                    {selectedGainPeriod === 'monthly' && t('payments_monthly_summary')}
                  </h2>
                  <p className="text-xs text-text-muted font-medium">
                    {t('payments_gain_summary_sub')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedGainPeriod(null)}
                className="p-2 rounded-xl text-text-muted/70 hover:bg-surface-hover cursor-pointer transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* TOTAL STAT CARD */}
            <div className="bg-primary-soft border border-primary-border text-text-main p-5 rounded-lg flex items-center justify-between">
              <div>
                <span className="text-[10px] font-extrabold text-text-muted uppercase tracking-wider block">{t('payments_total_gains')}</span>
                <div className="text-2xl font-black font-mono mt-0.5">
                  {selectedGainPeriod === 'daily' ? dailyTotal : selectedGainPeriod === 'weekly' ? weeklyTotal : monthlyTotal} <span className="text-sm font-normal text-text-muted">{currency}</span>
                </div>
              </div>
              <div className="text-right">
                <span className="text-[10px] font-extrabold text-text-muted uppercase tracking-wider block">{t('payments_paid_cycles')}</span>
                <div className="text-2xl font-black font-mono mt-0.5">
                  {selectedGainPeriod === 'daily' ? dailyPayments.length : selectedGainPeriod === 'weekly' ? weeklyPayments.length : monthlyPayments.length}
                </div>
              </div>
            </div>

            {/* LIST OF PAYMENTS IN THIS PERIOD */}
            <div className="space-y-2">
              <h3 className="text-[11px] font-extrabold uppercase tracking-wider text-text-muted/70">{t('payments_details_heading')}</h3>
              <div className="max-h-60 overflow-y-auto space-y-2 pr-1">
                {(selectedGainPeriod === 'daily' ? dailyPayments : selectedGainPeriod === 'weekly' ? weeklyPayments : monthlyPayments).length === 0 ? (
                  <div className="p-4 text-center text-xs text-text-muted/70 bg-surface-hover/50 rounded-lg border border-surface-border">
                    {t('payments_no_cycles_period')}
                  </div>
                ) : (
                  (selectedGainPeriod === 'daily' ? dailyPayments : selectedGainPeriod === 'weekly' ? weeklyPayments : monthlyPayments).map(p => (
                    <div
                      key={p.id}
                      className="p-3 bg-surface-hover/60 rounded-lg border border-surface-border flex items-center justify-between text-xs"
                    >
                      <div>
                        <div className="font-bold text-text-main">{p.studentName}</div>
                        <div className="text-[10px] text-text-muted/70 mt-0.5">{p.groupName} • {p.paidDate || p.dueDate}</div>
                      </div>
                      <div className="font-black font-mono text-primary text-sm">
                        +{money21(p.amountPaid)} {currency}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            <button
              type="button"
              onClick={() => setSelectedGainPeriod(null)}
              className="w-full py-2.5 bg-primary hover:bg-primary-hover text-white font-black rounded-xl text-xs transition-all cursor-pointer shadow-xs"
            >
              {t('close')}
            </button>
          </div>
        </div>
      )}

      {/* FORCE CYCLE / PRORATE MODAL */}
      {prorateModalItem && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 pb-0">
          <div className="bg-surface rounded-t-[28px] sm:rounded-xl pb-safe-bottom sm:pb-0 mb-0 max-w-md w-full p-4 border border-surface-border shadow-2xl space-y-4 animate-scale-up">
            <div data-sheet-handle className="w-12 h-1.5 bg-surface-border rounded-full mx-auto mt-3 mb-1 sm:hidden shrink-0" />
            <div className="flex items-center justify-between">
              <h2 className="text-base font-black text-text-main flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-primary" />
                <span>{t('auto_force_end_current_cycle_bill')}</span>
              </h2>
              <button
                onClick={() => setProrateModalItem(null)}
                className="p-1 rounded-xl text-text-muted/70 hover:bg-surface-hover cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="space-y-3.5">
              {/* Student info card */}
              <div className="p-4 bg-surface-hover/60 rounded-xl border border-surface-border text-sm space-y-2">
                <div>
                  <span className="text-xs text-text-muted/70 font-bold block">{t('auto_student_name_15')}</span>
                  <span className="font-black text-text-main">{prorateModalItem.studentName}</span>
                </div>
                <div>
                  <span className="text-xs text-text-muted/70 font-bold block">{t('auto_group_16')}</span>
                  <span className="font-black text-text-main">{prorateModalItem.groupName}</span>
                </div>
                <div>
                  <span className="text-xs text-text-muted/70 font-bold block">{t('auto_attendance_progress')}</span>
                  <span className="font-bold text-primary">
                    {t('auto_attended_proratemodalitem_le', { attended: prorateModalItem.lessonDates.length, total: prorateModalItem.cycleLength })}
                  </span>
                </div>
                <div>
                  <span className="text-xs text-text-muted/70 font-bold block">{t('auto_completed_lesson_dates_17')}</span>
                  <div className="flex flex-wrap gap-1 mt-1">
                    {prorateModalItem.lessonDates.map((d, idx) => (
                      <span key={idx} className="bg-surface text-[10px] font-mono px-2 py-0.5 rounded border border-surface-border text-text-main">🗓️ {formatLessonDateChip(d)}</span>
                    ))}
                  </div>
                </div>
              </div>

              {/* Account selection in Prorate Modal */}
              {financeAccounts.length > 0 && (
                <div className="space-y-1.5">
                  <label className="block text-xs font-black text-text-main flex items-center gap-1.5">
                    <Landmark className="w-3.5 h-3.5 text-primary" />
                    <span>{_t('حساب الإيداع والتحصيل:', 'Deposit Account:', 'Einzahlungskonto:')}</span>
                  </label>
                  <select
                    value={prorateAccountId || selectedAccountId}
                    onChange={(e) => setProrateAccountId(e.target.value)}
                    className="w-full px-3 py-2.5 bg-background border border-surface-border rounded-xl text-xs font-bold text-text-main focus:outline-none focus:ring-2 focus:ring-primary cursor-pointer"
                  >
                    {financeAccounts.filter(a => !isGone21(a) && isActive21(a.isActive)).map(acc => (
                      <option key={acc.id} value={acc.id}>
                        {normTok21(acc.type) === 'cash' ? '💵 ' : normTok21(acc.type) === 'wallet' ? '📱 ' : normTok21(acc.type) === 'bank' ? '🏦 ' : '💳 '}
                        {acc.name} ({acc.currentBalance.toLocaleString('en-US')} {acc.currency || currency})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* P2 — Abdo's choice: bill only the lessons done so far
                  (remaining lessons stay billable later) or the whole
                  cycle. The record's bundleSize follows the choice. */}
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setProrateScope('existing');
                    setCustomProrateAmount(money21(prorateModalItem.amountDue));
                  }}
                  className={`py-2 px-2 rounded-xl text-[11px] font-black border transition-all cursor-pointer ${prorateScope === 'existing' ? 'bg-primary text-white border-primary' : 'bg-surface-hover text-text-muted border-surface-border hover:text-text-main'}`}
                >
                  {_t(
                    `الحصص المنتهية فقط (${prorateModalItem.lessonIds.length} من ${prorateModalItem.cycleLength}) — ${money21(prorateModalItem.amountDue)} ${currency}`,
                    `Lessons done only (${prorateModalItem.lessonIds.length} of ${prorateModalItem.cycleLength}) — ${money21(prorateModalItem.amountDue)} ${currency}`,
                    `Nur erledigte Stunden (${prorateModalItem.lessonIds.length} von ${prorateModalItem.cycleLength}) — ${money21(prorateModalItem.amountDue)} ${currency}`
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setProrateScope('whole');
                    setCustomProrateAmount(
                      prorateModalItem.originalAmountDue
                      || Math.round(money21(prorateModalItem.amountDue) * money21(prorateModalItem.cycleLength) / Math.max(1, prorateModalItem.lessonIds.length))
                    );
                  }}
                  className={`py-2 px-2 rounded-xl text-[11px] font-black border transition-all cursor-pointer ${prorateScope === 'whole' ? 'bg-primary text-white border-primary' : 'bg-surface-hover text-text-muted border-surface-border hover:text-text-main'}`}
                >
                  {_t(
                    `الدورة كاملة (${prorateModalItem.cycleLength} حصص) — ${money21(prorateModalItem.originalAmountDue) || Math.round(money21(prorateModalItem.amountDue) * money21(prorateModalItem.cycleLength) / Math.max(1, prorateModalItem.lessonIds.length))} ${currency}`,
                    `Whole cycle (${prorateModalItem.cycleLength} lessons) — ${money21(prorateModalItem.originalAmountDue) || Math.round(money21(prorateModalItem.amountDue) * money21(prorateModalItem.cycleLength) / Math.max(1, prorateModalItem.lessonIds.length))} ${currency}`,
                    `Ganzer Zyklus (${prorateModalItem.cycleLength} Stunden) — ${money21(prorateModalItem.originalAmountDue) || Math.round(money21(prorateModalItem.amountDue) * money21(prorateModalItem.cycleLength) / Math.max(1, prorateModalItem.lessonIds.length))} ${currency}`
                  )}
                </button>
              </div>

              {/* Amount editor */}
              <div className="space-y-1.5">
                <label className="block text-xs font-black text-text-main">
                  {t('auto_adjust_prorated_due_amount')}
                </label>
                <div className="relative">
                  <input
                    type="number"
                    value={customProrateAmount}
                    onChange={(e) => setCustomProrateAmount(Math.max(0, Number(e.target.value)))}
                    className="w-full pl-12 pr-4 py-2.5 bg-background border border-surface-border rounded-xl text-sm font-black font-mono focus:outline-none focus:ring-2 focus:ring-primary focus:border-primary text-left"
                  />
                  <div className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-text-muted/70 font-mono">
                    {currency}
                  </div>
                </div>
                <p className="text-[10px] text-text-muted/70 leading-relaxed">
                  {t('auto_the_suggested_amount_is_calc')}
                </p>
              </div>
            </div>

            {/* Action buttons */}
            <div className="flex flex-col gap-2 pt-2">
              <button
                type="button"
                onClick={() => {
                  // M25 (2026-12-06): pass the existing record id so the
                  // tap updates the prorated record in place instead of
                  // silently doing nothing.
                  markCyclePaymentNotYet({
                    studentId: prorateModalItem.studentId,
                    studentName: prorateModalItem.studentName,
                    groupId: prorateModalItem.groupId,
                    groupName: prorateModalItem.groupName,
                    amountDue: customProrateAmount,
                    lessonDates: prorateModalItem.lessonDates,
                    lessonIds: prorateModalItem.lessonIds,
                    existingPaymentRecordId: prorateModalItem.existingPaymentRecordId,
                    bundleSize: prorateScope === 'whole'
                      ? prorateModalItem.cycleLength
                      : Math.max(1, prorateModalItem.lessonIds.length)
                  });
                  setProrateModalItem(null);
                  /* confetti removed */
                }}
                className="w-full py-2.5 bg-primary-soft hover:bg-primary/20 text-primary border border-primary-border rounded-xl font-bold text-xs cursor-pointer shadow-xs flex items-center justify-center gap-1.5 transition-all active:scale-95"
              >
                <span>{t('auto_mark_as_unpaid_invoice')}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  // Review21: 0 is "no price", never a payment — a
                  // zeroed custom amount must not mark the cycle paid.
                  if (!(customProrateAmount > 0)) {
                    triggerToast(_t('لا يمكن تعليم الدورة مدفوعة بمبلغ صفر — أدخل مبلغاً أولاً.', 'Cannot mark the cycle paid for 0 — enter an amount first.', 'Zyklus kann nicht für 0 bezahlt werden – bitte Betrag eingeben.'));
                    return;
                  }
                  const targetAcc = prorateAccountId || getCardAccountId(prorateModalItem.id, prorateModalItem.groupId);
                  markCyclePaymentPaid({
                    studentId: prorateModalItem.studentId,
                    studentName: prorateModalItem.studentName,
                    groupId: prorateModalItem.groupId,
                    groupName: prorateModalItem.groupName,
                    amountDue: customProrateAmount,
                    amountPaid: customProrateAmount,
                    lessonDates: prorateModalItem.lessonDates,
                    lessonIds: prorateModalItem.lessonIds,
                    // F5 (fourth-pass 2026-12-07): pass the existing record
                    // id like the "mark as unpaid" button above (M25) — without
                    // it the overlap fallback could hijack a single-lesson
                    // paid record instead of updating this prorated one.
                    existingPaymentRecordId: prorateModalItem.existingPaymentRecordId,
                    bundleSize: prorateScope === 'whole'
                      ? prorateModalItem.cycleLength
                      : Math.max(1, prorateModalItem.lessonIds.length),
                    notes: t('auto_flexible_prorated_payment_p', { attended: prorateModalItem.lessonDates.length, total: prorateModalItem.cycleLength }),
                    accountId: targetAcc
                  });
                  setProrateModalItem(null);
                  /* confetti removed */
                }}
                className="w-full py-2.5 bg-primary hover:bg-primary-hover text-white rounded-xl font-bold text-xs cursor-pointer shadow-xs flex items-center justify-center gap-1.5 transition-all active:scale-95"
              >
                <span>{t('auto_mark_paid_now')}</span>
              </button>

              <button
                type="button"
                onClick={() => setProrateModalItem(null)}
                className="w-full py-2 bg-surface-hover text-text-main rounded-xl font-bold text-xs cursor-pointer hover:bg-surface-border transition-colors"
              >
                <span>{t('auto_cancel')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ADVANCE PAYMENT MODAL */}
      {advanceModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-surface border border-surface-border rounded-2xl w-full max-w-md shadow-2xl p-4 sm:p-5 space-y-4 max-h-[90vh] overflow-y-auto">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-surface-border pb-3">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-primary-soft text-primary flex items-center justify-center border border-primary-border">
                  <Coins className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-text-main">
                    {_t('سداد حصص مقدماً (Prepaid)', 'Advance Lessons Payment', 'Vorauszahlung')}
                  </h3>
                  <p className="text-[11px] text-text-muted">
                    {_t('تسجيل تحصيل مقدماً لعدد محدد من الحصص القادمة', 'Record upfront payment for upcoming lessons', 'Zukünftige Lektionen im Voraus bezahlen')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setAdvanceModalOpen(false)}
                className="w-11 h-11 shrink-0 flex items-center justify-center rounded-lg text-text-muted hover:text-text-main hover:bg-surface-hover transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Form Fields */}
            <div className="space-y-3.5">
              {/* Student Selector */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-text-main block">
                  {_t('اختر الطالب:', 'Select Student:', 'Schüler auswählen:')}
                </label>
                <select
                  value={advanceStudentId}
                  onChange={(e) => handleSelectAdvanceStudent(e.target.value)}
                  className="w-full px-3 py-2 bg-background border border-surface-border rounded-xl text-xs font-bold text-text-main focus:outline-none focus:ring-2 focus:ring-primary cursor-pointer"
                >
                  {students.filter(s => !isGone21(s) && !isArchived21(s)).map(st => {
                    const grp = groups.find(g => g.id === st.groupId);
                    return (
                      <option key={st.id} value={st.id}>
                        {cleanSelectLabelName(st.name) || _t('طالب بدون اسم', 'Unnamed student', 'Schüler ohne Namen')} {cleanSelectLabelName(grp?.name) ? `(${cleanSelectLabelName(grp?.name)})` : ''}
                      </option>
                    );
                  })}
                </select>

                {/* Show existing advance balance if student has any */}
                {advanceStudentId && (() => {
                  const existingAdv = getAdvanceBadgeInfo(students.find(s => s.id === advanceStudentId), advanceStudentId, payments, lessons, undefined, groups);
                  if (existingAdv.remainingAdvanceLessons > 0) {
                    return (
                      <div className="p-2 bg-primary-soft border border-primary-border rounded-lg text-[11px] text-primary flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 shrink-0 text-primary" />
                        <span>
                          {_t('لدى هذا الطالب حالياً رصيد مقدم متبقي قدره:', 'Current remaining advance credit:', 'Aktuelles Vorausguthaben:')}{' '}
                          <strong>{existingAdv.remainingAdvanceLessons} {_t('حصص', 'lessons', 'Lektionen')}</strong>
                        </span>
                      </div>
                    );
                  }
                  return null;
                })()}
              </div>

              {/* Number of Lessons Stepper & Quick Presets */}
              <div className="space-y-2 bg-surface-hover/50 p-3 rounded-xl border border-surface-border">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-black text-text-main">
                    {_t('كم عدد الحصص المدفوعة مقدماً؟', 'Number of Lessons Paid in Advance:', 'Anzahl der vorausbezahlten Lektionen:')}
                  </label>
                  <span className="text-xs font-mono font-black text-primary">
                    {advanceLessonsCount} {_t('حصص', 'lessons', 'Lektionen')}
                  </span>
                </div>

                {/* Stepper */}
                <div className="flex items-center justify-center gap-3 py-1">
                  <button
                    type="button"
                    onClick={() => handleUpdateAdvanceLessonsCount(advanceLessonsCount - 1)}
                    disabled={advanceLessonsCount <= 1}
                    className="w-11 h-11 rounded-xl bg-surface border border-surface-border text-text-main hover:bg-surface-hover flex items-center justify-center font-black text-base disabled:opacity-40 cursor-pointer active:scale-95 transition-all"
                  >
                    -
                  </button>

                  <input
                    type="number"
                    min={1}
                    value={advanceLessonsCount}
                    onChange={(e) => handleUpdateAdvanceLessonsCount(Math.max(1, parseInt(e.target.value) || 1))}
                    className="w-20 text-center py-1.5 bg-surface border border-surface-border rounded-xl text-base font-black font-mono focus:outline-none focus:ring-2 focus:ring-primary"
                  />

                  <button
                    type="button"
                    onClick={() => handleUpdateAdvanceLessonsCount(advanceLessonsCount + 1)}
                    className="w-11 h-11 rounded-xl bg-surface border border-surface-border text-text-main hover:bg-surface-hover flex items-center justify-center font-black text-base cursor-pointer active:scale-95 transition-all"
                  >
                    +
                  </button>
                </div>

                {/* Quick Presets */}
                <div className="flex flex-wrap items-center justify-center gap-1.5 pt-1">
                  {[1, 2, 4, 6, 8, 12].map(num => (
                    <button
                      key={num}
                      type="button"
                      onClick={() => handleUpdateAdvanceLessonsCount(num)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold transition-all cursor-pointer ${
                        advanceLessonsCount === num
                          ? 'bg-primary text-white shadow-2xs'
                          : 'bg-surface hover:bg-surface-hover text-text-muted hover:text-text-main border border-surface-border'
                      }`}
                    >
                      {num} {_t('حصص', 'lessons', 'Lekt.')}
                    </button>
                  ))}
                </div>
              </div>

              {/* Total Amount Input */}
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-bold text-text-main">
                    {_t('المبلغ المحصل مقدماً:', 'Total Amount Collected:', 'Gesamter Vorausbetrag:')}
                  </label>
                  <span className="text-[10px] text-text-muted">
                    {_t('(قابل للتعديل حسب الاتفاق)', '(editable for custom discount)', '(anpassbar)')}
                  </span>
                </div>
                <div className="relative">
                  <input
                    type="number"
                    min={0}
                    value={advanceCustomAmount}
                    onChange={(e) => setAdvanceCustomAmount(Math.max(0, Number(e.target.value)))}
                    className="w-full pl-12 pr-4 py-2 bg-background border border-surface-border rounded-xl text-sm font-black font-mono focus:outline-none focus:ring-2 focus:ring-primary"
                  />
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-xs font-bold text-text-muted font-mono">
                    {currency}
                  </span>
                </div>
              </div>

              {/* Receiving Financial Account */}
              {financeAccounts.length > 0 && (
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-text-main flex items-center gap-1">
                    <Landmark className="w-3.5 h-3.5 text-primary" />
                    <span>{_t('إيداع في خزينة / حساب:', 'Deposit into Account:', 'Einzahlen auf Konto:')}</span>
                  </label>
                  <select
                    value={advanceAccountId || selectedAccountId}
                    onChange={(e) => setAdvanceAccountId(e.target.value)}
                    className="w-full px-3 py-2 bg-background border border-surface-border rounded-xl text-xs font-bold text-text-main focus:outline-none focus:ring-2 focus:ring-primary cursor-pointer"
                  >
                    {financeAccounts.filter(a => !isGone21(a) && isActive21(a.isActive)).map(acc => (
                      <option key={acc.id} value={acc.id}>
                        {normTok21(acc.type) === 'cash' ? '💵 ' : normTok21(acc.type) === 'wallet' ? '📱 ' : normTok21(acc.type) === 'bank' ? '🏦 ' : '💳 '}
                        {acc.name} ({acc.currentBalance.toLocaleString('en-US')} {acc.currency || currency})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Notes */}
              <div className="space-y-1.5">
                <label className="text-xs font-bold text-text-main block">
                  {_t('ملاحظات السداد:', 'Notes:', 'Notizen:')}
                </label>
                <input
                  type="text"
                  value={advanceNotes}
                  onChange={(e) => setAdvanceNotes(e.target.value)}
                  placeholder={_t('مثال: سداد مقدم عن شهر القادم...', 'e.g. advance for next month', 'z.B. Vorauszahlung')}
                  className="w-full px-3 py-2 bg-background border border-surface-border rounded-xl text-xs text-text-main focus:outline-none focus:ring-2 focus:ring-primary"
                />
              </div>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-col gap-2 pt-2 border-t border-surface-border">
              <button
                type="button"
                onClick={handleConfirmAdvancePayment}
                disabled={!advanceStudentId || advanceLessonsCount <= 0 || !(advanceCustomAmount > 0)}
                className="w-full py-2.5 bg-primary hover:bg-primary-hover active:scale-95 text-white rounded-xl font-black text-xs cursor-pointer shadow-xs flex items-center justify-center gap-1.5 transition-all disabled:opacity-50"
              >
                <Coins className="w-4 h-4" />
                <span>
                  {_t(`تأكيد استلام ${advanceCustomAmount} ${currency} مقدم (${advanceLessonsCount} حصص)`, `Confirm ${advanceCustomAmount} ${currency} advance payment`, `Vorauszahlung bestätigen`)}
                </span>
              </button>

              <button
                type="button"
                onClick={() => setAdvanceModalOpen(false)}
                className="w-full py-2 bg-surface-hover text-text-main rounded-xl font-bold text-xs cursor-pointer hover:bg-surface-border transition-colors"
              >
                <span>{t('auto_cancel')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PARTIAL / DISCOUNT MODAL */}
      {partialModalCycle && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-surface border border-surface-border rounded-2xl w-full max-w-md shadow-2xl p-4 sm:p-5 space-y-4 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-surface-border pb-3">
              <h3 className="text-sm font-black text-text-main">
                {_t('سداد جزئي أو خصم', 'Partial payment or discount', 'Teilzahlung oder Rabatt')}
              </h3>
              <button type="button" onClick={() => setPartialModalCycle(null)} className="w-11 h-11 shrink-0 flex items-center justify-center rounded-lg text-text-muted hover:text-text-main hover:bg-surface-hover transition-colors cursor-pointer">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-text-muted font-bold">
              {partialModalCycle.studentName} — {partialModalCycle.groupName}: {_t('المستحق', 'Due', 'Fällig')} {money21(partialModalCycle.amountDue)} {currency}
            </p>
            <div className="space-y-3">
              <label className="block space-y-1">
                <span className="text-xs font-bold text-text-main">{_t('المبلغ المدفوع الآن', 'Cash paid now', 'Jetzt bezahlt')}</span>
                <input type="number" min={0} inputMode="decimal" value={partialCash}
                  onChange={(e) => setPartialCash(e.target.value)}
                  className="w-full px-3 py-2.5 min-h-[44px] bg-background border border-surface-border rounded-xl text-sm font-black font-mono focus:outline-none focus:ring-2 focus:ring-primary" />
              </label>
              <label className="block space-y-1">
                <span className="text-xs font-bold text-text-main">{_t('خصم من المستحق', 'Discount off the due', 'Rabatt')}</span>
                <input type="number" min={0} inputMode="decimal" value={partialDiscount}
                  onChange={(e) => setPartialDiscount(e.target.value)}
                  className="w-full px-3 py-2.5 min-h-[44px] bg-background border border-surface-border rounded-xl text-sm font-black font-mono focus:outline-none focus:ring-2 focus:ring-primary" />
              </label>
              <p className="text-[11px] text-text-muted font-bold">
                {_t('المتبقي بعد التسجيل:', 'Remaining after:', 'Rest danach:')}{' '}
                {Math.max(0, money21(partialModalCycle.amountDue) - (Number(partialCash) || 0) - (Number(partialDiscount) || 0))} {currency}
              </p>
            </div>
            <button type="button" onClick={handleConfirmPartialCycle}
              disabled={(Number(partialCash) || 0) <= 0 && (Number(partialDiscount) || 0) <= 0}
              className="w-full py-2.5 min-h-[44px] bg-primary hover:bg-primary-hover active:scale-95 text-white rounded-xl font-black text-xs cursor-pointer transition-all disabled:opacity-50">
              {_t('تسجيل السداد / الخصم', 'Record payment / discount', 'Erfassen')}
            </button>
          </div>
        </div>
      )}

      {/* EXEMPTION CONFIRMATION MODAL */}
      {(exemptModalCycle || exemptModalLesson) && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div className="bg-surface border border-surface-border rounded-2xl w-full max-w-md shadow-2xl p-4 sm:p-5 space-y-4 max-h-[90vh] overflow-y-auto">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-surface-border pb-3">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-primary-soft text-primary flex items-center justify-center border border-primary-border">
                  <ShieldX className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-text-main">
                    {_t('إعفاء من الدفع ومسح الاستحقاق', 'Waive Payment & Clear Due', 'Von Zahlung befreien & löschen')}
                  </h3>
                  <p className="text-[11px] text-text-muted">
                    {_t('لن يسجل كدين ولن يدخل الخزينة وسيتم حذفه من قائمة المستحقات', 'Will not be recorded as revenue or debt; cleared immediately', 'Wird nicht als Einnahme gebucht und gelöscht')}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setExemptModalCycle(null);
                  setExemptModalLesson(null);
                }}
                className="w-11 h-11 shrink-0 flex items-center justify-center rounded-lg text-text-muted hover:text-text-main hover:bg-surface-hover transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Explanation Warning Banner */}
            <div className="p-3 bg-surface-hover border border-surface-border rounded-xl space-y-1.5 text-xs text-text-main">
              <div className="flex items-center gap-1.5 font-bold">
                <AlertCircle className="w-4 h-4 text-primary shrink-0" />
                <span>{_t('تأكيد الإعفاء النهائي للطالب:', 'Confirmation details:', 'Bestätigung:')}</span>
              </div>
              <ul className="list-disc list-inside text-[11px] space-y-0.5 text-text-muted">
                <li>{_t('لن يتم تسجيل أي إيراد في الخزينة أو الحسابات (المبلغ: 0)', 'Zero revenue will be added to the treasury', 'Keine Einnahme in der Kasse verbucht')}</li>
                <li>{_t('سيتم مسح هذا الاستحقاق فوراً من قائمة الدفعات والتنبيهات', 'The item will be removed immediately from due payments', 'Aus den fälligen Zahlungen entfernt')}</li>
                <li>{_t('تُعتبر الحصص معفاة رسميًا ومسجلة في الأرشيف', 'Lessons will be marked as exempted in records', 'Lektionen werden als befreit vermerkt')}</li>
              </ul>
            </div>

            {/* Student & Item Summary Card */}
            <div className="bg-surface-hover/50 p-3 rounded-xl border border-surface-border space-y-1.5 text-xs">
              <div className="flex justify-between items-center">
                <span className="text-text-muted">{_t('الطالب:', 'Student:', 'Schüler:')}</span>
                <span className="font-black text-text-main">
                  {exemptModalCycle?.studentName || exemptModalLesson?.studentName}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-text-muted">{_t('المجموعة:', 'Group:', 'Gruppe:')}</span>
                <span className="font-bold text-text-main">
                  {exemptModalCycle?.groupName || exemptModalLesson?.groupName}
                </span>
              </div>
              <div className="flex justify-between items-center">
                <span className="text-text-muted">{_t('المبلغ الذي سيتم إسقاطه:', 'Waived Amount:', 'Erlassener Betrag:')}</span>
                <span className="font-black text-primary font-mono">
                  {exemptModalCycle?.amountDue || money21(exemptModalLesson?.amountDue)} {currency}
                </span>
              </div>
              {exemptModalCycle && exemptModalCycle.lessonDates.length > 0 && (
                <div className="pt-1 border-t border-surface-border/50 text-[10px] text-text-muted">
                  <span>{_t('الحصص المشمولة:', 'Lessons:', 'Lektionen:')} {exemptModalCycle.lessonDates.map((d) => formatLessonDateChip(d)).join('، ')}</span>
                </div>
              )}
            </div>

            {/* Optional Notes */}
            <div className="space-y-1.5">
              <label className="text-xs font-bold text-text-main block">
                {_t('سبب الإعفاء (اختياري):', 'Reason for exemption (optional):', 'Grund für die Befreiung (optional):')}
              </label>
              <input
                type="text"
                value={exemptNotes}
                onChange={(e) => setExemptNotes(e.target.value)}
                placeholder={_t('مثال: منحة تفوق، ظرف عائلي، خصم خاص...', 'e.g. scholarship, personal hardship...', 'z.B. Stipendium')}
                className="w-full px-3 py-2 bg-background border border-surface-border rounded-xl text-xs text-text-main focus:outline-none focus:ring-2 focus:ring-primary"
              />
            </div>

            {/* Actions */}
            <div className="flex flex-col gap-2 pt-2 border-t border-surface-border">
              <button
                type="button"
                onClick={exemptModalCycle ? handleConfirmExemptCycle : handleConfirmExemptLesson}
                className="w-full py-2.5 bg-primary hover:bg-primary-hover active:scale-95 text-white rounded-xl font-black text-xs cursor-pointer shadow-xs flex items-center justify-center gap-1.5 transition-all"
              >
                <ShieldX className="w-4 h-4" />
                <span>{_t('تأكيد الإعفاء ومسح الاستحقاق الآن', 'Confirm Exemption & Clear', 'Befreiung bestätigen und löschen')}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setExemptModalCycle(null);
                  setExemptModalLesson(null);
                }}
                className="w-full py-2 bg-surface-hover text-text-main rounded-xl font-bold text-xs cursor-pointer hover:bg-surface-border transition-colors"
              >
                <span>{t('auto_cancel')}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {selectedGroupForProfile && (
        <React.Suspense fallback={null}>
        <GroupProfileModal
          group={selectedGroupForProfile}
          onClose={() => setSelectedGroupForProfile(null)}
        />
        </React.Suspense>
      )}
    </div>
  );
};
