import React, { useState, useEffect } from 'react';
import { useApp } from '../context/AppContext';
import { Lesson, Group } from '../types';
import { buildWhatsAppUrl, openWhatsAppUrl, buildWhatsAppGroupUrl, copyTextThenOpenWhatsApp, formatWhatsAppPhone, resolveStudentWhatsAppContact, isWhatsAppUsername, cleanWhatsAppUsername } from '../utils/phoneUtils';
import { isStudentMatchingLessonWeek, resolveReminderSchedule, pickUpcomingGroupLesson } from '../utils/scheduleUtils';
import { getLocalDateStr, parseLocalDate, parseHumanNumber } from '../utils/timeUtils';
import { getGroupCycleInfo, calculateSequentialSessionNumber, resolveLessonCycleNumber, getLessonSessionNumber, computeStartingSessionNumberForTargetLesson, isEffectivelyOnlineLesson, normalizeTime } from '../utils/lessonUtils';
import { 
  X, Send, Copy, Check, MessageSquare, AlertTriangle, Clock, Link as LinkIcon, 
  MapPin, Video, Sparkles, Phone, Users, CheckCircle2, AtSign, Plus, Hash, BookOpen 
} from 'lucide-react';
import { ReportLanguageToggle } from './ReportLanguageToggle';
import { getTimeBasedGreeting } from '../utils/greetingUtils';
import { resolveCanonicalZoomLinkStatus } from '../services/zoomSessionStandardizer';
import { diagnoseZoomReminderResolution, logZoomReminderPipeline, resolveReminderGroupIdentity, shouldShowZoomSyncWarning } from '../utils/zoomReminderDiagnostics';
import { inAppToast } from '../shared/inAppDialog';
import { inAppConfirm } from '../shared/inAppDialog';
import { resolveGroupInviteLink } from '../utils/reportCardShare';

// Review23 round26: variant deleted/archived/cancelled spellings
// read canonically; archived/deleted = doesn't exist.
const TOK35: Record<string, string> = { 'تم_استلام_الكاش': 'paid', 'money_is_in': 'paid', 'transfer_arrived': 'paid', 'geld_überwiesen': 'paid', 'قبضت_الفلوس': 'paid', 'bill_still_open': 'not_paid', 'ما_دفعوش_لسه': 'not_paid', 'payment_overdue': 'not_paid', 'دفعت_عشره_في_الميه': 'partial', 'دفعت_عشرة_في_المية': 'partial', 'ten_percent_paid': 'partial', 'zehn_prozent_bezahlt': 'partial', 'دفعت_حته_صغيره': 'partial', 'دفعت_حتة_صغيرة': 'partial', 'جزء_صغير_اتدفع': 'partial', 'كانت_حاضره_في_الحصه': 'present', 'كانت_حاضرة_في_الحصة': 'present', 'attended_the_session': 'present', 'حضرت_من_أول_الحصه': 'present', 'حضرت_من_اول_الحصه': 'present', 'ما_حضرتش_السيشن': 'absent', 'حصه_ويبكس': 'online', 'حصة_ويبكس': 'online', 'webex_lesson': 'online', 'per_webex': 'online', 'facebook_live_lesson': 'online', 'حصه_في_المدرسه': 'offline', 'حصة_في_المدرسة': 'offline', 'in_der_schule': 'offline', 'at_school_lesson': 'offline', 'الحصه_اتلغت_من_عندي': 'cancelled', 'الحصة_اتلغت_من_عندي': 'cancelled', 'lesson_got_cancelled': 'cancelled', 'stunde_wurde_abgesagt': 'cancelled', 'الدرس_اتكنسل': 'cancelled', 'الحصه_دي_هديه': 'exempted', 'الحصة_دي_هدية': 'exempted', 'بدون_مقابل_مادي': 'exempted', 'ohne_bezahlung': 'exempted', 'دروس_خصوصيه': 'income', 'دروس_خصوصية': 'income', 'private_lessons_income': 'income', 'nachhilfeeinnahmen': 'income', 'مصاريف_سفر': 'expense', 'travel_expenses': 'expense', 'reisekosten': 'expense', 'مصاريف_علاج': 'expense', 'كل_سبعتاشر_يوم': 'every_17_days', 'every_seventeen_days': 'every_17_days', 'alle_siebzehn_tage': 'every_17_days', 'كل_سبعتاشر_شهر': 'every_17_months', 'every_seventeen_months': 'every_17_months', 'alle_siebzehn_monate': 'every_17_months', 'كل_تمنتاشر_يوم': 'every_18_days', 'every_eighteen_days': 'every_18_days', 'alle_achtzehn_tage': 'every_18_days', 'كل_سبعين_يوم': 'every_70_days', 'every_seventy_days': 'every_70_days', 'alle_siebzig_tage': 'every_70_days', /* R57 lessons */ 'money_arrived': 'paid', 'payment_went_through': 'paid', 'تمت_عملية_الدفع': 'paid', 'تمت_عمليه_الدفع': 'paid', 'transfer_completed': 'paid', 'التحويل_تم': 'paid', 'استلمت_كاش': 'paid', 'geld_ist_da': 'paid', 'الفلوس_جت': 'paid', 'payment_still_outstanding': 'not_paid', 'لسه_ما_دفعوش': 'not_paid', 'awaiting_transfer': 'not_paid', 'invoice_unpaid': 'not_paid', 'الفاتورة_غير_مدفوعة': 'not_paid', 'الفاتوره_غير_مدفوعه': 'not_paid', 'no_payment_yet': 'not_paid', 'لسه_مفيش_دفع': 'not_paid', 'paid_a_fifth': 'partial', 'دفعت_الخمس': 'partial', 'twenty_percent_paid': 'partial', 'zwanzig_prozent_bezahlt': 'partial', 'دفعت_حتة_منها': 'partial', 'دفعت_حته_منها': 'partial', 'دفع_جزئي_من_المبلغ': 'partial', 'was_in_the_session': 'present', 'كانت_في_السيشن': 'present', 'حضرت_السيشن': 'present', 'joined_the_session': 'present', 'war_in_der_stunde': 'present', 'دخلت_الحصة': 'present', 'دخلت_الحصه': 'present', 'ما_ظهرتش': 'absent', 'غابت_عن_السيشن': 'absent', 'ما_دخلتش_الحصة': 'absent', 'ما_دخلتش_الحصه': 'absent', 'signal_lesson': 'online', 'حصة_سيجنال': 'online', 'حصه_سيجنال': 'online', 'per_signal': 'online', 'حصة_سكايب': 'online', 'حصه_سكايب': 'online', 'per_skype': 'online', 'حصة_أونلاين_على_زووم': 'online', 'حصه_أونلاين_علي_زووم': 'online', 'حصه_اونلاين_علي_زووم': 'online', 'حصة_في_السنتر': 'offline', 'حصه_في_السنتر': 'offline', 'vor_ort_stunde': 'offline', 'حضوري_في_السنتر': 'offline', 'im_zentrum': 'offline', 'حصة_في_المركز': 'offline', 'حصه_في_المركز': 'offline', 'الدرس_اتلغى_النهاردة': 'cancelled', 'الدرس_اتلغي_النهارده': 'cancelled', 'session_was_cancelled': 'cancelled', 'اتكنسلت_الحصة': 'cancelled', 'اتكنسلت_الحصه': 'cancelled', 'unterricht_fällt_aus': 'cancelled', 'no_charge_for_this_lesson': 'exempted', 'الحصة_دي_من_غير_حساب': 'exempted', 'الحصه_دي_من_غير_حساب': 'exempted', 'without_payment': 'exempted', 'بدون_دفع': 'exempted', 'gratis_stunde': 'exempted', 'كل_أربعتاشر_يوم': 'every_14_days', 'كل_اربعتاشر_يوم': 'every_14_days', 'every_fourteen_days': 'every_14_days', 'alle_vierzehn_tage': 'every_14_days', 'كل_أربعتاشر_شهر': 'every_14_months', 'كل_اربعتاشر_شهر': 'every_14_months', 'every_fourteen_months': 'every_14_months', 'alle_vierzehn_monate': 'every_14_months', 'كل_ستاشر_يوم': 'every_16_days', 'every_sixteen_days': 'every_16_days', 'alle_sechzehn_tage': 'every_16_days', 'كل_ستين_يوم': 'every_60_days', 'every_sixty_days': 'every_60_days', 'alle_sechzig_tage': 'every_60_days', 'بيع_مذكرات': 'income', 'notes_sales': 'income', 'skriptverkauf': 'income', 'side_income': 'income', 'دخل_جانبي': 'income', 'صيانة_لابتوب': 'expense', 'صيانه_لابتوب': 'expense', 'laptop_repair': 'expense', 'laptopreparatur': 'expense', 'مصاريف_أكل': 'expense', 'مصاريف_اكل': 'expense', /* R56 lessons */ 'amount_received_in_full': 'paid', 'تم_استلام_المبلغ_كاملا': 'paid', 'received_the_money': 'paid', 'وصلني_المبلغ': 'paid', 'payment_confirmed': 'paid', 'تم_تأكيد_الدفع': 'paid', 'zahlung_bestätigt': 'paid', 'payment_not_yet_received': 'not_paid', 'لسه_الفلوس_ما_وصلتش': 'not_paid', 'still_waiting_for_payment': 'not_paid', 'مستني_الدفع': 'not_paid', 'amount_still_pending': 'not_paid', 'المبلغ_لسه_معلق': 'not_paid', 'paid_a_third': 'partial', 'دفعت_التلت': 'partial', 'paid_one_third': 'partial', 'fifty_percent_paid': 'partial', 'fünfzig_prozent_bezahlt': 'partial', 'دفعت_شوية_منها': 'partial', 'دفعت_شويه_منها': 'partial', 'paid_a_little_of_it': 'partial', 'showed_up_for_class': 'present', 'حضرت_الحصة_كلها': 'present', 'حضرت_الحصه_كلها': 'present', 'كانت_موجودة_في_الحصة': 'present', 'كانت_موجوده_في_الحصه': 'present', 'attended_fully': 'present', 'غابت_عن_الحصة': 'absent', 'غابت_عن_الحصه': 'absent', 'war_abwesend': 'absent', 'ما_جتش_الحصة': 'absent', 'ما_جتش_الحصه': 'absent', 'skipped_the_lesson': 'absent', 'telegram_lesson': 'online', 'حصة_تيليجرام': 'online', 'حصه_تيليجرام': 'online', 'per_telegram': 'online', 'teams_lesson': 'online', 'حصة_تيمز': 'online', 'حصه_تيمز': 'online', 'google_meet_lesson': 'online', 'حصة_وجها_لوجه': 'offline', 'حصه_وجها_لوجه': 'offline', 'vor_ort_unterricht': 'offline', 'lesson_dropped': 'cancelled', 'اتلغت_حصة_النهاردة': 'cancelled', 'اتلغت_حصه_النهارده': 'cancelled', 'unterricht_abgesagt': 'cancelled', 'الحصة_اتكنسلت': 'cancelled', 'الحصه_اتكنسلت': 'cancelled', 'من_غير_مقابل': 'exempted', 'بدون_رسوم': 'exempted', 'مجانا_بالكامل': 'exempted', 'كل_تلاتاشر_يوم': 'every_13_days', 'every_thirteen_days': 'every_13_days', 'alle_dreizehn_tage': 'every_13_days', 'كل_تلاتاشر_شهر': 'every_13_months', 'every_thirteen_months': 'every_13_months', 'alle_dreizehn_monate': 'every_13_months', 'كل_خمستاشر_يوم': 'every_15_days', 'every_fifteen_days': 'every_15_days', 'alle_fünfzehn_tage': 'every_15_days', 'كل_خمسين_يوم': 'every_50_days', 'every_fifty_days': 'every_50_days', 'alle_fünfzig_tage': 'every_50_days', 'extra_income': 'income', 'بيع_كتب': 'income', 'book_sales': 'income', 'buchverkauf': 'income', 'household_expenses': 'expense', 'haushaltskosten': 'expense', 'تصليح_موبايل': 'expense', 'phone_repair': 'expense', 'handyreparatur': 'expense', /* R55 lessons */ 'zahlung_erledigt': 'paid', 'دفعته_خلاص': 'paid', 'paid_successfully': 'paid', 'erfolgreich_bezahlt': 'paid', 'betrag_eingezahlt': 'paid', 'cash_deposited': 'paid', 'أودعت_المبلغ': 'paid', 'اودعت_المبلغ': 'paid', 'balance_still_due': 'not_paid', 'عليها_مبلغ_لسه': 'not_paid', 'outstanding_balance': 'not_paid', 'لسه_ما_خلصش_الحساب': 'not_paid', 'rechnung_noch_offen': 'not_paid', 'المديونيه_لسه_قائمه': 'not_paid', 'المديونية_لسه_قائمة': 'not_paid', 'paid_two_thirds': 'partial', 'zwei_drittel_bezahlt': 'partial', 'دفعت_الربع': 'partial', 'quarter_paid': 'partial', 'ein_viertel_bezahlt': 'partial', 'دفعت_معظمها': 'partial', 'most_of_it_paid': 'partial', 'entered_the_lesson': 'present', 'war_im_unterricht': 'present', 'حضرت_الدرس': 'present', 'attended_the_class': 'present', 'am_unterricht_teilgenommen': 'present', 'nicht_teilgenommen': 'absent', 'ما_حضرتش_الدرس': 'absent', 'missed_the_lesson': 'absent', 'stunde_verpasst': 'absent', 'whatsapp_call_lesson': 'online', 'discord_lesson': 'online', 'حصه_ديسكورد': 'online', 'حصة_ديسكورد': 'online', 'meet_unterricht': 'online', 'حصه_واتساب': 'online', 'حصة_واتساب': 'online', 'per_whatsapp': 'online', 'الحصه_مش_هتتعمل': 'cancelled', 'الحصة_مش_هتتعمل': 'cancelled', 'lesson_will_not_take_place': 'cancelled', 'stunde_entfällt': 'cancelled', 'الدرس_مش_هيتعمل': 'cancelled', 'no_lesson_this_week': 'cancelled', 'مفيش_درس_الأسبوع_ده': 'cancelled', 'أول_حصه_مجانا': 'exempted', 'أول_حصة_مجانا': 'exempted', 'first_lesson_free': 'exempted', 'erste_stunde_gratis': 'exempted', 'حصه_تعارف_مجانيه': 'exempted', 'حصة_تعارف_مجانية': 'exempted', 'intro_lesson_free': 'exempted', 'كل_حداشر_يوم': 'every_11_days', 'every_eleven_days': 'every_11_days', 'alle_elf_tage': 'every_11_days', 'كل_حداشر_شهر': 'every_11_months', 'every_eleven_months': 'every_11_months', 'alle_elf_monate': 'every_11_months', 'كل_اتناشر_شهر': 'every_12_months', 'every_twelve_months': 'every_12_months', 'alle_zwölf_monate': 'every_12_months', 'كل_أربعين_يوم': 'every_40_days', 'كل_اربعين_يوم': 'every_40_days', 'every_forty_days': 'every_40_days', 'alle_vierzig_tage': 'every_40_days', 'هديه_ماليه': 'income', 'هدية_مالية': 'income', 'cash_gift': 'income', 'geldgeschenk': 'income', 'مكافأه_ماليه': 'income', 'مكافأة_مالية': 'income', 'اشتراك_جيم': 'expense', 'gym_membership': 'expense', 'مصاريف_عربيه': 'expense', 'مصاريف_عربية': 'expense', 'car_expenses': 'expense', 'autokosten': 'expense', /* R54 lessons */ 'مدفوع': 'paid', 'معلق': 'pending', 'جزئي': 'partial', 'معفي': 'exempted', 'معفى': 'exempted', 'إعفاء': 'exemption', 'غير مدفوع': 'not_paid', 'مكتملة': 'completed', 'مكتمل': 'completed', 'ملغاة': 'cancelled', 'ملغية': 'cancelled', 'مجدولة': 'scheduled', 'جارية': 'in_progress', 'حاضر': 'present', 'غائب': 'absent', 'متأخر': 'late', 'أونلاين': 'online', 'اونلاين': 'online', 'حضوري': 'offline', 'محذوف': 'deleted', 'مؤرشف': 'archived', 'مصروف': 'expense', 'مصروفات': 'expense', 'دخل': 'income', 'تحويل': 'transfer', 'نقدي': 'cash', 'كاش': 'cash', 'بنك': 'bank', 'محفظة': 'wallet', 'استثمار': 'investment', 'شهري': 'monthly', 'أسبوعي': 'weekly', 'سنوي': 'yearly', 'يومي': 'daily', 'باقة': 'package', 'بالحصة': 'per_lesson', 'مدفوعة': 'paid', 'تم_الدفع': 'paid', 'غير_مدفوع': 'not_paid', 'معفية': 'exempted', 'اعفاء': 'exemption', 'جزئيا': 'partial', 'قيد_الانتظار': 'pending', 'مقدم': 'advance_payment', 'تمت': 'completed', 'ملغي': 'cancelled', 'مجدول': 'scheduled', 'قيد_التنفيذ': 'in_progress', 'جاري': 'in_progress', 'حاضرة': 'present', 'غائبة': 'absent', 'متأخرة': 'late', 'حضور': 'present', 'غياب': 'absent', 'نشط': 'active', 'نشطة': 'active', 'بدون': 'none', canceled: 'cancelled', 'مدفوعه': 'paid', 'المدفوع': 'paid', 'paid_off': 'paid', 'معفاه': 'exempted', 'المعفي': 'exempted', 'waived': 'exempted', 'unpaid': 'not_paid', 'غير_مدفوعة': 'not_paid', 'غير_مدفوعه': 'not_paid', 'لم_يدفع': 'not_paid', 'جزئياً': 'partial', 'جزئيه': 'partial', 'ملغاه': 'cancelled', 'الملغاة': 'cancelled', 'اتلغت': 'cancelled', 'مكتمله': 'completed', 'انتهت': 'completed', 'منتهية': 'completed', 'خلصت': 'completed', 'finished': 'completed', 'غايب': 'absent', 'غايبة': 'absent', 'الغائب': 'absent', 'متاخر': 'late', 'متاخرة': 'late', 'حاضره': 'present', 'حضوريه': 'offline', 'وجها_لوجه': 'offline', 'in_person': 'offline', 'onsite': 'offline', 'face_to_face': 'offline', 'حضور_شخصي': 'offline', 'عن_بعد': 'online', 'remote': 'online', 'virtual': 'online', 'نعم': 'yes', 'لا': 'no', 'ايوه': 'yes', 'أيوه': 'yes', 'مجدوله': 'scheduled', 'جاريه': 'in_progress', 'نشطه': 'active', 'مؤرشفه': 'archived', 'محذوفه': 'deleted', 'مسددة': 'paid', 'مسدد': 'paid', 'مسدده': 'paid', 'المسددة': 'paid', 'المسدد': 'paid', 'خالصة': 'paid', 'خالص': 'paid', 'خالصه': 'paid', 'سدد': 'paid', 'تم_السداد': 'paid', settled: 'paid', cleared: 'paid', paid_in_full: 'paid', 'غير_مسددة': 'not_paid', 'غير_مسدد': 'not_paid', 'غير_مسدده': 'not_paid', 'مش_مسدد': 'not_paid', unsettled: 'not_paid', 'مجاناً': 'exempted', 'مجانا': 'exempted', 'مجاني': 'exempted', 'مجانية': 'exempted', 'مجانيه': 'exempted', 'بدون_مقابل': 'exempted', 'بلا_مقابل': 'exempted', free: 'exempted', complimentary: 'exempted', 'معفاة': 'exempted', 'بعذر': 'absent', 'معذور': 'absent', 'معذورة': 'absent', 'معذوره': 'absent', 'غياب_بعذر': 'absent', 'غائب_بعذر': 'absent', 'غائبة_بعذر': 'absent', 'غايب_بعذر': 'absent', 'بدون_عذر': 'absent', 'غير_معذور': 'absent', excused: 'absent', unexcused: 'absent', 'اعتذر': 'absent', 'اعتذار': 'absent', 'مكالمة': 'online', 'مكالمه': 'online', 'فيديو': 'online', 'مكالمة_فيديو': 'online', 'زوم': 'online', zoom: 'online', video: 'online', video_call: 'online', 'حضورية': 'offline', 'جزئية': 'partial', 'مؤرشفة': 'archived', 'محذوفة': 'deleted', 'إلغاء': 'cancelled', 'الغاء': 'cancelled', 'ألغيت': 'cancelled', 'الغيت': 'cancelled', 'منجزة': 'completed', 'منجزه': 'completed', 'أنجزت': 'completed', 'انجزت': 'completed', 'دفعها': 'paid', 'دفعت': 'paid', 'مدفوعاً': 'paid', 'مدفوعا': 'paid', 'سددت': 'paid', 'سددها': 'paid', 'paid_up': 'paid', 'لم_يتم_الدفع': 'not_paid', 'بانتظار_الدفع': 'not_paid', 'مستحق': 'not_paid', 'مستحقة': 'not_paid', 'مستحقه': 'not_paid', 'آجل': 'not_paid', 'اجل': 'not_paid', 'بالآجل': 'not_paid', 'نصف_مدفوع': 'partial', 'مدفوع_جزئياً': 'partial', 'مدفوع_جزئيا': 'partial', 'دفع_جزئي': 'partial', 'half_paid': 'partial', 'partly_paid': 'partial', 'عربون': 'advance_payment', 'دفعة_مقدمة': 'advance_payment', 'دفعه_مقدمه': 'advance_payment', 'مقدماً': 'advance_payment', 'مقدما': 'advance_payment', 'deposit': 'advance_payment', 'حضر': 'present', 'حضرت': 'present', 'موجود': 'present', 'موجودة': 'present', 'موجوده': 'present', 'غاب': 'absent', 'غابت': 'absent', 'لم_يحضر': 'absent', 'لم_تحضر': 'absent', 'غير_حاضر': 'absent', 'مش_حاضر': 'absent', 'ما_حضرش': 'absent', 'محضرش': 'absent', 'no_show': 'absent', 'تأخر': 'late', 'تاخر': 'late', 'تأخرت': 'late', 'وصل_متأخر': 'late', 'حاضر_متأخر': 'late', 'اون_لاين': 'online', 'أون_لاين': 'online', 'إنترنت': 'online', 'انترنت': 'online', 'internet': 'online', 'بالزوم': 'online', 'google_meet': 'online', 'جوجل_ميت': 'online', 'وجهاً_لوجه': 'offline', 'بالحضور': 'offline', 'شخصياً': 'offline', 'شخصيا': 'offline', 'حضور_فعلي': 'offline', 'اكتملت': 'completed', 'اكتمل': 'completed', 'تمت_الحصة': 'completed', 'خلصت_الحصة': 'completed', 'done': 'completed', 'ended': 'completed', 'تم_الإلغاء': 'cancelled', 'تم_الالغاء': 'cancelled', 'ألغيت_الحصة': 'cancelled', 'الغيت_الحصة': 'cancelled', 'اتحذفت': 'deleted', 'انحذفت': 'deleted', 'حذفت': 'deleted', 'أرشفت': 'archived', 'ارشفت': 'archived', 'في_الأرشيف': 'archived', 'قادمة': 'scheduled', 'قادمه': 'scheduled', 'مقررة': 'scheduled', 'مقرره': 'scheduled', 'upcoming': 'scheduled', 'قيد_التحصيل': 'pending', 'بانتظار': 'pending', 'بدأت': 'in_progress', 'بدات': 'in_progress', 'شغالة': 'in_progress', 'شغاله': 'in_progress', 'started': 'in_progress', 'ongoing': 'in_progress', 'كل_حصة': 'per_lesson', 'بالجلسة': 'per_lesson', 'شهرياً': 'monthly', 'شهريا': 'monthly', 'أسبوعياً': 'weekly', 'اسبوعيا': 'weekly', 'سنوياً': 'yearly', 'يومياً': 'daily', 'تم_التحصيل': 'paid', 'محصلة': 'paid', 'محصل': 'paid', 'قبضت': 'paid', 'تم_القبض': 'paid', 'مدفوع_بالكامل': 'paid', 'دفع_بالكامل': 'paid', 'سدد_بالكامل': 'paid', 'تم_استلام_المبلغ': 'paid', 'المدفوعة': 'paid', 'fully_paid': 'paid', 'payment_received': 'paid', 'prepaid': 'paid', 'مدفوع_مقدماً': 'paid', 'مش_دافع': 'not_paid', 'ما_دفعش': 'not_paid', 'مادفعش': 'not_paid', 'لم_يسدد': 'not_paid', 'ما_سددش': 'not_paid', 'مديون': 'not_paid', 'مديونة': 'not_paid', 'عليه_فلوس': 'not_paid', 'مش_مدفوعة': 'not_paid', 'متأخر_في_الدفع': 'not_paid', 'outstanding': 'not_paid', 'overdue': 'not_paid', 'معفيه': 'exempted', 'إعفاء_كامل': 'exempted', 'اعفاء_كامل': 'exempted', 'خصم_كامل': 'exempted', 'free_of_charge': 'exempted', 'no_charge': 'exempted', 'بدون_فلوس': 'exempted', 'من_غير_فلوس': 'exempted', 'على_حسابي': 'exempted', 'دفع_جزء': 'partial', 'جزء_مدفوع': 'partial', 'دفعة_جزئية': 'partial', 'سدد_جزء': 'partial', 'نص_المبلغ': 'partial', 'part_paid': 'partial', 'partially': 'partial', 'دفعة_أولى': 'advance_payment', 'دفعة_اولى': 'advance_payment', 'قسط_مقدم': 'advance_payment', 'مقدم_الحجز': 'advance_payment', 'رصيد_مقدم': 'advance_payment', 'تحت_الحساب': 'advance_payment', 'advance': 'advance_payment', 'دخل_الحصة': 'present', 'دخلت': 'present', 'انضم': 'present', 'انضمت': 'present', 'حضر_الحصة': 'present', 'joined': 'present', 'attended': 'present', 'ماجاش': 'absent', 'ما_جاش': 'absent', 'مجاش': 'absent', 'ما_حضرتش': 'absent', 'تغيب': 'absent', 'تغيبت': 'absent', 'متغيب': 'absent', 'متغيبة': 'absent', 'فاتته_الحصة': 'absent', 'فاتتها_الحصة': 'absent', 'مريض': 'absent', 'مريضة': 'absent', 'عيان': 'absent', 'عيانة': 'absent', 'sick': 'absent', 'جه_متأخر': 'late', 'جت_متأخرة': 'late', 'دخل_متأخر': 'late', 'دخلت_متأخرة': 'late', 'arrived_late': 'late', 'على_الزوم': 'online', 'عن_طريق_الزوم': 'online', 'عبر_الإنترنت': 'online', 'teams': 'online', 'microsoft_teams': 'online', 'تيمز': 'online', 'skype': 'online', 'سكايب': 'online', 'مكالمة_صوتية': 'online', 'هاتفي': 'online', 'في_السنتر': 'offline', 'بالسنتر': 'offline', 'سنتر': 'offline', 'حضور_في_السنتر': 'offline', 'in_centre': 'offline', 'لغيت': 'cancelled', 'لغيتها': 'cancelled', 'ألغيتها': 'cancelled', 'اتكنسلت': 'cancelled', 'كنسلت': 'cancelled', 'ملغيه': 'cancelled', 'الملغية': 'cancelled', 'تم_إلغاؤها': 'cancelled', 'تم_الغاؤها': 'cancelled', 'اتلغت_الحصة': 'cancelled', 'خلصنا': 'completed', 'خلصنا_الحصة': 'completed', 'الحصة_خلصت': 'completed', 'منتهيه': 'completed', 'المنتهية': 'completed', 'taught': 'completed', 'محجوزة': 'scheduled', 'محددة': 'scheduled', 'مخططة': 'scheduled', 'booked': 'scheduled', 'planned': 'scheduled', 'بدأنا': 'in_progress', 'شغالين': 'in_progress', 'في_الحصة': 'in_progress', 'live': 'in_progress', 'إيرادات': 'income', 'مدخول': 'income', 'مقبوضات': 'income', 'إيداع': 'income', 'ايداع': 'income', 'راتب': 'income', 'مرتب': 'income', 'نفقات': 'expense', 'سحب': 'expense', 'withdrawal': 'expense', 'حوالة': 'transfer', 'تحويل_بنكي': 'transfer', 'ربع_سنوي': 'quarterly', 'نصف_سنوي': 'semiannual', 'half_yearly': 'semiannual', 'كل_أسبوعين': 'biweekly', 'كل_اسبوعين': 'biweekly', 'كل_شهرين': 'every_2_months', 'مرتين_شهريا': 'semimonthly', 'مرتين_في_الشهر': 'semimonthly', 'twice_monthly': 'semimonthly', 'المسدده': 'paid', 'الملغاه': 'cancelled', 'غائبه': 'absent', 'متأخره': 'late', 'مكالمه_فيديو': 'online', 'غائبه_بعذر': 'absent', 'تمت_الحصه': 'completed', 'خلصت_الحصه': 'completed', 'ألغيت_الحصه': 'cancelled', 'الغيت_الحصه': 'cancelled', 'كل_حصه': 'per_lesson', 'بالجلسه': 'per_lesson', 'باقه': 'package', 'محفظه': 'wallet', 'تسويه': 'adjustment', 'أسبوعيا': 'weekly', 'سنويا': 'yearly', 'يوميا': 'daily', 'محصله': 'paid', 'المدفوعه': 'paid', 'مدفوع_مقدما': 'paid', 'مديونه': 'not_paid', 'مش_مدفوعه': 'not_paid', 'علي_حسابي': 'exempted', 'دفعه_جزئيه': 'partial', 'دفعه_أولي': 'advance_payment', 'دفعه_اولي': 'advance_payment', 'دخل_الحصه': 'present', 'حضر_الحصه': 'present', 'متغيبه': 'absent', 'فاتته_الحصه': 'absent', 'فاتتها_الحصه': 'absent', 'مريضه': 'absent', 'عيانه': 'absent', 'جت_متأخره': 'late', 'دخلت_متأخره': 'late', 'علي_الزوم': 'online', 'مكالمه_صوتيه': 'online', 'الملغيه': 'cancelled', 'اتلغت_الحصه': 'cancelled', 'خلصنا_الحصه': 'completed', 'الحصه_خلصت': 'completed', 'المنتهيه': 'completed', 'محجوزه': 'scheduled', 'محدده': 'scheduled', 'مخططه': 'scheduled', 'في_الحصه': 'in_progress', 'حواله': 'transfer', 'بالحصه': 'per_lesson', 'غايبه': 'absent', 'متاخره': 'late', 'bezahlt': 'paid', 'vorausbezahlt': 'paid', 'unbezahlt': 'not_paid', 'nicht_bezahlt': 'not_paid', 'offen': 'not_paid', 'fällig': 'not_paid', 'faellig': 'not_paid', 'befreit': 'exempted', 'kostenlos': 'exempted', 'gratis': 'exempted', 'teilzahlung': 'partial', 'teilweise_bezahlt': 'partial', 'anzahlung': 'advance_payment', 'abgesagt': 'cancelled', 'ausgefallen': 'cancelled', 'stattgefunden': 'completed', 'abgeschlossen': 'completed', 'geplant': 'scheduled', 'anwesend': 'present', 'abwesend': 'absent', 'krank': 'absent', 'entschuldigt': 'absent', 'verspätet': 'late', 'präsenz': 'offline', 'praesenz': 'offline', 'المكتمله': 'completed', 'الحاضر': 'present', 'الحاضره': 'present', 'الغائبه': 'absent', 'المتأخر': 'late', 'المعلق': 'pending', 'المؤرشف': 'archived', 'المحذوف': 'deleted', 'النشط': 'active', 'المجدوله': 'scheduled', 'الجاريه': 'in_progress', 'الجزئي': 'partial', 'مدفوعين': 'paid', 'مسددين': 'paid', 'حاضرين': 'present', 'غائبين': 'absent', 'مكتملين': 'completed', 'ملغيين': 'cancelled', 'معفيين': 'exempted', 'متأخرين': 'late', 'استلمت': 'paid', 'وصلني': 'paid', 'تم_الاستلام': 'paid', 'وصل_المبلغ': 'paid', 'دفع_كامل': 'paid', 'سداد_كامل': 'paid', 'تم_الدفع_بنجاح': 'paid', 'خدت_الفلوس': 'paid', 'لسه_ما_دفعش': 'not_paid', 'لسا_مدفعش': 'not_paid', 'باقي_عليه': 'not_paid', 'عليه_مبلغ': 'not_paid', 'دفع_النص': 'partial', 'دفعت_النص': 'partial', 'دفع_نصف_المبلغ': 'partial', 'مجامله': 'exempted', 'إيراد': 'income', 'ايراد': 'income', 'أرباح': 'income', 'ارباح': 'income', 'einnahmen': 'income', 'einnahme': 'income', 'مصاريف': 'expense', 'خساره': 'expense', 'ausgaben': 'expense', 'ausgabe': 'expense', 'überweisung': 'transfer', 'ueberweisung': 'transfer', 'bar': 'cash', 'كل_شهر': 'monthly', 'كل_أسبوع': 'weekly', 'كل_اسبوع': 'weekly', 'كل_يوم': 'daily', 'كل_سنه': 'yearly', 'نصف_شهري': 'semimonthly', 'fortnightly': 'biweekly', 'every_two_weeks': 'biweekly', 'täglich': 'daily', 'wöchentlich': 'weekly', 'monatlich': 'monthly', 'jährlich': 'yearly', 'vierteljährlich': 'quarterly', 'halbjährlich': 'semiannual', 'مؤجله': 'scheduled', 'مؤجل': 'scheduled', 'المؤجله': 'scheduled', 'اتأجلت': 'scheduled', 'تأجيل': 'scheduled', postponed: 'scheduled', rescheduled: 'scheduled', deferred: 'scheduled', verschoben: 'scheduled', verlegt: 'scheduled', held: 'completed', conducted: 'completed', delivered: 'completed', gehalten: 'completed', 'durchgeführt': 'completed', paid_in_cash: 'paid', cash_paid: 'paid', received: 'paid', collected: 'paid', settled_up: 'paid', erhalten: 'paid', eingegangen: 'paid', partially_paid: 'partial', comped: 'exempted', in_arrears: 'not_paid', balance_due: 'not_paid', amount_due: 'not_paid', 'überfällig': 'not_paid', ueberfaellig: 'not_paid', ausstehend: 'not_paid', payment_pending: 'pending', tardy: 'late', on_time: 'present', 'pünktlich': 'present', puenktlich: 'present', absentee: 'absent', unentschuldigt: 'absent', fehlend: 'absent', distance_learning: 'online', e_learning: 'online', webinar: 'online', on_campus: 'offline', at_center: 'offline', at_centre: 'offline', classroom: 'offline', 'في_الفصل': 'offline', 'بالمدرسه': 'offline', salary: 'income', bonus: 'income', 'مكافأه': 'income', 'استرداد': 'income', rent: 'expense', 'إيجار': 'expense', 'ايجار': 'expense', 'فواتير': 'expense', 'مواصلات': 'expense', every_month: 'monthly', every_week: 'weekly', every_day: 'daily', every_year: 'yearly', alle_zwei_wochen: 'biweekly', zweimal_monatlich: 'semimonthly', '14_tägig': 'biweekly', 'كل_يومين': 'every_2_days', 'مرتين_في_الأسبوع': 'twice_weekly', 'مرتين_في_الاسبوع': 'twice_weekly', 'مرتين_أسبوعيا': 'twice_weekly', 'مرتين_اسبوعيا': 'twice_weekly', twice_a_week: 'twice_weekly', cancelled_by_student: 'cancelled', cancelled_by_teacher: 'cancelled', cancelled_by_parent: 'cancelled', canceled_by_student: 'cancelled', canceled_by_teacher: 'cancelled', canceled_by_parent: 'cancelled', in_session: 'in_progress', left_early: 'present', 'مشي_بدري': 'present', 'حضر_نص_الحصه': 'present', partial_attendance: 'present', refunded: 'not_paid', void: 'not_paid', voided: 'not_paid', 'تم_الاسترداد': 'not_paid', charged: 'not_paid', invoiced: 'not_paid', billed: 'not_paid', to_be_paid: 'not_paid', yet_to_pay: 'not_paid', pay_later: 'not_paid', 'لسه_هيدفع': 'not_paid', 'هيدفع_بعدين': 'not_paid', waived_fee: 'exempted', fee_waived: 'exempted', on_hold: 'pending', paused: 'pending', frozen: 'pending', 'معلقه': 'pending', 'موقوفه': 'pending', 'مجمده': 'pending', every_2_weeks: 'biweekly', every_other_week: 'biweekly', alle_2_wochen: 'biweekly', every_fortnight: 'biweekly', every_other_month: 'every_2_months', semi_annual: 'semiannual', 'كل_نصف_سنه': 'semiannual', 'كل_ربع_سنه': 'quarterly', jeden_monat: 'monthly', jede_woche: 'weekly', jeden_tag: 'daily', jedes_jahr: 'yearly', '3_times_a_week': 'thrice_weekly', three_times_a_week: 'thrice_weekly', 'ثلاث_مرات_أسبوعيا': 'thrice_weekly', 'ثلاث_مرات_اسبوعيا': 'thrice_weekly', 'كل_٣_أيام': 'every_3_days', 'كل_3_أيام': 'every_3_days', 'كل_٣_ايام': 'every_3_days', 'كل_3_ايام': 'every_3_days', 'كل_ثلاثه_أيام': 'every_3_days', 'كل_ثلاثه_ايام': 'every_3_days', gift: 'income', 'هديه': 'income', commission: 'income', 'عموله': 'income', taxes: 'expense', 'ضرائب': 'expense', insurance: 'expense', 'تأمين': 'expense', subscription: 'expense', 'اشتراك': 'expense', utilities: 'expense', 'مرافق': 'expense', 'كهرباء': 'expense', food: 'expense', 'طعام': 'expense', health: 'expense', 'علاج': 'expense', shopping: 'expense', 'تسوق': 'expense', travel: 'expense', 'سفر': 'expense', fees: 'expense', 'رسوم': 'expense', penalty: 'expense', 'غرامه': 'expense', donation: 'expense', 'تبرع': 'expense', fully_settled: 'paid', all_paid: 'paid', payment_complete: 'paid', payment_completed: 'paid', balance_cleared: 'paid', zero_balance: 'paid', no_balance_due: 'paid', nothing_due: 'paid', 'تمت_التسويه': 'paid', 'اتسددت': 'paid', 'اتسدد': 'paid', 'خلص_اللي_عليه': 'paid', 'خلصت_اللي_عليها': 'paid', 'مفيش_عليه_حاجه': 'paid', 'مفيش_عليها_حاجه': 'paid', overpaid: 'paid', 'دفع_زياده': 'paid', 'دفعت_زياده': 'paid', awaiting_payment: 'not_paid', pending_payment: 'not_paid', due_now: 'not_paid', will_pay: 'not_paid', promised_to_pay: 'not_paid', 'وعد_يدفع': 'not_paid', 'وعدت_تدفع': 'not_paid', 'لسه_عليه': 'not_paid', 'لسه_عليها': 'not_paid', 'متبقي_عليه': 'not_paid', 'متبقي_عليها': 'not_paid', refunded_to_parent: 'not_paid', partly_settled: 'partial', 'دفع_جزء_من_المبلغ': 'partial', 'دفعت_جزء_من_المبلغ': 'partial', 'سدد_نصها': 'partial', 'سددت_نصها': 'partial', partially_refunded: 'partial', scholarship: 'exempted', 'منحه': 'exempted', 'منحه_كامله': 'exempted', on_the_house: 'exempted', 'ضيافه': 'exempted', courtesy: 'exempted', called_off: 'cancelled', no_lesson: 'cancelled', 'مفيش_حصه': 'cancelled', 'ما_فيش_حصه': 'cancelled', lesson_done: 'completed', wrapped_up: 'completed', 'تمت_الحصه_بنجاح': 'completed', to_be_held: 'scheduled', 'لسه_هتتاخد': 'scheduled', 'لسه_هيتاخد': 'scheduled', came_late: 'late', 'وصلت_متأخره': 'late', 'وصلت_متاخره': 'late', excused_absence: 'absent', 'غياب_مبرر': 'absent', 'من_البيت': 'online', in_the_classroom: 'offline', cashback: 'income', groceries: 'expense', transportation: 'expense', medical: 'expense', education: 'expense', clothing: 'expense', entertainment: 'expense', charity: 'expense', loan_repayment: 'expense', 'زكاه': 'expense', 'صدقه': 'expense', 'بقاله': 'expense', 'أدويه': 'expense', 'ادويه': 'expense', 'ملابس': 'expense', 'ترفيه': 'expense', 'قسط': 'expense', 'مصاريف_مدرسه': 'expense', twice_a_month: 'semimonthly', once_a_week: 'weekly', once_a_month: 'monthly', 'مره_في_الأسبوع': 'weekly', 'مره_في_الاسبوع': 'weekly', 'مره_في_الشهر': 'monthly', einmal_pro_woche: 'weekly', einmal_im_monat: 'monthly', zweimal_im_monat: 'semimonthly', every_quarter: 'quarterly', twice_a_year: 'semiannual', 'مرتين_في_السنه': 'semiannual', 'تم_الدفع_بالكامل': 'paid', beglichen: 'paid', ausgeglichen: 'paid', unpaid_balance: 'not_paid', still_owes: 'not_paid', 'لسه_مدفعش': 'not_paid', noch_offen: 'not_paid', paid_half: 'partial', 'دفع_النصف': 'partial', 'fällt_aus': 'cancelled', faellt_aus: 'cancelled', fertig: 'completed', 'الجايه': 'scheduled', bevorstehend: 'scheduled', arrived_on_time: 'present', 'حضر_في_معاده': 'present', via_zoom: 'online', per_zoom: 'online', 'علي_زووم': 'online', vor_ort: 'offline', alle_zwei_monate: 'every_2_months', semi_monthly: 'semimonthly', once_a_year: 'yearly', einmal_pro_jahr: 'yearly', '4_times_a_month': 'four_times_monthly', four_times_a_month: 'four_times_monthly', 'أربع_مرات_في_الشهر': 'four_times_monthly', 'اربع_مرات_في_الشهر': 'four_times_monthly', interest: 'income', 'فوائد': 'income', dividend: 'income', pension: 'income', 'معاش': 'income', mortgage: 'expense', 'بنزين': 'expense', fuel: 'expense', parking: 'expense', 'صيانه': 'expense', maintenance: 'expense', 'حضانه': 'expense', childcare: 'expense', 'فاتوره': 'expense', bill: 'expense', 'كهربا': 'expense', 'مياه': 'expense', 'غاز': 'expense', 'تم_تحويل_المبلغ': 'paid', 'حول_المبلغ': 'paid', 'المبلغ_وصل': 'paid', 'استلمت_المبلغ': 'paid', cash_received: 'paid', money_received: 'paid', transfer_received: 'paid', 'لم_يتم_السداد': 'not_paid', payment_outstanding: 'not_paid', balance_outstanding: 'not_paid', still_to_pay: 'not_paid', offener_betrag: 'not_paid', noch_zu_zahlen: 'not_paid', 'غير_مسدد_بعد': 'not_paid', 'دفع_جزء_وباقي_جزء': 'partial', partial_payment_made: 'partial', paid_part: 'partial', 'معفي_من_الدفع': 'exempted', 'لا_يوجد_مبلغ_مستحق': 'exempted', no_fee: 'exempted', fee_exempt: 'exempted', 'gebührenfrei': 'exempted', 'الحصه_اتلغت': 'cancelled', lesson_cancelled: 'cancelled', session_cancelled: 'cancelled', wurde_abgesagt: 'cancelled', findet_nicht_statt: 'cancelled', lesson_finished: 'completed', session_completed: 'completed', 'انتهت_الحصه': 'completed', 'الحصه_انتهت': 'completed', lesson_scheduled: 'scheduled', 'الحصه_الجايه': 'scheduled', steht_an: 'scheduled', was_present: 'present', 'كان_حاضر': 'present', 'حضرت_الحصه': 'present', 'تأخرت_عن_الحصه': 'late', late_arrival: 'late', 'kam_zu_spät': 'late', 'كان_غائب': 'absent', 'لم_يحضر_الحصه': 'absent', was_absent: 'absent', nicht_erschienen: 'absent', online_via_zoom: 'online', zoom_lesson: 'online', 'حصه_أونلاين': 'online', per_video: 'online', 'über_zoom': 'online', via_meet: 'online', 'حصه_حضوريه': 'offline', in_person_lesson: 'offline', offline_lesson: 'offline', im_klassenzimmer: 'offline', 'في_المدرسه': 'offline', every_other_day: 'every_2_days', alle_zwei_tage: 'every_2_days', every_two_months: 'every_2_months', '3_times_a_month': 'three_times_monthly', three_times_a_month: 'three_times_monthly', every_half_year: 'semiannual', semi_annually: 'semiannual', alle_zwei_jahre: 'every_2_years', 'كل_سنتين': 'every_2_years', once_every_two_years: 'every_2_years', alle_drei_wochen: 'every_3_weeks', dreimal_pro_woche: 'thrice_weekly', every_six_months: 'every_6_months', 'عائد': 'income', rental_income: 'income', salary_payment: 'income', 'مرتب_شهري': 'income', supermarket: 'expense', 'سوبر_ماركت': 'expense', restaurant: 'expense', 'مطعم': 'expense', coffee: 'expense', 'قهوه': 'expense', taxi: 'expense', 'تاكسي': 'expense', pharmacy: 'expense', 'صيدليه': 'expense', doctor: 'expense', 'دكتور': 'expense', hospital: 'expense', 'مستشفي': 'expense', internet_bill: 'expense', 'اشتراك_إنترنت': 'expense', mobile_recharge: 'expense', 'شحن_موبايل': 'expense', books: 'expense', 'كتب': 'expense', printing: 'expense', 'طباعه': 'expense', car_repair: 'expense', 'تصليح_العربيه': 'expense', rent_payment: 'expense', 'دفع_الإيجار': 'expense', 'هدايا': 'expense', gifts: 'expense', 'تم_دفع_المبلغ': 'paid', 'دفع_المبلغ_كامل': 'paid', paid_the_amount: 'paid', payment_done: 'paid', 'تم_تحويل_الفلوس': 'paid', 'وصل_التحويل': 'paid', 'überwiesen': 'paid', zahlung_erhalten: 'paid', 'المبلغ_لم_يصل': 'not_paid', 'لسه_ما_وصلش': 'not_paid', not_received_yet: 'not_paid', zahlung_ausstehend: 'not_paid', rechnung_offen: 'not_paid', 'دفع_جزء_من_الفلوس': 'partial', 'جزء_اتدفع': 'partial', half_payment: 'partial', teilbetrag_bezahlt: 'partial', 'من_غير_ما_يدفع': 'exempted', kostenfrei: 'exempted', 'ohne_gebühr': 'exempted', fee_free: 'exempted', 'تم_إلغاء_الحصه': 'cancelled', lesson_was_cancelled: 'cancelled', 'stunde_fällt_aus': 'cancelled', 'الحصه_تمت': 'completed', lesson_over: 'completed', stunde_beendet: 'completed', 'الحصه_القادمه': 'scheduled', upcoming_lesson: 'scheduled', 'nächste_stunde': 'scheduled', 'حضر_في_الوقت': 'present', was_there: 'present', war_da: 'present', 'جاء_متأخر': 'late', 'verspätet_gekommen': 'late', 'ما_حضرش_الحصه': 'absent', did_not_attend: 'absent', nicht_da: 'absent', fehlte: 'absent', 'عن_طريق_الإنترنت': 'online', via_internet: 'online', online_lesson: 'online', im_online_unterricht: 'online', face_to_face_lesson: 'offline', 'حضور_في_المدرسه': 'offline', every_ten_days: 'every_10_days', alle_zehn_tage: 'every_10_days', 'كل_عشره_أيام': 'every_10_days', 'كل_عشره_ايام': 'every_10_days', 'alle_fünf_wochen': 'every_5_weeks', once_every_three_months: 'every_3_months', 'كل_ثلاثه_شهور': 'every_3_months', four_times_a_week: 'four_times_weekly', 'أربع_مرات_أسبوعيا': 'four_times_weekly', 'اربع_مرات_اسبوعيا': 'four_times_weekly', viermal_pro_woche: 'four_times_weekly', every_eighteen_months: 'every_18_months', alle_sechs_monate: 'every_6_months', freelance_income: 'income', 'دخل_إضافي': 'income', 'بيع': 'income', sales: 'income', bus_fare: 'expense', haircut: 'expense', 'حلاقه': 'expense', gym: 'expense', 'جيم': 'expense', petrol: 'expense', school_fees: 'expense', 'مصاريف_المدرسه': 'expense', water_bill: 'expense', 'فاتوره_المياه': 'expense', electricity: 'expense', 'سدد_المبلغ_بالكامل': 'paid', 'خلص_الحساب': 'paid', 'حسابه_خالص': 'paid', paid_the_full_amount: 'paid', fully_paid_up: 'paid', alles_bezahlt: 'paid', betrag_beglichen: 'paid', 'الفلوس_وصلت': 'paid', 'استلمت_الفلوس': 'paid', 'سدد_اللي_عليه': 'paid', 'دفع_اللي_عليه_كله': 'paid', 'ما_عليهوش_حاجه': 'paid', 'رصيده_صفر': 'paid', 'تمت_المحاسبه': 'paid', 'لسه_عليه_فلوس': 'not_paid', 'لسه_مديون': 'not_paid', 'في_ذمته': 'not_paid', outstanding_amount: 'not_paid', betrag_offen: 'not_paid', 'لم_يسدد_بعد': 'not_paid', 'ما_دفعش_لسه': 'not_paid', 'الفلوس_ما_وصلتش': 'not_paid', 'التحويل_ما_وصلش': 'not_paid', waiting_for_payment: 'not_paid', 'في_انتظار_التحويل': 'not_paid', 'سدد_نصف_المبلغ': 'partial', paid_half_the_amount: 'partial', paid_partly: 'partial', 'جزء_من_المبلغ_اتدفع': 'partial', 'دفع_العربون': 'advance_payment', deposit_paid: 'advance_payment', anzahlung_geleistet: 'advance_payment', 'مجاني_تماما': 'exempted', completely_free: 'exempted', lesson_cancelled_today: 'cancelled', stunde_abgesagt: 'cancelled', 'اتأجلت_الحصه': 'scheduled', 'تأجيل_الحصه': 'scheduled', lesson_postponed: 'scheduled', 'الحصه_اتأجلت_لبكره': 'scheduled', stunde_vorbei: 'completed', 'حصه_مجدوله': 'scheduled', 'معاد_الحصه_الجايه': 'scheduled', lesson_booked: 'scheduled', terminiert: 'scheduled', gebucht: 'scheduled', 'حصه_محجوزه': 'scheduled', present_today: 'present', 'تأخر_عن_الحصه': 'late', 'zu_spät': 'late', 'غاب_عن_الحصه': 'absent', absent_today: 'absent', 'مش_موجود': 'absent', remote_lesson: 'online', virtuell: 'online', 'علي_زوم': 'online', semiannually: 'semiannual', twice_yearly: 'semiannual', annually: 'yearly', 'ثلاث_مرات_شهريا': 'three_times_monthly', 'ثلاث_مرات_في_الشهر': 'three_times_monthly', dreimal_im_monat: 'three_times_monthly', rent_income: 'income', 'إيجار_وارد': 'income', 'ايجار_وارد': 'income', refund_received: 'income', 'هديه_وارده': 'income', transport: 'expense', uber: 'expense', 'أوبر': 'expense', medicine: 'expense', 'دواء': 'expense', 'طبيب': 'expense', clothes: 'expense', shoes: 'expense', 'حذاء': 'expense', 'فاتوره_النت': 'expense', phone_bill: 'expense', 'فاتوره_الموبايل': 'expense', stationery: 'expense', 'أدوات_مكتبيه': 'expense', zakat: 'expense', 'سداد_قرض': 'expense', tuition: 'expense', 'مصروفات_دراسيه': 'expense', 'خلصت_حسابها': 'paid', 'حسابها_خلص': 'paid', 'خلص_حسابه': 'paid', paid_in_full_today: 'paid', rechnung_bezahlt: 'paid', 'تم_إرسال_المبلغ': 'paid', 'وصلني_التحويل': 'paid', 'سددت_حسابها': 'paid', 'لسه_ما_سددش': 'not_paid', 'لسه_ما_سددتش': 'not_paid', 'مبلغ_مستحق': 'not_paid', 'الدفع_لم_يصل': 'not_paid', 'دفع_نص': 'partial', 'سددت_نص': 'partial', paid_a_portion: 'partial', 'الحصه_فاتت': 'completed', 'حاضر_النهارده': 'present', 'حاضره_النهارده': 'present', nicht_anwesend: 'absent', online_class: 'online', 'وجه_لوجه': 'offline', 'أسبوع_وأسبوع_لا': 'biweekly', 'كل_أسبوعين_مره': 'biweekly', zweimal_wöchentlich: 'twice_weekly', '٣_مرات_أسبوعيا': 'thrice_weekly', dreimal_wöchentlich: 'thrice_weekly', 'كل_ست_شهور': 'semiannual', 'راتب_وارد': 'income', gehalt: 'income', 'prämie': 'income', 'فوايد_بنك': 'income', zinsen: 'income', lebensmittel: 'expense', electricity_bill: 'expense', 'فاتوره_الكهربا': 'expense', stromrechnung: 'expense', 'فاتوره_الميه': 'expense', wasserrechnung: 'expense', miete: 'expense', benzin: 'expense', doctor_visit: 'expense', arzt: 'expense', apotheke: 'expense', schulgeld: 'expense', tax: 'expense', 'ضرايب': 'expense', steuer: 'expense', versicherung: 'expense', spende: 'expense', repair: 'expense', 'تصليح': 'expense', reparatur: 'expense', friseur: 'expense', 'حولت_الفلوس': 'paid', 'دفعت_كله': 'paid', 'خلاص_دفعت': 'paid', bezahlt_worden: 'paid', geld_erhalten: 'paid', all_paid_up: 'paid', 'أنهت_الدفع': 'paid', 'انهت_الدفع': 'paid', 'لسه_مديونه': 'not_paid', 'عليها_فلوس': 'not_paid', 'المبلغ_لسه_ما_وصلش': 'not_paid', 'ما_وصلش_الدفع': 'not_paid', 'لسه_عليها_حساب': 'not_paid', 'لم_يتم_الدفع_بعد': 'not_paid', 'دفعت_شويه': 'partial', 'جزء_من_المبلغ': 'partial', paid_some: 'partial', 'كانت_موجوده_النهارده': 'present', anwesend_gewesen: 'present', 'ما_جاتش': 'absent', 'غابت_النهارده': 'absent', 'präsenzunterricht': 'offline', stunde_gehalten: 'completed', 'يوم_ويوم_لا': 'every_2_days', jeden_zweiten_tag: 'every_2_days', every_two_days: 'every_2_days', 'كل_تلات_أيام': 'every_3_days', 'كل_تلات_ايام': 'every_3_days', 'نص_سنوي': 'semiannual', provision: 'income', gewinn: 'income', mieteinnahme: 'income', verkauf: 'income', geschenk: 'income', fahrtkosten: 'expense', 'أكل': 'expense', essen: 'expense', kleidung: 'expense', 'موبايل': 'expense', handy: 'expense', 'bücher': 'expense', abo: 'expense', fitnessstudio: 'expense', 'zahlung_eingegangen': 'paid', 'betrag_erhalten': 'paid', 'paid_completely': 'paid', 'vollständig_bezahlt': 'paid', 'اتحصل_المبلغ': 'paid', 'حولت_المبلغ_كامل': 'paid', 'دفعت_الحساب_كله': 'paid', 'لسه_ما_دفعتش': 'not_paid', 'ما_سددتش': 'not_paid', 'لم_تسدد_بعد': 'not_paid', 'offene_rechnung': 'not_paid', 'owes_money': 'not_paid', 'الدفع_متأخر': 'not_paid', 'لسه_الحساب_مفتوح': 'not_paid', 'دفعت_جزء': 'partial', 'سددت_جزء': 'partial', 'partial_payment': 'partial', 'سداد_جزئي': 'partial', 'دفعت_شويه_من_الحساب': 'partial', 'جات_النهارده': 'present', 'كانت_حاضره': 'present', 'war_anwesend': 'present', 'attended_today': 'present', 'showed_up': 'present', 'غايبه_النهارده': 'absent', 'مش_موجوده_النهارده': 'absent', 'war_nicht_da': 'absent', 'failed_to_attend': 'absent', 'fernunterricht': 'online', 'online_unterricht': 'online', 'في_المركز': 'offline', 'stunde_stattgefunden': 'completed', 'unterricht_gehalten': 'completed', 'lesson_held': 'completed', 'الحصه_اتعملت': 'completed', 'تم_عقد_الحصه': 'completed', 'lesson_called_off': 'cancelled', 'كل_أربع_أيام': 'every_4_days', 'كل_اربع_ايام': 'every_4_days', 'alle_drei_tage': 'every_3_days', 'every_three_days': 'every_3_days', 'كل_خمس_أيام': 'every_5_days', 'كل_خمس_ايام': 'every_5_days', 'alle_fünf_tage': 'every_5_days', 'every_five_days': 'every_5_days', 'zweimal_pro_woche': 'twice_weekly', 'كل_تلات_شهور': 'quarterly', 'كل_نص_شهر': 'semimonthly', 'zuschuss': 'income', 'دعم': 'income', 'rückerstattung': 'income', 'dividende': 'income', 'أرباح_أسهم': 'income', 'nebeneinkommen': 'income', 'honorar': 'income', 'أتعاب': 'income', 'fahrkarte': 'expense', 'kaffee': 'expense', 'gasrechnung': 'expense', 'فاتوره_الغاز': 'expense', 'wartung': 'expense', 'büromaterial': 'expense', 'druckkosten': 'expense', 'werbung': 'expense', 'إعلانات': 'expense', 'تسويق': 'expense', 'marketing': 'expense', 'وقود': 'expense', 'reise': 'expense', 'فندق': 'expense', 'hotel': 'expense', 'betrag_überwiesen': 'paid', 'amount_received': 'paid', 'سددت_الحساب': 'paid', 'حسابها_اتسدد': 'paid', 'money_transferred': 'paid', 'الفلوس_اتحولت': 'paid', 'ausstehende_zahlung': 'not_paid', 'الفاتوره_مفتوحه': 'not_paid', 'لسه_الفاتوره_مفتوحه': 'not_paid', 'offener_posten': 'not_paid', 'balance_still_owed': 'not_paid', 'دفعت_نص_الحساب': 'partial', 'سددت_نصف_الحساب': 'partial', 'half_of_it_paid': 'partial', 'دفعت_ربع_المبلغ': 'partial', 'حضرت_النهارده': 'present', 'وصلت_الحصه': 'present', 'sie_war_da': 'present', 'she_attended': 'present', 'ما_جاتش_النهارده': 'absent', 'did_not_show_up': 'absent', 'هي_ما_جاتش': 'absent', 'zoom_unterricht': 'online', 'video_lesson': 'online', 'حصه_فيديو': 'online', 'عن_طريق_النت': 'online', 'الدرس_خلص': 'completed', 'stunde_ausgefallen': 'cancelled', 'free_lesson': 'exempted', 'حصه_مجانيه': 'exempted', 'معفيه_من_الدفع': 'exempted', 'كل_ست_أيام': 'every_6_days', 'كل_ست_ايام': 'every_6_days', 'alle_sechs_tage': 'every_6_days', 'every_six_days': 'every_6_days', 'كل_عشر_أيام': 'every_10_days', 'كل_عشر_ايام': 'every_10_days', 'كل_أربع_شهور': 'every_4_months', 'كل_اربع_شهور': 'every_4_months', 'alle_vier_monate': 'every_4_months', 'every_four_months': 'every_4_months', 'كل_خمس_شهور': 'every_5_months', 'alle_fünf_monate': 'every_5_months', 'every_five_months': 'every_5_months', 'راتب_شهري': 'income', 'gehaltseingang': 'income', 'دخل_شهري': 'income', 'schulmaterial': 'expense', 'أدوات_مدرسيه': 'expense', 'ضريبه': 'expense', 'رسوم_بنكيه': 'expense', 'bankgebühren': 'expense', 'medikamente': 'expense', 'إيجار_شقه': 'expense', 'geschenke': 'expense', 'مصاريف_بيت': 'expense', 'supermarkt': 'expense', 'versicherungsbeitrag': 'expense', 'اشتراك_شهري': 'expense' , payment_cleared: 'paid', 'تم_استلام_الدفع': 'paid', 'überweisung_erhalten': 'paid', cash_handed_over: 'paid', 'betrag_fällig': 'not_paid', 'المبلغ_مستحق': 'not_paid', 'لسه_عليهم_فلوس': 'not_paid', 'دفعت_تلت_المبلغ': 'partial', a_third_paid: 'partial', ein_drittel_bezahlt: 'partial', 'دفعت_معظم_المبلغ': 'partial', 'هي_موجوده': 'present', she_showed_up: 'present', 'حاضره_معانا': 'present', 'هي_غايبه': 'absent', she_was_away: 'absent', fehlte_heute: 'absent', 'حصه_جوجل_ميت': 'online', teams_unterricht: 'online', 'الدرس_اتعمل': 'completed', 'الدرس_اتلغي': 'cancelled', kostenlose_stunde: 'exempted', no_charge_lesson: 'exempted', 'كل_سبع_أيام': 'every_7_days', 'كل_سبع_ايام': 'every_7_days', every_seven_days: 'every_7_days', alle_sieben_tage: 'every_7_days', 'كل_تمن_أيام': 'every_8_days', 'كل_تمن_ايام': 'every_8_days', every_eight_days: 'every_8_days', alle_acht_tage: 'every_8_days', 'كل_سبع_شهور': 'every_7_months', every_seven_months: 'every_7_months', alle_sieben_monate: 'every_7_months', 'كل_تمن_شهور': 'every_8_months', every_eight_months: 'every_8_months', alle_acht_monate: 'every_8_months', bonus_payment: 'income', 'مكافأه_شهريه': 'income', 'كورسات': 'expense', weiterbildung: 'expense', 'أكل_وشرب': 'expense', geld_eingegangen: 'paid', rechnung_beglichen: 'paid', 'دفعت_كاش_النهارده': 'paid', paid_via_instapay: 'paid', 'حولت_انستاباي': 'paid', 'الرصيد_لسه_مفتوح': 'not_paid', 'في_ذمتها_مبلغ': 'not_paid', 'في_ذمته_مبلغ': 'not_paid', 'دفعت_جزء_بسيط': 'partial', small_part_paid: 'partial', einen_teil_bezahlt: 'partial', joined_the_lesson: 'present', 'ما_وصلتش': 'absent', did_not_show: 'absent', skype_lesson: 'online', 'حصه_فيس_تايم': 'online', 'مفيش_حصه_النهارده': 'cancelled', 'حصه_تجريبيه_مجانيه': 'exempted', trial_lesson_free: 'exempted', schnupperstunde_kostenlos: 'exempted', 'كل_تسع_أيام': 'every_9_days', 'كل_تسع_ايام': 'every_9_days', every_nine_days: 'every_9_days', alle_neun_tage: 'every_9_days', 'كل_تسع_شهور': 'every_9_months', every_nine_months: 'every_9_months', alle_neun_monate: 'every_9_months', 'كل_عشر_شهور': 'every_10_months', every_ten_months: 'every_10_months', alle_zehn_monate: 'every_10_months', 'فوايد': 'income', bank_interest: 'income', 'اشتراك_نت': 'expense', internet_subscription: 'expense', handyvertrag: 'expense', 'اشتراك_موبايل': 'expense' /* R53 paid/owing/att/platform/freq/finance-cat */ /* R52 paid/owing/att/platform/freq/finance-cat */ /* R51 paid/owing/att/platform/freq/finance-cat */ /* R50 paid/owing/att/platform/freq/finance-cat */ /* R49 paid/owing/att/platform/freq/finance-cat */ /* R48 paid/owing/att/platform/freq/finance-cat */ /* R47 settled/owing/postponed/att/platform/freq/finance-cat */ /* R46 paid-in-full/owing/att/platform/freq/finance-cat */ /* R45 transfer-received/owing/exempt/cancelled/att/platform/freq/finance-cat */ /* R44 beglichen/owes/fällt-aus/zoom/freq/finance-cat */ /* R43 settled/owing/scholarship/called-off/freq/finance-cat */ /* R42 cancelled-by/refund/on-hold/freq/finance-cat */ /* R41 postponed/held/en-de-pay/att/platform/finance/freq */ /* R40 german/definite/plural/received/finance/freq */ /* R39 folded keys */ /* R39 phrases/folding */ /* R38b verb forms */ }; // R38 settled/free/excused/online
const normTok26 = (v: unknown): string => { const t = typeof v === 'string' ? v.normalize('NFKC').trim().toLowerCase().replace(/[\u064B-\u0652\u0670\u0640\u200B-\u200F\uFEFF]/g, '').replace(/[\s-]+/g, '_').replace(/^[^a-z0-9\u00C0-\u024F\u0600-\u06FF]+/u, '').replace(/[^a-z0-9\u00C0-\u024F\u0600-\u06FF]+$/u, '').replace(/ة/g, 'ه').replace(/ى/g, 'ي') : ''; return TOK35[t] || t; }; // R35 Arabic/synonym tokens
// R32: 'on'/'y'/'1'/نعم flags + archivedAt/Arabic-status tombstones.
const flag26 = (v: unknown): boolean => v === true || v === 1 || ['true', 'yes', 'on', 'y', '1', 'نعم'].includes(normTok26(v));
const trimId26 = (v: unknown): string => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim());
const text26 = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const isGone26 = (e: any): boolean => Boolean(e) && (
  flag26(e.deleted) || flag26(e.isDeleted)
  || (typeof e.deletedAt === 'string' && e.deletedAt.trim() !== '' && !['false', 'no', '0'].includes(normTok26(e.deletedAt)))
  || (typeof e.deletedAt === 'number' && e.deletedAt > 0)
  || ['deleted', 'archived', 'محذوف', 'مؤرشف'].includes(normTok26(e.status))
  || (typeof e.archivedAt === 'string' && e.archivedAt.trim() !== '' && !['false', 'no', '0'].includes(normTok26(e.archivedAt)))
  || (typeof e.archivedAt === 'number' && e.archivedAt > 0)
  || flag26(e.archived) || flag26(e.isArchived));
const isLive26 = (e: any): boolean => Boolean(e) && !isGone26(e);

interface LessonReminderModalProps {
  lesson?: Lesson | null;
  group?: Group | null;
  recipientPhone?: string;
  onClose: () => void;
}

// Helper to format time to 12-hour clock (e.g. 18:00 -> 6:00 PM, 09:00 -> 9:00 AM).
// X-P2-20: the period marker (AM/PM, or ص/م in Arabic) is part of the result:
// the reminder message text uses this value, and without it "6:00" is
// ambiguous (6 AM or 6 PM). `lang` picks the marker language.
export const formatTimeTo12Hour = (timeStr?: string, lang: 'ar' | 'en' = 'en'): string => {
  if (!timeStr || typeof timeStr !== 'string') return '';
  const clean = timeStr.trim();
  // Army09 #5: normalize first — stored 12-hour forms ('5:00 PM',
  // '٥:٠٠ م') and ranges ('17:00 - 18:00') must not flip to AM or
  // leak the range tail into the minutes.
  const startToken = clean.split(/\s*[-–—]\s*/)[0] || clean;
  const normalized = normalizeTime(startToken);
  const match = normalized.match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return clean;
  let h = parseInt(match[1], 10);
  const mStr = match[2];
  if (isNaN(h) || h > 23) return clean;
  const isPm = h >= 12;
  h = h % 12;
  if (h === 0) h = 12;
  const period = lang === 'ar' ? (isPm ? 'م' : 'ص') : (isPm ? 'PM' : 'AM');
  return `${h}:${mStr} ${period}`;
};

// X-P2-16 — previous-homework detection for the reminder modal, pure and
// testable. Same rule as LessonControlModal.detectPreviousHomework: the
// fallback must be time-guarded (`lTime <= currentLessonTime`), or with no
// earlier lesson carrying homework it returns the newest lesson's homework —
// possibly from a lesson AFTER the current one.
export function findReminderPreviousHomework(
  lessons: Lesson[] | undefined | null,
  currentLesson: Lesson | null | undefined,
  groupId: string | undefined,
  studentId: string | undefined
): string {
  // 1. Direct from current lesson report if already noted
  if (text26(currentLesson?.report?.previousHomeworkDescription)) {
    return text26(currentLesson?.report?.previousHomeworkDescription);
  }
  if (text26(currentLesson?.report?.arabicPreviousHomework)) {
    return text26(currentLesson?.report?.arabicPreviousHomework);
  }

  // 2. Search previous lessons for this group or student.
  // Review21 integrator (CrossB partial): a classmate's private
  // lesson (studentId + groupId) is never this student's / the
  // group's previous homework. Group match counts group lessons
  // without studentId plus the specified student's own private
  // lessons; with no student specified (group send) private lessons
  // never count. The current lesson's own studentId constrains too,
  // so a mismatched explicit studentId cannot leak either way.
  const allowedStudentIds = new Set(
    [studentId, currentLesson?.studentId].map(id => trimId26(id)).filter(Boolean)
  );
  const realGroupId = trimId26(groupId) && normTok26(groupId) !== 'quick_group' ? trimId26(groupId) : undefined;
  const candidates = (lessons || []).filter(l => {
    if (!l) return false;
    if (currentLesson && trimId26(l.id) && trimId26(l.id) === trimId26(currentLesson.id)) return false;
    if (isGone26(l)) return false;
    if (normTok26(l.status) === 'cancelled') return false;

    const lStudentId = trimId26(l.studentId);
    if (lStudentId && !allowedStudentIds.has(lStudentId)) return false;
    // Both an explicit student and a different current-lesson student
    // named: only shared group lessons are safe for either.
    if (lStudentId && allowedStudentIds.size > 1) return false;

    const matchGroup = realGroupId && trimId26(l.groupId) === realGroupId;
    const attendanceKeys = l.report?.studentAttendance && typeof l.report.studentAttendance === 'object'
      ? Object.keys(l.report.studentAttendance).map(k => trimId26(k)) : [];
    const matchStudent = trimId26(studentId)
      && (lStudentId === trimId26(studentId) || attendanceKeys.includes(trimId26(studentId)));

    return Boolean(matchGroup || matchStudent);
  });

  if (candidates.length === 0) return '';

  // N9-L14: parse lesson starts the way getLessonStartMs does —
  // normalizeTime handles range times ('17:00 - 18:00') and Arabic
  // markers ('5:00 م'). The old `new Date(`${date}T${time}`)` was NaN
  // for those and isPrior defaulted to true, so a FUTURE lesson could
  // supply the "previous" homework. An unparseable time is "prior" only
  // when the DATE alone proves it (strictly earlier date).
  const reminderLessonStartMs = (l: Lesson): number | null => {
    if (!l.date) return null;
    try {
      const d = parseLocalDate(l.date);
      if (Number.isNaN(d.getTime())) return null;
      const token = normalizeTime((l.time || '').split('-')[0].trim());
      const m = token.match(/^(\d{1,2}):(\d{2})/);
      if (!m) return null;
      d.setHours(parseInt(m[1], 10), parseInt(m[2], 10), 0, 0);
      return d.getTime();
    } catch {
      return null;
    }
  };
  const reminderLessonDateMs = (l: Lesson): number | null => {
    if (!l.date) return null;
    try {
      const d = parseLocalDate(l.date);
      return Number.isNaN(d.getTime()) ? null : d.getTime();
    } catch {
      return null;
    }
  };
  const isPriorLesson = (l: Lesson, currentMs: number | null, currentDateMs: number | null): boolean => {
    const lMs = reminderLessonStartMs(l);
    if (lMs !== null && currentMs !== null) return lMs <= currentMs;
    const lDateMs = reminderLessonDateMs(l);
    if (lDateMs !== null && currentDateMs !== null) return lDateMs < currentDateMs;
    return false;
  };

  // Sort descending by date/time
  candidates.sort((a, b) => {
    const timeA = reminderLessonStartMs(a);
    const timeB = reminderLessonStartMs(b);
    if (timeA !== null && timeB !== null && timeA !== timeB) {
      return timeB - timeA;
    }
    if (timeA !== null && timeB === null) return -1;
    if (timeA === null && timeB !== null) return 1;
    const num26 = (v: unknown) => { const n = parseHumanNumber(v); return Number.isFinite(n) ? n : 0; };
    return num26(b.sessionNumber) - num26(a.sessionNumber);
  });

  const currentLessonTime = currentLesson ? reminderLessonStartMs(currentLesson) : Date.now();
  const currentLessonDateMs = currentLesson
    ? reminderLessonDateMs(currentLesson)
    : reminderLessonDateMs({ date: getLocalDateStr() } as Lesson);

  const earlier = candidates.find(l => {
    const isPrior = isPriorLesson(l, currentLessonTime, currentLessonDateMs);
    const hw = text26(l.report?.arabicHomeworkRequired) || text26(l.report?.homeworkDescription) || text26(l.report?.homeworkTitle);
    return isPrior && Boolean(hw);
  });

  // X-P2-16: the fallback used to have NO time condition — same fix as above.
  const fallback = earlier || candidates.find(l => {
    const isPrior = isPriorLesson(l, currentLessonTime, currentLessonDateMs);
    const hw = text26(l.report?.arabicHomeworkRequired) || text26(l.report?.homeworkDescription) || text26(l.report?.homeworkTitle);
    return isPrior && Boolean(hw);
  });

  return text26(fallback?.report?.arabicHomeworkRequired)
    || text26(fallback?.report?.homeworkDescription)
    || text26(fallback?.report?.homeworkTitle);
}

export const LessonReminderModal: React.FC<LessonReminderModalProps> = ({
  lesson,
  group,
  recipientPhone,
  onClose,
}) => {
  const { groups, students, lessons, getFullLessonsSnapshot, setLessonSessionNumberAnchor, groupWeeklySessions, updateGroup, updateLesson, language, t, _t, reportLanguage, setReportLanguage, reportT } = useApp();

  const currentMsgLang = reportLanguage || 'ar';
  const msgT = (ar: string, en: string, de?: string) => {
    if (currentMsgLang === 'ar') return ar;
    if (currentMsgLang === 'de') return de || en;
    return en;
  };

  // Resolve the group from the lesson's stable ID first. If that ID is orphaned
  // by an import, accept the supplied group only when it is a known current group.
  const reminderGroupIdentity = resolveReminderGroupIdentity({
    lessonGroupId: lesson?.groupId,
    suppliedGroup: group,
    groups
  });
  const targetGroup = reminderGroupIdentity.group;
  // Find nearest upcoming lesson chronologically if lesson is not directly passed
  // S7-2: today-or-later only — a stale past scheduled row is not "next".
  const upcomingLesson = lesson || (targetGroup
    ? pickUpcomingGroupLesson(lessons || [], targetGroup.id, getLocalDateStr(), new Date())
    : null);
  
  const lessonDate = lesson?.date || upcomingLesson?.date;
  const groupStudents = targetGroup
    ? students.filter(s => isLive26(s) && trimId26(s.groupId) === trimId26(targetGroup.id) && (!lessonDate || isStudentMatchingLessonWeek(s.scheduleRecurrence, lessonDate)))
    : [];
  
  // Multi-student group flag
  const isMultiStudentGroup = Boolean(targetGroup && groupStudents.length > 1);
  const isSingleStudentGroup = Boolean(targetGroup && groupStudents.length <= 1);
  const groupWhatsAppLink = targetGroup?.whatsAppGroupLink || '';
  
  // S7-2: day/time come from the ACTUAL lesson (moved/biweekly lessons
  // announce their real slot); group upcoming slot is only the fallback.
  const upcomingSchedule = resolveReminderSchedule(lesson || upcomingLesson, targetGroup);
  const rawTime = upcomingSchedule?.time || '17:00';
  const displayDay = upcomingSchedule?.dayDisplay || '';

  // N22 (third pass): R1-7 — effective online-ness from the shared
  // helper. A lesson mistyped 'online' for an offline group is offline,
  // so the reminder never demands a Zoom link an in-person lesson must
  // never have, and never shows the false "Zoom link not registered"
  // warning. Uses lesson || upcomingLesson (the effective target lesson
  // the Zoom resolution below already uses).
  const isOnline = isEffectivelyOnlineLesson(lesson || upcomingLesson, targetGroup);

  // Only use the synced Zoom API link for the exact scheduled weekly session.
  // Legacy group, lesson and profile URLs are intentionally never used.
  const effectiveTargetLesson = lesson || upcomingLesson;
  const effectiveGroupId = reminderGroupIdentity.resolverGroupId || effectiveTargetLesson?.groupId || targetGroup?.id;
  const zoomReminderDiagnostics = React.useMemo(() => diagnoseZoomReminderResolution({
    targetGroup,
    lesson,
    effectiveLesson: effectiveTargetLesson,
    groupWeeklySessions,
    targetDay: upcomingSchedule?.day,
    targetTime: effectiveTargetLesson?.time || upcomingSchedule?.time,
    resolverGroupId: effectiveGroupId,
    identityReasonCode: reminderGroupIdentity.identityReasonCode
  }), [targetGroup, lesson, effectiveTargetLesson, groupWeeklySessions, upcomingSchedule?.day, upcomingSchedule?.time, effectiveGroupId, reminderGroupIdentity.identityReasonCode]);
  const canonicalZoomStatus = React.useMemo(() => {
    if (!isOnline) {
      return { url: '', session: null, slotSession: null, status: 'missing' as const, shouldWarn: false, warningKey: null };
    }
    return resolveCanonicalZoomLinkStatus({
      // Pass the actual group (by effective id) — passing null when ids
      // differed hid onlinePlatform/meetLink from the resolver, so a Meet
      // group fell through to its auto-created Zoom session (2026-12-10).
      group: groups.find(g => g.id === effectiveGroupId) || targetGroup || null,
      groupId: effectiveGroupId,
      lesson: effectiveTargetLesson,
      groupWeeklySessions,
      targetDay: upcomingSchedule?.day,
      targetTime: effectiveTargetLesson?.time || upcomingSchedule?.time
    });
  }, [
    isOnline,
    groups,
    targetGroup,
    effectiveGroupId,
    effectiveTargetLesson,
    groupWeeklySessions,
    upcomingSchedule?.day,
    upcomingSchedule?.time
  ]);
  const resolvedZoomLink = canonicalZoomStatus.url;

  React.useEffect(() => {
    logZoomReminderPipeline('LessonReminderModal resolver input/output', {
      targetGroupId: targetGroup?.id || null,
      lessonGroupId: lesson?.groupId || null,
      resolverGroupId: effectiveGroupId || null,
      identityReasonCode: reminderGroupIdentity.identityReasonCode,
      effectiveTargetLessonGroupId: effectiveTargetLesson?.groupId || null,
      targetLessonDate: effectiveTargetLesson?.date || null,
      targetLessonTime: effectiveTargetLesson?.time || null,
      normalizedTargetWeekday: zoomReminderDiagnostics.normalizedWeekday,
      normalizedTargetTime: zoomReminderDiagnostics.normalizedTime,
      reasonCode: zoomReminderDiagnostics.reasonCode,
      resolved: Boolean(resolvedZoomLink),
      resolvedSessionId: zoomReminderDiagnostics.resolvedSessionId,
      groupIdentityRows: groups.filter(candidate =>
        candidate && (
          candidate.id === lesson?.groupId ||
          candidate.id === targetGroup?.id ||
          (targetGroup?.name && String(candidate.name || '').trim().toLowerCase() === String(targetGroup.name).trim().toLowerCase())
        )
      ).map(candidate => ({
        id: candidate.id,
        name: candidate.name,
        deleted: isGone26(candidate),
        type: candidate.type
      })),
      groupWeeklySessionsForTargetId: zoomReminderDiagnostics.matchingGroupRows
    });
  }, [targetGroup?.id, lesson?.groupId, effectiveTargetLesson?.groupId, effectiveTargetLesson?.date, effectiveTargetLesson?.time, zoomReminderDiagnostics, resolvedZoomLink, effectiveGroupId, reminderGroupIdentity.identityReasonCode]);

  // Resolve first student and target student
  // Review #26 (2026-12-06): a 1:1 lesson of an archived student resolves
  // to no student — the reminder must not go to a parent whose child does
  // not exist right now. (groupStudents above is already archived-filtered.)
  const firstStudent = groupStudents.length > 0
    ? groupStudents[0]
    : (lesson?.studentId ? students.find(s => isLive26(s) && trimId26(s.id) === trimId26(lesson.studentId)) : null);

  // Resolve target student / parent contact for 1-on-1 lessons (including groups with only 1 student)
  const targetStudent = lesson?.studentId
    ? students.find(s => isLive26(s) && trimId26(s.id) === trimId26(lesson.studentId))
    : (groupStudents.length === 1 ? groupStudents[0] : (targetGroup && !isMultiStudentGroup ? groupStudents[0] : null));

  const resolvedContact = resolveStudentWhatsAppContact(targetStudent, {
    quickParentPhone: recipientPhone || lesson?.quickParentPhone,
    quickStudentPhone: lesson?.quickStudentPhone
  });
  const initialPhone = resolvedContact.contact;

  // The student's own WhatsApp contact (student number/username first).
  // Used by the "Schüler" tab, by the phone shown for that tab, and by the
  // "send to student" shortcut below the main button.
  const resolveStudentContact = () => resolveStudentWhatsAppContact(targetStudent, {
    quickParentPhone: recipientPhone || lesson?.quickParentPhone,
    quickStudentPhone: lesson?.quickStudentPhone || targetStudent?.studentPhone,
    targetRecipient: 'student'
  });
  const studentContact = resolveStudentContact();
  // The student has a usable WhatsApp contact of their own, different from the
  // parent's number. Compared in canonical wa.me form, so +20... and 01... count
  // as the same number and don't produce a duplicate button.
  const hasDistinctStudentContact = studentContact.type === 'student'
    && Boolean(studentContact.contact)
    && formatWhatsAppPhone(studentContact.contact) !== formatWhatsAppPhone(resolvedContact.contact);

  // Calculate Package Cycle information from the single authoritative numbering engine (full history)
  const fullLessonsForNumbering = getFullLessonsSnapshot();
  const cycleInfo = targetGroup ? getGroupCycleInfo(targetGroup, fullLessonsForNumbering) : null;
  const currentTargetLesson = lesson || upcomingLesson;
  const cycleResolution = resolveLessonCycleNumber(currentTargetLesson, fullLessonsForNumbering, {
    group: targetGroup,
    student: targetStudent,
    students
  });
  const sessionCount = cycleResolution.totalCycleSessions || targetGroup?.sessionCount || cycleInfo?.sessionCount || lesson?.totalSessionsInPackage || 4;
  const isPerLesson = cycleResolution.isPerLesson || targetGroup?.paymentCycle === 'per_lesson' || targetGroup?.paymentModel === 'per_session' || cycleInfo?.isPerLesson;
  const hasCycle = !isPerLesson && sessionCount > 1;
  // UNIFIED numbering (2026-12-11): show the STORED session number.
  const defaultSessionNumber = currentTargetLesson
    ? getLessonSessionNumber(currentTargetLesson, fullLessonsForNumbering, {
      group: targetGroup,
      student: targetStudent,
      students
    })
    : (cycleInfo?.currentSessionNumber || 1);

  // Detect previous homework from previous lessons
  // (pure logic in findReminderPreviousHomework above — X-P2-16: the
  // fallback is time-guarded so homework never comes from a later lesson).
  const detectedPreviousHomework = React.useMemo(() => {
    const currentLesson = lesson || upcomingLesson;
    return findReminderPreviousHomework(
      lessons,
      currentLesson,
      targetGroup?.id || currentLesson?.groupId,
      targetStudent?.id || currentLesson?.studentId
    );
  }, [lessons, lesson, upcomingLesson, targetGroup, targetStudent]);

  // States
  const [phone, setPhone] = useState(initialPhone);
  const [whatsAppGroupLinkInput, setWhatsAppGroupLinkInput] = useState(groupWhatsAppLink);
  const [isSavingWhatsAppLink, setIsSavingWhatsAppLink] = useState(false);
  const [whatsAppSaveSuccess, setWhatsAppSaveSuccess] = useState(false);
  const [showWhatsAppGroupSection, setShowWhatsAppGroupSection] = useState(Boolean(groupWhatsAppLink));
  
  // Mode selection for single-student groups or individual
  const [sendMode, setSendMode] = useState<'individual' | 'student' | 'group'>(
    isMultiStudentGroup ? 'group' : (groupWhatsAppLink ? 'group' : 'individual')
  );

  // Keep the displayed (and editable) phone in step with the chosen recipient:
  // the "Schüler" tab shows the student's own number, "ولي الأمر" the parent's.
  // Group mode uses the WhatsApp group link, so the phone field is untouched there.
  useEffect(() => {
    if (sendMode === 'student') {
      setPhone(studentContact.contact);
    } else if (sendMode === 'individual') {
      setPhone(resolvedContact.contact);
    }
  }, [sendMode, studentContact.contact, resolvedContact.contact]);

  const [selectedArrivalTime, setSelectedArrivalTime] = useState('15');
  const [copied, setCopied] = useState(false);
  const [customMessage, setCustomMessage] = useState<string | null>(null);

  const arrivalOptions = React.useMemo(() => [
    { value: '5', label: msgT('5 دقايق', '5 mins', '5 Min') },
    { value: '10', label: msgT('10 دقايق', '10 mins', '10 Min') },
    { value: '15', label: msgT('15 دقيقة', '15 mins', '15 Min') },
    { value: '20', label: msgT('20 دقيقة', '20 mins', '20 Min') },
    { value: '25', label: msgT('25 دقيقة', '25 mins', '25 Min') },
    { value: '30', label: msgT('نص ساعة', '30 mins', '30 Min') },
  ], [currentMsgLang]);

  // Cycle & Homework States
  const [includeCycle, setIncludeCycle] = useState<boolean>(hasCycle);
  const [sessionNumber, setSessionNumber] = useState<number>(defaultSessionNumber);
  const [totalCycleSessions, setTotalCycleSessions] = useState<number>(sessionCount);

  useEffect(() => {
    setSessionNumber(defaultSessionNumber);
    setTotalCycleSessions(sessionCount);
    setIncludeCycle(hasCycle);
  }, [currentTargetLesson?.id, defaultSessionNumber, sessionCount, hasCycle]);

  const handleAdjustSessionNumber = (nextNumber: number) => {
    const clamped = Math.min(totalCycleSessions, Math.max(1, nextNumber));
    setSessionNumber(clamped);
    setCustomMessage(null);

    if (currentTargetLesson) {
      setLessonSessionNumberAnchor(currentTargetLesson, clamped, targetGroup);
    }
  };

  const [includeHomework, setIncludeHomework] = useState<boolean>(Boolean(detectedPreviousHomework));
  const [previousHomework, setPreviousHomework] = useState<string>(detectedPreviousHomework);

  // Message Style: 'confirmation' (تأكيد ميعاد الحصة) vs 'immediate' (بدء الآن / في الطريق)
  const [reminderStyle, setReminderStyle] = useState<'confirmation' | 'immediate'>('confirmation');

  // Declutter UI toggles
  const [showRecipientSettings, setShowRecipientSettings] = useState<boolean>(false);
  const [showHomeworkInput, setShowHomeworkInput] = useState<boolean>(false);

  useEffect(() => {
    setWhatsAppGroupLinkInput(groupWhatsAppLink);
    if (groupWhatsAppLink) {
      setShowWhatsAppGroupSection(true);
    }
  }, [groupWhatsAppLink]);

  useEffect(() => {
    if (detectedPreviousHomework && !previousHomework) {
      setPreviousHomework(detectedPreviousHomework);
      setIncludeHomework(true);
    }
  }, [detectedPreviousHomework]);

  // Format lesson time cleanly for display
  const formattedLessonTime = React.useMemo(() => {
    if (!rawTime) return msgT('المحدد', 'Scheduled', 'Geplant');
    const [hStr, mStr] = rawTime.split(':');
    if (hStr && mStr) {
      let h = parseInt(hStr, 10);
      const isPm = h >= 12;
      if (h > 12) h -= 12;
      if (h === 0) h = 12;
      const period = isPm ? msgT('مساءً', 'PM', 'Uhr') : msgT('صباحاً', 'AM', 'Uhr');
      const timeDisplay = currentMsgLang === 'de' ? `${rawTime} Uhr` : `${h}:${mStr} ${period}`;
      return displayDay 
        ? `${msgT('يوم', 'Day', 'Am')} ${displayDay} ${msgT('الساعة', 'at', 'um')} ${timeDisplay}` 
        : timeDisplay;
    }
    return displayDay ? `${displayDay} ${rawTime}` : rawTime;
  }, [rawTime, displayDay, currentMsgLang]);

  // Generate template according to selected language (Arabic, English, German)
  const generatedMessage = React.useMemo(() => {
    // X-P2-20: the message time carries its AM/PM marker (ص/م in Arabic),
    // so "6:00" can no longer be read as either morning or evening.
    const time12 = formatTimeTo12Hour(rawTime, currentMsgLang === 'ar' ? 'ar' : 'en');
    const isGroup = isMultiStudentGroup || (targetGroup && sendMode === 'group');
    const arrivalLabel = arrivalOptions.find(o => o.value === selectedArrivalTime)?.label || `${selectedArrivalTime} ${msgT('دقيقة', 'mins', 'Min')}`;

    if (currentMsgLang === 'en') {
      const cycleLine = (hasCycle && includeCycle) 
        ? `\n\n🔢 Lesson Number: Session ${sessionNumber} of ${totalCycleSessions}`
        : '';
      const homeworkLine = (includeHomework && previousHomework.trim())
        ? `\n\n📝 Previous Homework to prepare:\n${previousHomework.trim()}`
        : '';
      const enGreeting = getTimeBasedGreeting('en', { isGroup });

      if (isOnline) {
        const intro = reminderStyle === 'immediate'
          ? `${enGreeting}\n\nWe are starting our lesson now.`
          : `${enGreeting}\n\nReminder and confirmation for our lesson scheduled at ${time12}.`;
        const zoomPart = resolvedZoomLink.trim() ? `\n\n🔗 Lesson Link:\n${resolvedZoomLink.trim()}` : '';
        return `${intro}${cycleLine}${homeworkLine}${zoomPart}`;
      } else {
        let intro = '';
        if (reminderStyle === 'immediate') {
          intro = isGroup
            ? `${enGreeting}\n\nI am on my way and will arrive at the group in ${arrivalLabel}.`
            : `${enGreeting}\n\nI am on my way and will arrive in ${arrivalLabel}.`;
        } else {
          intro = isGroup
            ? `${enGreeting}\n\nReminder and confirmation for our group lesson scheduled at ${time12}.`
            : `${enGreeting}\n\nReminder and confirmation for our lesson scheduled at ${time12}.`;
        }
        return `${intro}${cycleLine}${homeworkLine}`;
      }
    }

    if (currentMsgLang === 'de') {
      const cycleLine = (hasCycle && includeCycle) 
        ? `\n\n🔢 Unterrichtsstunde: Lektion ${sessionNumber} von ${totalCycleSessions}`
        : '';
      const homeworkLine = (includeHomework && previousHomework.trim())
        ? `\n\n📝 Hausaufgabe zur Vorbereitung:\n${previousHomework.trim()}`
        : '';
      const deGreeting = getTimeBasedGreeting('de', { isGroup });

      if (isOnline) {
        const intro = reminderStyle === 'immediate'
          ? `${deGreeting}\n\nwir beginnen jetzt mit unserer Unterrichtsstunde.`
          : `${deGreeting}\n\nErinnerung und Terminbestätigung für unsere Unterrichtsstunde um ${rawTime} Uhr.`;
        const zoomPart = resolvedZoomLink.trim() ? `\n\n🔗 Link zur Stunde:\n${resolvedZoomLink.trim()}` : '';
        return `${intro}${cycleLine}${homeworkLine}${zoomPart}`;
      } else {
        let intro = '';
        if (reminderStyle === 'immediate') {
          intro = isGroup
            ? `${deGreeting}\n\nich bin unterwegs und treffe in ${arrivalLabel} bei der Gruppe ein.`
            : `${deGreeting}\n\nich bin unterwegs und treffe in ${arrivalLabel} bei Ihnen ein.`;
        } else {
          intro = isGroup
            ? `${deGreeting}\n\nErinnerung und Terminbestätigung für die Gruppenstunde um ${rawTime} Uhr.`
            : `${deGreeting}\n\nErinnerung und Terminbestätigung für unsere Unterrichtsstunde um ${rawTime} Uhr.`;
        }
        return `${intro}${cycleLine}${homeworkLine}`;
      }
    }

    // Default: Arabic
    const cycleLine = (hasCycle && includeCycle) 
      ? `\n\n🔢 رقم الحصة: الحصة ${sessionNumber} من ${totalCycleSessions}`
      : '';
    const homeworkLine = (includeHomework && previousHomework.trim())
      ? `\n\n📝 واجب الحصة السابقة المطلوب تجهيزه:\n${previousHomework.trim()}`
      : '';
    const arGreeting = getTimeBasedGreeting('ar', { style: 'egyptian', isGroup });

    if (isOnline) {
      const intro = reminderStyle === 'immediate'
        ? `${arGreeting}\n\nهنبدأ الحصة الآن إن شاء الله.`
        : `${arGreeting}\n\nتذكير وتأكيد بموعد حصتنا إن شاء الله الساعة ${time12}.`;
      const zoomPart = resolvedZoomLink.trim() ? `\n\n🔗 لينك الحصة:\n${resolvedZoomLink.trim()}` : '';
      return `${intro}${cycleLine}${homeworkLine}${zoomPart}`;
    } else {
      let intro = '';
      if (reminderStyle === 'immediate') {
        intro = isGroup
          ? `${arGreeting}\n\nأنا في الطريق وهوصل للمجموعة خلال ${arrivalLabel} إن شاء الله.`
          : `${arGreeting}\n\nأنا في الطريق وهوصل لحضرتك خلال ${arrivalLabel} إن شاء الله.`;
      } else {
        intro = isGroup
          ? `${arGreeting}\n\nتذكير وتأكيد بموعد حصة المجموعة إن شاء الله الساعة ${time12}.`
          : `${arGreeting}\n\nتذكير وتأكيد بموعد حصتنا إن شاء الله الساعة ${time12}.`;
      }
      return `${intro}${cycleLine}${homeworkLine}`;
    }
  }, [
    currentMsgLang,
    isOnline, 
    rawTime, 
    resolvedZoomLink, 
    selectedArrivalTime, 
    isMultiStudentGroup, 
    targetGroup, 
    sendMode,
    hasCycle,
    includeCycle,
    sessionNumber,
    totalCycleSessions,
    includeHomework,
    previousHomework,
    reminderStyle,
    arrivalOptions
  ]);

  const activeMessage = customMessage !== null ? customMessage : generatedMessage;
  // Fix165-L: hand-edited message/fields must not vanish on backdrop/X/drag.
  const requestClose = async () => {
    const dirty = (customMessage !== null && customMessage !== generatedMessage)
      || phone !== initialPhone
      || whatsAppGroupLinkInput !== groupWhatsAppLink
      || previousHomework !== detectedPreviousHomework;
    if (!dirty || await inAppConfirm(_t('لديك تعديلات غير محفوظة على نص الرسالة. هل تريد الإغلاق وفقدانها؟', 'You have unsaved edits to the message. Close and discard them?', 'Ungespeicherte Änderungen an der Nachricht. Schließen und verwerfen?'))) onClose();
  };

  // Save WhatsApp group link
  const handleSaveWhatsAppGroupLink = () => {
    if (isSavingWhatsAppLink || !targetGroup || !whatsAppGroupLinkInput.trim()) return;
    // Review 13 #64: a wrong link must not save as success — validate
    // (and normalize) exactly like the send path does.
    const validLink = resolveGroupInviteLink(whatsAppGroupLinkInput.trim());
    if (!validLink) {
      setWhatsAppSaveSuccess(false);
      inAppToast(_t('رابط مجموعة واتساب غير صالح — يجب أن يكون رابط دعوة chat.whatsapp.com. لم يُحفظ شيء.', 'The WhatsApp group link is invalid — it must be a chat.whatsapp.com invite link. Nothing was saved.', 'Der WhatsApp-Gruppenlink ist ungültig — es muss ein chat.whatsapp.com-Einladungslink sein. Nichts wurde gespeichert.'));
      return;
    }
    setIsSavingWhatsAppLink(true);
    updateGroup(targetGroup.id, { whatsAppGroupLink: validLink });
    setTimeout(() => {
      setIsSavingWhatsAppLink(false);
      setWhatsAppSaveSuccess(true);
      setTimeout(() => setWhatsAppSaveSuccess(false), 2000);
    }, 400);
  };

  // Zoom links are read-only here; Zoom API sync is the sole source of truth.

  const handleCopyText = async () => {
    // Review 13 #64: 'copied' only after the clipboard write actually
    // succeeds — a rejected write used to report success.
    try {
      await navigator.clipboard.writeText(activeMessage);
    } catch {
      setCopied(false);
      inAppToast(_t('تعذّر النسخ — انسخ النص يدوياً.', 'Copy failed — please copy the text manually.', 'Kopieren fehlgeschlagen — bitte Text manuell kopieren.'));
      return;
    }
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleSendWhatsApp = async () => {
    if (isOnline && !resolvedZoomLink.trim()) {
      inAppToast(_t('برجاء إضافة رابط الزووم أولاً قبل إرسال التذكير.', 'Please add the Zoom link before sending the reminder.', 'Bitte fügen Sie zuerst den Zoom-Link hinzu.'));
      return;
    }

    if (sendMode === 'student') {
      // NOTE: targetRecipient 'student' is essential here — without it the
      // resolver prefers the (mandatory) parent phone and the student tab
      // would send to the parent instead of the student.
      const resolvedSt = resolveStudentContact();
      if (!resolvedSt.hasContact || resolvedSt.type !== 'student') {
        inAppToast(_t('رقم تليفون الطالب غير مسجل.', 'Student phone number is not registered.', 'Telefonnummer des Schülers ist nicht hinterlegt.'));
        return;
      }
      try {
        navigator.clipboard.writeText(activeMessage);
      } catch (e) {}
      const url = buildWhatsAppUrl(resolvedSt.contact, activeMessage);
      openWhatsAppUrl(url);
      return;
    }

    const isGroupMode = isMultiStudentGroup || (targetGroup && sendMode === 'group');

    if (isGroupMode) {
      // Review 12 #16: normalize (add https://) and validate the
      // invite link — a schemeless link opened a blank page. A stored
      // but invalid link fails honestly instead of opening blank;
      // no link keeps the wa.me picker fallback.
      const storedLink = (whatsAppGroupLinkInput.trim() || groupWhatsAppLink).trim();
      const activeLink = resolveGroupInviteLink(storedLink);
      if (storedLink && !activeLink) {
        inAppToast(_t('رابط مجموعة واتساب غير صالح — يجب أن يكون رابط دعوة chat.whatsapp.com. لم يُفتح شيء.', 'The WhatsApp group link is invalid — it must be a chat.whatsapp.com invite link. Nothing was opened.', 'Der WhatsApp-Gruppenlink ist ungültig — es muss ein chat.whatsapp.com-Einladungslink sein. Es wurde nichts geöffnet.'));
        return;
      }
      // Review20 #9: invite link carries no text — open only after
      // the copy actually succeeded, else stale clipboard gets pasted.
      const opened = await copyTextThenOpenWhatsApp(
        activeMessage,
        activeLink ? buildWhatsAppGroupUrl(activeLink) : buildWhatsAppUrl('', activeMessage)
      );
      if (!opened) {
        inAppToast(_t('تعذّر نسخ نص التذكير — انسخه يدوياً قبل فتح الجروب. لم يُفتح شيء.', 'Could not copy the reminder text — copy it manually before opening the group. Nothing was opened.', 'Erinnerungstext konnte nicht kopiert werden – bitte manuell kopieren. Nichts wurde geöffnet.'));
        return;
      }
      try {
        /* confetti removed */
      } catch (e) {
        // ignore
      }
      return;
    }

    const url = buildWhatsAppUrl(phone, activeMessage);
    openWhatsAppUrl(url);
    try {
      /* confetti removed */
    } catch (e) {
      // ignore
    }
  };

  // Send the same message to the student's own number (shortcut shown under
  // the main button in parent mode; in student mode the main button already
  // sends to the student). Same Zoom-link gate as the main send.
  const handleSendToStudent = () => {
    if (isOnline && !resolvedZoomLink.trim()) {
      inAppToast(_t('برجاء إضافة رابط الزووم أولاً قبل إرسال التذكير.', 'Please add the Zoom link before sending the reminder.', 'Bitte fügen Sie zuerst den Zoom-Link hinzu.'));
      return;
    }
    const resolvedSt = resolveStudentContact();
    if (!resolvedSt.hasContact || resolvedSt.type !== 'student') {
      inAppToast(_t('رقم تليفون الطالب غير مسجل.', 'Student phone number is not registered.', 'Telefonnummer des Schülers ist nicht hinterlegt.'));
      return;
    }
    try {
      navigator.clipboard.writeText(activeMessage);
    } catch (e) {}
    const url = buildWhatsAppUrl(resolvedSt.contact, activeMessage);
    openWhatsAppUrl(url);
  };

  const handleSendToFirstParent = (studentToTarget = firstStudent) => {
    if (!studentToTarget) {
      inAppToast(_t('لا يوجد طالب مسجل.', 'No student found.', 'Kein Schüler gefunden.'));
      return;
    }
    const resolved = resolveStudentWhatsAppContact(studentToTarget);
    if (!resolved.hasContact) {
      inAppToast(_t(`بيانات التواصل (رقم هاتف أو يوزر نيم واتساب) لولي أمر الطالب (${studentToTarget.name}) غير مسجلة في بيانات الطالب.`, `Contact information for parent of (${studentToTarget.name}) is missing.`, `Kontaktdaten für die Eltern von (${studentToTarget.name}) fehlen.`));
      return;
    }
    if (isOnline && !resolvedZoomLink.trim()) {
      inAppToast(_t('برجاء إضافة رابط الزووم أولاً قبل إرسال التذكير.', 'Please add the Zoom link before sending the reminder.', 'Bitte fügen Sie zuerst den Zoom-Link hinzu.'));
      return;
    }

    const finalMsg = activeMessage;
    const url = buildWhatsAppUrl(resolved.contact, finalMsg);
    openWhatsAppUrl(url);
    try {
      /* confetti removed */
    } catch (e) {
      // ignore
    }
  };

  return (
    <div 
      onClick={(e) => {
        if (e.target === e.currentTarget) {
          void requestClose();
        }
      }}
      className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-end sm:items-center justify-center p-0 sm:p-4 pb-0 overflow-y-auto font-sans"
    >
      <div role="dialog" aria-modal="true" aria-label={_t('تأكيد موعد الحصة', 'Confirm Lesson Schedule', 'Terminbestätigung')} 
        onClick={(e) => e.stopPropagation()}
        className="bg-surface border border-surface-border rounded-t-[26px] sm:rounded-2xl mb-0 w-full max-w-lg shadow-2xl overflow-hidden animate-scale-up text-text-main flex flex-col max-h-[92dvh] sm:max-h-[85vh]"
      >
        <div data-sheet-handle className="w-12 h-1 bg-slate-200 dark:bg-slate-700 rounded-full mx-auto mt-2 sm:hidden shrink-0" />

        {/* 1. Header - Clean & Compact */}
        <div className="bg-surface border-b border-surface-border px-4 py-3 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="p-2 rounded-xl shrink-0 bg-primary-soft text-primary border border-primary-border/60">
              {isOnline ? <Video className="w-4 h-4" /> : <MapPin className="w-4 h-4" />}
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <h3 className="text-sm font-black text-text-main truncate">
                  {targetGroup?.name || targetStudent?.name || _t('تأكيد موعد الحصة', 'Confirm Lesson Schedule', 'Terminbestätigung')}
                </h3>
                <span className="text-[10px] font-bold bg-primary-soft text-primary border border-primary-border px-1.5 py-0.5 rounded-md shrink-0">
                  {isOnline ? _t('أونلاين', 'Online', 'Online') : _t('حضوري', 'In-Person', 'Präsenz')} • {formattedLessonTime}
                </span>
              </div>
              <p className="text-[11px] text-text-muted truncate mt-0.5">
                {_t('تأكيد الموعد والتذكير عبر واتساب', 'Schedule Confirmation & Reminder via WhatsApp', 'Terminbestätigung via WhatsApp')}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <ReportLanguageToggle
              showLabel={false}
              onLanguageChange={() => setCustomMessage(null)}
            />
            <button aria-label={_t('إغلاق', 'Close', 'Schließen')}
              type="button"
              onClick={requestClose}
              className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center p-1.5 bg-surface-hover hover:bg-slate-200 dark:hover:bg-slate-800 text-text-muted hover:text-text-main rounded-full transition-colors cursor-pointer shrink-0"
              title={_t('إغلاق', 'Close', 'Schließen')}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Content Body */}
        <div className="flex-1 overflow-y-auto min-h-0 overscroll-contain flex flex-col">

        {/* 2. Destination Strip - Clean & Expandable */}
        <div className="px-4 py-2 bg-slate-50 dark:bg-slate-900/40 border-b border-surface-border text-xs flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2 min-w-0 text-text-muted">
            <span className="text-text-main font-bold shrink-0 flex items-center gap-1">
              {isMultiStudentGroup || sendMode === 'group' ? (
                <>
                  <Users className="w-3.5 h-3.5 text-primary" />
                  <span>{_t('الجروب:', 'Group:', 'Gruppe:')}</span>
                </>
              ) : sendMode === 'student' ? (
                <>
                  <Phone className="w-3.5 h-3.5 text-primary" />
                  <span>{_t('الطالب:', 'Student:', 'Schüler:')}</span>
                </>
              ) : (
                <>
                  <Phone className="w-3.5 h-3.5 text-primary" />
                  <span>{_t('ولي الأمر:', 'Parent:', 'Eltern:')}</span>
                </>
              )}
            </span>
            <span className="font-semibold text-text-main truncate">
              {isMultiStudentGroup || sendMode === 'group' 
                ? (targetGroup?.name || _t('جروب الواتساب', 'WhatsApp Group', 'WhatsApp-Gruppe')) 
                : (targetStudent ? `${targetStudent.name} (${phone || _t('غير مسجل', 'Not set', 'Nicht hinterlegt')})` : phone)}
            </span>
            {isMultiStudentGroup && groupStudents.length > 0 && (
              <span className="text-[10px] font-bold bg-primary/10 text-primary px-1.5 py-0.2 rounded shrink-0">
                {groupStudents.length} {_t('طلاب', 'Students', 'Schüler')}
              </span>
            )}
          </div>

          <button
            type="button"
            onClick={() => setShowRecipientSettings(!showRecipientSettings)}
            className="text-[11px] font-bold text-primary hover:underline flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <span>{showRecipientSettings ? _t('إخفاء', 'Hide', 'Ausblenden') : _t('تعديل', 'Edit', 'Bearbeiten')}</span>
          </button>
        </div>

        {/* Collapsible Destination Settings (Only if clicked) */}
        {showRecipientSettings && (
          <div className="px-4 py-2.5 bg-surface-hover/60 border-b border-surface-border space-y-2 text-xs shrink-0 animate-fade-in">
            {(isSingleStudentGroup || targetStudent) && (
              <div className="flex bg-surface p-0.5 rounded-lg border border-surface-border gap-1 max-w-sm">
                <button
                  type="button"
                  onClick={() => setSendMode('individual')}
                  className={`flex-1 py-1 px-2 rounded-md text-[11px] font-bold transition-all ${
                    sendMode === 'individual' ? 'bg-primary text-white shadow-2xs' : 'text-text-muted'
                  }`}
                >
                  {_t('ولي الأمر', 'Parent', 'Eltern')}
                </button>
                {targetStudent?.studentPhone && (
                  <button
                    type="button"
                    onClick={() => setSendMode('student')}
                    className={`flex-1 py-1 px-2 rounded-md text-[11px] font-bold transition-all ${
                      sendMode === 'student' ? 'bg-primary text-white shadow-2xs' : 'text-text-muted'
                    }`}
                  >
                    {_t('الطالب نفسه', 'Student', 'Schüler')}
                  </button>
                )}
                {!isMultiStudentGroup && (
                  <button
                    type="button"
                    onClick={() => setSendMode('group')}
                    className={`flex-1 py-1 px-2 rounded-md text-[11px] font-bold transition-all ${
                      sendMode === 'group' ? 'bg-primary text-white shadow-2xs' : 'text-text-muted'
                    }`}
                  >
                    {_t('جروب الواتساب', 'WhatsApp Group', 'Gruppe')}
                  </button>
                )}
              </div>
            )}

            {(isMultiStudentGroup || sendMode === 'group') ? (
              <div className="flex gap-2">
                <input
                  type="url"
                  value={whatsAppGroupLinkInput}
                  onChange={(e) => setWhatsAppGroupLinkInput(e.target.value)}
                  placeholder="https://chat.whatsapp.com/..."
                  className="flex-1 bg-background border border-surface-border rounded-xl px-3 py-1.5 text-xs font-mono focus:outline-none focus:ring-1 focus:ring-primary"
                  dir="ltr"
                />
                <button
                  type="button"
                  onClick={handleSaveWhatsAppGroupLink}
                  disabled={!whatsAppGroupLinkInput.trim()}
                  aria-disabled={isSavingWhatsAppLink}
                  className="bg-primary hover:bg-primary-hover text-white px-3 py-1.5 rounded-xl font-bold text-xs shrink-0 cursor-pointer aria-disabled:opacity-50 disabled:opacity-50"
                >
                  {whatsAppSaveSuccess ? _t('تم الحفظ', 'Saved', 'Gespeichert') : _t('حفظ', 'Save', 'Speichern')}
                </button>
              </div>
            ) : (
              <input inputMode="tel" autoComplete="tel"
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder={_t('010xxxxxxxx أو @username', 'Phone or @username', 'Telefon oder @username')}
                className="w-full bg-background border border-surface-border rounded-xl px-3 py-1.5 text-xs font-medium focus:outline-none focus:ring-1 focus:ring-primary"
                dir="ltr"
              />
            )}
          </div>
        )}

        {/* 3. Quick Options Bar - Compact Chips in a Single Row */}
        <div className="px-4 pt-3 pb-2 space-y-2 shrink-0">
          <div className="flex items-center justify-between gap-1.5 flex-wrap">
            {/* Style Switcher (Segmented Control) */}
            <div className="flex items-center bg-surface-hover p-0.5 rounded-xl border border-surface-border text-xs font-bold">
              <button
                type="button"
                onClick={() => {
                  setReminderStyle('confirmation');
                  setCustomMessage(null);
                }}
                className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                  reminderStyle === 'confirmation'
                    ? 'bg-primary text-white shadow-2xs font-black'
                    : 'text-text-muted hover:text-text-main'
                }`}
              >
                {_t('تأكيد الميعاد', 'Confirm Time', 'Termin bestätigen')}
              </button>
              <button
                type="button"
                onClick={() => {
                  setReminderStyle('immediate');
                  setCustomMessage(null);
                }}
                className={`px-2.5 py-1 rounded-lg transition-all cursor-pointer ${
                  reminderStyle === 'immediate'
                    ? 'bg-primary text-white shadow-2xs font-black'
                    : 'text-text-muted hover:text-text-main'
                }`}
              >
                {isOnline ? _t('بدء الآن', 'Start Now', 'Jetzt starten') : _t('في الطريق', 'On My Way', 'Unterwegs')}
              </button>
            </div>

            {/* Feature Chips: Cycle & Homework */}
            <div className="flex items-center gap-1.5">
              {/* Cycle Chip */}
              {hasCycle && (
                <div className={`flex items-center gap-1 px-2.5 py-1 rounded-xl border text-xs font-bold transition-all select-none ${
                  includeCycle
                    ? 'bg-primary/10 border-primary/30 text-primary'
                    : 'bg-surface border-surface-border text-text-muted opacity-50'
                }`}>
                  <button
                    type="button"
                    onClick={() => {
                      setIncludeCycle(!includeCycle);
                      setCustomMessage(null);
                    }}
                    className="flex items-center gap-1 cursor-pointer"
                    title={_t('تضمين رقم الحصة في السايكل', 'Include session number in cycle', 'Lektionsnummer einbinden')}
                  >
                    <Hash className="w-3.5 h-3.5" />
                    <span>{_t('الحصة', 'Lesson', 'Lektion')} {sessionNumber}/{totalCycleSessions}</span>
                  </button>

                  {includeCycle && (
                    <div className="flex items-center border-r border-primary/25 pr-1 mr-0.5">
                      <button
                        type="button"
                        onClick={() => handleAdjustSessionNumber(sessionNumber - 1)}
                        disabled={sessionNumber <= 1}
                        className="min-h-11 min-w-11 rounded hover:bg-primary/20 flex items-center justify-center text-xs font-black disabled:opacity-30 cursor-pointer"
                        title={_t('الحصة السابقة', 'Previous Session', 'Vorherige Lektion')}
                      >
                        -
                      </button>
                      <button
                        type="button"
                        onClick={() => handleAdjustSessionNumber(sessionNumber + 1)}
                        disabled={sessionNumber >= totalCycleSessions}
                        className="min-h-11 min-w-11 rounded hover:bg-primary/20 flex items-center justify-center text-xs font-black disabled:opacity-30 cursor-pointer"
                        title={_t('الحصة التالية', 'Next Session', 'Nächste Lektion')}
                      >
                        +
                      </button>
                    </div>
                  )}
                </div>
              )}

              {/* Homework Chip */}
              <div className={`flex items-center gap-1 px-2.5 py-1 rounded-xl border text-xs font-bold transition-all select-none ${
                includeHomework
                  ? 'bg-primary-soft border-primary-border text-primary'
                  : 'bg-surface border-surface-border text-text-muted opacity-50'
              }`}>
                <button
                  type="button"
                  onClick={() => {
                    setIncludeHomework(!includeHomework);
                    setCustomMessage(null);
                  }}
                  className="flex items-center gap-1 cursor-pointer"
                  title={_t('تضمين واجب الحصة السابقة', 'Include previous homework', 'Hausaufgabe einbinden')}
                >
                  <BookOpen className="w-3.5 h-3.5" />
                  <span>{_t('الواجب', 'Homework', 'Hausaufgabe')}</span>
                </button>
                {includeHomework && (
                  <button
                    type="button"
                    onClick={() => setShowHomeworkInput(!showHomeworkInput)}
                    className="text-[10px] underline cursor-pointer pr-0.5 hover:opacity-80"
                    title={_t('تعديل نص الواجب', 'Edit Homework', 'Hausaufgabe bearbeiten')}
                  >
                    {previousHomework ? _t('تعديل', 'Edit', 'Bearbeiten') : _t('إضافة', 'Add', 'Hinzufügen')}
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Conditional: Offline arrival times (only when 'في الطريق') */}
          {!isOnline && reminderStyle === 'immediate' && (
            <div className="flex items-center gap-1.5 overflow-x-auto py-1 text-xs">
              <span className="text-[11px] font-bold text-text-muted shrink-0">{_t('الوصول خلال:', 'Arrival in:', 'Ankunft in:')}</span>
              {arrivalOptions.map((opt) => (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => {
                    setSelectedArrivalTime(opt.value);
                    setCustomMessage(null);
                  }}
                  className={`px-2 py-0.5 rounded-lg text-xs font-bold shrink-0 transition-all cursor-pointer border ${
                    selectedArrivalTime === opt.value
                      ? 'bg-primary text-white border-primary shadow-2xs font-black'
                      : 'bg-surface border-surface-border text-text-muted hover:text-text-main'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          )}

          {/* Conditional: Homework inline edit drawer */}
          {includeHomework && showHomeworkInput && (
            <div className="space-y-1 bg-surface-hover/60 border border-surface-border p-2 rounded-xl text-xs">
              <div className="flex items-center justify-between text-[11px] text-text-muted">
                <span className="font-bold">{_t('نص واجب الحصة السابقة المطلوب تجهيزه:', 'Previous homework text:', 'Hausaufgabentext:')}</span>
                <button
                  type="button"
                  onClick={() => setShowHomeworkInput(false)}
                  className="text-primary hover:underline font-bold"
                >
                  {_t('تم', 'Done', 'Fertig')}
                </button>
              </div>
              <textarea
                value={previousHomework}
                onChange={(e) => {
                  setPreviousHomework(e.target.value);
                  setCustomMessage(null);
                }}
                rows={2}
                placeholder={_t('اكتب تفاصيل الواجب هنا...', 'Type homework details here...', 'Hausaufgabendetails eingeben...')}
                className="w-full bg-background border border-surface-border rounded-lg px-2.5 py-1.5 text-xs font-medium focus:outline-none focus:ring-1 focus:ring-primary resize-none text-text-main"
                dir="auto"
              />
            </div>
          )}

          {/* Conditional: Online missing / needs_update / error / pending Zoom link */}
          {shouldShowZoomSyncWarning({ isOnline, resolvedZoomLink }) && (
            <div className={`p-2 rounded-xl flex items-center justify-between gap-2 text-xs border ${
              canonicalZoomStatus.status === 'error'
                ? 'bg-rose-500/10 border-rose-500/25'
                : 'bg-amber-500/10 border-amber-500/25'
            }`}>
              <div className={`flex items-center gap-1.5 font-bold min-w-0 truncate ${
                canonicalZoomStatus.status === 'error'
                  ? 'text-rose-700 dark:text-rose-300'
                  : 'text-amber-700 dark:text-amber-300'
              }`}>
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">
                  {canonicalZoomStatus.status === 'needs_update'
                    ? _t('اجتماع Zoom يحتاج تحديث لهذا الموعد', 'Zoom meeting needs update for this slot', 'Zoom-Meeting für diesen Termin muss aktualisiert werden')
                    : canonicalZoomStatus.status === 'error'
                    ? _t('خطأ في مزامنة Zoom لهذا الموعد', 'Zoom sync error for this slot', 'Zoom-Synchronisierungsfehler für diesen Termin')
                    : canonicalZoomStatus.status === 'pending'
                    ? _t('جلسة Zoom بانتظار التحقق والربط', 'Zoom session pending verification', 'Zoom-Sitzung wartet auf Prüfung und Verknüpfung')
                    : _t('رابط الزووم غير مسجل', 'Zoom Link Not Set', 'Zoom-Link fehlt')}
                </span>
              </div>
              <span className={`text-[10px] font-medium shrink-0 ${
                canonicalZoomStatus.status === 'error'
                  ? 'text-rose-700 dark:text-rose-300'
                  : 'text-amber-700 dark:text-amber-300'
              }`}>
                {_t('زامن جلسة Zoom من إدارة Zoom أولاً', 'Sync the Zoom session from Zoom Manager first', 'Synchronisieren Sie die Zoom-Sitzung zuerst im Zoom-Manager')}
              </span>
            </div>
          )}
        </div>

        {/* 4. Message Box - The Hero View */}
        <div className="px-4 pb-3 flex-1 flex flex-col min-h-0">
          <div className="flex items-center justify-between text-[11px] text-text-muted mb-1 px-1">
            <span className="font-bold flex items-center gap-1 text-text-main">
              <MessageSquare className="w-3.5 h-3.5 text-primary" />
              <span>{_t('نص الرسالة (جاهز للإرسال على الواتساب):', 'Message text (ready for WhatsApp):', 'Nachrichtenvorschau für WhatsApp:')}</span>
            </span>
            {customMessage !== null && (
              <button
                type="button"
                onClick={() => setCustomMessage(null)}
                className="text-primary hover:underline font-bold cursor-pointer"
              >
                {_t('استعادة النص التلقائي', 'Reset to Auto Template', 'Zurücksetzen')}
              </button>
            )}
          </div>

          {/* Message Preview Bubble */}
          <div className="relative bg-primary-soft/20 border border-primary-border/40 rounded-2xl p-3 sm:p-3.5 shadow-2xs flex-1 flex flex-col min-h-[110px] sm:min-h-[140px]">
            <textarea
              value={activeMessage}
              onChange={(e) => setCustomMessage(e.target.value)}
              className="w-full flex-1 bg-transparent text-text-main font-medium text-xs sm:text-[13px] leading-relaxed resize-none focus:outline-none min-h-[80px]"
              dir="auto"
            />
            <div className="flex items-center justify-between border-t border-primary-border/30 pt-1.5 text-[10px] text-text-muted select-none">
              <span>{_t('يمكنك تعديل أي جزء من النص مباشرة ✍️', 'You can edit any part of the text directly ✍️', 'Text kann direkt bearbeitet werden ✍️')}</span>
              <span className="font-mono dir-ltr font-bold text-primary">
                {new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} ✓✓
              </span>
            </div>
          </div>
        </div>
        </div>

        {/* 5. Action Footer - Minimalist & Punchy */}
        <div className="p-3 sm:p-4 bg-slate-50 dark:bg-slate-900/60 border-t border-surface-border flex flex-col gap-2 shrink-0 pb-safe-bottom sm:pb-4">
          <div className="flex items-center gap-2">
            {/* Primary WhatsApp Action */}
            <button
              type="button"
              onClick={handleSendWhatsApp}
              className="flex-1 bg-primary hover:bg-primary-hover text-white font-black text-xs sm:text-sm py-2.5 sm:py-3 px-3 sm:px-4 rounded-xl shadow-lg shadow-primary/20 active:scale-98 transition-all flex items-center justify-center gap-2 cursor-pointer min-h-[44px] min-w-0"
            >
              <Send className="w-4 h-4 fill-white shrink-0" />
              <span className="truncate">
                {isMultiStudentGroup || (targetGroup && sendMode === 'group')
                  ? ((whatsAppGroupLinkInput.trim() || groupWhatsAppLink)
                      ? _t(`إرسال لجروب الواتساب (${targetGroup?.name || 'الجروب'})`, `Send to WhatsApp Group (${targetGroup?.name || 'Group'})`, `An WhatsApp-Gruppe senden (${targetGroup?.name || 'Gruppe'})`)
                      : _t(`فتح واتساب (${targetGroup?.name || 'الجروب'})`, `Open WhatsApp (${targetGroup?.name || 'Group'})`, `WhatsApp öffnen (${targetGroup?.name || 'Gruppe'})`))
                  : sendMode === 'student'
                    ? _t(`إرسال للطالب عبر واتساب`, `Send to Student via WhatsApp`, `An Schüler per WhatsApp senden`)
                    : _t(`إرسال عبر واتساب`, `Send via WhatsApp`, `Über WhatsApp senden`)}
              </span>
            </button>

            {/* Quick Copy Button */}
            <button
              type="button"
              onClick={handleCopyText}
              className="bg-surface hover:bg-surface-hover border border-surface-border text-text-main font-bold text-xs py-2.5 sm:py-3 px-3.5 rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer shrink-0 min-h-[44px]"
              title={_t('نسخ نص الرسالة', 'Copy message text', 'Nachrichtentext kopieren')}
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4 text-primary shrink-0" />
                  <span className="text-primary font-bold">{_t('تم النسخ', 'Copied', 'Kopiert')}</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 text-text-muted shrink-0" />
                  <span>{_t('نسخ', 'Copy', 'Kopieren')}</span>
                </>
              )}
            </button>
          </div>

          {/* Secondary parent send option if in group mode */}
          {targetGroup && (isMultiStudentGroup || sendMode === 'group') && firstStudent && (
            <div className="text-center pt-0.5">
              <button
                type="button"
                onClick={() => handleSendToFirstParent(firstStudent)}
                className="text-[11px] font-bold text-text-muted hover:text-primary transition-colors cursor-pointer inline-flex items-center gap-1 truncate max-w-full"
              >
                <span className="truncate">{_t(`أو إرسال فردي لولي أمر (${firstStudent.name})`, `Or send individually to parent of (${firstStudent.name})`, `Oder einzeln an Eltern von (${firstStudent.name}) senden`)}</span>
              </button>
            </div>
          )}

          {/* Secondary send-to-student option (parent mode only: in student mode
              the main button already sends to the student). Shown only when the
              student has their own WhatsApp contact, different from the parent's. */}
          {!isMultiStudentGroup && sendMode === 'individual' && targetStudent && hasDistinctStudentContact && (
            <div className="text-center pt-0.5">
              <button
                type="button"
                onClick={handleSendToStudent}
                className="text-[11px] font-bold text-text-muted hover:text-primary transition-colors cursor-pointer inline-flex items-center gap-1 truncate max-w-full"
              >
                <span className="truncate">{_t(`أو إرسال للطالب (${targetStudent.name}) عبر واتساب`, `Or send to the student (${targetStudent.name}) via WhatsApp`, `Oder an den Schüler (${targetStudent.name}) per WhatsApp senden`)}</span>
              </button>
            </div>
          )}
        </div>

      </div>
    </div>
  );
};
