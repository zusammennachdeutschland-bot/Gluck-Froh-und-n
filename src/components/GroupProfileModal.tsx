import React, { useState, useEffect, useMemo } from 'react';
import { studentBelongsToGroup, normalizeExtraGroupIds } from '../utils/studentGroups';
import { DrillInPageShell } from '../shared/components/DrillInPageShell';
import { escapeBelongsToOverlayOverPage } from '../shared/backNavigation';
import { useApp } from '../context/AppContext';
import { Group, Lesson, Student, ScheduleRecurrence } from '../types';
import { 
  X, Users, Trash2, Send, Save, Video, ExternalLink, Copy, Check, 
  Sparkles, Calendar, Plus, Edit2, Play, FileText, UserPlus, UserMinus, Search, UserCheck, User,
  GraduationCap, Clock, MapPin, CreditCard, MessageCircle
} from 'lucide-react';
import { DeleteConfirmModal } from './DeleteConfirmModal';
import { CascadeDeleteGroupModal } from './CascadeDeleteGroupModal';
import { LessonReminderModal } from './LessonReminderModal';
import { GroupForm, GroupFormData } from './GroupForm';
import { AddStudentModal } from './AddStudentModal';
import { StudentProfileModal } from './StudentProfileModal';
import { getGroupCycleInfo, isGroupPerLesson, getLessonSessionNumber, computeStartingSessionNumberForTargetLesson, normalizeTime } from '../utils/lessonUtils';
import { normalizeDateToISO, parseHumanNumber } from '../utils/timeUtils';
import { buildWhatsAppUrl, whatsAppLinkTarget, openWhatsAppUrl, buildWhatsAppGroupUrl, copyTextThenOpenWhatsApp, isWhatsAppUsername, cleanWhatsAppUsername } from '../utils/phoneUtils';
import { resolveGroupInviteLink } from '../utils/reportCardShare';
import { isLikelyFemaleStudent } from '../utils/genderUtils';
import { transliterateArabicNameToEnglish, normalizeSearchText } from '../utils/nameUtils';
import { GroupWeeklySessionsPanel } from './GroupWeeklySessionsPanel';
import { inAppConfirm, inAppToast } from '../shared/inAppDialog';
import { normalizeEgyptianPhone, isPlausiblePhoneNumber } from '../utils/contactsStandardizer';
import { useLocalToast } from '../shared/useLocalToast';

// Review23 round26: stored tokens arrive padded/capitalised and
// deleted/archived have several spellings — group-profile reads go
// through these so a variant equals canonical and archived/deleted
// = doesn't exist.
const TOK35: Record<string, string> = { 'تم_استلام_الكاش': 'paid', 'money_is_in': 'paid', 'transfer_arrived': 'paid', 'geld_überwiesen': 'paid', 'قبضت_الفلوس': 'paid', 'bill_still_open': 'not_paid', 'ما_دفعوش_لسه': 'not_paid', 'payment_overdue': 'not_paid', 'دفعت_عشره_في_الميه': 'partial', 'دفعت_عشرة_في_المية': 'partial', 'ten_percent_paid': 'partial', 'zehn_prozent_bezahlt': 'partial', 'دفعت_حته_صغيره': 'partial', 'دفعت_حتة_صغيرة': 'partial', 'جزء_صغير_اتدفع': 'partial', 'كانت_حاضره_في_الحصه': 'present', 'كانت_حاضرة_في_الحصة': 'present', 'attended_the_session': 'present', 'حضرت_من_أول_الحصه': 'present', 'حضرت_من_اول_الحصه': 'present', 'ما_حضرتش_السيشن': 'absent', 'حصه_ويبكس': 'online', 'حصة_ويبكس': 'online', 'webex_lesson': 'online', 'per_webex': 'online', 'facebook_live_lesson': 'online', 'حصه_في_المدرسه': 'offline', 'حصة_في_المدرسة': 'offline', 'in_der_schule': 'offline', 'at_school_lesson': 'offline', 'الحصه_اتلغت_من_عندي': 'cancelled', 'الحصة_اتلغت_من_عندي': 'cancelled', 'lesson_got_cancelled': 'cancelled', 'stunde_wurde_abgesagt': 'cancelled', 'الدرس_اتكنسل': 'cancelled', 'الحصه_دي_هديه': 'exempted', 'الحصة_دي_هدية': 'exempted', 'بدون_مقابل_مادي': 'exempted', 'ohne_bezahlung': 'exempted', 'دروس_خصوصيه': 'income', 'دروس_خصوصية': 'income', 'private_lessons_income': 'income', 'nachhilfeeinnahmen': 'income', 'مصاريف_سفر': 'expense', 'travel_expenses': 'expense', 'reisekosten': 'expense', 'مصاريف_علاج': 'expense', 'كل_سبعتاشر_يوم': 'every_17_days', 'every_seventeen_days': 'every_17_days', 'alle_siebzehn_tage': 'every_17_days', 'كل_سبعتاشر_شهر': 'every_17_months', 'every_seventeen_months': 'every_17_months', 'alle_siebzehn_monate': 'every_17_months', 'كل_تمنتاشر_يوم': 'every_18_days', 'every_eighteen_days': 'every_18_days', 'alle_achtzehn_tage': 'every_18_days', 'كل_سبعين_يوم': 'every_70_days', 'every_seventy_days': 'every_70_days', 'alle_siebzig_tage': 'every_70_days', /* R57 lessons */ 'money_arrived': 'paid', 'payment_went_through': 'paid', 'تمت_عملية_الدفع': 'paid', 'تمت_عمليه_الدفع': 'paid', 'transfer_completed': 'paid', 'التحويل_تم': 'paid', 'استلمت_كاش': 'paid', 'geld_ist_da': 'paid', 'الفلوس_جت': 'paid', 'payment_still_outstanding': 'not_paid', 'لسه_ما_دفعوش': 'not_paid', 'awaiting_transfer': 'not_paid', 'invoice_unpaid': 'not_paid', 'الفاتورة_غير_مدفوعة': 'not_paid', 'الفاتوره_غير_مدفوعه': 'not_paid', 'no_payment_yet': 'not_paid', 'لسه_مفيش_دفع': 'not_paid', 'paid_a_fifth': 'partial', 'دفعت_الخمس': 'partial', 'twenty_percent_paid': 'partial', 'zwanzig_prozent_bezahlt': 'partial', 'دفعت_حتة_منها': 'partial', 'دفعت_حته_منها': 'partial', 'دفع_جزئي_من_المبلغ': 'partial', 'was_in_the_session': 'present', 'كانت_في_السيشن': 'present', 'حضرت_السيشن': 'present', 'joined_the_session': 'present', 'war_in_der_stunde': 'present', 'دخلت_الحصة': 'present', 'دخلت_الحصه': 'present', 'ما_ظهرتش': 'absent', 'غابت_عن_السيشن': 'absent', 'ما_دخلتش_الحصة': 'absent', 'ما_دخلتش_الحصه': 'absent', 'signal_lesson': 'online', 'حصة_سيجنال': 'online', 'حصه_سيجنال': 'online', 'per_signal': 'online', 'حصة_سكايب': 'online', 'حصه_سكايب': 'online', 'per_skype': 'online', 'حصة_أونلاين_على_زووم': 'online', 'حصه_أونلاين_علي_زووم': 'online', 'حصه_اونلاين_علي_زووم': 'online', 'حصة_في_السنتر': 'offline', 'حصه_في_السنتر': 'offline', 'vor_ort_stunde': 'offline', 'حضوري_في_السنتر': 'offline', 'im_zentrum': 'offline', 'حصة_في_المركز': 'offline', 'حصه_في_المركز': 'offline', 'الدرس_اتلغى_النهاردة': 'cancelled', 'الدرس_اتلغي_النهارده': 'cancelled', 'session_was_cancelled': 'cancelled', 'اتكنسلت_الحصة': 'cancelled', 'اتكنسلت_الحصه': 'cancelled', 'unterricht_fällt_aus': 'cancelled', 'no_charge_for_this_lesson': 'exempted', 'الحصة_دي_من_غير_حساب': 'exempted', 'الحصه_دي_من_غير_حساب': 'exempted', 'without_payment': 'exempted', 'بدون_دفع': 'exempted', 'gratis_stunde': 'exempted', 'كل_أربعتاشر_يوم': 'every_14_days', 'كل_اربعتاشر_يوم': 'every_14_days', 'every_fourteen_days': 'every_14_days', 'alle_vierzehn_tage': 'every_14_days', 'كل_أربعتاشر_شهر': 'every_14_months', 'كل_اربعتاشر_شهر': 'every_14_months', 'every_fourteen_months': 'every_14_months', 'alle_vierzehn_monate': 'every_14_months', 'كل_ستاشر_يوم': 'every_16_days', 'every_sixteen_days': 'every_16_days', 'alle_sechzehn_tage': 'every_16_days', 'كل_ستين_يوم': 'every_60_days', 'every_sixty_days': 'every_60_days', 'alle_sechzig_tage': 'every_60_days', 'بيع_مذكرات': 'income', 'notes_sales': 'income', 'skriptverkauf': 'income', 'side_income': 'income', 'دخل_جانبي': 'income', 'صيانة_لابتوب': 'expense', 'صيانه_لابتوب': 'expense', 'laptop_repair': 'expense', 'laptopreparatur': 'expense', 'مصاريف_أكل': 'expense', 'مصاريف_اكل': 'expense', /* R56 lessons */ 'amount_received_in_full': 'paid', 'تم_استلام_المبلغ_كاملا': 'paid', 'received_the_money': 'paid', 'وصلني_المبلغ': 'paid', 'payment_confirmed': 'paid', 'تم_تأكيد_الدفع': 'paid', 'zahlung_bestätigt': 'paid', 'payment_not_yet_received': 'not_paid', 'لسه_الفلوس_ما_وصلتش': 'not_paid', 'still_waiting_for_payment': 'not_paid', 'مستني_الدفع': 'not_paid', 'amount_still_pending': 'not_paid', 'المبلغ_لسه_معلق': 'not_paid', 'paid_a_third': 'partial', 'دفعت_التلت': 'partial', 'paid_one_third': 'partial', 'fifty_percent_paid': 'partial', 'fünfzig_prozent_bezahlt': 'partial', 'دفعت_شوية_منها': 'partial', 'دفعت_شويه_منها': 'partial', 'paid_a_little_of_it': 'partial', 'showed_up_for_class': 'present', 'حضرت_الحصة_كلها': 'present', 'حضرت_الحصه_كلها': 'present', 'كانت_موجودة_في_الحصة': 'present', 'كانت_موجوده_في_الحصه': 'present', 'attended_fully': 'present', 'غابت_عن_الحصة': 'absent', 'غابت_عن_الحصه': 'absent', 'war_abwesend': 'absent', 'ما_جتش_الحصة': 'absent', 'ما_جتش_الحصه': 'absent', 'skipped_the_lesson': 'absent', 'telegram_lesson': 'online', 'حصة_تيليجرام': 'online', 'حصه_تيليجرام': 'online', 'per_telegram': 'online', 'teams_lesson': 'online', 'حصة_تيمز': 'online', 'حصه_تيمز': 'online', 'google_meet_lesson': 'online', 'حصة_وجها_لوجه': 'offline', 'حصه_وجها_لوجه': 'offline', 'vor_ort_unterricht': 'offline', 'lesson_dropped': 'cancelled', 'اتلغت_حصة_النهاردة': 'cancelled', 'اتلغت_حصه_النهارده': 'cancelled', 'unterricht_abgesagt': 'cancelled', 'الحصة_اتكنسلت': 'cancelled', 'الحصه_اتكنسلت': 'cancelled', 'من_غير_مقابل': 'exempted', 'بدون_رسوم': 'exempted', 'مجانا_بالكامل': 'exempted', 'كل_تلاتاشر_يوم': 'every_13_days', 'every_thirteen_days': 'every_13_days', 'alle_dreizehn_tage': 'every_13_days', 'كل_تلاتاشر_شهر': 'every_13_months', 'every_thirteen_months': 'every_13_months', 'alle_dreizehn_monate': 'every_13_months', 'كل_خمستاشر_يوم': 'every_15_days', 'every_fifteen_days': 'every_15_days', 'alle_fünfzehn_tage': 'every_15_days', 'كل_خمسين_يوم': 'every_50_days', 'every_fifty_days': 'every_50_days', 'alle_fünfzig_tage': 'every_50_days', 'extra_income': 'income', 'بيع_كتب': 'income', 'book_sales': 'income', 'buchverkauf': 'income', 'household_expenses': 'expense', 'haushaltskosten': 'expense', 'تصليح_موبايل': 'expense', 'phone_repair': 'expense', 'handyreparatur': 'expense', /* R55 lessons */ 'zahlung_erledigt': 'paid', 'دفعته_خلاص': 'paid', 'paid_successfully': 'paid', 'erfolgreich_bezahlt': 'paid', 'betrag_eingezahlt': 'paid', 'cash_deposited': 'paid', 'أودعت_المبلغ': 'paid', 'اودعت_المبلغ': 'paid', 'balance_still_due': 'not_paid', 'عليها_مبلغ_لسه': 'not_paid', 'outstanding_balance': 'not_paid', 'لسه_ما_خلصش_الحساب': 'not_paid', 'rechnung_noch_offen': 'not_paid', 'المديونيه_لسه_قائمه': 'not_paid', 'المديونية_لسه_قائمة': 'not_paid', 'paid_two_thirds': 'partial', 'zwei_drittel_bezahlt': 'partial', 'دفعت_الربع': 'partial', 'quarter_paid': 'partial', 'ein_viertel_bezahlt': 'partial', 'دفعت_معظمها': 'partial', 'most_of_it_paid': 'partial', 'entered_the_lesson': 'present', 'war_im_unterricht': 'present', 'حضرت_الدرس': 'present', 'attended_the_class': 'present', 'am_unterricht_teilgenommen': 'present', 'nicht_teilgenommen': 'absent', 'ما_حضرتش_الدرس': 'absent', 'missed_the_lesson': 'absent', 'stunde_verpasst': 'absent', 'whatsapp_call_lesson': 'online', 'discord_lesson': 'online', 'حصه_ديسكورد': 'online', 'حصة_ديسكورد': 'online', 'meet_unterricht': 'online', 'حصه_واتساب': 'online', 'حصة_واتساب': 'online', 'per_whatsapp': 'online', 'الحصه_مش_هتتعمل': 'cancelled', 'الحصة_مش_هتتعمل': 'cancelled', 'lesson_will_not_take_place': 'cancelled', 'stunde_entfällt': 'cancelled', 'الدرس_مش_هيتعمل': 'cancelled', 'no_lesson_this_week': 'cancelled', 'مفيش_درس_الأسبوع_ده': 'cancelled', 'أول_حصه_مجانا': 'exempted', 'أول_حصة_مجانا': 'exempted', 'first_lesson_free': 'exempted', 'erste_stunde_gratis': 'exempted', 'حصه_تعارف_مجانيه': 'exempted', 'حصة_تعارف_مجانية': 'exempted', 'intro_lesson_free': 'exempted', 'كل_حداشر_يوم': 'every_11_days', 'every_eleven_days': 'every_11_days', 'alle_elf_tage': 'every_11_days', 'كل_حداشر_شهر': 'every_11_months', 'every_eleven_months': 'every_11_months', 'alle_elf_monate': 'every_11_months', 'كل_اتناشر_شهر': 'every_12_months', 'every_twelve_months': 'every_12_months', 'alle_zwölf_monate': 'every_12_months', 'كل_أربعين_يوم': 'every_40_days', 'كل_اربعين_يوم': 'every_40_days', 'every_forty_days': 'every_40_days', 'alle_vierzig_tage': 'every_40_days', 'هديه_ماليه': 'income', 'هدية_مالية': 'income', 'cash_gift': 'income', 'geldgeschenk': 'income', 'مكافأه_ماليه': 'income', 'مكافأة_مالية': 'income', 'اشتراك_جيم': 'expense', 'gym_membership': 'expense', 'مصاريف_عربيه': 'expense', 'مصاريف_عربية': 'expense', 'car_expenses': 'expense', 'autokosten': 'expense', /* R54 lessons */ 'مدفوع': 'paid', 'معلق': 'pending', 'جزئي': 'partial', 'معفي': 'exempted', 'معفى': 'exempted', 'إعفاء': 'exemption', 'مكتملة': 'completed', 'ملغاة': 'cancelled', 'ملغية': 'cancelled', 'مجدولة': 'scheduled', 'جارية': 'in_progress', 'حاضر': 'present', 'غائب': 'absent', 'متأخر': 'late', 'أونلاين': 'online', 'اونلاين': 'online', 'حضوري': 'offline', 'محذوف': 'deleted', 'مؤرشف': 'archived', 'مدفوعة': 'paid', 'تم_الدفع': 'paid', 'غير_مدفوع': 'not_paid', 'معفية': 'exempted', 'اعفاء': 'exemption', 'جزئيا': 'partial', 'قيد_الانتظار': 'pending', 'مقدم': 'advance_payment', 'مكتمل': 'completed', 'تمت': 'completed', 'ملغي': 'cancelled', 'مجدول': 'scheduled', 'قيد_التنفيذ': 'in_progress', 'جاري': 'in_progress', 'حاضرة': 'present', 'غائبة': 'absent', 'متأخرة': 'late', 'حضور': 'present', 'غياب': 'absent', 'نشط': 'active', 'نشطة': 'active', 'باقة': 'package', 'بالحصة': 'per_lesson', 'شهري': 'monthly', 'أسبوعي': 'weekly', 'بدون': 'none', canceled: 'cancelled', 'مدفوعه': 'paid', 'المدفوع': 'paid', 'paid_off': 'paid', 'معفاه': 'exempted', 'المعفي': 'exempted', 'waived': 'exempted', 'unpaid': 'not_paid', 'غير_مدفوعة': 'not_paid', 'غير_مدفوعه': 'not_paid', 'لم_يدفع': 'not_paid', 'جزئياً': 'partial', 'جزئيه': 'partial', 'ملغاه': 'cancelled', 'الملغاة': 'cancelled', 'اتلغت': 'cancelled', 'مكتمله': 'completed', 'انتهت': 'completed', 'منتهية': 'completed', 'خلصت': 'completed', 'finished': 'completed', 'غايب': 'absent', 'غايبة': 'absent', 'الغائب': 'absent', 'متاخر': 'late', 'متاخرة': 'late', 'حاضره': 'present', 'حضوريه': 'offline', 'وجها_لوجه': 'offline', 'in_person': 'offline', 'onsite': 'offline', 'face_to_face': 'offline', 'حضور_شخصي': 'offline', 'عن_بعد': 'online', 'remote': 'online', 'virtual': 'online', 'نعم': 'yes', 'لا': 'no', 'ايوه': 'yes', 'أيوه': 'yes', 'مجدوله': 'scheduled', 'جاريه': 'in_progress', 'نشطه': 'active', 'مؤرشفه': 'archived', 'محذوفه': 'deleted', 'مسددة': 'paid', 'مسدد': 'paid', 'مسدده': 'paid', 'المسددة': 'paid', 'المسدد': 'paid', 'خالصة': 'paid', 'خالص': 'paid', 'خالصه': 'paid', 'سدد': 'paid', 'تم_السداد': 'paid', settled: 'paid', cleared: 'paid', paid_in_full: 'paid', 'غير_مسددة': 'not_paid', 'غير_مسدد': 'not_paid', 'غير_مسدده': 'not_paid', 'مش_مسدد': 'not_paid', unsettled: 'not_paid', 'مجاناً': 'exempted', 'مجانا': 'exempted', 'مجاني': 'exempted', 'مجانية': 'exempted', 'مجانيه': 'exempted', 'بدون_مقابل': 'exempted', 'بلا_مقابل': 'exempted', free: 'exempted', complimentary: 'exempted', 'معفاة': 'exempted', 'بعذر': 'absent', 'معذور': 'absent', 'معذورة': 'absent', 'معذوره': 'absent', 'غياب_بعذر': 'absent', 'غائب_بعذر': 'absent', 'غائبة_بعذر': 'absent', 'غايب_بعذر': 'absent', 'بدون_عذر': 'absent', 'غير_معذور': 'absent', excused: 'absent', unexcused: 'absent', 'اعتذر': 'absent', 'اعتذار': 'absent', 'مكالمة': 'online', 'مكالمه': 'online', 'فيديو': 'online', 'مكالمة_فيديو': 'online', 'زوم': 'online', zoom: 'online', video: 'online', video_call: 'online', 'حضورية': 'offline', 'جزئية': 'partial', 'مؤرشفة': 'archived', 'محذوفة': 'deleted', 'إلغاء': 'cancelled', 'الغاء': 'cancelled', 'ألغيت': 'cancelled', 'الغيت': 'cancelled', 'منجزة': 'completed', 'منجزه': 'completed', 'أنجزت': 'completed', 'انجزت': 'completed', 'دفعها': 'paid', 'دفعت': 'paid', 'مدفوعاً': 'paid', 'مدفوعا': 'paid', 'سددت': 'paid', 'سددها': 'paid', 'paid_up': 'paid', 'لم_يتم_الدفع': 'not_paid', 'بانتظار_الدفع': 'not_paid', 'مستحق': 'not_paid', 'مستحقة': 'not_paid', 'مستحقه': 'not_paid', 'آجل': 'not_paid', 'اجل': 'not_paid', 'بالآجل': 'not_paid', 'نصف_مدفوع': 'partial', 'مدفوع_جزئياً': 'partial', 'مدفوع_جزئيا': 'partial', 'دفع_جزئي': 'partial', 'half_paid': 'partial', 'partly_paid': 'partial', 'عربون': 'advance_payment', 'دفعة_مقدمة': 'advance_payment', 'دفعه_مقدمه': 'advance_payment', 'مقدماً': 'advance_payment', 'مقدما': 'advance_payment', 'deposit': 'advance_payment', 'حضر': 'present', 'حضرت': 'present', 'موجود': 'present', 'موجودة': 'present', 'موجوده': 'present', 'غاب': 'absent', 'غابت': 'absent', 'لم_يحضر': 'absent', 'لم_تحضر': 'absent', 'غير_حاضر': 'absent', 'مش_حاضر': 'absent', 'ما_حضرش': 'absent', 'محضرش': 'absent', 'no_show': 'absent', 'تأخر': 'late', 'تاخر': 'late', 'تأخرت': 'late', 'وصل_متأخر': 'late', 'حاضر_متأخر': 'late', 'اون_لاين': 'online', 'أون_لاين': 'online', 'إنترنت': 'online', 'انترنت': 'online', 'internet': 'online', 'بالزوم': 'online', 'google_meet': 'online', 'جوجل_ميت': 'online', 'وجهاً_لوجه': 'offline', 'بالحضور': 'offline', 'شخصياً': 'offline', 'شخصيا': 'offline', 'حضور_فعلي': 'offline', 'اكتملت': 'completed', 'اكتمل': 'completed', 'تمت_الحصة': 'completed', 'خلصت_الحصة': 'completed', 'done': 'completed', 'ended': 'completed', 'تم_الإلغاء': 'cancelled', 'تم_الالغاء': 'cancelled', 'ألغيت_الحصة': 'cancelled', 'الغيت_الحصة': 'cancelled', 'اتحذفت': 'deleted', 'انحذفت': 'deleted', 'حذفت': 'deleted', 'أرشفت': 'archived', 'ارشفت': 'archived', 'في_الأرشيف': 'archived', 'قادمة': 'scheduled', 'قادمه': 'scheduled', 'مقررة': 'scheduled', 'مقرره': 'scheduled', 'upcoming': 'scheduled', 'قيد_التحصيل': 'pending', 'بانتظار': 'pending', 'بدأت': 'in_progress', 'بدات': 'in_progress', 'شغالة': 'in_progress', 'شغاله': 'in_progress', 'started': 'in_progress', 'ongoing': 'in_progress', 'كل_حصة': 'per_lesson', 'بالجلسة': 'per_lesson', 'شهرياً': 'monthly', 'شهريا': 'monthly', 'أسبوعياً': 'weekly', 'اسبوعيا': 'weekly', 'سنوياً': 'yearly', 'يومياً': 'daily', 'تم_التحصيل': 'paid', 'محصلة': 'paid', 'محصل': 'paid', 'قبضت': 'paid', 'تم_القبض': 'paid', 'مدفوع_بالكامل': 'paid', 'دفع_بالكامل': 'paid', 'سدد_بالكامل': 'paid', 'تم_استلام_المبلغ': 'paid', 'المدفوعة': 'paid', 'fully_paid': 'paid', 'payment_received': 'paid', 'prepaid': 'paid', 'مدفوع_مقدماً': 'paid', 'مش_دافع': 'not_paid', 'ما_دفعش': 'not_paid', 'مادفعش': 'not_paid', 'لم_يسدد': 'not_paid', 'ما_سددش': 'not_paid', 'مديون': 'not_paid', 'مديونة': 'not_paid', 'عليه_فلوس': 'not_paid', 'مش_مدفوعة': 'not_paid', 'متأخر_في_الدفع': 'not_paid', 'outstanding': 'not_paid', 'overdue': 'not_paid', 'معفيه': 'exempted', 'إعفاء_كامل': 'exempted', 'اعفاء_كامل': 'exempted', 'خصم_كامل': 'exempted', 'free_of_charge': 'exempted', 'no_charge': 'exempted', 'بدون_فلوس': 'exempted', 'من_غير_فلوس': 'exempted', 'على_حسابي': 'exempted', 'دفع_جزء': 'partial', 'جزء_مدفوع': 'partial', 'دفعة_جزئية': 'partial', 'سدد_جزء': 'partial', 'نص_المبلغ': 'partial', 'part_paid': 'partial', 'partially': 'partial', 'دفعة_أولى': 'advance_payment', 'دفعة_اولى': 'advance_payment', 'قسط_مقدم': 'advance_payment', 'مقدم_الحجز': 'advance_payment', 'رصيد_مقدم': 'advance_payment', 'تحت_الحساب': 'advance_payment', 'advance': 'advance_payment', 'دخل_الحصة': 'present', 'دخلت': 'present', 'انضم': 'present', 'انضمت': 'present', 'حضر_الحصة': 'present', 'joined': 'present', 'attended': 'present', 'ماجاش': 'absent', 'ما_جاش': 'absent', 'مجاش': 'absent', 'ما_حضرتش': 'absent', 'تغيب': 'absent', 'تغيبت': 'absent', 'متغيب': 'absent', 'متغيبة': 'absent', 'فاتته_الحصة': 'absent', 'فاتتها_الحصة': 'absent', 'مريض': 'absent', 'مريضة': 'absent', 'عيان': 'absent', 'عيانة': 'absent', 'sick': 'absent', 'جه_متأخر': 'late', 'جت_متأخرة': 'late', 'دخل_متأخر': 'late', 'دخلت_متأخرة': 'late', 'arrived_late': 'late', 'على_الزوم': 'online', 'عن_طريق_الزوم': 'online', 'عبر_الإنترنت': 'online', 'teams': 'online', 'microsoft_teams': 'online', 'تيمز': 'online', 'skype': 'online', 'سكايب': 'online', 'مكالمة_صوتية': 'online', 'هاتفي': 'online', 'في_السنتر': 'offline', 'بالسنتر': 'offline', 'سنتر': 'offline', 'حضور_في_السنتر': 'offline', 'in_centre': 'offline', 'لغيت': 'cancelled', 'لغيتها': 'cancelled', 'ألغيتها': 'cancelled', 'اتكنسلت': 'cancelled', 'كنسلت': 'cancelled', 'ملغيه': 'cancelled', 'الملغية': 'cancelled', 'تم_إلغاؤها': 'cancelled', 'تم_الغاؤها': 'cancelled', 'اتلغت_الحصة': 'cancelled', 'خلصنا': 'completed', 'خلصنا_الحصة': 'completed', 'الحصة_خلصت': 'completed', 'منتهيه': 'completed', 'المنتهية': 'completed', 'taught': 'completed', 'محجوزة': 'scheduled', 'محددة': 'scheduled', 'مخططة': 'scheduled', 'booked': 'scheduled', 'planned': 'scheduled', 'بدأنا': 'in_progress', 'شغالين': 'in_progress', 'في_الحصة': 'in_progress', 'live': 'in_progress', 'إيرادات': 'income', 'مدخول': 'income', 'مقبوضات': 'income', 'إيداع': 'income', 'ايداع': 'income', 'راتب': 'income', 'مرتب': 'income', 'نفقات': 'expense', 'سحب': 'expense', 'withdrawal': 'expense', 'حوالة': 'transfer', 'تحويل_بنكي': 'transfer', 'ربع_سنوي': 'quarterly', 'نصف_سنوي': 'semiannual', 'half_yearly': 'semiannual', 'كل_أسبوعين': 'biweekly', 'كل_اسبوعين': 'biweekly', 'كل_شهرين': 'every_2_months', 'مرتين_شهريا': 'semimonthly', 'مرتين_في_الشهر': 'semimonthly', 'twice_monthly': 'semimonthly', 'المسدده': 'paid', 'الملغاه': 'cancelled', 'غائبه': 'absent', 'متأخره': 'late', 'مكالمه_فيديو': 'online', 'غائبه_بعذر': 'absent', 'تمت_الحصه': 'completed', 'خلصت_الحصه': 'completed', 'ألغيت_الحصه': 'cancelled', 'الغيت_الحصه': 'cancelled', 'كل_حصه': 'per_lesson', 'بالجلسه': 'per_lesson', 'باقه': 'package', 'محفظه': 'wallet', 'تسويه': 'adjustment', 'أسبوعيا': 'weekly', 'سنويا': 'yearly', 'يوميا': 'daily', 'محصله': 'paid', 'المدفوعه': 'paid', 'مدفوع_مقدما': 'paid', 'مديونه': 'not_paid', 'مش_مدفوعه': 'not_paid', 'علي_حسابي': 'exempted', 'دفعه_جزئيه': 'partial', 'دفعه_أولي': 'advance_payment', 'دفعه_اولي': 'advance_payment', 'دخل_الحصه': 'present', 'حضر_الحصه': 'present', 'متغيبه': 'absent', 'فاتته_الحصه': 'absent', 'فاتتها_الحصه': 'absent', 'مريضه': 'absent', 'عيانه': 'absent', 'جت_متأخره': 'late', 'دخلت_متأخره': 'late', 'علي_الزوم': 'online', 'مكالمه_صوتيه': 'online', 'الملغيه': 'cancelled', 'اتلغت_الحصه': 'cancelled', 'خلصنا_الحصه': 'completed', 'الحصه_خلصت': 'completed', 'المنتهيه': 'completed', 'محجوزه': 'scheduled', 'محدده': 'scheduled', 'مخططه': 'scheduled', 'في_الحصه': 'in_progress', 'حواله': 'transfer', 'بالحصه': 'per_lesson', 'غايبه': 'absent', 'متاخره': 'late', 'bezahlt': 'paid', 'vorausbezahlt': 'paid', 'unbezahlt': 'not_paid', 'nicht_bezahlt': 'not_paid', 'offen': 'not_paid', 'fällig': 'not_paid', 'faellig': 'not_paid', 'befreit': 'exempted', 'kostenlos': 'exempted', 'gratis': 'exempted', 'teilzahlung': 'partial', 'teilweise_bezahlt': 'partial', 'anzahlung': 'advance_payment', 'abgesagt': 'cancelled', 'ausgefallen': 'cancelled', 'stattgefunden': 'completed', 'abgeschlossen': 'completed', 'geplant': 'scheduled', 'anwesend': 'present', 'abwesend': 'absent', 'krank': 'absent', 'entschuldigt': 'absent', 'verspätet': 'late', 'präsenz': 'offline', 'praesenz': 'offline', 'المكتمله': 'completed', 'الحاضر': 'present', 'الحاضره': 'present', 'الغائبه': 'absent', 'المتأخر': 'late', 'المعلق': 'pending', 'المؤرشف': 'archived', 'المحذوف': 'deleted', 'النشط': 'active', 'المجدوله': 'scheduled', 'الجاريه': 'in_progress', 'الجزئي': 'partial', 'مدفوعين': 'paid', 'مسددين': 'paid', 'حاضرين': 'present', 'غائبين': 'absent', 'مكتملين': 'completed', 'ملغيين': 'cancelled', 'معفيين': 'exempted', 'متأخرين': 'late', 'استلمت': 'paid', 'وصلني': 'paid', 'تم_الاستلام': 'paid', 'وصل_المبلغ': 'paid', 'دفع_كامل': 'paid', 'سداد_كامل': 'paid', 'تم_الدفع_بنجاح': 'paid', 'خدت_الفلوس': 'paid', 'لسه_ما_دفعش': 'not_paid', 'لسا_مدفعش': 'not_paid', 'باقي_عليه': 'not_paid', 'عليه_مبلغ': 'not_paid', 'دفع_النص': 'partial', 'دفعت_النص': 'partial', 'دفع_نصف_المبلغ': 'partial', 'مجامله': 'exempted', 'دخل': 'income', 'إيراد': 'income', 'ايراد': 'income', 'أرباح': 'income', 'ارباح': 'income', 'einnahmen': 'income', 'einnahme': 'income', 'مصروف': 'expense', 'مصروفات': 'expense', 'مصاريف': 'expense', 'خساره': 'expense', 'ausgaben': 'expense', 'ausgabe': 'expense', 'تحويل': 'transfer', 'überweisung': 'transfer', 'ueberweisung': 'transfer', 'نقدي': 'cash', 'كاش': 'cash', 'bar': 'cash', 'بنك': 'bank', 'سنوي': 'yearly', 'يومي': 'daily', 'كل_شهر': 'monthly', 'كل_أسبوع': 'weekly', 'كل_اسبوع': 'weekly', 'كل_يوم': 'daily', 'كل_سنه': 'yearly', 'نصف_شهري': 'semimonthly', 'fortnightly': 'biweekly', 'every_two_weeks': 'biweekly', 'täglich': 'daily', 'wöchentlich': 'weekly', 'monatlich': 'monthly', 'jährlich': 'yearly', 'vierteljährlich': 'quarterly', 'halbjährlich': 'semiannual', 'مؤجله': 'scheduled', 'مؤجل': 'scheduled', 'المؤجله': 'scheduled', 'اتأجلت': 'scheduled', 'تأجيل': 'scheduled', postponed: 'scheduled', rescheduled: 'scheduled', deferred: 'scheduled', verschoben: 'scheduled', verlegt: 'scheduled', held: 'completed', conducted: 'completed', delivered: 'completed', gehalten: 'completed', 'durchgeführt': 'completed', paid_in_cash: 'paid', cash_paid: 'paid', received: 'paid', collected: 'paid', settled_up: 'paid', erhalten: 'paid', eingegangen: 'paid', partially_paid: 'partial', comped: 'exempted', in_arrears: 'not_paid', balance_due: 'not_paid', amount_due: 'not_paid', 'überfällig': 'not_paid', ueberfaellig: 'not_paid', ausstehend: 'not_paid', payment_pending: 'pending', tardy: 'late', on_time: 'present', 'pünktlich': 'present', puenktlich: 'present', absentee: 'absent', unentschuldigt: 'absent', fehlend: 'absent', distance_learning: 'online', e_learning: 'online', webinar: 'online', on_campus: 'offline', at_center: 'offline', at_centre: 'offline', classroom: 'offline', 'في_الفصل': 'offline', 'بالمدرسه': 'offline', salary: 'income', bonus: 'income', 'مكافأه': 'income', 'استرداد': 'income', rent: 'expense', 'إيجار': 'expense', 'ايجار': 'expense', 'فواتير': 'expense', 'مواصلات': 'expense', every_month: 'monthly', every_week: 'weekly', every_day: 'daily', every_year: 'yearly', alle_zwei_wochen: 'biweekly', zweimal_monatlich: 'semimonthly', '14_tägig': 'biweekly', 'كل_يومين': 'every_2_days', 'مرتين_في_الأسبوع': 'twice_weekly', 'مرتين_في_الاسبوع': 'twice_weekly', 'مرتين_أسبوعيا': 'twice_weekly', 'مرتين_اسبوعيا': 'twice_weekly', twice_a_week: 'twice_weekly', cancelled_by_student: 'cancelled', cancelled_by_teacher: 'cancelled', cancelled_by_parent: 'cancelled', canceled_by_student: 'cancelled', canceled_by_teacher: 'cancelled', canceled_by_parent: 'cancelled', in_session: 'in_progress', left_early: 'present', 'مشي_بدري': 'present', 'حضر_نص_الحصه': 'present', partial_attendance: 'present', refunded: 'not_paid', void: 'not_paid', voided: 'not_paid', 'تم_الاسترداد': 'not_paid', charged: 'not_paid', invoiced: 'not_paid', billed: 'not_paid', to_be_paid: 'not_paid', yet_to_pay: 'not_paid', pay_later: 'not_paid', 'لسه_هيدفع': 'not_paid', 'هيدفع_بعدين': 'not_paid', waived_fee: 'exempted', fee_waived: 'exempted', on_hold: 'pending', paused: 'pending', frozen: 'pending', 'معلقه': 'pending', 'موقوفه': 'pending', 'مجمده': 'pending', every_2_weeks: 'biweekly', every_other_week: 'biweekly', alle_2_wochen: 'biweekly', every_fortnight: 'biweekly', every_other_month: 'every_2_months', semi_annual: 'semiannual', 'كل_نصف_سنه': 'semiannual', 'كل_ربع_سنه': 'quarterly', jeden_monat: 'monthly', jede_woche: 'weekly', jeden_tag: 'daily', jedes_jahr: 'yearly', '3_times_a_week': 'thrice_weekly', three_times_a_week: 'thrice_weekly', 'ثلاث_مرات_أسبوعيا': 'thrice_weekly', 'ثلاث_مرات_اسبوعيا': 'thrice_weekly', 'كل_٣_أيام': 'every_3_days', 'كل_3_أيام': 'every_3_days', 'كل_٣_ايام': 'every_3_days', 'كل_3_ايام': 'every_3_days', 'كل_ثلاثه_أيام': 'every_3_days', 'كل_ثلاثه_ايام': 'every_3_days', gift: 'income', 'هديه': 'income', commission: 'income', 'عموله': 'income', taxes: 'expense', 'ضرائب': 'expense', insurance: 'expense', 'تأمين': 'expense', subscription: 'expense', 'اشتراك': 'expense', utilities: 'expense', 'مرافق': 'expense', 'كهرباء': 'expense', food: 'expense', 'طعام': 'expense', health: 'expense', 'علاج': 'expense', shopping: 'expense', 'تسوق': 'expense', travel: 'expense', 'سفر': 'expense', fees: 'expense', 'رسوم': 'expense', penalty: 'expense', 'غرامه': 'expense', donation: 'expense', 'تبرع': 'expense', fully_settled: 'paid', all_paid: 'paid', payment_complete: 'paid', payment_completed: 'paid', balance_cleared: 'paid', zero_balance: 'paid', no_balance_due: 'paid', nothing_due: 'paid', 'تمت_التسويه': 'paid', 'اتسددت': 'paid', 'اتسدد': 'paid', 'خلص_اللي_عليه': 'paid', 'خلصت_اللي_عليها': 'paid', 'مفيش_عليه_حاجه': 'paid', 'مفيش_عليها_حاجه': 'paid', overpaid: 'paid', 'دفع_زياده': 'paid', 'دفعت_زياده': 'paid', awaiting_payment: 'not_paid', pending_payment: 'not_paid', due_now: 'not_paid', will_pay: 'not_paid', promised_to_pay: 'not_paid', 'وعد_يدفع': 'not_paid', 'وعدت_تدفع': 'not_paid', 'لسه_عليه': 'not_paid', 'لسه_عليها': 'not_paid', 'متبقي_عليه': 'not_paid', 'متبقي_عليها': 'not_paid', refunded_to_parent: 'not_paid', partly_settled: 'partial', 'دفع_جزء_من_المبلغ': 'partial', 'دفعت_جزء_من_المبلغ': 'partial', 'سدد_نصها': 'partial', 'سددت_نصها': 'partial', partially_refunded: 'partial', scholarship: 'exempted', 'منحه': 'exempted', 'منحه_كامله': 'exempted', on_the_house: 'exempted', 'ضيافه': 'exempted', courtesy: 'exempted', called_off: 'cancelled', no_lesson: 'cancelled', 'مفيش_حصه': 'cancelled', 'ما_فيش_حصه': 'cancelled', lesson_done: 'completed', wrapped_up: 'completed', 'تمت_الحصه_بنجاح': 'completed', to_be_held: 'scheduled', 'لسه_هتتاخد': 'scheduled', 'لسه_هيتاخد': 'scheduled', came_late: 'late', 'وصلت_متأخره': 'late', 'وصلت_متاخره': 'late', excused_absence: 'absent', 'غياب_مبرر': 'absent', 'من_البيت': 'online', in_the_classroom: 'offline', cashback: 'income', groceries: 'expense', transportation: 'expense', medical: 'expense', education: 'expense', clothing: 'expense', entertainment: 'expense', charity: 'expense', loan_repayment: 'expense', 'زكاه': 'expense', 'صدقه': 'expense', 'بقاله': 'expense', 'أدويه': 'expense', 'ادويه': 'expense', 'ملابس': 'expense', 'ترفيه': 'expense', 'قسط': 'expense', 'مصاريف_مدرسه': 'expense', twice_a_month: 'semimonthly', once_a_week: 'weekly', once_a_month: 'monthly', 'مره_في_الأسبوع': 'weekly', 'مره_في_الاسبوع': 'weekly', 'مره_في_الشهر': 'monthly', einmal_pro_woche: 'weekly', einmal_im_monat: 'monthly', zweimal_im_monat: 'semimonthly', every_quarter: 'quarterly', twice_a_year: 'semiannual', 'مرتين_في_السنه': 'semiannual', 'تم_الدفع_بالكامل': 'paid', beglichen: 'paid', ausgeglichen: 'paid', unpaid_balance: 'not_paid', still_owes: 'not_paid', 'لسه_مدفعش': 'not_paid', noch_offen: 'not_paid', paid_half: 'partial', 'دفع_النصف': 'partial', 'fällt_aus': 'cancelled', faellt_aus: 'cancelled', fertig: 'completed', 'الجايه': 'scheduled', bevorstehend: 'scheduled', arrived_on_time: 'present', 'حضر_في_معاده': 'present', via_zoom: 'online', per_zoom: 'online', 'علي_زووم': 'online', vor_ort: 'offline', alle_zwei_monate: 'every_2_months', semi_monthly: 'semimonthly', once_a_year: 'yearly', einmal_pro_jahr: 'yearly', '4_times_a_month': 'four_times_monthly', four_times_a_month: 'four_times_monthly', 'أربع_مرات_في_الشهر': 'four_times_monthly', 'اربع_مرات_في_الشهر': 'four_times_monthly', interest: 'income', 'فوائد': 'income', dividend: 'income', pension: 'income', 'معاش': 'income', mortgage: 'expense', 'بنزين': 'expense', fuel: 'expense', parking: 'expense', 'صيانه': 'expense', maintenance: 'expense', 'حضانه': 'expense', childcare: 'expense', 'فاتوره': 'expense', bill: 'expense', 'كهربا': 'expense', 'مياه': 'expense', 'غاز': 'expense', 'تم_تحويل_المبلغ': 'paid', 'حول_المبلغ': 'paid', 'المبلغ_وصل': 'paid', 'استلمت_المبلغ': 'paid', cash_received: 'paid', money_received: 'paid', transfer_received: 'paid', 'لم_يتم_السداد': 'not_paid', payment_outstanding: 'not_paid', balance_outstanding: 'not_paid', still_to_pay: 'not_paid', offener_betrag: 'not_paid', noch_zu_zahlen: 'not_paid', 'غير_مسدد_بعد': 'not_paid', 'دفع_جزء_وباقي_جزء': 'partial', partial_payment_made: 'partial', paid_part: 'partial', 'معفي_من_الدفع': 'exempted', 'لا_يوجد_مبلغ_مستحق': 'exempted', no_fee: 'exempted', fee_exempt: 'exempted', 'gebührenfrei': 'exempted', 'الحصه_اتلغت': 'cancelled', lesson_cancelled: 'cancelled', session_cancelled: 'cancelled', wurde_abgesagt: 'cancelled', findet_nicht_statt: 'cancelled', lesson_finished: 'completed', session_completed: 'completed', 'انتهت_الحصه': 'completed', 'الحصه_انتهت': 'completed', lesson_scheduled: 'scheduled', 'الحصه_الجايه': 'scheduled', steht_an: 'scheduled', was_present: 'present', 'كان_حاضر': 'present', 'حضرت_الحصه': 'present', 'تأخرت_عن_الحصه': 'late', late_arrival: 'late', 'kam_zu_spät': 'late', 'كان_غائب': 'absent', 'لم_يحضر_الحصه': 'absent', was_absent: 'absent', nicht_erschienen: 'absent', online_via_zoom: 'online', zoom_lesson: 'online', 'حصه_أونلاين': 'online', per_video: 'online', 'über_zoom': 'online', via_meet: 'online', 'حصه_حضوريه': 'offline', in_person_lesson: 'offline', offline_lesson: 'offline', im_klassenzimmer: 'offline', 'في_المدرسه': 'offline', every_other_day: 'every_2_days', alle_zwei_tage: 'every_2_days', every_two_months: 'every_2_months', '3_times_a_month': 'three_times_monthly', three_times_a_month: 'three_times_monthly', every_half_year: 'semiannual', semi_annually: 'semiannual', alle_zwei_jahre: 'every_2_years', 'كل_سنتين': 'every_2_years', once_every_two_years: 'every_2_years', alle_drei_wochen: 'every_3_weeks', dreimal_pro_woche: 'thrice_weekly', every_six_months: 'every_6_months', 'عائد': 'income', rental_income: 'income', salary_payment: 'income', 'مرتب_شهري': 'income', supermarket: 'expense', 'سوبر_ماركت': 'expense', restaurant: 'expense', 'مطعم': 'expense', coffee: 'expense', 'قهوه': 'expense', taxi: 'expense', 'تاكسي': 'expense', pharmacy: 'expense', 'صيدليه': 'expense', doctor: 'expense', 'دكتور': 'expense', hospital: 'expense', 'مستشفي': 'expense', internet_bill: 'expense', 'اشتراك_إنترنت': 'expense', mobile_recharge: 'expense', 'شحن_موبايل': 'expense', books: 'expense', 'كتب': 'expense', printing: 'expense', 'طباعه': 'expense', car_repair: 'expense', 'تصليح_العربيه': 'expense', rent_payment: 'expense', 'دفع_الإيجار': 'expense', 'هدايا': 'expense', gifts: 'expense', 'تم_دفع_المبلغ': 'paid', 'دفع_المبلغ_كامل': 'paid', paid_the_amount: 'paid', payment_done: 'paid', 'تم_تحويل_الفلوس': 'paid', 'وصل_التحويل': 'paid', 'überwiesen': 'paid', zahlung_erhalten: 'paid', 'المبلغ_لم_يصل': 'not_paid', 'لسه_ما_وصلش': 'not_paid', not_received_yet: 'not_paid', zahlung_ausstehend: 'not_paid', rechnung_offen: 'not_paid', 'دفع_جزء_من_الفلوس': 'partial', 'جزء_اتدفع': 'partial', half_payment: 'partial', teilbetrag_bezahlt: 'partial', 'من_غير_ما_يدفع': 'exempted', kostenfrei: 'exempted', 'ohne_gebühr': 'exempted', fee_free: 'exempted', 'تم_إلغاء_الحصه': 'cancelled', lesson_was_cancelled: 'cancelled', 'stunde_fällt_aus': 'cancelled', 'الحصه_تمت': 'completed', lesson_over: 'completed', stunde_beendet: 'completed', 'الحصه_القادمه': 'scheduled', upcoming_lesson: 'scheduled', 'nächste_stunde': 'scheduled', 'حضر_في_الوقت': 'present', was_there: 'present', war_da: 'present', 'جاء_متأخر': 'late', 'verspätet_gekommen': 'late', 'ما_حضرش_الحصه': 'absent', did_not_attend: 'absent', nicht_da: 'absent', fehlte: 'absent', 'عن_طريق_الإنترنت': 'online', via_internet: 'online', online_lesson: 'online', im_online_unterricht: 'online', face_to_face_lesson: 'offline', 'حضور_في_المدرسه': 'offline', every_ten_days: 'every_10_days', alle_zehn_tage: 'every_10_days', 'كل_عشره_أيام': 'every_10_days', 'كل_عشره_ايام': 'every_10_days', 'alle_fünf_wochen': 'every_5_weeks', once_every_three_months: 'every_3_months', 'كل_ثلاثه_شهور': 'every_3_months', four_times_a_week: 'four_times_weekly', 'أربع_مرات_أسبوعيا': 'four_times_weekly', 'اربع_مرات_اسبوعيا': 'four_times_weekly', viermal_pro_woche: 'four_times_weekly', every_eighteen_months: 'every_18_months', alle_sechs_monate: 'every_6_months', freelance_income: 'income', 'دخل_إضافي': 'income', 'بيع': 'income', sales: 'income', bus_fare: 'expense', haircut: 'expense', 'حلاقه': 'expense', gym: 'expense', 'جيم': 'expense', petrol: 'expense', school_fees: 'expense', 'مصاريف_المدرسه': 'expense', water_bill: 'expense', 'فاتوره_المياه': 'expense', electricity: 'expense', 'سدد_المبلغ_بالكامل': 'paid', 'خلص_الحساب': 'paid', 'حسابه_خالص': 'paid', paid_the_full_amount: 'paid', fully_paid_up: 'paid', alles_bezahlt: 'paid', betrag_beglichen: 'paid', 'الفلوس_وصلت': 'paid', 'استلمت_الفلوس': 'paid', 'سدد_اللي_عليه': 'paid', 'دفع_اللي_عليه_كله': 'paid', 'ما_عليهوش_حاجه': 'paid', 'رصيده_صفر': 'paid', 'تمت_المحاسبه': 'paid', 'لسه_عليه_فلوس': 'not_paid', 'لسه_مديون': 'not_paid', 'في_ذمته': 'not_paid', outstanding_amount: 'not_paid', betrag_offen: 'not_paid', 'لم_يسدد_بعد': 'not_paid', 'ما_دفعش_لسه': 'not_paid', 'الفلوس_ما_وصلتش': 'not_paid', 'التحويل_ما_وصلش': 'not_paid', waiting_for_payment: 'not_paid', 'في_انتظار_التحويل': 'not_paid', 'سدد_نصف_المبلغ': 'partial', paid_half_the_amount: 'partial', paid_partly: 'partial', 'جزء_من_المبلغ_اتدفع': 'partial', 'دفع_العربون': 'advance_payment', deposit_paid: 'advance_payment', anzahlung_geleistet: 'advance_payment', 'مجاني_تماما': 'exempted', completely_free: 'exempted', lesson_cancelled_today: 'cancelled', stunde_abgesagt: 'cancelled', 'اتأجلت_الحصه': 'scheduled', 'تأجيل_الحصه': 'scheduled', lesson_postponed: 'scheduled', 'الحصه_اتأجلت_لبكره': 'scheduled', stunde_vorbei: 'completed', 'حصه_مجدوله': 'scheduled', 'معاد_الحصه_الجايه': 'scheduled', lesson_booked: 'scheduled', terminiert: 'scheduled', gebucht: 'scheduled', 'حصه_محجوزه': 'scheduled', present_today: 'present', 'تأخر_عن_الحصه': 'late', 'zu_spät': 'late', 'غاب_عن_الحصه': 'absent', absent_today: 'absent', 'مش_موجود': 'absent', remote_lesson: 'online', virtuell: 'online', 'علي_زوم': 'online', semiannually: 'semiannual', twice_yearly: 'semiannual', annually: 'yearly', 'ثلاث_مرات_شهريا': 'three_times_monthly', 'ثلاث_مرات_في_الشهر': 'three_times_monthly', dreimal_im_monat: 'three_times_monthly', rent_income: 'income', 'إيجار_وارد': 'income', 'ايجار_وارد': 'income', refund_received: 'income', 'هديه_وارده': 'income', transport: 'expense', uber: 'expense', 'أوبر': 'expense', medicine: 'expense', 'دواء': 'expense', 'طبيب': 'expense', clothes: 'expense', shoes: 'expense', 'حذاء': 'expense', 'فاتوره_النت': 'expense', phone_bill: 'expense', 'فاتوره_الموبايل': 'expense', stationery: 'expense', 'أدوات_مكتبيه': 'expense', zakat: 'expense', 'سداد_قرض': 'expense', tuition: 'expense', 'مصروفات_دراسيه': 'expense', 'خلصت_حسابها': 'paid', 'حسابها_خلص': 'paid', 'خلص_حسابه': 'paid', paid_in_full_today: 'paid', rechnung_bezahlt: 'paid', 'تم_إرسال_المبلغ': 'paid', 'وصلني_التحويل': 'paid', 'سددت_حسابها': 'paid', 'لسه_ما_سددش': 'not_paid', 'لسه_ما_سددتش': 'not_paid', 'مبلغ_مستحق': 'not_paid', 'الدفع_لم_يصل': 'not_paid', 'دفع_نص': 'partial', 'سددت_نص': 'partial', paid_a_portion: 'partial', 'الحصه_فاتت': 'completed', 'حاضر_النهارده': 'present', 'حاضره_النهارده': 'present', nicht_anwesend: 'absent', online_class: 'online', 'وجه_لوجه': 'offline', 'أسبوع_وأسبوع_لا': 'biweekly', 'كل_أسبوعين_مره': 'biweekly', zweimal_wöchentlich: 'twice_weekly', '٣_مرات_أسبوعيا': 'thrice_weekly', dreimal_wöchentlich: 'thrice_weekly', 'كل_ست_شهور': 'semiannual', 'راتب_وارد': 'income', gehalt: 'income', 'prämie': 'income', 'فوايد_بنك': 'income', zinsen: 'income', lebensmittel: 'expense', electricity_bill: 'expense', 'فاتوره_الكهربا': 'expense', stromrechnung: 'expense', 'فاتوره_الميه': 'expense', wasserrechnung: 'expense', miete: 'expense', benzin: 'expense', doctor_visit: 'expense', arzt: 'expense', apotheke: 'expense', schulgeld: 'expense', tax: 'expense', 'ضرايب': 'expense', steuer: 'expense', versicherung: 'expense', spende: 'expense', repair: 'expense', 'تصليح': 'expense', reparatur: 'expense', friseur: 'expense', 'حولت_الفلوس': 'paid', 'دفعت_كله': 'paid', 'خلاص_دفعت': 'paid', bezahlt_worden: 'paid', geld_erhalten: 'paid', all_paid_up: 'paid', 'أنهت_الدفع': 'paid', 'انهت_الدفع': 'paid', 'لسه_مديونه': 'not_paid', 'عليها_فلوس': 'not_paid', 'المبلغ_لسه_ما_وصلش': 'not_paid', 'ما_وصلش_الدفع': 'not_paid', 'لسه_عليها_حساب': 'not_paid', 'لم_يتم_الدفع_بعد': 'not_paid', 'دفعت_شويه': 'partial', 'جزء_من_المبلغ': 'partial', paid_some: 'partial', 'كانت_موجوده_النهارده': 'present', anwesend_gewesen: 'present', 'ما_جاتش': 'absent', 'غابت_النهارده': 'absent', 'präsenzunterricht': 'offline', stunde_gehalten: 'completed', 'يوم_ويوم_لا': 'every_2_days', jeden_zweiten_tag: 'every_2_days', every_two_days: 'every_2_days', 'كل_تلات_أيام': 'every_3_days', 'كل_تلات_ايام': 'every_3_days', 'نص_سنوي': 'semiannual', provision: 'income', gewinn: 'income', mieteinnahme: 'income', verkauf: 'income', geschenk: 'income', fahrtkosten: 'expense', 'أكل': 'expense', essen: 'expense', kleidung: 'expense', 'موبايل': 'expense', handy: 'expense', 'bücher': 'expense', abo: 'expense', fitnessstudio: 'expense', 'zahlung_eingegangen': 'paid', 'betrag_erhalten': 'paid', 'paid_completely': 'paid', 'vollständig_bezahlt': 'paid', 'اتحصل_المبلغ': 'paid', 'حولت_المبلغ_كامل': 'paid', 'دفعت_الحساب_كله': 'paid', 'لسه_ما_دفعتش': 'not_paid', 'ما_سددتش': 'not_paid', 'لم_تسدد_بعد': 'not_paid', 'offene_rechnung': 'not_paid', 'owes_money': 'not_paid', 'الدفع_متأخر': 'not_paid', 'لسه_الحساب_مفتوح': 'not_paid', 'دفعت_جزء': 'partial', 'سددت_جزء': 'partial', 'partial_payment': 'partial', 'سداد_جزئي': 'partial', 'دفعت_شويه_من_الحساب': 'partial', 'جات_النهارده': 'present', 'كانت_حاضره': 'present', 'war_anwesend': 'present', 'attended_today': 'present', 'showed_up': 'present', 'غايبه_النهارده': 'absent', 'مش_موجوده_النهارده': 'absent', 'war_nicht_da': 'absent', 'failed_to_attend': 'absent', 'fernunterricht': 'online', 'online_unterricht': 'online', 'في_المركز': 'offline', 'stunde_stattgefunden': 'completed', 'unterricht_gehalten': 'completed', 'lesson_held': 'completed', 'الحصه_اتعملت': 'completed', 'تم_عقد_الحصه': 'completed', 'lesson_called_off': 'cancelled', 'كل_أربع_أيام': 'every_4_days', 'كل_اربع_ايام': 'every_4_days', 'alle_drei_tage': 'every_3_days', 'every_three_days': 'every_3_days', 'كل_خمس_أيام': 'every_5_days', 'كل_خمس_ايام': 'every_5_days', 'alle_fünf_tage': 'every_5_days', 'every_five_days': 'every_5_days', 'zweimal_pro_woche': 'twice_weekly', 'كل_تلات_شهور': 'quarterly', 'كل_نص_شهر': 'semimonthly', 'zuschuss': 'income', 'دعم': 'income', 'rückerstattung': 'income', 'dividende': 'income', 'أرباح_أسهم': 'income', 'nebeneinkommen': 'income', 'honorar': 'income', 'أتعاب': 'income', 'fahrkarte': 'expense', 'kaffee': 'expense', 'gasrechnung': 'expense', 'فاتوره_الغاز': 'expense', 'wartung': 'expense', 'büromaterial': 'expense', 'druckkosten': 'expense', 'werbung': 'expense', 'إعلانات': 'expense', 'تسويق': 'expense', 'marketing': 'expense', 'وقود': 'expense', 'reise': 'expense', 'فندق': 'expense', 'hotel': 'expense', 'betrag_überwiesen': 'paid', 'amount_received': 'paid', 'سددت_الحساب': 'paid', 'حسابها_اتسدد': 'paid', 'money_transferred': 'paid', 'الفلوس_اتحولت': 'paid', 'ausstehende_zahlung': 'not_paid', 'الفاتوره_مفتوحه': 'not_paid', 'لسه_الفاتوره_مفتوحه': 'not_paid', 'offener_posten': 'not_paid', 'balance_still_owed': 'not_paid', 'دفعت_نص_الحساب': 'partial', 'سددت_نصف_الحساب': 'partial', 'half_of_it_paid': 'partial', 'دفعت_ربع_المبلغ': 'partial', 'حضرت_النهارده': 'present', 'وصلت_الحصه': 'present', 'sie_war_da': 'present', 'she_attended': 'present', 'ما_جاتش_النهارده': 'absent', 'did_not_show_up': 'absent', 'هي_ما_جاتش': 'absent', 'zoom_unterricht': 'online', 'video_lesson': 'online', 'حصه_فيديو': 'online', 'عن_طريق_النت': 'online', 'الدرس_خلص': 'completed', 'stunde_ausgefallen': 'cancelled', 'free_lesson': 'exempted', 'حصه_مجانيه': 'exempted', 'معفيه_من_الدفع': 'exempted', 'كل_ست_أيام': 'every_6_days', 'كل_ست_ايام': 'every_6_days', 'alle_sechs_tage': 'every_6_days', 'every_six_days': 'every_6_days', 'كل_عشر_أيام': 'every_10_days', 'كل_عشر_ايام': 'every_10_days', 'كل_أربع_شهور': 'every_4_months', 'كل_اربع_شهور': 'every_4_months', 'alle_vier_monate': 'every_4_months', 'every_four_months': 'every_4_months', 'كل_خمس_شهور': 'every_5_months', 'alle_fünf_monate': 'every_5_months', 'every_five_months': 'every_5_months', 'راتب_شهري': 'income', 'gehaltseingang': 'income', 'دخل_شهري': 'income', 'schulmaterial': 'expense', 'أدوات_مدرسيه': 'expense', 'ضريبه': 'expense', 'رسوم_بنكيه': 'expense', 'bankgebühren': 'expense', 'medikamente': 'expense', 'إيجار_شقه': 'expense', 'geschenke': 'expense', 'مصاريف_بيت': 'expense', 'supermarkt': 'expense', 'versicherungsbeitrag': 'expense', 'اشتراك_شهري': 'expense' , payment_cleared: 'paid', 'تم_استلام_الدفع': 'paid', 'überweisung_erhalten': 'paid', cash_handed_over: 'paid', 'betrag_fällig': 'not_paid', 'المبلغ_مستحق': 'not_paid', 'لسه_عليهم_فلوس': 'not_paid', 'دفعت_تلت_المبلغ': 'partial', a_third_paid: 'partial', ein_drittel_bezahlt: 'partial', 'دفعت_معظم_المبلغ': 'partial', 'هي_موجوده': 'present', she_showed_up: 'present', 'حاضره_معانا': 'present', 'هي_غايبه': 'absent', she_was_away: 'absent', fehlte_heute: 'absent', 'حصه_جوجل_ميت': 'online', teams_unterricht: 'online', 'الدرس_اتعمل': 'completed', 'الدرس_اتلغي': 'cancelled', kostenlose_stunde: 'exempted', no_charge_lesson: 'exempted', 'كل_سبع_أيام': 'every_7_days', 'كل_سبع_ايام': 'every_7_days', every_seven_days: 'every_7_days', alle_sieben_tage: 'every_7_days', 'كل_تمن_أيام': 'every_8_days', 'كل_تمن_ايام': 'every_8_days', every_eight_days: 'every_8_days', alle_acht_tage: 'every_8_days', 'كل_سبع_شهور': 'every_7_months', every_seven_months: 'every_7_months', alle_sieben_monate: 'every_7_months', 'كل_تمن_شهور': 'every_8_months', every_eight_months: 'every_8_months', alle_acht_monate: 'every_8_months', bonus_payment: 'income', 'مكافأه_شهريه': 'income', 'كورسات': 'expense', weiterbildung: 'expense', 'أكل_وشرب': 'expense', geld_eingegangen: 'paid', rechnung_beglichen: 'paid', 'دفعت_كاش_النهارده': 'paid', paid_via_instapay: 'paid', 'حولت_انستاباي': 'paid', 'الرصيد_لسه_مفتوح': 'not_paid', 'في_ذمتها_مبلغ': 'not_paid', 'في_ذمته_مبلغ': 'not_paid', 'دفعت_جزء_بسيط': 'partial', small_part_paid: 'partial', einen_teil_bezahlt: 'partial', joined_the_lesson: 'present', 'ما_وصلتش': 'absent', did_not_show: 'absent', skype_lesson: 'online', 'حصه_فيس_تايم': 'online', 'مفيش_حصه_النهارده': 'cancelled', 'حصه_تجريبيه_مجانيه': 'exempted', trial_lesson_free: 'exempted', schnupperstunde_kostenlos: 'exempted', 'كل_تسع_أيام': 'every_9_days', 'كل_تسع_ايام': 'every_9_days', every_nine_days: 'every_9_days', alle_neun_tage: 'every_9_days', 'كل_تسع_شهور': 'every_9_months', every_nine_months: 'every_9_months', alle_neun_monate: 'every_9_months', 'كل_عشر_شهور': 'every_10_months', every_ten_months: 'every_10_months', alle_zehn_monate: 'every_10_months', 'فوايد': 'income', bank_interest: 'income', 'اشتراك_نت': 'expense', internet_subscription: 'expense', handyvertrag: 'expense', 'اشتراك_موبايل': 'expense' /* R53 paid/owing/att/platform/freq/finance-cat */ /* R52 paid/owing/att/platform/freq/finance-cat */ /* R51 paid/owing/att/platform/freq/finance-cat */ /* R50 paid/owing/att/platform/freq/finance-cat */ /* R49 paid/owing/att/platform/freq/finance-cat */ /* R48 paid/owing/att/platform/freq/finance-cat */ /* R47 settled/owing/postponed/att/platform/freq/finance-cat */ /* R46 paid-in-full/owing/att/platform/freq/finance-cat */ /* R45 transfer-received/owing/exempt/cancelled/att/platform/freq/finance-cat */ /* R44 beglichen/owes/fällt-aus/zoom/freq/finance-cat */ /* R43 settled/owing/scholarship/called-off/freq/finance-cat */ /* R42 cancelled-by/refund/on-hold/freq/finance-cat */ /* R41 postponed/held/en-de-pay/att/platform/finance/freq */ /* R40 german/definite/plural/received/finance/freq */ /* R39 folded keys */ /* R39 phrases/folding */ /* R38b verb forms */ }; // R38 settled/free/excused/online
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
export const groupProfileRecordedPrice = (v: unknown): number => {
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
const chrono26 = (a: any, b: any): number => {
  const ka = `${normalizeDateToISO(text26(a?.date)) || text26(a?.date)}T${normalizeTime(text26(a?.time)) || '00:00'}`;
  const kb = `${normalizeDateToISO(text26(b?.date)) || text26(b?.date)}T${normalizeTime(text26(b?.time)) || '00:00'}`;
  return ka.localeCompare(kb) || trimId26(a?.id).localeCompare(trimId26(b?.id));
};

export function selectGroupProfileMembers(students: any[], groupId: unknown): any[] {
  // Two-groups: extra membership counts as membership.
  return dedupe26((students || []).filter(s =>
    isLive26(s) && studentBelongsToGroup(s, groupId)));
}

export function selectAvailableExistingStudents(students: any[], groupId: unknown): any[] {
  return dedupe26((students || []).filter(s =>
    isLive26(s) && !studentBelongsToGroup(s, groupId)));
}

export function groupHasLiveStudentNamed(students: any[], groupId: unknown, name: unknown): boolean {
  const want = normTok26(name);
  return Boolean(want) && selectGroupProfileMembers(students, groupId)
    .some(s => normTok26(s.name) === want);
}

export function selectGroupProfileLessons(lessons: any[], groupId: unknown): any[] {
  // CrossB: members' PRIVATE lessons carry the groupId — their
  // recordings must never list/share as group recordings.
  return dedupe26((lessons || []).filter(l =>
    isLive26(l) && trimId26(l.groupId) === trimId26(groupId)
    && !trimId26(l.studentId) && normTok26(l.status) !== 'cancelled'))
    .sort((a, b) => chrono26(b, a));
}

export function selectGroupUpcomingLessons(lessons: any[], groupId: unknown): any[] {
  return dedupe26((lessons || []).filter(l =>
    isLive26(l) && trimId26(l.groupId) === trimId26(groupId)
    && !trimId26(l.studentId) && normTok26(l.status) === 'scheduled'))
    .sort(chrono26);
}

export const isGroupProfileArchivedOrDeleted = (group: any): boolean => isGone26(group);
export const isGroupProfileOnline = (group: any): boolean =>
  normTok26(group?.type) === 'online' || normTok26(group?.mode) === 'online';

export function computeGroupProfileRecordsSummary(
  lessons: any[], payments: any[], groupId: unknown, studentsCount: number,
) {
  const gid = trimId26(groupId);
  const liveLessons = dedupe26((lessons || []).filter(l =>
    isLive26(l) && trimId26(l.groupId) === gid));
  return {
    studentsCount,
    lessonsCount: liveLessons.length,
    paymentsCount: dedupe26((payments || []).filter(p =>
      isLive26(p) && trimId26(p.groupId) === gid)).length,
    attendanceCount: liveLessons.filter(l => text26(l.report?.attendanceStatus)).length,
  };
}

interface GroupProfileModalProps {
  group: Group;
  onClose: () => void;
  initialTab?: 'details' | 'recordings';
}

export const GroupProfileModal: React.FC<GroupProfileModalProps> = ({ group, onClose, initialTab = 'details' }) => {
  const { 
    updateGroup, updateLesson, deleteGroup, archiveGroup, generateGroupScheduleLessons, 
    groups, students, addStudent, updateStudent, moveStudent, lessons, getFullLessonsSnapshot, setLessonSessionNumberAnchor, payments, language, t, _t 
  } = useApp();

  const [activeTab, setActiveTab] = useState<'details' | 'recordings'>(initialTab);
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
  const [isConfirmingCascade, setIsConfirmingCascade] = useState(false);
  const [showReminderModal, setShowReminderModal] = useState(false);
  const [copiedLessonId, setCopiedLessonId] = useState<string | null>(null);
  const [editingLessonRecordingId, setEditingLessonRecordingId] = useState<string | null>(null);
  const [tempRec1, setTempRec1] = useState('');
  const [tempRec2, setTempRec2] = useState('');

  // Add Student to Group State
  const [showAddStudentSection, setShowAddStudentSection] = useState(false);
  const [addStudentSubTab, setAddStudentSubTab] = useState<'new' | 'existing'>('new');
  const [newStudentName, setNewStudentName] = useState('');
  const [newStudentPhone, setNewStudentPhone] = useState('');
  const [newStudentCertName, setNewStudentCertName] = useState('');
  const [newStudentGender, setNewStudentGender] = useState<'male' | 'female'>('male');
  const [newStudentRecurrence, setNewStudentRecurrence] = useState<ScheduleRecurrence>(group.scheduleRecurrence || 'weekly');
  const [hasManualGender, setHasManualGender] = useState(false);
  const [showFullAddStudentModal, setShowFullAddStudentModal] = useState(false);
  const [existingStudentSearch, setExistingStudentSearch] = useState('');
  const [isSubmittingStudent, setIsSubmittingStudent] = useState(false);
  // Pass9 P3-5: sequenced toast + persistent live region.
  const { toastMsg: studentActionSuccess, showToast: showStudentActionSuccess } = useLocalToast(3000);
  const [selectedStudentForProfile, setSelectedStudentForProfile] = useState<Student | null>(null);

  // Lock body scroll while modal is active and handle Escape key
  useEffect(() => {
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      // S7-70: while a student profile is stacked on top, Escape belongs
      // to it alone — closing the group too would lose the context.
      // Pass8 P3-1: same visible-modal guard as the student page.
      if (e.key === 'Escape' && !selectedStudentForProfile
        && !escapeBelongsToOverlayOverPage()) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose, selectedStudentForProfile]);

  const groupStudents = selectGroupProfileMembers(students, group.id);
  const fullLessonsForNumbering = getFullLessonsSnapshot();
  const cycleInfo = getGroupCycleInfo(group, fullLessonsForNumbering, language);

  const groupLessons = selectGroupProfileLessons(lessons, group.id);

  const groupLessonsWithRecordings = groupLessons.filter(l => {
    const r1 = text26(l.recordingLink) || text26(l.report?.recordingLink);
    const r2 = text26(l.recordingLink2) || text26(l.report?.recordingLink2);
    return Boolean(r1 || r2);
  });

  const handleCopyLink = async (lesson: Lesson, link: string) => {
    try { await navigator.clipboard.writeText(link); } catch {
      inAppToast(_t('تعذّر النسخ — انسخ الرابط يدوياً.', 'Copy failed — please copy the link manually.', 'Kopieren fehlgeschlagen – bitte Link manuell kopieren.'));
      return;
    }
    setCopiedLessonId(`${lesson.id}_${link}`);
    setTimeout(() => setCopiedLessonId(null), 2000);
  };

  const handleShareRecordingWhatsApp = async (lesson: Lesson) => {
    const r1 = text26(lesson.recordingLink) || text26(lesson.report?.recordingLink);
    const r2 = text26(lesson.recordingLink2) || text26(lesson.report?.recordingLink2);
    
    let msg = _t(
      `🎥 *تسجيل حصة ${group.name}*\n📅 التاريخ: ${lesson.date} (${lesson.time || ''})\n`,
      `🎥 *Lesson Recording for ${group.name}*\n📅 Date: ${lesson.date} (${lesson.time || ''})\n`,
      `🎥 *Lektionsaufnahme für ${group.name}*\n📅 Datum: ${lesson.date} (${lesson.time || ''})\n`
    );
    if (lesson.sessionNumber) {
      msg += _t(`🔢 الحصة رقم: ${lesson.sessionNumber}\n`, `🔢 Session No: ${lesson.sessionNumber}\n`, `🔢 Lektionsnummer: ${lesson.sessionNumber}\n`);
    }
    const topic = text26(lesson.report?.homeworkTitle) || text26(lesson.title);
    if (topic) {
      msg += _t(`📖 موضوع الحصة: ${topic}\n`, `📖 Topic: ${topic}\n`, `📖 Thema: ${topic}\n`);
    }
    msg += `\n`;

    if (r1 && r2) {
      msg += _t(
        `🎥 *تسجيلات الحصة (جزئين):*\n• الجزء الأول: ${r1}\n• الجزء الثاني: ${r2}\n`,
        `🎥 *Lesson Recordings (2 Parts):*\n• Part 1: ${r1}\n• Part 2: ${r2}\n`,
        `🎥 *Lektionsaufnahmen (2 Teile):*\n• Teil 1: ${r1}\n• Teil 2: ${r2}\n`
      );
    } else if (r1) {
      msg += _t(`🎥 *رابط تسجيل الحصة:* ${r1}\n`, `🎥 *Lesson Recording Link:* ${r1}\n`, `🎥 *Aufnahmelink:* ${r1}\n`);
    } else if (r2) {
      msg += _t(`🎥 *رابط تسجيل الحصة:* ${r2}\n`, `🎥 *Lesson Recording Link:* ${r2}\n`, `🎥 *Aufnahmelink:* ${r2}\n`);
    }

    const validGroupLink = group.whatsAppGroupLink ? resolveGroupInviteLink(group.whatsAppGroupLink.trim()) : '';
    if (group.whatsAppGroupLink && !validGroupLink) {
      inAppToast(_t('رابط مجموعة واتساب المحفوظ غير صالح — صحّحه أولاً. لم يُفتح شيء.', 'The saved WhatsApp group link is invalid — fix it first. Nothing was opened.', 'Der gespeicherte WhatsApp-Gruppenlink ist ungültig – bitte zuerst korrigieren. Nichts wurde geöffnet.'));
      return;
    }
    if (validGroupLink) {
      // Review20 #9: open only after the copy succeeds.
      const opened = await copyTextThenOpenWhatsApp(msg, buildWhatsAppGroupUrl(validGroupLink));
      inAppToast(opened
        ? _t('تم نسخ نص التسجيل — الصقه في مجموعة واتساب', 'Recording message copied — paste it into the WhatsApp group', 'Nachricht kopiert — in der WhatsApp-Gruppe einfügen')
        : _t('تعذر نسخ النص — انسخه يدوياً قبل الإرسال. لم يُفتح شيء.', 'Could not copy the message — copy it manually before sending. Nothing was opened.', 'Nachricht konnte nicht kopiert werden. Nichts wurde geöffnet.'));
    } else {
      openWhatsAppUrl(buildWhatsAppUrl('', msg));
    }
  };

  const handleSaveLessonRecording = (lessonId: string) => {
    const lesson = lessons.find(l => l.id === lessonId);
    if (!lesson) return;

    const updatedReport = lesson.report ? {
      ...lesson.report,
      recordingLink: tempRec1.trim() || undefined,
      recordingLink2: tempRec2.trim() || undefined,
    } : undefined;

    updateLesson(lessonId, {
      recordingLink: tempRec1.trim() || undefined,
      recordingLink2: tempRec2.trim() || undefined,
      report: updatedReport
    });

    setEditingLessonRecordingId(null);
    /* confetti removed */
  };

  const isPerLessonGroup = isGroupPerLesson(group);
  const cycleTotalSessions = isPerLessonGroup ? 1 : (groupProfileRecordedPrice(group.sessionCount) > 1 ? Math.floor(groupProfileRecordedPrice(group.sessionCount)) : 4);
  
  // Find upcoming scheduled lessons for this group
  const upcomingScheduledLessons = useMemo(
    () => selectGroupUpcomingLessons(lessons || [], group.id),
    [lessons, group.id]);

  const nearestUpcomingLesson = upcomingScheduledLessons[0];
  // UNIFIED numbering (2026-12-11): the adjuster card shows the STORED number.
  const detectedNextSessionNum = nearestUpcomingLesson
    ? (getLessonSessionNumber(nearestUpcomingLesson, fullLessonsForNumbering, { group }) || 1)
    : (Math.floor(groupProfileRecordedPrice(group.startingSessionNumber)) || 1);

  const [selectedUpcomingCycleNumber, setSelectedUpcomingCycleNumber] = useState<number>(detectedNextSessionNum);
  const { toastMsg: cycleUpdateSuccessMsg, showToast: showCycleUpdateSuccess } = useLocalToast(4000);

  useEffect(() => {
    setSelectedUpcomingCycleNumber(detectedNextSessionNum);
  }, [detectedNextSessionNum]);

  const handleApplyUpcomingCycleNumber = (chosenNum: number) => {
    if (chosenNum < 1 || chosenNum > cycleTotalSessions) return;
    setSelectedUpcomingCycleNumber(chosenNum);

    if (nearestUpcomingLesson) {
      setLessonSessionNumberAnchor(nearestUpcomingLesson, chosenNum, group);
    } else {
      updateGroup(group.id, {
        ...group,
        startingSessionNumber: chosenNum
      });
    }

    showCycleUpdateSuccess(_t(
      `✓ تم حفظ وضبط الحصة القادمة برقم (${chosenNum} من ${cycleTotalSessions}) وتحديث كافة مواعيد المجموعة بنجاح`,
      `✓ Set upcoming session to (${chosenNum}/${cycleTotalSessions}) and updated all group lessons`,
      `✓ Nächste Sitzung auf (${chosenNum}/${cycleTotalSessions}) gesetzt`
    ), 4000);
  };

  // Review21: an archived/deleted group does not exist for enrolment
  // — adding/moving students into it made them vanish from active
  // views, and editing it regenerated future lessons.
  const groupArchivedOrDeleted = isGroupProfileArchivedOrDeleted(group);
  const refuseArchivedGroup = (): boolean => {
    if (!groupArchivedOrDeleted) return false;
    inAppToast(_t('المجموعة مؤرشفة — استعدها أولاً قبل تعديلها أو إضافة طلاب.', 'Group is archived — restore it first before editing or adding students.', 'Gruppe ist archiviert — zuerst wiederherstellen.'));
    return true;
  };

  const handleAddNewStudentToGroup = (e: React.FormEvent) => {
    e.preventDefault();
    if (refuseArchivedGroup()) return;
    if (isSubmittingStudent) return; // Pass12 P3-6
    if (!newStudentName.trim()) return;
    if (!newStudentPhone.trim()) {
      inAppToast(_t('رقم هاتف أو واتساب ولي الأمر مطلوب!', 'Parent phone number is required!', 'Telefonnummer der Eltern ist erforderlich!'));
      return;
    }

    const trimmedName = newStudentName.trim();
    if (groupHasLiveStudentNamed(students, group.id, trimmedName)) { // S8-80 + Review21 archived never blocks
      inAppToast(_t(
        'يوجد طالب بنفس الاسم بالفعل! لا يمكن إضافة اسم مكرر.',
        'A student with the same name already exists! Duplicate names are blocked.',
        'Ein Schüler mit demselben Namen existiert bereits!'
      ));
      return;
    }

    const rawPhone = newStudentPhone.trim();
    const phoneIsUser = isWhatsAppUsername(rawPhone);
    if (phoneIsUser ? !cleanWhatsAppUsername(rawPhone) : !isPlausiblePhoneNumber(rawPhone)) {
      inAppToast(_t('رقم هاتف ولي الأمر غير صالح — اكتب رقم موبايل صحيح أو يوزر نيم.', 'Parent phone is invalid.', 'Ungültige Telefonnummer.'));
      return;
    }
    setIsSubmittingStudent(true);
    try {
      const trimmedPhone = phoneIsUser ? `@${cleanWhatsAppUsername(rawPhone)}` : normalizeEgyptianPhone(rawPhone);
      // Review21: a manual gender choice wins over the name guess.
      const detectedGender = hasManualGender ? newStudentGender : (isLikelyFemaleStudent(trimmedName) ? 'female' : newStudentGender);
      const finalCertName = newStudentCertName.trim() || transliterateArabicNameToEnglish(trimmedName);

      addStudent({
        name: trimmedName,
        certificateName: finalCertName,
        parentPhone: trimmedPhone,
        parentUsername: phoneIsUser ? cleanWhatsAppUsername(rawPhone) : undefined,
        parentContactType: phoneIsUser ? 'username' : 'phone',
        parentName: '',
        studentPhone: '',
        gender: detectedGender,
        groupId: group.id,
        grade: group.grade || 'Grade 9',
        scheduleRecurrence: newStudentRecurrence,
        notes: '',
        status: 'active'
      });

      setNewStudentName('');
      setNewStudentPhone('');
      setNewStudentCertName('');
      setShowAddStudentSection(false);
      showStudentActionSuccess(_t(`تمت إضافة الطالب ${trimmedName} بنجاح إلى المجموعة وبيانات البرنامج!`, `Student ${trimmedName} added successfully!`, `Schüler ${trimmedName} erfolgreich hinzugefügt!`), 3500);
      /* confetti removed */
    } catch (err) {
      console.error(err);
    } finally {
      setIsSubmittingStudent(false);
    }
  };

  const handleAddExistingStudentToGroup = (studentId: string) => {
    if (refuseArchivedGroup()) return;
    const student = students.find(s => trimId26(s.id) === trimId26(studentId) && isLive26(s));
    if (!student) return;

    // Two-groups (2026-12-22): a student whose primary group is
    // elsewhere is ADDED here as an extra group — adding must not
    // steal them from their first group. Ungrouped students move
    // (this becomes their primary). P2-3 duplicate guard runs inside
    // updateStudent/moveStudent; only toast on real success.
    if (trimId26(student.groupId) && trimId26(student.groupId) !== trimId26(group.id)) {
      const ok = updateStudent(studentId, {
        extraGroupIds: normalizeExtraGroupIds([...(student.extraGroupIds || []), group.id], student.groupId),
      });
      if (!ok) return;
    } else if (!moveStudent(studentId, group.id)) return; // S8-77
    showStudentActionSuccess(_t(`تم ضم الطالب ${student.name} إلى المجموعة!`, `Student ${student.name} assigned to group!`, `Schüler ${student.name} zugewiesen!`), 3000);
    /* confetti removed */
  };

  const handleRemoveStudentFromGroup = async (studentId: string, studentName: string) => {
    if (refuseArchivedGroup()) return;
    if (await inAppConfirm(_t(
      `هل أنت متأكد من إزالة ${studentName} من هذه المجموعة؟\n(سيبقى الطالب محفوظاً في بيانات البرنامج، ولو عنده مجموعة تانية هيفضل فيها)`,
      `Are you sure you want to remove ${studentName} from this group? (Student will remain in the app as unassigned)`,
      `Möchten Sie ${studentName} aus dieser Gruppe entfernen?`
    ))) {
      // Two-groups: removing from an EXTRA group only drops that
      // membership; removing the PRIMARY promotes the first extra
      // group to primary so the student keeps their other group.
      const member = students.find(s => trimId26(s.id) === trimId26(studentId));
      const extras = normalizeExtraGroupIds(member?.extraGroupIds, member?.groupId);
      if (member && trimId26(member.groupId) !== trimId26(group.id)) {
        if (!updateStudent(studentId, { extraGroupIds: extras.filter(id => trimId26(id) !== trimId26(group.id)) })) return;
      } else if (member && extras.length) {
        if (!moveStudent(studentId, extras[0])) return;
        updateStudent(studentId, { extraGroupIds: extras.slice(1) });
      } else if (!moveStudent(studentId, '')) return; // S8-77/S8-78; refusal toasted by context
      showStudentActionSuccess(_t(`تمت إزالة ${studentName} من المجموعة.`, `${studentName} removed from group.`, `${studentName} entfernt.`), 2500);
    }
  };

  const availableExistingStudents = selectAvailableExistingStudents(students, group.id);
  const filteredExistingStudents = availableExistingStudents.filter(s => {
    if (!existingStudentSearch.trim()) return true;
    const query = normalizeSearchText(existingStudentSearch);
    return normalizeSearchText(s.name).includes(query) || (s.parentPhone || '').replace(/\D/g, '').includes(query.replace(/\D/g, '') || query);
  });

  const handleSubmit = (data: GroupFormData) => {
    if (refuseArchivedGroup()) return; // Review21: no lesson regeneration for archived groups
    const isPerLesson = data.paymentCycle === 'per_lesson' || data.paymentModel === 'per_session';
    const effectiveSessionCount = isPerLesson ? 1 : Math.max(2, Number(data.sessionCount) || 4);
    const pricePerSession = Number(data.pricePerSession) || 0;
    const calcMonthlyPrice = isPerLesson 
      ? pricePerSession 
      : Number(data.monthlyPackagePrice);

    const schedules = data.scheduleDays.map(day => ({
      day,
      time: data.dayTimes[day] || data.scheduleTime || '17:00'
    }));

    const updatedGroupData: Group = {
      ...group,
      name: data.name,
      grade: data.grade,
      type: data.type,
      paymentCycle: isPerLesson ? 'per_lesson' : 'monthly',
      paymentModel: isPerLesson ? 'per_session' : 'package',
      monthlyPackagePrice: calcMonthlyPrice,
      pricePerSession: isPerLesson ? pricePerSession : undefined,
      sessionCount: effectiveSessionCount,
      startingSessionNumber: isPerLesson ? 1 : Math.max(1, Number(data.startingSessionNumber) || 1),
      defaultFinanceAccountId: data.defaultFinanceAccountId,
      scheduleRecurrence: data.scheduleRecurrence || 'weekly',
      scheduleDays: data.scheduleDays,
      scheduleTime: data.scheduleTime,
      scheduleDayTimes: data.dayTimes,
      schedules,
      zoomLink: data.type === 'online' ? data.zoomLink : undefined,
      meetLink: data.type === 'online' ? data.meetLink : undefined,
      onlinePlatform: data.type === 'online' ? data.onlinePlatform : undefined,
      address: data.type === 'offline' ? data.address : undefined,
      color: data.color,
      lessonDurationMinutes: Number(data.lessonDurationMinutes),
      whatsAppGroupLink: resolveGroupInviteLink(data.whatsAppGroupLink)
    };

    updateGroup(group.id, updatedGroupData);
    if (data.scheduleDays && data.scheduleDays.length > 0) {
      generateGroupScheduleLessons(group.id, data.scheduleDays, data.scheduleTime, 4, data.dayTimes, updatedGroupData);
    }

    /* confetti removed */
    onClose();
  };

  return (
    <DrillInPageShell
      pageId="group-profile"
      title={_t('ملف المجموعة', 'Group Profile', 'Gruppenprofil')}
      onBack={onClose}
      backLabel={_t('رجوع', 'Back', 'Zurück')}
      width="wide"
      flushBottom
    >
      <div
        onTouchStart={(e) => e.stopPropagation()}
        onTouchMove={(e) => e.stopPropagation()}
        onTouchEnd={(e) => e.stopPropagation()}
        className="bg-surface w-full flex-1 min-h-0 overflow-hidden flex flex-col overscroll-contain"
      >
        <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">{cycleUpdateSuccessMsg ?? ''}</div>
        <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">{studentActionSuccess ?? ''}</div>
        
        {/* Chic Modern Header (No harsh blue bar!) */}
        <div className="bg-surface dark:bg-slate-900 border-b border-surface-border px-3.5 pt-2 pb-3 sm:px-5 sm:pt-3 sm:pb-3.5 shrink-0 space-y-2.5">
          {/* Top Identity Row */}
          <div className="flex items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
              {/* Group Avatar / Badge */}
              <div 
                className="w-10 h-10 sm:w-11 sm:h-11 rounded-2xl flex items-center justify-center shrink-0 border shadow-2xs transition-transform"
                style={{
                  backgroundColor: group.color ? `${group.color}15` : 'rgba(59, 130, 246, 0.1)',
                  borderColor: group.color ? `${group.color}35` : 'rgba(59, 130, 246, 0.25)',
                  color: group.color || '#2563eb'
                }}
              >
                <Users className="w-5 h-5" />
              </div>

              {/* Title & Group Category */}
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h2 dir="auto" title={group.name} className="text-sm sm:text-base font-black text-text-main line-clamp-2 break-words text-start tracking-tight min-w-0">
                    {group.name}
                  </h2>
                  <span className="text-[9.5px] sm:text-[10px] font-bold px-1.5 py-0.5 rounded-md bg-primary-soft text-primary border border-primary-border/60 shrink-0">
                    {_t('مجموعة', 'Group', 'Gruppe')}
                  </span>
                </div>
                <p className="text-[11px] text-text-muted font-medium truncate mt-0.5 flex items-center gap-1.5">
                  <span>{group.grade || _t('بدون مرحلة', 'No Grade', 'Keine Stufe')}</span>
                  <span>•</span>
                  <span>{isGroupProfileOnline(group) ? _t('أونلاين (Zoom / Meet)', 'Online', 'Online') : _t('حضوري', 'In-Person', 'Präsenz')}</span>
                </p>
              </div>
            </div>

            {/* Actions: WhatsApp shortcut if link exists + Elegant Close */}
            <div className="flex items-center gap-1 shrink-0">
              {resolveGroupInviteLink(group.whatsAppGroupLink) && (
                <a
                  href={buildWhatsAppGroupUrl(group.whatsAppGroupLink)}
                  target={whatsAppLinkTarget(buildWhatsAppGroupUrl(group.whatsAppGroupLink))}
                  rel="noopener noreferrer"
                  className="min-h-[44px] min-w-[44px] p-1.5 sm:p-2 rounded-xl text-primary bg-primary-soft hover:bg-primary-soft/80 border border-primary-border/40 transition-all flex items-center gap-1 text-[11px] font-bold"
                  title={_t('فتح جروب واتساب للمجموعة', 'Open WhatsApp Group', 'WhatsApp-Gruppe öffnen')}
                >
                  <MessageCircle className="w-4 h-4" />
                  <span className="hidden sm:inline">{_t('جروب واتساب', 'WhatsApp', 'WhatsApp')}</span>
                </a>
              )}
            </div>
          </div>

          {/* Details Bar: Clean Unboxed Metadata */}
          <div className="flex items-center gap-2 flex-wrap pt-0.5 text-xs font-bold text-text-muted">
            {/* Students enrolled */}
            <span className="inline-flex items-center gap-1">
              <Users className="w-3.5 h-3.5 text-primary shrink-0" />
              <span>{groupStudents.length} {_t('طلاب مسجلين', 'Students', 'Schüler')}</span>
            </span>

            {/* Grade level */}
            {group.grade && (
              <>
                <span className="text-text-muted/40">•</span>
                <span className="inline-flex items-center gap-1">
                  <GraduationCap className="w-3.5 h-3.5 text-primary shrink-0" />
                  <span>{group.grade}</span>
                </span>
              </>
            )}

            {/* Lesson Type */}
            <span className="text-text-muted/40">•</span>
            <span className="inline-flex items-center gap-1">
              {isGroupProfileOnline(group) ? <Video className="w-3.5 h-3.5 text-primary shrink-0" /> : <MapPin className="w-3.5 h-3.5 text-primary shrink-0" />}
              <span>{isGroupProfileOnline(group) ? _t('أونلاين', 'Online', 'Online') : (group.address || _t('حضوري', 'In-Person', 'Präsenz'))}</span>
            </span>

            {/* Payment Model & Price */}
            <span className="text-text-muted/40">•</span>
            <span className="inline-flex items-center gap-1">
              <CreditCard className="w-3.5 h-3.5 text-primary shrink-0" />
              <span>
                {isPerLessonGroup
                  ? `${groupProfileRecordedPrice(group.pricePerSession) > 0 ? `${groupProfileRecordedPrice(group.pricePerSession)} EGP / ` : ''}${_t('محاسبة بالحصة', 'Per Session', 'Pro Stunde')}`
                  : `${groupProfileRecordedPrice(group.monthlyPackagePrice) > 0 ? `${groupProfileRecordedPrice(group.monthlyPackagePrice)} EGP • ` : ''}${!cycleInfo.isPerLesson ? cycleInfo.label : _t('باقة حصص', 'Package', 'Paket')}`}
              </span>
            </span>

            {/* Schedule & Duration */}
            {(group.scheduleDays?.length > 0 || group.lessonDurationMinutes) && (
              <>
                <span className="text-text-muted/40">•</span>
                <span className="inline-flex items-center gap-1">
                  <Clock className="w-3.5 h-3.5 text-primary shrink-0" />
                  <span>
                    {group.scheduleDays?.length ? `${group.scheduleDays.length} ${_t('أيام/أسبوع', 'days/wk', 'Tage/W.')}` : ''}
                    {group.lessonDurationMinutes ? `${group.scheduleDays?.length ? ' • ' : ''}${group.lessonDurationMinutes} ${_t('دقيقة', 'min', 'Min.')}` : ''}
                  </span>
                </span>
              </>
            )}
          </div>
        </div>

        {/* Navigation Tabs (Details vs Recordings) */}
        <div className="flex items-center border-b border-surface-border bg-surface px-4 pt-2 gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setActiveTab('details')}
            className={`min-h-[44px] pb-2.5 px-3 font-black text-xs border-b-2 transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'details'
                ? 'border-primary text-primary'
                : 'border-transparent text-text-muted hover:text-text-main'
            }`}
          >
            <Users className="w-3.5 h-3.5" />
            <span>{_t('بيانات وإعدادات المجموعة', 'Group Details & Edit', 'Gruppendaten')}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('recordings')}
            className={`min-h-[44px] pb-2.5 px-3 font-black text-xs border-b-2 transition-all cursor-pointer flex items-center gap-1.5 ${
              activeTab === 'recordings'
                ? 'border-primary text-primary'
                : 'border-transparent text-text-muted hover:text-text-main'
            }`}
          >
            <Video className="w-3.5 h-3.5" />
            <span>{_t('تسجيلات الحصص', 'Lesson Recordings', 'Aufnahmen')}</span>
            <span className={`text-[10px] px-1.5 py-0.2 rounded-full font-mono ${
              groupLessonsWithRecordings.length > 0 
                ? 'bg-primary/10 text-primary font-bold' 
                : 'bg-slate-100 dark:bg-slate-800 text-text-muted'
            }`}>
              {groupLessonsWithRecordings.length}
            </span>
          </button>
        </div>

        {/* Body Content */}
        <div className={`overflow-y-auto flex-1 p-3.5 sm:p-4 ${activeTab === 'details' ? '' : 'pb-[max(14px,env(safe-area-inset-bottom,14px))]'}`}>
          {activeTab === 'details' ? (
            <div className="space-y-4">
              {/* Dedicated Upcoming Cycle Adjuster Card */}
              {!isPerLessonGroup && cycleTotalSessions > 1 && (
                <div className="p-3 sm:p-3.5 bg-gradient-to-r from-primary/10 via-primary/5 to-surface border border-primary/30 rounded-2xl space-y-2.5 shadow-xs">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 shrink-0 rounded-xl bg-primary text-white flex items-center justify-center font-black text-xs shadow-2xs">
                        {selectedUpcomingCycleNumber}
                      </div>
                      <div className="min-w-0">
                        <h4 className="text-xs font-black text-text-main flex items-center gap-1.5">
                          <Sparkles className="w-3.5 h-3.5 text-primary shrink-0" />
                          <span>{_t('رقم السايكل / الحصة القادمة للمجموعة', 'Upcoming Session in Cycle', 'Nächste Sitzungsnummer')}</span>
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-primary/15 text-primary border border-primary/20">
                            {_t(`باقة ${cycleTotalSessions} حصص`, `${cycleTotalSessions} sessions`, `${cycleTotalSessions} Sitzungen`)}
                          </span>
                        </h4>
                        <p className="text-[11px] text-text-muted mt-0.5">
                          {_t('اختر رقم الحصة القادمة لضبط وترتيب جميع الحصص القادمة والتقارير المالية في كل البرنامج:', 'Choose next session number to sequence all scheduled lessons & reports:', 'Nächste Sitzung auswählen:')}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Quick Number Selector Pills */}
                  <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                    {Array.from({ length: cycleTotalSessions }, (_, i) => i + 1).map(num => (
                      <button
                        key={num}
                        type="button"
                        onClick={() => setSelectedUpcomingCycleNumber(num)}
                        className={`min-h-[44px] min-w-[44px] h-8 px-2.5 text-xs font-black rounded-lg transition-all cursor-pointer flex items-center justify-center gap-1 ${
                          selectedUpcomingCycleNumber === num
                            ? 'bg-primary text-white shadow-2xs scale-105 ring-2 ring-primary/30'
                            : 'bg-surface hover:bg-slate-200 dark:hover:bg-slate-800 text-text-main border border-surface-border'
                        }`}
                      >
                        <span>{num === 1 ? '1 🌟' : num}</span>
                      </button>
                    ))}
                  </div>

                  {/* Apply & Save Button */}
                  <div className="flex items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => handleApplyUpcomingCycleNumber(selectedUpcomingCycleNumber)}
                      className="min-h-[44px] flex-1 py-2 px-3 bg-primary hover:bg-primary-hover text-white font-black text-xs rounded-xl flex items-center justify-center gap-1.5 shadow-sm transition-all cursor-pointer active:scale-98"
                    >
                      <Check className="w-3.5 h-3.5" />
                      <span>{_t(`💾 حفظ وتطبيق رقم السايكل القادمة (${selectedUpcomingCycleNumber} من ${cycleTotalSessions})`, `Save & Apply Next Session (${selectedUpcomingCycleNumber}/${cycleTotalSessions})`, `Nächste Sitzung speichern (${selectedUpcomingCycleNumber})`)}</span>
                    </button>
                  </div>

                  {/* Success Toast */}
                  {cycleUpdateSuccessMsg && (
                    <div className="p-2.5 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs font-bold rounded-xl border border-emerald-200/60 dark:border-emerald-800/60 flex items-center gap-2 animate-scale-up">
                      <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                      <span>{cycleUpdateSuccessMsg}</span>
                    </div>
                  )}
                </div>
              )}

              <GroupForm initialData={group} onSubmit={handleSubmit} isEdit={true} className="space-y-4 pb-2">
              {/* Students in group management */}
              <div className="space-y-3 pt-3 border-t border-surface-border mt-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-primary" />
                    <span className="text-xs font-black text-text-main">
                      {_t(`طلاب هذه المجموعة (${groupStudents.length})`, `Students in this Group (${groupStudents.length})`, `Schüler in dieser Gruppe (${groupStudents.length})`)}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={() => setShowAddStudentSection(prev => !prev)}
                    className="min-h-[44px] inline-flex items-center gap-1 text-[11px] font-black text-primary bg-primary/10 hover:bg-primary/20 active:scale-95 px-2.5 py-1 rounded-lg border border-primary/25 transition-all cursor-pointer shadow-2xs"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>{_t('+ إضافة طالب للجروب', '+ Add Student to Group', '+ Schüler hinzufügen')}</span>
                  </button>
                </div>

                {/* Success feedback toast */}
                {studentActionSuccess && (
                  <div className="p-2.5 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs font-bold rounded-xl border border-emerald-200 dark:border-emerald-800/60 flex items-center gap-2 animate-scale-up">
                    <Check className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>{studentActionSuccess}</span>
                  </div>
                )}

                {/* Add Student Section (Drawer/Card) */}
                {showAddStudentSection && (
                  <div className="p-3 bg-surface-hover/80 border border-primary/25 rounded-2xl space-y-3 shadow-sm animate-scale-up">
                    {/* Sub-tabs: New Student vs Existing Student */}
                    <div className="flex items-center gap-1.5 p-1 bg-surface rounded-xl border border-surface-border text-xs">
                      <button
                        type="button"
                        onClick={() => setAddStudentSubTab('new')}
                        className={`min-h-[44px] flex-1 py-1.5 px-2 rounded-lg font-black transition-all flex items-center justify-center gap-1 cursor-pointer ${
                          addStudentSubTab === 'new'
                            ? 'bg-primary text-white shadow-2xs'
                            : 'text-text-muted hover:text-text-main'
                        }`}
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>{_t('طالب جديد', 'New Student', 'Neuer Schüler')}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setAddStudentSubTab('existing')}
                        className={`min-h-[44px] flex-1 py-1.5 px-2 rounded-lg font-black transition-all flex items-center justify-center gap-1 cursor-pointer ${
                          addStudentSubTab === 'existing'
                            ? 'bg-primary text-white shadow-2xs'
                            : 'text-text-muted hover:text-text-main'
                        }`}
                      >
                        <UserCheck className="w-3.5 h-3.5" />
                        <span>{_t('طالب مسجل بالفعل', 'Existing Student', 'Bereits registriert')}</span>
                      </button>
                    </div>

                    {/* Sub-tab 1: Add New Student Form */}
                    {addStudentSubTab === 'new' ? (
                      <div className="space-y-2.5">
                        <div className="space-y-1">
                          <label htmlFor="fld-groupprofilemodal-1" className="text-[11px] font-bold text-text-main flex items-center justify-between">
                            <span>{_t('اسم الطالب *', 'Student Name *', 'Name des Schülers *')}</span>
                            <span className="text-[10px] text-text-muted">{_t('يُحفظ في بيانات البرنامج والمجموعة', 'Saved to App & Group', 'Wird gespeichert')}</span>
                          </label>
                          <input id="fld-groupprofilemodal-1"
                            type="text"
                            placeholder={_t('مثال: سيف طارق', 'e.g. Saif Tarek', 'z.B. Saif Tarek')}
                            value={newStudentName}
                            onChange={(e) => {
                              const val = e.target.value;
                              setNewStudentName(val);
                              if (!hasManualGender && val.trim()) {
                                setNewStudentGender(isLikelyFemaleStudent(val) ? 'female' : 'male');
                              }
                              if (!newStudentCertName) {
                                setNewStudentCertName(transliterateArabicNameToEnglish(val));
                              }
                            }}
                            className="min-h-[44px] w-full px-3 py-2 bg-surface border border-surface-border rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-primary"
                          />
                        </div>

                        <div className="grid grid-cols-2 gap-2">
                          <div className="space-y-1">
                            <label htmlFor="fld-groupprofilemodal-2" className="text-[11px] font-bold text-text-main">
                              {_t('هاتف / واتساب ولي الأمر *', 'Parent Phone / WA *', 'Eltern Telefon *')}
                            </label>
                            <input id="fld-groupprofilemodal-2"
                              type="tel"
                              placeholder="01xxxxxxxxx / +20..."
                              value={newStudentPhone}
                              onChange={(e) => setNewStudentPhone(e.target.value)}
                              className="min-h-[44px] w-full px-3 py-2 bg-surface border border-surface-border rounded-xl text-xs font-mono font-semibold focus:outline-none focus:ring-2 focus:ring-primary"
                            />
                          </div>

                          <div className="space-y-1">
                            <label className="text-[11px] font-bold text-text-main">
                              {_t('النوع', 'Gender', 'Geschlecht')}
                            </label>
                            <div className="grid grid-cols-2 gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  setNewStudentGender('male');
                                  setHasManualGender(true);
                                }}
                                className={`min-h-[44px] py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer flex items-center justify-center gap-1 ${
                                  newStudentGender === 'male'
                                    ? 'bg-blue-600 text-white border-blue-600 shadow-2xs'
                                    : 'bg-surface text-text-muted border-surface-border'
                                }`}
                              >
                                <span>👦</span>
                                <span>{_t('ولد', 'Boy', 'Junge')}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  setNewStudentGender('female');
                                  setHasManualGender(true);
                                }}
                                className={`min-h-[44px] py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer flex items-center justify-center gap-1 ${
                                  newStudentGender === 'female'
                                    ? 'bg-rose-600 text-white border-rose-600 shadow-2xs'
                                    : 'bg-surface text-text-muted border-surface-border'
                                }`}
                              >
                                <span>👧</span>
                                <span>{_t('بنت', 'Girl', 'Mädchen')}</span>
                              </button>
                            </div>
                          </div>
                        </div>

                        <div className="space-y-1">
                          <div className="flex items-center justify-between text-[11px] font-bold text-text-main">
                            <span>{_t('الاسم بالإنجليزية للشهادة (تلقائي)', 'English Name for Certificate', 'Englischer Name')}</span>
                            <button
                              type="button"
                              onClick={() => {
                                if (newStudentName.trim()) {
                                  setNewStudentCertName(transliterateArabicNameToEnglish(newStudentName.trim()));
                                }
                              }}
                              className="min-h-[44px] text-[10px] text-primary hover:underline flex items-center gap-0.5 cursor-pointer font-normal"
                            >
                              <Sparkles className="w-3 h-3" />
                              <span>{_t('توليد بالإنجليزية', 'Auto-Generate', 'Generieren')}</span>
                            </button>
                          </div>
                          <input
                            type="text"
                            placeholder={transliterateArabicNameToEnglish(newStudentName) || 'e.g. Saif Tarek'}
                            value={newStudentCertName}
                            onChange={(e) => setNewStudentCertName(e.target.value)}
                            className="min-h-[44px] w-full px-3 py-2 bg-surface border border-surface-border rounded-xl text-xs font-mono font-semibold focus:outline-none focus:ring-2 focus:ring-primary"
                          />
                        </div>

                        {/* Student Recurrence Selection: Weekly vs Week A vs Week B */}
                        <div className="space-y-1.5 p-2.5 rounded-xl bg-surface-hover/70 border border-surface-border">
                          <label className="text-[11px] font-bold text-text-main flex items-center justify-between">
                            <span>{_t('نظام حضور الطالب بالتناوب (أسبوع آه وأسبوع لأ)', 'Attendance Recurrence', 'Teilnahme-Rhythmus')}</span>
                            <span className="text-[10px] text-text-muted font-normal">{_t('حضور دوري', 'Schedule cycle', 'Rhythmus')}</span>
                          </label>
                          <div className="grid grid-cols-3 gap-1.5">
                            <button
                              type="button"
                              onClick={() => setNewStudentRecurrence('weekly')}
                              className={`min-h-[44px] py-1.5 px-1 rounded-lg text-xs font-bold border transition-all text-center cursor-pointer ${
                                newStudentRecurrence === 'weekly'
                                  ? 'bg-primary text-white border-primary shadow-xs'
                                  : 'bg-surface text-text-muted hover:text-text-main border-surface-border'
                              }`}
                            >
                              <div>{_t('كل أسبوع', 'Every Week', 'Jede Woche')}</div>
                              <div className="text-[9px] opacity-80 font-normal">{_t('أسبوعي', 'Weekly', 'Wöchentlich')}</div>
                            </button>
                            <button
                              type="button"
                              onClick={() => setNewStudentRecurrence('biweekly_a')}
                              className={`min-h-[44px] py-1.5 px-1 rounded-lg text-xs font-bold border transition-all text-center cursor-pointer ${
                                newStudentRecurrence === 'biweekly_a'
                                  ? 'bg-sky-600 text-white border-sky-600 shadow-xs'
                                  : 'bg-surface text-text-muted hover:text-text-main border-surface-border'
                              }`}
                            >
                              <div>🅰️ {_t('أسبوع (أ)', 'Week A', 'Woche A')}</div>
                              <div className="text-[9px] opacity-80 font-normal">{_t('الأسبوع الحالي', 'This week', 'Diese Woche')}</div>
                            </button>
                            <button
                              type="button"
                              onClick={() => setNewStudentRecurrence('biweekly_b')}
                              className={`min-h-[44px] py-1.5 px-1 rounded-lg text-xs font-bold border transition-all text-center cursor-pointer ${
                                newStudentRecurrence === 'biweekly_b'
                                  ? 'bg-purple-600 text-white border-purple-600 shadow-xs'
                                  : 'bg-surface text-text-muted hover:text-text-main border-surface-border'
                              }`}
                            >
                              <div>🅱️ {_t('أسبوع (ب)', 'Week B', 'Woche B')}</div>
                              <div className="text-[9px] opacity-80 font-normal">{_t('الأسبوع القادم', 'Next week', 'Nächste Woche')}</div>
                            </button>
                          </div>
                        </div>

                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button"
                            onClick={handleAddNewStudentToGroup}
                            disabled={!newStudentName.trim() || !newStudentPhone.trim()}
                            aria-disabled={isSubmittingStudent}
                            className="min-h-[44px] flex-1 bg-primary hover:bg-primary-hover aria-disabled:opacity-50 disabled:opacity-50 text-white font-black text-xs py-2.5 px-3 rounded-xl shadow-md transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <UserPlus className="w-3.5 h-3.5" />
                            <span>{_t('✓ إضافة وحفظ في بيانات البرنامج والجروب', 'Save to App & Group', 'Speichern & Hinzufügen')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setShowAddStudentSection(false)}
                            className="min-h-[44px] px-3 py-2.5 bg-surface hover:bg-surface-hover text-text-muted text-xs font-bold rounded-xl border border-surface-border transition-all cursor-pointer"
                          >
                            {_t('إلغاء', 'Cancel', 'Abbrechen')}
                          </button>
                        </div>
                      </div>
                    ) : (
                      /* Sub-tab 2: Assign Existing Student */
                      <div className="space-y-2.5">
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-text-muted" />
                          <input inputMode="tel" autoComplete="tel"
                            type="text"
                            placeholder={_t('بحث عن طالب بالاسم أو الهاتف...', 'Search by student name or phone...', 'Schüler suchen...')}
                            value={existingStudentSearch}
                            onChange={(e) => setExistingStudentSearch(e.target.value)}
                            className="min-h-[44px] w-full pl-8 pr-3 py-2 bg-surface border border-surface-border rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-primary"
                          />
                        </div>

                        <div className="max-h-44 overflow-y-auto space-y-1 pr-0.5">
                          {filteredExistingStudents.length === 0 ? (
                            <p className="text-center py-4 text-xs text-text-muted font-bold">
                              {_t('لا يوجد طلاب آخرين متاحين', 'No other students available', 'Keine weiteren Schüler')}
                            </p>
                          ) : (
                            filteredExistingStudents.map(s => {
                              const currentGrp = groups.find(g => g.id === s.groupId);
                              return (
                                <div
                                  key={s.id}
                                  className="p-2 bg-surface hover:bg-surface-hover rounded-xl border border-surface-border text-xs flex items-center justify-between gap-2 transition-all"
                                >
                                  <div className="min-w-0">
                                    <p dir="auto" title={s.name} className="font-bold text-text-main line-clamp-2 break-words text-start">{s.name}</p>
                                    <p className="text-[10px] text-text-muted truncate">
                                      {s.parentPhone} • {currentGrp ? currentGrp.name : _t('بدون مجموعة', 'No group', 'Keine Gruppe')}
                                    </p>
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => handleAddExistingStudentToGroup(s.id)}
                                    className="min-h-[44px] px-2.5 py-1.5 bg-primary hover:bg-primary-hover text-white font-bold text-[11px] rounded-lg transition-all flex items-center gap-1 cursor-pointer shrink-0 shadow-2xs"
                                  >
                                    <Plus className="w-3 h-3" />
                                    <span>{_t('ضم للجروب', 'Assign', 'Hinzufügen')}</span>
                                  </button>
                                </div>
                              );
                            })
                          )}
                        </div>
                      </div>
                    )}

                    {/* Detailed modal shortcut */}
                    <div className="pt-2 border-t border-surface-border flex items-center justify-between text-[11px]">
                      <span className="text-text-muted">{_t('هل تحتاج لإدخال تفاصيل إضافية؟', 'Need full details & docs?', 'Weitere Details?')}</span>
                      <button
                        type="button"
                        onClick={() => {
                          setShowAddStudentSection(false);
                          setShowFullAddStudentModal(true);
                        }}
                        className="min-h-[44px] text-primary font-black hover:underline flex items-center gap-1 cursor-pointer"
                      >
                        <span>{_t('فتح نموذج الطالب الكامل ↗', 'Open Full Student Form ↗', 'Vollständiges Formular ↗')}</span>
                      </button>
                    </div>
                  </div>
                )}

                {/* List of current students in group */}
                <div className="space-y-1.5 max-h-48 overflow-y-auto pr-0.5">
                  {groupStudents.length === 0 ? (
                    <div className="p-4 text-center rounded-xl bg-surface-hover/60 border border-surface-border text-text-muted text-xs">
                      <Users className="w-6 h-6 mx-auto mb-1 text-text-muted/40" />
                      <p className="font-bold">{_t('لا يوجد طلاب مسجلين في هذا الجروب حالياً', 'No students in this group yet', 'Keine Schüler in dieser Gruppe')}</p>
                      <button
                        type="button"
                        onClick={() => setShowAddStudentSection(true)}
                        className="min-h-[44px] mt-2 text-[11px] font-black text-primary hover:underline inline-flex items-center gap-1 cursor-pointer"
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>{_t('إضافة أول طالب للجروب الآن', 'Add first student now', 'Ersten Schüler hinzufügen')}</span>
                      </button>
                    </div>
                  ) : (
                    groupStudents.map(s => (
                      <div 
                        key={s.id} 
                        className="p-2.5 bg-surface-hover hover:bg-surface-border/40 rounded-xl border border-surface-border/60 hover:border-primary/40 text-xs flex items-center justify-between gap-2 font-semibold transition-all group/item"
                      >
                        <button
                          type="button"
                          onClick={() => setSelectedStudentForProfile(s)}
                          className="min-h-[44px] min-w-0 flex-1 text-right flex items-center justify-between gap-2 cursor-pointer focus:outline-none"
                          title={_t('انقر لفتح صفحة ملف الطالب الكاملة', 'Click to open student profile', 'Klicken, um Schülerprofil zu öffnen')}
                        >
                          <div className="min-w-0">
                            <span className="text-text-main font-bold block truncate group-hover/item:text-primary transition-colors flex items-center gap-1.5">
                              <span>{s.name}</span>
                              {s.scheduleRecurrence === 'biweekly_a' && (
                                <span className="text-[9px] font-bold text-sky-600 dark:text-sky-400 bg-sky-500/10 border border-sky-500/30 px-1 py-0.2 rounded shrink-0">
                                  🅰️ {_t('أسبوع أ', 'Week A', 'Woche A')}
                                </span>
                              )}
                              {s.scheduleRecurrence === 'biweekly_b' && (
                                <span className="text-[9px] font-bold text-purple-600 dark:text-purple-400 bg-purple-500/10 border border-purple-500/30 px-1 py-0.2 rounded shrink-0">
                                  🅱️ {_t('أسبوع ب', 'Week B', 'Woche B')}
                                </span>
                              )}
                              <span className="text-[10px] text-primary opacity-0 group-hover/item:opacity-100 transition-opacity">↗</span>
                            </span>
                            <span className="text-text-muted/80 text-[10px] font-mono block truncate">
                              {s.parentPhone || _t('بدون هاتف', 'No phone', 'Keine Tel.')} {s.certificateName ? `• ${s.certificateName}` : ''}
                            </span>
                          </div>

                          <div className="text-[11px] font-bold text-primary bg-primary/10 group-hover/item:bg-primary group-hover/item:text-white px-2 py-1 rounded-lg shrink-0 transition-all flex items-center gap-1 shadow-2xs">
                            <User className="w-3 h-3" />
                            <span>{_t('فتح ملف الطالب', 'Open Profile', 'Profil öffnen')}</span>
                          </div>
                        </button>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRemoveStudentFromGroup(s.id, s.name);
                            }}
                            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-1.5 text-text-muted hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/40 rounded-lg transition-colors cursor-pointer"
                            title={_t('إزالة الطالب من هذا الجروب', 'Remove student from this group', 'Aus Gruppe entfernen')}
                          >
                            <UserMinus className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </GroupForm>
            <GroupWeeklySessionsPanel group={group} />
            </div>
          ) : (
            /* RECORDINGS TAB */
            <div className="space-y-4">
              {/* Quick Grain Launch Bar */}
              <div className="p-3 bg-primary-soft/40 border border-primary-border/40 rounded-xl flex items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <Video className="w-5 h-5 text-primary shrink-0" />
                  <div className="min-w-0">
                    <h4 className="text-xs font-black text-text-main truncate">
                      {_t('منصة التسجيلات الذكية Grain', 'Grain Video Recordings', 'Grain Video-Aufnahmen')}
                    </h4>
                    <p className="text-[10px] text-text-muted truncate">
                      {_t('الوصول المباشر لكافة تسجيلات حصص المجموعة', 'Direct access to all group session recordings', 'Direkter Zugriff auf alle Aufnahmen')}
                    </p>
                  </div>
                </div>

                <a
                  href="https://grain.com/app/meetings"
                  target="_blank"
                  rel="noreferrer"
                  className="min-h-[44px] px-3 py-1.5 bg-primary hover:bg-primary-hover active:scale-95 text-white font-black text-xs rounded-lg transition-all flex items-center gap-1.5 cursor-pointer shadow-xs shrink-0 whitespace-nowrap"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Open Grain</span>
                </a>
              </div>

              {/* List of Lessons */}
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs font-black text-text-muted">
                  <span>{_t(`حصص المجموعة (${groupLessons.length})`, `Group Sessions (${groupLessons.length})`, `Gruppensitzungen (${groupLessons.length})`)}</span>
                  <span className="text-[10px] text-primary font-bold">
                    {_t(`${groupLessonsWithRecordings.length} حصة بها تسجيل`, `${groupLessonsWithRecordings.length} recorded sessions`, `${groupLessonsWithRecordings.length} Aufnahmen`)}
                  </span>
                </div>

                {groupLessons.length === 0 ? (
                  <div className="p-6 text-center text-xs text-text-muted bg-surface-hover rounded-xl border border-surface-border">
                    <Video className="w-8 h-8 mx-auto mb-2 text-text-muted/40" />
                    <p className="font-bold">{_t('لا توجد حصص مسجلة لهذه المجموعة بعد', 'No sessions for this group yet', 'Noch keine Sitzungen vorhanden')}</p>
                  </div>
                ) : (
                  groupLessons.map((lesson) => {
                    const r1 = text26(lesson.recordingLink) || text26(lesson.report?.recordingLink);
                    const r2 = text26(lesson.recordingLink2) || text26(lesson.report?.recordingLink2);
                    const hasRecordings = Boolean(r1 || r2);
                    const isEditingThis = editingLessonRecordingId === lesson.id;

                    return (
                      <div
                        key={lesson.id}
                        className={`p-3 rounded-xl border transition-all space-y-2.5 ${
                          hasRecordings 
                            ? 'bg-surface border-surface-border hover:border-primary/40 shadow-3xs' 
                            : 'bg-surface-hover/60 border-surface-border/60 opacity-90'
                        }`}
                      >
                        {/* Header: Date, Session Number, Title */}
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-2 min-w-0">
                            <span className="px-2 py-0.5 bg-primary/10 text-primary font-black text-[10px] rounded-md shrink-0 font-mono">
                              {lesson.sessionNumber ? `حصة ${lesson.sessionNumber}` : `${lesson.date}`}
                            </span>
                            <span className="text-xs font-black text-text-main truncate">
                              {lesson.title || lesson.groupName}
                            </span>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <span className="text-[10px] text-text-muted font-bold font-mono">
                              {lesson.date} • {lesson.time}
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                if (isEditingThis) {
                                  setEditingLessonRecordingId(null);
                                } else {
                                  setEditingLessonRecordingId(lesson.id);
                                  setTempRec1(r1 || '');
                                  setTempRec2(r2 || '');
                                }
                              }}
                              className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-1 hover:bg-surface-hover rounded text-text-muted hover:text-primary transition-colors cursor-pointer"
                              title={_t('تعديل روابط التسجيل', 'Edit Recording Links', 'Aufnahmelinks bearbeiten')}
                            >
                              <Edit2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Inline editor if active */}
                        {isEditingThis && (
                          <div className="p-2.5 bg-primary-soft/30 dark:bg-primary-soft/10 rounded-lg border border-primary-border/40 space-y-2 animate-scale-up">
                            <div className="space-y-1.5">
                              <div>
                                <label htmlFor="fld-groupprofilemodal-3" className="text-[10px] font-black text-text-muted block mb-0.5">
                                  {_t('رابط التسجيل الأول (الجزء 1):', 'Recording Link (Part 1):', 'Aufnahmelink (Teil 1):')}
                                </label>
                                <input id="fld-groupprofilemodal-3"
                                  type="url"
                                  placeholder="https://grain.com/share/recording-1..."
                                  value={tempRec1}
                                  onChange={(e) => setTempRec1(e.target.value)}
                                  className="min-h-[44px] w-full px-2.5 py-1.5 bg-surface border border-surface-border rounded-lg text-xs font-medium focus:ring-1 focus:ring-primary focus:outline-none"
                                />
                              </div>
                              <div>
                                <label htmlFor="fld-groupprofilemodal-4" className="text-[10px] font-black text-text-muted block mb-0.5">
                                  {_t('رابط التسجيل الثاني (الجزء 2 - اختياري):', 'Recording Link (Part 2 - Optional):', 'Aufnahmelink (Teil 2 - Optional):')}
                                </label>
                                <input id="fld-groupprofilemodal-4"
                                  type="url"
                                  placeholder="https://grain.com/share/recording-2..."
                                  value={tempRec2}
                                  onChange={(e) => setTempRec2(e.target.value)}
                                  className="min-h-[44px] w-full px-2.5 py-1.5 bg-surface border border-surface-border rounded-lg text-xs font-medium focus:ring-1 focus:ring-primary focus:outline-none"
                                />
                              </div>
                            </div>
                            <div className="flex items-center justify-end gap-1.5 pt-1">
                              <button
                                type="button"
                                onClick={() => setEditingLessonRecordingId(null)}
                                className="min-h-[44px] px-2.5 py-1 bg-surface hover:bg-surface-hover text-text-muted text-[11px] font-bold rounded-md border border-surface-border cursor-pointer"
                              >
                                {_t('إلغاء', 'Cancel', 'Abbrechen')}
                              </button>
                              <button
                                type="button"
                                onClick={() => handleSaveLessonRecording(lesson.id)}
                                className="min-h-[44px] px-3 py-1 bg-primary hover:bg-primary-hover text-white text-[11px] font-black rounded-md shadow-2xs cursor-pointer flex items-center gap-1"
                              >
                                <Check className="w-3 h-3 stroke-[3]" />
                                <span>{_t('حفظ الرابط', 'Save Link', 'Speichern')}</span>
                              </button>
                            </div>
                          </div>
                        )}

                        {/* What was taught summary */}
                        {(lesson.report?.homeworkTitle || lesson.whatWasTaught) && (
                          <p className="text-[11px] text-text-muted font-medium line-clamp-1">
                            <span className="font-bold text-text-main">{_t('ما تم شرحه: ', 'Topic: ', 'Thema: ')}</span>
                            {lesson.report?.homeworkTitle || lesson.whatWasTaught}
                          </p>
                        )}

                        {/* Recording Buttons */}
                        {hasRecordings ? (
                          <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-surface-border/60">
                            {r1 && (
                              <div className="inline-flex items-center gap-1 bg-primary-soft/40 border border-primary-border/40 rounded-lg p-1">
                                <a
                                  href={r1}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="min-h-[44px] px-2 py-1 bg-primary hover:bg-primary-hover text-white font-black text-[11px] rounded-md transition-all flex items-center gap-1 shadow-2xs"
                                >
                                  <Play className="w-3 h-3 fill-white" />
                                  <span>{r2 ? _t('الجزء 1', 'Part 1', 'Teil 1') : _t('مشاهدة التسجيل', 'Watch Recording', 'Aufnahme ansehen')}</span>
                                </a>
                                <button
                                  type="button"
                                  onClick={() => handleCopyLink(lesson, r1)}
                                  className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-1 hover:bg-primary-soft text-primary rounded cursor-pointer transition-colors"
                                  title={_t('نسخ رابط الجزء 1', 'Copy Part 1 Link', 'Link kopieren')}
                                >
                                  {copiedLessonId === `${lesson.id}_${r1}` ? (
                                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              </div>
                            )}

                            {r2 && (
                              <div className="inline-flex items-center gap-1 bg-primary-soft/40 border border-primary-border/40 rounded-lg p-1">
                                <a
                                  href={r2}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="min-h-[44px] px-2 py-1 bg-primary hover:bg-primary-hover text-white font-black text-[11px] rounded-md transition-all flex items-center gap-1 shadow-2xs"
                                >
                                  <Play className="w-3 h-3 fill-white" />
                                  <span>{_t('الجزء 2', 'Part 2', 'Teil 2')}</span>
                                </a>
                                <button
                                  type="button"
                                  onClick={() => handleCopyLink(lesson, r2)}
                                  className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-1 hover:bg-primary-soft text-primary rounded cursor-pointer transition-colors"
                                  title={_t('نسخ رابط الجزء 2', 'Copy Part 2 Link', 'Link kopieren')}
                                >
                                  {copiedLessonId === `${lesson.id}_${r2}` ? (
                                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              </div>
                            )}

                            {/* WhatsApp share */}
                            <button
                              type="button"
                              onClick={() => handleShareRecordingWhatsApp(lesson)}
                              className="min-h-[44px] px-2.5 py-1 bg-primary hover:bg-primary-hover text-white font-bold text-[11px] rounded-lg transition-all flex items-center gap-1 cursor-pointer shadow-2xs ml-auto"
                              title={_t('مشاركة التسجيل على الواتساب', 'Share Recording on WhatsApp', 'Auf WhatsApp teilen')}
                            >
                              <Send className="w-3 h-3" />
                              <span>{_t('مشاركة', 'Share', 'Teilen')}</span>
                            </button>
                          </div>
                        ) : (
                          !isEditingThis && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingLessonRecordingId(lesson.id);
                                setTempRec1('');
                                setTempRec2('');
                              }}
                              className="min-h-[44px] w-full py-1.5 text-center text-[11px] font-bold text-primary hover:bg-primary-soft rounded-lg border border-dashed border-primary-border/60 transition-all flex items-center justify-center gap-1 cursor-pointer"
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>{_t('إضافة رابط تسجيل لهذه الحصة', 'Add Recording Link', 'Aufnahmelink hinzufügen')}</span>
                            </button>
                          )
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          )}
        </div>

        {/* Sticky Action Footer for Details Tab (Never cut off!) */}
        {activeTab === 'details' && (
          <div className="p-3 bg-surface border-t border-surface-border shrink-0 flex flex-col gap-2 pb-[max(12px,env(safe-area-inset-bottom,12px))] shadow-md">
            <button
              type="submit"
              form="group-form"
              className="min-h-[44px] w-full bg-primary hover:bg-primary-hover active:scale-[0.99] text-white font-black text-xs sm:text-sm py-2.5 px-4 rounded-xl shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <Save className="w-4 h-4" />
              <span>{_t('حفظ التعديلات', 'Save Changes', 'Änderungen Speichern')}</span>
            </button>

            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setShowReminderModal(true)}
                className="min-h-[44px] bg-primary hover:bg-primary-hover active:scale-95 text-white font-bold text-xs py-2 px-3 rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs"
              >
                <Send className="w-3.5 h-3.5 fill-white shrink-0" />
                <span className="truncate">{_t('تذكير الحصة', 'Send Reminder', 'Erinnerung')}</span>
              </button>

              <button
                type="button"
                onClick={() => setIsConfirmingDelete(true)}
                className="min-h-[44px] bg-red-50 hover:bg-red-100 dark:bg-red-950/40 text-red-600 dark:text-red-400 font-bold text-xs py-2 px-3 rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer border border-red-200 dark:border-red-900/40"
              >
                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate">{_t('حذف المجموعة', 'Delete Group', 'Gruppe Löschen')}</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {showFullAddStudentModal && (
        <AddStudentModal
          initialGroupId={group.id}
          onClose={() => setShowFullAddStudentModal(false)}
        />
      )}

      {showReminderModal && (
        <LessonReminderModal
          group={group}
          onClose={() => setShowReminderModal(false)}
        />
      )}

      <DeleteConfirmModal
        isOpen={isConfirmingDelete}
        itemType="group"
        itemName={group.name}
        alreadyArchived={isGroupProfileArchivedOrDeleted(group)}
        recordsSummary={computeGroupProfileRecordsSummary(lessons, payments, group.id, groupStudents.length)}
        onConfirmDelete={() => {
          deleteGroup(group.id);
          setIsConfirmingDelete(false);
          onClose();
        }}
        onConfirmArchive={() => {
          archiveGroup(group.id);
          setIsConfirmingDelete(false);
          onClose();
        }}
        onConfirmCascadeDelete={() => {
          setIsConfirmingCascade(true);
          setIsConfirmingDelete(false);
        }}
        onClose={() => setIsConfirmingDelete(false)}
      />
      
      {isConfirmingCascade && (
        <CascadeDeleteGroupModal
          isOpen={true}
          groupId={group.id}
          groupName={group.name}
          onClose={() => setIsConfirmingCascade(false)}
          onSuccess={() => {
            setIsConfirmingCascade(false);
            onClose();
          }}
        />
      )}

      {/* Student Profile Modal on top of Group Modal */}
      {selectedStudentForProfile && (
        <StudentProfileModal
          student={students.find(st => st.id === selectedStudentForProfile.id) || selectedStudentForProfile}
          onClose={() => setSelectedStudentForProfile(null)}
        />
      )}
    </DrillInPageShell>
  );
};
