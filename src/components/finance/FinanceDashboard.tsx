import React, { useState, useMemo } from 'react';
import { fmtDate, normalizeDateToISO } from '../../utils/timeUtils'; // R23R24
import { useApp } from '../../context/AppContext';
import { 
  Edit3, Plus, Target, Users, ArrowRightLeft, TrendingUp, TrendingDown, 
  ArrowDownLeft, ArrowUpRight, Tag, Landmark, CreditCard, ChevronLeft, 
  CalendarDays, BarChart3
} from 'lucide-react';
import { 
  ResponsiveContainer, BarChart, Bar, XAxis, YAxis, Tooltip, CartesianGrid 
} from 'recharts';
import { AddFinanceAccountModal } from './modals/AddFinanceAccountModal';
import { AddFinanceTransactionModal } from './modals/AddFinanceTransactionModal';
import { BalanceAdjustmentModal } from './modals/BalanceAdjustmentModal';
import { FinanceAccount } from '../../types';
import { FinanceCategoryManagerModal } from './modals/FinanceCategoryManagerModal';
import { calculateTodaysIncome, calculateStudentDueBannerTotals, buildDueForecastCycles, calendarDayDiff, getSignedTransactionAmount, investmentCapitalBase, resolveTransactionDisplayAmount, sumAccountBalancesByCurrency, transactionCurrency, isKnownAccountTransaction, accountCurrencyOf, groupAmountsByCurrency, sortTransactionsByDateDesc, resolveInstallmentRemainingAmount, isFinanceRecurringActive, financeRecurringType, isFinanceRecurringEnded, installmentBookAmount, isDeletedFinanceRecord } from '../../services/financeService'; // R23R24
import { calculateDuePaymentCycles, calculateMonthlyIncomeForecast } from '../../utils/paymentUtils';
import { BankCard } from './BankCard';
import { dedupeInvestmentPeriodTransactions } from './FinanceAccounts';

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


/**
 * R23R23: typed monthly goal. parseFloat('30,000') saved a 30 EGP
 * goal and Arabic digits saved nothing. Grouped/Arabic input reads
 * as typed; empty/0 clears (0); junk/negative/Infinity is null —
 * keep the old goal, never invent one.
 */
export function resolveMonthlyGoalInput(raw: unknown): number | null {
  if (typeof raw !== 'string' && typeof raw !== 'number') return null;
  let t = String(raw)
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/٫/g, '.').trim();
  if (!t) return 0;
  if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(t)) t = t.replace(/,/g, '');
  else if (/^\d+,\d{1,2}$/.test(t)) t = t.replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(t)) return null;
  const val = Number(t);
  return Number.isFinite(val) ? val : null;
}


/**
 * R23R24: the Cairo calendar month a finance transaction belongs
 * to, 'YYYY-MM' or ''. The old YYYY-MM prefix shortcut counted
 * invalid dates ('2026-12-99', '2026-123') and zoned timestamps on
 * their UTC month, variant dates (01/12/2026, Arabic digits) took
 * a second rule, and a non-string date crashed .startsWith.
 * One normalizer (normalizeDateToISO) decides every spelling.
 */
export function financeTxMonthKey(tx: { date?: unknown } | null | undefined): string {
  if (!tx || typeof tx.date !== 'string') return '';
  const iso = normalizeDateToISO(tx.date);
  return iso ? iso.slice(0, 7) : '';
}

/**
 * R23R24: EGP headline transactions for one month — live rows
 * only (every tombstone spelling out, deleted:'false' in),
 * known-account only (FIX165 ghost money), duplicate sync rows
 * (same trimmed id) once. Shared by this-month and the chart so
 * the two can never bucket a variant date differently.
 */
export function selectFinanceMonthTransactions(
  transactions: any[], accounts: any[], year: number, monthIndex: number,
): any[] {
  const key = `${year}-${String(monthIndex + 1).padStart(2, '0')}`;
  const seenIds = new Set<string>();
  return (transactions || []).filter(tx => {
    if (!tx || isDeletedFinanceRecord(tx)) return false;
    if (!isKnownAccountTransaction(tx, accounts)) return false;
    if (transactionCurrency(tx, accounts) !== 'EGP') return false;
    if (financeTxMonthKey(tx) !== key) return false;
    if (tx.id) {
      const id = String(tx.id).trim();
      if (seenIds.has(id)) return false;
      seenIds.add(id);
    }
    return true;
  });
}

interface FinanceDashboardProps {
  onNavigateTab?: (tab: 'dashboard' | 'accounts' | 'investments' | 'transactions' | 'student-payments' | 'recurring' | 'installments') => void;
}

export const FinanceDashboard: React.FC<FinanceDashboardProps> = ({ onNavigateTab }) => {
  const { 
    _t, profile, updateProfile, financeAccounts, financeTransactions, 
    financeRecurring, financeInstallments, financeCategories,
    students, groups, lessons, payments
  } = useApp();
  
  const [isEditingGoal, setIsEditingGoal] = useState(false);
  const [goalInput, setGoalInput] = useState(profile.monthlyIncomeGoal?.toString() || '');
  
  // Quick action modals
  const [txModalType, setTxModalType] = useState<'income' | 'expense' | 'transfer' | null>(null);
  const [isCategoryManagerOpen, setIsCategoryManagerOpen] = useState(false);

  // Accounts Management
  const [isAddAccountModalOpen, setIsAddAccountModalOpen] = useState(false);
  const [editingAccount, setEditingAccount] = useState<FinanceAccount | undefined>();
  const [adjustingAccount, setAdjustingAccount] = useState<FinanceAccount | undefined>();
  const [viewingTxsAccountId, setViewingTxsAccountId] = useState<string | null>(null);

  const now = useMemo(() => new Date(), []);
  const currentMonth = now.getMonth();
  const currentYear = now.getFullYear();

  // --------------------------------------------------------------------------
  // 0. STUDENT PAYMENTS DUE CALCULATION (FOR CONDITIONAL SHORTCUT)
  // --------------------------------------------------------------------------
  const dueCycles = useMemo(() => {
    return calculateDuePaymentCycles(students, groups, lessons, payments);
  }, [students, groups, lessons, payments]);

  const { totalStudentsNeedingPayment, totalAmountDueFromStudents } = useMemo(() => {
    return calculateStudentDueBannerTotals(dueCycles, payments, students);
  }, [dueCycles, payments, students]);

  // --------------------------------------------------------------------------
  // 0.5 MONTHLY INCOME FORECAST (I5 — DISPLAY ONLY)
  // Due payment cycles grouped by the month their cycle completed.
  // Pure aggregation — never changes any payment record or status.
  // --------------------------------------------------------------------------
  // Money unity 2026-12-22: forecast from the shared due shares —
  // standalone open records are expected income too, and overlapping
  // cycles prorate exactly like the overview total above.
  const incomeForecast = useMemo(() => {
    return calculateMonthlyIncomeForecast(buildDueForecastCycles(dueCycles, payments, students));
  }, [dueCycles, payments, students]);

  const forecastTotal = useMemo(() => {
    return incomeForecast.reduce((sum, m) => sum + m.totalAmount, 0);
  }, [incomeForecast]);

  const forecastMonthLabel = (year: number, month: number): string => {
    const monthNamesAr = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
    const monthNamesEn = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
    const monthNamesDe = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'];
    return `${_t(monthNamesAr[month], monthNamesEn[month], monthNamesDe[month])} ${year}`;
  };

  // --------------------------------------------------------------------------
  // FINANCIAL CALCULATIONS (THIS MONTH)
  // --------------------------------------------------------------------------
  const thisMonthTransactions = useMemo(
    () => selectFinanceMonthTransactions(financeTransactions, financeAccounts, currentYear, currentMonth),
    [financeTransactions, financeAccounts, currentMonth, currentYear]); // R23R24

  const incomeThisMonth = useMemo(() => {
    // Review20 #3: a return minted on two devices before sync counts
    // once here, exactly as it does in the account balance.
    return dedupeInvestmentPeriodTransactions(thisMonthTransactions)
      .filter(tx => normTok21(tx.type) === 'income' || normTok21(tx.type) === 'investment_return')
      .reduce((acc, tx) => acc + (money21(tx.amount)), 0);
  }, [thisMonthTransactions]);

  const expensesThisMonth = useMemo(() => {
    return thisMonthTransactions
      .filter(tx => normTok21(tx.type) === 'expense')
      .reduce((acc, tx) => acc + (money21(tx.amount)), 0);
  }, [thisMonthTransactions]);

  const netThisMonth = incomeThisMonth - expensesThisMonth;
  // L19 (2026-12-06): no invented goal — when the teacher never set one,
  // there is no goal (0) and no fake progress percent. The old fallback
  // made an unset goal look like a thirty-thousand EGP target.
  const currentGoal = money21(profile.monthlyIncomeGoal);
  const progressPercent = currentGoal > 0 ? Math.min(100, Math.round((incomeThisMonth / currentGoal) * 100)) : 0;
  const todaysIncome = calculateTodaysIncome(financeTransactions, financeAccounts);

  const activeAccounts = financeAccounts.filter(a => !isDeletedFinanceRecord(a)); // R23R24

  // #4: headline totals are EGP only; other currencies total
  // separately (no invented FX rate) and list under the headline.
  const isEgp = (acc: FinanceAccount) => String(acc.currency || 'EGP').trim().toUpperCase() === 'EGP';
  const accountAssetValue = (acc: FinanceAccount): number => {
    if (normTok21(acc.type) === 'credit') return 0;
    if (normTok21(acc.type) === 'investment') {
      const current = acc.currentBalance !== undefined && acc.currentBalance !== null && typeof acc.currentBalance !== 'boolean' ? money21(acc.currentBalance) : null;
      if (current !== null) return current;
      return investmentCapitalBase(acc) // Review19 #2: recorded 0 stays 0
        + (money21(acc.totalContributions)) + (money21(acc.accumulatedReturns));
    }
    return money21(acc.currentBalance);
  };
  const egpAccounts = activeAccounts.filter(isEgp);
  const totalCardsBalance = egpAccounts.reduce((sum, acc) => {
    if (normTok21(acc.type) === 'credit') return sum;
    return sum + (money21(acc.currentBalance));
  }, 0);
  const totalAssets = egpAccounts.reduce((sum, acc) => sum + accountAssetValue(acc), 0);
  const totalDebt = egpAccounts
    .filter(a => normTok21(a.type) === 'credit')
    .reduce((sum, acc) => sum + (money21(acc.currentBalance)), 0);
  const netWorth = totalAssets - totalDebt;
  const otherCurrencyNet = sumAccountBalancesByCurrency(
    activeAccounts.filter(acc => !isEgp(acc)),
    acc => normTok21(acc.type) === 'credit' ? -(money21(acc.currentBalance)) : accountAssetValue(acc)
  ).filter(entry => entry.total !== 0);

  // Upcoming Obligations (Bills & Installments due within next 7 days)
  // G7 (sixth-pass 2026-12-07): the old filter admitted `diff <= 7` with no
  // lower bound, so an overdue installment (diff < 0, stuck in the past
  // because installments advance only one period per payment) counted as
  // "upcoming" forever and inflated the amount. Overdue items now live in
  // their own bucket and get their own line below.
  const upcomingDues = useMemo(() => {
    let count = 0;
    let overdueCount = 0;
    // Review 15 #4: EGP amounts headline; other currencies separately.
    const upcomingEntries: { currency: string; amount: number }[] = [];
    const overdueEntries: { currency: string; amount: number }[] = [];

    financeInstallments.filter(i => !isDeletedFinanceRecord(i)).forEach(inst => {
      // #3: remaining debt counts even under a stale 'completed'.
      const remaining = resolveInstallmentRemainingAmount(inst);
      if (remaining <= 0) return;
      const dueDateStr = inst.nextDueDate || inst.firstDueDate;
      if (dueDateStr) {
        // Review17 #17: calendar-day diff — UTC/local midnight mixing
        // pushed a due date exactly 7 days out to diff 8.
        const diff = calendarDayDiff(dueDateStr) ?? Number.POSITIVE_INFINITY;
        // F16: next due is the smaller final remainder when remaining
        // (incl. the derived fallback above) is under one installment.
        // Team14: book-amount helper — a 0-amount legacy plan dues
        // its remainder, not 0.
        const nextDue = installmentBookAmount(money21(inst.installmentAmount), remaining,
          (money21(inst.paidInstallments)) + 1 >= (money21(inst.totalInstallments) || 1));
        const entry = { currency: accountCurrencyOf(inst.accountId, financeAccounts), amount: nextDue };
        if (diff >= 0 && diff <= 7) {
          count++;
          upcomingEntries.push(entry);
        } else if (diff < 0) {
          overdueCount++;
          overdueEntries.push(entry);
        }
      }
    });

    // Team14: typeless legacy bills are expenses (pay path defaults
    // them so); ended bills (next period past endDate) are not due.
    financeRecurring.filter(r => isFinanceRecurringActive(r) && financeRecurringType(r) === 'expense' && !isFinanceRecurringEnded(r)).forEach(rec => {
      const dueDateStr = rec.nextDueDate || rec.startDate;
      if (dueDateStr) {
        const diff = calendarDayDiff(dueDateStr) ?? Number.POSITIVE_INFINITY;
        const entry = { currency: accountCurrencyOf(rec.accountId, financeAccounts), amount: money21(rec.amount) };
        if (diff >= 0 && diff <= 7) {
          count++;
          upcomingEntries.push(entry);
        } else if (diff < 0) {
          overdueCount++;
          overdueEntries.push(entry);
        }
      }
    });

    const upcomingByCurrency = groupAmountsByCurrency(upcomingEntries);
    const overdueByCurrency = groupAmountsByCurrency(overdueEntries);
    return {
      count,
      amount: upcomingByCurrency.find(e => e.currency === 'EGP')?.total || 0,
      otherAmount: upcomingByCurrency.filter(e => e.currency !== 'EGP' && e.total !== 0),
      overdueCount,
      overdueAmount: overdueByCurrency.find(e => e.currency === 'EGP')?.total || 0,
      otherOverdueAmount: overdueByCurrency.filter(e => e.currency !== 'EGP' && e.total !== 0)
    };
  }, [financeInstallments, financeRecurring, financeAccounts]);

  // --------------------------------------------------------------------------
  // LAST 6 MONTHS DATA FOR THE BAR CHART
  // --------------------------------------------------------------------------
  const last6MonthsData = useMemo(() => {
    const result = [];
    const monthNamesAr = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
    const monthNamesEn = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
    const monthNamesDe = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez'];

    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const y = d.getFullYear();
      const m = d.getMonth();
      const prefix = `${y}-${String(m + 1).padStart(2, '0')}`;
      
      const label = _t(
        `${monthNamesAr[m]}`,
        `${monthNamesEn[m]}`,
        `${monthNamesDe[m]}`
      );

      const monthTxs = selectFinanceMonthTransactions(financeTransactions, financeAccounts, y, m); // R23R24

      // Review20 #3: period-key duplicates count once (see above).
      const income = dedupeInvestmentPeriodTransactions(monthTxs)
        .filter(tx => normTok21(tx.type) === 'income' || normTok21(tx.type) === 'investment_return')
        .reduce((sum, tx) => sum + (money21(tx.amount)), 0);

      const expense = monthTxs
        .filter(tx => normTok21(tx.type) === 'expense')
        .reduce((sum, tx) => sum + (money21(tx.amount)), 0);

      result.push({
        key: prefix,
        month: label,
        income,
        expense,
        net: income - expense,
      });
    }
    return result;
  }, [financeTransactions, financeAccounts, now, _t]);

  const sixMonthTotals = useMemo(() => {
    const totalInc = last6MonthsData.reduce((sum, item) => sum + item.income, 0);
    const totalExp = last6MonthsData.reduce((sum, item) => sum + item.expense, 0);
    return { totalInc, totalExp, net: totalInc - totalExp };
  }, [last6MonthsData]);

  // Top Expense Categories This Month
  const categoryExpenses = useMemo(() => {
    const map: Record<string, number> = {};
    thisMonthTransactions.filter(t => normTok21(t.type) === 'expense').forEach(tx => {
      const catId = tx.categoryId || 'uncategorized';
      map[catId] = (map[catId] || 0) + (money21(tx.amount));
    });
    return Object.entries(map).map(([catId, amount]) => {
      const cat = financeCategories.find(c => c.id === catId);
      return {
        id: catId,
        name: cat?.name || _t('بدون تصنيف', 'Uncategorized', 'Ohne Kategorie'),
        icon: cat?.icon || '🏷️',
        amount,
        percent: expensesThisMonth > 0 ? Math.round((amount / expensesThisMonth) * 100) : 0
      };
    }).sort((a, b) => b.amount - a.amount).slice(0, 3);
  }, [thisMonthTransactions, financeCategories, expensesThisMonth, _t]);

  const handleSaveGoal = () => {
    // Team14: Infinity saved as a goal; clearing the field must
    // clear the goal instead of silently keeping the old one.
    // R23R23: grouped/Arabic-digit input reads as typed.
    const val = resolveMonthlyGoalInput(goalInput);
    if (val !== null) updateProfile({ monthlyIncomeGoal: val });
    setIsEditingGoal(false);
  };

  const accountTxs = sortTransactionsByDateDesc(financeTransactions.filter(tx => !isDeletedFinanceRecord(tx) && (String(tx.accountId || '').trim() === String(viewingTxsAccountId || '').trim() || String(tx.toAccountId || '').trim() === String(viewingTxsAccountId || '').trim())));
  // Review16 #27: "recent" means newest by DATE — raw array order is
  // insertion/sync order, so a backdated or synced tx displaced newer ones.
  const recentTxs = sortTransactionsByDateDesc(financeTransactions.filter(tx => !isDeletedFinanceRecord(tx))).slice(0, 5);

  // Custom Chart Tooltip
  const CustomChartTooltip = ({ active, payload, label }: any) => {
    if (active && payload && payload.length) {
      const incomeVal = payload.find((p: any) => p.dataKey === 'income')?.value || 0;
      const expenseVal = payload.find((p: any) => p.dataKey === 'expense')?.value || 0;
      const netVal = incomeVal - expenseVal;
      return (
        <div className="bg-surface/95 backdrop-blur-md border border-surface-border p-3 rounded-2xl shadow-xl text-xs space-y-1.5 min-w-[160px] z-50">
          <p className="font-extrabold text-text-main border-b border-surface-border pb-1">{label}</p>
          <div className="flex items-center justify-between text-emerald-500 font-bold gap-3">
            <span>{_t('الدخل', 'Income', 'Einkommen')}:</span>
            <span className="font-sans font-black">+{incomeVal.toLocaleString('en-US')} EGP</span>
          </div>
          <div className="flex items-center justify-between text-rose-500 font-bold gap-3">
            <span>{_t('المصروف', 'Expense', 'Ausgaben')}:</span>
            <span className="font-sans font-black">-{expenseVal.toLocaleString('en-US')} EGP</span>
          </div>
          <div className={`flex items-center justify-between font-black pt-1.5 border-t border-surface-border gap-3 ${netVal >= 0 ? 'text-emerald-600 dark:text-emerald-400' : 'text-rose-600 dark:text-rose-400'}`}>
            <span>{_t('الصافي', 'Net', 'Saldo')}:</span>
            <span className="font-sans">{netVal >= 0 ? '+' : ''}{netVal.toLocaleString('en-US')} EGP</span>
          </div>
        </div>
      );
    }
    return null;
  };

  if (viewingTxsAccountId) {
    const account = financeAccounts.find(a => a.id === viewingTxsAccountId);
    return (
      <div className="space-y-4 animate-in fade-in pb-16">
        <div className="flex items-center justify-between">
          <h3 className="font-extrabold text-text-main text-base">{_t('معاملات الحساب', 'Account Transactions', 'Kontotransaktionen')} - {account?.name}</h3>
          <button 
            onClick={() => setViewingTxsAccountId(null)} 
            className="px-3.5 py-1.5 bg-surface-hover hover:bg-surface-border rounded-xl text-xs font-bold transition-colors cursor-pointer"
          >
            {_t('رجوع', 'Back', 'Zurück')}
          </button>
        </div>
        <div className="bg-surface border border-surface-border rounded-2xl divide-y divide-surface-border overflow-hidden shadow-2xs">
          {accountTxs.length > 0 ? accountTxs.map(tx => {
            // S8-134: one signed-amount rule (investment_return and
            // adjustments included, credit mirrored) — the old
            // income/transfer-in-only check showed returns as negative
            // and a negative adjustment as '--x'.
            const signed = getSignedTransactionAmount(tx, viewingTxsAccountId, account?.type);
            return (
            <div key={tx.id} className="p-3.5 flex justify-between items-center hover:bg-surface-hover/50 transition-colors">
              <div>
                <p className="text-sm font-bold text-text-main">{tx.note || tx.type}</p>
                <p className="text-xs text-text-muted">{fmtDate(tx.date)}</p>
              </div>
              <span className={`text-sm font-black font-sans ${signed >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                {signed > 0 ? '+' : ''}{signed.toLocaleString('en-US')} {String(account?.currency || 'EGP').trim().toUpperCase()}
              </span>
            </div>
            );
          }) : (
            <div className="p-8 text-center text-xs text-text-muted">{_t('لا توجد معاملات مسجلة', 'No transactions found', 'Keine Transaktionen')}</div>
          )}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-2.5 sm:space-y-3 animate-in fade-in pb-10">
      
      {/* ------------------------------------------------------------------ */}
      {/* 0. SHORTCUT BANNER: STUDENT PAYMENTS (CONDITIONAL: ONLY IF DUE)   */}
      {/* ------------------------------------------------------------------ */}
      {totalStudentsNeedingPayment > 0 && (
        <div 
          onClick={() => onNavigateTab?.('student-payments')}
          className="bg-primary/10 hover:bg-primary/15 border border-primary/25 rounded-xl p-2.5 sm:p-3 flex items-center justify-between gap-3 cursor-pointer transition-all shadow-2xs group"
        >
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-primary/20 text-primary flex items-center justify-center shrink-0">
              <Users className="w-4 h-4" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-primary"></span>
                <h4 className="font-bold text-xs sm:text-sm text-text-main group-hover:text-primary transition-colors">
                  {_t('مستحقات طلاب بحاجة إلى تحصيل', 'Student Payments Due', 'Fällige Schülerzahlungen')}
                </h4>
              </div>
              <p className="text-[11px] text-text-muted mt-0.5">
                {totalStudentsNeedingPayment} {_t('طلاب لديهم حصص أو دورات مكتملة', 'students awaiting payment', 'ausstehende Zahlungen')}
                {' • '}
                <span className="font-bold text-primary font-sans">{totalAmountDueFromStudents.toLocaleString('en-US')} EGP</span>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1 text-[11px] font-bold text-primary bg-primary/15 px-2.5 py-1 rounded-lg shrink-0 group-hover:bg-primary group-hover:text-white transition shadow-2xs">
            <span>{_t('تحصيل', 'Collect', 'Kassieren')}</span>
            <ChevronLeft className="w-3.5 h-3.5 rtl:rotate-0 ltr:rotate-180" />
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------ */}
      {/* 1. TOTAL NET WORTH & ASSETS HERO SUMMARY                           */}
      {/* ------------------------------------------------------------------ */}
      <div className="bg-surface border border-surface-border rounded-xl p-3 sm:p-3.5 shadow-2xs">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-1.5 text-[11px] font-bold text-text-muted uppercase tracking-wider">
              <Landmark className="w-3.5 h-3.5 text-primary" />
              <span>{_t('إجمالي الرصيد وصافي الثروة', 'Total Net Worth & Balance', 'Gesamtes Nettovermögen')}</span>
            </div>
            <div className="flex items-baseline gap-2 mt-1">
              <span className="text-2xl sm:text-3xl font-black text-text-main font-sans tracking-tight">
                {netWorth.toLocaleString('en-US')}
              </span>
              <span className="text-xs font-bold text-text-muted">EGP</span>
            </div>
            {otherCurrencyNet.length > 0 && (
              <div className="text-[11px] font-bold text-text-muted mt-0.5">
                {otherCurrencyNet.map(entry => `${entry.total.toLocaleString('en-US')} ${entry.currency}`).join(' • ')}
              </div>
            )}

            {/* Asset Breakdown Badges */}
            <div className="flex flex-wrap items-center gap-2 mt-2 text-xs">
              <div className="inline-flex items-center gap-1 bg-surface-hover/70 px-2 py-0.5 rounded-md border border-surface-border text-text-muted">
                <CreditCard className="w-3 h-3 text-primary" />
                <span>{_t('البطاقات والحسابات:', 'Cards & Accounts:', 'Konten:')}</span>
                <strong className="text-text-main font-sans">{totalCardsBalance.toLocaleString('en-US')} EGP</strong>
              </div>
              {totalDebt > 0 && (
                <div className="inline-flex items-center gap-1 bg-rose-500/10 px-2 py-0.5 rounded-md border border-rose-500/20 text-rose-600 dark:text-rose-400">
                  <span>{_t('ائتمان:', 'Credit:', 'Kredit:')}</span>
                  <strong className="font-sans">-{totalDebt.toLocaleString('en-US')} EGP</strong>
                </div>
              )}
            </div>
          </div>
        </div>
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* 1.5 MONTHLY GOAL CARD                                             */}
      {/* ------------------------------------------------------------------ */}
      <div className="bg-surface border border-surface-border rounded-xl p-2 sm:p-2.5 shadow-2xs">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-1.5">
            <Target className="w-3.5 h-3.5 text-primary" />
            <h3 className="text-xs font-black text-text-main uppercase tracking-wider">{_t('الهدف المالي الشهري', 'Monthly Goal', 'Monatsziel')}</h3>
          </div>
          {profile.financeStreak && profile.financeStreak > 0 ? (
            <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/10 text-amber-600 dark:text-amber-400">
              🔥 {profile.financeStreak} {_t('يوم متتالي', 'day streak', 'Tage')}
            </span>
          ) : null}
        </div>
        
        {isEditingGoal ? (
          <div className="flex items-center gap-2 mb-2">
            <input
              type="number"
              value={goalInput}
              onChange={e => setGoalInput(e.target.value)}
              className="flex-1 min-w-0 min-h-11 px-3 py-1.5 bg-surface-hover border border-surface-border rounded-lg text-xs font-bold text-text-main focus:outline-none focus:ring-1 focus:ring-primary"
              autoFocus
            />
            <button onClick={handleSaveGoal} className="min-h-11 px-3 py-1.5 bg-primary text-white text-xs font-bold rounded-lg cursor-pointer shadow-2xs shrink-0">
              {_t('حفظ', 'Save', 'Speichern')}
            </button>
            <button onClick={() => setIsEditingGoal(false)} className="min-h-11 px-2.5 py-1.5 bg-surface-hover text-text-muted text-xs font-bold rounded-lg cursor-pointer shrink-0">
              {_t('إلغاء', 'Cancel', 'Abbrechen')}
            </button>
          </div>
        ) : (
          <div className="flex items-end justify-between mb-2 cursor-pointer group" onClick={() => setIsEditingGoal(true)}>
            <div>
              <div className="text-lg sm:text-xl font-black text-text-main font-sans tracking-tight">
                {incomeThisMonth.toLocaleString('en-US')} {currentGoal > 0 && (<span className="text-xs text-text-muted font-bold">/ {currentGoal.toLocaleString('en-US')} EGP</span>)}
              </div>
              <div className="text-[11px] font-medium text-primary mt-0.5 flex items-center gap-1 group-hover:underline">
                {currentGoal > 0 ? (
                  <><span>{progressPercent}% {_t('منجز', 'completed', 'erreicht')}</span>
                  <Edit3 className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity" /></>
                ) : (
                  <><span>{_t('لم يتم تحديد هدف بعد — اضغط لتحديد هدف', 'No goal set — tap to set one', 'Kein Ziel festgelegt – tippen, um eines zu setzen')}</span>
                  <Edit3 className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity" /></>
                )}
              </div>
            </div>
            <div className="text-end">
              <div className="text-[10px] text-text-muted">{_t("دخل اليوم", "Today", "Heute")}</div>
              <div className="text-xs sm:text-sm font-black text-emerald-500 font-sans">+{todaysIncome.toLocaleString('en-US')} EGP</div>
            </div>
          </div>
        )}

        <div className="h-1.5 w-full bg-surface-hover rounded-full overflow-hidden">
          <div 
            className={`h-full transition-all duration-700 ${progressPercent >= 100 ? 'bg-emerald-500' : 'bg-primary'}`}
            style={{ width: `${progressPercent}%` }}
          />
        </div>
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* 2. ACTIVE CARDS                                                    */}
      {/* ------------------------------------------------------------------ */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 px-0.5">
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1.5">
              <CreditCard className="w-3.5 h-3.5 text-primary" />
              <h3 className="text-xs font-black text-text-main uppercase tracking-wider">
                {_t('البطاقات والحسابات', 'Cards & Accounts', 'Konten')}
              </h3>
            </div>
            {/* Total Balance Badge */}
            <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 bg-surface border border-surface-border rounded-full text-xs shadow-2xs">
              <span className="text-[10px] font-bold text-text-muted">{_t('الإجمالي:', 'Total:', 'Gesamt:')}</span>
              <span className="font-black text-text-main font-sans">
                {totalCardsBalance.toLocaleString('en-US')} EGP
              </span>
            </div>
          </div>

          {/* Quick Add Buttons */}
          <div className="flex items-center gap-1.5">
            <button 
              onClick={() => { setEditingAccount(undefined); setIsAddAccountModalOpen(true); }}
              className="flex items-center gap-1 min-h-11 px-2.5 py-1 bg-surface hover:bg-surface-hover border border-surface-border text-primary rounded-lg text-xs font-bold transition cursor-pointer shadow-2xs active:scale-95"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{_t('إضافة بطاقة', 'Add Card', 'Karte')}</span>
            </button>
          </div>
        </div>

        {activeAccounts.length === 0 ? (
          <div className="flex overflow-x-auto snap-x snap-mandatory gap-2.5 pb-2 pt-1 hide-scrollbar w-full scroll-smooth">
            <div className="w-[2vw] sm:hidden shrink-0" />

            {/* Quick Starter Card 1: Add Bank/Cash Card */}
            <div 
              onClick={() => { setEditingAccount(undefined); setIsAddAccountModalOpen(true); }}
              className="snap-center shrink-0 w-[85vw] sm:w-[340px] aspect-[1.586/1] rounded-2xl border-2 border-dashed border-primary/30 hover:border-primary/60 bg-primary/5 hover:bg-primary/10 p-5 flex flex-col justify-between cursor-pointer transition-all duration-200 group text-center select-none shadow-2xs"
            >
              <div className="flex justify-between items-start">
                <div className="w-9 h-9 rounded-xl bg-primary/15 text-primary flex items-center justify-center group-hover:scale-105 transition-transform">
                  <CreditCard className="w-5 h-5" />
                </div>
                <span className="text-[10px] font-bold text-primary bg-primary/10 px-2 py-0.5 rounded-md">
                  {_t('حساب مالي', 'Account', 'Konto')}
                </span>
              </div>
              <div className="space-y-1 my-auto">
                <h4 className="font-black text-sm text-text-main group-hover:text-primary transition-colors">
                  {_t('+ إضافة أول بطاقة أو حساب', '+ Add First Card / Account', '+ Erstes Konto hinzufügen')}
                </h4>
                <p className="text-[11px] text-text-muted">
                  {_t('خزينة كاش، محفظة إلكترونية، أو حساب بنكي', 'Cash, wallet, or bank account', 'Bargeld, Wallet oder Bankkonto')}
                </p>
              </div>
              <div className="text-[11px] font-bold text-primary flex items-center justify-center gap-1">
                <span>{_t('إضافة الآن', 'Add Now', 'Jetzt hinzufügen')}</span>
                <Plus className="w-3.5 h-3.5" />
              </div>
            </div>

            <div className="w-[2vw] sm:hidden shrink-0" />
          </div>
        ) : (
          <div className="flex overflow-x-auto snap-x snap-mandatory gap-2.5 pb-2 pt-1 hide-scrollbar w-full scroll-smooth">
            <div className="w-[2vw] sm:hidden shrink-0" />
            
            {/* Bank Cards */}
            {activeAccounts.map(account => (
              <div key={account.id} className="snap-center shrink-0 w-[85vw] sm:w-[340px]">
                <BankCard
                  account={account}
                  size="sm"
                  actionButtonLabel={_t('العمليات', 'Txs', 'Txs')}
                  onActionButtonClick={() => setViewingTxsAccountId(account.id)}
                />
              </div>
            ))}

            <div className="w-[2vw] sm:hidden shrink-0" />
          </div>
        )}
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* 3. QUICK ACTION BUTTONS                                            */}
      {/* ------------------------------------------------------------------ */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <button 
          onClick={() => setTxModalType('income')}
          className="flex items-center justify-center gap-1.5 min-h-11 py-2 px-2.5 bg-surface hover:bg-surface-hover border border-surface-border text-emerald-600 dark:text-emerald-400 rounded-xl transition font-bold text-xs cursor-pointer active:scale-95 shadow-2xs"
        >
          <ArrowDownLeft className="w-3.5 h-3.5" />
          <span>{_t('تسجيل دخل', 'Income', 'Einkommen')}</span>
        </button>
        <button 
          onClick={() => setTxModalType('expense')}
          className="flex items-center justify-center gap-1.5 min-h-11 py-2 px-2.5 bg-surface hover:bg-surface-hover border border-surface-border text-rose-600 dark:text-rose-400 rounded-xl transition font-bold text-xs cursor-pointer active:scale-95 shadow-2xs"
        >
          <ArrowUpRight className="w-3.5 h-3.5" />
          <span>{_t('تسجيل مصروف', 'Expense', 'Ausgabe')}</span>
        </button>
        <button 
          onClick={() => setTxModalType('transfer')}
          className="flex items-center justify-center gap-1.5 min-h-11 py-2 px-2.5 bg-surface hover:bg-surface-hover border border-surface-border text-blue-600 dark:text-blue-400 rounded-xl transition font-bold text-xs cursor-pointer active:scale-95 shadow-2xs"
        >
          <ArrowRightLeft className="w-3.5 h-3.5" />
          <span>{_t('تحويل حسابات', 'Transfer', 'Überweisung')}</span>
        </button>
        <button 
          onClick={() => setIsCategoryManagerOpen(true)}
          className="flex items-center justify-center gap-1.5 min-h-11 py-2 px-2.5 bg-surface hover:bg-surface-hover border border-surface-border text-text-muted hover:text-text-main rounded-xl transition font-bold text-xs cursor-pointer active:scale-95 shadow-2xs"
        >
          <Tag className="w-3.5 h-3.5" />
          <span>{_t('التصنيفات', 'Categories', 'Kategorien')}</span>
        </button>
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* 4. TOTAL NET & FINANCIAL REPORTS IN LINES                         */}
      {/* ------------------------------------------------------------------ */}
      <div className="bg-surface border border-surface-border rounded-xl overflow-hidden shadow-2xs">
        <div className="p-2 sm:p-2.5 border-b border-surface-border flex items-center justify-between">
          <div className="flex items-center gap-1.5">
            <Landmark className="w-3.5 h-3.5 text-primary" />
            <h3 className="font-black text-xs text-text-main uppercase tracking-wider">
              {_t('التقرير المالي والتدفق النقدي', 'Financial Breakdown & Cash Flow', 'Finanzübersicht')}
            </h3>
          </div>
          <span className="text-[11px] text-text-muted font-medium">
            {now.toLocaleDateString(undefined, { month: 'short', year: 'numeric' })}
          </span>
        </div>

        <div className="divide-y divide-surface-border">
          
          {/* Line 1: Total Net Worth */}
          <div className="p-2 sm:p-2.5 flex items-center justify-between hover:bg-surface-hover/30 transition-colors">
            <div className="flex items-center gap-2.5">
              <div className="w-7 h-7 rounded-lg bg-surface-hover text-primary flex items-center justify-center shrink-0">
                <Landmark className="w-3.5 h-3.5" />
              </div>
              <div>
                <h4 className="font-bold text-xs sm:text-sm text-text-main">
                  {_t('إجمالي صافي الثروة والأصول', 'Total Net Worth & Assets', 'Gesamtes Nettovermögen')}
                </h4>
                <p className="text-[10px] text-text-muted">
                  {activeAccounts.length} {_t('حسابات نشطة', 'active accounts', 'aktive Konten')}
                  {totalDebt > 0 && ` • ${_t('ائتمان', 'Credit', 'Kredit')}: ${totalDebt.toLocaleString('en-US')} EGP`}
                </p>
              </div>
            </div>
            <div className="text-end">
              <span className="text-sm sm:text-base font-black text-text-main font-sans">
                {netWorth.toLocaleString('en-US')}
              </span>
              <span className="text-[10px] font-bold text-text-muted ms-1">EGP</span>
            </div>
          </div>

          {/* Line 2: Income This Month */}
          <div className="p-2 sm:p-2.5 flex items-center justify-between hover:bg-surface-hover/30 transition-colors">
            <div className="flex items-center gap-2.5">
              <div className="w-7 h-7 rounded-lg bg-emerald-500/10 text-emerald-500 flex items-center justify-center shrink-0">
                <ArrowDownLeft className="w-3.5 h-3.5" />
              </div>
              <div>
                <h4 className="font-bold text-xs sm:text-sm text-text-main">
                  {_t('إجمالي الدخل الشهري', 'Total Monthly Income', 'Gesamteinnahmen')}
                </h4>
                <p className="text-[10px] text-text-muted">
                  {thisMonthTransactions.filter(t => normTok21(t.type) === 'income' || normTok21(t.type) === 'investment_return').length} {_t('عمليات إيداع', 'records', 'Einnahmen')}
                  {todaysIncome > 0 && ` • ${_t('اليوم', 'Today', 'Heute')}: +${todaysIncome.toLocaleString('en-US')} EGP`}
                </p>
              </div>
            </div>
            <div className="text-end">
              <span className="text-sm sm:text-base font-black text-emerald-500 font-sans">
                +{incomeThisMonth.toLocaleString('en-US')}
              </span>
              <span className="text-[10px] font-bold text-emerald-500/80 ms-1">EGP</span>
            </div>
          </div>

          {/* Line 3: Expenses This Month */}
          <div className="p-2 sm:p-2.5 flex items-center justify-between hover:bg-surface-hover/30 transition-colors">
            <div className="flex items-center gap-2.5">
              <div className="w-7 h-7 rounded-lg bg-rose-500/10 text-rose-500 flex items-center justify-center shrink-0">
                <ArrowUpRight className="w-3.5 h-3.5" />
              </div>
              <div>
                <h4 className="font-bold text-xs sm:text-sm text-text-main">
                  {_t('إجمالي المصروفات الشهرية', 'Total Monthly Expenses', 'Gesamtausgaben')}
                </h4>
                <p className="text-[10px] text-text-muted">
                  {thisMonthTransactions.filter(t => normTok21(t.type) === 'expense').length} {_t('عملية صرف', 'records', 'Ausgaben')}
                </p>
              </div>
            </div>
            <div className="text-end">
              <span className="text-sm sm:text-base font-black text-rose-500 font-sans">
                -{expensesThisMonth.toLocaleString('en-US')}
              </span>
              <span className="text-[10px] font-bold text-rose-500/80 ms-1">EGP</span>
            </div>
          </div>

          {/* Line 4: Net Flow This Month */}
          <div className="p-2 sm:p-2.5 flex items-center justify-between hover:bg-surface-hover/30 transition-colors">
            <div className="flex items-center gap-2.5">
              <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                netThisMonth >= 0 ? 'bg-emerald-500/10 text-emerald-500' : 'bg-rose-500/10 text-rose-500'
              }`}>
                {netThisMonth >= 0 ? <TrendingUp className="w-3.5 h-3.5" /> : <TrendingDown className="w-3.5 h-3.5" />}
              </div>
              <div>
                <h4 className="font-bold text-xs sm:text-sm text-text-main">
                  {_t('صافي التدفق المالي للشهر', 'Monthly Net Cash Flow', 'Monatssaldo')}
                </h4>
                <p className="text-[10px] text-text-muted">
                  {currentGoal > 0 ? `${progressPercent}% ${_t('من الهدف', 'of goal', 'vom Ziel')}` : _t('لا يوجد هدف شهري محدد', 'No monthly goal set', 'Kein Monatsziel festgelegt')}
                </p>
              </div>
            </div>
            <div className="text-end">
              <span className={`text-sm sm:text-base font-black font-sans ${netThisMonth >= 0 ? 'text-emerald-500' : 'text-rose-500'}`}>
                {netThisMonth > 0 ? '+' : ''}{netThisMonth.toLocaleString('en-US')}
              </span>
              <span className={`text-[10px] font-bold ms-1 ${netThisMonth >= 0 ? 'text-emerald-500/80' : 'text-rose-500/80'}`}>EGP</span>
            </div>
          </div>

          {/* Line 5: Upcoming Dues */}
          {upcomingDues.count > 0 && (
            <div 
              onClick={() => onNavigateTab?.(financeInstallments.length > 0 ? 'installments' : 'recurring')}
              className="p-2 sm:p-2.5 flex items-center justify-between hover:bg-amber-500/5 transition-colors cursor-pointer group"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-amber-500/10 text-amber-500 flex items-center justify-center shrink-0">
                  <CalendarDays className="w-3.5 h-3.5" />
                </div>
                <div>
                  <h4 className="font-bold text-xs sm:text-sm text-text-main group-hover:text-amber-600 transition-colors">
                    {_t('التزامات وفواتير مستحقة قريباً', 'Upcoming Obligations (7 days)', 'Anstehende Zahlungen')}
                  </h4>
                  <p className="text-[10px] text-text-muted">
                    {upcomingDues.count} {_t('فواتير أو أقساط', 'due items', 'fällige Posten')}
                  </p>
                </div>
              </div>
              <div className="text-end">
                <span className="text-sm sm:text-base font-black text-amber-500 font-sans">
                  {upcomingDues.amount.toLocaleString('en-US')}
                </span>
                <span className="text-[10px] font-bold text-amber-500/80 ms-1">EGP</span>
                {upcomingDues.otherAmount.map(entry => (
                  <div key={entry.currency} className="text-[10px] font-bold text-text-muted font-sans">+ {entry.total.toLocaleString('en-US')} {entry.currency}</div>
                ))}
              </div>
            </div>
          )}

          {/* Line 5b (G7): Overdue Obligations — kept out of the upcoming
              bucket above so a months-overdue installment is never again
              presented as "due soon". */}
          {upcomingDues.overdueCount > 0 && (
            <div
              onClick={() => onNavigateTab?.(financeInstallments.length > 0 ? 'installments' : 'recurring')}
              className="p-2 sm:p-2.5 flex items-center justify-between hover:bg-rose-500/5 transition-colors cursor-pointer group"
            >
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-rose-500/10 text-rose-500 flex items-center justify-center shrink-0">
                  <CalendarDays className="w-3.5 h-3.5" />
                </div>
                <div>
                  <h4 className="font-bold text-xs sm:text-sm text-text-main group-hover:text-rose-600 transition-colors">
                    {_t('التزامات متأخرة', 'Overdue Obligations', 'Überfällige Zahlungen')}
                  </h4>
                  <p className="text-[10px] text-text-muted">
                    {upcomingDues.overdueCount} {_t('فواتير أو أقساط', 'due items', 'fällige Posten')}
                  </p>
                </div>
              </div>
              <div className="text-end">
                <span className="text-sm sm:text-base font-black text-rose-500 font-sans">
                  {upcomingDues.overdueAmount.toLocaleString('en-US')}
                </span>
                <span className="text-[10px] font-bold text-rose-500/80 ms-1">EGP</span>
                {upcomingDues.otherOverdueAmount.map(entry => (
                  <div key={entry.currency} className="text-[10px] font-bold text-text-muted font-sans">+ {entry.total.toLocaleString('en-US')} {entry.currency}</div>
                ))}
              </div>
            </div>
          )}

        </div>
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* 5. 6-MONTH COMPARISON BAR CHART (RECHARTS)                         */}
      {/* ------------------------------------------------------------------ */}
      <div className="bg-surface border border-surface-border rounded-xl p-2 sm:p-2.5 shadow-2xs space-y-2">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
          <div className="flex items-center gap-1.5">
            <BarChart3 className="w-3.5 h-3.5 text-primary" />
            <h3 className="font-black text-xs text-text-main uppercase tracking-wider">
              {_t('مقارنة الدخل والمصروفات (6 أشهر)', 'Income vs Expenses (6 Months)', 'Einnahmen vs Ausgaben')}
            </h3>
          </div>
          <div className="flex items-center gap-3 text-[11px] font-medium">
            <div className="flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
              <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block"></span>
              <span>{_t('الدخل', 'Income', 'Einkommen')}</span>
            </div>
            <div className="flex items-center gap-1 text-rose-600 dark:text-rose-400">
              <span className="w-2 h-2 rounded-full bg-rose-500 inline-block"></span>
              <span>{_t('المصروفات', 'Expenses', 'Ausgaben')}</span>
            </div>
          </div>
        </div>

        {/* Mini 6-Month Summary Header */}
        <div className="grid grid-cols-3 gap-2 py-1 border-b border-surface-border text-center">
          <div>
            <div className="text-[10px] text-text-muted">{_t('الدخل', 'Income', 'Einnahmen')}</div>
            <div className="text-xs font-black text-emerald-500 font-sans">+{sixMonthTotals.totalInc.toLocaleString('en-US')}</div>
          </div>
          <div>
            <div className="text-[10px] text-text-muted">{_t('المصروف', 'Expenses', 'Ausgaben')}</div>
            <div className="text-xs font-black text-rose-500 font-sans">-{sixMonthTotals.totalExp.toLocaleString('en-US')}</div>
          </div>
          <div>
            <div className="text-[10px] text-text-muted">{_t('الصافي', 'Net', 'Saldo')}</div>
            <div className={`text-xs font-black font-sans ${sixMonthTotals.net >= 0 ? 'text-primary' : 'text-rose-500'}`}>
              {sixMonthTotals.net >= 0 ? '+' : ''}{sixMonthTotals.net.toLocaleString('en-US')}
            </div>
          </div>
        </div>

        {/* Chart Render */}
        <div className="h-44 sm:h-48 w-full pt-1">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={last6MonthsData} margin={{ top: 6, right: 6, left: -20, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} opacity={0.1} />
              <XAxis 
                dataKey="month" 
                tick={{ fontSize: 10, fill: 'currentColor', opacity: 0.6 }}
                tickLine={false}
                axisLine={false}
              />
              <YAxis 
                tick={{ fontSize: 9, fill: 'currentColor', opacity: 0.5 }}
                tickLine={false}
                axisLine={false}
                tickFormatter={(val) => val >= 1000 ? `${Math.round(val / 1000)}k` : val}
              />
              <Tooltip content={<CustomChartTooltip />} />
              <Bar 
                dataKey="income" 
                name={_t('الدخل', 'Income', 'Einkommen')} 
                fill="#10b981" 
                radius={[4, 4, 0, 0]} 
                maxBarSize={22}
              />
              <Bar 
                dataKey="expense" 
                name={_t('المصروفات', 'Expenses', 'Ausgaben')} 
                fill="#f43f5e" 
                radius={[4, 4, 0, 0]} 
                maxBarSize={22}
              />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* ------------------------------------------------------------------ */}
      {/* 5.5 MONTHLY INCOME FORECAST (I5 — DUE STUDENT CYCLES BY MONTH)    */}
      {/* ------------------------------------------------------------------ */}
      {incomeForecast.length > 0 && (
        <div className="bg-surface border border-surface-border rounded-xl overflow-hidden shadow-2xs">
          <div
            onClick={() => onNavigateTab?.('student-payments')}
            className="p-2 sm:p-2.5 border-b border-surface-border flex items-center justify-between cursor-pointer hover:bg-surface-hover/30 transition-colors group"
          >
            <div className="flex items-center gap-1.5">
              <TrendingUp className="w-3.5 h-3.5 text-primary" />
              <h3 className="font-black text-xs text-text-main uppercase tracking-wider group-hover:text-primary transition-colors">
                {_t('توقّع الدخل الشهري', 'Monthly Income Forecast', 'Monatliche Einkommensprognose')}
              </h3>
            </div>
            <span className="text-[11px] text-text-muted font-medium">
              {_t('دورات مستحقة • للعرض فقط', 'Due cycles • display only', 'Fällige Zyklen • nur Anzeige')}
            </span>
          </div>

          <div className="divide-y divide-surface-border">
            {incomeForecast.map((monthRow) => (
              <div
                key={monthRow.monthKey}
                onClick={() => onNavigateTab?.('student-payments')}
                className="p-2 sm:p-2.5 flex items-center justify-between hover:bg-surface-hover/30 transition-colors cursor-pointer"
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-7 h-7 rounded-lg bg-emerald-500/10 text-emerald-500 flex items-center justify-center shrink-0">
                    <CalendarDays className="w-3.5 h-3.5" />
                  </div>
                  <div>
                    <h4 className="font-bold text-xs sm:text-sm text-text-main">
                      {forecastMonthLabel(monthRow.year, monthRow.month)}
                    </h4>
                    <p className="text-[10px] text-text-muted">
                      {monthRow.cycleCount} {_t('دورة', 'cycles', 'Zyklen')}
                      {' • '}
                      {monthRow.studentCount} {_t('طلاب', 'students', 'Schüler')}
                    </p>
                  </div>
                </div>
                <div className="text-end">
                  <span className="text-sm sm:text-base font-black text-emerald-500 font-sans">
                    +{monthRow.totalAmount.toLocaleString('en-US')}
                  </span>
                  <span className="text-[10px] font-bold text-emerald-500/80 ms-1">EGP</span>
                </div>
              </div>
            ))}

            {/* Total expected */}
            <div className="p-2 sm:p-2.5 flex items-center justify-between bg-emerald-500/5">
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center shrink-0">
                  <TrendingUp className="w-3.5 h-3.5" />
                </div>
                <h4 className="font-black text-xs sm:text-sm text-text-main">
                  {_t('إجمالي الدخل المتوقع', 'Total Expected Income', 'Gesamte erwartete Einnahmen')}
                </h4>
              </div>
              <div className="text-end">
                <span className="text-sm sm:text-base font-black text-emerald-600 dark:text-emerald-400 font-sans">
                  +{forecastTotal.toLocaleString('en-US')}
                </span>
                <span className="text-[10px] font-bold text-emerald-500/80 ms-1">EGP</span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ------------------------------------------------------------------ */}
      {/* 6. TOP SPENDING & RECENT TRANSACTIONS                              */}
      {/* ------------------------------------------------------------------ */}
      
      {/* Top Expense Categories Breakdown Line Items */}
      {categoryExpenses.length > 0 && (
        <div className="bg-surface border border-surface-border rounded-xl p-2 sm:p-2.5 shadow-2xs space-y-1.5">
          <div className="flex items-center justify-between px-0.5">
            <h4 className="font-black text-xs text-text-main uppercase tracking-wider">
              {_t('أعلى تصنيفات المصروفات', 'Top Categories', 'Hauptausgaben')}
            </h4>
            <button 
              onClick={() => setIsCategoryManagerOpen(true)}
              className="text-primary text-[11px] font-bold hover:underline cursor-pointer"
            >
              {_t('عرض الكل', 'View all', 'Alle')}
            </button>
          </div>
          <div className="space-y-2">
            {categoryExpenses.map(item => (
              <div key={item.id} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-text-main font-bold flex items-center gap-1">
                    <span>{item.icon}</span> {item.name}
                  </span>
                  <span className="text-text-muted font-sans text-[11px] font-bold">
                    {item.amount.toLocaleString('en-US')} EGP <span className="text-primary">({item.percent}%)</span>
                  </span>
                </div>
                <div className="h-1 w-full bg-surface-hover rounded-full overflow-hidden">
                  <div 
                    className="h-full bg-primary/70 rounded-full transition-all duration-500" 
                    style={{ width: `${item.percent}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Recent Activity List Lines */}
      <div className="bg-surface border border-surface-border rounded-xl overflow-hidden shadow-2xs">
        <div className="p-2 sm:p-2.5 border-b border-surface-border flex items-center justify-between">
          <h3 className="font-black text-xs text-text-main uppercase tracking-wider">
            {_t('آخر العمليات المالية', 'Recent Transactions', 'Letzte Transaktionen')}
          </h3>
          <button 
            onClick={() => onNavigateTab?.('transactions')}
            className="text-primary text-xs font-bold hover:underline cursor-pointer flex items-center gap-0.5"
          >
            <span>{_t('السجل', 'All', 'Alle')}</span>
            <ChevronLeft className="w-3 h-3 rtl:rotate-0 ltr:rotate-180" />
          </button>
        </div>
        
        {recentTxs.length > 0 ? (
          <div className="divide-y divide-surface-border">
            {recentTxs.map(tx => {
              const acc = financeAccounts.find(a => a.id === tx.accountId);
              // Review17 #21: an adjustment keeps its own sign.
              const displayAmount = resolveTransactionDisplayAmount(tx);
              const isIncome = normTok21(tx.type) !== 'transfer' && displayAmount > 0;
              const isExpense = normTok21(tx.type) !== 'transfer' && displayAmount < 0;
              return (
                <div key={tx.id} className="p-2 sm:p-2.5 flex items-center justify-between hover:bg-surface-hover/30 transition-colors">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className={`w-7 h-7 rounded-lg flex items-center justify-center shrink-0 ${
                      isIncome ? 'bg-emerald-500/10 text-emerald-500' : 
                      isExpense ? 'bg-rose-500/10 text-rose-500' : 'bg-blue-500/10 text-blue-500'
                    }`}>
                      {isIncome ? <ArrowDownLeft className="w-3.5 h-3.5" /> : 
                       isExpense ? <ArrowUpRight className="w-3.5 h-3.5" /> : <ArrowRightLeft className="w-3.5 h-3.5" />}
                    </div>
                    <div className="min-w-0">
                      <h4 className="font-bold text-xs text-text-main truncate">
                        {tx.note || (isIncome ? _t('دخل', 'Income', 'Einkommen') : isExpense ? _t('مصروف', 'Expense', 'Ausgabe') : _t('تحويل', 'Transfer', 'Transfer'))}
                      </h4>
                      <p className="text-[10px] text-text-muted">
                        {acc?.name || _t('حساب', 'Account', 'Konto')} • {fmtDate(tx.date)}
                      </p>
                    </div>
                  </div>
                  <div className={`font-black text-xs sm:text-sm font-sans whitespace-nowrap ${
                    isIncome ? 'text-emerald-500' : isExpense ? 'text-rose-500' : 'text-blue-500'
                  }`}>
                    {isIncome ? '+' : ''}{displayAmount.toLocaleString('en-US')} {transactionCurrency(tx, financeAccounts)}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <div className="p-6 text-center text-xs text-text-muted">
            {_t('لا توجد عمليات مسجلة حديثاً.', 'No recent activity.', 'Keine Transaktionen.')}
          </div>
        )}
      </div>

      {/* Modals */}
      {isAddAccountModalOpen && (
        <AddFinanceAccountModal 
          onClose={() => {
            setIsAddAccountModalOpen(false);
            setEditingAccount(undefined);
          }}
          existingAccount={editingAccount}
        />
      )}

      {adjustingAccount && (
        <BalanceAdjustmentModal
          account={adjustingAccount}
          onClose={() => setAdjustingAccount(undefined)}
        />
      )}

      {txModalType && (
        <AddFinanceTransactionModal
          type={txModalType}
          onClose={() => setTxModalType(null)}
        />
      )}

      {isCategoryManagerOpen && (
        <FinanceCategoryManagerModal
          onClose={() => setIsCategoryManagerOpen(false)}
        />
      )}
    </div>
  );
};
