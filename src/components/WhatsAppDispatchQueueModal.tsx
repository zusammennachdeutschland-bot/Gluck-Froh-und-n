import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { DrillInPageShell } from '../shared/components/DrillInPageShell';
import { createPortal } from 'react-dom';
import { Lesson, Student, TeacherProfile, Group } from '../types';
import { useApp } from '../context/AppContext';
import { 
  X, Send, Check, CheckCircle2, Copy, Users, User, Clock, AlertTriangle, 
  Sparkles, RefreshCw, Smartphone, ChevronRight, ChevronLeft, ArrowRight, 
  MessageSquare, ExternalLink, FastForward, CheckSquare, Edit3, Award, Flame,
  Calendar, Filter, CalendarDays, ChevronDown, ListFilter
} from 'lucide-react';
import { 
  buildQueueMessageForStudent, 
  buildMorningReminderMessage,
  buildGroupReminderMessage,
  getMorningStudentDisplayName,
  MorningReminderEntry,
  QueueTemplateType, 
  getSavedQueueProgress, 
  saveQueueProgress, 
  clearQueueProgress,
  getYesterdayLocalDateStr,
  getBeforeYesterdayLocalDateStr,
  getArabicDayFromDate,
  formatArabicDateDisplay,
  formatArabicTimeDisplay,
  recordStudentReportDispatched,
  isStudentReportDispatched,
  buildQueueProgressKey,
  hashQueueStudentIds,
  filterMorningLessons,
  getMorningParentKey,
  groupMorningEntriesByParent,
  recordMorningReminderSent,
  getMorningSentForDate,
  clearMorningSentForStudents,
  clearReportDispatchedForStudents,
  buildPaymentReminderMessage,
  recordPaymentReminderSent,
  getPaymentRemindersSentForDate,
  getPendingDispatchMessages,
  clearPendingDispatchMessage,
  getVisiblePendingDispatchMessages,
  applyPendingDispatchConfirmed,
  PendingDispatchMessage,
  PendingDispatchKind,
  morningLessonKey,
  sessionConfirmedKey,
  isMorningCoverageComplete,
  resolveDispatchQueueStudentIds
} from '../utils/whatsappQueueUtils';
import { DuePaymentCycle } from '../utils/paymentUtils';
import { getDuePaymentRemindersUi } from '../utils/moneyUi20261215';
import { resolveGroupInviteLink } from '../utils/reportCardShare';
import { findReminderPreviousHomework } from './LessonReminderModal';
import { resolveCanonicalZoomLinkStatus } from '../services/zoomSessionStandardizer';
import {
  buildWhatsAppUrl, openWhatsAppUrl, buildWhatsAppGroupUrl,
  resolveStudentWhatsAppContact,
  cleanPhoneNumberForTel,
  formatContactDisplay,
  formatWhatsAppPhone,
  isValidWhatsAppContact
} from '../utils/phoneUtils';
import { playLernstudioSound } from '../utils/lernstudioAudioUtils';
import { isLikelyFemaleStudent } from '../utils/genderUtils';
import { resolveStudentReportAttendance, isEffectivelyOnlineLesson, normalizeTime, compareLessonsChronologically } from '../utils/lessonUtils';
import { getGroupScheduleSlots, getDayNumber, isDateMatchingGroupRecurrence, isStudentMatchingLessonWeek } from '../utils/scheduleUtils';
import { getLocalDateStr, normalizeDateToISO, parseLocalDate, parseHumanNumber } from '../utils/timeUtils';
import { saveToPhoneSubfolderAndRegister } from '../services/downloadedFilesService';
import { useSyncedHomeworkData } from '../hooks/useSyncedHomeworkData';
import {
  findLatestEligiblePreviousLesson,
  formatStudentPersonalPreviousHwLines,
  resolveLinkedOnlineHomeworkForLesson,
  resolveStudentPersonalOnlineHomeworkResult
} from '../utils/lessonHomeworkLinkUtils';
import { getLocalParentPortalToken } from '../shared/parentPortalService';
import { buildTokensByStudentMap } from '../shared/parentPortalToken';
import { useParentPortalTokens } from '../hooks/useParentPortalTokens';
import { inAppConfirm, inAppToast } from '../shared/inAppDialog';
import { accompanyReportSend, shareLessonReportCard } from '../utils/reportCardShare';

// Review23 round26: stored tokens arrive padded/capitalised and
// deleted/archived have several spellings — dispatch reads go
// through these so a variant equals canonical and archived/deleted
// = doesn't exist (no message to a parent who isn't there).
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
export const isDispatchQueueStudentLive = (student: any): boolean =>
  Boolean(student) && !isGone26(student);
const money26 = (v: unknown): number => {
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

export function sumDispatchDueReminderAmount(cycles: any[]): number {
  return (cycles || []).reduce((sum, c) => sum + money26(c?.amountDue), 0);
}

/** Lessons for the selected dispatch day: explicit live rows plus
 * per-slot projections for live recurring groups. A cancelled/
 * deleted slot is never re-projected; duplicate sync rows queue
 * once; an offline-variant projection carries no pending-on-0. */
export function selectDispatchDayLessons(
  lessons: any[], groups: any[], effectiveDateStr: string,
): Lesson[] {
  if (effectiveDateStr === 'all') return [];
  const targetDate = normalizeDateToISO(effectiveDateStr);
  if (!targetDate) return [];
  const matchingExplicit = dedupe26((lessons || []).filter(l =>
    l && !isGone26(l) && normTok26(l.status) !== 'cancelled'
    && normalizeDateToISO(text26(l.date)) === targetDate));
  const dayNum = parseLocalDate(targetDate).getDay();
  const activeGroups = dedupe26((groups || []).filter(g => g && !isGone26(g)));
  // N23 (third pass): a slot is occupied when ANY stored lesson
  // (live, cancelled or deleted) sits at that group + date + time.
  const occupiedSlotKeys = new Set(
    (lessons || [])
      .filter(l => l && trimId26(l.groupId) && text26(l.time)
        && normalizeDateToISO(text26(l.date)) === targetDate)
      .map(l => `${trimId26(l.groupId)}_${targetDate}_${normalizeTime(text26(l.time)) || text26(l.time)}`)
  );
  const projectedForDate: Lesson[] = [];
  activeGroups.forEach(group => {
    if (!isDateMatchingGroupRecurrence(group.scheduleRecurrence, targetDate)) return;
    const matchingSlots = getGroupScheduleSlots(group)
      .filter(slot => getDayNumber(slot.day) === dayNum);
    matchingSlots.forEach(slot => {
      const rawTime = text26(slot.time) || text26(group.scheduleTime) || '17:00';
      const sessionTime = normalizeTime(rawTime) || rawTime;
      if (occupiedSlotKeys.has(`${trimId26(group.id)}_${targetDate}_${sessionTime}`)) return;
      const duration = Math.floor(money26(group.lessonDurationMinutes));
      const sessionCount = Math.floor(money26(group.sessionCount));
      projectedForDate.push({
        id: `proj_${trimId26(group.id)}_${targetDate}_${sessionTime.replace(':', '')}`,
        groupId: group.id,
        groupName: group.name,
        title: `${group.name} - ${sessionTime}`,
        date: targetDate,
        time: sessionTime,
        durationMinutes: duration > 0 ? duration : 60,
        duration: duration > 0 ? duration : 60,
        type: (normTok26(group.type) || group.type) as Lesson['type'],
        grade: group.grade,
        sessionNumber: 1,
        totalSessionsInPackage: sessionCount > 0 ? sessionCount : 4,
        status: 'scheduled',
        paymentStatus: normTok26(group.type) === 'offline' ? undefined : 'pending',
        amountDue: 0,
        amountPaid: 0,
        scheduleRecurrence: group.scheduleRecurrence || 'weekly',
        // S8-65: projected (not yet held) lesson — NO report.
      } as Lesson);
    });
  });
  return [...matchingExplicit, ...projectedForDate].sort(compareLessonsChronologically);
}

interface WhatsAppDispatchQueueModalProps {
  isOpen: boolean;
  onClose: () => void;
  lesson?: Lesson;
  initialStudents?: Student[];
  initialGroup?: Group;
  title?: string;
  defaultTemplate?: QueueTemplateType;
  initialDate?: string;
  /**
   * Morning mode ("تأكيد مواعيد اليوم"): date locked to today, template locked
   * to the lesson reminder, cancelled/past lessons excluded, siblings sharing
   * one parent contact get ONE merged message, and sent state is recorded in
   * a separate morning store (never in the parent-report dispatch store).
   */
  morningMode?: boolean;
}

export const WhatsAppDispatchQueueModal: React.FC<WhatsAppDispatchQueueModalProps> = ({
  isOpen,
  onClose,
  lesson,
  initialStudents,
  initialGroup,
  title,
  defaultTemplate = 'egyptian',
  initialDate,
  morningMode = false
}) => {
  const { students, groups, lessons, payments, profile, updateLesson, saveLessonReport, _t, language, t, groupWeeklySessions } = useApp();
  const { assignments: syncedAssignments, submissions: syncedSubmissions, currentOwnerUid } = useSyncedHomeworkData({ pollWhileOpen: isOpen });

  // Docs-first portal tokens (tenth review): the local token map is only
  // a cache and has proven empty on-device with live links, silently
  // dropping the portal line from queue messages. Load the server token
  // docs while open and pass them to the message builders + coverage
  // counter; local map stays as fallback. Group sends never get tokens.
  const { tokens: portalTokenDocs, docsLoaded: portalDocsLoaded, error: portalDocsError } = useParentPortalTokens(isOpen);
  const portalTokensByStudent = useMemo<Record<string, string>>(() => {
    // Review20 fix3 (army18 P2-2): family-first canonical pick, not
    // last-doc-wins — a solo duplicate sent here is exactly the link a
    // later cleanup revokes, while the family link would survive.
    const map: Record<string, string> = {};
    for (const [id, doc] of buildTokensByStudentMap(portalTokenDocs || [])) {
      if (!doc.revoked) map[id] = doc.token;
    }
    return map;
  }, [portalTokenDocs]);
  const portalTokenForStudent = useCallback(
    (studentId: string): string | null => {
      // Archived/deleted = portal link revoked: a leftover token in
      // the docs/local map must never ride a queue message (report,
      // morning or payment reminder) — same guard the parent-report
      // modal's resolver already applies. The queue list itself is
      // active-only, but payment-reminder cycles are not.
      const known = (students || []).find((s) => trimId26(s.id) === trimId26(studentId));
      if (known && !isDispatchQueueStudentLive(known)) return null;
      if (portalTokensByStudent[studentId]) return portalTokensByStudent[studentId];
      // Team30 #11: local fallback only before server docs load or
      // on load failure — loaded docs showing no live token mean the
      // local entry is revoked/rotated and must not be sent.
      if (portalDocsLoaded && !portalDocsError) return null;
      return getLocalParentPortalToken(studentId);
    },
    [portalTokensByStudent, students, portalDocsLoaded, portalDocsError]
  );

  // 1. Day / Date Selection State
  // Modes: 'today' | 'yesterday' | 'before_yesterday' | 'custom' | 'all'
  const [selectedDateMode, setSelectedDateMode] = useState<'today' | 'yesterday' | 'before_yesterday' | 'custom' | 'all'>(() => {
    // Morning mode is always today.
    if (morningMode) return 'today';
    if (initialDate) return initialDate === getLocalDateStr() ? 'today' : 'custom';
    if (lesson?.date) return lesson.date === getLocalDateStr() ? 'today' : 'custom';
    return 'today';
  });

  const [customDateStr, setCustomDateStr] = useState<string>(() => {
    return initialDate || lesson?.date || getLocalDateStr();
  });

  const [selectedSessionId, setSelectedSessionId] = useState<'all' | string>('all');
  const [showStudentsListDrawer, setShowStudentsListDrawer] = useState<boolean>(false);

  // Compute effective date YYYY-MM-DD or 'all'
  const effectiveDateStr = useMemo(() => {
    if (selectedDateMode === 'all') return 'all';
    if (selectedDateMode === 'today') return getLocalDateStr();
    if (selectedDateMode === 'yesterday') return getYesterdayLocalDateStr();
    if (selectedDateMode === 'before_yesterday') return getBeforeYesterdayLocalDateStr();
    return normalizeDateToISO(customDateStr) || getLocalDateStr();
  }, [selectedDateMode, customDateStr]);

  // Reset session filter when effective date changes
  useEffect(() => {
    setSelectedSessionId('all');
  }, [effectiveDateStr]);

  // 2. Resolve target group if prop provided
  const targetGroup = useMemo(() => {
    if (initialGroup) return initialGroup;
    if (lesson?.groupId) {
      return (groups || []).find(g => !isGone26(g) && trimId26(g.id) === trimId26(lesson.groupId)) ||
        (groups || []).find(g => !isGone26(g) && normTok26(g.name) === normTok26(lesson.groupId));
    }
    if (lesson?.groupName) {
      return (groups || []).find(g => !isGone26(g) && normTok26(g.name) === normTok26(lesson.groupName));
    }
    return undefined;
  }, [initialGroup, lesson, groups]);

  // 3. Fallback Synthetic Lesson if none found
  const fallbackSyntheticLesson: Lesson = useMemo(() => {
    if (lesson) return lesson;
    const dateToUse = effectiveDateStr === 'all' ? getLocalDateStr() : effectiveDateStr;
    return {
      id: `queue_synthetic_${dateToUse}`,
      title: title || targetGroup?.name || 'مجموعة اللغة الألمانية',
      groupId: targetGroup?.id || '',
      groupName: targetGroup?.name || 'الألماني',
      date: dateToUse,
      time: '12:00',
      durationMinutes: 60,
      duration: 60,
      type: 'offline',
      status: 'completed',
      sessionNumber: 1,
      totalSessionsInPackage: 4,
      grade: 'Klasse 5',
      // S8-65: a synthetic fallback lesson carries NO report — the old
      // seeded topic/homework were invented content sent to parents as
      // if taught/assigned. Amount 0 is never 'paid' either.
      paymentStatus: 'pending',
      amountDue: 0,
      amountPaid: 0,
    };
  }, [lesson, targetGroup, title, effectiveDateStr]);

  // 4. Resolve Lessons for the Selected Day (Accurate, Day-Specific, No Unbounded Projection)
  const dayLessons = useMemo(
    () => selectDispatchDayLessons(lessons || [], groups || [], effectiveDateStr),
    [effectiveDateStr, lessons, groups]);

  // Filter lessons if a specific session is selected
  const activeLessonsForDay = useMemo(() => {
    if (effectiveDateStr === 'all') return [];
    // Morning mode confirms only lessons that can still happen today:
    // not completed yet, start time not passed (or already in progress).
    const base = morningMode ? filterMorningLessons(dayLessons) : dayLessons;
    if (selectedSessionId !== 'all') {
      // Army10 P3-6: a vanished session (completed/cancelled/deleted via
      // sync, aged out of the morning filter) must yield an EMPTY queue,
      // never silently expand to the whole day — sends could go to
      // parents outside the session the teacher scoped to.
      return base.filter(l => l.id === selectedSessionId);
    }
    return base;
  }, [dayLessons, selectedSessionId, effectiveDateStr, morningMode]);

  // Lessons offered in the per-session picker: in morning mode only the
  // lessons that can still happen today (a cancelled/completed session
  // must not be selectable and then show an empty queue).
  const sessionPickerLessons = useMemo(
    () => (morningMode ? filterMorningLessons(dayLessons) : dayLessons),
    [morningMode, dayLessons]
  );

  // 5. Resolve Students & Map each student to their exact lesson
  const { queueStudents, studentLessonMap, studentLessonsMap, skippedNoReportStudents = [] } = useMemo(() => {
    const sMap: Record<string, Lesson> = {};
    // R1-9: EVERY lesson of the day per student. studentLessonMap keeps
    // only the LAST one — a student with two lessons a day lost the first
    // one's confirmation entirely. Morning mode expands from this map.
    const sLessonsMap: Record<string, Lesson[]> = {};
    const addLessonForStudent = (stId: string, ls: Lesson) => {
      sMap[stId] = ls;
      if (!sLessonsMap[stId]) sLessonsMap[stId] = [];
      if (!sLessonsMap[stId].some((l) => l.id === ls.id)) sLessonsMap[stId].push(ls);
    };

    // Mode: ALL STUDENTS (or explicit initialStudents prop)
    if (effectiveDateStr === 'all') {
      const baseList = dedupe26(((initialStudents && initialStudents.length > 0)
        ? initialStudents
        : (students || [])).filter(s => isDispatchQueueStudentLive(s))); // Round10: prop list too

      // N9-L3: 'all' mode builds each student's report from the group's
      // latest COMPLETED-or-reported lesson (the
      // findLatestEligiblePreviousLesson rule) — never the newest stored
      // lesson, which is often a future scheduled one (no report → a
      // near-empty message) or a cancelled one (stale report text sent
      // as if current). The end-of-today probe includes lessons completed
      // today. Students with no such lesson have no report to send and
      // are left out of the queue (counted below).
      const skippedNoReport: Student[] = [];
      const resolvedBaseList: Student[] = [];
      baseList.forEach(st => {
        if (lesson) {
          addLessonForStudent(st.id, lesson);
          resolvedBaseList.push(st);
        } else if (st.groupId) {
          const grpLesson = findLatestEligiblePreviousLesson(
            // Integrator CrossB: specify the student so their own
            // private lesson still counts as their report source,
            // while a classmate's private lesson never does (the
            // util enforces this now; pre-filter kept harmless).
            { groupId: st.groupId, studentId: st.id, studentName: st.name, date: getLocalDateStr(), time: '23:59' } as Lesson,
            (lessons || []).filter(l => !l.studentId || l.studentId === st.id),
            { requireCompletedOrReported: true }
          );
          if (grpLesson) {
            addLessonForStudent(st.id, grpLesson);
            resolvedBaseList.push(st);
          } else {
            skippedNoReport.push(st);
          }
        } else {
          addLessonForStudent(st.id, fallbackSyntheticLesson);
          resolvedBaseList.push(st);
        }
      });

      return { queueStudents: resolvedBaseList, studentLessonMap: sMap, studentLessonsMap: sLessonsMap, skippedNoReportStudents: skippedNoReport };
    }

    // Mode: SPECIFIC DAY SELECTED
    if (activeLessonsForDay.length > 0) {
      const studentIdSet = new Set<string>();
      const resolvedList: Student[] = [];

      activeLessonsForDay.forEach(ls => {
        let lessonStudents: Student[] = [];
        // Review21: studentId wins over groupId — a 1:1 lesson carries
        // the student's groupId, and expanding it put every classmate's
        // parent in the queue for a private lesson.
        if (ls.studentId) {
          const st = (students || []).find(s => isDispatchQueueStudentLive(s) && trimId26(s.id) === trimId26(ls.studentId));
          if (st) lessonStudents = [st];
        } else if (ls.groupId) {
          // Review20 #23: a held lesson's own attendance/report keys
          // are the membership of THAT day — a student who joined
          // today must not appear in yesterday's queue, and one who
          // left must not vanish from a report they earned. Only
          // when no snapshot exists fall back to current membership.
          const snapshotIds = [
            ...Object.keys(ls.report?.studentAttendance || {}),
            ...Object.keys((ls as any).attendance || {})
          ].map(id => trimId26(id)).filter(Boolean);
          // Biweekly off-week members are not in this lesson's queue
          // (morning/report), unless explicit attendance snapshot
          // membership above proves they were in THIS lesson.
          const snapshotIdSet = new Set(snapshotIds);
          const currentMemberIds = dedupe26(students || [])
            .filter(s => isDispatchQueueStudentLive(s) && trimId26(s.groupId) === trimId26(ls.groupId)
              && (snapshotIdSet.has(trimId26(s.id)) || !ls.date || isStudentMatchingLessonWeek(s.scheduleRecurrence, ls.date)))
            .map(s => trimId26(s.id));
          // Pass2 #2: partial snapshot (1 edited student) unions with
          // current membership instead of hiding the rest of the group.
          const memberIds = new Set(resolveDispatchQueueStudentIds(snapshotIds, currentMemberIds));
          lessonStudents = dedupe26(students || []).filter(
            s => isDispatchQueueStudentLive(s) && memberIds.has(trimId26(s.id))
          );
        } else if (ls.studentName) {
          const st = (students || []).find(s => isDispatchQueueStudentLive(s) && normTok26(s.name) === normTok26(ls.studentName));
          if (st) lessonStudents = [st];
        }

        lessonStudents.forEach(st => {
          addLessonForStudent(st.id, ls);
          if (!studentIdSet.has(st.id)) {
            studentIdSet.add(st.id);
            resolvedList.push(st);
          }
        });
      });

      // Review20 #2: an explicit selection is respected even when it
      // intersects nothing — falling back to the whole day's queue
      // could send to parents who were never selected.
      if (initialStudents && initialStudents.length > 0) {
        const allowedIds = new Set(initialStudents.map(s => trimId26(s.id)));
        const filtered = resolvedList.filter(s => allowedIds.has(trimId26(s.id)));
        return { queueStudents: filtered, studentLessonMap: sMap, studentLessonsMap: sLessonsMap };
      }

      return { queueStudents: resolvedList, studentLessonMap: sMap, studentLessonsMap: sLessonsMap };
    }

    // No lessons on this day
    return { queueStudents: [], studentLessonMap: sMap, studentLessonsMap: sLessonsMap };
  }, [effectiveDateStr, activeLessonsForDay, initialStudents, students, lessons, lesson, fallbackSyntheticLesson]);

  // 6. Persistence Queue Key
  // Morning mode uses its own key space so morning progress can never be
  // mistaken for parent-report progress (and vice versa).
  // X-P2-19: the key is built from a hash of the student ids (see
  // buildQueueProgressKey), NOT from the raw student count — the old
  // `students_all_${n}` key wiped all send progress whenever the count
  // changed and collided between different selections with the same
  // count, and the bare `date_X` key was shared by every lesson of the
  // day. Same selection → same key; different selection → different key.
  const studentIdsHash = useMemo(
    () => hashQueueStudentIds(queueStudents.map(s => s.id)),
    [queueStudents]
  );

  // 7. State
  // Morning mode is always the reminder template.
  const [templateType, setTemplateType] = useState<QueueTemplateType>(morningMode ? 'reminder' : defaultTemplate);
  const [customTemplateText, setCustomTemplateText] = useState<string>(
    'السلام عليكم ورحمة الله وبركاته يا فندم 👋\nحبيت أبلغ حضرتك بتقرير حصة الألماني لـ {اسم_الطالب} 🇩🇪:\n• التاريخ: {التاريخ}\n• اللي اتشرح: {الشرح}\n• الهومورك: {الواجب}\nمع تحيات: {اسم_المعلم}'
  );
  const [recipientTarget, setRecipientTarget] = useState<'parent' | 'student'>('parent');
  // F-P2-3 — morning mode is parent-only: the morning store and the
  // button's hide check are keyed by the PARENT contact
  // (isMorningConfirmDone reads targetRecipient='parent'). If a morning
  // send were recorded under a student:<phone> key, the button would
  // stay visible all day. The switcher is disabled in morning mode (see
  // below) and every morning-mode path reads this effective recipient,
  // so a morning send can never land under the student key.
  const effectiveRecipientTarget = morningMode ? 'parent' : recipientTarget;
  // Review20 #15: progress key scoped by recipient + template, so
  // sending the report to the parent never marks the student (or a
  // different template) as sent.
  const queueKey = useMemo(() => buildQueueProgressKey({
    morningMode,
    dateStr: effectiveDateStr,
    sessionId: selectedSessionId,
    lessonId: lesson?.id,
    groupId: targetGroup?.id,
    studentIds: queueStudents.map(s => s.id),
    recipientTarget: effectiveRecipientTarget,
    templateType
  }), [effectiveDateStr, selectedSessionId, lesson?.id, targetGroup?.id, studentIdsHash, morningMode, effectiveRecipientTarget, templateType]);
  // F-P2-2 — busy guard for the send flow (ref + state mirror): the ref
  // flips synchronously before the first await, so a fast double-click
  // (or Ctrl+Enter twice) cannot start a second clipboard/file/wa.me
  // round while one is in flight; the state disables the send button.
  const isSendingRef = useRef(false);
  const [isSending, setIsSending] = useState(false);
  // Same pattern for the A5 payment-reminder send (2026-12-01): it had no
  // guard at all — a fast double-click opened two wa.me tabs, and a second
  // reminder could overwrite the first one's pending confirmation, so the
  // first was never recorded as sent.
  const paymentReminderSendingRef = useRef(false);
  // Army10 two-lessons-today: lessons confirmed sent this session
  // (projected lessons write no dispatch record, so the store alone
  // cannot tell lesson A is done while lesson B is still pending).
  const sessionConfirmedLessonIdsRef = useRef<Set<string>>(new Set());
  const [isSendingPaymentReminder, setIsSendingPaymentReminder] = useState(false);
  const [activeFilter, setActiveFilter] = useState<'all' | 'pending' | 'sent' | 'skipped' | 'noNumber'>('all');
  
  // Sent & Skipped state
  const [sentMap, setSentMap] = useState<Record<string, string>>({}); // studentId -> timestamp
  const [skippedSet, setSkippedSet] = useState<Set<string>>(new Set());
  const [currentIndex, setCurrentIndex] = useState<number>(0);
  const [copiedNotice, setCopiedNotice] = useState<boolean>(false);
  // Idea 12 — per-row "copy only": which row just copied (for its ✓ tick).
  const [copiedStudentId, setCopiedStudentId] = useState<string | null>(null);
  // BUG-07 fix: opening WhatsApp is NOT a send. After wa.me opens, the
  // teacher must explicitly confirm the message was actually sent before
  // anything is recorded as "sent". Pending = waiting for that confirm.
  const [pendingSendConfirm, setPendingSendConfirm] = useState<{
    studentId: string;
    studentName: string;
    lessonId: string;
    dateStr: string;
    recipient: 'parent' | 'student';
    timeStr: string;
    /** Set when the send came from an MCP-queued outbox entry (see the
     *  pending-dispatch section): handleConfirmSent clears that entry. */
    pendingDispatchId?: string;
    pendingDispatchKind?: PendingDispatchKind;
    /** Calendar #4: captured at send time — confirm must mark the
     * parent group/template actually sent, not whoever is active when
     * the teacher taps "yes, sent". */
    templateType?: QueueTemplateType;
    morningStudentIds?: string[];
    morningLessonKeys?: string[];
    morningParentKey?: string;
    morningDisplayName?: string;
  } | null>(null);
  // Group send — one combined message to the lesson group's WhatsApp
  // group instead of per-student sends. Same BUG-07 confirm pattern as
  // the individual send: opening WhatsApp is NOT a send.
  const [pendingGroupSendConfirm, setPendingGroupSendConfirm] = useState<{
    groupId: string;
    groupName: string;
    studentIds: string[];
    lessonKeys?: string[];
    dateStr: string;
    timeStr: string;
  } | null>(null);
  // MCP — pending dispatch outbox (prepare_parent_reports /
  // send_payment_reminder QUEUE ONLY). Loaded on open / date change;
  // the section below renders the visible entries.
  const [pendingDispatchEntries, setPendingDispatchEntries] = useState<PendingDispatchMessage[]>([]);
  // A5 — Payment reminders: sent-today state lives in its own store
  // (never in the parent-report dispatch store, never as a payment change).
  const [paymentSentToday, setPaymentSentToday] = useState<Record<string, { time: string; studentId: string }>>({});
  const [pendingPaymentConfirm, setPendingPaymentConfirm] = useState<{
    cycleId: string;
    studentId: string;
    studentName: string;
    timeStr: string;
  } | null>(null);

  // Calendar #9: ONE send-in-flight / pending-confirm guard across all
  // four send paths (main, group, pending outbox, payment reminder) —
  // two in flight meant two wa.me tabs and a clipboard holding the
  // wrong message for the paste. Refs mirror the pending states so a
  // stale keyboard closure cannot slip past.
  const pendingConfirmRef = useRef({ send: false, group: false, payment: false });
  useEffect(() => {
    pendingConfirmRef.current = {
      send: Boolean(pendingSendConfirm),
      group: Boolean(pendingGroupSendConfirm),
      payment: Boolean(pendingPaymentConfirm)
    };
  }, [pendingSendConfirm, pendingGroupSendConfirm, pendingPaymentConfirm]);
  const anySendBusy = () =>
    isSendingRef.current || paymentReminderSendingRef.current || isSending || isSendingPaymentReminder ||
    pendingConfirmRef.current.send || pendingConfirmRef.current.group || pendingConfirmRef.current.payment ||
    Boolean(pendingSendConfirm) || Boolean(pendingGroupSendConfirm) || Boolean(pendingPaymentConfirm);

  useEffect(() => {
    if (!isOpen) return;
    setPaymentSentToday(getPaymentRemindersSentForDate(getLocalDateStr()));
    setPendingPaymentConfirm(null);
  }, [isOpen]);
  // MCP — pending dispatch outbox: read on open and whenever the
  // selected date changes. Read-only: loading never sends or clears
  // anything; the teacher sends or skips each entry by hand below.
  useEffect(() => {
    if (!isOpen) return;
    setPendingDispatchEntries(getPendingDispatchMessages());
  }, [isOpen, effectiveDateStr]);
  // BUG-07/F1 fix: a failed save-to-phone must surface instead of a dead click.
  const [saveError, setSaveError] = useState<string | null>(null);
  const [editedPreviewText, setEditedPreviewText] = useState<string>('');
  const [isEditingActiveMessage, setIsEditingActiveMessage] = useState<boolean>(false);
  // Review 13 #62: edited text is kept per student+template+recipient
  // — switching away and back must not silently discard the edit.
  const editedByKeyRef = useRef<Map<string, string>>(new Map());

  // Sync to localStorage
  const syncToStorage = (newSent: Record<string, string>, newSkipped: Set<string>) => {
    saveQueueProgress(queueKey, {
      sentStudentIds: Object.keys(newSent),
      skippedStudentIds: Array.from(newSkipped),
      timestamps: newSent,
      lastActiveStudentId: queueStudents[currentIndex]?.id
    });
  };

  // Army10 two-lessons-today (report mode): a student is only "sent"
  // when EVERY lesson of theirs in this queue was dispatched; the
  // active lesson is their first unsent one, so lesson A's report can
  // never silently swallow lesson B's.
  const lessonsForQueueStudent = (st: Student): Lesson[] =>
    studentLessonsMap[st.id]?.length ? studentLessonsMap[st.id] : [studentLessonMap[st.id] || fallbackSyntheticLesson];
  const dispatchedInfoForLesson = (st: Student, ls: Lesson, templateOverride?: QueueTemplateType, recipientOverride?: 'parent' | 'student') => {
    // FIX165-B: scoped session check — recipient/template switches in
    // the open queue must re-offer the lesson for the new scope.
    const scopeRecipient = recipientOverride || effectiveRecipientTarget;
    const scopeTemplate = templateOverride || templateType;
    if (sessionConfirmedLessonIdsRef.current.has(sessionConfirmedKey(st.id, ls.id, scopeRecipient, scopeTemplate))) {
      return { isSent: true, time: undefined as string | undefined };
    }
    return isStudentReportDispatched(st.id, {
      lessonId: ls?.id,
      dateStr: effectiveDateStr === 'all' ? ls?.date : effectiveDateStr,
      lessonDispatchedStudents: scopeRecipient === 'parent' && scopeTemplate !== 'reminder'
        ? ls?.whatsAppDispatchedStudents : undefined,
      target: scopeRecipient,
      templateType: scopeTemplate
    });
  };
  const allLessonsDispatched = (st: Student, templateOverride?: QueueTemplateType): boolean =>
    lessonsForQueueStudent(st).every(ls => dispatchedInfoForLesson(st, ls, templateOverride).isSent);
  const firstUnsentLesson = (st: Student): Lesson => {
    const list = lessonsForQueueStudent(st);
    return list.find(ls => !dispatchedInfoForLesson(st, ls).isSent) || list[list.length - 1] || fallbackSyntheticLesson;
  };

  // 8. Cross-Modal Sent Synchronization
  useEffect(() => {
    if (!isOpen) return;

    const saved = getSavedQueueProgress(queueKey);
    const initialSent: Record<string, string> = { ...(saved.timestamps || {}) };
    saved.sentStudentIds.forEach(id => {
      if (!initialSent[id]) initialSent[id] = 'سابقاً';
    });

    if (morningMode) {
      // Morning mode: sent state lives ONLY in the separate morning store
      // (keyed by parent contact). The parent-report dispatch store is
      // never consulted here — a sent report must not mark a morning
      // reminder as sent, and vice versa.
      const morningSent = getMorningSentForDate(
        effectiveDateStr === 'all' ? getLocalDateStr() : effectiveDateStr
      );
      // Review20 #5: a student counts as morning-sent only when ALL
      // their lessons today were covered by a sent message.
      queueStudents.forEach(st => {
        const keys = (studentLessonsMap[st.id] || []).map(ls => morningLessonKey(st.id, ls.id));
        if (keys.length > 0 && isMorningCoverageComplete(morningSent, keys) && !initialSent[st.id]) {
          initialSent[st.id] = 'تم مسبقاً';
        }
      });
    } else {
      // Check each student against the dispatch store: sent only when
      // ALL their lessons today were dispatched (two-lessons-today).
      // Saved queue progress alone cannot mark a multi-lesson student
      // sent — it may predate the second lesson.
      queueStudents.forEach(st => {
        const infos = lessonsForQueueStudent(st).map(ls => dispatchedInfoForLesson(st, ls));
        if (infos.length > 0 && infos.every(i => i.isSent)) {
          if (!initialSent[st.id]) {
            initialSent[st.id] = [...infos].reverse().find(i => i.time)?.time || 'تم مسبقاً';
          }
        } else if (lessonsForQueueStudent(st).length > 1) {
          delete initialSent[st.id];
        }
      });
    }

    setSentMap(initialSent);
    setSkippedSet(new Set(saved.skippedStudentIds || []));

    // Find first non-sent student
    const firstPendingIdx = queueStudents.findIndex(
      s => !initialSent[s.id] && !saved.skippedStudentIds?.includes(s.id)
    );
    if (firstPendingIdx >= 0) {
      setCurrentIndex(firstPendingIdx);
    } else {
      setCurrentIndex(0);
    }
  }, [isOpen, queueKey, queueStudents, effectiveDateStr, studentLessonMap, studentLessonsMap, fallbackSyntheticLesson, morningMode, effectiveRecipientTarget, templateType]);

  // 9. Live Listener for Real-Time Dispatch Events from outside modals
  useEffect(() => {
    if (!isOpen) return;

    if (morningMode) {
      // Morning mode listens ONLY to morning-reminder events (detail carries
      // the whole merged parent group). Report dispatches must not mark
      // morning rows as sent.
      const handleMorningDispatch = (e: any) => {
        const detail = e.detail;
        if (!detail || !Array.isArray(detail.studentIds)) return;
        // Army10: an external morning send for another date, or for
        // students outside this queue, must not mark rows here.
        const queueDate = effectiveDateStr === 'all' ? getLocalDateStr() : effectiveDateStr;
        if (detail.dateStr && detail.dateStr !== queueDate) return;
        const queueIds = new Set(queueStudents.map(st => st.id));
        setSentMap(prev => {
          const updated = { ...prev };
          let changed = false;
          detail.studentIds.filter((stId: string) => queueIds.has(stId)).filter((stId: string) => {
            // A merged message covering only one of two lessons today
            // must not mark the student fully morning-sent.
            if (!Array.isArray(detail.lessonKeys) || detail.lessonKeys.length === 0) return true;
            const mine = (studentLessonsMap[stId] || []).map(ls => morningLessonKey(stId, ls.id));
            return mine.every(k => detail.lessonKeys.includes(k));
          }).forEach((stId: string) => {
            if (!updated[stId]) {
              updated[stId] = detail.timeStr || detail.time || 'الآن';
              changed = true;
            }
          });
          if (!changed) return prev;
          syncToStorage(updated, skippedSet);
          return updated;
        });
      };
      window.addEventListener('gluck_morning_reminder_sent', handleMorningDispatch);
      return () => window.removeEventListener('gluck_morning_reminder_sent', handleMorningDispatch);
    }

    const handleExternalDispatch = (e: any) => {
      const detail = e.detail;
      if (!detail || !detail.studentId) return;
      // Army10 external-dispatch marking: only a dispatch for THIS
      // queue's student + lesson + date + recipient + template marks
      // the row. A report sent from the lesson modal for yesterday, to
      // the student, or with another template used to mark today's
      // parent-report queue row sent.
      const st = queueStudents.find(q => q.id === detail.studentId);
      if (!st) return;
      if (detail.target && detail.target !== effectiveRecipientTarget) return;
      if (detail.templateType && detail.templateType !== templateType) return;
      const stLessons = lessonsForQueueStudent(st);
      if (detail.lessonId && !stLessons.some(ls => ls.id === detail.lessonId)) return;
      if (!detail.lessonId && stLessons.length > 1) return;
      if (detail.dateStr && effectiveDateStr !== 'all' && detail.dateStr !== effectiveDateStr) return;
      if (detail.dateStr && effectiveDateStr === 'all' &&
          !stLessons.some(ls => ls.date === detail.dateStr)) return;
      // Two lessons today: mark sent only once every lesson is done.
      if (!allLessonsDispatched(st)) return;
      setSentMap(prev => {
        if (prev[detail.studentId]) return prev;
        const updated = { ...prev, [detail.studentId]: detail.timeStr || detail.time || 'الآن' };
        syncToStorage(updated, skippedSet);
        return updated;
      });
    };

    window.addEventListener('gluck_whatsapp_dispatched', handleExternalDispatch);
    return () => window.removeEventListener('gluck_whatsapp_dispatched', handleExternalDispatch);
  }, [isOpen, skippedSet, morningMode, queueStudents, studentLessonMap, studentLessonsMap, fallbackSyntheticLesson, effectiveDateStr, effectiveRecipientTarget, templateType]);

  const activeStudent: Student | undefined = queueStudents[currentIndex];
  const activeStudentLesson: Lesson = activeStudent
    ? (morningMode ? (studentLessonMap[activeStudent.id] || fallbackSyntheticLesson) : firstUnsentLesson(activeStudent))
    : fallbackSyntheticLesson;

  // --- Morning mode: canonical meeting links per lesson (Zoom / Meet) ---
  // Resolved with the same authoritative resolver as LessonReminderModal,
  // so an online lesson never shows a stale or hand-typed link.
  const morningMeetingLinks = useMemo(() => {
    if (!morningMode) return {} as Record<string, string>;
    const links: Record<string, string> = {};
    activeLessonsForDay.forEach((ls) => {
      const grp = (groups || []).find(g => g.id === ls.groupId) || targetGroup;
      // N22: only resolve a Zoom link for effectively-online lessons (R1-7)
      // — a lesson mistyped 'online' for an offline group has no session.
      if (!isEffectivelyOnlineLesson(ls, grp)) return;
      try {
        const status = resolveCanonicalZoomLinkStatus({
          group: grp ?? null,
          groupId: ls.groupId,
          lesson: ls,
          groupWeeklySessions
        });
        if (status.url) links[ls.id] = status.url;
      } catch {
        // No link — the send gate below will warn instead of failing.
      }
    });
    return links;
  }, [morningMode, activeLessonsForDay, groups, targetGroup, groupWeeklySessions]);

  // --- Morning mode: the active student's merged parent group ---
  // Siblings sharing one resolved parent contact get ONE merged message.
  const morningParentKey = useMemo(
    () => (morningMode && activeStudent ? getMorningParentKey(activeStudent, effectiveRecipientTarget) : ''),
    [morningMode, activeStudent, effectiveRecipientTarget]
  );

  const morningGroupEntries: MorningReminderEntry[] = useMemo(() => {
    if (!morningMode || !activeStudent) return [];
    // R1-9: one entry per (student, lesson) — a student with two lessons
    // today gets BOTH times confirmed, not just the last one. The merged
    // message builder sorts by time and renders one block per entry.
    return queueStudents
      .filter(st => getMorningParentKey(st, effectiveRecipientTarget) === morningParentKey)
      .flatMap(st => {
        const lessonsForStudent = studentLessonsMap[st.id] || [studentLessonMap[st.id] || fallbackSyntheticLesson];
        return lessonsForStudent.map(ls => {
          const grp = (groups || []).find(g => g.id === ls.groupId) || targetGroup;
          const onlineHw = resolveLinkedOnlineHomeworkForLesson(ls, syncedAssignments, { currentOwnerUid });
          return {
            student: st,
            lesson: ls,
            group: grp,
            meetingLink: morningMeetingLinks[ls.id] || '',
            // Finance #5: previous lesson's homework, like group send.
            previousHomework: findReminderPreviousHomework((lessons || []).filter(l => !l.studentId || l.studentId === st.id), ls, ls.groupId, st.id), // CrossB
            onlineHomeworkTitle: onlineHw?.title,
            onlineHomeworkShareUrl: onlineHw?.isValid ? onlineHw.shareUrl : null
          };
        });
      });
  }, [morningMode, activeStudent, queueStudents, effectiveRecipientTarget, morningParentKey, studentLessonMap, studentLessonsMap, fallbackSyntheticLesson, groups, targetGroup, morningMeetingLinks, lessons, syncedAssignments, currentOwnerUid]);

  // --- Morning mode: online lesson without a synced meeting link ---
  // Same gate as LessonReminderModal: warn (amber) and block the send.
  // F-P2-1 — gate on the WHOLE merged parent group, not just the active
  // student: any online lesson of any sibling without a synced link
  // blocks the send, so no child in the merged message can silently
  // lose its link line (the builder now also marks a missing link
  // explicitly instead of dropping the line).
  const morningZoomBlockedEntries = useMemo(
    () => (morningMode
      ? morningGroupEntries.filter(e => isEffectivelyOnlineLesson(e.lesson, e.group) && !e.meetingLink)
      : []),
    [morningMode, morningGroupEntries]
  );
  const morningZoomBlocked = morningZoomBlockedEntries.length > 0;
  // R1-9: distinct names — one student with two link-less lessons is named once.
  const morningZoomBlockedNames = [...new Set(morningZoomBlockedEntries.map(e => e.student.name))].join('، ');

  // --- Group send: the active lesson's whole WhatsApp group ---
  // Every queue student whose lesson belongs to the active lesson's
  // group (one WhatsApp group per lesson group — Group.whatsAppGroupLink,
  // the same stored invite link LessonReminderModal opens). Only students
  // still pending in this queue are listed: already-sent or skipped
  // members are never re-covered, so a group send can never double-count
  // them. The combined message is one reminder block per child (same
  // merged format as the siblings message) and NEVER carries portal
  // links (1:1 only — privacy: the group chat is visible to other
  // parents). 'all' mode is excluded: its lessons span many days, so a
  // single "today's times" group message would be wrong there.
  const activeLessonGroup = useMemo(() => {
    const gid = activeStudentLesson.groupId;
    if (gid) {
      const found = (groups || []).find(g => g.id === gid);
      if (found) return found;
    }
    return targetGroup;
  }, [activeStudentLesson, groups, targetGroup]);

  // Canonical meeting link for one lesson, in both modes (morning mode
  // reads the pre-resolved morning map; otherwise the same resolver).
  const resolveLessonMeetingLink = useCallback((ls: Lesson): string => {
    // N22: same gate as morningMeetingLinks above — no link is resolved
    // for an effectively-offline lesson (R1-7).
    const grp = (groups || []).find(g => g.id === ls.groupId) || targetGroup;
    if (!isEffectivelyOnlineLesson(ls, grp)) return '';
    if (morningMode) return morningMeetingLinks[ls.id] || '';
    try {
      return resolveCanonicalZoomLinkStatus({
        group: grp ?? null,
        groupId: ls.groupId,
        lesson: ls,
        groupWeeklySessions
      }).url || '';
    } catch {
      return '';
    }
  }, [morningMode, morningMeetingLinks, groups, targetGroup, groupWeeklySessions]);

  // Review20 #6: same gate for the reminder template in report mode.
  const reminderZoomBlocked = !morningMode && templateType === 'reminder' && Boolean(activeStudent) &&
    isEffectivelyOnlineLesson(activeStudentLesson, activeLessonGroup) &&
    !resolveLessonMeetingLink(activeStudentLesson);
  const groupSendEntries: MorningReminderEntry[] = useMemo(() => {
    // Review21: a private lesson (studentId set, groupId carried) is
    // never a group send, and a classmate's private slot at the same
    // time never joins the group message.
    if (!activeStudent || !activeLessonGroup || effectiveDateStr === 'all' || activeStudentLesson.studentId) return [];
    const gid = activeLessonGroup.id;
    // Review20 #22: search ALL of the student's lessons today (the
    // last-lesson map dropped a morning group lesson when a private
    // lesson followed), and only the active lesson's slot — a group
    // with two times today is confirmed per slot, not in one message
    // naming one time for both.
    return queueStudents
      .filter(st => !sentMap[st.id] && !skippedSet.has(st.id))
      .flatMap(st => {
        const slotLessons = (studentLessonsMap[st.id] || [studentLessonMap[st.id]])
          .filter((ls): ls is Lesson => Boolean(ls) && !ls.studentId && ls.groupId === gid &&
            (ls.id === activeStudentLesson.id || ls.time === activeStudentLesson.time));
        return slotLessons.slice(0, 1).map(ls => ({
          student: st,
          lesson: ls,
          group: activeLessonGroup,
          meetingLink: resolveLessonMeetingLink(ls)
        }));
      });
  }, [activeStudent, activeLessonGroup, effectiveDateStr, queueStudents, studentLessonMap, studentLessonsMap, activeStudentLesson, sentMap, skippedSet, resolveLessonMeetingLink]);

  // Same Zoom-link gate as the individual morning send, scoped to the
  // group: any online lesson of the group without a synced link blocks
  // the group send, so no child in the group message can silently lose
  // its link line.
  const groupSendZoomBlockedEntries = useMemo(
    () => groupSendEntries.filter(e => isEffectivelyOnlineLesson(e.lesson, e.group) && !e.meetingLink),
    [groupSendEntries]
  );
  const groupSendZoomBlocked = groupSendZoomBlockedEntries.length > 0;
  const groupSendZoomBlockedNames = groupSendZoomBlockedEntries.map(e => getMorningStudentDisplayName(e.student, language)).join('، ');

  const groupSendMessageText = useMemo(() => {
    if (groupSendEntries.length === 0) return '';
    // Previous homework for the group message (Abdo's reference): the
    // finder searches the group's earlier lessons, time-guarded — the
    // entries alone only carry today's lesson, which has no report yet.
    const previousHomework = findReminderPreviousHomework(
      (lessons || []).filter(l => !l.studentId), // CrossB: private homework never goes to the group
      groupSendEntries[0].lesson,
      activeLessonGroup?.id,
      undefined
    );
    return buildGroupReminderMessage(groupSendEntries, profile, { language, previousHomework });
  }, [groupSendEntries, profile, language, lessons, activeLessonGroup]);

  // Label for the send button / confirm banner: in morning mode with a
  // merged sibling group, the message goes to the shared parent, not one child.
  // The name uses the SAME language-aware display name the message
  // builders use (de/en: certificateName / displayNameEn / nameEn, else
  // the stored name) — never the raw stored name: a stored Arabic name
  // ("بانا") embedded mid-German-sentence is misread at phone size as a
  // Latin name ("Lily"), while the message itself addresses "Bana".
  // Button and message can never name different recipients now.
  // R1-9: morningGroupEntries is per (student, lesson) now — the display
  // name counts DISTINCT students, so one student with two lessons is
  // never named twice.
  const morningGroupStudentNames = [...new Set(morningGroupEntries.map(e => getMorningStudentDisplayName(e.student, language)))];
  const sendTargetDisplayName = morningMode && morningGroupStudentNames.length > 1
    ? _t(
        `ولي أمر ${morningGroupStudentNames.join(' و ')}`,
        `the parent of ${morningGroupStudentNames.join(' & ')}`,
        `die Eltern von ${morningGroupStudentNames.join(' & ')}`
      )
    : activeStudent ? getMorningStudentDisplayName(activeStudent, language) : '';

  // Resolve message for any queue student (strictly isolated personal
  // previous HW result + valid current HW short link). Shared by the active
  // preview and by the per-row "copy only" action (idea 12), so a row copy
  // builds exactly the text that student would be sent — without opening
  // WhatsApp and without marking anything as sent.
  const buildMessageTextForStudent = useCallback((st: Student, lesson: Lesson): string => {
    // Morning mode: one merged confirmation for the whole parent group
    // (all siblings on the same parent contact), Zoom/Meet link included
    // for online lessons. No report/homework-link resolution here — the
    // morning message is about the time, not the report.
    if (morningMode) {
      const rowParentKey = getMorningParentKey(st, effectiveRecipientTarget);
      // R1-9: one entry per (student, lesson) — a student with two lessons
      // today lists BOTH times in the one merged confirmation.
      const rowGroupEntries: MorningReminderEntry[] = queueStudents
        .filter(other => getMorningParentKey(other, effectiveRecipientTarget) === rowParentKey)
        .flatMap(other => {
          const lessonsForStudent = studentLessonsMap[other.id] || [studentLessonMap[other.id] || fallbackSyntheticLesson];
          return lessonsForStudent.map(ls => {
            const grp = (groups || []).find(g => g.id === ls.groupId) || targetGroup;
            const onlineHw = resolveLinkedOnlineHomeworkForLesson(ls, syncedAssignments, { currentOwnerUid });
            return {
              student: other,
              lesson: ls,
              group: grp,
              meetingLink: morningMeetingLinks[ls.id] || '',
              previousHomework: findReminderPreviousHomework((lessons || []).filter(l => !l.studentId || l.studentId === other.id), ls, ls.groupId, other.id), // CrossB
              onlineHomeworkTitle: onlineHw?.title,
              onlineHomeworkShareUrl: onlineHw?.isValid ? onlineHw.shareUrl : null
            };
          });
        });
      return buildMorningReminderMessage(rowGroupEntries, profile, { language, portalTokensByStudent });
    }
    const currentHw = resolveLinkedOnlineHomeworkForLesson(lesson, syncedAssignments, {
      currentOwnerUid
    });
    const prevEligibleLesson = findLatestEligiblePreviousLesson(
      {
        ...lesson,
        studentId: st.id,
        studentName: st.name
      },
      (lessons || []).filter(l => !l.studentId || l.studentId === st.id), // CrossB: no classmate private previous lesson
      { requireCompletedOrReported: true }
    );
    const prevHw = prevEligibleLesson?.report?.onlineHomeworkAssignmentId
      ? resolveLinkedOnlineHomeworkForLesson(prevEligibleLesson, syncedAssignments, {
          currentOwnerUid
        })
      : null;
    const prevPersonal =
      prevHw?.assignment && prevHw.status !== 'unauthorized'
        ? resolveStudentPersonalOnlineHomeworkResult(
            prevHw.assignment,
            syncedSubmissions,
            st,
            prevEligibleLesson,
            { currentOwnerUid }
          )
        : null;
    const previousOnlineResultLines =
      prevPersonal && !prevPersonal.wasAbsent
        // N9-L10: the previous-homework lines follow the message
        // language (were hardcoded Arabic in en/de reports).
        ? formatStudentPersonalPreviousHwLines(prevPersonal, language)
        : [];

    return buildQueueMessageForStudent(st, lesson, profile, {
      templateType,
      customTemplate: customTemplateText,
      // N9-L19: {المجموعة} must be THIS student's own group, not the
      // modal-level group (wrong group — or none — in multi-group day
      // queues and 'all' mode).
      group: (groups || []).find(g => g.id === lesson.groupId) || targetGroup,
      // N9-L10: pass the message language through (it defaulted to 'ar'
      // here, so the previous-homework status line stayed Arabic in
      // en/de reports).
      language,
      targetRecipient: recipientTarget,
      onlineHomeworkTitle: currentHw?.title,
      onlineHomeworkShareUrl: currentHw?.isValid ? currentHw.shareUrl : null,
      previousOnlineResultLines,
      // Review20 #6: the reminder template needs the meeting link
      // (and previous homework) outside morning mode too.
      meetingLink: resolveLessonMeetingLink(lesson),
      previousHomework: findReminderPreviousHomework((lessons || []).filter(l => !l.studentId || l.studentId === st.id), lesson, lesson.groupId, st.id), // CrossB
      portalToken: portalTokenForStudent(st.id)
    });
  }, [
    profile,
    templateType,
    customTemplateText,
    targetGroup,
    recipientTarget,
    syncedAssignments,
    syncedSubmissions,
    currentOwnerUid,
    lessons,
    morningMode,
    queueStudents,
    studentLessonMap,
    studentLessonsMap,
    fallbackSyntheticLesson,
    groups,
    morningMeetingLinks,
    resolveLessonMeetingLink,
    language,
    portalTokensByStudent,
    portalTokenForStudent
  ]);

  const activeMessageText = useMemo(() => {
    if (!activeStudent) return '';
    return buildMessageTextForStudent(activeStudent, activeStudentLesson);
  }, [activeStudent, activeStudentLesson, buildMessageTextForStudent]);

  // P1-1 — portal-link coverage for the queue (X of Y students have a
  // link), shown next to the preview so Abdo sees it like the report
  // screen's bulk coverage. The link line itself is already inside the
  // preview text (appended by the message builders).
  const portalLinkCoverage = useMemo(() => {
    const withLink = queueStudents.filter(st => !!portalTokenForStudent(st.id)).length;
    return { withLink, total: queueStudents.length };
  }, [queueStudents, portalTokenForStudent]);

  // MCP — pending outbox entries for the date on screen (all dates in
  // 'all' mode, none in morning mode). The section below renders these.
  const visiblePendingDispatch = useMemo(
    () => getVisiblePendingDispatchMessages(pendingDispatchEntries, {
      dateStr: effectiveDateStr,
      morningMode
    }),
    [pendingDispatchEntries, effectiveDateStr, morningMode]
  );

  const editedMessageKey = `${activeStudent?.id || ''}|${activeStudentLesson.id}|${activeStudentLesson.date || effectiveDateStr}|${templateType}|${recipientTarget}`;
  // Restore this student/template/recipient's edit (if any) on switch,
  // during render so the previous student's edit is never sendable
  // for the new student, even for one frame.
  const [lastEditedMessageKey, setLastEditedMessageKey] = useState(editedMessageKey);
  if (editedMessageKey !== lastEditedMessageKey) {
    setLastEditedMessageKey(editedMessageKey);
    const saved = editedByKeyRef.current.get(editedMessageKey);
    setIsEditingActiveMessage(Boolean(saved));
    setEditedPreviewText(saved || '');
  }

  // Idea 13 — one contact resolution for the whole queue, honouring the
  // current recipient target exactly like the send button does: when the
  // target is the student, the student's own phone/username is tried first
  // (falling back to the parent); otherwise the parent contact. The
  // "without number" filter, the row's "بدون رقم" label and the send
  // button's disabled state all read this, so they can never disagree.
  const getQueueStudentContact = useCallback((st: Student) => {
    if (effectiveRecipientTarget === 'student') {
      const stPhone = (st.studentPhone || st.phone || '').trim();
      return resolveStudentWhatsAppContact(st, {
        quickStudentPhone: stPhone,
        preferStudent: true,
        targetRecipient: 'student'
      });
    }
    return resolveStudentWhatsAppContact(st);
  }, [effectiveRecipientTarget]);

  // MCP — contact for one pending outbox entry. The stored message was
  // built for the parent (parent reports and payment reminders both go
  // to the parent), so this always resolves the parent contact. No
  // student on file for the entry → no contact → Send stays disabled.
  const getPendingDispatchContact = useCallback((entry: PendingDispatchMessage) => {
    const st = (students || []).find(s => s.id === entry.studentId);
    if (!st) return { contact: '', cleanForUrl: '', hasContact: false };
    // Review20 #24: MCP parent messages never go to the student.
    return resolveStudentWhatsAppContact(st, { parentOnly: true });
  }, [students]);

  // Counts & Progress
  const totalCount = queueStudents.length;
  // S8-132 (eighth review): sent/skipped counters intersect the QUEUE.
  // sentMap can hold every morning recipient of the day (or saved
  // progress from another queue), so the raw size could exceed the
  // queue total and the all-sent state never showed.
  const queueStudentIds = new Set(queueStudents.map(st => st.id));
  const sentCount = Object.keys(sentMap).filter(id => queueStudentIds.has(id)).length;
  const skippedCount = [...skippedSet].filter(id => queueStudentIds.has(id)).length;
  const resolvedCount = queueStudents.filter(st => sentMap[st.id] || skippedSet.has(st.id)).length;
  const pendingCount = Math.max(0, totalCount - resolvedCount);
  const noNumberCount = queueStudents.filter(st => !getQueueStudentContact(st).hasContact).length;
  const percentComplete = totalCount > 0 ? Math.round((sentCount / totalCount) * 100) : 0;
  // Success-card truth (2026-12-02, Abdo's screenshot): "Alle Berichte
  // gesendet!" must only claim a full SEND. Skipped students used to count
  // as done, so an all-skipped queue showed "all sent" with 0 sent.
  const isAllSent = totalCount > 0 && sentCount === totalCount;
  // S8-65: warn when the active report would be built from a projected
  // or synthetic lesson (no stored lesson/report exists for it).
  const activeLessonIsProjected = !morningMode && Boolean(activeStudent) &&
    (activeStudentLesson.id.startsWith('proj_') || activeStudentLesson.id.startsWith('queue_synthetic_'));
  const isAllResolved = totalCount > 0 && resolvedCount === totalCount;

  // Count how many were already dispatched outside
  const alreadyDispatchedCount = useMemo(() => {
    if (morningMode) {
      const morningSent = getMorningSentForDate(
        effectiveDateStr === 'all' ? getLocalDateStr() : effectiveDateStr
      );
      return queueStudents.filter(st => {
        const keys = (studentLessonsMap[st.id] || []).map(ls => morningLessonKey(st.id, ls.id));
        return keys.length > 0 && isMorningCoverageComplete(morningSent, keys);
      }).length;
    }
    return queueStudents.filter(st => allLessonsDispatched(st)).length;
  }, [queueStudents, studentLessonMap, studentLessonsMap, fallbackSyntheticLesson, effectiveDateStr, morningMode, effectiveRecipientTarget, templateType]);

  // Resolved contact for active student (same helper as the filter/rows).
  const activeContact = useMemo(() => {
    if (!activeStudent) return { contact: '', hasContact: false, isUsername: false, cleanForUrl: '' };
    return getQueueStudentContact(activeStudent);
  }, [activeStudent, getQueueStudentContact]);

  // A5 — Payment reminders: parents with a DUE payment (amountDue > 0).
  // Hidden in morning mode (confirmations only) and once reminded today.
  const duePaymentReminders = useMemo(() => {
    if (morningMode) return [];
    const all = getDuePaymentRemindersUi(students || [], groups || [], lessons || [], payments || []);
    return all.filter(cycle => !paymentSentToday[cycle.id]);
  }, [morningMode, students, groups, lessons, payments, paymentSentToday]);

  const totalDueReminderAmount = useMemo(
    () => sumDispatchDueReminderAmount(duePaymentReminders),
    [duePaymentReminders]
  );

  // A5 — Send a payment reminder for one due cycle. Same shape as the main
  // queue send (copy + wa.me + teacher confirms the actual send), but the
  // confirmation is recorded ONLY in the payment-reminder store — never as
  // a parent-report dispatch and never as a payment change.
  const handleSendPaymentReminder = async (cycle: DuePaymentCycle) => {
    const cycleStudent = (students || []).find(s => trimId26(s.id) === trimId26(cycle.studentId));
    // Archived/deleted = doesn't exist: never remind their parent.
    if (cycleStudent && !isDispatchQueueStudentLive(cycleStudent)) return;
    const contact = cycleStudent
      ? resolveStudentWhatsAppContact(cycleStudent, { parentOnly: true })
      : { contact: cycle.parentPhone || '', cleanForUrl: formatWhatsAppPhone(cycle.parentPhone || ''), hasContact: isValidWhatsAppContact(formatWhatsAppPhone(cycle.parentPhone || ''), false) };
    const phoneToUse = contact.cleanForUrl || contact.contact;
    if (!phoneToUse) return;
    // Double-send guard: a second tap while one reminder is in flight —
    // or while another reminder still waits for its "yes, sent"
    // confirmation — is ignored. The ref flips synchronously before the
    // first await, so a fast double-click cannot open a second wa.me tab.
    // The guard releases when the send finishes; the confirmation banner
    // keeps blocking further reminder sends until the teacher confirms
    // or dismisses it — otherwise the second reminder would overwrite the
    // first one's pending confirmation and the first would never be
    // recorded as sent.
    if (anySendBusy()) return;
    paymentReminderSendingRef.current = true;
    setIsSendingPaymentReminder(true);
    try {
    const textToSend = buildPaymentReminderMessage(cycle, profile, { language, portalToken: portalTokenForStudent(cycle.studentId) });
    try {
      await navigator.clipboard.writeText(textToSend);
    } catch (e) {
      console.warn('Clipboard write failed:', e);
    }
    openWhatsAppUrl(buildWhatsAppUrl(phoneToUse, textToSend));
    setPendingPaymentConfirm({
      cycleId: cycle.id,
      studentId: cycle.studentId,
      studentName: cycle.studentName,
      timeStr: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    });
    } finally {
      paymentReminderSendingRef.current = false;
      setIsSendingPaymentReminder(false);
    }
  };

  const handleConfirmPaymentReminderSent = () => {
    if (!pendingPaymentConfirm) return;
    const { cycleId, studentId, timeStr } = pendingPaymentConfirm;
    recordPaymentReminderSent(cycleId, studentId, getLocalDateStr(), timeStr);
    setPaymentSentToday(prev => ({ ...prev, [cycleId]: { time: timeStr, studentId } }));
    setPendingPaymentConfirm(null);
    try {
      playLernstudioSound('combo_ding');
    } catch {}
  };

  // Advance to next pending student
  const advanceToNextPending = (fromIdx: number, updatedSent: Record<string, string>, updatedSkipped: Set<string>) => {
    for (let i = fromIdx + 1; i < queueStudents.length; i++) {
      const st = queueStudents[i];
      if (!updatedSent[st.id] && !updatedSkipped.has(st.id)) {
        setCurrentIndex(i);
        return;
      }
    }
    for (let i = 0; i < fromIdx; i++) {
      const st = queueStudents[i];
      if (!updatedSent[st.id] && !updatedSkipped.has(st.id)) {
        setCurrentIndex(i);
        return;
      }
    }
    if (fromIdx < queueStudents.length - 1) {
      setCurrentIndex(fromIdx + 1);
    }
  };

  // SEND & ADVANCE HANDLER
  const handleSendAndAdvance = async () => {
    if (!activeStudent) return;
    // Ctrl+Enter bypassed the button's disabled state: no contact, no send.
    if (!activeContact.hasContact) return;
    if (reminderZoomBlocked) {
      inAppToast(_t('لا يوجد لينك حصة متزامن لهذه الحصة الأونلاين — زامن جلسة Zoom أولاً.', 'No synced lesson link for this online lesson — sync the Zoom session first.', 'Kein synchronisierter Link für diese Online-Stunde – Zoom-Sitzung zuerst synchronisieren.'));
      return;
    }
    // F-P2-2 — busy guard: a send already in flight (or waiting for the
    // teacher's "yes, sent" confirmation) must not start a second one —
    // a fast double-click used to open two wa.me tabs and write two
    // Morning_Reminder_*.txt files. The ref check is synchronous, so the
    // second invocation sees it before the first await yields.
    if (anySendBusy()) return;
    isSendingRef.current = true;
    setIsSending(true);
    try {
    const textToSend = isEditingActiveMessage && editedPreviewText.trim()
      ? editedPreviewText.trim()
      : activeMessageText;

    // 1. Copy to clipboard
    try {
      await navigator.clipboard.writeText(textToSend);
      setCopiedNotice(true);
      setTimeout(() => setCopiedNotice(false), 2000);
    } catch (e) {
      console.warn('Clipboard write failed:', e);
    }

    // 2. Save report to phone internal folder (Documents/Gluck_Lernstudio/Parent_Reports) BEFORE sharing to WhatsApp
    const phoneToUse = activeContact.cleanForUrl || activeContact.contact;
    const reportDate = effectiveDateStr === 'all' ? activeStudentLesson.date : effectiveDateStr;
    try {
      await saveToPhoneSubfolderAndRegister({
        title: morningMode
          ? `تذكير حصة (صباحي) ${effectiveRecipientTarget === 'student' ? 'طالب' : 'ولي أمر'}: ${activeStudent.name}`
          : `تقرير ${recipientTarget === 'student' ? 'طالب' : 'ولي أمر'} (طابور واتساب): ${activeStudent.name}`,
        // N9-L8: key the saved copy by student id — two students with the
        // same name on the same date used to overwrite each other's file
        // (two Judys on the roster).
        fileName: morningMode
          ? `Morning_Reminder_${activeStudent.id}_${activeStudent.name}_${reportDate || getLocalDateStr()}.txt`
          : `Queue_Report_${activeStudent.id}_${activeStudent.name}_${reportDate || getLocalDateStr()}.txt`,
        category: 'parent_reports',
        actionType: 'whatsapp',
        format: 'txt',
        textContent: textToSend,
        studentId: activeStudent.id,
        studentName: activeStudent.name,
        groupId: activeStudentLesson.groupId,
        groupName: activeStudentLesson.groupName || activeStudentLesson.title,
        recipientPhone: phoneToUse
      });
      setSaveError(null);
    } catch (e) {
      // F1 fix: a failed save used to abort the whole handler silently (dead
      // click). Show the error, but still open WhatsApp — the message itself
      // was already copied to the clipboard above.
      console.warn('Saving report copy to phone failed:', e);
      setSaveError(_t('تعذّر حفظ نسخة التقرير على الهاتف — يمكنك إرسال الرسالة، لكن النسخة المحفوظة غير مضمونة.', 'Could not save a copy of the report on the phone — you can still send the message, but the saved copy is not guaranteed.', 'Kopie des Berichts konnte nicht auf dem Handy gespeichert werden – du kannst die Nachricht trotzdem senden.'));
    }

    // 3. Report card image accompanies every report send (Abdo
    // 2026-12-10); morning reminders are not reports — no card.
    // Image first (share sheet), then wa.me text exactly once.
    const url = buildWhatsAppUrl(phoneToUse, textToSend);
    if (morningMode) {
      openWhatsAppUrl(url);
    } else {
      await accompanyReportSend(
        () => shareLessonReportCard({
          lesson: activeStudentLesson,
          group: activeLessonGroup,
          students: queueStudents.filter(st => lessonsForQueueStudent(st).some(ls => ls.id === activeStudentLesson.id)),
          student: activeStudent,
          mode: 'individual',
          recipientPhone: phoneToUse,
          captionText: textToSend
        }),
        () => openWhatsAppUrl(url)
      );
    }

    // BUG-07 fix: opening WhatsApp is NOT a send. Record nothing yet —
    // the teacher confirms the actual send in the banner below, and only
    // then is the student marked "sent" (see handleConfirmSent).
    const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    setPendingSendConfirm({
      studentId: activeStudent.id,
      studentName: activeStudent.name,
      lessonId: activeStudentLesson.id,
      dateStr: effectiveDateStr === 'all' ? activeStudentLesson.date : effectiveDateStr,
      recipient: effectiveRecipientTarget,
      timeStr,
      templateType,
      ...(morningMode ? {
        morningStudentIds: [...new Set(morningGroupEntries.map(e => e.student.id))],
        morningLessonKeys: morningGroupEntries.map(e => morningLessonKey(e.student.id, e.lesson.id)),
        morningParentKey,
        morningDisplayName: sendTargetDisplayName
      } : {})
    });
    } finally {
      isSendingRef.current = false;
      setIsSending(false);
    }
  };

  // GROUP SEND — one combined message to the lesson group's WhatsApp
  // group (LessonReminderModal's mechanism, reused here): copy the text,
  // then open the group's stored invite link (Group.whatsAppGroupLink),
  // or wa.me with the prefilled text when no link is stored yet so the
  // teacher picks the group by hand. Opening WhatsApp is NOT a send —
  // the teacher confirms below, and only then is the whole group marked
  // sent (see handleConfirmGroupSent).
  const handleSendGroup = async () => {
    if (!activeLessonGroup || groupSendEntries.length < 2) return;
    if (anySendBusy()) return;
    // Review 12 #16: normalize/validate the stored invite BEFORE any
    // side effect — a schemeless link opened a blank page and the
    // confirm prompt could still mark the group sent. A stored but
    // invalid link fails honestly here; no link keeps the wa.me
    // picker fallback below.
    const storedGroupLink = (activeLessonGroup.whatsAppGroupLink || '').trim();
    const groupLink = resolveGroupInviteLink(storedGroupLink);
    if (storedGroupLink && !groupLink) {
      inAppToast(_t('رابط مجموعة واتساب المحفوظ غير صالح — صحّحه من بيانات المجموعة (يجب أن يكون رابط دعوة chat.whatsapp.com) ثم حاول مرة أخرى. لم يُرسَل شيء.', 'The saved WhatsApp group link is invalid — fix it in the group details (it must be a chat.whatsapp.com invite link) and try again. Nothing was sent.', 'Der gespeicherte WhatsApp-Gruppenlink ist ungültig — bitte in den Gruppendetails korrigieren (chat.whatsapp.com-Einladungslink). Es wurde nichts gesendet.'));
      return;
    }
    isSendingRef.current = true;
    setIsSending(true);
    try {
      const textToSend = groupSendMessageText;

      // 1. Copy to clipboard. With a stored invite link the group chat
      // opens with NO text — the paste IS the message, so a failed copy
      // must stop here or stale clipboard text gets pasted and then
      // confirmed as this group's send. Without a link wa.me carries
      // the text, so a copy failure is harmless there.
      let groupCopyOk = true;
      try {
        await navigator.clipboard.writeText(textToSend);
        setCopiedNotice(true);
        setTimeout(() => setCopiedNotice(false), 2000);
      } catch (e) {
        groupCopyOk = false;
        console.warn('Clipboard write failed:', e);
      }
      if (groupLink && !groupCopyOk) {
        inAppToast(_t('تعذّر نسخ نص رسالة الجروب — انسخه يدوياً قبل فتح الجروب. لم يُفتح شيء ولم يُسجَّل إرسال.', 'Could not copy the group message — copy it manually before opening the group. Nothing was opened or recorded.', 'Gruppennachricht konnte nicht kopiert werden – bitte manuell kopieren. Nichts wurde geöffnet oder vermerkt.'));
        return;
      }

      // 2. Save one copy to the phone (same folder as queue reports)
      const reportDate = effectiveDateStr === 'all' ? activeStudentLesson.date : effectiveDateStr;
      try {
        await saveToPhoneSubfolderAndRegister({
          title: `تذكير جروب (واتساب): ${activeLessonGroup.name}`,
          fileName: `Group_Reminder_${activeLessonGroup.id}_${reportDate || getLocalDateStr()}.txt`,
          category: 'parent_reports',
          actionType: 'whatsapp',
          format: 'txt',
          textContent: textToSend,
          groupId: activeLessonGroup.id,
          groupName: activeLessonGroup.name,
          recipientPhone: ''
        });
        setSaveError(null);
      } catch (e) {
        console.warn('Saving group reminder copy to phone failed:', e);
        setSaveError(_t('تعذّر حفظ نسخة رسالة الجروب على الهاتف — يمكنك إرسال الرسالة، لكن النسخة المحفوظة غير مضمونة.', 'Could not save a copy of the group message on the phone — you can still send the message, but the saved copy is not guaranteed.', 'Kopie der Gruppennachricht konnte nicht auf dem Handy gespeichert werden – du kannst die Nachricht trotzdem senden.'));
      }

      // 3. Open the WhatsApp group (stored invite link, else wa.me with
      // the prefilled text so the teacher picks the group by hand).
      openWhatsAppUrl(groupLink ? buildWhatsAppGroupUrl(groupLink) : buildWhatsAppUrl('', textToSend));

      const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      setPendingGroupSendConfirm({
        groupId: activeLessonGroup.id,
        groupName: activeLessonGroup.name,
        studentIds: groupSendEntries.map(e => e.student.id),
        lessonKeys: groupSendEntries.map(e => morningLessonKey(e.student.id, e.lesson.id)),
        dateStr: effectiveDateStr === 'all' ? activeStudentLesson.date : effectiveDateStr,
        timeStr
      });
    } finally {
      isSendingRef.current = false;
      setIsSending(false);
    }
  };

  // CONFIRM-GROUP-SENT — runs only after the teacher confirms they
  // actually sent the group message. Marks EVERY student the group
  // message covered as sent in the queue progress (sentMap + queue
  // store), so the group is never re-offered as individuals afterwards
  // and the progress can never double-count them. Morning mode
  // additionally records one morning record PER PARENT contact (siblings
  // share one) — exactly like the merged-sibling confirm — so the
  // morning button hides once every parent is covered. Non-morning mode
  // deliberately records NO parent-report dispatch: the group message
  // is a time confirmation, not a report.
  const handleConfirmGroupSent = () => {
    if (!pendingGroupSendConfirm) return;
    const { studentIds, dateStr, timeStr } = pendingGroupSendConfirm;

    // N9-L2: in report (non-morning) mode the group message is only a
    // time reminder — confirming it must NOT mark every member's REPORT
    // as sent (sentCount / the "all sent" success card would lie, and
    // those students would never be re-offered as individuals). Only
    // morning mode marks the covered students sent.
    if (!morningMode) {
      try {
        playLernstudioSound('combo_ding');
      } catch {}

      setPendingGroupSendConfirm(null);
      return;
    }

    const groupStudents = studentIds
      .map(id => queueStudents.find(s => s.id === id))
      .filter((s): s is Student => Boolean(s));
    const coveredKeys = pendingGroupSendConfirm.lessonKeys ||
      studentIds.map(id => morningLessonKey(id, activeStudentLesson.id));
    groupMorningEntriesByParent(
      groupStudents.map(student => ({ student })),
      effectiveRecipientTarget
    ).forEach(({ parentKey, entries }) => {
      const ids = new Set(entries.map(e => e.student.id));
      recordMorningReminderSent(parentKey, entries.map(e => e.student.id), dateStr, timeStr,
        coveredKeys.filter(k => ids.has(k.split('::')[0])));
    });
    // A student with another lesson today stays pending for it.
    const sentAfter = getMorningSentForDate(dateStr);
    const newSent = { ...sentMap };
    studentIds.forEach(id => {
      const keys = (studentLessonsMap[id] || []).map(ls => morningLessonKey(id, ls.id));
      if (keys.length === 0 || isMorningCoverageComplete(sentAfter, keys)) newSent[id] = timeStr;
    });
    const newSkipped = new Set<string>(skippedSet);
    Object.keys(newSent).forEach(id => newSkipped.delete(id));
    setSentMap(newSent);
    setSkippedSet(newSkipped);
    syncToStorage(newSent, newSkipped);

    try {
      playLernstudioSound('combo_ding');
    } catch {}

    setPendingGroupSendConfirm(null);
    advanceToNextPending(currentIndex, newSent, newSkipped);
  };

  // IDEA 12 — "Copy only" for one row: copy that student's message text
  // to the clipboard WITHOUT opening WhatsApp and WITHOUT marking anything
  // as sent (no wa.me, no save-to-phone, no pendingSendConfirm, no
  // sentMap/skipped change). The teacher pastes it wherever they want.
  // The row button shows a ✓ tick for 2s as the confirmation.
  const handleCopyRowMessage = async (st: Student) => {
    // Clipboard bypass: copying another message while a send waits for
    // confirmation overwrites the text the teacher is about to paste
    // into WhatsApp (group sends rely on that paste).
    if (anySendBusy()) return;
    const lesson = morningMode ? (studentLessonMap[st.id] || fallbackSyntheticLesson) : firstUnsentLesson(st);
    const txt = buildMessageTextForStudent(st, lesson);
    try {
      await navigator.clipboard.writeText(txt);
      setCopiedStudentId(st.id);
      setTimeout(() => setCopiedStudentId(prev => (prev === st.id ? null : prev)), 2000);
    } catch (e) {
      console.warn('Clipboard write failed:', e);
    }
  };

  // MCP — send one pending outbox entry. Reuses the EXISTING send path
  // (copy + save-to-phone + wa.me), but with the STORED message text —
  // the text the MCP command built — instead of rebuilding it from the
  // lesson. Like the main queue, opening WhatsApp is NOT a send: the
  // teacher confirms the actual send in the banner, and only then does
  // handleConfirmSent clear the outbox entry.
  const handleSendPendingDispatch = async (entry: PendingDispatchMessage) => {
    // Same busy guard as the main send: no second send while one is in
    // flight or waiting for its "yes, sent" confirmation.
    if (anySendBusy()) return;
    const contact = getPendingDispatchContact(entry);
    const phoneToUse = contact.cleanForUrl || contact.contact;
    // L11 (2026-12-06): a pending entry with no parent phone used to
    // silently do nothing — the teacher tapped "send" and nothing
    // happened, with no explanation. Say so in the banner instead.
    if (!phoneToUse) {
      setSaveError(
        _t(
          `لا يوجد رقم هاتف لولي أمر ${entry.studentName || ''} — لا يمكن إرسال هذه الرسالة.`,
          `No parent phone number for ${entry.studentName || ''} — this message cannot be sent.`,
          `Keine Telefonnummer der Eltern für ${entry.studentName || ''} vorhanden – diese Nachricht kann nicht gesendet werden.`
        )
      );
      return;
    }
    isSendingRef.current = true;
    setIsSending(true);
    try {
      const textToSend = entry.message;

      // 1. Copy to clipboard
      try {
        await navigator.clipboard.writeText(textToSend);
        setCopiedNotice(true);
        setTimeout(() => setCopiedNotice(false), 2000);
      } catch (e) {
        console.warn('Clipboard write failed:', e);
      }

      // 2. Save a copy to the phone (same folder as queue reports)
      try {
        await saveToPhoneSubfolderAndRegister({
          title: entry.kind === 'payment_reminder'
            ? `تذكير دفع (MCP): ${entry.studentName}`
            : `تقرير (MCP): ${entry.studentName}`,
          // N9-L8: key the saved copy by student id (same-name collision).
          fileName: entry.kind === 'payment_reminder'
            ? `Queue_PaymentReminder_MCP_${entry.studentId}_${entry.studentName}_${entry.dateStr}.txt`
            : `Queue_Report_MCP_${entry.studentId}_${entry.studentName}_${entry.dateStr}.txt`,
          category: 'parent_reports',
          actionType: 'whatsapp',
          format: 'txt',
          textContent: textToSend,
          studentId: entry.studentId,
          studentName: entry.studentName,
          groupId: entry.groupId,
          groupName: entry.groupName,
          recipientPhone: phoneToUse
        });
        setSaveError(null);
      } catch (e) {
        console.warn('Saving report copy to phone failed:', e);
        setSaveError(_t('تعذّر حفظ نسخة التقرير على الهاتف — يمكنك إرسال الرسالة، لكن النسخة المحفوظة غير مضمونة.', 'Could not save a copy of the report on the phone — you can still send the message, but the saved copy is not guaranteed.', 'Kopie des Berichts konnte nicht auf dem Handy gespeichert werden – du kannst die Nachricht trotzdem senden.'));
      }

      // 3. Card image with parent reports only (payment reminders
      // are not reports); then wa.me text exactly once.
      const url = buildWhatsAppUrl(phoneToUse, textToSend);
      if (entry.kind === 'parent_report') {
        const entryStudent = (students || []).find(st => st.id === entry.studentId);
        const entryLesson = lessons.find(l => l.id === entry.lessonId)
          || (entryStudent ? studentLessonMap[entryStudent.id] : undefined)
          || fallbackSyntheticLesson;
        await accompanyReportSend(
          () => shareLessonReportCard({
            lesson: entryLesson,
            group: (groups || []).find(g => g.id === entryLesson.groupId) || targetGroup,
            students: entryStudent ? [entryStudent] : [],
            student: entryStudent,
            mode: 'individual',
            recipientPhone: phoneToUse,
            captionText: textToSend
          }),
          () => openWhatsAppUrl(url)
        );
      } else {
        openWhatsAppUrl(url);
      }

      // BUG-07: record nothing yet — the teacher confirms the actual
      // send, and only then is the outbox entry cleared (see
      // handleConfirmSent).
      const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      setPendingSendConfirm({
        studentId: entry.studentId,
        studentName: entry.studentName,
        lessonId: entry.lessonId || '',
        dateStr: entry.dateStr,
        recipient: 'parent',
        timeStr,
        pendingDispatchId: entry.id,
        pendingDispatchKind: entry.kind
      });
    } finally {
      isSendingRef.current = false;
      setIsSending(false);
    }
  };

  // CONFIRM-SENT HANDLER — runs only after the teacher confirms they
  // actually sent the WhatsApp message. This is the ONLY place a queue
  // student is marked "sent" / recorded as dispatched.
  const handleConfirmSent = () => {
    if (!pendingSendConfirm) return;
    const { studentId, lessonId, dateStr, recipient, timeStr } = pendingSendConfirm;
    const sentTemplate = pendingSendConfirm.templateType || templateType;
    const lessonForDispatch = lessons.find(l => l.id === lessonId) || activeStudentLesson;

    // Morning mode: one merged message covers the whole parent group, so
    // the whole group is marked sent — in the SEPARATE morning store only.
    // Never recordStudentReportDispatched here: a morning confirmation
    // must not mark a parent report as sent.
    if (morningMode) {
      const confirmStudent = queueStudents.find(s => s.id === studentId) || activeStudent;
      if (!confirmStudent) {
        setPendingSendConfirm(null);
        return;
      }
      // Calendar #4: mark the group captured at send time, never
      // whoever is active now. Fallback only for legacy pending state.
      const capturedIds = pendingSendConfirm.morningStudentIds || [];
      const groupStudentIds = capturedIds.length > 0
        ? capturedIds
        : [...new Set(morningGroupEntries.map(e => e.student.id))];
      const idsToMark = groupStudentIds.length > 0 ? groupStudentIds : [studentId];
      const newSent = { ...sentMap };
      idsToMark.forEach(id => { newSent[id] = timeStr; });
      const newSkipped = new Set<string>(skippedSet);
      idsToMark.forEach(id => newSkipped.delete(id));

      setSentMap(newSent);
      setSkippedSet(newSkipped);
      syncToStorage(newSent, newSkipped);

      recordMorningReminderSent(
        pendingSendConfirm.morningParentKey || morningParentKey || getMorningParentKey(confirmStudent, effectiveRecipientTarget),
        idsToMark,
        dateStr,
        timeStr,
        pendingSendConfirm.morningLessonKeys?.length
          ? pendingSendConfirm.morningLessonKeys
          : morningGroupEntries.map(e => morningLessonKey(e.student.id, e.lesson.id))
      );

      try {
        playLernstudioSound('combo_ding');
      } catch {}

      setPendingSendConfirm(null);
      advanceToNextPending(currentIndex, newSent, newSkipped);
      return;
    }

    // MCP: a pending outbox entry's student may not be in this queue
    // (its lesson may be gone) — only mark queue members "sent", so a
    // pending send can never inflate sentCount or fake the "all sent"
    // success card.
    const inQueue = queueStudents.some(s => s.id === studentId);
    // Two lessons today: this confirm covers ONE lesson. The student
    // stays pending (and is re-offered) until the other lesson's
    // report is also confirmed.
    sessionConfirmedLessonIdsRef.current.add(sessionConfirmedKey(studentId, lessonId, recipient, sentTemplate));
    const confirmQueueStudent = queueStudents.find(s => s.id === studentId);
    const remainingLessons = confirmQueueStudent
      ? lessonsForQueueStudent(confirmQueueStudent).filter(ls =>
          ls.id !== lessonId && !dispatchedInfoForLesson(confirmQueueStudent, ls, sentTemplate, recipient).isSent)
      : [];
    const newSent = inQueue && remainingLessons.length === 0
      ? { ...sentMap, [studentId]: timeStr }
      : { ...sentMap };
    if (inQueue && remainingLessons.length > 0) delete newSent[studentId];
    const newSkipped = new Set<string>(skippedSet);
    newSkipped.delete(studentId);

    setSentMap(newSent);
    setSkippedSet(newSkipped);
    syncToStorage(newSent, newSkipped);

    // MCP: the send came from a pending outbox entry — clear that entry
    // (and, for a parent report, record the dispatch). A payment
    // reminder clears only. Otherwise the normal cross-modal record.
    if (pendingSendConfirm.pendingDispatchId) {
      const entry = pendingDispatchEntries.find(m => m.id === pendingSendConfirm.pendingDispatchId);
      if (entry) applyPendingDispatchConfirmed(entry, timeStr);
      else clearPendingDispatchMessage(pendingSendConfirm.pendingDispatchId);
      setPendingDispatchEntries(prev => prev.filter(m => m.id !== pendingSendConfirm.pendingDispatchId));
    } else {
      // N9-L4: a projected/synthetic lesson has no report by design —
      // never record it as "report dispatched" under a fake id (the
      // queue-progress mark above still stands: the teacher confirmed
      // they sent the message itself).
      const isProjectedLesson = lessonId.startsWith('proj_') || lessonId.startsWith('queue_synthetic_');
      if (!isProjectedLesson) {
        recordStudentReportDispatched(
          lessonId,
          studentId,
          dateStr,
          recipient,
          'queue',
          timeStr,
          sentTemplate
        );
      }
    }

    // A pending payment reminder must never touch the lesson's dispatch
    // record; a pending parent report records like a normal queue send.
    // N9-L4: never under a projected/synthetic id either.
    const isProjectedDispatchLesson = lessonId.startsWith('proj_') || lessonId.startsWith('queue_synthetic_');
    if (!isProjectedDispatchLesson && lessonId && updateLesson && lessonForDispatch &&
      sentTemplate !== 'reminder' && recipient === 'parent' &&
      (!pendingSendConfirm.pendingDispatchId || pendingSendConfirm.pendingDispatchKind === 'parent_report')) {
      updateLesson(lessonId, {
        whatsAppDispatchedStudents: {
          ...(lessonForDispatch.whatsAppDispatchedStudents || {}),
          [studentId]: timeStr
        }
      });
    }

    // Sound feedback
    try {
      playLernstudioSound('combo_ding');
    } catch {}

    setPendingSendConfirm(null);

    // Auto advance to next pending
    advanceToNextPending(currentIndex, newSent, newSkipped);
  };

  // SKIP HANDLER
  const handleSkipCurrent = () => {
    if (!activeStudent) return;
    if (anySendBusy()) return;
    // Morning mode: skipping skips the whole merged parent group (the
    // message covers all its children).
    if (morningMode) {
      const idsToSkip = morningGroupEntries.length > 0
        ? morningGroupEntries.map(e => e.student.id)
        : [activeStudent.id];
      const newSkipped = new Set<string>(skippedSet);
      idsToSkip.forEach(id => newSkipped.add(id));
      const newSent = { ...sentMap };
      idsToSkip.forEach(id => delete newSent[id]);

      setSkippedSet(newSkipped);
      setSentMap(newSent);
      syncToStorage(newSent, newSkipped);

      advanceToNextPending(currentIndex, newSent, newSkipped);
      return;
    }
    const newSkipped = new Set<string>(skippedSet);
    newSkipped.add(activeStudent.id);
    const newSent = { ...sentMap };
    delete newSent[activeStudent.id];

    setSkippedSet(newSkipped);
    setSentMap(newSent);
    syncToStorage(newSent, newSkipped);

    advanceToNextPending(currentIndex, newSent, newSkipped);
  };

  // MCP — skip one pending outbox entry: just clears it from the outbox.
  // It deliberately does NOT mark the student skipped in the main queue
  // (the entry is a separate MCP-queued message, not a queue row).
  const handleSkipPendingDispatch = (entry: PendingDispatchMessage) => {
    if (anySendBusy()) return;
    clearPendingDispatchMessage(entry.id);
    setPendingDispatchEntries(prev => prev.filter(m => m.id !== entry.id));
  };

  // RESET QUEUE HANDLER
  const handleResetQueue = async () => {
    if (anySendBusy()) return;
    if (await inAppConfirm(_t('إعادة ضبط الطابور وبدء الإرسال من الصفر؟', 'Reset queue progress?', 'Zurücksetzen?'))) {
      clearQueueProgress(queueKey);
      // S7-3: also clear the sent-marker stores the reopened queue
      // re-derives state from (morning store / dispatch indexes / lesson
      // whatsAppDispatchedStudents), scoped to this queue's students+date,
      // or reset evaporates on close/reopen.
      const resetDate = effectiveDateStr === 'all' ? getLocalDateStr() : effectiveDateStr;
      if (morningMode) {
        clearMorningSentForStudents(queueStudents.map(st => st.id), resetDate);
      } else {
        clearReportDispatchedForStudents(queueStudents.flatMap(st =>
          lessonsForQueueStudent(st).map(stLesson => ({
            studentId: st.id,
            lessonId: stLesson?.id,
            dateStr: effectiveDateStr === 'all' ? (stLesson?.date || resetDate) : effectiveDateStr,
          }))
        ));
        // FIX165-B: reset clears every recipient/template scope variant.
        queueStudents.forEach(st => lessonsForQueueStudent(st).forEach(ls => {
          const prefix = `${st.id}::${ls.id}::`;
          [...sessionConfirmedLessonIdsRef.current].forEach(k => {
            if (k === `${st.id}::${ls.id}` || k.startsWith(prefix)) sessionConfirmedLessonIdsRef.current.delete(k);
          });
        }));
        // Lesson-level dispatched map (read back on reopen).
        const byLesson = new Map<string, { lesson: Lesson; studentIds: string[] }>();
        queueStudents.forEach(st => {
          lessonsForQueueStudent(st).forEach(stLesson => {
            if (!stLesson?.id || !stLesson.whatsAppDispatchedStudents?.[st.id]) return;
            const entry = byLesson.get(stLesson.id) || { lesson: stLesson, studentIds: [] };
            if (!entry.studentIds.includes(st.id)) entry.studentIds.push(st.id);
            byLesson.set(stLesson.id, entry);
          });
        });
        byLesson.forEach(({ lesson: stLesson, studentIds }) => {
          const next = { ...(stLesson.whatsAppDispatchedStudents || {}) };
          studentIds.forEach(id => delete next[id]);
          updateLesson(stLesson.id, { whatsAppDispatchedStudents: next }, stLesson);
        });
      }
      setSentMap({});
      setSkippedSet(new Set<string>());
      setCurrentIndex(0);
      try {
        playLernstudioSound('whack');
      } catch {}
    }
  };

  // MARK ALL AS SENT — BUG-07/I1 fix: forging a whole queue's dispatch log
  // needs an explicit confirmation (the neighboring Reset button has one).
  const handleMarkAllSent = async () => {
    if (anySendBusy()) return;
    if (!(await inAppConfirm(_t('وسم كل طلاب الطابور كمرسلين؟ تأكد أنك أرسلت الرسائل فعلاً على واتساب — سيُسجَّل إرسال لكل طالب.', 'Mark every student in the queue as sent? Make sure you actually sent the messages on WhatsApp — a dispatch will be recorded for each student.', 'Alle Schüler der Warteschlange als gesendet markieren? Bitte sicherstellen, dass die Nachrichten wirklich über WhatsApp gesendet wurden – für jeden Schüler wird ein Versand vermerkt.')))) return;
    const timeStr = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const newSent: Record<string, string> = {};

    // Morning mode: one morning record per parent group, never a report
    // dispatch record.
    if (morningMode) {
      const seenKeys = new Set<string>();
      queueStudents.forEach(st => {
        newSent[st.id] = sentMap[st.id] || timeStr;
        const key = getMorningParentKey(st, effectiveRecipientTarget);
        if (seenKeys.has(key)) return;
        seenKeys.add(key);
        const groupIds = queueStudents
          .filter(other => getMorningParentKey(other, effectiveRecipientTarget) === key)
          .map(other => other.id);
        recordMorningReminderSent(
          key,
          groupIds,
          effectiveDateStr === 'all' ? getLocalDateStr() : effectiveDateStr,
          timeStr,
          groupIds.flatMap(id => (studentLessonsMap[id] || []).map(ls => morningLessonKey(id, ls.id)))
        );
      });
      setSentMap(newSent);
      setSkippedSet(new Set<string>());
      syncToStorage(newSent, new Set<string>());
      try {
        playLernstudioSound('victory');
      } catch {}
      return;
    }

    // N9-L4: a projected/synthetic lesson has no report by design — it
    // must never be recorded as "report dispatched" under a fake id, and
    // mark-all must not claim it sent either. Skipped students stay
    // pending in the queue (a previous sent mark is preserved, not
    // re-claimed).
    let skippedProjected = 0;
    // Army10 P3-8: mark-all must also write the synced
    // lesson.whatsAppDispatchedStudents map (handleConfirmSent does);
    // localStorage records alone leave the paired device re-offering
    // every report as unsent. Batched per lesson below, same scope as
    // confirm: parent recipient, non-reminder template, real lessons.
    const dispatchedByLesson = new Map<string, { lesson: Lesson; studentIds: string[] }>();
    queueStudents.forEach(st => {
      const stLessons = lessonsForQueueStudent(st);
      const realLessons = stLessons.filter(ls =>
        !ls.id.startsWith('proj_') && !ls.id.startsWith('queue_synthetic_'));
      if (realLessons.length < stLessons.length) {
        skippedProjected += 1;
        if (sentMap[st.id] && realLessons.length === 0) newSent[st.id] = sentMap[st.id];
      } else {
        newSent[st.id] = sentMap[st.id] || timeStr;
      }
      realLessons.forEach(stLesson => {
        sessionConfirmedLessonIdsRef.current.add(sessionConfirmedKey(st.id, stLesson.id, recipientTarget, templateType));
        if (recipientTarget === 'parent' && templateType !== 'reminder') {
          const entry = dispatchedByLesson.get(stLesson.id) || { lesson: stLesson, studentIds: [] };
          if (!entry.studentIds.includes(st.id)) entry.studentIds.push(st.id);
          dispatchedByLesson.set(stLesson.id, entry);
        }
        recordStudentReportDispatched(
          stLesson.id,
          st.id,
          effectiveDateStr === 'all' ? stLesson.date : effectiveDateStr,
          recipientTarget,
          'queue',
          timeStr,
          templateType
        );
      });
    });
    if (updateLesson) {
      dispatchedByLesson.forEach(({ lesson: dispatchedLesson, studentIds }) => {
        const next = { ...(dispatchedLesson.whatsAppDispatchedStudents || {}) };
        studentIds.forEach(id => { next[id] = next[id] || timeStr; });
        updateLesson(dispatchedLesson.id, { whatsAppDispatchedStudents: next }, dispatchedLesson);
      });
    }
    setSentMap(newSent);
    setSkippedSet(new Set<string>());
    syncToStorage(newSent, new Set<string>());
    if (skippedProjected > 0) {
      inAppToast(_t(
        `تم تخطي ${skippedProjected} ${skippedProjected === 1 ? 'طالب' : 'طلاب'} — لا يوجد تقرير جاهز لهم (حصة متوقعة/افتراضية) فلم تُسجَّل كمرسلة.`,
        `${skippedProjected} ${skippedProjected === 1 ? 'student' : 'students'} skipped — no report ready for them (projected/synthetic lesson), so nothing was recorded as sent.`,
        `${skippedProjected} ${skippedProjected === 1 ? 'Schüler' : 'Schüler'} übersprungen – kein fertiger Bericht (projizierte/synthetische Stunde), daher wurde nichts als gesendet vermerkt.`
      ));
    }
    try {
      playLernstudioSound('victory');
    } catch {}
  };

  // Keyboard shortcut listener (Ctrl+Enter = send)
  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
        e.preventDefault();
        if (e.repeat) return;
        handleSendAndAdvance();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, activeStudent, activeMessageText, editedPreviewText, isEditingActiveMessage, activeContact, currentIndex, sentMap, skippedSet, pendingSendConfirm, pendingGroupSendConfirm, pendingPaymentConfirm, isSending, isSendingPaymentReminder, morningMode, templateType, morningGroupEntries, morningParentKey, activeStudentLesson, effectiveDateStr, effectiveRecipientTarget, queueStudents, studentLessonMap, studentLessonsMap]);

  if (!isOpen) return null;

  return createPortal(
    <DrillInPageShell
      pageId="dispatch-queue"
      title={morningMode ? _t('تأكيد مواعيد اليوم', "Confirm Today's Lessons", 'Heutige Termine bestätigen') : _t('طابور الواتساب', 'WhatsApp Queue', 'WhatsApp-Warteschlange')}
      onBack={onClose}
      backLabel={_t('رجوع', 'Back', 'Zurück')}
      width="wide"
      dir={language === 'ar' ? 'rtl' : 'ltr'}
    >
      <div 
        className="bg-surface w-full flex-1 min-h-0 flex flex-col overflow-hidden"
        dir={language === 'ar' ? 'rtl' : 'ltr'}
      >
        {/* Top-anchored sheet: drag handle, fully rounded corners (32px top gap) */}
        {/* COMPACT TOP HEADER (< 85px total height) */}
        <div className="bg-surface px-2.5 py-2 sm:px-4 sm:py-2 border-b border-surface-border shrink-0 space-y-1">
          {/* Top Title & Close — the title owns the whole row, so a long
              German title ("Heutige Termine bestätigen") can never crowd
              or clip the progress pill or the X: the pill moved down next
              to the progress bar it describes, and the X gets a real
              36px tap target. */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <div className="p-1.5 bg-primary/15 text-primary rounded-lg shrink-0">
                <Flame className="w-4 h-4" />
              </div>
              <span className="text-[11px] font-bold text-text-muted min-w-0 flex-1">
                {_t('راجع كل رسالة قبل الإرسال', 'Review each message before sending', 'Jede Nachricht vor dem Senden prüfen')}
              </span>
            </div>

          </div>

          {/* Slim Progress Bar + Counter (the pill lives here now, next
              to the bar it describes — never next to the title). */}
          <div className="flex items-center gap-2">
            <div className="flex-1 bg-slate-200 dark:bg-slate-800 rounded-full h-1.5 overflow-hidden">
              <div 
                className="bg-primary h-1.5 rounded-full transition-all duration-300"
                style={{ width: `${percentComplete}%` }}
              />
            </div>
            <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-primary/15 text-primary shrink-0 whitespace-nowrap">
              {sentCount}/{totalCount} ({percentComplete}%)
            </span>
            {alreadyDispatchedCount > 0 && (
              <span className="text-[10px] font-bold text-primary bg-primary/10 px-1.5 py-0.2 rounded-md hidden sm:inline-flex items-center gap-1 shrink-0 whitespace-nowrap">
                <CheckCircle2 className="w-3 h-3" />
                <span>متزامن: {alreadyDispatchedCount} مرسل</span>
              </span>
            )}
          </div>

          {/* N9-L3: students left out of the 'all' queue because their group
              has no completed/reported lesson yet — nothing to send them. */}
          {skippedNoReportStudents.length > 0 && (
            <p className="text-[11px] font-bold text-amber-800 dark:text-amber-200 bg-amber-50 dark:bg-amber-950/40 border border-amber-400/50 rounded-lg px-2 py-1">
              {_t(
                `لا يوجد تقرير جاهز لـ ${skippedNoReportStudents.length} ${skippedNoReportStudents.length === 1 ? 'طالب' : 'طلاب'} بعد (لا توجد حصة مكتملة/مُبلَّغ عنها لمجموعتهم) — لم يظهروا في الطابور.`,
                `${skippedNoReportStudents.length} ${skippedNoReportStudents.length === 1 ? 'student has' : 'students have'} no report ready yet (no completed/reported lesson for their group) — left out of the queue.`,
                `${skippedNoReportStudents.length} ${skippedNoReportStudents.length === 1 ? 'Schüler hat' : 'Schüler haben'} noch keinen fertigen Bericht (keine abgeschlossene/gemeldete Stunde für die Gruppe) – nicht in der Warteschlange.`
              )}
            </p>
          )}

          {/* STREAMLINED CONTROL STRIP: Date + Session + Template + Recipient (Single Row) */}
          <div className="flex items-center justify-between gap-1.5 flex-wrap pt-0.5">
            {/* Morning mode: date locked to today, template locked to the
                lesson reminder — one tap in the morning, no choices. */}
            {morningMode ? (
              <div className="inline-flex items-center gap-1.5 flex-wrap">
                <span className="px-2 py-0.5 rounded-md bg-primary text-white font-black shadow-2xs text-[11px]">
                  ⭐ {_t('اليوم', 'Today', 'Heute')} • {formatArabicDateDisplay(effectiveDateStr === 'all' ? getLocalDateStr() : effectiveDateStr)}
                </span>
                <span className="px-2 py-0.5 rounded-md bg-surface-hover border border-surface-border text-[11px] font-bold text-text-main">
                  🔔 {_t('تذكير حصة', 'Lesson Reminder', 'Stundenerinnerung')}
                </span>
              </div>
            ) : (
            <div className="flex items-center gap-1 flex-wrap">
              <div className="inline-flex items-center p-0.5 bg-surface-hover rounded-lg border border-surface-border text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setSelectedDateMode('today')}
                  className={`px-2.5 py-0.5 min-h-[44px] rounded-md cursor-pointer transition-all ${
                    selectedDateMode === 'today'
                      ? 'bg-primary text-white font-black shadow-2xs'
                      : 'text-text-muted hover:text-text-main'
                  }`}
                >
                  ⭐ {_t('اليوم', 'Today', 'Heute')}
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedDateMode('yesterday')}
                  className={`px-2.5 py-0.5 min-h-[44px] rounded-md cursor-pointer transition-all ${
                    selectedDateMode === 'yesterday'
                      ? 'bg-primary text-white font-black shadow-2xs'
                      : 'text-text-muted hover:text-text-main'
                  }`}
                >
                  ⏮️ {_t('أمس', 'Yesterday', 'Gestern')}
                </button>
                <button
                  type="button"
                  onClick={() => setSelectedDateMode('all')}
                  className={`px-2.5 py-0.5 min-h-[44px] rounded-md cursor-pointer transition-all ${
                    selectedDateMode === 'all'
                      ? 'bg-primary text-white font-black shadow-2xs'
                      : 'text-text-muted hover:text-text-main'
                  }`}
                >
                  👥 {_t('الكل', 'All', 'Alle')}
                </button>
                <input
                  type="date"
                  value={customDateStr}
                  onChange={(e) => {
                    setCustomDateStr(e.target.value);
                    setSelectedDateMode('custom');
                  }}
                  className={`px-1.5 py-0.5 min-h-[44px] max-w-full text-[10px] font-mono rounded-md border-0 bg-transparent cursor-pointer ${
                    selectedDateMode === 'custom' ? 'bg-primary text-white font-black' : 'text-text-muted'
                  }`}
                  title={_t('تاريخ محدد', 'Custom Date', 'Anderes Datum')}
                />
              </div>

              {/* Sub-filter: Sessions on this day (if multiple) */}
              {effectiveDateStr !== 'all' && (sessionPickerLessons.length > 1 || (selectedSessionId !== 'all' && !sessionPickerLessons.some((l) => l.id === selectedSessionId))) && (
                <select
                  value={selectedSessionId}
                  onChange={(e) => setSelectedSessionId(e.target.value)}
                  className="px-2 py-1 min-h-[44px] min-w-0 max-w-full bg-surface-hover border border-surface-border rounded-lg text-[11px] font-bold text-text-main cursor-pointer"
                >
                  <option value="all">{_t(`كل حصص اليوم (${sessionPickerLessons.length})`, `All Today (${sessionPickerLessons.length})`, `Alle Stunden (${sessionPickerLessons.length})`)}</option>
                  {selectedSessionId !== 'all' && !sessionPickerLessons.some((l) => l.id === selectedSessionId) && (
                    <option value={selectedSessionId} disabled>{_t('الحصة المحددة لم تعد متاحة', 'Selected session no longer available', 'Ausgewählte Stunde nicht mehr verfügbar')}</option>
                  )}
                  {sessionPickerLessons.map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.groupName || l.title} ({formatArabicTimeDisplay(l.time)})
                    </option>
                  ))}
                </select>
              )}
            </div>
            )}

            {/* Right/End: Recipient Target & Template Selector */}
            <div className="flex items-center gap-1">
              {/* Recipient Segment — F-P2-3: blocked in morning mode.
                  Morning confirmations always go to the parent: the morning
                  store and the button's hide check are keyed by the parent
                  contact, so a "student" round would be recorded under a
                  student:<phone> key the hide check never reads. */}
              <div className="inline-flex items-center p-0.5 bg-surface-hover rounded-lg border border-surface-border text-[11px] font-bold" title={morningMode ? _t('تأكيد الصباح يُرسل لولي الأمر دائماً', 'Morning confirmations always go to the parent', 'Morgenbestätigungen gehen immer an die Eltern') : undefined}>
                <button
                  type="button"
                  disabled={morningMode}
                  onClick={() => setRecipientTarget('parent')}
                  className={`px-2 py-0.5 min-h-[44px] rounded-md transition-all ${
                    morningMode
                      ? 'cursor-not-allowed opacity-60'
                      : 'cursor-pointer'
                  } ${
                    recipientTarget === 'parent'
                      ? 'bg-white dark:bg-slate-800 text-text-main font-black shadow-2xs'
                      : 'text-text-muted hover:text-text-main'
                  }`}
                >
                  👨‍👩‍👧 {_t('ولي الأمر', 'Parent', 'Eltern')}
                </button>
                <button
                  type="button"
                  disabled={morningMode}
                  onClick={() => setRecipientTarget('student')}
                  className={`px-2 py-0.5 min-h-[44px] rounded-md transition-all ${
                    morningMode
                      ? 'cursor-not-allowed opacity-60'
                      : 'cursor-pointer'
                  } ${
                    recipientTarget === 'student'
                      ? 'bg-white dark:bg-slate-800 text-text-main font-black shadow-2xs'
                      : 'text-text-muted hover:text-text-main'
                  }`}
                >
                  📱 {_t('الطالب', 'Student', 'Schüler')}
                </button>
              </div>

              {/* Template Selector Dropdown (locked to the reminder in morning mode) */}
              {!morningMode && (
              <select
                value={templateType}
                onChange={(e) => setTemplateType(e.target.value as QueueTemplateType)}
                className="px-2 py-1 min-h-[44px] min-w-0 max-w-full bg-surface-hover border border-surface-border rounded-lg text-[11px] font-bold text-text-main cursor-pointer"
              >
                <option value="egyptian">🇪🇬 مصري مفصل</option>
                <option value="streamlined">⚡ منقح سريع</option>
                <option value="reminder">🔔 تذكير حصة</option>
                <option value="standard">📜 فصحى</option>
                <option value="custom">✍️ مخصص</option>
              </select>
              )}
            </div>
          </div>
        </div>

        {/* Modal Body: Split-pane Layout */}
        <div className="flex-1 overflow-y-auto min-h-0 p-2 sm:p-3 grid grid-cols-1 lg:grid-cols-12 gap-2 sm:gap-3">
          
          {/* LEFT / HERO DISPATCH CARD (Takes 7 cols on desktop) */}
          <div className="lg:col-span-7 flex flex-col space-y-2.5">
            {/* Empty State when no students found for this day */}
            {queueStudents.length === 0 && (
              <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-500/40 rounded-2xl p-5 text-center space-y-2 animate-fade-in">
                <div className="w-10 h-10 bg-amber-500 text-white rounded-full flex items-center justify-center mx-auto shadow-sm">
                  <Calendar className="w-5 h-5" />
                </div>
                <h3 className="text-sm font-black text-amber-900 dark:text-amber-200">
                  {_t(`لا توجد حصص مسجلة في هذا اليوم (${formatArabicDateDisplay(effectiveDateStr)})`, `No lessons on ${effectiveDateStr}`, `Keine Stunden am ${effectiveDateStr}`)}
                </h3>
                <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
                  {/* Morning mode has no "show all" escape hatch: switching to
                      the all-students view would build confirmations for
                      students with no lesson today (synthetic lessons). */}
                  {!morningMode && (
                  <button
                    type="button"
                    onClick={() => setSelectedDateMode('all')}
                    className="px-3 py-1.5 min-h-[44px] bg-primary hover:bg-primary-hover text-white text-xs font-bold rounded-xl transition-all cursor-pointer shadow-xs inline-flex items-center gap-1.5"
                  >
                    <Users className="w-3.5 h-3.5" />
                    <span>{_t(`عرض كل الطلاب (${students.length})`, `Show All Students (${students.length})`, `Alle Schüler (${students.length})`)}</span>
                  </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedDateMode('today')}
                    className="px-3 py-1.5 min-h-[44px] bg-surface hover:bg-surface-hover text-text-main text-xs font-bold rounded-xl border border-surface-border transition-all cursor-pointer"
                  >
                    {_t('حصص اليوم', 'Today Lessons', 'Heutige Stunden')}
                  </button>
                </div>
              </div>
            )}

            {/* Success card — ONLY when everything was actually sent.
                All-skipped / mixed queues get the truthful state below. */}
            {isAllSent && queueStudents.length > 0 && (
              <div className="bg-primary/10 dark:bg-primary/20 border border-primary/50 rounded-2xl p-4 text-center space-y-2 animate-fade-in">
                <div className="w-10 h-10 bg-primary text-white rounded-full flex items-center justify-center mx-auto shadow-sm">
                  <Sparkles className="w-5 h-5" />
                </div>
                <h3 className="text-sm font-black text-primary">
                  {_t('اكتمل الطابور! تم إرسال رسائل جميع الطلاب 🎉', 'All Reports Sent! 🎉', 'Alle Berichte gesendet! 🎉')}
                </h3>
                <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={handleResetQueue}
                    className="px-3 py-1.5 min-h-[44px] bg-surface hover:bg-surface-hover text-text-main text-xs font-bold rounded-xl border border-surface-border transition-all cursor-pointer inline-flex items-center gap-1"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>{_t('إعادة ضبط', 'Reset', 'Neu starten')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-1.5 min-h-[44px] bg-primary hover:bg-primary-hover text-white text-xs font-bold rounded-xl transition-all cursor-pointer shadow-xs"
                  >
                    {_t('إغلاق', 'Close', 'Schließen')}
                  </button>
                </div>
              </div>
            )}

            {/* All resolved but not all sent (some skipped): truthful
                completion — never the "sent" claim. */}
            {isAllResolved && !isAllSent && queueStudents.length > 0 && (
              <div className="bg-primary/10 dark:bg-primary/20 border border-primary/50 rounded-2xl p-4 text-center space-y-2 animate-fade-in">
                <div className="w-10 h-10 bg-primary text-white rounded-full flex items-center justify-center mx-auto shadow-sm">
                  <Check className="w-5 h-5" />
                </div>
                <h3 className="text-sm font-black text-primary">
                  {_t('اكتمل الطابور!', 'Queue Complete!', 'Alle bearbeitet!')}
                </h3>
                <p className="text-xs font-bold text-text-muted">
                  {_t(`تم إرسال ${sentCount} • تم تخطي ${skippedCount}`, `${sentCount} sent • ${skippedCount} skipped`, `${sentCount} gesendet • ${skippedCount} übersprungen`)}
                </p>
                <div className="pt-1 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={handleResetQueue}
                    className="px-3 py-1.5 min-h-[44px] bg-surface hover:bg-surface-hover text-text-main text-xs font-bold rounded-xl border border-surface-border transition-all cursor-pointer inline-flex items-center gap-1"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>{_t('إعادة ضبط', 'Reset', 'Neu starten')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={onClose}
                    className="px-4 py-1.5 min-h-[44px] bg-primary hover:bg-primary-hover text-white text-xs font-bold rounded-xl transition-all cursor-pointer shadow-xs"
                  >
                    {_t('إغلاق', 'Close', 'Schließen')}
                  </button>
                </div>
              </div>
            )}

            {/* Active Student Hero Card */}
            {activeStudent && (
              <div className="bg-surface-hover/60 border border-surface-border rounded-2xl p-2.5 sm:p-3 space-y-2 shadow-xs">
                {/* Active Student Top Info */}
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <div className="w-9 h-9 rounded-xl bg-primary text-white flex items-center justify-center font-black text-sm shadow-2xs shrink-0">
                      {currentIndex + 1}
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span dir="auto" title={activeStudent.name} className="text-sm sm:text-base font-black text-text-main line-clamp-2 break-words text-start min-w-0">
                          {activeStudent.name}
                        </span>
                        {/* Morning mode: one merged message for the whole parent group */}
                        {morningMode && morningGroupEntries.length > 1 && (
                          <span className="text-[10px] font-black px-1.5 py-0.2 rounded-md bg-primary/10 text-primary border border-primary/30">
                            📩 {_t(
                              `رسالة مجمّعة لـ: ${morningGroupEntries.map(e => e.student.name).join('، ')}`,
                              `Merged message for: ${morningGroupEntries.map(e => e.student.name).join(', ')}`,
                              `Zusammengefasste Nachricht für: ${morningGroupEntries.map(e => e.student.name).join(', ')}`
                            )}
                          </span>
                        )}
                        {sentMap[activeStudent.id] && (
                          <span className="text-[10px] font-black px-1.5 py-0.2 rounded-md bg-primary/10 text-primary border border-primary/30">
                            ✅ أُرسل ({sentMap[activeStudent.id]})
                          </span>
                        )}
                        {skippedSet.has(activeStudent.id) && (
                          <span className="text-[10px] font-black px-1.5 py-0.2 rounded-md bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                            ⏭️ متخطي
                          </span>
                        )}
                      </div>
                      
                      <div className="text-[11px] text-text-muted flex items-center gap-1.5 mt-0.5 flex-wrap">
                        {activeStudent.parentName && (
                          <span>👨‍👩‍👧 {activeStudent.parentName}</span>
                        )}
                        {activeStudent.grade && (
                          <span className="opacity-80">• {activeStudent.grade}</span>
                        )}
                        {activeStudentLesson.groupName && (
                          <span className="bg-primary/10 text-primary px-1.5 py-0.2 rounded text-[10px] font-bold">
                            {activeStudentLesson.groupName}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Contact Badge */}
                  <div className="text-left shrink-0">
                    <div className="inline-flex items-center gap-1 px-2 py-0.5 bg-surface border border-surface-border rounded-lg text-xs font-bold text-text-main font-mono">
                      <Smartphone className="w-3 h-3 text-primary shrink-0" />
                      <span>{activeContact.hasContact ? formatContactDisplay(activeContact.contact) : _t('بدون رقم ⚠️', 'No Number ⚠️', 'Keine Nummer ⚠️')}</span>
                    </div>
                  </div>
                </div>

                {/* Already Sent Notice */}
                {sentMap[activeStudent.id] && (
                  <div className="p-2 bg-primary/10 border border-primary/30 rounded-xl text-xs text-primary font-bold flex items-center justify-between gap-1.5">
                    <span>
                      {morningMode
                        ? _t(
                            `تذكير هذا الطالب تم إرساله مسبقاً (${sentMap[activeStudent.id]}).`,
                            `Reminder already sent at (${sentMap[activeStudent.id]}).`,
                            `Erinnerung bereits gesendet um (${sentMap[activeStudent.id]}).`
                          )
                        : _t(
                            `تقرير هذا الطالب تم إرساله مسبقاً (${sentMap[activeStudent.id]}).`,
                            `Already sent at (${sentMap[activeStudent.id]}).`,
                            `Bereits gesendet um (${sentMap[activeStudent.id]}).`
                          )}
                    </span>
                    <button
                      type="button"
                      onClick={handleSkipCurrent}
                      className="px-3 py-0.5 min-h-[44px] bg-primary text-white rounded-md text-[10px] font-black shrink-0 cursor-pointer shadow-xs hover:bg-primary-hover"
                    >
                      {_t('التالي ⏭️', 'Next ⏭️', 'Weiter ⏭️')}
                    </button>
                  </div>
                )}

                {/* Live Message Preview / Editor Box */}
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 text-xs font-bold text-text-muted">
                    <span className="flex items-center gap-1 text-[11px]">
                      <MessageSquare className="w-3.5 h-3.5 text-primary" />
                      <span>{_t('نص رسالة الواتساب:', 'Message to Send:', 'Nachricht:')}</span>
                    </span>
                    <span className="text-[11px] text-text-muted" title={_t('عدد الطلاب اللي عندهم رابط متابعة', 'Students with a portal link', 'Schüler mit Portal-Link')}>
                      🔗 {_t(`رابط المتابعة: ${portalLinkCoverage.withLink} من ${portalLinkCoverage.total}`, `Portal link: ${portalLinkCoverage.withLink} of ${portalLinkCoverage.total}`, `Portal-Link: ${portalLinkCoverage.withLink} von ${portalLinkCoverage.total}`)}
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        if (!isEditingActiveMessage) {
                          setEditedPreviewText(editedByKeyRef.current.get(editedMessageKey) ?? activeMessageText);
                        } else {
                          editedByKeyRef.current.delete(editedMessageKey);
                          setEditedPreviewText('');
                        }
                        setIsEditingActiveMessage(!isEditingActiveMessage);
                      }}
                      className="text-primary hover:underline cursor-pointer inline-flex items-center gap-1 text-[11px] min-h-[44px] px-2"
                    >
                      <Edit3 className="w-3 h-3" />
                      <span>{isEditingActiveMessage ? _t('إلغاء التعديل', 'Cancel', 'Abbrechen') : _t('تعديل النص', 'Edit', 'Bearbeiten')}</span>
                    </button>
                  </div>

                  {isEditingActiveMessage ? (
                    <textarea
                      value={editedPreviewText}
                      onChange={(e) => {
                        setEditedPreviewText(e.target.value);
                        editedByKeyRef.current.set(editedMessageKey, e.target.value);
                      }}
                      rows={6}
                      className="w-full p-2.5 bg-surface border-2 border-primary/50 rounded-xl text-xs leading-relaxed text-text-main focus:outline-none focus:ring-2 focus:ring-primary/40 font-sans"
                    />
                  ) : (
                    <div className="p-2.5 bg-surface border border-surface-border rounded-xl text-xs leading-relaxed text-text-main whitespace-pre-wrap break-words max-h-[100px] overflow-y-auto overscroll-contain font-sans shadow-2xs select-text">
                      {activeMessageText}
                    </div>
                  )}
                </div>

                {/* Hero Action Buttons */}
                <div className="space-y-1.5 pt-0.5">
                  {/* Morning mode: online lesson without a synced Zoom/Meet link —
                      same warning as the single-lesson reminder modal. */}
                  {activeLessonIsProjected && (
                    <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-400/60 rounded-xl px-2.5 py-2 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                      <span className="text-xs font-bold text-amber-800 dark:text-amber-200">
                        {_t('هذه حصة متوقعة من الجدول وليس لها تقرير محفوظ — الرسالة بلا شرح أو واجب. راجع النص قبل الإرسال.', 'This is a projected lesson with no saved report — the message carries no taught topic or homework. Review the text before sending.', 'Dies ist eine projizierte Stunde ohne gespeicherten Bericht – die Nachricht enthält kein Thema und keine Hausaufgabe. Bitte vor dem Senden prüfen.')}
                      </span>
                    </div>
                  )}
                  {(morningZoomBlocked || reminderZoomBlocked) && (
                    <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-400/60 rounded-xl px-2.5 py-2 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                      <span className="text-xs font-bold text-amber-800 dark:text-amber-200">
                        {morningZoomBlockedEntries.length > 1
                          ? _t(
                              `لا يوجد لينك حصة متزامن للحصص الأونلاين الخاصة بـ ${morningZoomBlockedNames} — زامن جلسات Zoom من إدارة Zoom أولاً.`,
                              `No synced lesson link for the online lessons of ${morningZoomBlockedNames} — sync the Zoom sessions from Zoom Manager first.`,
                              `Kein synchronisierter Link für die Online-Stunden von ${morningZoomBlockedNames} – synchronisieren Sie die Zoom-Sitzungen zuerst im Zoom-Manager.`
                            )
                          : _t('لا يوجد لينك حصة متزامن لهذه الحصة الأونلاين — زامن جلسة Zoom من إدارة Zoom أولاً.', 'No synced lesson link for this online lesson — sync the Zoom session from Zoom Manager first.', 'Kein synchronisierter Link für diese Online-Stunde – synchronisieren Sie die Zoom-Sitzung zuerst im Zoom-Manager.')}
                      </span>
                    </div>
                  )}

                  <button
                    type="button"
                    onClick={handleSendAndAdvance}
                    disabled={!activeContact.hasContact || morningZoomBlocked || reminderZoomBlocked || isSending || isSendingPaymentReminder || Boolean(pendingSendConfirm) || Boolean(pendingGroupSendConfirm) || Boolean(pendingPaymentConfirm)}
                    className={`w-full py-2.5 px-3 min-h-[52px] rounded-xl text-xs sm:text-sm font-black transition-all flex items-center justify-center gap-2 cursor-pointer shadow-md active:scale-98 ${
                      activeContact.hasContact && !morningZoomBlocked && !reminderZoomBlocked && !isSending && !pendingSendConfirm && !pendingGroupSendConfirm
                        ? sentMap[activeStudent.id]
                          ? 'bg-primary hover:bg-primary-hover text-white'
                          : 'bg-primary hover:bg-primary-hover text-white'
                        : 'bg-slate-300 dark:bg-slate-700 text-slate-500 cursor-not-allowed'
                    }`}
                  >
                    <Send className="w-4 h-4 shrink-0 stroke-[2.5]" />
                    <span dir="auto">
                      {sentMap[activeStudent.id]
                        ? _t(
                            `🔄 إعادة إرسال لـ ${sendTargetDisplayName} والتالي`,
                            `🔄 Re-send to ${sendTargetDisplayName} & Next`,
                            `🔄 An ${sendTargetDisplayName} erneut senden & Weiter`
                          )
                        : _t(
                            `🚀 إرسال لـ ${sendTargetDisplayName} والانتقال للتالي`,
                            `🚀 Send to ${sendTargetDisplayName} & Next`,
                            `🚀 An ${sendTargetDisplayName} senden & Weiter`
                          )}
                    </span>
                    <span className="text-[10px] font-bold opacity-80 bg-white/20 px-1.5 py-0.2 rounded-full mr-2 hidden sm:inline-block">
                      Ctrl + Enter ↵
                    </span>
                  </button>

                  {/* BUG-07 fix: confirm the actual send — nothing is recorded
                      as "sent" until the teacher taps "Yes, sent". A send
                      that came from the MCP pending section confirms in
                      that section instead (one banner, not two). */}
                  {pendingSendConfirm && !pendingSendConfirm.pendingDispatchId && (
                    <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-400/60 rounded-xl p-2.5 space-y-2">
                      <p className="text-xs font-bold text-amber-800 dark:text-amber-200">
                        {morningMode && (pendingSendConfirm.morningStudentIds?.length || 0) > 1
                          ? _t(
                              `هل أرسلت الرسالة المجمّعة لـ ${pendingSendConfirm.morningDisplayName || sendTargetDisplayName} على واتساب فعلاً؟`,
                              `Did you actually send the merged message to ${pendingSendConfirm.morningDisplayName || sendTargetDisplayName} on WhatsApp?`,
                              `Hast du die zusammengefasste Nachricht an ${pendingSendConfirm.morningDisplayName || sendTargetDisplayName} wirklich über WhatsApp gesendet?`
                            )
                          : _t(
                              `هل أرسلت الرسالة لـ ${pendingSendConfirm.studentName} على واتساب فعلاً؟`,
                              `Did you actually send the message to ${pendingSendConfirm.studentName} on WhatsApp?`,
                              `Hast du die Nachricht an ${pendingSendConfirm.studentName} wirklich über WhatsApp gesendet?`
                            )}
                      </p>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleConfirmSent}
                          className="flex-1 py-1.5 px-2 min-h-[48px] bg-primary hover:bg-primary-hover text-white rounded-xl text-xs font-black cursor-pointer"
                        >
                          {_t('✅ نعم، تم الإرسال', '✅ Yes, sent', '✅ Ja, gesendet')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingSendConfirm(null)}
                          className="flex-1 py-1.5 px-2 min-h-[48px] bg-surface hover:bg-surface-hover border border-surface-border text-text-main rounded-xl text-xs font-bold cursor-pointer"
                        >
                          {_t('❌ لا، لم أرسل بعد', '❌ No, not yet', '❌ Nein, noch nicht')}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* GROUP SEND — one combined message to the lesson
                      group's WhatsApp group instead of per-student sends.
                      Same mechanism as LessonReminderModal: the group's
                      stored invite link, wa.me fallback when none is
                      stored. Never carries portal links (1:1 only).
                      Shown only while at least two group members are
                      still pending — sent/skipped members are never
                      re-covered. */}
                  {activeLessonGroup && groupSendEntries.length > 1 && (
                    <button
                      type="button"
                      onClick={handleSendGroup}
                      disabled={groupSendZoomBlocked || isSending || isSendingPaymentReminder || Boolean(pendingSendConfirm) || Boolean(pendingGroupSendConfirm) || Boolean(pendingPaymentConfirm)}
                      className={`w-full py-2.5 px-2 min-h-[52px] rounded-xl text-xs sm:text-sm font-black transition-all flex items-center justify-center gap-2 cursor-pointer shadow-md active:scale-98 ${
                        !groupSendZoomBlocked && !isSending && !pendingSendConfirm && !pendingGroupSendConfirm
                          ? 'bg-primary/10 dark:bg-primary/20 text-primary border-2 border-primary/40 hover:bg-primary/20'
                          : 'bg-slate-300 dark:bg-slate-700 text-slate-500 cursor-not-allowed'
                      }`}
                    >
                      <Users className="w-4 h-4 shrink-0 stroke-[2.5]" />
                      <span dir="auto" className="truncate min-w-0">
                        {_t(
                          `إرسال للجروب مرة واحدة • ${groupSendEntries.length} طلاب`,
                          `Send to the whole group at once • ${groupSendEntries.length} students`,
                          `An WhatsApp-Gruppe senden • ${groupSendEntries.length} Schüler`
                        )}
                      </span>
                    </button>
                  )}
                  {activeLessonGroup && groupSendEntries.length > 1 && !(activeLessonGroup.whatsAppGroupLink || '').trim() && (
                    <p className="text-[11px] font-bold text-text-muted text-center">
                      {_t('لا يوجد لينك جروب محفوظ — سيفتح واتساب بالنص جاهزاً لاختيار الجروب. (احفظ اللينك من تذكير الحصة أو إدارة الجروب)', 'No group link saved yet — WhatsApp opens with the text ready so you can pick the group. (Save the link from the lesson reminder or group settings)', 'Kein Gruppenlink hinterlegt – WhatsApp öffnet sich mit dem Text zur Auswahl. (Link in der Lektionserinnerung oder den Gruppeneinstellungen speichern)')}
                    </p>
                  )}
                  {activeLessonGroup && groupSendEntries.length > 1 && groupSendZoomBlocked && (
                    <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-400/60 rounded-xl px-2.5 py-2 flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                      <span className="text-xs font-bold text-amber-800 dark:text-amber-200">
                        {_t(
                          `لا يوجد لينك حصة متزامن للحصص الأونلاين الخاصة بـ ${groupSendZoomBlockedNames} — زامن جلسات Zoom من إدارة Zoom أولاً.`,
                          `No synced lesson link for the online lessons of ${groupSendZoomBlockedNames} — sync the Zoom sessions from Zoom Manager first.`,
                          `Kein synchronisierter Link für die Online-Stunden von ${groupSendZoomBlockedNames} – synchronisieren Sie die Zoom-Sitzungen zuerst im Zoom-Manager.`
                        )}
                      </span>
                    </div>
                  )}

                  {/* BUG-07 pattern for the group send: opening WhatsApp
                      is NOT a send — the teacher confirms the actual send
                      here, and only then is the whole group marked sent. */}
                  {pendingGroupSendConfirm && (
                    <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-400/60 rounded-xl p-2.5 space-y-2">
                      <p className="text-xs font-bold text-amber-800 dark:text-amber-200">
                        {morningMode ? _t(
                          `هل أرسلت رسالة الجروب لـ ${pendingGroupSendConfirm.groupName} على واتساب فعلاً؟ (سيُسجَّل إرسال لكل طلاب الجروب — ${pendingGroupSendConfirm.studentIds.length} طلاب)`,
                          `Did you actually send the group message to ${pendingGroupSendConfirm.groupName} on WhatsApp? (All ${pendingGroupSendConfirm.studentIds.length} group students will be marked as sent)`,
                          `Hast du die Gruppennachricht an ${pendingGroupSendConfirm.groupName} wirklich über WhatsApp gesendet? (Alle ${pendingGroupSendConfirm.studentIds.length} Gruppenschüler werden als gesendet markiert)`
                        ) : _t(
                          // N9-L2: a report-mode group send is a time
                          // reminder only — it never marks reports sent.
                          `هل أرسلت تذكير الموعد لجروب ${pendingGroupSendConfirm.groupName} على واتساب فعلاً؟ (تذكير فقط — تقارير الطلاب لن تُسجَّل كمرسلة)`,
                          `Did you actually send the time reminder to the ${pendingGroupSendConfirm.groupName} group on WhatsApp? (Reminder only — student reports will NOT be marked as sent)`,
                          `Hast du die Terminerinnerung an die Gruppe ${pendingGroupSendConfirm.groupName} wirklich über WhatsApp gesendet? (Nur Erinnerung – die Berichte werden NICHT als gesendet markiert)`
                        )}
                      </p>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={handleConfirmGroupSent}
                          className="flex-1 py-1.5 px-2 min-h-[48px] bg-primary hover:bg-primary-hover text-white rounded-xl text-xs font-black cursor-pointer"
                        >
                          {_t('✅ نعم، تم الإرسال', '✅ Yes, sent', '✅ Ja, gesendet')}
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingGroupSendConfirm(null)}
                          className="flex-1 py-1.5 px-2 min-h-[48px] bg-surface hover:bg-surface-hover border border-surface-border text-text-main rounded-xl text-xs font-bold cursor-pointer"
                        >
                          {_t('❌ لا، لم أرسل بعد', '❌ No, not yet', '❌ Nein, noch nicht')}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* F1 fix: surface a failed save-to-phone instead of a dead click. */}
                  {saveError && (
                    <div className="bg-rose-500/10 border border-rose-500/40 rounded-xl px-2.5 py-2 flex items-start justify-between gap-2">
                      <span className="text-xs font-bold text-rose-700 dark:text-rose-300">{saveError}</span>
                      <button
                        type="button"
                        onClick={() => setSaveError(null)}
                        aria-label={_t('إغلاق', 'Dismiss', 'Schließen')}
                        className="text-rose-500 text-xs font-black cursor-pointer shrink-0 w-11 h-11 min-h-[44px] flex items-center justify-center"
                      >
                        ✕
                      </button>
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSkipCurrent}
                      className="flex-1 py-1.5 px-2 min-h-[44px] bg-surface hover:bg-surface-hover text-text-muted hover:text-text-main rounded-xl text-xs font-bold border border-surface-border transition-all cursor-pointer flex items-center justify-center gap-1"
                    >
                      <FastForward className="w-3.5 h-3.5 text-amber-500" />
                      <span>{_t('تخطي ⏭️', 'Skip ⏭️', 'Überspringen ⏭️')}</span>
                    </button>

                    <button
                      type="button"
                      onClick={async () => {
                        if (anySendBusy()) return;
                        const txt = isEditingActiveMessage && editedPreviewText.trim() ? editedPreviewText.trim() : activeMessageText;
                        await navigator.clipboard.writeText(txt);
                        setCopiedNotice(true);
                        setTimeout(() => setCopiedNotice(false), 2000);
                      }}
                      className="py-1.5 px-3 min-h-[44px] bg-surface hover:bg-surface-hover text-text-muted hover:text-text-main rounded-xl text-xs font-bold border border-surface-border transition-all cursor-pointer flex items-center justify-center gap-1"
                      title={_t('نسخ الرسالة فقط للحافظة', 'Copy message only', 'Nur kopieren')}
                    >
                      {copiedNotice ? <Check className="w-3.5 h-3.5 text-primary" /> : <Copy className="w-3.5 h-3.5 text-primary" />}
                      <span>{copiedNotice ? _t('تم النسخ ✓', 'Copied ✓', 'Kopiert ✓') : _t('نسخ النص', 'Copy Text', 'Kopieren')}</span>
                    </button>

                    {/* Mobile Toggle to open/close student list drawer */}
                    <button
                      type="button"
                      onClick={() => setShowStudentsListDrawer(!showStudentsListDrawer)}
                      className="lg:hidden py-1.5 px-2.5 min-h-[44px] bg-surface hover:bg-surface-hover text-primary rounded-xl text-xs font-bold border border-surface-border transition-all cursor-pointer flex items-center gap-1"
                    >
                      <Users className="w-3.5 h-3.5" />
                      <span>{showStudentsListDrawer ? 'إخفاء القائمة' : `الطلاب (${queueStudents.length})`}</span>
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* MCP — pending dispatch outbox (prepare_parent_reports /
                send_payment_reminder QUEUE ONLY). Messages an MCP teacher
                command built and queued: the teacher sends or skips each
                one by hand from here — nothing is ever sent automatically.
                Hidden in morning mode (confirmations only). */}
            {!morningMode && visiblePendingDispatch.length > 0 && (
              <div className="bg-surface border border-primary/40 rounded-2xl p-3 sm:p-3.5 space-y-2 shadow-xs">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h4 className="text-xs font-black text-text-main flex items-center gap-1.5">
                    <span>📥 {_t('رسائل مجهّزة عبر MCP', 'Messages queued via MCP', 'Über MCP vorbereitete Nachrichten')}</span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/30">
                      {visiblePendingDispatch.length}
                    </span>
                  </h4>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/30">
                    {_t('مُجهَّزة عبر MCP — لم تُرسَل بعد', 'Queued by MCP — not sent yet', 'Über MCP in Warteschlange – noch nicht gesendet')}
                  </span>
                </div>
                <p className="text-[11px] text-text-muted font-bold">
                  {_t('رسائل جهّزها أمر MCP — أرسلها أو تخطَّها بنفسك من هنا. لا يُرسَل شيء تلقائياً.', 'Messages prepared by an MCP command — send or skip each one by hand here. Nothing is sent automatically.', 'Von einem MCP-Befehl vorbereitete Nachrichten – hier von Hand senden oder überspringen. Nichts wird automatisch gesendet.')}
                </p>
                {visiblePendingDispatch.map((entry) => {
                  const contact = getPendingDispatchContact(entry);
                  const isPending = pendingSendConfirm?.pendingDispatchId === entry.id;
                  return (
                    <div key={entry.id} className="bg-surface-hover/60 border border-surface-border rounded-xl p-2 space-y-1.5">
                      <div className="flex items-center justify-between gap-2 flex-wrap">
                        <div className="min-w-0">
                          <div dir="auto" className="text-xs font-black text-text-main break-words text-start flex items-center gap-1 flex-wrap min-w-0">
                            <span>{entry.studentName}</span>
                            <span className="text-[10px] font-black px-1.5 py-0.2 rounded-md bg-primary/10 text-primary border border-primary/30">
                              {entry.kind === 'payment_reminder'
                                ? _t('تذكير دفع', 'Payment reminder', 'Zahlungserinnerung')
                                : _t('تقرير ولي أمر', 'Parent report', 'Elternbericht')}
                            </span>
                          </div>
                          <div dir="auto" className="text-[11px] text-text-muted break-words text-start mt-0.5 min-w-0">
                            {entry.groupName && <span>{entry.groupName} • </span>}
                            <span>{formatArabicDateDisplay(entry.dateStr)}</span>
                            <span> • {contact.hasContact ? formatContactDisplay(contact.contact) : _t('بدون رقم ⚠️', 'No number ⚠️', 'Keine Nr. ⚠️')}</span>
                          </div>
                        </div>
                      </div>
                      <div className="p-2 bg-surface border border-surface-border rounded-lg text-xs leading-relaxed text-text-main whitespace-pre-wrap break-words max-h-[96px] overflow-y-auto overscroll-contain font-sans shadow-2xs select-text">
                        {entry.message}
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleSendPendingDispatch(entry)}
                          disabled={!contact.hasContact || isSending || isSendingPaymentReminder || Boolean(pendingSendConfirm) || Boolean(pendingGroupSendConfirm) || Boolean(pendingPaymentConfirm)}
                          className={`flex-1 py-1.5 px-2 min-h-[48px] rounded-xl text-xs font-black transition-all flex items-center justify-center gap-1 cursor-pointer shadow-xs ${
                            contact.hasContact && !isSending && !pendingSendConfirm
                              ? 'bg-primary hover:bg-primary-hover text-white active:scale-98'
                              : 'bg-slate-300 dark:bg-slate-700 text-slate-500 cursor-not-allowed'
                          }`}
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>{isPending ? _t('بانتظار التأكيد…', 'Waiting for confirmation…', 'Wartet auf Bestätigung…') : _t('إرسال', 'Send', 'Senden')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleSkipPendingDispatch(entry)}
                          disabled={Boolean(pendingSendConfirm)}
                          className="py-1.5 px-3 min-h-[44px] bg-surface hover:bg-surface-hover text-text-muted hover:text-text-main rounded-xl text-xs font-bold border border-surface-border transition-all cursor-pointer flex items-center justify-center gap-1"
                        >
                          <FastForward className="w-3.5 h-3.5 text-amber-500" />
                          <span>{_t('تخطي ⏭️', 'Skip ⏭️', 'Überspringen ⏭️')}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
                {/* BUG-07 pattern for the pending send: opening WhatsApp
                    is NOT a send — the teacher confirms the actual send
                    here, and only then is the outbox entry cleared. */}
                {pendingSendConfirm?.pendingDispatchId && (
                  <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-400/60 rounded-xl p-2.5 space-y-2">
                    <p className="text-xs font-bold text-amber-800 dark:text-amber-200">
                      {_t(
                        `هل أرسلت الرسالة لـ ${pendingSendConfirm.studentName} على واتساب فعلاً؟`,
                        `Did you actually send the message to ${pendingSendConfirm.studentName} on WhatsApp?`,
                        `Hast du die Nachricht an ${pendingSendConfirm.studentName} wirklich über WhatsApp gesendet?`
                      )}
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleConfirmSent}
                        className="flex-1 py-1.5 px-2 min-h-[48px] bg-primary hover:bg-primary-hover text-white rounded-xl text-xs font-black cursor-pointer"
                      >
                        {_t('✅ نعم، تم الإرسال', '✅ Yes, sent', '✅ Ja, gesendet')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingSendConfirm(null)}
                        className="flex-1 py-1.5 px-2 min-h-[48px] bg-surface hover:bg-surface-hover border border-surface-border text-text-main rounded-xl text-xs font-bold cursor-pointer"
                      >
                        {_t('❌ لا، لم أرسل بعد', '❌ No, not yet', '❌ Nein, noch nicht')}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* A5 — Payment reminders: parents with a DUE payment.
                List + message only — sending a reminder never changes any payment record. */}
            {!morningMode && duePaymentReminders.length > 0 && (
              <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-500/40 rounded-2xl p-3 sm:p-3.5 space-y-2 shadow-xs">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <h4 className="text-xs font-black text-amber-900 dark:text-amber-200 flex items-center gap-1.5">
                    <span>💰 {_t('تذكير بالمدفوعات المستحقة', 'Payment Reminders', 'Zahlungserinnerungen')}</span>
                    <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-800 dark:text-amber-200 border border-amber-500/30">
                      {duePaymentReminders.length}
                    </span>
                  </h4>
                  <span className="text-[11px] font-black text-amber-800 dark:text-amber-200">
                    {_t(`الإجمالي: ${totalDueReminderAmount} جنيه`, `Total: ${totalDueReminderAmount} EGP`, `Gesamt: ${totalDueReminderAmount} EGP`)}
                  </span>
                </div>
                <p className="text-[11px] text-amber-800/80 dark:text-amber-200/80 font-bold">
                  {_t('أولياء أمور لديهم مبلغ مستحق — أرسل تذكيراً بالدفع من هنا. التذكير لا يغيّر أي سجل دفع.', 'Parents with an amount due — send a payment reminder from here. A reminder never changes any payment record.', 'Eltern mit fälligem Betrag – Erinnerung hier senden. Eine Erinnerung ändert keinen Zahlungsdatensatz.')}
                </p>
                {duePaymentReminders.map((cycle) => {
                  const cycleStudent = (students || []).find(s => s.id === cycle.studentId);
                  const cycleContact = cycleStudent
                    ? resolveStudentWhatsAppContact(cycleStudent, { parentOnly: true })
                    : { contact: cycle.parentPhone || '', cleanForUrl: formatWhatsAppPhone(cycle.parentPhone || ''), hasContact: isValidWhatsAppContact(formatWhatsAppPhone(cycle.parentPhone || ''), false) };
                  const isPending = pendingPaymentConfirm?.cycleId === cycle.id;
                  return (
                    <div key={cycle.id} className="bg-surface border border-surface-border rounded-xl p-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div dir="auto" className="text-xs font-black text-text-main break-words text-start flex items-center gap-1 flex-wrap min-w-0">
                          <span>{cycle.studentName}</span>
                          {cycle.groupName && (
                            <span dir="auto" title={cycle.groupName} className="text-[9px] px-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 font-normal break-words text-start min-w-0">
                              {cycle.groupName}
                            </span>
                          )}
                        </div>
                        <div dir="auto" className="text-[11px] text-text-muted break-words text-start mt-0.5 min-w-0">
                          <span>💰 {_t(`${cycle.amountDue} جنيه`, `${cycle.amountDue} EGP`, `${cycle.amountDue} EGP`)}</span>
                          {cycle.cycleLength > 1 && (() => {
                            const actual = cycle.completedLessonDates?.length || cycle.lessonIds?.length || 0;
                            const full = actual >= cycle.cycleLength && !(cycle.amountPaid && cycle.amountPaid > 0);
                            return <span> • {full
                              ? _t(`باقة ${cycle.cycleLength} حصص`, `${cycle.cycleLength}-session package`, `Paket mit ${cycle.cycleLength} Sitzungen`)
                              : _t(`عن ${actual} حصص`, `for ${actual} sessions`, `für ${actual} Sitzungen`)}</span>;
                          })()}
                          <span> • {cycleContact.hasContact ? formatContactDisplay(cycleContact.contact) : _t('بدون رقم ⚠️', 'No Number ⚠️', 'Keine Nummer ⚠️')}</span>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleSendPaymentReminder(cycle)}
                        disabled={!cycleContact.hasContact || isPending || isSending || isSendingPaymentReminder || Boolean(pendingPaymentConfirm) || Boolean(pendingSendConfirm) || Boolean(pendingGroupSendConfirm)}
                        className={`px-3 py-1.5 min-h-[44px] rounded-xl text-[11px] font-black transition-all flex items-center justify-center gap-1 cursor-pointer shadow-xs shrink-0 ${
                          cycleContact.hasContact && !isPending && !isSendingPaymentReminder && !pendingPaymentConfirm
                            ? 'bg-amber-600 hover:bg-amber-700 text-white active:scale-98'
                            : 'bg-slate-300 dark:bg-slate-700 text-slate-500 cursor-not-allowed'
                        }`}
                      >
                        <Send className="w-3.5 h-3.5" />
                        <span>{_t('إرسال تذكير', 'Send reminder', 'Erinnerung senden')}</span>
                      </button>
                    </div>
                  );
                })}
                {/* BUG-07 pattern: opening WhatsApp is NOT a send — the teacher
                    confirms the actual send, and only then is the reminder
                    recorded (in the payment-reminder store only). */}
                {pendingPaymentConfirm && (
                  <div className="bg-amber-50 dark:bg-amber-950/40 border border-amber-400/60 rounded-xl p-2.5 space-y-2">
                    <p className="text-xs font-bold text-amber-800 dark:text-amber-200">
                      {_t(
                        `هل أرسلت تذكير الدفع لـ ${pendingPaymentConfirm.studentName} على واتساب فعلاً؟`,
                        `Did you actually send the payment reminder to ${pendingPaymentConfirm.studentName} on WhatsApp?`,
                        `Hast du die Zahlungserinnerung an ${pendingPaymentConfirm.studentName} wirklich über WhatsApp gesendet?`
                      )}
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={handleConfirmPaymentReminderSent}
                        className="flex-1 py-1.5 px-2 min-h-[48px] bg-primary hover:bg-primary-hover text-white rounded-xl text-xs font-black cursor-pointer"
                      >
                        {_t('✅ نعم، تم الإرسال', '✅ Yes, sent', '✅ Ja, gesendet')}
                      </button>
                      <button
                        type="button"
                        onClick={() => setPendingPaymentConfirm(null)}
                        className="flex-1 py-1.5 px-2 min-h-[48px] bg-surface hover:bg-surface-hover border border-surface-border text-text-main rounded-xl text-xs font-bold cursor-pointer"
                      >
                        {_t('❌ لا، لم أرسل بعد', '❌ No, not yet', '❌ Nein, noch nicht')}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Custom Template Editor Drawer */}
            {templateType === 'custom' && (
              <div className="bg-surface border border-surface-border rounded-xl p-2.5 space-y-1.5">
                <div className="flex items-center justify-between text-xs font-bold text-text-main">
                  <span>{_t('قالب الرسالة المخصص:', 'Custom Template:', 'Eigene Vorlage:')}</span>
                  <span className="text-[10px] text-text-muted">{_t('استخدم المتغيرات أدناه', 'Use variables', 'Variablen nutzen')}</span>
                </div>
                <textarea
                  value={customTemplateText}
                  onChange={(e) => setCustomTemplateText(e.target.value)}
                  rows={3}
                  className="w-full p-2 bg-surface-hover border border-surface-border rounded-lg text-xs leading-relaxed text-text-main font-mono"
                />
                <div className="flex items-center gap-1 flex-wrap text-[10px] text-primary">
                  <code className="bg-slate-100 dark:bg-slate-800 px-1 py-0.5 rounded">{'{اسم_الطالب}'}</code>
                  <code className="bg-slate-100 dark:bg-slate-800 px-1 py-0.5 rounded">{'{اسم_ولي_الأمر}'}</code>
                  <code className="bg-slate-100 dark:bg-slate-800 px-1 py-0.5 rounded">{'{اليوم}'}</code>
                  <code className="bg-slate-100 dark:bg-slate-800 px-1 py-0.5 rounded">{'{التاريخ}'}</code>
                  <code className="bg-slate-100 dark:bg-slate-800 px-1 py-0.5 rounded">{'{الوقت}'}</code>
                  <code className="bg-slate-100 dark:bg-slate-800 px-1 py-0.5 rounded">{'{الشرح}'}</code>
                  <code className="bg-slate-100 dark:bg-slate-800 px-1 py-0.5 rounded">{'{الواجب}'}</code>
                  <code className="bg-slate-100 dark:bg-slate-800 px-1 py-0.5 rounded">{'{اسم_المعلم}'}</code>
                </div>
              </div>
            )}
          </div>

          {/* RIGHT / QUEUE LIST PANE (Visible on desktop or when toggled on mobile) */}
          <div className={`${showStudentsListDrawer ? 'block' : 'hidden lg:flex'} lg:col-span-5 flex flex-col space-y-2`}>
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <span className="text-xs font-black text-text-main flex items-center gap-1">
                <Users className="w-3.5 h-3.5 text-primary" />
                <span>{_t('قائمة الطلاب', 'Student List', 'Schülerliste')} ({queueStudents.length})</span>
              </span>

              {/* Filter Tabs */}
              <div className="flex flex-wrap items-center gap-1 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setActiveFilter('all')}
                  className={`px-2 py-0.5 min-h-[44px] rounded-md cursor-pointer transition-all ${
                    activeFilter === 'all'
                      ? 'bg-primary text-white'
                      : 'text-text-muted hover:text-text-main'
                  }`}
                >
                  الكل ({totalCount})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveFilter('pending')}
                  className={`px-2 py-0.5 min-h-[44px] rounded-md cursor-pointer transition-all ${
                    activeFilter === 'pending'
                      ? 'bg-primary text-white'
                      : 'text-text-muted hover:text-text-main'
                  }`}
                >
                  ⏳ ({pendingCount})
                </button>
                <button
                  type="button"
                  onClick={() => setActiveFilter('sent')}
                  className={`px-2 py-0.5 min-h-[44px] rounded-md cursor-pointer transition-all ${
                    activeFilter === 'sent'
                      ? 'bg-primary text-white'
                      : 'text-text-muted hover:text-text-main'
                  }`}
                >
                  ✅ ({sentCount})
                </button>
                {/* Idea 13 — "without number": students with no WhatsApp
                    number, shown alone (their send button is disabled). */}
                <button
                  type="button"
                  onClick={() => setActiveFilter('noNumber')}
                  className={`px-2 py-0.5 min-h-[44px] rounded-md cursor-pointer transition-all ${
                    activeFilter === 'noNumber'
                      ? 'bg-primary text-white'
                      : 'text-text-muted hover:text-text-main'
                  }`}
                  title={_t('طلاب بلا رقم واتساب', 'Students without a WhatsApp number', 'Schüler ohne WhatsApp-Nummer')}
                >
                  {_t('بدون رقم', 'No number', 'Keine Nr.')} ({noNumberCount})
                </button>
              </div>
            </div>

            {/* Scrollable Student List */}
            <div className="flex-1 overflow-y-auto space-y-1 max-h-[320px] sm:max-h-[420px] pr-1">
              {queueStudents.map((st, idx) => {
                const isCurrent = idx === currentIndex;
                const isSent = Boolean(sentMap[st.id]);
                const isSkipped = skippedSet.has(st.id);

                // Same contact resolution as the send button (idea 13):
                // the "بدون رقم" label and the filter below can never
                // disagree with whether this student can be messaged.
                const contactInfo = getQueueStudentContact(st);

                // Apply filter
                if (activeFilter === 'pending' && (isSent || isSkipped)) return null;
                if (activeFilter === 'sent' && !isSent) return null;
                if (activeFilter === 'skipped' && !isSkipped) return null;
                if (activeFilter === 'noNumber' && contactInfo.hasContact) return null;

                const stLesson = morningMode ? (studentLessonMap[st.id] || fallbackSyntheticLesson) : firstUnsentLesson(st);
                const attStatus = resolveStudentReportAttendance(
                  st.id,
                  stLesson,
                  stLesson.report?.studentAttendance || {},
                  stLesson.report || {},
                  true
                );

                return (
                  <div
                    key={st.id}
                    className={`p-2 rounded-xl border transition-all flex items-center justify-between gap-2 ${
                      isCurrent
                        ? 'bg-primary/10 dark:bg-primary/20 border-primary/50 shadow-xs ring-2 ring-primary/20'
                        : isSent
                          ? 'bg-surface border-surface-border opacity-70 hover:opacity-100 hover:bg-slate-50'
                          : isSkipped
                            ? 'bg-surface border-amber-300/60 opacity-80'
                            : 'bg-surface border-surface-border hover:bg-slate-50'
                    }`}
                  >
                    {/* Review 13 #63: the row's main area is a real
                        button (keyboard + screen-reader reachable);
                        the copy button stays a sibling, not nested. */}
                    <button
                      type="button"
                      onClick={() => {
                        setCurrentIndex(idx);
                        setShowStudentsListDrawer(false);
                      }}
                      aria-label={st.name}
                      aria-current={isCurrent ? 'true' : undefined}
                      className="flex items-center gap-2 min-w-0 flex-1 min-h-[44px] text-start cursor-pointer rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/60"
                    >
                      <div className={`w-5 h-5 rounded-md flex items-center justify-center font-black text-[10px] shrink-0 ${
                        isCurrent
                          ? 'bg-primary text-white'
                          : isSent
                            ? 'bg-primary/10 dark:bg-primary/20 text-primary'
                            : isSkipped
                              ? 'bg-amber-100 text-amber-700'
                              : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400'
                      }`}>
                        {isSent ? '✓' : isSkipped ? '⏭️' : idx + 1}
                      </div>

                      <div className="min-w-0">
                        <div dir="auto" className="text-xs font-black text-text-main break-words text-start flex items-center gap-1 flex-wrap min-w-0">
                          <span>{st.name}</span>
                          {stLesson.groupName && (
                            <span dir="auto" title={stLesson.groupName} className="text-[9px] px-1 rounded bg-slate-100 dark:bg-slate-800 text-slate-500 font-normal break-words text-start min-w-0">
                              {stLesson.groupName}
                            </span>
                          )}
                        </div>
                        <div dir="auto" className="text-[10px] text-text-muted break-words text-start flex items-center gap-1 flex-wrap mt-0.5 min-w-0">
                          <span>{contactInfo.hasContact ? formatContactDisplay(contactInfo.contact) : _t('بدون رقم', 'No number', 'Keine Nr.')}</span>
                          <span className={`px-1 rounded font-bold ${
                            attStatus === 'present' ? 'text-primary bg-primary/10' : attStatus === 'late' ? 'text-amber-600 bg-amber-50' : attStatus === 'absent' ? 'text-red-600 bg-red-50' : 'text-slate-500 bg-slate-100'
                          }`}>
                            {attStatus === 'present' ? 'حاضر' : attStatus === 'late' ? 'متأخر' : attStatus === 'absent' ? 'غائب' : 'غير مسجل'}
                          </span>
                        </div>
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      {/* Idea 12 — "copy only" for this row: copies the row's
                          message text without opening WhatsApp and without
                          marking it sent. stopPropagation so copying does
                          not select the row. */}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          void handleCopyRowMessage(st);
                        }}
                        className="w-11 h-11 min-h-[44px] flex items-center justify-center rounded-md text-text-muted hover:text-text-main hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors cursor-pointer"
                        title={_t('نسخ رسالة هذا الطالب فقط (بدون فتح واتساب)', 'Copy only this student’s message (without opening WhatsApp)', 'Nur die Nachricht dieses Schülers kopieren (ohne WhatsApp zu öffnen)')}
                        aria-label={_t('نسخ رسالة الطالب', 'Copy student message', 'Nachricht kopieren')}
                      >
                        {copiedStudentId === st.id ? (
                          <Check className="w-3.5 h-3.5 text-primary" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                      </button>
                      {isSent ? (
                        <span className="text-[10px] font-black text-primary flex items-center gap-0.5 bg-primary/10 dark:bg-primary/20 px-1 py-0.5 rounded">
                          <Check className="w-2.5 h-2.5" />
                          <span>{sentMap[st.id]}</span>
                        </span>
                      ) : isSkipped ? (
                        <span className="text-[10px] font-black text-amber-600 bg-amber-50 px-1 py-0.5 rounded">
                          ⏭️
                        </span>
                      ) : (
                        <span className="text-[10px] font-bold text-slate-400">
                          ⏳
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Bottom Actions inside list pane */}
            <div className="pt-1.5 border-t border-surface-border flex flex-wrap items-center justify-between gap-2">
              <button
                type="button"
                onClick={handleMarkAllSent}
                className="text-[11px] font-bold text-primary hover:underline cursor-pointer flex items-center gap-1 min-h-[44px] px-2"
                title={_t('وسم جميع الطلاب كمرسل', 'Mark all sent', 'Alle als gesendet')}
              >
                <CheckSquare className="w-3 h-3" />
                <span>{_t('وسم الكل كمرسل ✅', 'Mark All Sent', 'Alle als gesendet')}</span>
              </button>

              <button
                type="button"
                onClick={handleResetQueue}
                className="text-[11px] font-bold text-red-500 hover:underline cursor-pointer flex items-center gap-1 min-h-[44px] px-2"
                title={_t('مسح السجل والبدء من الصفر', 'Reset queue', 'Zurücksetzen')}
              >
                <RefreshCw className="w-3 h-3" />
                <span>{_t('إعادة ضبط', 'Reset', 'Zurücksetzen')}</span>
              </button>
            </div>
          </div>

        </div>

      </div>
    </DrillInPageShell>
  , document.body);
};
