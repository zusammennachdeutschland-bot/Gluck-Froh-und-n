import React, { useState, useEffect, useMemo, useRef } from 'react';
import { studentBelongsToGroup } from '../utils/studentGroups';
import { DrillInPageShell } from '../shared/components/DrillInPageShell';
import { escapeBelongsToOverlayOverPage } from '../shared/backNavigation';
import { useLocalToast } from '../shared/useLocalToast';
import { useApp } from '../context/AppContext';
import { isRedundantScreenHidden } from '../utils/boodyFeatureRegistry';
import { storage } from '../services/storageService';
import { Lesson, Student, AttendanceStatus, HomeworkStatus, PaymentStatus, LessonReport, StudentSessionPerformance, GrainLessonMetadata } from '../types';
import { 
  X, Video, MapPin, Send, Phone, CheckCircle2, Check,
  Clock, AlertCircle, Award, DollarSign, ExternalLink, Navigation,
  Zap, UserPlus, XCircle, Ban, Edit2, Plus, ClipboardCheck, Wallet, Landmark,
  MessageCircle, Users, Copy, Trash2, RefreshCw, BookOpen, Link2
} from 'lucide-react';
import { StudentSessionPerformanceSelector } from './StudentSessionPerformanceSelector';
import { ArabicParentReportModal } from './ArabicParentReportModal';
import { buildOneTapCertificatePrefill } from '../utils/certificatePrefill';
// Hang hunt team 5 (2026-12-24): certificate modals are lazy — a
// static import dragged CreateCertificateModal/CertificatePreviewModal
// + certificateExportUtils into this surface's first-open parse.
const CreateCertificateModal = React.lazy(() =>
  import('./certificates/CreateCertificateModal').then(m => ({ default: m.CreateCertificateModal })));
import type { OneTapCertificatePrefill } from '../utils/certificatePrefill';
import { LessonReminderModal } from './LessonReminderModal';
import { HomeworkFollowUpModal } from './HomeworkFollowUpModal';
// Hang hunt team 5 (2026-12-24): GroupProfileModal is tap-opened only; lazy so
// it is not parsed on first entry/open of this surface.
const GroupProfileModal = React.lazy(() =>
  import('./GroupProfileModal').then(m => ({ default: m.GroupProfileModal })));
import { GrainLessonMatcherPanel } from './GrainLessonMatcherPanel';
import { GrainTitlePicker } from './GrainTitlePicker';
import { LernstudioHomeworkModal } from '../shared/components/LernstudioHomeworkModal';
import { useSyncedHomeworkData } from '../hooks/useSyncedHomeworkData';
import { resolveLinkedOnlineHomeworkForLesson } from '../utils/lessonHomeworkLinkUtils';
import { getPendingHomeworkFollowUps } from '../utils/homeworkFollowUpUtils';
import { buildWhatsAppUrl, whatsAppLinkTarget, openWhatsAppUrl, buildWhatsAppGroupUrl, copyTextThenOpenWhatsApp, formatWhatsAppPhone, resolveStudentWhatsAppContact } from '../utils/phoneUtils';
import { resolveGroupInviteLink } from '../utils/reportCardShare';
import { getTeacherArabicName, getTeacherEnglishName } from '../utils/teacherUtils';
import { calculateSequentialSessionNumber, getLessonSessionNumber, computeStartingSessionNumberForTargetLesson, isGroupPerLesson, shouldShowLessonPaymentCollection, resolveEffectiveLessonPaid, isEffectivelyOnlineLesson, isEffectivelyOfflineLesson, normalizeTime, cleanSelectLabelName } from '../utils/lessonUtils';
import { getMissingGradesGaps } from '../utils/gradesNudge';
import { getStudentCyclePricing } from '../utils/paymentUtils';
import { buildPaymentMethodLines } from '../utils/paymentMethodsUtils';
import { resolveFinanceAccountId, resolveGroupDefaultFinanceAccountId } from '../services/financeService';
import { formatLocalDate, normalizeDateToISO, parseLocalDate } from '../utils/timeUtils';
import { countStudentAttendanceForCertificate } from '../utils/certificateUtils';
import { isStudentMatchingLessonWeek } from '../utils/scheduleUtils';
import { resolveCanonicalZoomLinkStatus } from '../services/zoomSessionStandardizer';
import { detectMeetingLinkPlatform } from '../utils/groupPlatformUtils';
import { isGrainRecordingUrl, isPlaceholderGrainRecordingUrl } from '../services/grainService';
import {
  applyLectureTitleToReport,
  applyLectureHomeworkToReport,
  buildStudentEvaluationTexts,
  type LectureStudentEvaluation
} from '../services/grainSummaryComposer';
import { inAppToast } from '../shared/inAppDialog';

// F-P1-1 / F-P1-2 — absent students are NEVER paid. Single source of truth
// for one student's effective payment entry: attendance beats everything —
// a pre-filled offline 'paid' entry, an explicit 'paid' entry written by the
// payment toggle before the student was marked absent, and the offline
// auto-paid default. Applies to online and offline lessons alike, per-lesson
// and cycle alike. Present students keep the existing rule exactly: an
// explicit entry wins, otherwise offline defaults to paid (with the fee as
// the amount) and online defaults to pending — except P2-3 (re-review
// 2026-12-01): the offline default fires only when there IS a fee to pay.
// With fee 0 ("no price") a present student stays 'pending': stamping
// 'paid' on 0 would settle the lesson without ever asking the teacher for
// the price, and Finance would never bill it.
// P2-6 (review round 3; Abdo 2026-12-02 "حوّل القديم لـ pending"): the
// same "no price" rule now also applies to an EXPLICIT saved entry — a
// 'paid' entry with no money behind it (amount 0 and fee 0) is "no price",
// not a payment, so it returns to 'pending' instead of being re-saved as
// paid forever. This supersedes the old "explicit entry still wins"
// behaviour for the paid-on-0 case only: an explicit paid entry WITH money
// (amount > 0) or a fee still wins. A truly free (exempted) lesson is the
// only exception — pass isExempted for it.
// Round22: variant stored tokens equal canonical; boolean money is
// 0 (never 1 EGP / a fee), grouped-string money reads; archived
// (any spelling) = doesn't exist.
const TOK35: Record<string, string> = { 'تم_استلام_الكاش': 'paid', 'money_is_in': 'paid', 'transfer_arrived': 'paid', 'geld_überwiesen': 'paid', 'قبضت_الفلوس': 'paid', 'bill_still_open': 'not_paid', 'ما_دفعوش_لسه': 'not_paid', 'payment_overdue': 'not_paid', 'دفعت_عشره_في_الميه': 'partial', 'دفعت_عشرة_في_المية': 'partial', 'ten_percent_paid': 'partial', 'zehn_prozent_bezahlt': 'partial', 'دفعت_حته_صغيره': 'partial', 'دفعت_حتة_صغيرة': 'partial', 'جزء_صغير_اتدفع': 'partial', 'كانت_حاضره_في_الحصه': 'present', 'كانت_حاضرة_في_الحصة': 'present', 'attended_the_session': 'present', 'حضرت_من_أول_الحصه': 'present', 'حضرت_من_اول_الحصه': 'present', 'ما_حضرتش_السيشن': 'absent', 'حصه_ويبكس': 'online', 'حصة_ويبكس': 'online', 'webex_lesson': 'online', 'per_webex': 'online', 'facebook_live_lesson': 'online', 'حصه_في_المدرسه': 'offline', 'حصة_في_المدرسة': 'offline', 'in_der_schule': 'offline', 'at_school_lesson': 'offline', 'الحصه_اتلغت_من_عندي': 'cancelled', 'الحصة_اتلغت_من_عندي': 'cancelled', 'lesson_got_cancelled': 'cancelled', 'stunde_wurde_abgesagt': 'cancelled', 'الدرس_اتكنسل': 'cancelled', 'الحصه_دي_هديه': 'exempted', 'الحصة_دي_هدية': 'exempted', 'بدون_مقابل_مادي': 'exempted', 'ohne_bezahlung': 'exempted', 'دروس_خصوصيه': 'income', 'دروس_خصوصية': 'income', 'private_lessons_income': 'income', 'nachhilfeeinnahmen': 'income', 'مصاريف_سفر': 'expense', 'travel_expenses': 'expense', 'reisekosten': 'expense', 'مصاريف_علاج': 'expense', 'كل_سبعتاشر_يوم': 'every_17_days', 'every_seventeen_days': 'every_17_days', 'alle_siebzehn_tage': 'every_17_days', 'كل_سبعتاشر_شهر': 'every_17_months', 'every_seventeen_months': 'every_17_months', 'alle_siebzehn_monate': 'every_17_months', 'كل_تمنتاشر_يوم': 'every_18_days', 'every_eighteen_days': 'every_18_days', 'alle_achtzehn_tage': 'every_18_days', 'كل_سبعين_يوم': 'every_70_days', 'every_seventy_days': 'every_70_days', 'alle_siebzig_tage': 'every_70_days', /* R57 lessons */ 'money_arrived': 'paid', 'payment_went_through': 'paid', 'تمت_عملية_الدفع': 'paid', 'تمت_عمليه_الدفع': 'paid', 'transfer_completed': 'paid', 'التحويل_تم': 'paid', 'استلمت_كاش': 'paid', 'geld_ist_da': 'paid', 'الفلوس_جت': 'paid', 'payment_still_outstanding': 'not_paid', 'لسه_ما_دفعوش': 'not_paid', 'awaiting_transfer': 'not_paid', 'invoice_unpaid': 'not_paid', 'الفاتورة_غير_مدفوعة': 'not_paid', 'الفاتوره_غير_مدفوعه': 'not_paid', 'no_payment_yet': 'not_paid', 'لسه_مفيش_دفع': 'not_paid', 'paid_a_fifth': 'partial', 'دفعت_الخمس': 'partial', 'twenty_percent_paid': 'partial', 'zwanzig_prozent_bezahlt': 'partial', 'دفعت_حتة_منها': 'partial', 'دفعت_حته_منها': 'partial', 'دفع_جزئي_من_المبلغ': 'partial', 'was_in_the_session': 'present', 'كانت_في_السيشن': 'present', 'حضرت_السيشن': 'present', 'joined_the_session': 'present', 'war_in_der_stunde': 'present', 'دخلت_الحصة': 'present', 'دخلت_الحصه': 'present', 'ما_ظهرتش': 'absent', 'غابت_عن_السيشن': 'absent', 'ما_دخلتش_الحصة': 'absent', 'ما_دخلتش_الحصه': 'absent', 'signal_lesson': 'online', 'حصة_سيجنال': 'online', 'حصه_سيجنال': 'online', 'per_signal': 'online', 'حصة_سكايب': 'online', 'حصه_سكايب': 'online', 'per_skype': 'online', 'حصة_أونلاين_على_زووم': 'online', 'حصه_أونلاين_علي_زووم': 'online', 'حصه_اونلاين_علي_زووم': 'online', 'حصة_في_السنتر': 'offline', 'حصه_في_السنتر': 'offline', 'vor_ort_stunde': 'offline', 'حضوري_في_السنتر': 'offline', 'im_zentrum': 'offline', 'حصة_في_المركز': 'offline', 'حصه_في_المركز': 'offline', 'الدرس_اتلغى_النهاردة': 'cancelled', 'الدرس_اتلغي_النهارده': 'cancelled', 'session_was_cancelled': 'cancelled', 'اتكنسلت_الحصة': 'cancelled', 'اتكنسلت_الحصه': 'cancelled', 'unterricht_fällt_aus': 'cancelled', 'no_charge_for_this_lesson': 'exempted', 'الحصة_دي_من_غير_حساب': 'exempted', 'الحصه_دي_من_غير_حساب': 'exempted', 'without_payment': 'exempted', 'بدون_دفع': 'exempted', 'gratis_stunde': 'exempted', 'كل_أربعتاشر_يوم': 'every_14_days', 'كل_اربعتاشر_يوم': 'every_14_days', 'every_fourteen_days': 'every_14_days', 'alle_vierzehn_tage': 'every_14_days', 'كل_أربعتاشر_شهر': 'every_14_months', 'كل_اربعتاشر_شهر': 'every_14_months', 'every_fourteen_months': 'every_14_months', 'alle_vierzehn_monate': 'every_14_months', 'كل_ستاشر_يوم': 'every_16_days', 'every_sixteen_days': 'every_16_days', 'alle_sechzehn_tage': 'every_16_days', 'كل_ستين_يوم': 'every_60_days', 'every_sixty_days': 'every_60_days', 'alle_sechzig_tage': 'every_60_days', 'بيع_مذكرات': 'income', 'notes_sales': 'income', 'skriptverkauf': 'income', 'side_income': 'income', 'دخل_جانبي': 'income', 'صيانة_لابتوب': 'expense', 'صيانه_لابتوب': 'expense', 'laptop_repair': 'expense', 'laptopreparatur': 'expense', 'مصاريف_أكل': 'expense', 'مصاريف_اكل': 'expense', /* R56 lessons */ 'amount_received_in_full': 'paid', 'تم_استلام_المبلغ_كاملا': 'paid', 'received_the_money': 'paid', 'وصلني_المبلغ': 'paid', 'payment_confirmed': 'paid', 'تم_تأكيد_الدفع': 'paid', 'zahlung_bestätigt': 'paid', 'payment_not_yet_received': 'not_paid', 'لسه_الفلوس_ما_وصلتش': 'not_paid', 'still_waiting_for_payment': 'not_paid', 'مستني_الدفع': 'not_paid', 'amount_still_pending': 'not_paid', 'المبلغ_لسه_معلق': 'not_paid', 'paid_a_third': 'partial', 'دفعت_التلت': 'partial', 'paid_one_third': 'partial', 'fifty_percent_paid': 'partial', 'fünfzig_prozent_bezahlt': 'partial', 'دفعت_شوية_منها': 'partial', 'دفعت_شويه_منها': 'partial', 'paid_a_little_of_it': 'partial', 'showed_up_for_class': 'present', 'حضرت_الحصة_كلها': 'present', 'حضرت_الحصه_كلها': 'present', 'كانت_موجودة_في_الحصة': 'present', 'كانت_موجوده_في_الحصه': 'present', 'attended_fully': 'present', 'غابت_عن_الحصة': 'absent', 'غابت_عن_الحصه': 'absent', 'war_abwesend': 'absent', 'ما_جتش_الحصة': 'absent', 'ما_جتش_الحصه': 'absent', 'skipped_the_lesson': 'absent', 'telegram_lesson': 'online', 'حصة_تيليجرام': 'online', 'حصه_تيليجرام': 'online', 'per_telegram': 'online', 'teams_lesson': 'online', 'حصة_تيمز': 'online', 'حصه_تيمز': 'online', 'google_meet_lesson': 'online', 'حصة_وجها_لوجه': 'offline', 'حصه_وجها_لوجه': 'offline', 'vor_ort_unterricht': 'offline', 'lesson_dropped': 'cancelled', 'اتلغت_حصة_النهاردة': 'cancelled', 'اتلغت_حصه_النهارده': 'cancelled', 'unterricht_abgesagt': 'cancelled', 'الحصة_اتكنسلت': 'cancelled', 'الحصه_اتكنسلت': 'cancelled', 'من_غير_مقابل': 'exempted', 'بدون_رسوم': 'exempted', 'مجانا_بالكامل': 'exempted', 'كل_تلاتاشر_يوم': 'every_13_days', 'every_thirteen_days': 'every_13_days', 'alle_dreizehn_tage': 'every_13_days', 'كل_تلاتاشر_شهر': 'every_13_months', 'every_thirteen_months': 'every_13_months', 'alle_dreizehn_monate': 'every_13_months', 'كل_خمستاشر_يوم': 'every_15_days', 'every_fifteen_days': 'every_15_days', 'alle_fünfzehn_tage': 'every_15_days', 'كل_خمسين_يوم': 'every_50_days', 'every_fifty_days': 'every_50_days', 'alle_fünfzig_tage': 'every_50_days', 'extra_income': 'income', 'بيع_كتب': 'income', 'book_sales': 'income', 'buchverkauf': 'income', 'household_expenses': 'expense', 'haushaltskosten': 'expense', 'تصليح_موبايل': 'expense', 'phone_repair': 'expense', 'handyreparatur': 'expense', /* R55 lessons */ 'zahlung_erledigt': 'paid', 'دفعته_خلاص': 'paid', 'paid_successfully': 'paid', 'erfolgreich_bezahlt': 'paid', 'betrag_eingezahlt': 'paid', 'cash_deposited': 'paid', 'أودعت_المبلغ': 'paid', 'اودعت_المبلغ': 'paid', 'balance_still_due': 'not_paid', 'عليها_مبلغ_لسه': 'not_paid', 'outstanding_balance': 'not_paid', 'لسه_ما_خلصش_الحساب': 'not_paid', 'rechnung_noch_offen': 'not_paid', 'المديونيه_لسه_قائمه': 'not_paid', 'المديونية_لسه_قائمة': 'not_paid', 'paid_two_thirds': 'partial', 'zwei_drittel_bezahlt': 'partial', 'دفعت_الربع': 'partial', 'quarter_paid': 'partial', 'ein_viertel_bezahlt': 'partial', 'دفعت_معظمها': 'partial', 'most_of_it_paid': 'partial', 'entered_the_lesson': 'present', 'war_im_unterricht': 'present', 'حضرت_الدرس': 'present', 'attended_the_class': 'present', 'am_unterricht_teilgenommen': 'present', 'nicht_teilgenommen': 'absent', 'ما_حضرتش_الدرس': 'absent', 'missed_the_lesson': 'absent', 'stunde_verpasst': 'absent', 'whatsapp_call_lesson': 'online', 'discord_lesson': 'online', 'حصه_ديسكورد': 'online', 'حصة_ديسكورد': 'online', 'meet_unterricht': 'online', 'حصه_واتساب': 'online', 'حصة_واتساب': 'online', 'per_whatsapp': 'online', 'الحصه_مش_هتتعمل': 'cancelled', 'الحصة_مش_هتتعمل': 'cancelled', 'lesson_will_not_take_place': 'cancelled', 'stunde_entfällt': 'cancelled', 'الدرس_مش_هيتعمل': 'cancelled', 'no_lesson_this_week': 'cancelled', 'مفيش_درس_الأسبوع_ده': 'cancelled', 'أول_حصه_مجانا': 'exempted', 'أول_حصة_مجانا': 'exempted', 'first_lesson_free': 'exempted', 'erste_stunde_gratis': 'exempted', 'حصه_تعارف_مجانيه': 'exempted', 'حصة_تعارف_مجانية': 'exempted', 'intro_lesson_free': 'exempted', 'كل_حداشر_يوم': 'every_11_days', 'every_eleven_days': 'every_11_days', 'alle_elf_tage': 'every_11_days', 'كل_حداشر_شهر': 'every_11_months', 'every_eleven_months': 'every_11_months', 'alle_elf_monate': 'every_11_months', 'كل_اتناشر_شهر': 'every_12_months', 'every_twelve_months': 'every_12_months', 'alle_zwölf_monate': 'every_12_months', 'كل_أربعين_يوم': 'every_40_days', 'كل_اربعين_يوم': 'every_40_days', 'every_forty_days': 'every_40_days', 'alle_vierzig_tage': 'every_40_days', 'هديه_ماليه': 'income', 'هدية_مالية': 'income', 'cash_gift': 'income', 'geldgeschenk': 'income', 'مكافأه_ماليه': 'income', 'مكافأة_مالية': 'income', 'اشتراك_جيم': 'expense', 'gym_membership': 'expense', 'مصاريف_عربيه': 'expense', 'مصاريف_عربية': 'expense', 'car_expenses': 'expense', 'autokosten': 'expense', /* R54 lessons */ 'مدفوع': 'paid', 'معلق': 'pending', 'جزئي': 'partial', 'معفي': 'exempted', 'معفى': 'exempted', 'إعفاء': 'exemption', 'غير مدفوع': 'not_paid', 'مكتملة': 'completed', 'مكتمل': 'completed', 'ملغاة': 'cancelled', 'ملغية': 'cancelled', 'مجدولة': 'scheduled', 'جارية': 'in_progress', 'حاضر': 'present', 'غائب': 'absent', 'متأخر': 'late', 'أونلاين': 'online', 'اونلاين': 'online', 'حضوري': 'offline', 'محذوف': 'deleted', 'مؤرشف': 'archived', 'مصروف': 'expense', 'مصروفات': 'expense', 'دخل': 'income', 'تحويل': 'transfer', 'نقدي': 'cash', 'كاش': 'cash', 'بنك': 'bank', 'محفظة': 'wallet', 'استثمار': 'investment', 'شهري': 'monthly', 'أسبوعي': 'weekly', 'سنوي': 'yearly', 'يومي': 'daily', 'باقة': 'package', 'بالحصة': 'per_lesson', 'مدفوعة': 'paid', 'تم_الدفع': 'paid', 'غير_مدفوع': 'not_paid', 'معفية': 'exempted', 'اعفاء': 'exemption', 'جزئيا': 'partial', 'قيد_الانتظار': 'pending', 'مقدم': 'advance_payment', 'تمت': 'completed', 'ملغي': 'cancelled', 'مجدول': 'scheduled', 'قيد_التنفيذ': 'in_progress', 'جاري': 'in_progress', 'حاضرة': 'present', 'غائبة': 'absent', 'متأخرة': 'late', 'حضور': 'present', 'غياب': 'absent', 'نشط': 'active', 'نشطة': 'active', 'بدون': 'none', canceled: 'cancelled', 'مدفوعه': 'paid', 'المدفوع': 'paid', 'paid_off': 'paid', 'معفاه': 'exempted', 'المعفي': 'exempted', 'waived': 'exempted', 'unpaid': 'not_paid', 'غير_مدفوعة': 'not_paid', 'غير_مدفوعه': 'not_paid', 'لم_يدفع': 'not_paid', 'جزئياً': 'partial', 'جزئيه': 'partial', 'ملغاه': 'cancelled', 'الملغاة': 'cancelled', 'اتلغت': 'cancelled', 'مكتمله': 'completed', 'انتهت': 'completed', 'منتهية': 'completed', 'خلصت': 'completed', 'finished': 'completed', 'غايب': 'absent', 'غايبة': 'absent', 'الغائب': 'absent', 'متاخر': 'late', 'متاخرة': 'late', 'حاضره': 'present', 'حضوريه': 'offline', 'وجها_لوجه': 'offline', 'in_person': 'offline', 'onsite': 'offline', 'face_to_face': 'offline', 'حضور_شخصي': 'offline', 'عن_بعد': 'online', 'remote': 'online', 'virtual': 'online', 'نعم': 'yes', 'لا': 'no', 'ايوه': 'yes', 'أيوه': 'yes', 'مجدوله': 'scheduled', 'جاريه': 'in_progress', 'نشطه': 'active', 'مؤرشفه': 'archived', 'محذوفه': 'deleted', 'مسددة': 'paid', 'مسدد': 'paid', 'مسدده': 'paid', 'المسددة': 'paid', 'المسدد': 'paid', 'خالصة': 'paid', 'خالص': 'paid', 'خالصه': 'paid', 'سدد': 'paid', 'تم_السداد': 'paid', settled: 'paid', cleared: 'paid', paid_in_full: 'paid', 'غير_مسددة': 'not_paid', 'غير_مسدد': 'not_paid', 'غير_مسدده': 'not_paid', 'مش_مسدد': 'not_paid', unsettled: 'not_paid', 'مجاناً': 'exempted', 'مجانا': 'exempted', 'مجاني': 'exempted', 'مجانية': 'exempted', 'مجانيه': 'exempted', 'بدون_مقابل': 'exempted', 'بلا_مقابل': 'exempted', free: 'exempted', complimentary: 'exempted', 'معفاة': 'exempted', 'بعذر': 'absent', 'معذور': 'absent', 'معذورة': 'absent', 'معذوره': 'absent', 'غياب_بعذر': 'absent', 'غائب_بعذر': 'absent', 'غائبة_بعذر': 'absent', 'غايب_بعذر': 'absent', 'بدون_عذر': 'absent', 'غير_معذور': 'absent', excused: 'absent', unexcused: 'absent', 'اعتذر': 'absent', 'اعتذار': 'absent', 'مكالمة': 'online', 'مكالمه': 'online', 'فيديو': 'online', 'مكالمة_فيديو': 'online', 'زوم': 'online', zoom: 'online', video: 'online', video_call: 'online', 'حضورية': 'offline', 'جزئية': 'partial', 'مؤرشفة': 'archived', 'محذوفة': 'deleted', 'إلغاء': 'cancelled', 'الغاء': 'cancelled', 'ألغيت': 'cancelled', 'الغيت': 'cancelled', 'منجزة': 'completed', 'منجزه': 'completed', 'أنجزت': 'completed', 'انجزت': 'completed', 'دفعها': 'paid', 'دفعت': 'paid', 'مدفوعاً': 'paid', 'مدفوعا': 'paid', 'سددت': 'paid', 'سددها': 'paid', 'paid_up': 'paid', 'لم_يتم_الدفع': 'not_paid', 'بانتظار_الدفع': 'not_paid', 'مستحق': 'not_paid', 'مستحقة': 'not_paid', 'مستحقه': 'not_paid', 'آجل': 'not_paid', 'اجل': 'not_paid', 'بالآجل': 'not_paid', 'نصف_مدفوع': 'partial', 'مدفوع_جزئياً': 'partial', 'مدفوع_جزئيا': 'partial', 'دفع_جزئي': 'partial', 'half_paid': 'partial', 'partly_paid': 'partial', 'عربون': 'advance_payment', 'دفعة_مقدمة': 'advance_payment', 'دفعه_مقدمه': 'advance_payment', 'مقدماً': 'advance_payment', 'مقدما': 'advance_payment', 'deposit': 'advance_payment', 'حضر': 'present', 'حضرت': 'present', 'موجود': 'present', 'موجودة': 'present', 'موجوده': 'present', 'غاب': 'absent', 'غابت': 'absent', 'لم_يحضر': 'absent', 'لم_تحضر': 'absent', 'غير_حاضر': 'absent', 'مش_حاضر': 'absent', 'ما_حضرش': 'absent', 'محضرش': 'absent', 'no_show': 'absent', 'تأخر': 'late', 'تاخر': 'late', 'تأخرت': 'late', 'وصل_متأخر': 'late', 'حاضر_متأخر': 'late', 'اون_لاين': 'online', 'أون_لاين': 'online', 'إنترنت': 'online', 'انترنت': 'online', 'internet': 'online', 'بالزوم': 'online', 'google_meet': 'online', 'جوجل_ميت': 'online', 'وجهاً_لوجه': 'offline', 'بالحضور': 'offline', 'شخصياً': 'offline', 'شخصيا': 'offline', 'حضور_فعلي': 'offline', 'اكتملت': 'completed', 'اكتمل': 'completed', 'تمت_الحصة': 'completed', 'خلصت_الحصة': 'completed', 'done': 'completed', 'ended': 'completed', 'تم_الإلغاء': 'cancelled', 'تم_الالغاء': 'cancelled', 'ألغيت_الحصة': 'cancelled', 'الغيت_الحصة': 'cancelled', 'اتحذفت': 'deleted', 'انحذفت': 'deleted', 'حذفت': 'deleted', 'أرشفت': 'archived', 'ارشفت': 'archived', 'في_الأرشيف': 'archived', 'قادمة': 'scheduled', 'قادمه': 'scheduled', 'مقررة': 'scheduled', 'مقرره': 'scheduled', 'upcoming': 'scheduled', 'قيد_التحصيل': 'pending', 'بانتظار': 'pending', 'بدأت': 'in_progress', 'بدات': 'in_progress', 'شغالة': 'in_progress', 'شغاله': 'in_progress', 'started': 'in_progress', 'ongoing': 'in_progress', 'كل_حصة': 'per_lesson', 'بالجلسة': 'per_lesson', 'شهرياً': 'monthly', 'شهريا': 'monthly', 'أسبوعياً': 'weekly', 'اسبوعيا': 'weekly', 'سنوياً': 'yearly', 'يومياً': 'daily', 'تم_التحصيل': 'paid', 'محصلة': 'paid', 'محصل': 'paid', 'قبضت': 'paid', 'تم_القبض': 'paid', 'مدفوع_بالكامل': 'paid', 'دفع_بالكامل': 'paid', 'سدد_بالكامل': 'paid', 'تم_استلام_المبلغ': 'paid', 'المدفوعة': 'paid', 'fully_paid': 'paid', 'payment_received': 'paid', 'prepaid': 'paid', 'مدفوع_مقدماً': 'paid', 'مش_دافع': 'not_paid', 'ما_دفعش': 'not_paid', 'مادفعش': 'not_paid', 'لم_يسدد': 'not_paid', 'ما_سددش': 'not_paid', 'مديون': 'not_paid', 'مديونة': 'not_paid', 'عليه_فلوس': 'not_paid', 'مش_مدفوعة': 'not_paid', 'متأخر_في_الدفع': 'not_paid', 'outstanding': 'not_paid', 'overdue': 'not_paid', 'معفيه': 'exempted', 'إعفاء_كامل': 'exempted', 'اعفاء_كامل': 'exempted', 'خصم_كامل': 'exempted', 'free_of_charge': 'exempted', 'no_charge': 'exempted', 'بدون_فلوس': 'exempted', 'من_غير_فلوس': 'exempted', 'على_حسابي': 'exempted', 'دفع_جزء': 'partial', 'جزء_مدفوع': 'partial', 'دفعة_جزئية': 'partial', 'سدد_جزء': 'partial', 'نص_المبلغ': 'partial', 'part_paid': 'partial', 'partially': 'partial', 'دفعة_أولى': 'advance_payment', 'دفعة_اولى': 'advance_payment', 'قسط_مقدم': 'advance_payment', 'مقدم_الحجز': 'advance_payment', 'رصيد_مقدم': 'advance_payment', 'تحت_الحساب': 'advance_payment', 'advance': 'advance_payment', 'دخل_الحصة': 'present', 'دخلت': 'present', 'انضم': 'present', 'انضمت': 'present', 'حضر_الحصة': 'present', 'joined': 'present', 'attended': 'present', 'ماجاش': 'absent', 'ما_جاش': 'absent', 'مجاش': 'absent', 'ما_حضرتش': 'absent', 'تغيب': 'absent', 'تغيبت': 'absent', 'متغيب': 'absent', 'متغيبة': 'absent', 'فاتته_الحصة': 'absent', 'فاتتها_الحصة': 'absent', 'مريض': 'absent', 'مريضة': 'absent', 'عيان': 'absent', 'عيانة': 'absent', 'sick': 'absent', 'جه_متأخر': 'late', 'جت_متأخرة': 'late', 'دخل_متأخر': 'late', 'دخلت_متأخرة': 'late', 'arrived_late': 'late', 'على_الزوم': 'online', 'عن_طريق_الزوم': 'online', 'عبر_الإنترنت': 'online', 'teams': 'online', 'microsoft_teams': 'online', 'تيمز': 'online', 'skype': 'online', 'سكايب': 'online', 'مكالمة_صوتية': 'online', 'هاتفي': 'online', 'في_السنتر': 'offline', 'بالسنتر': 'offline', 'سنتر': 'offline', 'حضور_في_السنتر': 'offline', 'in_centre': 'offline', 'لغيت': 'cancelled', 'لغيتها': 'cancelled', 'ألغيتها': 'cancelled', 'اتكنسلت': 'cancelled', 'كنسلت': 'cancelled', 'ملغيه': 'cancelled', 'الملغية': 'cancelled', 'تم_إلغاؤها': 'cancelled', 'تم_الغاؤها': 'cancelled', 'اتلغت_الحصة': 'cancelled', 'خلصنا': 'completed', 'خلصنا_الحصة': 'completed', 'الحصة_خلصت': 'completed', 'منتهيه': 'completed', 'المنتهية': 'completed', 'taught': 'completed', 'محجوزة': 'scheduled', 'محددة': 'scheduled', 'مخططة': 'scheduled', 'booked': 'scheduled', 'planned': 'scheduled', 'بدأنا': 'in_progress', 'شغالين': 'in_progress', 'في_الحصة': 'in_progress', 'live': 'in_progress', 'إيرادات': 'income', 'مدخول': 'income', 'مقبوضات': 'income', 'إيداع': 'income', 'ايداع': 'income', 'راتب': 'income', 'مرتب': 'income', 'نفقات': 'expense', 'سحب': 'expense', 'withdrawal': 'expense', 'حوالة': 'transfer', 'تحويل_بنكي': 'transfer', 'ربع_سنوي': 'quarterly', 'نصف_سنوي': 'semiannual', 'half_yearly': 'semiannual', 'كل_أسبوعين': 'biweekly', 'كل_اسبوعين': 'biweekly', 'كل_شهرين': 'every_2_months', 'مرتين_شهريا': 'semimonthly', 'مرتين_في_الشهر': 'semimonthly', 'twice_monthly': 'semimonthly', 'المسدده': 'paid', 'الملغاه': 'cancelled', 'غائبه': 'absent', 'متأخره': 'late', 'مكالمه_فيديو': 'online', 'غائبه_بعذر': 'absent', 'تمت_الحصه': 'completed', 'خلصت_الحصه': 'completed', 'ألغيت_الحصه': 'cancelled', 'الغيت_الحصه': 'cancelled', 'كل_حصه': 'per_lesson', 'بالجلسه': 'per_lesson', 'باقه': 'package', 'محفظه': 'wallet', 'تسويه': 'adjustment', 'أسبوعيا': 'weekly', 'سنويا': 'yearly', 'يوميا': 'daily', 'محصله': 'paid', 'المدفوعه': 'paid', 'مدفوع_مقدما': 'paid', 'مديونه': 'not_paid', 'مش_مدفوعه': 'not_paid', 'علي_حسابي': 'exempted', 'دفعه_جزئيه': 'partial', 'دفعه_أولي': 'advance_payment', 'دفعه_اولي': 'advance_payment', 'دخل_الحصه': 'present', 'حضر_الحصه': 'present', 'متغيبه': 'absent', 'فاتته_الحصه': 'absent', 'فاتتها_الحصه': 'absent', 'مريضه': 'absent', 'عيانه': 'absent', 'جت_متأخره': 'late', 'دخلت_متأخره': 'late', 'علي_الزوم': 'online', 'مكالمه_صوتيه': 'online', 'الملغيه': 'cancelled', 'اتلغت_الحصه': 'cancelled', 'خلصنا_الحصه': 'completed', 'الحصه_خلصت': 'completed', 'المنتهيه': 'completed', 'محجوزه': 'scheduled', 'محدده': 'scheduled', 'مخططه': 'scheduled', 'في_الحصه': 'in_progress', 'حواله': 'transfer', 'بالحصه': 'per_lesson', 'غايبه': 'absent', 'متاخره': 'late', 'bezahlt': 'paid', 'vorausbezahlt': 'paid', 'unbezahlt': 'not_paid', 'nicht_bezahlt': 'not_paid', 'offen': 'not_paid', 'fällig': 'not_paid', 'faellig': 'not_paid', 'befreit': 'exempted', 'kostenlos': 'exempted', 'gratis': 'exempted', 'teilzahlung': 'partial', 'teilweise_bezahlt': 'partial', 'anzahlung': 'advance_payment', 'abgesagt': 'cancelled', 'ausgefallen': 'cancelled', 'stattgefunden': 'completed', 'abgeschlossen': 'completed', 'geplant': 'scheduled', 'anwesend': 'present', 'abwesend': 'absent', 'krank': 'absent', 'entschuldigt': 'absent', 'verspätet': 'late', 'präsenz': 'offline', 'praesenz': 'offline', 'المكتمله': 'completed', 'الحاضر': 'present', 'الحاضره': 'present', 'الغائبه': 'absent', 'المتأخر': 'late', 'المعلق': 'pending', 'المؤرشف': 'archived', 'المحذوف': 'deleted', 'النشط': 'active', 'المجدوله': 'scheduled', 'الجاريه': 'in_progress', 'الجزئي': 'partial', 'مدفوعين': 'paid', 'مسددين': 'paid', 'حاضرين': 'present', 'غائبين': 'absent', 'مكتملين': 'completed', 'ملغيين': 'cancelled', 'معفيين': 'exempted', 'متأخرين': 'late', 'استلمت': 'paid', 'وصلني': 'paid', 'تم_الاستلام': 'paid', 'وصل_المبلغ': 'paid', 'دفع_كامل': 'paid', 'سداد_كامل': 'paid', 'تم_الدفع_بنجاح': 'paid', 'خدت_الفلوس': 'paid', 'لسه_ما_دفعش': 'not_paid', 'لسا_مدفعش': 'not_paid', 'باقي_عليه': 'not_paid', 'عليه_مبلغ': 'not_paid', 'دفع_النص': 'partial', 'دفعت_النص': 'partial', 'دفع_نصف_المبلغ': 'partial', 'مجامله': 'exempted', 'إيراد': 'income', 'ايراد': 'income', 'أرباح': 'income', 'ارباح': 'income', 'einnahmen': 'income', 'einnahme': 'income', 'مصاريف': 'expense', 'خساره': 'expense', 'ausgaben': 'expense', 'ausgabe': 'expense', 'überweisung': 'transfer', 'ueberweisung': 'transfer', 'bar': 'cash', 'كل_شهر': 'monthly', 'كل_أسبوع': 'weekly', 'كل_اسبوع': 'weekly', 'كل_يوم': 'daily', 'كل_سنه': 'yearly', 'نصف_شهري': 'semimonthly', 'fortnightly': 'biweekly', 'every_two_weeks': 'biweekly', 'täglich': 'daily', 'wöchentlich': 'weekly', 'monatlich': 'monthly', 'jährlich': 'yearly', 'vierteljährlich': 'quarterly', 'halbjährlich': 'semiannual', 'مؤجله': 'scheduled', 'مؤجل': 'scheduled', 'المؤجله': 'scheduled', 'اتأجلت': 'scheduled', 'تأجيل': 'scheduled', postponed: 'scheduled', rescheduled: 'scheduled', deferred: 'scheduled', verschoben: 'scheduled', verlegt: 'scheduled', held: 'completed', conducted: 'completed', delivered: 'completed', gehalten: 'completed', 'durchgeführt': 'completed', paid_in_cash: 'paid', cash_paid: 'paid', received: 'paid', collected: 'paid', settled_up: 'paid', erhalten: 'paid', eingegangen: 'paid', partially_paid: 'partial', comped: 'exempted', in_arrears: 'not_paid', balance_due: 'not_paid', amount_due: 'not_paid', 'überfällig': 'not_paid', ueberfaellig: 'not_paid', ausstehend: 'not_paid', payment_pending: 'pending', tardy: 'late', on_time: 'present', 'pünktlich': 'present', puenktlich: 'present', absentee: 'absent', unentschuldigt: 'absent', fehlend: 'absent', distance_learning: 'online', e_learning: 'online', webinar: 'online', on_campus: 'offline', at_center: 'offline', at_centre: 'offline', classroom: 'offline', 'في_الفصل': 'offline', 'بالمدرسه': 'offline', salary: 'income', bonus: 'income', 'مكافأه': 'income', 'استرداد': 'income', rent: 'expense', 'إيجار': 'expense', 'ايجار': 'expense', 'فواتير': 'expense', 'مواصلات': 'expense', every_month: 'monthly', every_week: 'weekly', every_day: 'daily', every_year: 'yearly', alle_zwei_wochen: 'biweekly', zweimal_monatlich: 'semimonthly', '14_tägig': 'biweekly', 'كل_يومين': 'every_2_days', 'مرتين_في_الأسبوع': 'twice_weekly', 'مرتين_في_الاسبوع': 'twice_weekly', 'مرتين_أسبوعيا': 'twice_weekly', 'مرتين_اسبوعيا': 'twice_weekly', twice_a_week: 'twice_weekly', cancelled_by_student: 'cancelled', cancelled_by_teacher: 'cancelled', cancelled_by_parent: 'cancelled', canceled_by_student: 'cancelled', canceled_by_teacher: 'cancelled', canceled_by_parent: 'cancelled', in_session: 'in_progress', left_early: 'present', 'مشي_بدري': 'present', 'حضر_نص_الحصه': 'present', partial_attendance: 'present', refunded: 'not_paid', void: 'not_paid', voided: 'not_paid', 'تم_الاسترداد': 'not_paid', charged: 'not_paid', invoiced: 'not_paid', billed: 'not_paid', to_be_paid: 'not_paid', yet_to_pay: 'not_paid', pay_later: 'not_paid', 'لسه_هيدفع': 'not_paid', 'هيدفع_بعدين': 'not_paid', waived_fee: 'exempted', fee_waived: 'exempted', on_hold: 'pending', paused: 'pending', frozen: 'pending', 'معلقه': 'pending', 'موقوفه': 'pending', 'مجمده': 'pending', every_2_weeks: 'biweekly', every_other_week: 'biweekly', alle_2_wochen: 'biweekly', every_fortnight: 'biweekly', every_other_month: 'every_2_months', semi_annual: 'semiannual', 'كل_نصف_سنه': 'semiannual', 'كل_ربع_سنه': 'quarterly', jeden_monat: 'monthly', jede_woche: 'weekly', jeden_tag: 'daily', jedes_jahr: 'yearly', '3_times_a_week': 'thrice_weekly', three_times_a_week: 'thrice_weekly', 'ثلاث_مرات_أسبوعيا': 'thrice_weekly', 'ثلاث_مرات_اسبوعيا': 'thrice_weekly', 'كل_٣_أيام': 'every_3_days', 'كل_3_أيام': 'every_3_days', 'كل_٣_ايام': 'every_3_days', 'كل_3_ايام': 'every_3_days', 'كل_ثلاثه_أيام': 'every_3_days', 'كل_ثلاثه_ايام': 'every_3_days', gift: 'income', 'هديه': 'income', commission: 'income', 'عموله': 'income', taxes: 'expense', 'ضرائب': 'expense', insurance: 'expense', 'تأمين': 'expense', subscription: 'expense', 'اشتراك': 'expense', utilities: 'expense', 'مرافق': 'expense', 'كهرباء': 'expense', food: 'expense', 'طعام': 'expense', health: 'expense', 'علاج': 'expense', shopping: 'expense', 'تسوق': 'expense', travel: 'expense', 'سفر': 'expense', fees: 'expense', 'رسوم': 'expense', penalty: 'expense', 'غرامه': 'expense', donation: 'expense', 'تبرع': 'expense', fully_settled: 'paid', all_paid: 'paid', payment_complete: 'paid', payment_completed: 'paid', balance_cleared: 'paid', zero_balance: 'paid', no_balance_due: 'paid', nothing_due: 'paid', 'تمت_التسويه': 'paid', 'اتسددت': 'paid', 'اتسدد': 'paid', 'خلص_اللي_عليه': 'paid', 'خلصت_اللي_عليها': 'paid', 'مفيش_عليه_حاجه': 'paid', 'مفيش_عليها_حاجه': 'paid', overpaid: 'paid', 'دفع_زياده': 'paid', 'دفعت_زياده': 'paid', awaiting_payment: 'not_paid', pending_payment: 'not_paid', due_now: 'not_paid', will_pay: 'not_paid', promised_to_pay: 'not_paid', 'وعد_يدفع': 'not_paid', 'وعدت_تدفع': 'not_paid', 'لسه_عليه': 'not_paid', 'لسه_عليها': 'not_paid', 'متبقي_عليه': 'not_paid', 'متبقي_عليها': 'not_paid', refunded_to_parent: 'not_paid', partly_settled: 'partial', 'دفع_جزء_من_المبلغ': 'partial', 'دفعت_جزء_من_المبلغ': 'partial', 'سدد_نصها': 'partial', 'سددت_نصها': 'partial', partially_refunded: 'partial', scholarship: 'exempted', 'منحه': 'exempted', 'منحه_كامله': 'exempted', on_the_house: 'exempted', 'ضيافه': 'exempted', courtesy: 'exempted', called_off: 'cancelled', no_lesson: 'cancelled', 'مفيش_حصه': 'cancelled', 'ما_فيش_حصه': 'cancelled', lesson_done: 'completed', wrapped_up: 'completed', 'تمت_الحصه_بنجاح': 'completed', to_be_held: 'scheduled', 'لسه_هتتاخد': 'scheduled', 'لسه_هيتاخد': 'scheduled', came_late: 'late', 'وصلت_متأخره': 'late', 'وصلت_متاخره': 'late', excused_absence: 'absent', 'غياب_مبرر': 'absent', 'من_البيت': 'online', in_the_classroom: 'offline', cashback: 'income', groceries: 'expense', transportation: 'expense', medical: 'expense', education: 'expense', clothing: 'expense', entertainment: 'expense', charity: 'expense', loan_repayment: 'expense', 'زكاه': 'expense', 'صدقه': 'expense', 'بقاله': 'expense', 'أدويه': 'expense', 'ادويه': 'expense', 'ملابس': 'expense', 'ترفيه': 'expense', 'قسط': 'expense', 'مصاريف_مدرسه': 'expense', twice_a_month: 'semimonthly', once_a_week: 'weekly', once_a_month: 'monthly', 'مره_في_الأسبوع': 'weekly', 'مره_في_الاسبوع': 'weekly', 'مره_في_الشهر': 'monthly', einmal_pro_woche: 'weekly', einmal_im_monat: 'monthly', zweimal_im_monat: 'semimonthly', every_quarter: 'quarterly', twice_a_year: 'semiannual', 'مرتين_في_السنه': 'semiannual', 'تم_الدفع_بالكامل': 'paid', beglichen: 'paid', ausgeglichen: 'paid', unpaid_balance: 'not_paid', still_owes: 'not_paid', 'لسه_مدفعش': 'not_paid', noch_offen: 'not_paid', paid_half: 'partial', 'دفع_النصف': 'partial', 'fällt_aus': 'cancelled', faellt_aus: 'cancelled', fertig: 'completed', 'الجايه': 'scheduled', bevorstehend: 'scheduled', arrived_on_time: 'present', 'حضر_في_معاده': 'present', via_zoom: 'online', per_zoom: 'online', 'علي_زووم': 'online', vor_ort: 'offline', alle_zwei_monate: 'every_2_months', semi_monthly: 'semimonthly', once_a_year: 'yearly', einmal_pro_jahr: 'yearly', '4_times_a_month': 'four_times_monthly', four_times_a_month: 'four_times_monthly', 'أربع_مرات_في_الشهر': 'four_times_monthly', 'اربع_مرات_في_الشهر': 'four_times_monthly', interest: 'income', 'فوائد': 'income', dividend: 'income', pension: 'income', 'معاش': 'income', mortgage: 'expense', 'بنزين': 'expense', fuel: 'expense', parking: 'expense', 'صيانه': 'expense', maintenance: 'expense', 'حضانه': 'expense', childcare: 'expense', 'فاتوره': 'expense', bill: 'expense', 'كهربا': 'expense', 'مياه': 'expense', 'غاز': 'expense', 'تم_تحويل_المبلغ': 'paid', 'حول_المبلغ': 'paid', 'المبلغ_وصل': 'paid', 'استلمت_المبلغ': 'paid', cash_received: 'paid', money_received: 'paid', transfer_received: 'paid', 'لم_يتم_السداد': 'not_paid', payment_outstanding: 'not_paid', balance_outstanding: 'not_paid', still_to_pay: 'not_paid', offener_betrag: 'not_paid', noch_zu_zahlen: 'not_paid', 'غير_مسدد_بعد': 'not_paid', 'دفع_جزء_وباقي_جزء': 'partial', partial_payment_made: 'partial', paid_part: 'partial', 'معفي_من_الدفع': 'exempted', 'لا_يوجد_مبلغ_مستحق': 'exempted', no_fee: 'exempted', fee_exempt: 'exempted', 'gebührenfrei': 'exempted', 'الحصه_اتلغت': 'cancelled', lesson_cancelled: 'cancelled', session_cancelled: 'cancelled', wurde_abgesagt: 'cancelled', findet_nicht_statt: 'cancelled', lesson_finished: 'completed', session_completed: 'completed', 'انتهت_الحصه': 'completed', 'الحصه_انتهت': 'completed', lesson_scheduled: 'scheduled', 'الحصه_الجايه': 'scheduled', steht_an: 'scheduled', was_present: 'present', 'كان_حاضر': 'present', 'حضرت_الحصه': 'present', 'تأخرت_عن_الحصه': 'late', late_arrival: 'late', 'kam_zu_spät': 'late', 'كان_غائب': 'absent', 'لم_يحضر_الحصه': 'absent', was_absent: 'absent', nicht_erschienen: 'absent', online_via_zoom: 'online', zoom_lesson: 'online', 'حصه_أونلاين': 'online', per_video: 'online', 'über_zoom': 'online', via_meet: 'online', 'حصه_حضوريه': 'offline', in_person_lesson: 'offline', offline_lesson: 'offline', im_klassenzimmer: 'offline', 'في_المدرسه': 'offline', every_other_day: 'every_2_days', alle_zwei_tage: 'every_2_days', every_two_months: 'every_2_months', '3_times_a_month': 'three_times_monthly', three_times_a_month: 'three_times_monthly', every_half_year: 'semiannual', semi_annually: 'semiannual', alle_zwei_jahre: 'every_2_years', 'كل_سنتين': 'every_2_years', once_every_two_years: 'every_2_years', alle_drei_wochen: 'every_3_weeks', dreimal_pro_woche: 'thrice_weekly', every_six_months: 'every_6_months', 'عائد': 'income', rental_income: 'income', salary_payment: 'income', 'مرتب_شهري': 'income', supermarket: 'expense', 'سوبر_ماركت': 'expense', restaurant: 'expense', 'مطعم': 'expense', coffee: 'expense', 'قهوه': 'expense', taxi: 'expense', 'تاكسي': 'expense', pharmacy: 'expense', 'صيدليه': 'expense', doctor: 'expense', 'دكتور': 'expense', hospital: 'expense', 'مستشفي': 'expense', internet_bill: 'expense', 'اشتراك_إنترنت': 'expense', mobile_recharge: 'expense', 'شحن_موبايل': 'expense', books: 'expense', 'كتب': 'expense', printing: 'expense', 'طباعه': 'expense', car_repair: 'expense', 'تصليح_العربيه': 'expense', rent_payment: 'expense', 'دفع_الإيجار': 'expense', 'هدايا': 'expense', gifts: 'expense', 'تم_دفع_المبلغ': 'paid', 'دفع_المبلغ_كامل': 'paid', paid_the_amount: 'paid', payment_done: 'paid', 'تم_تحويل_الفلوس': 'paid', 'وصل_التحويل': 'paid', 'überwiesen': 'paid', zahlung_erhalten: 'paid', 'المبلغ_لم_يصل': 'not_paid', 'لسه_ما_وصلش': 'not_paid', not_received_yet: 'not_paid', zahlung_ausstehend: 'not_paid', rechnung_offen: 'not_paid', 'دفع_جزء_من_الفلوس': 'partial', 'جزء_اتدفع': 'partial', half_payment: 'partial', teilbetrag_bezahlt: 'partial', 'من_غير_ما_يدفع': 'exempted', kostenfrei: 'exempted', 'ohne_gebühr': 'exempted', fee_free: 'exempted', 'تم_إلغاء_الحصه': 'cancelled', lesson_was_cancelled: 'cancelled', 'stunde_fällt_aus': 'cancelled', 'الحصه_تمت': 'completed', lesson_over: 'completed', stunde_beendet: 'completed', 'الحصه_القادمه': 'scheduled', upcoming_lesson: 'scheduled', 'nächste_stunde': 'scheduled', 'حضر_في_الوقت': 'present', was_there: 'present', war_da: 'present', 'جاء_متأخر': 'late', 'verspätet_gekommen': 'late', 'ما_حضرش_الحصه': 'absent', did_not_attend: 'absent', nicht_da: 'absent', fehlte: 'absent', 'عن_طريق_الإنترنت': 'online', via_internet: 'online', online_lesson: 'online', im_online_unterricht: 'online', face_to_face_lesson: 'offline', 'حضور_في_المدرسه': 'offline', every_ten_days: 'every_10_days', alle_zehn_tage: 'every_10_days', 'كل_عشره_أيام': 'every_10_days', 'كل_عشره_ايام': 'every_10_days', 'alle_fünf_wochen': 'every_5_weeks', once_every_three_months: 'every_3_months', 'كل_ثلاثه_شهور': 'every_3_months', four_times_a_week: 'four_times_weekly', 'أربع_مرات_أسبوعيا': 'four_times_weekly', 'اربع_مرات_اسبوعيا': 'four_times_weekly', viermal_pro_woche: 'four_times_weekly', every_eighteen_months: 'every_18_months', alle_sechs_monate: 'every_6_months', freelance_income: 'income', 'دخل_إضافي': 'income', 'بيع': 'income', sales: 'income', bus_fare: 'expense', haircut: 'expense', 'حلاقه': 'expense', gym: 'expense', 'جيم': 'expense', petrol: 'expense', school_fees: 'expense', 'مصاريف_المدرسه': 'expense', water_bill: 'expense', 'فاتوره_المياه': 'expense', electricity: 'expense', 'سدد_المبلغ_بالكامل': 'paid', 'خلص_الحساب': 'paid', 'حسابه_خالص': 'paid', paid_the_full_amount: 'paid', fully_paid_up: 'paid', alles_bezahlt: 'paid', betrag_beglichen: 'paid', 'الفلوس_وصلت': 'paid', 'استلمت_الفلوس': 'paid', 'سدد_اللي_عليه': 'paid', 'دفع_اللي_عليه_كله': 'paid', 'ما_عليهوش_حاجه': 'paid', 'رصيده_صفر': 'paid', 'تمت_المحاسبه': 'paid', 'لسه_عليه_فلوس': 'not_paid', 'لسه_مديون': 'not_paid', 'في_ذمته': 'not_paid', outstanding_amount: 'not_paid', betrag_offen: 'not_paid', 'لم_يسدد_بعد': 'not_paid', 'ما_دفعش_لسه': 'not_paid', 'الفلوس_ما_وصلتش': 'not_paid', 'التحويل_ما_وصلش': 'not_paid', waiting_for_payment: 'not_paid', 'في_انتظار_التحويل': 'not_paid', 'سدد_نصف_المبلغ': 'partial', paid_half_the_amount: 'partial', paid_partly: 'partial', 'جزء_من_المبلغ_اتدفع': 'partial', 'دفع_العربون': 'advance_payment', deposit_paid: 'advance_payment', anzahlung_geleistet: 'advance_payment', 'مجاني_تماما': 'exempted', completely_free: 'exempted', lesson_cancelled_today: 'cancelled', stunde_abgesagt: 'cancelled', 'اتأجلت_الحصه': 'scheduled', 'تأجيل_الحصه': 'scheduled', lesson_postponed: 'scheduled', 'الحصه_اتأجلت_لبكره': 'scheduled', stunde_vorbei: 'completed', 'حصه_مجدوله': 'scheduled', 'معاد_الحصه_الجايه': 'scheduled', lesson_booked: 'scheduled', terminiert: 'scheduled', gebucht: 'scheduled', 'حصه_محجوزه': 'scheduled', present_today: 'present', 'تأخر_عن_الحصه': 'late', 'zu_spät': 'late', 'غاب_عن_الحصه': 'absent', absent_today: 'absent', 'مش_موجود': 'absent', remote_lesson: 'online', virtuell: 'online', 'علي_زوم': 'online', semiannually: 'semiannual', twice_yearly: 'semiannual', annually: 'yearly', 'ثلاث_مرات_شهريا': 'three_times_monthly', 'ثلاث_مرات_في_الشهر': 'three_times_monthly', dreimal_im_monat: 'three_times_monthly', rent_income: 'income', 'إيجار_وارد': 'income', 'ايجار_وارد': 'income', refund_received: 'income', 'هديه_وارده': 'income', transport: 'expense', uber: 'expense', 'أوبر': 'expense', medicine: 'expense', 'دواء': 'expense', 'طبيب': 'expense', clothes: 'expense', shoes: 'expense', 'حذاء': 'expense', 'فاتوره_النت': 'expense', phone_bill: 'expense', 'فاتوره_الموبايل': 'expense', stationery: 'expense', 'أدوات_مكتبيه': 'expense', zakat: 'expense', 'سداد_قرض': 'expense', tuition: 'expense', 'مصروفات_دراسيه': 'expense', 'خلصت_حسابها': 'paid', 'حسابها_خلص': 'paid', 'خلص_حسابه': 'paid', paid_in_full_today: 'paid', rechnung_bezahlt: 'paid', 'تم_إرسال_المبلغ': 'paid', 'وصلني_التحويل': 'paid', 'سددت_حسابها': 'paid', 'لسه_ما_سددش': 'not_paid', 'لسه_ما_سددتش': 'not_paid', 'مبلغ_مستحق': 'not_paid', 'الدفع_لم_يصل': 'not_paid', 'دفع_نص': 'partial', 'سددت_نص': 'partial', paid_a_portion: 'partial', 'الحصه_فاتت': 'completed', 'حاضر_النهارده': 'present', 'حاضره_النهارده': 'present', nicht_anwesend: 'absent', online_class: 'online', 'وجه_لوجه': 'offline', 'أسبوع_وأسبوع_لا': 'biweekly', 'كل_أسبوعين_مره': 'biweekly', zweimal_wöchentlich: 'twice_weekly', '٣_مرات_أسبوعيا': 'thrice_weekly', dreimal_wöchentlich: 'thrice_weekly', 'كل_ست_شهور': 'semiannual', 'راتب_وارد': 'income', gehalt: 'income', 'prämie': 'income', 'فوايد_بنك': 'income', zinsen: 'income', lebensmittel: 'expense', electricity_bill: 'expense', 'فاتوره_الكهربا': 'expense', stromrechnung: 'expense', 'فاتوره_الميه': 'expense', wasserrechnung: 'expense', miete: 'expense', benzin: 'expense', doctor_visit: 'expense', arzt: 'expense', apotheke: 'expense', schulgeld: 'expense', tax: 'expense', 'ضرايب': 'expense', steuer: 'expense', versicherung: 'expense', spende: 'expense', repair: 'expense', 'تصليح': 'expense', reparatur: 'expense', friseur: 'expense', 'حولت_الفلوس': 'paid', 'دفعت_كله': 'paid', 'خلاص_دفعت': 'paid', bezahlt_worden: 'paid', geld_erhalten: 'paid', all_paid_up: 'paid', 'أنهت_الدفع': 'paid', 'انهت_الدفع': 'paid', 'لسه_مديونه': 'not_paid', 'عليها_فلوس': 'not_paid', 'المبلغ_لسه_ما_وصلش': 'not_paid', 'ما_وصلش_الدفع': 'not_paid', 'لسه_عليها_حساب': 'not_paid', 'لم_يتم_الدفع_بعد': 'not_paid', 'دفعت_شويه': 'partial', 'جزء_من_المبلغ': 'partial', paid_some: 'partial', 'كانت_موجوده_النهارده': 'present', anwesend_gewesen: 'present', 'ما_جاتش': 'absent', 'غابت_النهارده': 'absent', 'präsenzunterricht': 'offline', stunde_gehalten: 'completed', 'يوم_ويوم_لا': 'every_2_days', jeden_zweiten_tag: 'every_2_days', every_two_days: 'every_2_days', 'كل_تلات_أيام': 'every_3_days', 'كل_تلات_ايام': 'every_3_days', 'نص_سنوي': 'semiannual', provision: 'income', gewinn: 'income', mieteinnahme: 'income', verkauf: 'income', geschenk: 'income', fahrtkosten: 'expense', 'أكل': 'expense', essen: 'expense', kleidung: 'expense', 'موبايل': 'expense', handy: 'expense', 'bücher': 'expense', abo: 'expense', fitnessstudio: 'expense', 'zahlung_eingegangen': 'paid', 'betrag_erhalten': 'paid', 'paid_completely': 'paid', 'vollständig_bezahlt': 'paid', 'اتحصل_المبلغ': 'paid', 'حولت_المبلغ_كامل': 'paid', 'دفعت_الحساب_كله': 'paid', 'لسه_ما_دفعتش': 'not_paid', 'ما_سددتش': 'not_paid', 'لم_تسدد_بعد': 'not_paid', 'offene_rechnung': 'not_paid', 'owes_money': 'not_paid', 'الدفع_متأخر': 'not_paid', 'لسه_الحساب_مفتوح': 'not_paid', 'دفعت_جزء': 'partial', 'سددت_جزء': 'partial', 'partial_payment': 'partial', 'سداد_جزئي': 'partial', 'دفعت_شويه_من_الحساب': 'partial', 'جات_النهارده': 'present', 'كانت_حاضره': 'present', 'war_anwesend': 'present', 'attended_today': 'present', 'showed_up': 'present', 'غايبه_النهارده': 'absent', 'مش_موجوده_النهارده': 'absent', 'war_nicht_da': 'absent', 'failed_to_attend': 'absent', 'fernunterricht': 'online', 'online_unterricht': 'online', 'في_المركز': 'offline', 'stunde_stattgefunden': 'completed', 'unterricht_gehalten': 'completed', 'lesson_held': 'completed', 'الحصه_اتعملت': 'completed', 'تم_عقد_الحصه': 'completed', 'lesson_called_off': 'cancelled', 'كل_أربع_أيام': 'every_4_days', 'كل_اربع_ايام': 'every_4_days', 'alle_drei_tage': 'every_3_days', 'every_three_days': 'every_3_days', 'كل_خمس_أيام': 'every_5_days', 'كل_خمس_ايام': 'every_5_days', 'alle_fünf_tage': 'every_5_days', 'every_five_days': 'every_5_days', 'zweimal_pro_woche': 'twice_weekly', 'كل_تلات_شهور': 'quarterly', 'كل_نص_شهر': 'semimonthly', 'zuschuss': 'income', 'دعم': 'income', 'rückerstattung': 'income', 'dividende': 'income', 'أرباح_أسهم': 'income', 'nebeneinkommen': 'income', 'honorar': 'income', 'أتعاب': 'income', 'fahrkarte': 'expense', 'kaffee': 'expense', 'gasrechnung': 'expense', 'فاتوره_الغاز': 'expense', 'wartung': 'expense', 'büromaterial': 'expense', 'druckkosten': 'expense', 'werbung': 'expense', 'إعلانات': 'expense', 'تسويق': 'expense', 'marketing': 'expense', 'وقود': 'expense', 'reise': 'expense', 'فندق': 'expense', 'hotel': 'expense', 'betrag_überwiesen': 'paid', 'amount_received': 'paid', 'سددت_الحساب': 'paid', 'حسابها_اتسدد': 'paid', 'money_transferred': 'paid', 'الفلوس_اتحولت': 'paid', 'ausstehende_zahlung': 'not_paid', 'الفاتوره_مفتوحه': 'not_paid', 'لسه_الفاتوره_مفتوحه': 'not_paid', 'offener_posten': 'not_paid', 'balance_still_owed': 'not_paid', 'دفعت_نص_الحساب': 'partial', 'سددت_نصف_الحساب': 'partial', 'half_of_it_paid': 'partial', 'دفعت_ربع_المبلغ': 'partial', 'حضرت_النهارده': 'present', 'وصلت_الحصه': 'present', 'sie_war_da': 'present', 'she_attended': 'present', 'ما_جاتش_النهارده': 'absent', 'did_not_show_up': 'absent', 'هي_ما_جاتش': 'absent', 'zoom_unterricht': 'online', 'video_lesson': 'online', 'حصه_فيديو': 'online', 'عن_طريق_النت': 'online', 'الدرس_خلص': 'completed', 'stunde_ausgefallen': 'cancelled', 'free_lesson': 'exempted', 'حصه_مجانيه': 'exempted', 'معفيه_من_الدفع': 'exempted', 'كل_ست_أيام': 'every_6_days', 'كل_ست_ايام': 'every_6_days', 'alle_sechs_tage': 'every_6_days', 'every_six_days': 'every_6_days', 'كل_عشر_أيام': 'every_10_days', 'كل_عشر_ايام': 'every_10_days', 'كل_أربع_شهور': 'every_4_months', 'كل_اربع_شهور': 'every_4_months', 'alle_vier_monate': 'every_4_months', 'every_four_months': 'every_4_months', 'كل_خمس_شهور': 'every_5_months', 'alle_fünf_monate': 'every_5_months', 'every_five_months': 'every_5_months', 'راتب_شهري': 'income', 'gehaltseingang': 'income', 'دخل_شهري': 'income', 'schulmaterial': 'expense', 'أدوات_مدرسيه': 'expense', 'ضريبه': 'expense', 'رسوم_بنكيه': 'expense', 'bankgebühren': 'expense', 'medikamente': 'expense', 'إيجار_شقه': 'expense', 'geschenke': 'expense', 'مصاريف_بيت': 'expense', 'supermarkt': 'expense', 'versicherungsbeitrag': 'expense', 'اشتراك_شهري': 'expense' , payment_cleared: 'paid', 'تم_استلام_الدفع': 'paid', 'überweisung_erhalten': 'paid', cash_handed_over: 'paid', 'betrag_fällig': 'not_paid', 'المبلغ_مستحق': 'not_paid', 'لسه_عليهم_فلوس': 'not_paid', 'دفعت_تلت_المبلغ': 'partial', a_third_paid: 'partial', ein_drittel_bezahlt: 'partial', 'دفعت_معظم_المبلغ': 'partial', 'هي_موجوده': 'present', she_showed_up: 'present', 'حاضره_معانا': 'present', 'هي_غايبه': 'absent', she_was_away: 'absent', fehlte_heute: 'absent', 'حصه_جوجل_ميت': 'online', teams_unterricht: 'online', 'الدرس_اتعمل': 'completed', 'الدرس_اتلغي': 'cancelled', kostenlose_stunde: 'exempted', no_charge_lesson: 'exempted', 'كل_سبع_أيام': 'every_7_days', 'كل_سبع_ايام': 'every_7_days', every_seven_days: 'every_7_days', alle_sieben_tage: 'every_7_days', 'كل_تمن_أيام': 'every_8_days', 'كل_تمن_ايام': 'every_8_days', every_eight_days: 'every_8_days', alle_acht_tage: 'every_8_days', 'كل_سبع_شهور': 'every_7_months', every_seven_months: 'every_7_months', alle_sieben_monate: 'every_7_months', 'كل_تمن_شهور': 'every_8_months', every_eight_months: 'every_8_months', alle_acht_monate: 'every_8_months', bonus_payment: 'income', 'مكافأه_شهريه': 'income', 'كورسات': 'expense', weiterbildung: 'expense', 'أكل_وشرب': 'expense', geld_eingegangen: 'paid', rechnung_beglichen: 'paid', 'دفعت_كاش_النهارده': 'paid', paid_via_instapay: 'paid', 'حولت_انستاباي': 'paid', 'الرصيد_لسه_مفتوح': 'not_paid', 'في_ذمتها_مبلغ': 'not_paid', 'في_ذمته_مبلغ': 'not_paid', 'دفعت_جزء_بسيط': 'partial', small_part_paid: 'partial', einen_teil_bezahlt: 'partial', joined_the_lesson: 'present', 'ما_وصلتش': 'absent', did_not_show: 'absent', skype_lesson: 'online', 'حصه_فيس_تايم': 'online', 'مفيش_حصه_النهارده': 'cancelled', 'حصه_تجريبيه_مجانيه': 'exempted', trial_lesson_free: 'exempted', schnupperstunde_kostenlos: 'exempted', 'كل_تسع_أيام': 'every_9_days', 'كل_تسع_ايام': 'every_9_days', every_nine_days: 'every_9_days', alle_neun_tage: 'every_9_days', 'كل_تسع_شهور': 'every_9_months', every_nine_months: 'every_9_months', alle_neun_monate: 'every_9_months', 'كل_عشر_شهور': 'every_10_months', every_ten_months: 'every_10_months', alle_zehn_monate: 'every_10_months', 'فوايد': 'income', bank_interest: 'income', 'اشتراك_نت': 'expense', internet_subscription: 'expense', handyvertrag: 'expense', 'اشتراك_موبايل': 'expense' /* R53 paid/owing/att/platform/freq/finance-cat */ /* R52 paid/owing/att/platform/freq/finance-cat */ /* R51 paid/owing/att/platform/freq/finance-cat */ /* R50 paid/owing/att/platform/freq/finance-cat */ /* R49 paid/owing/att/platform/freq/finance-cat */ /* R48 paid/owing/att/platform/freq/finance-cat */ /* R47 settled/owing/postponed/att/platform/freq/finance-cat */ /* R46 paid-in-full/owing/att/platform/freq/finance-cat */ /* R45 transfer-received/owing/exempt/cancelled/att/platform/freq/finance-cat */ /* R44 beglichen/owes/fällt-aus/zoom/freq/finance-cat */ /* R43 settled/owing/scholarship/called-off/freq/finance-cat */ /* R42 cancelled-by/refund/on-hold/freq/finance-cat */ /* R41 postponed/held/en-de-pay/att/platform/finance/freq */ /* R40 german/definite/plural/received/finance/freq */ /* R39 folded keys */ /* R39 phrases/folding */ /* R38b verb forms */ }; // R38 settled/free/excused/online
const hwTok37 = (v: unknown): string => { const t = normTok22(v); return ({ 'تم': 'yes', 'لم_يتم': 'no', done: 'yes' } as Record<string, string>)[t] || t; }; // R37
const normTok22 = (v: unknown): string => { const t = typeof v === 'string' ? v.normalize('NFKC').trim().toLowerCase().replace(/[\u064B-\u0652\u0670\u0640\u200B-\u200F\uFEFF]/g, '').replace(/[\s-]+/g, '_').replace(/^[^a-z0-9\u00C0-\u024F\u0600-\u06FF]+/u, '').replace(/[^a-z0-9\u00C0-\u024F\u0600-\u06FF]+$/u, '').replace(/ة/g, 'ه').replace(/ى/g, 'ي') : ''; return TOK35[t] || t; }; // R35 Arabic/synonym tokens
const boolish22 = (v: unknown): boolean => v === true || v === 1
  || (typeof v === 'string' && ['true', 'yes', 'on', 'y', '1', 'نعم'].includes(v.trim().toLowerCase()));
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
const stamp22 = (v: unknown): boolean => (typeof v === 'number' && Number.isFinite(v) && v > 0)
  || (typeof v === 'string' && v.trim() !== '' && !['0', 'false', 'null', 'no', 'لا'].includes(v.trim().toLowerCase()));
// R32: isDeleted/deletedAt/archivedAt/Arabic-status tombstones were
// live here; deleted:'false' stays live (boolish, never truthiness).
const isGone22 = (x: any): boolean => !!x
  && (boolish22(x.deleted) || boolish22(x.isDeleted) || stamp22(x.deletedAt) || stamp22(x.archivedAt)
    || ['deleted', 'archived', 'محذوف', 'مؤرشف'].includes(normTok22(x.status))
    || boolish22(x.archived) || boolish22(x.isArchived));

export function resolveAbsentSafeStudentPayment(
  attendance: AttendanceStatus | undefined,
  entry: { status: PaymentStatus; amount: number } | undefined,
  isOfflineLesson: boolean,
  fee: number,
  isExempted?: boolean
): { status: PaymentStatus; amount: number } {
  if (normTok22(attendance) === 'absent') {
    return { status: 'pending', amount: 0 };
  }
  const fee22 = Math.max(0, money22(fee));
  const entryStatus = normTok22(entry?.status) as PaymentStatus;
  const status: PaymentStatus = entryStatus || (isOfflineLesson && fee22 > 0 ? 'paid' : 'pending');
  // Team12: a PARTIAL entry's collected amount was zeroed on every
  // report save — the money vanished from the map and amountPaid.
  const amount = status === 'paid'
    ? (Math.max(0, money22(entry?.amount)) || fee22)
    : status === 'partial'
      ? Math.max(0, money22(entry?.amount))
      : 0;
  if (status === 'partial' && amount <= 0) {
    return { status: 'pending', amount: 0 };
  }
  if (status === 'paid' && amount <= 0 && !isExempted) {
    return { status: 'pending', amount: 0 };
  }
  return { status, amount };
}

// X-P2-16 — previous-homework detection, pure and testable. Candidates are
// sorted newest-first, so the fallback MUST also be time-guarded: without an
// `lTime <= currentLessonTime` condition it returns homework from the newest
// lesson, which may be AFTER the current one, whenever no earlier lesson has
// homework.
export interface PreviousHomeworkSource {
  text: string;
  /** The earlier lesson the text was auto-filled from — null when the text is the current lesson's own saved value, or when there is none. */
  sourceLesson: Lesson | null;
}

// Idea 11 — the auto-filled "previous homework" must show WHERE it came
// from (which lesson / date), so the teacher can judge whether it is the
// right one. The with-source version carries the lesson; the plain version
// keeps the old string-only contract for existing callers and tests.
export function detectPreviousHomeworkWithSource(
  lessons: Lesson[] | undefined | null,
  selectedLesson: Lesson | null | undefined
): PreviousHomeworkSource {
  if (!selectedLesson) return { text: '', sourceLesson: null };
  if (selectedLesson.report?.arabicPreviousHomework?.trim()) {
    return { text: selectedLesson.report.arabicPreviousHomework.trim(), sourceLesson: null };
  }
  if (selectedLesson.report?.previousHomeworkDescription?.trim()) {
    return { text: selectedLesson.report.previousHomeworkDescription.trim(), sourceLesson: null };
  }

  const groupId = selectedLesson.groupId;
  const studentId = selectedLesson.studentId;
  const studentName = (selectedLesson.studentName || '').trim().toLowerCase();

  const trimId22 = (v: unknown): string => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim());
  const candidateLessons = (lessons || []).filter(l => {
    if (!l || trimId22(l.id) === trimId22(selectedLesson.id)) return false; // R32
    if (isGone22(l)) return false;
    if (normTok22(l.status) === 'cancelled') return false;

    // Team12: a classmate's PRIVATE lesson shares the groupId — its
    // homework is not this lesson's previous homework (the parent
    // modal already guards this; this detector did not). Same for a
    // same-named classmate's private lesson via the name match.
    const matchGroup = groupId && trimId22(l.groupId) === trimId22(groupId) && (!trimId22(l.studentId) || trimId22(l.studentId) === trimId22(studentId));
    const matchStudent = (studentId && (trimId22(l.studentId) === trimId22(studentId) || Object.keys(l.report?.studentAttendance || {}).some((k) => trimId22(k) === trimId22(studentId)))) ||
      (studentName && l.studentName && l.studentName.trim().toLowerCase() === studentName && (!trimId22(l.studentId) || trimId22(l.studentId) === trimId22(studentId)));

    return Boolean(matchGroup || matchStudent);
  });

  if (candidateLessons.length === 0) return { text: '', sourceLesson: null };

  // Team12: "21:00-22:00" range times and non-ISO dates made
  // `new Date(dateTtime)` NaN, and NaN meant isPrior=true for EVERY
  // candidate — a FUTURE lesson's homework became "previous".
  // Parse date+start-time properly; unparseable = not provably prior.
  // Same start time is not previous either, and an explicit
  // "لا يوجد واجب" / "غير محدد" is not homework text to carry over.
  const lessonMs = (l: Lesson): number | null => {
    if (!l.date) return null;
    const d = parseLocalDate(l.date);
    if (Number.isNaN(d.getTime())) return null;
    const token = normalizeTime((l.time || '').split('-')[0].trim());
    const m = token.match(/^(\d{1,2}):(\d{2})/);
    if (m) d.setHours(parseInt(m[1], 10), parseInt(m[2], 10), 0, 0);
    return d.getTime();
  };
  const homeworkTextOf = (l: Lesson): string => {
    const hw = (l.report?.arabicHomeworkRequired || l.report?.homeworkDescription || l.report?.homeworkTitle || l.homeworkDescription || l.homeworkTitle || '').trim();
    const bare = hw.toLowerCase().replace(/[.!؟?،,؛;]+$/u, '').trim();
    if (!hw || bare === 'غير محدد' || bare === 'لا يوجد واجب' || bare === 'لا يوجد' || bare === 'none' || bare === 'none assigned' || bare === 'keine hausaufgabe' || bare === 'keine') return '';
    return hw;
  };
  candidateLessons.sort((a, b) => {
    const timeA = lessonMs(a);
    const timeB = lessonMs(b);
    if (timeA !== null && timeB !== null && timeA !== timeB) return timeB - timeA;
    if (timeA !== null && timeB === null) return -1;
    if (timeA === null && timeB !== null) return 1;
    return money22(b.sessionNumber) - money22(a.sessionNumber);
  });

  const currentLessonTime = lessonMs(selectedLesson);
  const targetPrevLesson = candidateLessons.find(l => {
    const lTime = lessonMs(l);
    const isPrior = currentLessonTime !== null && lTime !== null && lTime < currentLessonTime;
    return isPrior && Boolean(homeworkTextOf(l));
  });

  if (targetPrevLesson) {
    return {
      text: homeworkTextOf(targetPrevLesson),
      sourceLesson: targetPrevLesson
    };
  }
  return { text: '', sourceLesson: null };
}

export function detectPreviousHomework(
  lessons: Lesson[] | undefined | null,
  selectedLesson: Lesson | null | undefined
): string {
  return detectPreviousHomeworkWithSource(lessons, selectedLesson).text;
}

/** Idea 11 — `YYYY-MM-DD` → `DD/MM/YYYY` for the source label. */
export function formatPreviousHomeworkSourceDate(date: string | undefined | null): string {
  const d = (date || '').trim();
  const parts = d.split('-');
  if (parts.length === 3 && parts[0].length === 4) return `${parts[2]}/${parts[1]}/${parts[0]}`;
  return d;
}

// Idea 6 — attendance counts for the one-tap certificate prefill. Moved
// to certificateUtils so the parent-report modal can reuse it without a
// circular import (this modal renders the report modal). The re-export
// keeps the old import path working for existing tests.
export { countStudentAttendanceForCertificate } from '../utils/certificateUtils';
export type { StudentAttendanceCounts } from '../utils/certificateUtils';

// P2-16: a stored zoomMeetingLink that is actually a Grain URL must never be
// treated as the Zoom link (legacy data from before the v2 redesign removed
// the typing field and its guard — the old guard warned the teacher to put
// Grain URLs in the recording field instead). A real Grain recording URL
// belongs in the recording-link field; a dead placeholder ('/unlinked',
// '/manual', bare homepage) is dropped. The Zoom-link state is loaded only
// through this helper, so every save site that falls back to the state is
// covered too — a Grain URL can never be shown or re-saved as the Zoom link.
export function sanitizeStoredZoomMeetingLink(
  storedZoom: string | undefined | null,
  storedRecording: string | undefined | null,
  storedRecording2?: string | undefined | null
): { zoomLink: string; recordingLink: string; recordingLink2: string; overflowGrainUrl?: string } {
  const zoom = (storedZoom || '').trim();
  const recording = (storedRecording || '').trim();
  const recording2 = (storedRecording2 || '').trim();
  if (!isGrainRecordingUrl(zoom) && !isPlaceholderGrainRecordingUrl(zoom)) {
    return { zoomLink: zoom, recordingLink: recording, recordingLink2: recording2 };
  }
  if (isPlaceholderGrainRecordingUrl(zoom)) {
    return { zoomLink: '', recordingLink: recording, recordingLink2: recording2 };
  }
  // P2-5 (review round 3): a real Grain URL in the Zoom field used to be
  // DELETED when the recording field was busy (recording || zoom kept the
  // old link and dropped the Zoom-field one). Rescue it into recordingLink2
  // when free; only when both recording fields are busy is it returned as
  // overflowGrainUrl so the caller can keep it in grainMeta instead.
  if (!recording) return { zoomLink: '', recordingLink: zoom, recordingLink2: recording2 };
  if (!recording2) return { zoomLink: '', recordingLink: recording, recordingLink2: zoom };
  return { zoomLink: '', recordingLink: recording, recordingLink2: recording2, overflowGrainUrl: zoom };
}

// Grain link adoption (Abdo 2026-12-10: lesson recognized Teil 1+2 with
// extracted content, but the report showed no Grain link): when matching
// lands on the lesson while the report form is already open (background
// fetch / panel sync), the form state must adopt the matched Grain URL.
// Adopt only into an empty field, a placeholder, or a Zoom JOIN url sitting
// in the recording field (not a recording link) — a teacher-typed recording
// link (Grain/YouTube/Drive) is never overwritten.
export function resolveReportRecordingLinkAdoption(
  current: string | undefined | null,
  external: string | undefined | null
): string | null {
  const ext = (external || '').trim();
  if (!ext || !isGrainRecordingUrl(ext) || isPlaceholderGrainRecordingUrl(ext)) return null;
  const cur = (current || '').trim();
  if (cur === ext) return null;
  const curIsZoomJoin = /^https?:\/\/([a-z0-9-]+\.)?zoom\.us\/j\//i.test(cur);
  if (!cur || curIsZoomJoin || isPlaceholderGrainRecordingUrl(cur)) return ext;
  return null;
}

// X-P2-15 — what saving the "previous homework" field stores. An explicitly
// cleared field saves empty (undefined): it must NOT fall back to the
// auto-detected value, or clearing a wrong fill can never stick. A field the
// teacher never touched still falls back to the detected value.
export function resolveSavedPreviousHomework(
  fieldValue: string | undefined | null,
  detectedValue: string | undefined | null,
  wasCleared: boolean
): string | undefined {
  if (wasCleared) return undefined;
  const v = (fieldValue || detectedValue || '').trim();
  return v || undefined;
}

// X-P2-17 — what a report save stores for homework / "what was taught".
// An empty field saves NO invented text: no default homework sentence, no
// default "lesson explained" sentence, and homeworkStatus 'none' (the
// codebase's explicit-no-homework value, recognised by resolveReportHomework
// in lessonUtils) instead of 'assigned'. Written homework — or an attached
// online assignment — still saves as 'assigned'.
export function resolveSavedReportHomework(args: {
  nextHomework: string;
  whatWasTaught: string;
  hasAttachedOnlineHomework: boolean;
}): { homeworkText: string; taughtText: string; homeworkStatus: HomeworkStatus } {
  // An empty field saves exactly that — no invented text.
  const homeworkText = (args.nextHomework || '').trim();
  const taughtText = (args.whatWasTaught || '').trim();
  const hasHomework = Boolean(homeworkText) || args.hasAttachedOnlineHomework;
  return {
    homeworkText,
    taughtText,
    homeworkStatus: hasHomework ? 'assigned' : ('none' as HomeworkStatus),
  };
}

// P2 (2026-12-08): the recording-links section was the one Grain surface
// not gated on isEffectivelyOnline — an OFFLINE lesson report still
// showed "Aufnahmelinks der Lektion" + "Open Grain" (screenshot), even
// though the Grain panel/title picker above are online-only and an
// offline lesson has no recording. Show the section online, or offline
// only when a recording link already exists (so it stays viewable /
// clearable instead of being hidden with its data).
export function shouldShowRecordingLinksSection(args: {
  isEffectivelyOnline: boolean;
  recordingLink?: string;
  recordingLink2?: string;
}): boolean {
  if (args.isEffectivelyOnline) return true;
  return Boolean((args.recordingLink || '').trim() || (args.recordingLink2 || '').trim());
}

export interface LessonReportDraftContent {
  attendance?: AttendanceStatus;
  studentAttendance?: Record<string, AttendanceStatus>;
  homeworkStatus?: HomeworkStatus;
  homeworkTitle?: string;
  homeworkDescription?: string;
  quizScore?: number;
  examScore?: number;
  participationScore?: number;
  teacherNotes?: string;
  lessonWhatWasTaught?: string;
  lessonNextHomework?: string;
  onlineHomeworkAssignmentId?: string;
  onlineHomeworkShortId?: string;
  onlineHomeworkTitle?: string;
  lessonPreviousHomework?: string;
  previousHomeworkCleared?: boolean;
  lessonRecordingLink?: string;
  lessonRecordingLink2?: string;
  studentHomeworkDone?: Record<string, 'yes' | 'no' | 'none'>;
  studentDictationGrade?: Record<string, number>;
  studentExamGrade?: Record<string, number>;
  studentHomeworkGrade?: Record<string, number>;
  studentNotes?: Record<string, string>;
  studentPerformance?: Record<string, StudentSessionPerformance>;
}

/**
 * R1-8 (2026-12-06): whether the in-progress report holds anything worth
 * auto-saving as a draft. The old gate only looked at TEXT fields, so a
 * report where the teacher had marked attendance / grades / scores but
 * written no text was never drafted — closing the modal wiped it, and
 * reopening re-initialized everything from the saved lesson.
 * Non-default values count as content: any non-'present' attendance, any
 * per-student map entry, any score > 0, a changed homework status, or an
 * explicitly cleared previous-homework field. All-defaults (a freshly
 * opened, untouched form) is NOT content, so opening a lesson never
 * writes a draft over nothing.
 */
export function hasReportDraftContent(s: LessonReportDraftContent): boolean {
  const hasText = (v?: string) => typeof v === 'string' && v.trim().length > 0;
  if (
    hasText(s.lessonWhatWasTaught) || hasText(s.lessonNextHomework) ||
    hasText(s.onlineHomeworkAssignmentId) || hasText(s.onlineHomeworkShortId) ||
    hasText(s.onlineHomeworkTitle) || hasText(s.lessonPreviousHomework) ||
    hasText(s.lessonRecordingLink) || hasText(s.lessonRecordingLink2) ||
    hasText(s.teacherNotes) || hasText(s.homeworkTitle) || hasText(s.homeworkDescription)
  ) return true;
  if (s.attendance && normTok22(s.attendance) !== 'present') return true;
  if (s.studentAttendance && Object.values(s.studentAttendance).some((a) => normTok22(a) !== 'present')) return true;
  if (s.homeworkStatus && normTok22(s.homeworkStatus) !== 'assigned') return true;
  if (money22(s.quizScore) > 0 || money22(s.examScore) > 0 || money22(s.participationScore) > 0) return true;
  if (s.previousHomeworkCleared) return true;
  for (const m of [s.studentHomeworkDone, s.studentDictationGrade, s.studentExamGrade, s.studentHomeworkGrade, s.studentNotes, s.studentPerformance]) {
    if (m && Object.keys(m).length > 0) return true;
  }
  return false;
}

export const LessonControlModal: React.FC = () => {
  const { 
    selectedLesson, 
    closeLessonControl, 
    saveLessonReport, 
    cancelLesson, 
    updateLesson, 
    updateGroup,
    students, 
    profile, 
    groups, 
    lessons,
    getFullLessonsSnapshot,
    setLessonSessionNumberAnchor,
    groupWeeklySessions,
    convertQuickLessonToStudent,
    activeLessonSession,
    startActiveLessonTimer,
    endActiveLessonTimer,
    t,
    _t,
    triggerToast,
    financeAccounts,
    markCyclePaymentPaid,
    updateLessonPaymentStatus,
    payments,
    lernstudioSets
  } = useApp();

  const { assignments: syncedHomeworkAssignments, currentOwnerUid: homeworkOwnerUid, refresh: refreshHomeworkAssignments } = useSyncedHomeworkData({ pollWhileOpen: true });

  // Cancel Lesson state
  const [showCancelPrompt, setShowCancelPrompt] = useState(false);
  const [cancelReasonNote, setCancelReasonNote] = useState('');

  // Background & Stopwatch persistent timer state

  const [timerSeconds, setTimerSeconds] = useState(0);
  const [isTimerRunning, setIsTimerRunning] = useState(false);
  const [showReportForm, setShowReportForm] = useState(false);
  const [isEditingReport, setIsEditingReport] = useState(false);
  const [showArabicParentReportModal, setShowArabicParentReportModal] = useState(false);
  const [showGroupProfile, setShowGroupProfile] = useState(false);

  // Form state for lesson report
  const [attendance, setAttendance] = useState<AttendanceStatus>('present');
  const [studentAttendance, setStudentAttendance] = useState<Record<string, AttendanceStatus>>({});
  
  // Brand new Session Report Fields (Unifying lesson & student details)
  const [lessonWhatWasTaught, setLessonWhatWasTaught] = useState('');
  const [lessonNextHomework, setLessonNextHomework] = useState('');
  const [onlineHomeworkAssignmentId, setOnlineHomeworkAssignmentId] = useState('');
  const [onlineHomeworkShortId, setOnlineHomeworkShortId] = useState('');
  const [onlineHomeworkTitle, setOnlineHomeworkTitle] = useState('');
  const [showOnlineHomeworkModal, setShowOnlineHomeworkModal] = useState(false);
  const [copiedOnlineHwLink, setCopiedOnlineHwLink] = useState(false);
  // P2 (2026-12-08): a linked assignment missing from the local list
  // (created on another device, evicted from the local cache, or wiped
  // by a sync race) showed "Verknüpfte Aufgabe nicht gefunden" forever —
  // the hook only auto-refreshes when the cache is >60s stale at mount.
  // Pull once per linked id so a cloud-existing assignment heals into
  // the report instead of staying a phantom invalid link.
  const homeworkRefreshAttemptedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const linkedId = onlineHomeworkAssignmentId.trim();
    if (!linkedId) return;
    const linkedShortId = onlineHomeworkShortId.trim();
    const presentLocally = syncedHomeworkAssignments.some(
      (a) =>
        a &&
        (a.id === linkedId ||
          (linkedShortId && ((a.shortId || '').trim() === linkedShortId || (a.originalShortId || '').trim() === linkedShortId)))
    );
    if (presentLocally || homeworkRefreshAttemptedRef.current.has(linkedId)) return;
    homeworkRefreshAttemptedRef.current.add(linkedId);
    void refreshHomeworkAssignments();
  }, [onlineHomeworkAssignmentId, onlineHomeworkShortId, syncedHomeworkAssignments, refreshHomeworkAssignments]);
  const [lessonPreviousHomework, setLessonPreviousHomework] = useState('');
  // X-P2-15: whether the teacher explicitly cleared the previous-homework
  // field. A cleared field must save empty — it must NOT fall back to the
  // auto-detected value, or clearing a wrong fill can never stick. Reset on
  // every lesson open; a never-touched field keeps falling back to detected.
  const [previousHomeworkCleared, setPreviousHomeworkCleared] = useState(false);
  const [lessonRecordingLink, setLessonRecordingLink] = useState('');
  const [lessonRecordingLink2, setLessonRecordingLink2] = useState('');
  const [showRecordingLink2, setShowRecordingLink2] = useState(false);
  const [lessonZoomMeetingLink, setLessonZoomMeetingLink] = useState('');
  const [lessonGrainMeta, setLessonGrainMeta] = useState<GrainLessonMetadata | undefined>(undefined);
  const [studentHomeworkDone, setStudentHomeworkDone] = useState<Record<string, 'yes' | 'no' | 'none'>>({});
  const [studentDictationGrade, setStudentDictationGrade] = useState<Record<string, number>>({});
  const [studentExamGrade, setStudentExamGrade] = useState<Record<string, number>>({});
  const [studentHomeworkGrade, setStudentHomeworkGrade] = useState<Record<string, number>>({});
  const [studentNotes, setStudentNotes] = useState<Record<string, string>>({});
  const [studentPerformance, setStudentPerformance] = useState<Record<string, StudentSessionPerformance>>({});
  // Grades/level nudge: shown once per save attempt when present students
  // have no grades/rating at all. Never blocks saving — "تخطي" saves now.
  const [gradesNudge, setGradesNudge] = useState<{ students: { studentId: string; studentName: string }[] } | null>(null);
  const gradesNudgeSkippedRef = useRef(false);

  // Helper to find previous homework from earlier lesson
  // (pure logic in detectPreviousHomework above — X-P2-16: the fallback is
  // time-guarded so homework never comes from a later lesson).
  const detectedPreviousHomework = React.useMemo(() => {
    return detectPreviousHomework(lessons, selectedLesson);
  }, [lessons, selectedLesson]);

  // Idea 11 — where the auto-filled previous homework came from (lesson +
  // date), so the teacher can judge the fill at a glance.
  const detectedPreviousHomeworkSource = React.useMemo(() => {
    return detectPreviousHomeworkWithSource(lessons, selectedLesson);
  }, [lessons, selectedLesson]);

  const [homeworkStatus, setHomeworkStatus] = useState<HomeworkStatus>('assigned');
  const [homeworkTitle, setHomeworkTitle] = useState('');
  const [homeworkDescription, setHomeworkDescription] = useState('');
  const [quizScore, setQuizScore] = useState<number>(0);
  const [examScore, setExamScore] = useState<number>(0);
  const [participationScore, setParticipationScore] = useState<number>(0);
  const [paymentStatus, setPaymentStatus] = useState<PaymentStatus>('paid');
  const [amountPaid, setAmountPaid] = useState<number>(0);
  const [packageChoice, setPackageChoice] = useState<number>(selectedLesson?.totalSessionsInPackage || 4);
  const [teacherNotes, setTeacherNotes] = useState('');
  const [studentPayments, setStudentPayments] = useState<Record<string, { status: PaymentStatus; amount: number }>>({});
  const [reminderCopied, setReminderCopied] = useState(false);
  const [showLessonReminderModal, setShowLessonReminderModal] = useState(false);
  const [showFollowUpModal, setShowFollowUpModal] = useState(false);
  const [dismissFollowUpBanner, setDismissFollowUpBanner] = useState(false);

  // Idea 6 — one-tap certificate suggestion on cycle completion ONLY
  // (never on level upgrade): after saving the last lesson of a cycle,
  // offer the certificate for each student of the lesson.
  const [certificateSuggestion, setCertificateSuggestion] = useState<{ studentId: string; studentName: string; prefill: OneTapCertificatePrefill }[] | null>(null);
  const [certificateStudent, setCertificateStudent] = useState<{ studentId: string; studentName: string; prefill: OneTapCertificatePrefill } | null>(null);

  // Cycle session override state
  const [isEditingSessionNumber, setIsEditingSessionNumber] = useState(false);
  const [customSessionNumber, setCustomSessionNumber] = useState<number | null>(null);
  const { toastMsg: cycleSaveToast, showToast: showCycleSaveToast, clearToast: clearCycleSaveToast } = useLocalToast(0); // pass8 P3-2

  // Payment Status & Receiving Account Controls (Integrated with Finance System)
  const [isLessonPaid, setIsLessonPaid] = useState<boolean>(normTok22(selectedLesson?.paymentStatus) === 'paid');
  const [paymentAmountInput, setPaymentAmountInput] = useState<number>(() => {
    return Math.max(0, money22(selectedLesson?.amountPaid)) || Math.max(0, money22(selectedLesson?.amountDue));
  });
  const [selectedReceivingAccountId, setSelectedReceivingAccountId] = useState<string>(() => {
    return resolveFinanceAccountId(undefined, financeAccounts);
  });
  const { toastMsg: paymentToastMessage, showToast: showPaymentToast } = useLocalToast(3000); // pass8 P3-2

  useEffect(() => {
    setCustomSessionNumber(null);
    setIsEditingSessionNumber(false);
    clearCycleSaveToast();
  }, [selectedLesson?.id]);

  // Check pending follow-ups for this group
  const pendingFollowUps = getPendingHomeworkFollowUps(lessons, groups);
  const groupPendingFollowUp = selectedLesson?.groupId 
    ? pendingFollowUps.find(p => p.groupId === selectedLesson.groupId)
    : null;

  // Group students for bulk/individual attendance
  const groupStudents = selectedLesson?.groupId 
    ? students.filter(s => studentBelongsToGroup(s, selectedLesson.groupId) && !isGone22(s))
    : [];

  const lastInitializedLessonIdRef = useRef<string | null>(null);
  // S8-68: which lesson the form STATE currently belongs to. State (not
  // the ref above, which the init effect flips before the auto-save
  // effect runs in the same commit) so auto-save can tell stale form
  // state from the newly selected lesson's.
  const [initializedLessonId, setInitializedLessonId] = useState<string | null>(null);

  // Offline (in-person) lessons are paid on the spot, so the group student
  // payment map defaults to 'paid' for them. A SAVED status always wins: if
  // Abdo previously marked a student unpaid, that stays unpaid. Students
  // with no saved entry at all also default to paid for offline lessons
  // (they can still be marked unpaid from the payment card).
  // Lesson type is 'online' | 'offline' (LessonType); there is no
  // `type === 'offline'` check in the payment logic anywhere else.
  const buildInitialStudentPayments = (
    saved: Record<string, any> | undefined
  ): Record<string, { status: PaymentStatus; amount: number }> => {
    const isOfflineLesson = isEffectivelyOfflineLesson(selectedLesson, targetGroup) && normTok22(selectedLesson?.status) !== 'cancelled';
    const initialMap: Record<string, { status: PaymentStatus; amount: number }> = {};
    // F-P1-1: attendance known at open time comes from the saved report (a
    // fresh lesson defaults everyone to 'present', so nobody is known absent
    // there). A student known absent is never pre-filled 'paid' — neither
    // from a saved entry (which could only be 'paid' via the old bug) nor
    // from the offline default below.
    const knownAbsentAtOpen = (stId: string) =>
      normTok22(selectedLesson?.report?.studentAttendance?.[stId]) === 'absent';
    // P2-6 (review round 3; Abdo 2026-12-02 "حوّل القديم لـ pending"): a
    // truly free (exempted) lesson keeps its paid-on-0 entries — they are
    // legitimate there. Every other lesson converts them to pending.
    const isExemptedLesson =
      normTok22(selectedLesson?.paymentStatus) === 'exempted' ||
      normTok22(selectedLesson?.report?.paymentStatus) === 'exempted';
    if (saved) {
      Object.entries(saved).forEach(([stId, pDetail]: [string, any]) => {
        if (pDetail) {
          // Saved entries come in two shapes: the toggle writes
          // `paymentStatus`, the report map writes `status`. Read both —
          // reading only `status` silently dropped toggle-written entries
          // and the offline default overwrote an explicit unpaid mark.
          // P2-3: when the saved entry carries no explicit status, the
          // offline default fires only when the student HAS a fee — with
          // fee 0 ("no price") the entry stays pending instead of being
          // silently settled at 0.
          const savedSt = students.find((s) => s.id === stId);
          const savedFee = getCollectionFeeForStudent(savedSt);
          const savedStatus: PaymentStatus = (normTok22(pDetail.status) || normTok22(pDetail.paymentStatus) || (isOfflineLesson && savedFee > 0 ? 'paid' : 'pending')) as PaymentStatus;
          const savedAmount: number = Math.max(0, money22(pDetail.amount !== undefined && pDetail.amount !== null ? pDetail.amount : pDetail.amountPaid));
          // P2-6: an old saved 'paid' entry with no money behind it
          // (amount 0) and no fee to resolve it to is "no price", not a
          // payment — return it to pending on open, so the next save
          // persists pending and Finance bills it. An entry whose amount
          // resolves to the fee (savedFee > 0) is a real paid entry and
          // stays paid.
          const isOldPaidOnZero = savedStatus === 'paid' && (savedAmount || savedFee) <= 0 && !isExemptedLesson;
          initialMap[stId] = knownAbsentAtOpen(stId) || isOldPaidOnZero
            ? { status: 'pending', amount: 0 }
            : { status: savedStatus, amount: savedAmount };
        }
      });
    }
    if (isOfflineLesson) {
      activeLessonStudents.forEach(st => {
        if (!initialMap[st.id]) {
          // P2-3: the offline pre-fill marks paid only when the student
          // HAS a fee. With fee 0 ("no price") the student stays pending
          // so the missing price is not silently settled at 0.
          const fee = getCollectionFeeForStudent(st);
          initialMap[st.id] = knownAbsentAtOpen(st.id) || fee <= 0
            ? { status: 'pending', amount: 0 }
            : { status: 'paid', amount: 0 };
        }
      });
    }
    return initialMap;
  };

  // Initialize report form strictly when a NEW lesson is opened
  useEffect(() => {
    if (!selectedLesson) {
      lastInitializedLessonIdRef.current = null;
      setInitializedLessonId(null);
      return;
    }

    // Guard: Only initialize form state when opening a new/different lesson!
    // If the modal is already open for this lesson, NEVER reset or wipe user input
    // when updating properties on the same lesson (e.g. editing session number, toggling payments, etc.)
    if (lastInitializedLessonIdRef.current === selectedLesson.id) {
      return;
    }
    lastInitializedLessonIdRef.current = selectedLesson.id;
    setInitializedLessonId(selectedLesson.id);

    // X-P2-15: fresh lesson, fresh clear-state — a clear from the previous
    // lesson must not leak into this one.
    setPreviousHomeworkCleared(false);

    if (selectedLesson.report) {
      setAttendance(selectedLesson.report.attendanceStatus || 'present');
      // 2026-12-11 rebuild: the stored text loads exactly as saved — no
      // de-duplication, no Grain-dump rewriting, no auto-fill on load.
      // What Abdo wrote (or applied from the AI lecture summary) is what
      // he sees; an empty field stays empty until he writes or applies.
      setLessonWhatWasTaught(selectedLesson.report.teacherNotes || '');
      setLessonNextHomework(selectedLesson.report.homeworkDescription || '');
      setOnlineHomeworkAssignmentId(selectedLesson.report.onlineHomeworkAssignmentId || '');
      setOnlineHomeworkShortId(selectedLesson.report.onlineHomeworkShortId || '');
      setOnlineHomeworkTitle(selectedLesson.report.onlineHomeworkTitle || '');
      setLessonPreviousHomework(
        selectedLesson.report.arabicPreviousHomework || 
        selectedLesson.report.previousHomeworkDescription || 
        detectedPreviousHomework || 
        ''
      );
      // P2-16: never load a legacy Grain URL into the Zoom-link state.
      const sanitizedStoredLinks = sanitizeStoredZoomMeetingLink(
        selectedLesson.report.zoomMeetingLink || selectedLesson.zoomMeetingLink || '',
        selectedLesson.report.recordingLink || selectedLesson.recordingLink || '',
        selectedLesson.report.recordingLink2 || selectedLesson.recordingLink2 || ''
      );
      setLessonRecordingLink(sanitizedStoredLinks.recordingLink);
      setLessonRecordingLink2(sanitizedStoredLinks.recordingLink2);
      setLessonZoomMeetingLink(sanitizedStoredLinks.zoomLink);
      // P2-5: a Grain URL rescued as overflow (both recording fields busy)
      // is kept in grainMeta instead of being deleted — the meta is saved
      // with the report, so the link survives.
      setLessonGrainMeta(
        sanitizedStoredLinks.overflowGrainUrl &&
        (selectedLesson.report.grainMeta || selectedLesson.grainMeta) &&
        !(selectedLesson.report.grainMeta || selectedLesson.grainMeta)?.recordingUrl
          ? { ...(selectedLesson.report.grainMeta || selectedLesson.grainMeta), recordingUrl: sanitizedStoredLinks.overflowGrainUrl }
          : (selectedLesson.report.grainMeta || selectedLesson.grainMeta)
      );
      if (sanitizedStoredLinks.recordingLink2) {
        setShowRecordingLink2(true);
      }
      
      if (selectedLesson.report.studentAttendance) {
        setStudentAttendance(selectedLesson.report.studentAttendance);
      } else if (selectedLesson.groupId) {
        const initialAtt: Record<string, AttendanceStatus> = {};
        const groupSts = students.filter(s => !isGone22(s) && studentBelongsToGroup(s, selectedLesson.groupId) && (!selectedLesson.date || isStudentMatchingLessonWeek(s.scheduleRecurrence, selectedLesson.date)));
        groupSts.forEach(st => {
          initialAtt[st.id] = selectedLesson.report?.attendanceStatus || 'present';
        });
        setStudentAttendance(initialAtt);
      }

      if (selectedLesson.report.studentHomeworkDone) {
        setStudentHomeworkDone(selectedLesson.report.studentHomeworkDone);
      } else {
        setStudentHomeworkDone({});
      }

      if (selectedLesson.report.studentDictationGrade) {
        setStudentDictationGrade(selectedLesson.report.studentDictationGrade);
      } else {
        setStudentDictationGrade({});
      }

      if (selectedLesson.report.studentExamGrade) {
        setStudentExamGrade(selectedLesson.report.studentExamGrade);
      } else {
        setStudentExamGrade({});
      }

      if (selectedLesson.report.studentHomeworkGrade) {
        setStudentHomeworkGrade(selectedLesson.report.studentHomeworkGrade);
      } else {
        setStudentHomeworkGrade({});
      }

      if (selectedLesson.report.studentPerformance) setStudentPerformance(selectedLesson.report.studentPerformance);
      if (selectedLesson.report.studentNotes) {
        setStudentNotes(selectedLesson.report.studentNotes);
      } else {
        setStudentNotes({});
      }

      setHomeworkStatus(selectedLesson.report.homeworkStatus || 'assigned');
      setHomeworkTitle(selectedLesson.report.homeworkTitle || '');
      setHomeworkDescription(selectedLesson.report.homeworkDescription || '');
      setQuizScore(selectedLesson.report.quizScore || 0);
      setExamScore(selectedLesson.report.examScore || 0);
      setParticipationScore(selectedLesson.report.participationScore || 0);
      // Payment state follows the effective paid state (offline auto-paid
      // rule): a system-stamped 'pending' on the report is not a decision.
      // P2-3: the offline default is price-aware — no priced student, no
      // default paid.
      setPaymentStatus(resolveEffectiveLessonPaid(selectedLesson, groupStudents.map((st) => st.id), groupStudents.some((st) => getCollectionFeeForStudent(st) > 0), targetGroup) ? 'paid' : 'pending');
      setAmountPaid(Math.max(0, money22(selectedLesson.report.amountPaid)) || Math.max(0, money22(selectedLesson.amountDue)));
      setTeacherNotes(selectedLesson.report.teacherNotes || '');
      setPackageChoice(selectedLesson.totalSessionsInPackage || 4);
      setStudentPayments(buildInitialStudentPayments(selectedLesson.studentPayments));
      setShowReportForm(true);
      setIsEditingReport(true);
    } else if (selectedLesson) {
      setAmountPaid(Math.max(0, money22(selectedLesson.amountDue)));
      // Same effective-status rule as the report branch above: a fresh
      // offline lesson defaults to paid even though creation stamped it
      // 'pending'; an explicit unpaid mark still wins. P2-3: price-aware
      // — no priced student, no default paid.
      setPaymentStatus(resolveEffectiveLessonPaid(selectedLesson, groupStudents.map((st) => st.id), groupStudents.some((st) => getCollectionFeeForStudent(st) > 0), targetGroup) ? 'paid' : 'pending');
      setPackageChoice(selectedLesson.totalSessionsInPackage || 4);
      setLessonWhatWasTaught('');
      setLessonNextHomework('');
      setOnlineHomeworkAssignmentId('');
      setOnlineHomeworkShortId('');
      setOnlineHomeworkTitle('');
      setLessonPreviousHomework(detectedPreviousHomework || '');
      // P2-16: never load a legacy Grain URL into the Zoom-link state.
      const sanitizedStoredLinks = sanitizeStoredZoomMeetingLink(
        selectedLesson.zoomMeetingLink || '',
        selectedLesson.recordingLink || '',
        selectedLesson.recordingLink2 || ''
      );
      setLessonRecordingLink(sanitizedStoredLinks.recordingLink);
      setLessonRecordingLink2(sanitizedStoredLinks.recordingLink2);
      setLessonZoomMeetingLink(sanitizedStoredLinks.zoomLink);
      // P2-5: same overflow rescue as the report branch above.
      setLessonGrainMeta(
        sanitizedStoredLinks.overflowGrainUrl &&
        selectedLesson.grainMeta &&
        !selectedLesson.grainMeta.recordingUrl
          ? { ...selectedLesson.grainMeta, recordingUrl: sanitizedStoredLinks.overflowGrainUrl }
          : selectedLesson.grainMeta
      );
      setShowRecordingLink2(!!sanitizedStoredLinks.recordingLink2);
      setStudentHomeworkDone({});
      setStudentDictationGrade({});
      setStudentExamGrade({});
      setStudentHomeworkGrade({});
      setStudentNotes({});

      if (isQuick) {
        const qId = targetStudent?.id || selectedLesson.studentId || selectedLesson.id || 'quick_student';
        setStudentAttendance({ [qId]: 'present' });
        setStudentHomeworkDone({});
        setStudentDictationGrade({});
        setStudentExamGrade({});
        setStudentHomeworkGrade({});
      } else if (selectedLesson.groupId) {
        const initialAtt: Record<string, AttendanceStatus> = {};
        const groupSts = students.filter(s => !isGone22(s) && studentBelongsToGroup(s, selectedLesson.groupId) && (!selectedLesson.date || isStudentMatchingLessonWeek(s.scheduleRecurrence, selectedLesson.date)));
        groupSts.forEach(st => {
          initialAtt[st.id] = 'present';
        });
        setStudentAttendance(initialAtt);
      } else {
        // Individual lesson - initialize for single student
        const targetSt = students.find(s => 
          (selectedLesson.studentId && s.id === selectedLesson.studentId) || 
          (selectedLesson.studentName && typeof s.name === 'string' && s.name.trim().toLowerCase() === selectedLesson.studentName.trim().toLowerCase())
        );
        if (targetSt) {
          setStudentAttendance({ [targetSt.id]: 'present' });
        }
      }

      setStudentPayments(buildInitialStudentPayments(selectedLesson.studentPayments));
      // v2 redesign: the report form IS the modal now — always shown on open
      // (previously it stayed hidden until the lesson was started).
      setShowReportForm(true);
      setIsEditingReport(false);

      // Check for report draft if no finalized report yet
      async function checkDraft() {
        if (selectedLesson) {
          const draftLessonId = selectedLesson.id;
          const draft = await storage.getItem<any>(`dl_draft_report_${draftLessonId}`);
          // S8-68: the teacher may have switched lessons while the draft
          // loaded — never apply one lesson's draft to another's form.
          if (draft && lastInitializedLessonIdRef.current === draftLessonId) {
            if (draft.attendance) setAttendance(draft.attendance);
            if (draft.studentAttendance) setStudentAttendance(draft.studentAttendance);
            if (draft.homeworkStatus) setHomeworkStatus(draft.homeworkStatus);
            if (draft.homeworkTitle) setHomeworkTitle(draft.homeworkTitle);
            if (draft.homeworkDescription) setHomeworkDescription(draft.homeworkDescription);
            if (draft.quizScore !== undefined) setQuizScore(draft.quizScore);
            if (draft.examScore !== undefined) setExamScore(draft.examScore);
            if (draft.participationScore !== undefined) setParticipationScore(draft.participationScore);
            if (draft.teacherNotes) setTeacherNotes(draft.teacherNotes);
            if (draft.lessonWhatWasTaught) setLessonWhatWasTaught(draft.lessonWhatWasTaught);
            if (draft.lessonNextHomework) setLessonNextHomework(draft.lessonNextHomework);
            if (draft.onlineHomeworkAssignmentId) setOnlineHomeworkAssignmentId(draft.onlineHomeworkAssignmentId);
            if (draft.onlineHomeworkShortId) setOnlineHomeworkShortId(draft.onlineHomeworkShortId);
            if (draft.onlineHomeworkTitle) setOnlineHomeworkTitle(draft.onlineHomeworkTitle);
            if (draft.lessonPreviousHomework) setLessonPreviousHomework(draft.lessonPreviousHomework);
            // X-P2-15: a draft saved after an explicit clear restores the
            // clear, not the auto-detected fill.
            if (draft.previousHomeworkCleared) {
              setPreviousHomeworkCleared(true);
              setLessonPreviousHomework('');
            }
            if (draft.lessonRecordingLink) setLessonRecordingLink(draft.lessonRecordingLink);
            if (draft.lessonRecordingLink2) {
              setLessonRecordingLink2(draft.lessonRecordingLink2);
              setShowRecordingLink2(true);
            }
            if (draft.studentHomeworkDone) setStudentHomeworkDone(draft.studentHomeworkDone);
            if (draft.studentDictationGrade) setStudentDictationGrade(draft.studentDictationGrade);
            if (draft.studentExamGrade) setStudentExamGrade(draft.studentExamGrade);
            if (draft.studentHomeworkGrade) setStudentHomeworkGrade(draft.studentHomeworkGrade);
            if (draft.studentNotes) setStudentNotes(draft.studentNotes);
            if (draft.studentPerformance) setStudentPerformance(draft.studentPerformance);
            setShowReportForm(true);
            setIsEditingReport(true);
          }
        }
      }
      checkDraft();
    }
  }, [selectedLesson?.id]);

  // Adopt matched Grain links into the open form (2026-12-10): matching can
  // land on the lesson after the form initialized (background fetch, panel
  // sync, picker retry) — grainMeta/recordingLink then carry Teil 1+2 while
  // the form fields stayed empty or held the Zoom join URL.
  useEffect(() => {
    if (!selectedLesson || initializedLessonId !== selectedLesson.id) return;
    const ext1 =
      selectedLesson.recordingLink ||
      selectedLesson.report?.recordingLink ||
      selectedLesson.grainMeta?.recordingUrl ||
      selectedLesson.report?.grainMeta?.recordingUrl;
    const adopt1 = resolveReportRecordingLinkAdoption(lessonRecordingLink, ext1);
    if (adopt1) setLessonRecordingLink(adopt1);
    const ext2 =
      selectedLesson.recordingLink2 ||
      selectedLesson.report?.recordingLink2 ||
      selectedLesson.grainMeta?.recordingUrlPart2 ||
      selectedLesson.report?.grainMeta?.recordingUrlPart2;
    const adopt2 = resolveReportRecordingLinkAdoption(lessonRecordingLink2, ext2);
    if (adopt2) {
      setLessonRecordingLink2(adopt2);
      setShowRecordingLink2(true);
    }
  }, [
    selectedLesson?.id,
    selectedLesson?.recordingLink,
    selectedLesson?.recordingLink2,
    selectedLesson?.report?.recordingLink,
    selectedLesson?.report?.recordingLink2,
    selectedLesson?.grainMeta?.recordingUrl,
    selectedLesson?.grainMeta?.recordingUrlPart2,
    selectedLesson?.report?.grainMeta?.recordingUrl,
    selectedLesson?.report?.grainMeta?.recordingUrlPart2,
    initializedLessonId,
    lessonRecordingLink,
    lessonRecordingLink2
  ]);

  // Auto-save report draft as teacher types
  // R1-8: the gate is hasReportDraftContent — attendance, grades and
  // scores count as content too, not just written text.
  useEffect(() => {
    // S8-68: only auto-save when the form state was initialized FOR this
    // lesson. On a lesson switch this effect fires with the previous
    // lesson's state and the new id — writing that draft under the new
    // lesson's key.
    if (selectedLesson && initializedLessonId === selectedLesson.id && hasReportDraftContent({
      attendance, studentAttendance, homeworkStatus, homeworkTitle, homeworkDescription,
      quizScore, examScore, participationScore, teacherNotes,
      lessonWhatWasTaught, lessonNextHomework, onlineHomeworkAssignmentId, onlineHomeworkShortId, onlineHomeworkTitle,
      lessonPreviousHomework, previousHomeworkCleared, lessonRecordingLink, lessonRecordingLink2,
      studentHomeworkDone, studentDictationGrade, studentExamGrade, studentHomeworkGrade, studentNotes, studentPerformance
    })) {
      storage.setItem(`dl_draft_report_${selectedLesson.id}`, {
        attendance, studentAttendance, homeworkStatus, homeworkTitle, homeworkDescription,
        quizScore, examScore, participationScore, teacherNotes,
        lessonWhatWasTaught, lessonNextHomework, onlineHomeworkAssignmentId, onlineHomeworkShortId, onlineHomeworkTitle,
        lessonPreviousHomework, previousHomeworkCleared, lessonRecordingLink, lessonRecordingLink2, studentHomeworkDone, studentDictationGrade, studentExamGrade, studentHomeworkGrade, studentNotes, studentPerformance
      });
    }
  }, [selectedLesson?.id, initializedLessonId, attendance, studentAttendance, homeworkStatus, homeworkTitle, homeworkDescription, quizScore, examScore, participationScore, teacherNotes, lessonWhatWasTaught, lessonNextHomework, onlineHomeworkAssignmentId, onlineHomeworkShortId, onlineHomeworkTitle, lessonPreviousHomework, previousHomeworkCleared, lessonRecordingLink, lessonRecordingLink2, studentHomeworkDone, studentDictationGrade, studentExamGrade, studentHomeworkGrade, studentNotes, studentPerformance]);

  const handleSendPaymentReminder = async () => {
    const teacherAr = getTeacherArabicName(profile, 'المعلم');
    const teacherSig = teacherAr.startsWith('أ.') || teacherAr.startsWith('الأستاذ') ? teacherAr : `أ. ${teacherAr}`;
    // R2-B 2026-12-21 (Team15 partial): list every CONFIGURED
    // destination via the shared builder — never 'غير محدد'
    // placeholders, and Vodafone/bank/link are no longer omitted.
    // No destination configured = no transfer block at all.
    const methodLines = buildPaymentMethodLines(profile, 'ar');
    const methodsBlock = methodLines.length > 0
      ? `\n\nبيانات التحويل:\n${methodLines.join('\n')}` : '';
    const text = `السلام عليكم ورحمة الله وبركاته.\nتم الانتهاء من عدد الحصص المتفق عليها. برجاء تحويل الرسوم المستحقة.${methodsBlock}\n\nمع الشكر والتقدير\n${teacherSig}`;
    // R2-B: 'copied' was set before the clipboard promise settled —
    // a rejected write still showed success and the teacher pasted
    // stale clipboard content to the parent.
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      inAppToast(_t('تعذّر نسخ رسالة التذكير — انسخها يدوياً.', 'Could not copy the reminder — copy it manually.', 'Erinnerung konnte nicht kopiert werden – bitte manuell kopieren.'));
      return;
    }
    setReminderCopied(true);
    setTimeout(() => setReminderCopied(false), 3000);
  };

    // Use activeLessonSession from Context for global robust state
  useEffect(() => {
    if (!selectedLesson) return;
    
    // If the active global lesson is the current lesson, use its state
    if (activeLessonSession && activeLessonSession.lessonId === selectedLesson.id) {
      if (activeLessonSession.isRunning) {
        const elapsed = Math.max(0, Math.floor((Date.now() - activeLessonSession.startedAt) / 1000));
        setTimerSeconds(activeLessonSession.accumulatedSeconds + elapsed);
        setIsTimerRunning(true);
      } else {
        setTimerSeconds(activeLessonSession.accumulatedSeconds);
        setIsTimerRunning(false);
      }
    } else if (normTok22(selectedLesson.status) === 'in_progress' && !activeLessonSession) {
      // Auto-start active global timer if lesson is in_progress
      // G8: this fires ONLY when no session exists at all — when another
      // lesson's session is running, opening this lesson must not steal or
      // reset it; the timer below stays 0:00 until that session ends.
      startActiveLessonTimer(selectedLesson);
    } else {
      setTimerSeconds(0);
      setIsTimerRunning(false);
    }
  }, [selectedLesson?.id, selectedLesson?.status, activeLessonSession?.startedAt, activeLessonSession?.isRunning, activeLessonSession?.accumulatedSeconds, activeLessonSession?.lessonId]);

  // Stopwatch interval timer with Date.now() delta calculation
  useEffect(() => {
    let interval: NodeJS.Timeout | null = null;

    const updateElapsedTime = () => {
      if (activeLessonSession && activeLessonSession.lessonId === selectedLesson?.id && activeLessonSession.isRunning) {
        const elapsed = Math.max(0, Math.floor((Date.now() - activeLessonSession.startedAt) / 1000));
        setTimerSeconds(activeLessonSession.accumulatedSeconds + elapsed);
      }
    };

    if (isTimerRunning) {
      updateElapsedTime();
      interval = setInterval(updateElapsedTime, 1000);
      window.addEventListener('visibilitychange', updateElapsedTime);
      window.addEventListener('focus', updateElapsedTime);
    } else if (interval) {
      clearInterval(interval);
    }

    return () => {
      if (interval) clearInterval(interval);
      window.removeEventListener('visibilitychange', updateElapsedTime);
      window.removeEventListener('focus', updateElapsedTime);
    };
  }, [isTimerRunning, activeLessonSession, selectedLesson?.id]);

  if (!selectedLesson) return null;

  const isQuick = Boolean(selectedLesson.isQuickLesson || selectedLesson.groupId === 'quick_group');

  const targetStudent = students.find(s => 
    (selectedLesson.studentId && s.id === selectedLesson.studentId) || 
    (selectedLesson.studentName && typeof s.name === 'string' && s.name.trim().toLowerCase() === selectedLesson.studentName.trim().toLowerCase())
  ) || (!isQuick && selectedLesson.groupId ? students.find(s => s.groupId === selectedLesson.groupId) : undefined);
  
  const quickStudentSynthetic: Student = {
    id: selectedLesson.studentId || selectedLesson.id || 'quick_student',
    name: selectedLesson.studentName || 'طالب تجريبي (Quick Lesson)',
    parentName: selectedLesson.quickParentName || selectedLesson.studentName || 'ولي الأمر',
    groupId: 'quick_group',
    studentPhone: selectedLesson.quickStudentPhone || '',
    parentPhone: selectedLesson.quickParentPhone || '',
    grade: selectedLesson.grade || 'Grade 9',
    notes: selectedLesson.quickNotes || '',
    documents: [],
    joinedDate: selectedLesson.date || new Date().toISOString()
  };

  const activeLessonStudents = isQuick
    ? [targetStudent || quickStudentSynthetic]
    : (selectedLesson.groupId 
        ? students.filter(s => !isGone22(s) && studentBelongsToGroup(s, selectedLesson.groupId) && (!selectedLesson.date || isStudentMatchingLessonWeek(s.scheduleRecurrence, selectedLesson.date) || selectedLesson.report?.studentAttendance?.[s.id] !== undefined))
        : (targetStudent && !isGone22(targetStudent) ? [targetStudent] : []));
  
  const safeLessonTitle = typeof selectedLesson.title === 'string' ? selectedLesson.title : '';
  const safeLessonTitleLower = safeLessonTitle.toLowerCase();
  const safeCleanLessonTitleLower = safeLessonTitle.replace(/Lektion|حصة|درس/gi, '').trim().toLowerCase();
  const targetGroup = groups.find(g => g.id === selectedLesson.groupId)
    || (targetStudent?.groupId ? groups.find(g => g.id === targetStudent.groupId) : undefined)
    || (selectedLesson.groupName ? groups.find(g => typeof g.name === 'string' && g.name.trim().toLowerCase() === selectedLesson.groupName.trim().toLowerCase()) : undefined)
    || (safeLessonTitleLower ? groups.find(g => typeof g.name === 'string' && g.name.trim() && safeLessonTitleLower.includes(g.name.toLowerCase())) : undefined)
    || (safeCleanLessonTitleLower ? groups.find(g => typeof g.name === 'string' && g.name.trim() && g.name.toLowerCase().includes(safeCleanLessonTitleLower)) : undefined);
  // R1-7 / N22: effective online-ness lives in lessonUtils.ts
  // (isEffectivelyOnlineLesson, the single source of truth) — a group
  // lesson is online only when BOTH the lesson and its group are online.
  // A lesson mistyped 'online' for an offline group must never show
  // Grain/Zoom UI. A genuinely online 1-on-1 (a studentId is set, even
  // for a student of an offline group) keeps it.
  const isEffectivelyOnline = isEffectivelyOnlineLesson(selectedLesson, targetGroup);
  // v2 redesign: the Zoom link is never typed — it comes from the single
  // source of truth (the synced Zoom session). Computed once here and reused
  // by the actions grid, the Grain panel and the save path.
  const canonicalZoomStatus = isEffectivelyOnline
    ? resolveCanonicalZoomLinkStatus({ group: targetGroup, lesson: selectedLesson, groupWeeklySessions })
    : null;
  const isPerLessonGroup = Boolean(
    // P2-N6: a quick/trial lesson is always a single paid session, never part
    // of a billing cycle — so it stays per-lesson (its report always shows
    // payment collection, matching the isQuick rule in lessonUtils).
    isQuick ||
    isGroupPerLesson(targetGroup) ||
    (!targetGroup && targetStudent && (normTok22(targetStudent.paymentPlan) === 'per_lesson' || money22(targetStudent.bundleSize) === 1)) ||
    (!targetGroup && !targetStudent && money22(selectedLesson.totalSessionsInPackage) === 1)
  );
  // Each group already has its cycle session count recorded in its settings!
  const cycleTotalSessions = isPerLessonGroup
    ? 1
    : (Math.floor(money22(targetGroup?.sessionCount)) > 1
        ? Math.floor(money22(targetGroup?.sessionCount))
        : (Math.floor(money22(selectedLesson?.totalSessionsInPackage)) > 1 ? Math.floor(money22(selectedLesson?.totalSessionsInPackage)) : 4));
  const hasCycle = Boolean(selectedLesson && !isPerLessonGroup && cycleTotalSessions > 1);
  
  // UNIFIED numbering (2026-12-11): the STORED session number is shown; the
  // chronological engine is only the fallback for lessons with no stored number.
  const autoComputedSessionNumber = useMemo(() => {
    const fullLessons = getFullLessonsSnapshot();
    return getLessonSessionNumber(selectedLesson, fullLessons, {
      group: targetGroup,
      student: targetStudent,
      students
    });
  }, [selectedLesson, lessons, getFullLessonsSnapshot, targetGroup, targetStudent, students]);

  // Normalize session number strictly within 1 .. cycleTotalSessions
  const rawSessionNumber = customSessionNumber !== null
    ? customSessionNumber
    : autoComputedSessionNumber;
  const currentSessionNumber = rawSessionNumber > cycleTotalSessions
    ? (((rawSessionNumber - 1) % cycleTotalSessions) + 1)
    : Math.max(1, rawSessionNumber);

  const shouldShowPaymentCollection = shouldShowLessonPaymentCollection({
    isQuick,
    isPerLessonGroup,
    currentSessionNumber,
    cycleTotalSessions
  });

  // R1-6 (2026-12-06): the collection fee for ONE lesson is always the
  // per-lesson share — never the full bundle price. The old bundle branch
  // returned amountDue (e.g. 2400 for a 4-lesson package), so one tap on
  // one lesson settled the whole package at full price.
  const getCollectionFeeForStudent = (st?: Student): number => {
    if (!st) return Math.max(0, money22(selectedLesson.amountDue));
    const stPricing = getStudentCyclePricing(st, targetGroup);
    return Math.max(0, money22(stPricing.pricePerSession));
  };

  const handleUpdateSessionNumber = (newNumber: number) => {
    if (!selectedLesson || newNumber < 1) return;
    const clampedNumber = Math.min(newNumber, cycleTotalSessions);
    setCustomSessionNumber(clampedNumber);

    // Save in-progress draft immediately so user inputs are never lost
    // R1-8: same hasReportDraftContent gate as the auto-save effect.
    if (hasReportDraftContent({
      attendance, studentAttendance, homeworkStatus, homeworkTitle, homeworkDescription,
      quizScore, examScore, participationScore, teacherNotes,
      lessonWhatWasTaught, lessonNextHomework, onlineHomeworkAssignmentId, onlineHomeworkShortId, onlineHomeworkTitle,
      lessonPreviousHomework, previousHomeworkCleared, lessonRecordingLink, lessonRecordingLink2,
      studentHomeworkDone, studentDictationGrade, studentExamGrade, studentHomeworkGrade, studentNotes, studentPerformance
    })) {
      storage.setItem(`dl_draft_report_${selectedLesson.id}`, {
        attendance, studentAttendance, homeworkStatus, homeworkTitle, homeworkDescription,
        quizScore, examScore, participationScore, teacherNotes: lessonWhatWasTaught || teacherNotes,
        lessonWhatWasTaught, lessonNextHomework, onlineHomeworkAssignmentId, onlineHomeworkShortId, onlineHomeworkTitle,
        lessonPreviousHomework, lessonRecordingLink, lessonRecordingLink2,
        studentHomeworkDone, studentDictationGrade, studentExamGrade, studentHomeworkGrade, studentNotes, studentPerformance
      });
    }

    setLessonSessionNumberAnchor(selectedLesson, clampedNumber, targetGroup);

    if (selectedLesson.report) {
      updateLesson(selectedLesson.id, {
        sessionNumber: clampedNumber,
        totalSessionsInPackage: cycleTotalSessions,
        report: { ...selectedLesson.report }
      });
    }

    showCycleSaveToast(_t(
      `✓ تم حفظ تعديل الحصة (${clampedNumber} من ${cycleTotalSessions}) وتطبيق التسلسل على جميع الحصص بنجاح`,
      `✓ Saved session (${clampedNumber}/${cycleTotalSessions}) & applied sequence to all lessons`,
      `✓ Sitzungsnummer (${clampedNumber}/${cycleTotalSessions}) gespeichert`
    ));
  };

  // Synchronize payment details with current lesson & student pricing
  useEffect(() => {
    if (selectedLesson) {
      // Offline auto-paid rule: a bare system-stamped 'pending' (lesson
      // creation stamps it on every lesson) is NOT a decision — see
      // resolveEffectiveLessonPaid. An explicit unpaid mark (a
      // studentPayments entry written by the toggle/save path) still wins.
      // P2-3: the offline default is price-aware — no priced student, no
      // default paid.
      setIsLessonPaid(resolveEffectiveLessonPaid(selectedLesson, activeLessonStudents.map((st) => st.id), activeLessonStudents.some((st) => getCollectionFeeForStudent(st) > 0), targetGroup));
      const pricing = targetStudent ? getStudentCyclePricing(targetStudent, targetGroup) : null;
      // R1-6 (2026-12-06): the input default is the per-lesson share —
      // the old `pricing?.amountDue` default pre-filled the FULL bundle
      // price for one lesson.
      const defaultAmt = Math.max(0, money22(selectedLesson.amountPaid)) || Math.max(0, money22(selectedLesson.amountDue)) || Math.max(0, money22(pricing?.pricePerSession));
      setPaymentAmountInput(defaultAmt);
      // Review20 money F1: a suspended group default resolves to the
      // default cash account visibly, never books elsewhere silently.
      setSelectedReceivingAccountId(resolveGroupDefaultFinanceAccountId(targetGroup?.defaultFinanceAccountId, financeAccounts));
    }
  }, [selectedLesson?.id]);

  const handleTogglePaymentPaid = (markPaid: boolean, stId?: string) => {
    // Review17 #1: a future lesson has not been taught — refuse the
    // paid toggle here too (the AppContext choke point also refuses),
    // instead of showing a success toast for money never booked.
    if (markPaid && selectedLesson) {
      const lessonIso = normalizeDateToISO(selectedLesson.date || '');
      if (lessonIso && lessonIso > formatLocalDate()) {
        showPaymentToast(_t('هذه الحصة لم تُدرَّس بعد — لا يمكن تسجيل سداد لها قبل موعدها', 'This lesson has not been taught yet — it cannot be marked paid before its date', 'Diese Stunde hat noch nicht stattgefunden – sie kann nicht vor ihrem Termin als bezahlt markiert werden.'), 3000);
        return;
      }
    }
    if (stId) {
      const targetSt = students.find(s => s.id === stId);
      const fee = getCollectionFeeForStudent(targetSt);
      // P2-3 (re-review 2026-12-01): never mark paid for 0 — with no fee
      // ("no price") the tap is refused with the price prompt instead of
      // recording a 0 payment. Marking pending is unaffected.
      if (markPaid && fee <= 0) {
        showPaymentToast(_t('لا يوجد سعر مسجّل لهذا الطالب — أدخل السعر قبل تعليمه مدفوع', 'This student has no price recorded — enter the price before marking them paid', 'Für diesen Schüler ist kein Preis hinterlegt – bitte zuerst den Preis eintragen.'), 3000);
        return;
      }
      // F-P1-2: never fund an absent student. A 'paid' tap on a student
      // whose attendance is 'absent' records 'pending' instead, so no
      // finance record is created for them (and no paid map entry survives
      // for the save path to pick up). Marking pending is unaffected.
      const effectiveMarkPaid = markPaid && normTok22(studentAttendance[stId]) !== 'absent';
      setStudentPayments(prev => ({
        ...prev,
        [stId]: {
          status: effectiveMarkPaid ? 'paid' : 'pending',
          amount: effectiveMarkPaid ? fee : 0
        }
      }));
      const targetAcc = selectedReceivingAccountId || resolveFinanceAccountId(undefined, financeAccounts);
      if (selectedLesson) {
        updateLessonPaymentStatus(selectedLesson.id, effectiveMarkPaid ? 'paid' : 'pending', effectiveMarkPaid ? fee : 0, targetAcc, stId, selectedLesson);
      }
      const targetStName = cleanSelectLabelName(targetSt?.name);
      showPaymentToast(_t(
        effectiveMarkPaid ? `تم تسجيل سداد الطالب (${targetStName || 'الطالب'}) بنجاح! ✓` : `تم تحويل حالة الطالب (${targetStName || 'الطالب'}) إلى معلقة`,
        effectiveMarkPaid ? `Recorded payment for ${targetStName || 'the student'}! ✓` : `Payment marked pending for ${targetStName || 'the student'}`,
        effectiveMarkPaid ? `Zahlung für ${targetStName || 'den Schüler'} erfasst! ✓` : `Zahlung für ${targetStName || 'den Schüler'} ausstehend`
      ), 3000);
      return;
    }

    const isGroup = Boolean(selectedLesson?.groupId && activeLessonStudents.length > 1);
    // F-P1-2 (single-student toggle): the single student's attendance is
    // 'absent' → the toggle can only record 'pending', never 'paid'. The
    // quick-lesson attendance key is the target/synthetic student id.
    const singleTargetId = selectedLesson?.studentId || targetStudent?.id;
    const singleTargetAbsent = !isGroup && (
      (singleTargetId !== undefined && normTok22(studentAttendance[singleTargetId]) === 'absent') ||
      (isQuick && normTok22(studentAttendance[targetStudent?.id || quickStudentSynthetic.id]) === 'absent')
    );
    const singleEffectiveMarkPaid = markPaid && !singleTargetAbsent;
    // P2-3 (re-review 2026-12-01): never mark paid for 0 — with no amount
    // to pay ("no price") the tap is refused with the price prompt instead
    // of recording a 0 payment. (paymentAmountInput lets the teacher type
    // a real amount first; a typed amount > 0 still marks paid.) Group
    // lessons are unaffected here — the mark-all branch below skips
    // fee-less students one by one instead.
    const singleAmount = paymentAmountInput > 0 ? paymentAmountInput : Math.max(0, money22(selectedLesson?.amountDue));
    if (!isGroup && singleEffectiveMarkPaid && singleAmount <= 0) {
      showPaymentToast(_t('لا يوجد سعر مسجّل لهذه الحصة — أدخل السعر قبل تعليمها مدفوعة', 'This lesson has no price recorded — enter its price before marking it paid', 'Für diese Stunde ist kein Preis hinterlegt – bitte zuerst den Preis eintragen.'), 3000);
      return;
    }
    setIsLessonPaid(isGroup ? markPaid : singleEffectiveMarkPaid);
    if (!selectedLesson) return;

    const targetAcc = selectedReceivingAccountId || resolveFinanceAccountId(undefined, financeAccounts);
    const amount = singleAmount;

    // The toast reports whether anything was actually funded: an absent
    // student is never funded, so "mark all paid" on a group of only absent
    // students (or a single absent student) must not claim a payment.
    let toastPaid = markPaid;
    if (isGroup) {
      const newMap: Record<string, { status: PaymentStatus; amount: number }> = {};
      let fundedCount = 0;
      activeLessonStudents.forEach(st => {
        const fee = getCollectionFeeForStudent(st);
        // F-P1-2: absent students are skipped by "mark all paid" — they
        // stay 'pending' and no finance record is created for them.
        // P2-3: so are students with no fee — marking paid for 0 would
        // silently settle them without a price.
        const stMarkPaid = markPaid && normTok22(studentAttendance[st.id]) !== 'absent' && fee > 0;
        if (stMarkPaid) fundedCount++;
        newMap[st.id] = {
          status: stMarkPaid ? 'paid' : 'pending',
          amount: stMarkPaid ? fee : 0
        };
        updateLessonPaymentStatus(selectedLesson.id, stMarkPaid ? 'paid' : 'pending', stMarkPaid ? fee : 0, targetAcc, st.id, selectedLesson);
      });
      setStudentPayments(newMap);
      toastPaid = fundedCount > 0;
    } else {
      const targetStId = singleTargetId;
      if (targetStId) {
        // P1-N6: mirror the toggle into the studentPayments map so the save
        // path can derive the single student's status from the map alone.
        setStudentPayments((prev) => ({
          ...prev,
          [targetStId]: { status: singleEffectiveMarkPaid ? 'paid' : 'pending', amount: singleEffectiveMarkPaid ? amount : 0 }
        }));
      }
      if (singleEffectiveMarkPaid) {
        updateLessonPaymentStatus(selectedLesson.id, 'paid', amount, targetAcc, targetStId, selectedLesson);
      } else {
        updateLessonPaymentStatus(selectedLesson.id, 'pending', 0, undefined, targetStId, selectedLesson);
      }
      toastPaid = singleEffectiveMarkPaid;
    }

    showPaymentToast(_t(
      toastPaid ? `تم تسجيل سداد ${amount} EGP في المالية بنجاح! ✓` : 'تم تحويل حالة السداد إلى معلقة (لم تسدد)',
      toastPaid ? `Recorded payment of ${amount} EGP in Finance! ✓` : 'Payment marked as pending',
      toastPaid ? `Zahlung von ${amount} EGP in Finanzen erfasst! ✓` : 'Zahlung als ausstehend markiert'
    ), 3500);
    if (markPaid) {
      try {
        /* confetti removed */
      } catch {}
    }
  };

  // Recipient Contact Resolution (Parent Phone/Username > Student Phone/Username > Quick Lesson Contact)
  const resolvedRecipient = resolveStudentWhatsAppContact(targetStudent, {
    quickParentPhone: selectedLesson?.quickParentPhone,
    quickStudentPhone: selectedLesson?.quickStudentPhone
  });
  const recipientPhone = resolvedRecipient.contact;

  const isGroupLesson = Boolean(
    targetGroup && (
      students.filter(s => !isGone22(s) && s.groupId === targetGroup.id).length > 1 ||
      activeLessonStudents.length > 1 ||
      !selectedLesson.studentId
    )
  );
  const groupWhatsAppLink = targetGroup?.whatsAppGroupLink || '';

  const [showGroupWhatsAppModal, setShowGroupWhatsAppModal] = useState<boolean>(false);
  // Escape closes the modal — unless a nested modal is open on top of it.
  useEffect(() => {
    if (!selectedLesson) return;
    const nestedOpen =
      showCancelPrompt || showArabicParentReportModal ||
      showGroupProfile || showOnlineHomeworkModal || showLessonReminderModal ||
      showFollowUpModal || Boolean(certificateStudent) || showGroupWhatsAppModal;
    if (nestedOpen) return;
    const onKey = (e: KeyboardEvent) => {
      // Pass8 P3-1: any visible modal over the page owns Escape,
      // including ones not in the nestedOpen list above.
      if (e.key === 'Escape' && !escapeBelongsToOverlayOverPage()) {
        closeLessonControl();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [
    selectedLesson, closeLessonControl, showCancelPrompt,
    showArabicParentReportModal, showGroupProfile, showOnlineHomeworkModal,
    showLessonReminderModal, showFollowUpModal, certificateStudent, showGroupWhatsAppModal
  ]);
  const [groupWhatsAppLinkInput, setGroupWhatsAppLinkInput] = useState<string>('');

  useEffect(() => {
    if (targetGroup?.whatsAppGroupLink) {
      setGroupWhatsAppLinkInput(targetGroup.whatsAppGroupLink);
    } else {
      setGroupWhatsAppLinkInput('');
    }
  }, [targetGroup?.whatsAppGroupLink]);

  const handleWhatsAppClick = () => {
    if (isGroupLesson) {
      if (groupWhatsAppLink) {
        const link = resolveGroupInviteLink(groupWhatsAppLink.trim());
        if (!link) {
          inAppToast(_t('رابط مجموعة واتساب المحفوظ غير صالح — صحّحه أولاً. لم يُفتح شيء.', 'The saved WhatsApp group link is invalid — fix it first. Nothing was opened.', 'Der gespeicherte WhatsApp-Gruppenlink ist ungültig – bitte zuerst korrigieren. Nichts wurde geöffnet.'));
          return;
        }
        openWhatsAppUrl(buildWhatsAppGroupUrl(link));
      } else {
        setShowGroupWhatsAppModal(true);
      }
    } else {
      // Single student / 1-on-1 private lesson
      if (recipientPhone) {
        const url = buildWhatsAppUrl(recipientPhone);
        openWhatsAppUrl(url);
      } else {
        inAppToast(
          _t(
            'لا يوجد رقم هاتف مسجل لولي الأمر لإرسال رسالة واتساب',
            'No parent phone number registered to send a WhatsApp message',
            'Keine Telefonnummer der Eltern für WhatsApp hinterlegt'
          )
        );
      }
    }
  };

  const handleParentWhatsAppClick = () => {
    if (isGroupLesson && activeLessonStudents.length > 1) {
      setShowGroupWhatsAppModal(true);
    } else {
      if (recipientPhone) {
        const url = buildWhatsAppUrl(recipientPhone);
        openWhatsAppUrl(url);
      } else {
        inAppToast(
          _t(
            'لا يوجد رقم هاتف مسجل لولي الأمر لإرسال رسالة واتساب',
            'No parent phone number registered to send a WhatsApp message',
            'Keine Telefonnummer der Eltern für WhatsApp hinterlegt'
          )
        );
      }
    }
  };

  const handleSaveAndOpenGroupWhatsApp = () => {
    const raw = groupWhatsAppLinkInput.trim();
    const link = raw ? resolveGroupInviteLink(raw) : '';
    if (raw && !link) {
      inAppToast(_t('رابط مجموعة واتساب غير صالح — يجب أن يكون رابط دعوة chat.whatsapp.com. لم يُحفظ ولم يُفتح شيء.', 'The WhatsApp group link is invalid — it must be a chat.whatsapp.com invite link. Nothing was saved or opened.', 'Der WhatsApp-Gruppenlink ist ungültig – es muss ein chat.whatsapp.com-Einladungslink sein. Nichts wurde gespeichert oder geöffnet.'));
      return;
    }
    if (targetGroup?.id && link) {
      updateGroup(targetGroup.id, { whatsAppGroupLink: link });
    }
    if (link) {
      openWhatsAppUrl(buildWhatsAppGroupUrl(link));
    }
    setShowGroupWhatsAppModal(false);
  };

  const sendWhatsAppWithGroupCheck = async (text: string) => {
    if (isGroupLesson) {
      const link = groupWhatsAppLink ? resolveGroupInviteLink(groupWhatsAppLink.trim()) : '';
      if (groupWhatsAppLink && !link) {
        inAppToast(_t('رابط مجموعة واتساب المحفوظ غير صالح — صحّحه أولاً. لم يُفتح شيء.', 'The saved WhatsApp group link is invalid — fix it first. Nothing was opened.', 'Der gespeicherte WhatsApp-Gruppenlink ist ungültig – bitte zuerst korrigieren. Nichts wurde geöffnet.'));
        return;
      }
      // Review20 #9: open only after the copy succeeds.
      const opened = await copyTextThenOpenWhatsApp(text, link ? buildWhatsAppGroupUrl(link) : buildWhatsAppUrl('', text));
      if (!opened) {
        inAppToast(_t('تعذّر نسخ النص — انسخه يدوياً قبل فتح الجروب. لم يُفتح شيء.', 'Could not copy the text — copy it manually before opening the group. Nothing was opened.', 'Text konnte nicht kopiert werden – bitte manuell kopieren. Nichts wurde geöffnet.'));
      }
      return;
    }
    const url = buildWhatsAppUrl(recipientPhone, text);
    openWhatsAppUrl(url);
  };


  // v2 redesign: the start / pause / end lesson buttons are gone — the report
  // form IS the lesson flow now. Save (handleSaveReport) marks the lesson
  // completed and ends the active timer session; a lesson already in_progress
  // (e.g. started from StartLessonNowModal) still auto-attaches its timer
  // via the effect above. (The old end handler was already dead code — the
  // end buttons called handleSaveReport directly.)

  // German title picker (Abdo 2026-12-11 17:02 EET): the ONLY fill path
  // for "ما تم شرحه" from the AI now. Tapping a German title option in
  // the Grain picker writes ONLY that short title into the explanation
  // field — no long summary text, no homework line. The homework field
  // is NEVER touched by a title tap (Abdo: the homework part is fine
  // as-is). The long summary card is preview-only.
  const handleApplyLectureTitle = (title: string) => {
    const applied = applyLectureTitleToReport(lessonWhatWasTaught, title);
    if (!applied.explanationChanged) return;
    setLessonWhatWasTaught(applied.explanation);
  };

  // Homework picker (Abdo 2026-12-11 19:40 EET): the ONLY fill path for
  // "Nächste Hausaufgabe" from the AI now, mirroring the title picker.
  // Tapping a homework option in the Grain picker writes ONLY that
  // short Arabic homework into the homework field — no long summary
  // text, no invented homework. The explanation field is NEVER touched
  // by a homework tap. When the lecture assigned no homework there are
  // no options at all and the field stays exactly as it was.
  const handleApplyLectureHomework = (homework: string) => {
    const applied = applyLectureHomeworkToReport(lessonNextHomework, homework);
    if (!applied.homeworkChanged) return;
    setLessonNextHomework(applied.homework);
  };

  // The teacher's own per-student evaluations for the lecture-summary
  // prompt (level + skill scores + note + previous-homework mark), in
  // report order. Only students he actually evaluated are included, so
  // the AI personalizes the wording per student — solo: woven in with
  // his name; group: one short sentence per evaluated student. Memoized
  // so the picker sees a stable identity for the draft compose.
  const lectureStudentEvaluations: LectureStudentEvaluation[] = useMemo(
    () =>
      buildStudentEvaluationTexts(
        activeLessonStudents,
        studentPerformance,
        studentNotes,
        studentHomeworkDone
      ),
    [activeLessonStudents, studentPerformance, studentNotes, studentHomeworkDone]
  );

  const handleSaveReport = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const qId = targetStudent?.id || quickStudentSynthetic.id;
    // X-P2-17: an empty homework/explanation field saves NO invented text —
    // no default homework sentence, no default "lesson explained" sentence,
    // and homeworkStatus 'none' instead of 'assigned' when nothing was set.
    const hasAttachedOnlineHw = Boolean(onlineHomeworkAssignmentId.trim());
    const { homeworkText: defaultHw, taughtText: defaultTaught, homeworkStatus: finalHomeworkStatus } = resolveSavedReportHomework({
      nextHomework: lessonNextHomework,
      whatWasTaught: lessonWhatWasTaught,
      hasAttachedOnlineHomework: hasAttachedOnlineHw,
    });

    const finalStudentAttendance = { ...studentAttendance };
    const finalStudentHomeworkDone = { ...studentHomeworkDone };
    const finalStudentDictationGrade = { ...studentDictationGrade };
    const finalStudentExamGrade = { ...studentExamGrade };
    const finalStudentHomeworkGrade = { ...studentHomeworkGrade };
    const finalStudentNotes = { ...studentNotes };
    const finalStudentPerformance = { ...studentPerformance };

    activeLessonStudents.forEach(st => {
      if (!finalStudentAttendance[st.id]) {
        finalStudentAttendance[st.id] = 'present';
      } else {
        finalStudentAttendance[st.id] = (normTok22(finalStudentAttendance[st.id]) || 'present') as AttendanceStatus;
      }
      if (finalStudentAttendance[st.id] === 'absent') {
        // If absent: strictly REMOVE any homework done or grades!
        delete finalStudentHomeworkDone[st.id];
        delete finalStudentDictationGrade[st.id];
        delete finalStudentExamGrade[st.id];
        delete finalStudentHomeworkGrade[st.id];
        // P1-3: also remove the performance rating — incl. the auto-10s
        // filled on first level pick — or the parent portal would show
        // 10/10 skill bars for a lesson the child never attended.
        delete finalStudentPerformance[st.id];
      }
      // A homework grade only means something when the homework was done.
      if (finalStudentHomeworkDone[st.id] !== 'yes') {
        delete finalStudentHomeworkGrade[st.id];
      }
      if (finalStudentNotes[st.id] === undefined) {
        finalStudentNotes[st.id] = '';
      }
    });

    const isSingleStudentAbsent = isQuick
      ? (normTok22(studentAttendance[qId]) === 'absent')
      : (activeLessonStudents.length === 1 && finalStudentAttendance[activeLessonStudents[0].id] === 'absent');

    // Grades/level nudge (NON-BLOCKING) — same shared check as the
    // bypass saves (see src/utils/gradesNudge.ts): a present student with
    // no dictation grade, no exam grade and no performance rating leaves
    // the parent portal's Grades + Level sections empty. Show the one-line
    // reminder with a Skip button and stop this save attempt only —
    // "تخطي" saves.
    if (!gradesNudgeSkippedRef.current) {
      const gaps = getMissingGradesGaps(
        activeLessonStudents,
        finalStudentAttendance,
        studentDictationGrade,
        studentExamGrade,
        studentPerformance
      );
      if (gaps.length > 0) {
        setGradesNudge({ students: gaps });
        return;
      }
    }

    // Team12: a group lesson where EVERY student is absent saved
    // overall attendanceStatus 'present', contradicting its own map.
    const allStudentsAbsent = activeLessonStudents.length > 0 &&
      activeLessonStudents.every(st => finalStudentAttendance[st.id] === 'absent');
    const calculatedAttendanceStatus = (isSingleStudentAbsent || allStudentsAbsent)
      ? 'absent'
      : ((normTok22(attendance) || 'present') as AttendanceStatus);

    // P1-N6: single-student source of truth — the studentPayments map (which
    // already defaults offline lessons to 'paid' and mirrors the paid toggle).
    // isLessonPaid is only a fallback when the map has no entry at all, so the
    // top-level paymentStatus can never contradict studentPayments[student].
    const singleStudentIdForPayment = selectedLesson.studentId || targetStudent?.id;
    const singleMapPayment = singleStudentIdForPayment
      ? studentPayments[singleStudentIdForPayment]
      : undefined;
    const singleEffectivePaid = isSingleStudentAbsent
      // F-P1-1 / F-P1-2: ABSENT always wins. A map entry written by the paid
      // toggle (or pre-filled 'paid' for an offline lesson) before the
      // student was marked absent must never record or fund them as paid —
      // in any lesson type (online/offline) and any billing shape. This
      // subsumes the old per-lesson-only guard: there is no cycle carve-out
      // anymore (the "cycle fee may still be owed" question is closed by
      // the invariant — an absent student is never paid).
      ? false
      : singleMapPayment
        ? normTok22(singleMapPayment.status) === 'paid'
        : isLessonPaid;
    const singleEffectiveAmount = normTok22(singleMapPayment?.status) === 'paid'
      ? (Math.max(0, money22(singleMapPayment?.amount)) || paymentAmountInput)
      : paymentAmountInput;

    // F-P1-1 / F-P1-2: the effective per-student payment map — the single
    // source of truth for the report's paymentStatus, amountPaid and
    // studentPayments below. Every entry goes through
    // resolveAbsentSafeStudentPayment, so an absent student is always
    // 'pending' with amount 0 (and AppContext creates no finance record for
    // them) no matter what the map held — pre-filled offline 'paid', or an
    // explicit 'paid' tapped before the student was marked absent. Present
    // students keep the existing rule exactly (explicit entry wins, else
    // offline ⇒ paid with the fee, online ⇒ pending). The header status and
    // total are derived from this map, not the raw map, so they can never
    // claim 'paid' for a lesson whose students are all absent.
    const finalStudentPaymentsMap: Record<string, { status: PaymentStatus; amount: number }> | undefined =
      !shouldShowPaymentCollection || activeLessonStudents.length <= 1
        ? undefined
        : (() => {
          const finalMap: Record<string, { status: PaymentStatus; amount: number }> = {};
          // P2-6: an explicitly exempted lesson is truly free — its paid-on-0
          // entries are legitimate and must not be converted to pending.
          const isExemptedLesson =
            normTok22(selectedLesson?.paymentStatus) === 'exempted' ||
            normTok22(selectedLesson?.report?.paymentStatus) === 'exempted';
          activeLessonStudents.forEach(st => {
            finalMap[st.id] = resolveAbsentSafeStudentPayment(
              finalStudentAttendance[st.id],
              studentPayments[st.id],
              isEffectivelyOfflineLesson(selectedLesson, targetGroup),
              getCollectionFeeForStudent(st),
              isExemptedLesson
            );
          });
          return finalMap;
        })();

    // N9-L5: the multi-student top-level status must treat 'exempted'
    // as settled (S8-99 / deriveGroupLessonPaymentStatus rule) — the old
    // inline every(paid) check flipped a fully exempted group lesson to
    // 'pending' on its first report save, making it billable again. A
    // lesson whose every entry is 'exempted' keeps top-level 'exempted'.
    const multiStudentPaymentStatus: PaymentStatus =
      activeLessonStudents.length > 1
        ? (() => {
            const statuses = activeLessonStudents.map(st => finalStudentPaymentsMap?.[st.id]?.status);
            if (statuses.every(s => s === 'exempted')) return 'exempted';
            if (statuses.every(s => s === 'paid' || s === 'exempted')) return 'paid';
            if (statuses.some(s => s === 'paid' || s === 'exempted')) return 'partial';
            return 'pending';
          })()
        : 'pending';

    const reportData: LessonReport = {
      attendanceStatus: calculatedAttendanceStatus,
      studentAttendance: isQuick ? (Object.keys(studentAttendance).length > 0 ? studentAttendance : { [qId]: calculatedAttendanceStatus }) : finalStudentAttendance,
      homeworkStatus: finalHomeworkStatus,
      homeworkTitle: defaultHw,
      homeworkDescription: defaultHw,
      onlineHomeworkAssignmentId: onlineHomeworkAssignmentId.trim() || undefined,
      onlineHomeworkShortId: onlineHomeworkShortId.trim() || undefined,
      onlineHomeworkTitle: onlineHomeworkTitle.trim() || undefined,
      teacherNotes: defaultTaught,
      arabicTopicsExplained: defaultTaught,
      arabicHomeworkRequired: defaultHw,
      // X-P2-15: an explicitly cleared field saves empty — no fallback to
      // the auto-detected value.
      arabicPreviousHomework: resolveSavedPreviousHomework(lessonPreviousHomework, detectedPreviousHomework, previousHomeworkCleared),
      previousHomeworkDescription: resolveSavedPreviousHomework(lessonPreviousHomework, detectedPreviousHomework, previousHomeworkCleared),
      recordingLink: lessonRecordingLink.trim() || undefined,
      recordingLink2: lessonRecordingLink2.trim() || undefined,
      zoomMeetingLink: (canonicalZoomStatus?.url || lessonZoomMeetingLink.trim()) || undefined,
      grainMeta: lessonGrainMeta,
      studentHomeworkDone: isSingleStudentAbsent ? {} : finalStudentHomeworkDone,
      studentDictationGrade: isSingleStudentAbsent ? {} : finalStudentDictationGrade,
      studentExamGrade: isSingleStudentAbsent ? {} : finalStudentExamGrade,
      studentHomeworkGrade: isSingleStudentAbsent ? {} : finalStudentHomeworkGrade,
      studentNotes: isQuick ? (Object.keys(studentNotes).length > 0 ? studentNotes : { [qId]: selectedLesson.quickNotes || '' }) : finalStudentNotes,
      studentPerformance: isSingleStudentAbsent ? {} : finalStudentPerformance,
      paymentStatus: !shouldShowPaymentCollection
        ? (selectedLesson.paymentStatus || 'pending')
        : (activeLessonStudents.length > 1)
          ? multiStudentPaymentStatus
          : (singleEffectivePaid ? 'paid' : (selectedLesson.paymentStatus || 'pending')),
      amountPaid: !shouldShowPaymentCollection
        ? Math.max(0, money22(selectedLesson.amountPaid))
        : (activeLessonStudents.length > 1)
          ? Object.values(finalStudentPaymentsMap || {}).reduce((sum, sp: any) => sum + ((normTok22(sp?.status) === 'paid' || normTok22(sp?.status) === 'partial') ? Math.max(0, money22(sp.amount)) : 0), 0)
          : (singleEffectivePaid ? singleEffectiveAmount : Math.max(0, money22(selectedLesson.amountPaid))),
      studentPayments: !shouldShowPaymentCollection
        ? undefined
        : (activeLessonStudents.length > 1)
          ? finalStudentPaymentsMap
          : (() => {
              const singleId =
                singleStudentIdForPayment ||
                (activeLessonStudents.length === 1 ? activeLessonStudents[0].id : undefined) ||
                qId;
              // F-P1-1 / F-P1-2: absent single student is always pending/0.
              if (isSingleStudentAbsent) {
                return singleId
                  ? { ...studentPayments, [singleId]: { status: 'pending' as PaymentStatus, amount: 0 } }
                  : studentPayments;
              }
              // Report-card paid must carry its amount (2026-12-09): the
              // offline pre-fill is {paid, amount: 0} and the taken amount
              // lives in paymentAmountInput — saving the raw map flipped
              // the entry to pending at the save choke point (paid-on-0)
              // while the card showed Bezahlt, so Finance kept it due.
              if (singleEffectivePaid && singleId) {
                return {
                  ...studentPayments,
                  [singleId]: { status: 'paid' as PaymentStatus, amount: singleEffectiveAmount }
                };
              }
              return Object.keys(studentPayments).length > 0 ? studentPayments : undefined;
            })(),
      savedAt: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
    };

    // X-P2-17: keep the form's homework status in sync with what was just
    // saved, so the parent-report modal opened right after this save (and a
    // later save from it) does not still claim homework was assigned.
    setHomeworkStatus(finalHomeworkStatus);

    saveLessonReport(selectedLesson.id, reportData, cycleTotalSessions, currentSessionNumber, selectedLesson);
    // P10 (fifth-pass 2026-12-07): do NOT pass `report: reportData` here.
    // saveLessonReport already stored the report — with the paid-on-0
    // entries converted to pending (P2-6 choke point) and absent grades
    // stripped (P2-12). This second write carried the RAW reportData, so
    // for a single-student offline lesson (pre-filled 'paid'/0) it
    // overwrote the converted report map and the lesson counted as paid
    // while no payment record or Finance transaction existed. The other
    // fields below are the same values saveLessonReport just wrote, so
    // dropping `report:` loses nothing; the group path is unaffected
    // (its entries carry amount = fee, so the conversion never fires).
    updateLesson(selectedLesson.id, { 
      status: 'completed',
      sessionNumber: currentSessionNumber,
      totalSessionsInPackage: cycleTotalSessions,
      paymentStatus: reportData.paymentStatus,
      amountPaid: reportData.amountPaid,
      recordingLink: lessonRecordingLink.trim() || undefined,
      recordingLink2: lessonRecordingLink2.trim() || undefined,
      zoomMeetingLink: (canonicalZoomStatus?.url || lessonZoomMeetingLink.trim()) || undefined,
      grainMeta: lessonGrainMeta
    }, selectedLesson);

    if (shouldShowPaymentCollection) {
      const targetAcc = selectedReceivingAccountId || resolveFinanceAccountId(undefined, financeAccounts);
      if (activeLessonStudents.length > 1) {
        // In group lesson, update individual student payments safely
        activeLessonStudents.forEach(st => {
          const sp = reportData.studentPayments?.[st.id];
          if (normTok22(sp?.status) === 'paid' && money22(sp.amount) > 0) {
            updateLessonPaymentStatus(selectedLesson.id, 'paid', money22(sp.amount), targetAcc, st.id, selectedLesson);
          } else if (normTok22(sp?.status) === 'pending') {
            // P1-N5: un-marking a student paid must reach Finance too —
            // otherwise the Finance record stays 'paid' while the report
            // says 'pending'. Only un-pay when the lesson previously had
            // this student paid, so untouched students are left alone.
            const prevEntry: any =
              selectedLesson.studentPayments?.[st.id] ||
              selectedLesson.report?.studentPayments?.[st.id];
            const prevStatus = normTok22(prevEntry?.paymentStatus) || normTok22(prevEntry?.status);
            if (prevStatus === 'paid') {
              updateLessonPaymentStatus(selectedLesson.id, 'pending', 0, undefined, st.id, selectedLesson);
            }
          }
        });
      } else {
        if (singleEffectivePaid && singleEffectiveAmount > 0) {
          updateLessonPaymentStatus(selectedLesson.id, 'paid', singleEffectiveAmount, targetAcc, selectedLesson.studentId || targetStudent?.id, selectedLesson);
        } else if (!singleEffectivePaid && normTok22(selectedLesson.paymentStatus) === 'paid') {
          updateLessonPaymentStatus(selectedLesson.id, 'pending', 0, undefined, selectedLesson.studentId || targetStudent?.id, selectedLesson);
        }
      }
    }
    // The save went through: clear any nudge and re-arm it for next time.
    setGradesNudge(null);
    gradesNudgeSkippedRef.current = false;
    endActiveLessonTimer();
    storage.removeItem(`dl_draft_report_${selectedLesson.id}`);
    setIsEditingReport(false);
    setShowArabicParentReportModal(true); // Automatically open Arabic parent report to make sharing incredibly easy!
    // Idea 6 — the lesson just saved completes a billing cycle (last
    // session of the cycle): suggest a one-tap certificate for each student
    // of the lesson. Trigger is cycle completion ONLY.
    if (hasCycle && currentSessionNumber === cycleTotalSessions && activeLessonStudents.length > 0) {
      setCertificateSuggestion(activeLessonStudents.map(st => {
        const counts = countStudentAttendanceForCertificate(
          lessons,
          st.id,
          selectedLesson.groupId,
          selectedLesson.id,
          finalStudentAttendance[st.id]
        );
        return {
          studentId: st.id,
          studentName: st.name,
          prefill: buildOneTapCertificatePrefill({
            level: targetGroup?.level,
            grade: st.grade,
            ...counts
          })
        };
      }));
    }
    try {
      /* confetti removed */
    } catch {}
  };

  // Communication Handlers with Recipient Validation & Teacher Name
  const handleSendConfirmationMessage = () => {
    const teacherEn = getTeacherEnglishName(profile, 'Lehrkraft');
    const teacherSig = teacherEn.startsWith('Herr ') || teacherEn.startsWith('Frau ') ? teacherEn : `Herr ${teacherEn}`;
    const text = `Hallo! Erinnerung an die Deutschstunde (${selectedLesson.title}) heute um ${selectedLesson.time} Uhr.\nMit freundlichen Grüßen,\n${teacherSig}`;
    sendWhatsAppWithGroupCheck(text);
  };

  const handleSendPaymentRequestMessage = () => {
    const teacherAr = getTeacherArabicName(profile, 'المعلم');
    const teacherSig = teacherAr.startsWith('أ.') || teacherAr.startsWith('الأستاذ') ? teacherAr : `أ. ${teacherAr}`;
    const text = `السلام عليكم ورحمة الله وبركاته\n\nتم الانتهاء من عدد الحصص المتفق عليها.\nبرجاء تحويل الرسوم المستحقة.\n\nمع تحيات\n${teacherSig}`;
    sendWhatsAppWithGroupCheck(text);
  };

  const handleStartTrip = () => {
    const teacherAr = getTeacherArabicName(profile, 'المعلم');
    const teacherSig = teacherAr.startsWith('أ.') || teacherAr.startsWith('الأستاذ') ? teacherAr : `أ. ${teacherAr}`;
    const text = `السلام عليكم ورحمة الله وبركاته\n\n${teacherSig} في الطريق الآن للحصة (${selectedLesson.title}). الوصول المتوقع خلال 20-30 دقيقة إن شاء الله. 🚗`;
    sendWhatsAppWithGroupCheck(text);
  };

  // Device fix 2026-12-18 (Stundenbericht bar): the action bar is a pinned
  // footer BELOW the scroll area (see below), so its visibility/validity
  // must be derivable outside the form IIFE that renders the fields.
  const showReportSection = showReportForm || timerSeconds > 0
    || normTok22(selectedLesson.status) === 'in_progress' || normTok22(selectedLesson.status) === 'completed';
  const isReportFormValid = isQuick
    || (Boolean(lessonWhatWasTaught.trim())
      && Boolean(lessonNextHomework.trim() || onlineHomeworkAssignmentId.trim()));

  const handleOpenMaps = () => {
    const address = selectedLesson.locationAddress || targetGroup?.address || 'Cairo, Egypt';
    const encoded = encodeURIComponent(address);
    window.open(`https://www.google.com/maps/search/?api=1&query=${encoded}`, '_blank');
  };

  return (
    <DrillInPageShell
      pageId="lesson-report"
      title={_t('تقرير الحصة', 'Lesson Report', 'Stundenbericht')}
      onBack={closeLessonControl}
      backLabel={_t('رجوع', 'Back', 'Zurück')}
      width="narrow"
      flushBottom
    >
      <div 
        onClick={(e) => e.stopPropagation()} 
        onTouchStart={(e) => e.stopPropagation()}
        onTouchMove={(e) => e.stopPropagation()}
        onTouchEnd={(e) => e.stopPropagation()}
        className="bg-surface w-full flex-1 min-h-0 overflow-hidden overscroll-contain flex flex-col"
      >
        {/* Top Header */}
        <div className="bg-surface border-b border-surface-border px-3 py-1.5 sm:p-2.5 flex items-center justify-between relative shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <div className="p-1.5 bg-primary-soft text-primary rounded-lg shrink-0">
              {normTok22(selectedLesson.type) === 'online' ? <Video className="w-4 h-4" /> : <MapPin className="w-4 h-4" />}
            </div>

            <div className="min-w-0">
              <div className="flex items-center gap-1.5 flex-wrap">
                <span className="bg-primary-soft text-primary font-mono text-[9px] font-black px-1.5 py-0.2 rounded border border-primary-border">
                  {(selectedLesson.type || '').toUpperCase()}
                </span>
                {selectedLesson.grade && (
                  <span className="text-[10px] text-text-muted font-bold truncate">{selectedLesson.grade}</span>
                )}
                {hasCycle && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowReportForm(true);
                      setIsEditingSessionNumber(prev => !prev);
                    }}
                    className="inline-flex items-center gap-1 text-[10px] font-bold text-primary bg-primary-soft hover:bg-primary/20 px-1.5 py-0.2 rounded-md border border-primary-border transition-colors cursor-pointer"
                    title={_t('انقر لتعديل رقم الحصة في السايكل', 'Click to edit cycle session number', 'Klicken zum Ändern der Sitzungsnummer')}
                  >
                    <span>{_t(`الحصة ${currentSessionNumber} من ${cycleTotalSessions}`, `Session ${currentSessionNumber} of ${cycleTotalSessions}`, `Sitzung ${currentSessionNumber}/${cycleTotalSessions}`)}</span>
                    <Edit2 className="w-2.5 h-2.5 opacity-70" />
                  </button>
                )}
              </div>
              {targetGroup ? (
                <button
                  type="button"
                  onClick={() => setShowGroupProfile(true)}
                  className="group/grouplink flex items-center gap-1 mt-0.5 max-w-full text-start cursor-pointer hover:opacity-95 active:scale-[0.99] transition-all"
                  title={_t('انقر لفتح قائمة وبيانات المجموعة', 'Click to open group details & profile', 'Klicken, um Gruppendetails zu öffnen')}
                >
                  <h2 dir="auto" title={selectedLesson.title} className="text-xs sm:text-sm font-black tracking-tight text-text-main group-hover/grouplink:text-primary transition-colors line-clamp-2 break-words text-start min-w-0">
                    {selectedLesson.title}
                  </h2>
                  <span className="inline-flex items-center justify-center w-4 h-4 rounded-md bg-primary/10 text-primary shrink-0 opacity-80 group-hover/grouplink:opacity-100 group-hover/grouplink:bg-primary group-hover/grouplink:text-white transition-all">
                    <ExternalLink className="w-2.5 h-2.5" />
                  </span>
                </button>
              ) : (
                <h2 className="text-xs sm:text-sm font-black tracking-tight text-text-main mt-0.5 truncate">{selectedLesson.title}</h2>
              )}
            </div>
          </div>

        </div>

        {/* Modal Body */}
        <div className={`p-2.5 sm:p-3.5 space-y-2 sm:space-y-2.5 flex-1 min-h-0 overflow-y-auto overscroll-contain scroll-pb-4 font-sans ${showReportSection ? 'pb-4' : 'pb-[max(16px,env(safe-area-inset-bottom,16px))]'}`}>
          {/* Homework Follow-Up Pending Banner */}
          {groupPendingFollowUp && !dismissFollowUpBanner && (
            <div className="bg-amber-50 dark:bg-amber-900/20 border border-amber-200 dark:border-amber-800 p-2.5 rounded-lg flex items-center justify-between gap-2.5 mb-1.5">
              <div className="flex items-center gap-1.5">
                <AlertCircle className="w-4 h-4 text-amber-500 shrink-0" />
                <span className="text-xs font-bold text-amber-800 dark:text-amber-400">Homework Follow-Up Pending</span>
              </div>
              <div className="flex items-center gap-1.5">
                <button
                  onClick={() => setShowFollowUpModal(true)}
                  className="bg-amber-500 hover:bg-amber-600 text-white text-[11px] font-bold px-2.5 py-1 rounded-lg transition-colors cursor-pointer"
                >
                  Send Now
                </button>
                <button
                  onClick={() => setDismissFollowUpBanner(true)}
                  aria-label={_t('إغلاق', 'Close', 'Schließen')}
                  className="text-amber-700 dark:text-amber-300 hover:text-amber-900 dark:hover:text-amber-100 p-1 rounded-full transition-colors cursor-pointer shrink-0"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* Quick Lesson Banner & Convert Action */}
          {selectedLesson.isQuickLesson && (
            <div className="p-2.5 bg-primary-soft dark:bg-primary-soft border border-primary-border dark:border-primary-border rounded-lg flex items-center justify-between gap-2.5">
              <div className="space-y-0.5">
                <span className="text-xs font-black text-primary dark:text-primary flex items-center gap-1">
                  <Zap className="w-3.5 h-3.5 text-primary fill-primary" />
                  <span>⚡ Quick Lesson</span>
                </span>
                <p className="text-[10px] text-primary dark:text-primary">
                  {selectedLesson.studentName} {selectedLesson.quickStudentPhone && `• Tel: ${selectedLesson.quickStudentPhone}`}
                </p>
              </div>

              <button
                type="button"
                onClick={() => {
                  const newStudent = convertQuickLessonToStudent(selectedLesson.id);
                  if (newStudent) {
                    closeLessonControl();
                  }
                }}
                className="bg-primary hover:bg-primary-hover text-white font-black text-[11px] px-2.5 py-1.5 rounded-lg shadow-2xs transition-all flex items-center gap-1 shrink-0 cursor-pointer active:scale-95"
              >
                <UserPlus className="w-3.5 h-3.5" />
                <span>Convert to Student</span>
              </button>
            </div>
          )}

          {/* REPORT FORM (saved values pre-filled; the quick-review summary card was removed) */}
            <>
              {/* QUICK PRE-LESSON ACTIONS — v2: reminder + canonical Zoom link only. Offline lessons show the reminder full-width and no Zoom mention at all. */}
              <div className="grid grid-cols-2 gap-1.5 pb-1.5 border-b border-surface-border">
                {/* Main Send Lesson Reminder Button */}
                <button
                  type="button"
                  onClick={() => setShowLessonReminderModal(true)}
                  className={`bg-primary hover:bg-primary-hover active:scale-95 text-white font-bold text-xs py-2 px-2.5 rounded-lg transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-2xs min-w-0 ${!isEffectivelyOnline || !canonicalZoomStatus?.url ? 'col-span-2' : ''}`}
                >
                  <Send className="w-3.5 h-3.5 fill-white shrink-0" />
                  <span className="truncate">{t('auto_send_lesson_reminder')}</span>
                </button>

                {isEffectivelyOnline && canonicalZoomStatus?.url ? (
                  <a
                    href={canonicalZoomStatus.url}
                    target="_blank"
                    rel="noreferrer"
                    className="bg-primary hover:bg-primary-hover text-white font-bold text-xs py-2 px-2.5 rounded-lg transition-all flex items-center justify-center gap-1 shadow-2xs active:scale-95 min-w-0"
                  >
                    <Video className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{detectMeetingLinkPlatform(canonicalZoomStatus.url) === 'meet' ? _t('فتح رابط Google Meet', 'Open Google Meet link', 'Google Meet-Link öffnen') : t('auto_open_zoom_link')}</span>
                    <ExternalLink className="w-3 h-3 shrink-0 opacity-80" />
                  </a>
                ) : isEffectivelyOnline ? (
                  <div className="col-span-2 flex items-center gap-1.5 px-2.5 py-2 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-lg text-[11px] font-bold text-amber-800 dark:text-amber-300">
                    <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {canonicalZoomStatus?.status === 'needs_update'
                        ? _t('اجتماع Zoom لهذه الحصة يحتاج تحديث أولاً من إدارة Zoom أو صفحة المجموعة', 'This slot’s Zoom meeting needs an update in Zoom Manager or Group profile first', 'Das Zoom-Meeting für diesen Termin muss zuerst im Zoom-Manager oder Gruppenprofil aktualisiert werden')
                        : canonicalZoomStatus?.status === 'error'
                        ? _t('فشلت مزامنة Zoom لهذه الحصة — أعد المزامنة لاعتماد الرابط', 'Zoom sync failed for this slot — resync to approve its link', 'Zoom-Synchronisierung für diesen Termin fehlgeschlagen – erneut synchronisieren, um den Link zu bestätigen')
                        : canonicalZoomStatus?.status === 'pending'
                        ? _t('رابط Zoom لهذه الحصة بانتظار التحقق والمزامنة أولاً', 'This slot’s Zoom link is pending verification and sync', 'Der Zoom-Link für diesen Termin wartet auf Prüfung und Synchronisierung')
                        : _t('لا يوجد رابط Zoom معتمد لهذا الموعد — زامن الجلسة من إدارة Zoom أولاً', 'No approved Zoom link for this slot — sync the session in Zoom Manager first', 'Kein bestätigter Zoom-Link für diesen Termin – Sitzung zuerst im Zoom-Manager synchronisieren')}
                    </span>
                  </div>
                ) : null}
              </div>

              {/* SECTION 3 – MANDATORY SESSION REPORT */}
              {showReportSection && (() => {
                return (
                  <form onSubmit={(e) => { e.preventDefault(); if (isReportFormValid) handleSaveReport(); }} className="space-y-3 pt-2.5 border-t border-surface-border">
                    {gradesNudge ? (
                      <div className="p-3 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 rounded-xl space-y-2 animate-fade-in">
                        <p className="text-xs font-black text-amber-800 dark:text-amber-300 flex items-center gap-1.5">
                          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                          {_t('تنبيه: درجات ناقصة', 'Reminder: missing grades', 'Hinweis: Noten fehlen')}
                        </p>
                        <p className="text-[11px] font-bold text-amber-700 dark:text-amber-400 leading-relaxed">
                          {_t(
                            `${gradesNudge.students.map((s) => s.studentName).join('، ')} — مفيش درجة إملاء ولا امتحان ولا تقييم أداء. من غيرهم قسم الدرجات والمستوى في بوابة ولي الأمر هيفضل فاضي.`,
                            `${gradesNudge.students.map((s) => s.studentName).join(', ')} — no dictation grade, no exam grade and no performance rating. Without them the Grades and Level sections in the parent portal stay empty.`,
                            `${gradesNudge.students.map((s) => s.studentName).join(', ')} — keine Diktatnote, keine Prüfungsnote und keine Leistungsbewertung. Ohne sie bleiben die Noten und das Niveau im Elternportal leer.`
                          )}
                        </p>
                        <div className="flex flex-wrap gap-2">
                          <button
                            type="button"
                            onClick={() => { gradesNudgeSkippedRef.current = true; setGradesNudge(null); handleSaveReport(); }}
                            className="px-3 py-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-black cursor-pointer"
                          >
                            {_t('تخطي — احفظ من غير درجات', 'Skip — save without grades', 'Überspringen — ohne Noten speichern')}
                          </button>
                          <button
                            type="button"
                            onClick={() => setGradesNudge(null)}
                            className="px-3 py-2 rounded-xl bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-black cursor-pointer border border-slate-200 dark:border-slate-700"
                          >
                            {_t('أضف الدرجات', 'Add the grades', 'Noten ergänzen')}
                          </button>
                        </div>
                      </div>
                    ) : null}

                    {/* Cycle Session Number — v2: slim row + compact pill row. One pencil (header or here) opens the pills; pills save immediately. */}
                    {hasCycle && (
                      <div className="space-y-2">
                        <div className="flex items-center gap-2 px-2.5 py-2 bg-surface border border-surface-border rounded-xl">
                          <div className="w-7 h-7 rounded-lg bg-primary text-white flex items-center justify-center font-black text-[13px] shrink-0">
                            {currentSessionNumber}
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs font-bold text-text-main">
                              {_t(`الحصة ${currentSessionNumber} من ${cycleTotalSessions}`, `Session ${currentSessionNumber} of ${cycleTotalSessions}`, `Sitzung ${currentSessionNumber} von ${cycleTotalSessions}`)}
                            </div>
                            <div className="text-[10px] text-text-muted font-semibold">
                              {_t('رقم الحصة في السايكل — القلم بيعدّلها', 'Session number in cycle — the pencil edits it', 'Sitzungsnummer — der Stift ändert sie')}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => setIsEditingSessionNumber(prev => !prev)}
                            aria-label={_t('تعديل رقم الحصة', 'Edit session number', 'Sitzungsnummer bearbeiten')}
                            className="ml-auto min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-1.5 bg-primary-soft hover:bg-primary/20 border border-primary-border text-primary rounded-lg transition-all cursor-pointer shrink-0"
                          >
                            <Edit2 className="w-3.5 h-3.5" />
                          </button>
                        </div>

                        {isEditingSessionNumber && (
                          <div className="space-y-2 animate-fade-in">
                            <div className="flex items-center gap-1 flex-wrap">
                              {Array.from({ length: cycleTotalSessions }, (_, i) => i + 1).map(num => (
                                <button
                                  key={num}
                                  type="button"
                                  onClick={() => handleUpdateSessionNumber(num)}
                                  className={`min-w-[44px] min-h-[44px] text-xs font-black rounded-lg transition-all cursor-pointer flex items-center justify-center ${
                                    currentSessionNumber === num
                                      ? 'bg-primary text-white shadow-2xs scale-105 ring-2 ring-primary/30'
                                      : 'bg-surface-hover hover:bg-slate-200 dark:hover:bg-slate-800 text-text-main border border-surface-border'
                                  }`}
                                >
                                  {num}
                                </button>
                              ))}
                            </div>
                            {/* Pass8 P3-2: persistent live region; visual aria-hidden */}
                            <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">{cycleSaveToast ?? ''}</div>
                            {cycleSaveToast && (
                              <div aria-hidden="true" className="p-2 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 text-xs font-bold rounded-lg border border-emerald-200/60 dark:border-emerald-800/60 flex items-center gap-1.5 animate-scale-up">
                                <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                <span>{cycleSaveToast}</span>
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    )}

                    {/* Grain Assistant: Zoom Link Verification, Recording Matcher & Educational Drafts — online lessons only: an offline (in-person) lesson has no recording, so never ask for a Zoom link or attempt Grain linking. R1-7: gated on isEffectivelyOnline — a mistyped 'online' lesson of an offline group hides this too. */}
                    {isEffectivelyOnline && (
                    <details open={!isRedundantScreenHidden('grain_matcher')} className="rounded-xl border border-surface-border bg-surface/60 px-2 py-1">
                      <summary className="cursor-pointer text-xs font-bold text-text-muted min-h-[44px] flex items-center">{_t('مطابقة التسجيل (احتياطي)', 'Recording matching (fallback)', 'Aufnahme-Zuordnung (Fallback)')}</summary>
                    <GrainLessonMatcherPanel
                      selectedLesson={selectedLesson}
                      lessons={lessons}
                      groups={groups}
                      students={students}
                      lessonRecordingLink={lessonRecordingLink}
                      lessonRecordingLink2={lessonRecordingLink2}
                      lessonZoomMeetingLink={canonicalZoomStatus?.url || lessonZoomMeetingLink}
                      grainMeta={lessonGrainMeta}
                      onApplyConfirmedMatch={({ targetSlot, recordingUrl, updatedGrainMeta, targetLessonId }) => {
                        if (targetLessonId === selectedLesson.id) {
                          if (targetSlot === 'part2') {
                            setShowRecordingLink2(true);
                            setLessonRecordingLink2(recordingUrl);
                          } else {
                            setLessonRecordingLink(recordingUrl);
                          }
                          setLessonGrainMeta(updatedGrainMeta);
                          updateLesson(selectedLesson.id, {
                            ...(targetSlot === 'part2' ? { recordingLink2: recordingUrl } : { recordingLink: recordingUrl }),
                            zoomMeetingLink: (canonicalZoomStatus?.url || lessonZoomMeetingLink.trim()) || undefined,
                            grainMeta: updatedGrainMeta
                          });
                        } else {
                          // Teacher explicitly chose another candidate lesson
                          updateLesson(targetLessonId, {
                            ...(targetSlot === 'part2' ? { recordingLink2: recordingUrl } : { recordingLink: recordingUrl }),
                            grainMeta: updatedGrainMeta
                          });
                        }
                      }}
                      onUpdateLesson={(lessonId, patch) => {
                        updateLesson(lessonId, patch);
                        if (lessonId === selectedLesson.id) {
                          if (patch.recordingLink !== undefined) {
                            setLessonRecordingLink(patch.recordingLink || '');
                          }
                          if (patch.recordingLink2 !== undefined) {
                            if (patch.recordingLink2) setShowRecordingLink2(true);
                            setLessonRecordingLink2(patch.recordingLink2 || '');
                          }
                          if (patch.grainMeta !== undefined) {
                            setLessonGrainMeta(patch.grainMeta);
                          }
                        }
                      }}
                      _t={_t}
                    />
                    </details>
                    )}

                    {/* Subject Taught — manual by default. The ONLY other
                        fill is the AI lecture-summary card below (one tap
                        after review). No preset chips, no auto-fill. */}
                    <div className="space-y-1">
                      <label htmlFor="fld-lessoncontrolmodal-1" className="text-xs font-black text-text-main flex items-center gap-1">
                        <span className="text-primary">*</span>
                        <span>{t('auto_subject_taught_content_less')}</span>
                      </label>
                      <textarea id="fld-lessoncontrolmodal-1"
                        rows={3}
                        dir="auto"
                        value={lessonWhatWasTaught}
                        onChange={(e) => {
                          setLessonWhatWasTaught(e.target.value);
                        }}
                        className="w-full px-3 py-1.5 bg-surface-hover hover:bg-surface focus:bg-surface text-text-main border border-surface-border rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all placeholder:text-text-muted/60 resize-y min-h-[76px]"
                        placeholder={t('auto_enter_topics_taught_new_gramm')}
                      />
                      {/* AI lecture options — fetches the matched recording
                          when the report opens (online lessons only, never
                          cancelled lessons) and shows the German title
                          options + Arabic homework options to tap. No long
                          summary paragraph is shown. R1-7: isEffectivelyOnline,
                          like the Grain panel above. */}
                      {isEffectivelyOnline && normTok22(selectedLesson.status) !== 'cancelled' && (
                        <GrainTitlePicker
                          selectedLesson={selectedLesson}
                          lessons={lessons}
                          groups={groups}
                          students={students}
                          grainMeta={lessonGrainMeta}
                          onApplyLectureTitle={handleApplyLectureTitle}
                          onApplyLectureHomework={handleApplyLectureHomework}
                          studentEvaluations={lectureStudentEvaluations}
                          onUpdateLesson={(lessonId, patch) => updateLesson(lessonId, patch)}
                          onRecordingLinkFound={({ recordingLink, recordingLink2 }) => {
                            if (recordingLink) setLessonRecordingLink(recordingLink);
                            if (recordingLink2) {
                              setShowRecordingLink2(true);
                              setLessonRecordingLink2(recordingLink2);
                            }
                          }}
                          currentRecordingLink={lessonRecordingLink}
                          currentRecordingLink2={lessonRecordingLink2}
                          currentLectureTitleText={lessonWhatWasTaught}
                          currentLectureHomeworkText={lessonNextHomework}
                          _t={_t}
                          triggerToast={triggerToast}
                        />
                      )}
                    </div>

                    {/* Previous Homework Description */}
                    <div className="space-y-1">
                      <div className="flex items-center justify-between">
                        <label className="text-xs font-black text-text-main flex items-center gap-1">
                          <ClipboardCheck className="w-3.5 h-3.5 text-primary" />
                          <span>{_t('الواجب السابق (الذي تمت مراجعته في الحصة)', 'Previous Homework (Checked in Session)', 'Vorherige Hausaufgabe')}</span>
                        </label>
                        {detectedPreviousHomework && (
                          <span className="text-[10px] font-bold text-emerald-600 bg-emerald-50 dark:bg-emerald-950/40 px-1.5 py-0.5 rounded border border-emerald-200/50">
                            {_t('تم جلبه من الحصة السابقة', 'Loaded from previous lesson', 'Aus vorheriger Stunde')}
                            {detectedPreviousHomeworkSource.sourceLesson && (
                              <span className="opacity-80">
                                {' • '}
                                {_t('الحصة', 'Lesson', 'Stunde')}{' '}
                                {detectedPreviousHomeworkSource.sourceLesson.sessionNumber || '—'}
                                {' • '}
                                {formatPreviousHomeworkSourceDate(detectedPreviousHomeworkSource.sourceLesson.date)}
                              </span>
                            )}
                          </span>
                        )}
                      </div>
                      <textarea
                        rows={2}
                        value={lessonPreviousHomework}
                        onChange={(e) => {
                          // X-P2-15: emptying the field is an explicit clear
                          // — saving must store empty, not resurrect the
                          // auto-detected fill. Typing again un-clears it.
                          setLessonPreviousHomework(e.target.value);
                          setPreviousHomeworkCleared(e.target.value.trim() === '');
                        }}
                        className="w-full px-3 py-1.5 bg-surface-hover hover:bg-surface focus:bg-surface text-text-main border border-surface-border rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all placeholder:text-text-muted/60"
                        placeholder={_t('اكتب تفاصيل الواجب السابق هنا (يُملأ تلقائياً من الحصة السابقة إن وُجد)...', 'Enter previous homework details...', 'Vorherige Hausaufgabe hier eingeben...')}
                      />
                    </div>

                    {/* Next Homework Description — manual by default. The
                        ONLY other fill is the AI homework-options picker
                        in the Grain card above (one tap on a homework the
                        lecture actually assigned; no options at all when
                        the lecture assigned none — never invented). */}
                    <div className="space-y-1">
                      <label htmlFor="fld-lessoncontrolmodal-2" className="text-xs font-black text-text-main flex items-center gap-1">
                        <span className="text-primary">*</span>
                        <span>{t('auto_next_homework_assigned_to_stud')}</span>
                      </label>
                      <textarea id="fld-lessoncontrolmodal-2"
                        rows={3}
                        dir="auto"
                        value={lessonNextHomework}
                        onChange={(e) => {
                          setLessonNextHomework(e.target.value);
                        }}
                        className="w-full px-3 py-1.5 bg-surface-hover hover:bg-surface focus:bg-surface text-text-main border border-surface-border rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all placeholder:text-text-muted/60 resize-y min-h-[76px]"
                        placeholder={t('auto_enter_details_of_homework_pag')}
                      />
                    </div>

                    {/* Optional Online Homework Attachment (Full Existing Homework Creation Flow) */}
                    {(() => {
                      const attachedValidation = onlineHomeworkAssignmentId.trim()
                        ? resolveLinkedOnlineHomeworkForLesson(
                            {
                              ...selectedLesson,
                              report: {
                                ...(selectedLesson.report || {}),
                                attendanceStatus: attendance,
                                homeworkStatus,
                                homeworkTitle,
                                homeworkDescription,
                                onlineHomeworkAssignmentId: onlineHomeworkAssignmentId.trim(),
                                onlineHomeworkShortId: onlineHomeworkShortId.trim() || undefined,
                                onlineHomeworkTitle: onlineHomeworkTitle.trim() || undefined,
                                quizScore,
                                examScore,
                                participationScore,
                                paymentStatus,
                                amountPaid,
                                teacherNotes
                              }
                            },
                            syncedHomeworkAssignments,
                            { currentOwnerUid: homeworkOwnerUid }
                          )
                        : null;

                      return (
                        <div className="bg-surface p-3 rounded-xl border border-surface-border space-y-2">
                          <div className="flex items-center justify-between gap-2 flex-wrap">
                            <div className="flex items-center gap-1.5">
                              <BookOpen className="w-4 h-4 text-primary shrink-0" />
                              <span className="text-xs font-black text-text-main">
                                {_t('Online Homework (اختياري)', 'Online Homework (Optional)', 'Online-Hausaufgabe (Optional)')}
                              </span>
                            </div>

                            {!attachedValidation ? (
                              <button
                                type="button"
                                onClick={() => setShowOnlineHomeworkModal(true)}
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-black bg-primary hover:bg-primary-hover text-white transition-all shadow-2xs active:scale-95 cursor-pointer"
                              >
                                <Plus className="w-3.5 h-3.5" />
                                <span>{_t('إضافة Homework', 'Add Homework', 'Hausaufgabe hinzufügen')}</span>
                              </button>
                            ) : (
                              <div className="flex items-center gap-1.5">
                                <button
                                  type="button"
                                  onClick={() => setShowOnlineHomeworkModal(true)}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-primary-soft hover:bg-primary/15 text-primary border border-primary-border/60 transition-all cursor-pointer"
                                  title={_t('استبدال الواجب الأونلاين بواجب جديد', 'Replace Online Homework', 'Online-Hausaufgabe ersetzen')}
                                >
                                  <RefreshCw className="w-3 h-3" />
                                  <span>{_t('استبدال', 'Replace', 'Ersetzen')}</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setOnlineHomeworkAssignmentId('');
                                    setOnlineHomeworkShortId('');
                                    setOnlineHomeworkTitle('');
                                  }}
                                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-bold bg-red-50 hover:bg-red-100 text-red-600 dark:bg-red-950/30 dark:hover:bg-red-950/50 dark:text-red-400 border border-red-200 dark:border-red-900/50 transition-all cursor-pointer"
                                  title={_t('إزالة الربط من التقرير دون حذف الواجب', 'Detach from report without deleting assignment', 'Verknüpfung entfernen')}
                                >
                                  <Trash2 className="w-3 h-3" />
                                  <span>{_t('إزالة', 'Remove', 'Entfernen')}</span>
                                </button>
                              </div>
                            )}
                          </div>

                          {attachedValidation ? (
                            <div className="p-2.5 rounded-lg bg-surface-hover/80 border border-surface-border space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-xs font-extrabold text-text-main truncate">
                                  🎯 {attachedValidation.title}
                                </span>
                                <span
                                  className={`text-[10px] font-black px-2 py-0.5 rounded-md shrink-0 ${
                                    attachedValidation.isValid
                                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                                      : attachedValidation.isPendingSync
                                      ? 'bg-amber-100 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                                      : 'bg-red-100 text-red-700 dark:bg-red-950/50 dark:text-red-300'
                                  }`}
                                >
                                  {_t(attachedValidation.statusLabelAr, attachedValidation.statusLabelEn, attachedValidation.statusLabelDe)}
                                </span>
                              </div>

                              {attachedValidation.isValid && attachedValidation.shareUrl ? (
                                <div className="flex items-center justify-between gap-2 bg-surface px-2.5 py-1.5 rounded-lg border border-surface-border/80" dir="ltr">
                                  <div className="flex items-center gap-1.5 min-w-0">
                                    <Link2 className="w-3.5 h-3.5 text-primary shrink-0" />
                                    <span className="text-[11px] font-mono text-primary truncate">
                                      {attachedValidation.shareUrl}
                                    </span>
                                  </div>
                                  <div className="flex items-center gap-1 shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        navigator.clipboard.writeText(attachedValidation.shareUrl!);
                                        setCopiedOnlineHwLink(true);
                                        setTimeout(() => setCopiedOnlineHwLink(false), 2000);
                                      }}
                                      className="px-2 py-1 text-[10px] font-bold bg-primary-soft text-primary hover:bg-primary/20 rounded-md flex items-center gap-1 cursor-pointer"
                                    >
                                      {copiedOnlineHwLink ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                                      <span>{copiedOnlineHwLink ? _t('تم النسخ', 'Copied', 'Kopiert') : _t('نسخ', 'Copy', 'Kopieren')}</span>
                                    </button>
                                    <a
                                      href={attachedValidation.shareUrl}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="p-1 text-primary hover:bg-primary-soft rounded-md"
                                      title={_t('فتح الرابط', 'Open link', 'Link öffnen')}
                                    >
                                      <ExternalLink className="w-3.5 h-3.5" />
                                    </a>
                                  </div>
                                </div>
                              ) : (
                                <p className="text-[11px] text-text-main font-medium">
                                  {attachedValidation.isPendingSync
                                    ? _t('سيتم تفعيل الرابط تلقائياً فور اكتمال الحفظ السحابي.', 'Link will become shareable as soon as cloud sync completes.', 'Link wird nach der Cloud-Synchronisierung aktiv.')
                                    : _t('لن يتم إظهار هذا الرابط للطلاب أو أولياء الأمور لعدم صلاحيته.', 'This invalid/deleted link will not be shared with students or parents.', 'Dieser ungültige Link wird nicht geteilt.')}
                                </p>
                              )}
                            </div>
                          ) : (
                            <p className="text-[11px] text-text-main">
                              {_t(
                                'يمكنك إرفاق واجب تفاعلي أونلاين داخل التقرير بجانب الواجب النصي أو بدلاً منه.',
                                'Optionally create and attach an interactive online homework right inside this report.',
                                'Optional eine interaktive Online-Hausaufgabe erstellen und direkt anfügen.'
                              )}
                            </p>
                          )}
                        </div>
                      );
                    })()}

                    {/* Lecture / Session Recording Links — online only (P2): an offline lesson has no recording, so no Aufnahmelinks/Open Grain prompt; a pre-existing stored link stays visible/clearable. */}
                    {shouldShowRecordingLinksSection({
                      isEffectivelyOnline,
                      recordingLink: lessonRecordingLink || selectedLesson.report?.recordingLink || selectedLesson.recordingLink,
                      recordingLink2: lessonRecordingLink2 || selectedLesson.report?.recordingLink2 || selectedLesson.recordingLink2
                    }) && (
                    <div className="space-y-2 bg-surface p-3 sm:p-3.5 rounded-xl border border-surface-border">
                      <div className="flex items-center justify-between flex-wrap gap-2">
                        <div className="flex items-center gap-1.5">
                          <Video className="w-4 h-4 text-primary" />
                          <span className="text-xs font-black text-text-main">
                            {_t('روابط تسجيل الحصة', 'Session Recordings', 'Aufnahmelinks der Lektion')}
                          </span>
                        </div>

                        {/* Open Grain Button — online lessons only (P2) */}
                        {isEffectivelyOnline && (
                        <a
                          href="https://grain.com/app/meetings"
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-black bg-purple-50 hover:bg-purple-100 text-purple-700 dark:bg-purple-950/50 dark:hover:bg-purple-900/60 dark:text-purple-300 border border-purple-200 dark:border-purple-800/60 transition-all shadow-2xs active:scale-95 cursor-pointer"
                          title="Open Grain Meetings"
                        >
                          <ExternalLink className="w-3 h-3 text-purple-600 dark:text-purple-400" />
                          <span>Open Grain</span>
                        </a>
                        )}
                      </div>

                      {/* Part 1 Recording Input */}
                      <div className="space-y-1">
                        <div className="flex items-center justify-between text-[11px] font-bold text-text-main">
                          <span>{_t('التسجيل الأول (الجزء 1)', 'Recording 1 (Part 1)', 'Aufnahme 1 (Teil 1)')}</span>
                          {!showRecordingLink2 && !lessonRecordingLink2 && (
                            <button
                              type="button"
                              onClick={() => setShowRecordingLink2(true)}
                              className="text-[10px] font-black text-primary hover:underline flex items-center gap-0.5 cursor-pointer"
                            >
                              <Plus className="w-3 h-3" />
                              <span>{_t('+ إضافة تسجيل ثانٍ للحصة', '+ Add Part 2 Recording', '+ Teil 2 hinzufügen')}</span>
                            </button>
                          )}
                        </div>
                        <div className="relative flex items-center">
                          <input
                            type="url"
                            value={lessonRecordingLink}
                            onChange={(e) => setLessonRecordingLink(e.target.value)}
                            className="w-full pl-3 pr-16 py-2 bg-surface-hover hover:bg-surface focus:bg-surface text-text-main border border-surface-border rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all placeholder:text-text-muted/50 font-mono text-left"
                            placeholder="https://... (Grain, Zoom, YouTube, Drive)"
                            dir="ltr"
                          />
                          {lessonRecordingLink.trim() && (
                            <div className="absolute right-2 flex items-center gap-1">
                              <a
                                href={lessonRecordingLink.trim()}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="p-1 text-primary hover:text-primary-hover hover:bg-primary-soft rounded transition-colors"
                                title={_t('فتح الرابط والتأكد منه', 'Open & Test Link', 'Link testen')}
                              >
                                <ExternalLink className="w-3.5 h-3.5" />
                              </a>
                              <button
                                type="button"
                                onClick={() => setLessonRecordingLink('')}
                                className="p-1 text-text-muted hover:text-red-500 rounded transition-colors"
                                title={_t('مسح', 'Clear', 'Löschen')}
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          )}
                        </div>
                        {/* Teil 1 fehlt, Teil 2 verlinkt (2026-12-11): never a silent
                            blank input — tell the teacher where Part 1 may be
                            (Grain library → Prüfen) or that it can be pasted here. */}
                        {!lessonRecordingLink.trim() && lessonRecordingLink2.trim() && (
                          <p className="text-[11px] font-bold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-900/60 rounded-lg px-2.5 py-1.5">
                            {_t(
                              '⚠️ الجزء 1 مش متعرف لسه — دوّر عليه في تسجيلات Grain ← تبويب «المراجعة» (Prüfen)، أو الصق رابطه هنا يدويًا.',
                              '⚠️ Part 1 not recognized yet — check Grain recordings → Review (Prüfen), or paste its link here manually.',
                              '⚠️ Teil 1 fehlt noch — in Grain-Aufzeichnungen → Prüfen suchen oder den Link hier manuell einfügen.'
                            )}
                          </p>
                        )}
                      </div>

                      {/* Part 2 Recording Input */}
                      {(showRecordingLink2 || lessonRecordingLink2.trim()) && (
                        <div className="space-y-1 pt-1.5 border-t border-slate-100 dark:border-surface-border">
                          <div className="flex items-center justify-between text-[11px] font-bold text-text-main">
                            <span>{_t('التسجيل الثاني (الجزء 2)', 'Recording 2 (Part 2)', 'Aufnahme 2 (Teil 2)')}</span>
                            <button
                              type="button"
                              onClick={() => {
                                setLessonRecordingLink2('');
                                setShowRecordingLink2(false);
                              }}
                              className="text-[10px] font-bold text-red-500 hover:underline flex items-center gap-0.5 cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                              <span>{_t('إلغاء الجزء الثاني', 'Remove Part 2', 'Teil 2 entfernen')}</span>
                            </button>
                          </div>
                          <div className="relative flex items-center">
                            <input
                              type="url"
                              value={lessonRecordingLink2}
                              onChange={(e) => setLessonRecordingLink2(e.target.value)}
                              className="w-full pl-3 pr-16 py-2 bg-surface-hover hover:bg-surface focus:bg-surface text-text-main border border-surface-border rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all placeholder:text-text-muted/50 font-mono text-left"
                              placeholder="https://... (Grain, Zoom, YouTube, Drive - Part 2)"
                              dir="ltr"
                            />
                            {lessonRecordingLink2.trim() && (
                              <div className="absolute right-2 flex items-center gap-1">
                                <a
                                  href={lessonRecordingLink2.trim()}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="p-1 text-primary hover:text-primary-hover hover:bg-primary-soft rounded transition-colors"
                                  title={_t('فتح الرابط والتأكد منه', 'Open & Test Link', 'Link testen')}
                                >
                                  <ExternalLink className="w-3.5 h-3.5" />
                                </a>
                                <button
                                  type="button"
                                  onClick={() => setLessonRecordingLink2('')}
                                  className="p-1 text-text-muted hover:text-red-500 rounded transition-colors"
                                  title={_t('مسح', 'Clear', 'Löschen')}
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                    </div>
                    )}

                    {/* Individual Students Performance and Scores */}
                    <div className="space-y-2">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                        <h4 className="text-[11px] font-black text-text-main uppercase flex items-center gap-1">
                          {t('auto_status_performance_of_eac')}
                        </h4>
                        {activeLessonStudents.length > 1 && (
                          <div className="flex flex-wrap items-center gap-1 text-[10px]">
                            <span className="text-text-main font-bold">{_t('الكل:', 'All:', 'Alle:')}</span>
                            <button
                              type="button"
                              onClick={() => {
                                const updates: Record<string, 'yes'> = {};
                                activeLessonStudents.forEach(s => { updates[s.id] = 'yes'; });
                                setStudentHomeworkDone(prev => ({ ...prev, ...updates }));
                              }}
                              className="px-1.5 py-0.5 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/50 rounded text-[9.5px] font-bold hover:bg-emerald-100 transition-colors cursor-pointer"
                            >
                              {_t('حل الواجب 👍', 'HW Done', 'HA erledigt')}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const updates: Record<string, number> = {};
                                activeLessonStudents.forEach(s => { updates[s.id] = -1; });
                                setStudentDictationGrade(prev => ({ ...prev, ...updates }));
                              }}
                              className="px-1.5 py-0.5 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/50 rounded text-[9.5px] font-bold hover:bg-amber-100 transition-colors cursor-pointer"
                            >
                              {_t('إملاء مكانش فيه', 'No Dictation', 'Kein Diktat')}
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                const updates: Record<string, number> = {};
                                activeLessonStudents.forEach(s => { updates[s.id] = -1; });
                                setStudentExamGrade(prev => ({ ...prev, ...updates }));
                              }}
                              className="px-1.5 py-0.5 bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/50 rounded text-[9.5px] font-bold hover:bg-amber-100 transition-colors cursor-pointer"
                            >
                              {_t('امتحان مكانش فيه', 'No Exam', 'Keine Prüfung')}
                            </button>
                          </div>
                        )}
                      </div>

                      <div className="space-y-2.5">
                        {activeLessonStudents.map(st => {
                          const stAtt = normTok22(studentAttendance[st.id]) || 'present';
                          const stHw = hwTok37(studentHomeworkDone[st.id]); // R37 نعم selects Done
                          const stDict = studentDictationGrade[st.id];
                          const stHwGrade = studentHomeworkGrade[st.id];
                          const stExam = studentExamGrade[st.id];

                          // Resolve the student's homework status from their last completed session
                          const lastSessionHwStatus = (() => {
                            const studentLessons = lessons.filter(l =>
                              // R37: deleted/future/classmate-private completed rows supplied prev-hw.
                              !isGone22(l) && normTok22(l.status) === 'completed' && l.report &&
                              String(l.id ?? '').trim() !== String(selectedLesson.id ?? '').trim() &&
                              (typeof l.date !== 'string' || typeof selectedLesson.date !== 'string' || l.date <= selectedLesson.date) &&
                              ((String(l.groupId ?? '').trim() === String(st.groupId ?? '').trim() && String(st.groupId ?? '').trim() !== '' && (!String(l.studentId ?? '').trim() || String(l.studentId).trim() === String(st.id).trim()))
                                || String(l.studentId ?? '').trim() === String(st.id).trim())
                            );
                            const completedLessons = [...studentLessons].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime());
                            const lastLessonWithReport = completedLessons.find(l => l.id !== selectedLesson.id && l.report);
                            const hwMap37: any = lastLessonWithReport?.report?.studentHomeworkDone || {};
                            return hwTok37(hwMap37[st.id] ?? Object.entries(hwMap37).find(([k]) => k.trim() === String(st.id).trim())?.[1]); // R37
                          })();

                          return (
                            <div 
                              key={st.id} 
                              className={`p-2.5 rounded-xl border transition-all ${
                                stAtt === 'absent' 
                                  ? 'bg-red-50/10 border-red-200/50 dark:border-red-950/30' 
                                  : 'bg-surface border-surface-border hover:shadow-2xs'
                              }`}
                            >
                              {/* Student Header */}
                              <div className="flex items-center justify-between pb-2 border-b border-surface-border/60">
                                <div className="flex flex-col gap-0.5">
                                  <span className="font-extrabold text-xs text-text-main flex items-center gap-1.5">
                                    <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse" />
                                    <span>{st.name}</span>
                                  </span>
                                  {lastSessionHwStatus && (
                                    <span className="text-[9.5px] text-text-main mt-0.5 bg-slate-50 dark:bg-slate-800/50 px-1.5 py-0.5 rounded border border-slate-100 dark:border-slate-800/30 inline-block font-extrabold">
                                      {_t(
                                        `🎒 واجب سابق: ${lastSessionHwStatus === 'yes' ? 'تم الحل 👍' : lastSessionHwStatus === 'no' ? 'لم يتم 👎' : 'لا يوجد'}`,
                                        `🎒 Prev HW: ${lastSessionHwStatus === 'yes' ? 'Done 👍' : lastSessionHwStatus === 'no' ? 'Not Done 👎' : 'None'}`,
                                        `🎒 Letzte HA: ${lastSessionHwStatus === 'yes' ? 'Erledigt 👍' : lastSessionHwStatus === 'no' ? 'Nicht erledigt 👎' : 'Keine'}`
                                      )}
                                    </span>
                                  )}
                                </div>
                                
                                {/* Attendance toggle */}
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setStudentAttendance(prev => ({ ...prev, [st.id]: 'present' }));
                                      if (activeLessonStudents.length === 1) {
                                        setAttendance('present');
                                      }
                                    }}
                                    className={`px-2.5 py-0.5 rounded-md text-[10px] font-black cursor-pointer transition-all ${
                                      stAtt === 'present'
                                        ? 'bg-primary text-white border border-primary shadow-2xs'
                                        : 'bg-surface-hover text-text-muted border border-surface-border'
                                    }`}
                                  >
                                    {t('auto_present_10')}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setStudentAttendance(prev => ({ ...prev, [st.id]: 'absent' }));
                                      setStudentHomeworkDone(prev => { const n = { ...prev }; delete n[st.id]; return n; });
                                      setStudentDictationGrade(prev => { const n = { ...prev }; delete n[st.id]; return n; });
                                      setStudentExamGrade(prev => { const n = { ...prev }; delete n[st.id]; return n; });
                                      if (activeLessonStudents.length === 1) {
                                        setAttendance('absent');
                                      }
                                    }}
                                    className={`px-2.5 py-0.5 rounded-md text-[10px] font-black cursor-pointer transition-all ${
                                      stAtt === 'absent'
                                        ? 'bg-red-600 text-white border border-red-700 shadow-2xs'
                                        : 'bg-surface-hover text-text-muted border border-surface-border'
                                    }`}
                                  >
                                    {t('auto_absent_11')}
                                  </button>
                                </div>
                              </div>

                              {stAtt !== 'absent' ? (
                                <div className="mt-2 space-y-2.5 animate-fade-in">
                                  {/* Homework completed toggle */}
                                  <div className="space-y-1">
                                    <div className="flex items-center justify-between gap-1">
                                      <span className="text-[10.5px] font-black text-text-main block">{t('auto_previous_homework_performance')}</span>
                                      {(lessonPreviousHomework || detectedPreviousHomework) && (
                                        <span className="text-[9.5px] font-bold text-primary truncate max-w-[190px]" title={lessonPreviousHomework || detectedPreviousHomework}>
                                          📋 كان: {lessonPreviousHomework || detectedPreviousHomework}
                                        </span>
                                      )}
                                    </div>
                                    <div className="flex gap-1.5">
                                      <button
                                        key={`hw-yes-${st.id}`}
                                        type="button"
                                        onClick={() => {
                                          if (stHw === 'yes') {
                                            // Un-setting "done" also clears the homework grade.
                                            setStudentHomeworkGrade(prev => {
                                              const next = { ...prev };
                                              delete next[st.id];
                                              return next;
                                            });
                                          }
                                          setStudentHomeworkDone(prev => {
                                            const next = { ...prev };
                                            if (next[st.id] === 'yes') {
                                              delete next[st.id];
                                            } else {
                                              next[st.id] = 'yes';
                                            }
                                            return next;
                                          });
                                        }}
                                        className={`flex-1 py-1 rounded-md text-[10px] font-black cursor-pointer transition-all border ${
                                          stHw === 'yes'
                                            ? 'bg-primary-soft text-primary border-primary-border shadow-2xs font-extrabold'
                                            : 'bg-surface-hover text-text-muted border-surface-border hover:bg-slate-200 dark:hover:bg-slate-700'
                                        }`}
                                      >
                                        {_t('اتحل 👍', 'Completed 👍', 'Erledigt 👍')}
                                      </button>
                                      <button
                                        key={`hw-no-${st.id}`}
                                        type="button"
                                        onClick={() => {
                                          // Not done → no homework grade.
                                          setStudentHomeworkGrade(prev => {
                                            const next = { ...prev };
                                            delete next[st.id];
                                            return next;
                                          });
                                          setStudentHomeworkDone(prev => {
                                            const next = { ...prev };
                                            if (next[st.id] === 'no') {
                                              delete next[st.id];
                                            } else {
                                              next[st.id] = 'no';
                                            }
                                            return next;
                                          });
                                        }}
                                        className={`flex-1 py-1 rounded-md text-[10px] font-black cursor-pointer transition-all border ${
                                          stHw === 'no'
                                            ? 'bg-red-50 text-red-600 border-red-100 shadow-2xs dark:bg-red-950/20 dark:border-red-900/50 font-extrabold'
                                            : 'bg-surface-hover text-text-muted border-surface-border hover:bg-slate-200 dark:hover:bg-slate-700'
                                        }`}
                                      >
                                        {_t('متحلش 👎', 'Not Completed 👎', 'Nicht erledigt 👎')}
                                      </button>
                                      <button
                                        key={`hw-none-${st.id}`}
                                        type="button"
                                        onClick={() => {
                                          // No homework → no homework grade.
                                          setStudentHomeworkGrade(prev => {
                                            const next = { ...prev };
                                            delete next[st.id];
                                            return next;
                                          });
                                          setStudentHomeworkDone(prev => {
                                            const next = { ...prev };
                                            if (next[st.id] === 'none') {
                                              delete next[st.id];
                                            } else {
                                              next[st.id] = 'none';
                                            }
                                            return next;
                                          });
                                        }}
                                        className={`flex-1 py-1 rounded-md text-[10px] font-black cursor-pointer transition-all border ${
                                          stHw === 'none'
                                            ? 'bg-amber-500 text-white border-amber-500 shadow-2xs font-extrabold'
                                            : 'bg-surface-hover text-text-muted border-surface-border hover:bg-slate-200 dark:hover:bg-slate-700'
                                        }`}
                                      >
                                        {_t('لا يوجد', 'None', 'Keine')}
                                      </button>
                                    </div>
                                  </div>

                                  {/* Homework grade (out of 10) — only when the previous homework was done */}
                                  {stHw === 'yes' && (
                                    <div className="space-y-1">
                                      <span className="text-[10.5px] font-black text-text-main block">{_t('تقييم الواجب (من 10)', 'Homework grade (out of 10)', 'Hausaufgabennote (von 10)')}</span>
                                      <div className="flex flex-wrap items-center gap-1">
                                        {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(score => (
                                          <button
                                            key={`hwg-${st.id}-${score}`}
                                            type="button"
                                            onClick={() => {
                                              setStudentHomeworkGrade(prev => {
                                                const next = { ...prev };
                                                if (next[st.id] === score) {
                                                  delete next[st.id];
                                                } else {
                                                  next[st.id] = score;
                                                }
                                                return next;
                                              });
                                            }}
                                            className={`h-7 w-7 min-h-7 min-w-7 rounded-md text-[11px] font-black flex items-center justify-center border transition-all cursor-pointer ${
                                              stHwGrade === score
                                                ? 'bg-primary text-white border-primary shadow-2xs scale-105'
                                                : 'bg-surface-hover text-text-muted border-surface-border hover:bg-slate-200'
                                            }`}
                                          >
                                            {score}
                                          </button>
                                        ))}
                                      </div>
                                    </div>
                                  )}

                                  {/* Dictation Score (مكانش فيه + 0 to 10 pills) — v2: the "none" toggle sits in the label row so all 11 pills fit on one line. */}
                                  <div className="space-y-1">
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-[10.5px] font-black text-text-main block">{t('auto_dictation_grade_out_of_10')}</span>
                                      <button
                                        key={`dict-${st.id}-none`}
                                        type="button"
                                        onClick={() => {
                                          setStudentDictationGrade(prev => {
                                            const next = { ...prev };
                                            if (next[st.id] === -1) {
                                              delete next[st.id];
                                            } else {
                                              next[st.id] = -1;
                                            }
                                            return next;
                                          });
                                        }}
                                        className={`px-2 h-7 sm:h-6 rounded-lg sm:rounded-md text-[10.5px] sm:text-[9.5px] font-black flex items-center justify-center border transition-all cursor-pointer shrink-0 ${
                                          stDict === -1
                                            ? 'bg-amber-600 text-white border-amber-600 shadow-2xs scale-105'
                                            : 'bg-surface-hover text-text-muted border-surface-border hover:bg-slate-200 dark:hover:bg-slate-700'
                                        }`}
                                        title={_t('لم يُعقد إملاء في هذه الحصة (انقر للإلغاء)', 'No dictation held in this lesson (Click to deselect)', 'Kein Diktat')}
                                      >
                                        {_t('مكانش فيه', 'None', 'Keins')}
                                      </button>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1">
                                      {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(score => (
                                        <button
                                          key={`dict-${st.id}-${score}`}
                                          type="button"
                                          onClick={() => {
                                            setStudentDictationGrade(prev => {
                                              const next = { ...prev };
                                              if (next[st.id] === score) {
                                                delete next[st.id];
                                              } else {
                                                next[st.id] = score;
                                              }
                                              return next;
                                            });
                                          }}
                                          className={`h-7 w-7 min-h-7 min-w-7 rounded-md text-[11px] font-black flex items-center justify-center border transition-all cursor-pointer ${
                                            stDict === score
                                              ? 'bg-primary text-white border-primary shadow-2xs scale-105'
                                              : 'bg-surface-hover text-text-muted border-surface-border hover:bg-slate-200'
                                          }`}
                                        >
                                          {score}
                                        </button>
                                      ))}
                                    </div>
                                  </div>

                                  {/* Exam Score (مكانش فيه + 0 to 10 pills) — v2: the "none" toggle sits in the label row so all 11 pills fit on one line. */}
                                  <div className="space-y-1">
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="text-[10.5px] font-black text-text-main block">{t('auto_exam_quiz_grade_out_of_10')}</span>
                                      <button
                                        key={`exam-${st.id}-none`}
                                        type="button"
                                        onClick={() => {
                                          setStudentExamGrade(prev => {
                                            const next = { ...prev };
                                            if (next[st.id] === -1) {
                                              delete next[st.id];
                                            } else {
                                              next[st.id] = -1;
                                            }
                                            return next;
                                          });
                                        }}
                                        className={`px-2 h-7 sm:h-6 rounded-lg sm:rounded-md text-[10.5px] sm:text-[9.5px] font-black flex items-center justify-center border transition-all cursor-pointer shrink-0 ${
                                          stExam === -1
                                            ? 'bg-amber-600 text-white border-amber-600 shadow-2xs scale-105'
                                            : 'bg-surface-hover text-text-muted border-surface-border hover:bg-slate-200 dark:hover:bg-slate-700'
                                        }`}
                                        title={_t('لم يُعقد امتحان أو كويز في هذه الحصة (انقر للإلغاء)', 'No exam held in this lesson (Click to deselect)', 'Keine Prüfung')}
                                      >
                                        {_t('مكانش فيه', 'None', 'Keins')}
                                      </button>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1">
                                      {[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map(score => (
                                        <button
                                          key={`exam-${st.id}-${score}`}
                                          type="button"
                                          onClick={() => {
                                            setStudentExamGrade(prev => {
                                              const next = { ...prev };
                                              if (next[st.id] === score) {
                                                delete next[st.id];
                                              } else {
                                                next[st.id] = score;
                                              }
                                              return next;
                                            });
                                          }}
                                          className={`h-7 w-7 min-h-7 min-w-7 rounded-md text-[11px] font-black flex items-center justify-center border transition-all cursor-pointer ${
                                            stExam === score
                                              ? 'bg-primary text-white border-primary shadow-2xs scale-105'
                                              : 'bg-surface-hover text-text-muted border-surface-border hover:bg-slate-200'
                                          }`}
                                        >
                                          {score}
                                        </button>
                                      ))}
                                    </div>
                                  </div>

                                  {/* Student-Specific Notes */}
                                  <div className="space-y-1">
                                    <span className="text-[10.5px] font-black text-text-main block">{t('auto_parent_student_notes_option')}</span>
                                    <input
                                      type="text"
                                      value={studentNotes[st.id] || ''}
                                      onChange={(e) => {
                                        setStudentNotes(prev => ({ ...prev, [st.id]: e.target.value }));
                                      }}
                                      className="w-full px-2.5 py-1.5 bg-surface-hover hover:bg-surface focus:bg-surface text-text-main border border-surface-border rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-primary/10 transition-all placeholder:text-text-muted/50"
                                      placeholder={t('auto_e_g_excellent_listening_skill')}
                                    />
                                  </div>
                                  <StudentSessionPerformanceSelector 
                                    performance={studentPerformance[st.id]}
                                    onChange={(perf) => setStudentPerformance(prev => ({ ...prev, [st.id]: perf }))}
                                    language='ar'
                                    student={st}
                                  />
                                </div>
                              ) : (
                                <div className="mt-2 py-1.5 px-2 bg-red-50/50 dark:bg-red-950/20 border border-red-100 dark:border-red-900/40 rounded-lg text-center animate-fade-in">
                                  <span className="text-[10px] font-black text-red-600 dark:text-red-400">
                                    {t('auto_absent_exempt_from_grades')}
                                  </span>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* PAYMENT COLLECTION & FINANCE RECORDING CARD */}
                    {shouldShowPaymentCollection && (
                    <div className="p-3 bg-surface-hover/80 dark:bg-slate-800/60 border border-surface-border rounded-xl space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <div className="p-1.5 rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                            <Wallet className="w-4 h-4" />
                          </div>
                          <div>
                            <h4 className="text-xs font-black text-text-main">
                              {activeLessonStudents.length > 1
                                ? _t('سداد رسوم طلاب المجموعة', 'Group Students Payment', 'Gruppenzahlungsstatus')
                                : _t('حالة السداد والرسوم المالية', 'Payment & Finance Status', 'Zahlungsstatus & Honorar')}
                            </h4>
                            <span className="text-[10.5px] text-text-main font-bold">
                              {activeLessonStudents.length > 1
                                ? _t(
                                    `مسدد: ${activeLessonStudents.filter(s => normTok22(studentPayments[s.id]?.status) === 'paid').length} من ${activeLessonStudents.length} طلاب`,
                                    `Paid: ${activeLessonStudents.filter(s => normTok22(studentPayments[s.id]?.status) === 'paid').length}/${activeLessonStudents.length} students`,
                                    `Bezahlt: ${activeLessonStudents.filter(s => normTok22(studentPayments[s.id]?.status) === 'paid').length}/${activeLessonStudents.length}`
                                  )
                                : `${_t('المبلغ المقدر:', 'Calculated Fee:', 'Berechneter Betrag:')} ${paymentAmountInput} ${profile.currency || 'EGP'}`}
                            </span>
                          </div>
                        </div>

                        {activeLessonStudents.length > 1 ? (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => handleTogglePaymentPaid(true)}
                              className="px-2 py-1 rounded-md text-[10px] font-bold bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800/50 hover:bg-emerald-100 transition-colors cursor-pointer"
                            >
                              {_t('الكل دفع ✓', 'All Paid', 'Alle bezahlt')}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleTogglePaymentPaid(false)}
                              className="px-2 py-1 rounded-md text-[10px] font-bold bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300 border border-amber-200 dark:border-amber-800/50 hover:bg-amber-100 transition-colors cursor-pointer"
                            >
                              {_t('الكل معلق ⏳', 'All Pending', 'Alle offen')}
                            </button>
                          </div>
                        ) : (
                          <span className={`text-[10.5px] font-black px-2 py-0.5 rounded-full ${
                            isLessonPaid 
                              ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/30' 
                              : 'bg-amber-500/15 text-amber-600 dark:text-amber-400 border border-amber-500/30'
                          }`}>
                            {isLessonPaid ? _t('تم الدفع في المالية ✓', 'Paid ✓', 'Bezahlt ✓') : _t('معلق (لم يسدد) ⏳', 'Pending ⏳', 'Ausstehend ⏳')}
                          </span>
                        )}
                      </div>

                      {/* If Multi-student Group Lesson: Show Per-Student Payment Controls */}
                      {activeLessonStudents.length > 1 ? (
                        <div className="space-y-1.5 pt-1">
                          {activeLessonStudents.map(st => {
                            const stFee = getCollectionFeeForStudent(st);
                            const isPaid = normTok22(studentPayments[st.id]?.status) === 'paid';
                            return (
                              <div
                                key={st.id}
                                className="flex items-center justify-between gap-2 p-2 bg-surface rounded-lg border border-surface-border"
                              >
                                <div className="min-w-0 flex-1">
                                  <div className="flex items-center gap-1.5">
                                    <span className="text-xs font-black text-text-main truncate">
                                      {st.name}
                                    </span>
                                    <span className={`text-[9.5px] font-bold px-1.5 py-0.2 rounded ${
                                      isPaid 
                                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400' 
                                        : 'bg-amber-500/15 text-amber-600 dark:text-amber-400'
                                    }`}>
                                      {isPaid ? _t('مسدد ✓', 'Paid', 'Bezahlt') : _t('معلق ⏳', 'Pending', 'Offen')}
                                    </span>
                                  </div>
                                  <span className="text-[10px] text-text-main font-bold font-mono">
                                    {stFee} {profile.currency || 'EGP'}
                                  </span>
                                </div>

                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    onClick={() => handleTogglePaymentPaid(true, st.id)}
                                    className={`px-2 py-1 rounded-md text-[10.5px] font-black transition-all cursor-pointer flex items-center gap-1 ${
                                      isPaid
                                        ? 'bg-emerald-600 text-white shadow-2xs'
                                        : 'bg-surface-hover text-text-muted hover:text-text-main border border-surface-border'
                                    }`}
                                  >
                                    <CheckCircle2 className="w-3 h-3" />
                                    <span>{_t('دفع ✓', 'Paid', 'Bezahlt')}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleTogglePaymentPaid(false, st.id)}
                                    className={`px-2 py-1 rounded-md text-[10.5px] font-black transition-all cursor-pointer flex items-center gap-1 ${
                                      !isPaid
                                        ? 'bg-amber-600 text-white shadow-2xs'
                                        : 'bg-surface-hover text-text-muted hover:text-text-main border border-surface-border'
                                    }`}
                                  >
                                    <Clock className="w-3 h-3" />
                                    <span>{_t('معلق ⏳', 'Pending', 'Offen')}</span>
                                  </button>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      ) : (
                        /* Single Student Lesson Controls */
                        <div className="grid grid-cols-2 gap-1.5 p-1 bg-surface rounded-lg border border-surface-border">
                          <button
                            type="button"
                            onClick={() => handleTogglePaymentPaid(true)}
                            className={`py-2 px-2 rounded-md text-xs font-black flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                              isLessonPaid
                                ? 'bg-emerald-600 text-white shadow-2xs scale-[1.02]'
                                : 'text-text-muted hover:bg-surface-hover hover:text-text-main'
                            }`}
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" />
                            <span>{_t('تم دفع الحصة (تسجيل بالمالية)', 'Mark as Paid (Finance)', 'Als bezahlt markieren')}</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => handleTogglePaymentPaid(false)}
                            className={`py-2 px-2 rounded-md text-xs font-black flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                              !isLessonPaid
                                ? 'bg-amber-600 text-white shadow-2xs scale-[1.02]'
                                : 'text-text-muted hover:bg-surface-hover hover:text-text-main'
                            }`}
                          >
                            <Clock className="w-3.5 h-3.5" />
                            <span>{_t('لم تسدد بعد (معلقة)', 'Pending (Not Paid)', 'Noch ausstehend')}</span>
                          </button>
                        </div>
                      )}

                      {/* Feedback Toast Notice — pass8 P3-2 live region */}
                      <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">{paymentToastMessage ?? ''}</div>
                      {paymentToastMessage && (
                        <div aria-hidden="true" className="py-1 px-2.5 bg-emerald-500/10 border border-emerald-500/20 text-emerald-600 dark:text-emerald-400 rounded-lg text-[11px] font-black text-center animate-in fade-in">
                          {paymentToastMessage}
                        </div>
                      )}

                      {/* When Paid: Options for Receiving Account & Amount */}
                      {isLessonPaid && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1.5 border-t border-surface-border/60 animate-in fade-in duration-200">
                          <div className="space-y-1">
                            <label htmlFor="fld-lessoncontrolmodal-3" className="text-[10.5px] font-bold text-text-main flex items-center gap-1">
                              <Landmark className="w-3 h-3 text-primary" />
                              <span>{_t('حساب الإيداع في المالية:', 'Receiving Account:', 'Konto für Einzahlung:')}</span>
                            </label>
                            <select id="fld-lessoncontrolmodal-3"
                              value={selectedReceivingAccountId}
                              onChange={(e) => {
                                setSelectedReceivingAccountId(e.target.value);
                                if (isLessonPaid) {
                                  // Re-sync with new account without creating a duplicate payment or income transaction
                                  const studentId = targetStudent?.id || selectedLesson.studentId || selectedLesson.id || 'quick_student';
                                  const studentName = targetStudent?.name || selectedLesson.studentName || selectedLesson.title;
                                  const groupId = targetGroup?.id || selectedLesson.groupId || '';
                                  const groupName = targetGroup?.name || selectedLesson.groupName || 'Gruppe';
                                  const existingPaymentRecord = payments.find(p =>
                                    !isGone22(p) &&
                                    normTok22(p.paymentType) !== 'advance_payment' &&
                                    normTok22(p.paymentType) !== 'exemption' &&
                                    normTok22(p.status) !== 'exempted' &&
                                    (p.studentId === studentId || !p.studentId) &&
                                    (p.lessonId === selectedLesson.id || (Array.isArray(p.lessonIds) && p.lessonIds.includes(selectedLesson.id)))
                                  );
                                  // P3: changing the receiving account is
                                  // not a new payment — move only the
                                  // account on the existing record + its
                                  // income tx. Re-running the payment
                                  // math inflated partially-paid cycle
                                  // records and wiped their other lessons.
                                  markCyclePaymentPaid({
                                    studentId,
                                    studentName,
                                    groupId,
                                    groupName,
                                    amountDue: paymentAmountInput,
                                    amountPaid: paymentAmountInput,
                                    lessonDates: [selectedLesson.date],
                                    lessonIds: [selectedLesson.id],
                                    existingPaymentRecordId: existingPaymentRecord?.id,
                                    accountId: e.target.value,
                                    accountChangeOnly: Boolean(existingPaymentRecord),
                                    notes: `سداد حصة: ${studentName} (${selectedLesson.date})`
                                  });
                                }
                              }}
                              className="w-full px-2.5 py-1.5 bg-surface border border-surface-border rounded-lg text-xs font-bold text-text-main focus:ring-1 focus:ring-primary focus:outline-none"
                            >
                              {financeAccounts.filter(a => !isGone22(a) && !(a.isActive === false || (a.isActive as any) === 0 || ['false','no','off','n','0'].includes(normTok22(a.isActive)))).map(acc => (
                                <option key={acc.id} value={acc.id}>
                                  {acc.name} ({acc.currentBalance.toLocaleString('en-US')} {acc.currency || 'EGP'})
                                </option>
                              ))}
                            </select>
                          </div>

                          <div className="space-y-1">
                            <label className="text-[10.5px] font-bold text-text-main flex items-center gap-1">
                              <DollarSign className="w-3 h-3 text-emerald-600" />
                              <span>{_t('المبلغ المحصل:', 'Amount Collected:', 'Eingenommener Betrag:')}</span>
                            </label>
                            <div className="flex items-center gap-1.5">
                              <input
                                type="number"
                                value={paymentAmountInput}
                                onChange={(e) => {
                                  const val = Math.max(0, Number(e.target.value) || 0);
                                  setPaymentAmountInput(val);
                                }}
                                className="flex-1 px-2.5 py-1.5 bg-surface border border-surface-border rounded-lg text-xs font-mono font-black text-text-main focus:ring-1 focus:ring-primary focus:outline-none"
                                placeholder="0"
                              />
                              <span className="text-xs font-bold text-text-main">{profile.currency || 'EGP'}</span>
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                    )}

                    {/* Validation Alerts */}
                    {!isReportFormValid && (
                      <div className="p-2.5 bg-amber-50 dark:bg-amber-950/20 border border-dashed border-amber-300 dark:border-amber-900/50 rounded-xl space-y-2 text-xs text-amber-800 dark:text-amber-300">
                        <div className="flex items-center gap-1 font-extrabold text-amber-950 dark:text-amber-200">
                          <AlertCircle className="w-3.5 h-3.5 text-amber-600 shrink-0" />
                          <span>{t('auto_please_complete_the_following')}</span>
                        </div>
                        <ul className="list-disc list-inside space-y-0.5 text-[10px] font-black pr-1">
                          {!lessonWhatWasTaught.trim() && <li>{t('auto_subject_taught_field')}</li>}
                          {!lessonNextHomework.trim() && !onlineHomeworkAssignmentId.trim() && <li>{t('auto_next_homework_field')}</li>}
                        </ul>
                      </div>
                    )}

                  </form>
                );
              })()}
            </>


        </div>
        {/* Pinned action footer (device fix 2026-12-18): OUTSIDE and below
            the scroll area, in normal flow (shrink-0), opaque theme surface,
            flush with the page bottom — its own bottom padding carries the
            safe-area inset (shell flushBottom, so no double inset). The old
            sticky bar sat inside a scroll container with safe-area bottom
            padding: it stuck raised by that padding, scrolling content
            peeked out in the transparent gap below it, and a gradient strip
            faded content through above it. In-flow, the scroll viewport
            simply ends at the footer's top border: nothing can show under
            or through the bar. Same pattern as the parent-report send
            footer. Buttons are type="button" with their own handlers, so
            living outside the <form> changes nothing; Enter in a field
            still submits the form. */}
        {showReportSection && (
          <div data-lesson-report-action-bar className="shrink-0 relative z-10 px-2.5 sm:px-3.5 pt-2.5 pb-[max(10px,env(safe-area-inset-bottom,10px))] bg-surface border-t border-surface-border shadow-[0_-4px_16px_rgba(0,0,0,0.08)]">
            <div className="flex items-center gap-2">
            {isEditingReport && (
              <button
                type="button"
                onClick={() => setIsEditingReport(false)}
                className="px-3 min-h-[56px] py-3.5 bg-surface-hover hover:bg-slate-200 dark:hover:bg-slate-800 text-text-main font-bold text-xs rounded-xl border border-surface-border transition-all cursor-pointer"
              >
                {_t('إلغاء التعديل', 'Cancel', 'Abbrechen')}
              </button>
            )}
            <button
              type="button"
              onClick={() => handleSaveReport()}
              className="flex-1 font-black text-sm min-h-[56px] py-3.5 rounded-xl shadow-2xs transition-all flex items-center justify-center gap-2 cursor-pointer bg-primary hover:bg-primary-hover active:scale-95 text-white"
            >
              <Check className="w-5 h-5 stroke-[3]" />
              <span>
                {isEditingReport
                  ? _t('حفظ التعديلات في التقرير (زر الصح)', 'Save Edits (Checkmark)', 'Änderungen speichern')
                  : (isReportFormValid
                    ? t('auto_end_session_save_report')
                    : _t('حفظ البيانات الحالية وإنهاء (زر الصح)', 'Save Current Data & Finish (Checkmark)', 'Daten speichern'))
                }
              </span>
            </button>
            </div>
          {/* v2: cancel stays only as a small quiet red text line under Save. */}
          {normTok22(selectedLesson.status) !== 'completed' && normTok22(selectedLesson.status) !== 'cancelled' && (
            <button
              type="button"
              onClick={() => setShowCancelPrompt(true)}
              className="w-full text-center text-[11px] font-bold text-red-600 dark:text-red-400 hover:text-red-700 dark:hover:text-red-300 min-h-[44px] py-1.5 cursor-pointer flex items-center justify-center gap-1 transition-colors"
            >
              <Ban className="w-3 h-3" />
              <span>{t('auto_cancel_session')}</span>
            </button>
          )}

    {/* CANCELLATION PROMPT BOX */}
      {showCancelPrompt && (
        <div className="mt-2.5 p-3 bg-red-50 dark:bg-red-950/20 border border-red-200 dark:border-red-900/50 rounded-xl space-y-2 animate-fade-in">
          <div className="flex items-center justify-between">
            <span className="text-xs font-black uppercase text-red-600 dark:text-red-400 flex items-center gap-1">
              <AlertCircle className="w-3.5 h-3.5" />
              <span>{t('auto_confirm_lesson_cancellation')}</span>
            </span>
            <button
              type="button"
              onClick={() => setShowCancelPrompt(false)}
              aria-label={_t('إغلاق', 'Close', 'Schließen')}
              className="text-red-600/70 hover:text-red-600 dark:text-red-400/70 dark:hover:text-red-400 min-w-[44px] min-h-[44px] -my-2 flex items-center justify-center cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          <p className="text-[11px] text-red-800 dark:text-red-300">
            {t('auto_are_you_sure_you_want_to_cance')}
          </p>

          <textarea
            rows={2}
            value={cancelReasonNote}
            onChange={(e) => setCancelReasonNote(e.target.value)}
            placeholder={t('auto_enter_cancellation_reason_opt')}
            className="w-full p-2 bg-white dark:bg-slate-900 border border-red-200 dark:border-red-900/50 rounded-lg text-xs text-text-main placeholder:text-text-muted focus:outline-none focus:ring-2 focus:ring-red-500/20"
          />

          <div className="flex items-center justify-end gap-1.5">
            <button
              type="button"
              onClick={() => setShowCancelPrompt(false)}
              className="px-4 min-h-[44px] bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-300 font-bold text-xs rounded-lg border border-slate-200 dark:border-slate-700 cursor-pointer"
            >
              {t('auto_back')}
            </button>
            <button
              type="button"
              onClick={() => {
                setIsTimerRunning(false);
                endActiveLessonTimer();
                storage.removeItem(`dl_draft_report_${selectedLesson.id}`);
                cancelLesson(selectedLesson.id, cancelReasonNote);
                setShowCancelPrompt(false);
              }}
              className="px-4 min-h-[44px] bg-red-600 hover:bg-red-700 active:scale-95 text-white font-black text-xs rounded-lg shadow-2xs cursor-pointer flex items-center gap-1 transition-all"
            >
              <XCircle className="w-3.5 h-3.5" />
              <span>{t('auto_yes_cancel_lesson')}</span>
            </button>
          </div>
        </div>
      )}
          </div>
        )}
      </div>

      {/* Unified Parent Report Modal overlay */}
      {showArabicParentReportModal && (
        <ArabicParentReportModal
          lesson={{
            ...selectedLesson,
            recordingLink: lessonRecordingLink.trim() || selectedLesson.recordingLink,
            recordingLink2: lessonRecordingLink2.trim() || selectedLesson.recordingLink2,
            sessionNumber: currentSessionNumber || selectedLesson.sessionNumber || 1,
            totalSessionsInPackage: cycleTotalSessions || selectedLesson.totalSessionsInPackage || 4,
            report: {
              ...(selectedLesson.report || {}),
              attendanceStatus: (activeLessonStudents.length === 1 && (normTok22(studentAttendance[activeLessonStudents[0].id]) === 'absent' || (isQuick && normTok22(studentAttendance[targetStudent?.id || selectedLesson.studentId || selectedLesson.id || 'quick_student']) === 'absent'))) 
                ? 'absent' 
                : ((normTok22(selectedLesson.report?.attendanceStatus) || normTok22(attendance) || 'present') as AttendanceStatus),
              studentAttendance: Object.keys(studentAttendance).length > 0 ? studentAttendance : (selectedLesson.report?.studentAttendance || {}),
              studentHomeworkDone: (showReportForm || isEditingReport) ? studentHomeworkDone : (selectedLesson.report?.studentHomeworkDone || studentHomeworkDone),
              studentDictationGrade: (showReportForm || isEditingReport) ? studentDictationGrade : (selectedLesson.report?.studentDictationGrade || studentDictationGrade),
              studentExamGrade: (showReportForm || isEditingReport) ? studentExamGrade : (selectedLesson.report?.studentExamGrade || studentExamGrade),
              studentNotes: (showReportForm || isEditingReport) ? studentNotes : (selectedLesson.report?.studentNotes || studentNotes),
              homeworkStatus,
              homeworkTitle: lessonNextHomework || homeworkTitle,
              homeworkDescription: lessonNextHomework || homeworkDescription,
              onlineHomeworkAssignmentId: (showReportForm || isEditingReport) ? (onlineHomeworkAssignmentId.trim() || undefined) : selectedLesson.report?.onlineHomeworkAssignmentId,
              onlineHomeworkShortId: (showReportForm || isEditingReport) ? (onlineHomeworkShortId.trim() || undefined) : selectedLesson.report?.onlineHomeworkShortId,
              onlineHomeworkTitle: (showReportForm || isEditingReport) ? (onlineHomeworkTitle.trim() || undefined) : selectedLesson.report?.onlineHomeworkTitle,
              teacherNotes: lessonWhatWasTaught || teacherNotes,
              // X-P1-2: never fall back to teacherNotes here — a teacher who
              // cleared the explanation field must not have private notes
              // silently refilled and sent to the parent as "what was explained".
              arabicTopicsExplained: lessonWhatWasTaught,
              arabicHomeworkRequired: lessonNextHomework || homeworkDescription,
              // X-P2-15: an explicitly cleared field must not be re-filled
              // with the auto-detected value in the parent-report modal.
              arabicPreviousHomework: resolveSavedPreviousHomework(lessonPreviousHomework, detectedPreviousHomework, previousHomeworkCleared),
              previousHomeworkDescription: resolveSavedPreviousHomework(lessonPreviousHomework, detectedPreviousHomework, previousHomeworkCleared),
              recordingLink: lessonRecordingLink.trim() || selectedLesson.report?.recordingLink,
              recordingLink2: lessonRecordingLink2.trim() || selectedLesson.report?.recordingLink2,
              paymentStatus,
              amountPaid: Number(amountPaid),
            }
          }}
          student={targetStudent || (isQuick ? quickStudentSynthetic : undefined)}
          profile={profile}
          onClose={() => setShowArabicParentReportModal(false)}
          onBackToReport={() => {
            setShowArabicParentReportModal(false);
            setIsEditingReport(true);
          }}
          onSaveReport={(arabicReportText, extraFields) => {
            if (extraFields?.recordingLink !== undefined) {
              setLessonRecordingLink(extraFields.recordingLink);
            }
            if (extraFields?.recordingLink2 !== undefined) {
              setLessonRecordingLink2(extraFields.recordingLink2);
            }
            if (extraFields?.arabicPreviousHomework !== undefined) {
              setLessonPreviousHomework(extraFields.arabicPreviousHomework);
              // X-P2-15: a value edited (or cleared) in the parent-report
              // modal replaces the lesson-form field.
              setPreviousHomeworkCleared(!extraFields.arabicPreviousHomework.trim());
            } else if (extraFields && (lessonPreviousHomework || detectedPreviousHomework || '').trim()) {
              // X-P2-15: the parent-report modal passes arabicPreviousHomework
              // as undefined only when its field is empty — an untouched
              // non-empty value is passed through. So undefined here means
              // the teacher cleared it in that modal: keep it cleared in
              // this form too instead of resurrecting the detected fill.
              setPreviousHomeworkCleared(true);
              setLessonPreviousHomework('');
            }
            saveLessonReport(selectedLesson.id, {
              ...(selectedLesson.report || {}),
              onlineHomeworkAssignmentId: (showReportForm || isEditingReport) ? (onlineHomeworkAssignmentId.trim() || undefined) : selectedLesson.report?.onlineHomeworkAssignmentId,
              onlineHomeworkShortId: (showReportForm || isEditingReport) ? (onlineHomeworkShortId.trim() || undefined) : selectedLesson.report?.onlineHomeworkShortId,
              onlineHomeworkTitle: (showReportForm || isEditingReport) ? (onlineHomeworkTitle.trim() || undefined) : selectedLesson.report?.onlineHomeworkTitle,
              recordingLink: extraFields?.recordingLink !== undefined ? extraFields.recordingLink : (lessonRecordingLink.trim() || undefined),
              recordingLink2: extraFields?.recordingLink2 !== undefined ? extraFields.recordingLink2 : (lessonRecordingLink2.trim() || undefined),
              arabicFullGeneratedReport: arabicReportText,
              // X-P2-15: an explicitly cleared field saves empty — no
              // fallback to the auto-detected value.
              arabicPreviousHomework: extraFields?.arabicPreviousHomework !== undefined ? extraFields.arabicPreviousHomework : resolveSavedPreviousHomework(lessonPreviousHomework, detectedPreviousHomework, previousHomeworkCleared),
              previousHomeworkDescription: extraFields?.previousHomeworkDescription !== undefined ? extraFields.previousHomeworkDescription : resolveSavedPreviousHomework(lessonPreviousHomework, detectedPreviousHomework, previousHomeworkCleared),
              ...(extraFields || {})
            });
            updateLesson(selectedLesson.id, {
              recordingLink: extraFields?.recordingLink !== undefined ? extraFields.recordingLink : (lessonRecordingLink.trim() || undefined),
              recordingLink2: extraFields?.recordingLink2 !== undefined ? extraFields.recordingLink2 : (lessonRecordingLink2.trim() || undefined)
            });
          }}
        />
      )}

      {/* Full Online Homework Creation Overlay (returns directly to this open report with all inputs preserved) */}
      {showOnlineHomeworkModal && (
        <LernstudioHomeworkModal
          isOpen={showOnlineHomeworkModal}
          onClose={() => setShowOnlineHomeworkModal(false)}
          sets={lernstudioSets}
          initialTab="create"
          initialAudienceMode={targetGroup ? 'group' : 'open'}
          initialGroupId={targetGroup?.id}
          initialTitle={
            lessonWhatWasTaught.trim()
              ? `${targetGroup?.name || selectedLesson.studentName || selectedLesson.title} — ${lessonWhatWasTaught.trim().slice(0, 40)}`
              : `${targetGroup?.name || selectedLesson.studentName || selectedLesson.title}`
          }
          autoCloseOnCreate={true}
          onAssignmentConfirmed={(assignment) => {
            setOnlineHomeworkAssignmentId(assignment.id);
            setOnlineHomeworkShortId(assignment.shortId || '');
            setOnlineHomeworkTitle(assignment.title || '');
            setShowReportForm(true);
            setShowOnlineHomeworkModal(false);
          }}
        />
      )}

      {/* Lesson Reminder Modal overlay */}
      {showLessonReminderModal && (
        <LessonReminderModal
          lesson={selectedLesson}
          group={targetGroup}
          recipientPhone={recipientPhone}
          onClose={() => setShowLessonReminderModal(false)}
        />
      )}

      {/* Homework Follow-Up Modal */}
      {showFollowUpModal && pendingFollowUps.length > 0 && (
        <HomeworkFollowUpModal
          pendingFollowUps={pendingFollowUps}
          initialGroupId={selectedLesson?.groupId}
          onClose={() => setShowFollowUpModal(false)}
        />
      )}

      {/* Group Profile Modal overlay */}
      {showGroupProfile && targetGroup && (
        <React.Suspense fallback={null}>
        <GroupProfileModal
          group={targetGroup}
          onClose={() => setShowGroupProfile(false)}
        />
        </React.Suspense>
      )}

      {/* Group WhatsApp & Parents Contacts Modal */}
      {showGroupWhatsAppModal && targetGroup && (
        <div 
          className="fixed inset-0 z-[100] flex items-center justify-center p-3 bg-black/60 backdrop-blur-xs animate-in fade-in"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowGroupWhatsAppModal(false);
          }}
        >
          <div className="bg-surface border border-surface-border rounded-2xl w-full max-w-md shadow-2xl overflow-hidden flex flex-col max-h-[85vh]">
            {/* Header */}
            <div className="p-3.5 border-b border-surface-border flex items-center justify-between bg-surface-hover/50">
              <div className="flex items-center gap-2">
                <div className="p-2 rounded-xl bg-primary-soft text-primary">
                  <MessageCircle className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-black text-text-main flex items-center gap-1.5">
                    <span>{_t('تواصل واتساب المجموعة', 'Group WhatsApp Communication', 'WhatsApp-Gruppenkommunikation')}</span>
                  </h3>
                  <p className="text-[11px] text-text-muted font-bold truncate max-w-[220px]">
                    {targetGroup.name}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setShowGroupWhatsAppModal(false)}
                className="p-1.5 text-text-muted hover:text-text-main rounded-lg hover:bg-surface-hover cursor-pointer transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-3.5 space-y-4 overflow-y-auto">
              {/* Section 1: WhatsApp Group Link */}
              <div className="p-3 rounded-xl bg-primary-soft/40 border border-primary-border/40 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-text-main flex items-center gap-1.5">
                    <Users className="w-3.5 h-3.5 text-primary" />
                    {_t('رابط جروب الواتساب الرسمي', 'Official WhatsApp Group Link', 'Offizieller WhatsApp-Gruppenlink')}
                  </span>
                  {targetGroup.whatsAppGroupLink && (
                    <span className="text-[10px] font-bold text-text-muted">
                      • {_t('مسجل', 'Registered', 'Hinterlegt')}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <input inputMode="tel" autoComplete="tel"
                    type="text"
                    value={groupWhatsAppLinkInput}
                    onChange={(e) => setGroupWhatsAppLinkInput(e.target.value)}
                    placeholder="https://chat.whatsapp.com/..."
                    className="flex-1 bg-surface border border-surface-border rounded-lg px-2.5 py-1.5 text-xs text-text-main focus:outline-none focus:ring-1 focus:ring-primary font-sans"
                    dir="ltr"
                  />
                  <button
                    type="button"
                    onClick={handleSaveAndOpenGroupWhatsApp}
                    className="px-3 py-1.5 bg-primary hover:bg-primary-hover active:scale-95 text-white font-bold text-xs rounded-lg transition-all flex items-center gap-1 shrink-0 cursor-pointer shadow-2xs"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>{_t('حفظ وفتح', 'Save & Open', 'Speichern & Öffnen')}</span>
                  </button>
                </div>
                <p className="text-[10px] text-text-muted">
                  {_t('يتم حفظ الرابط تلقائياً لفتحه بنقرة واحدة لاحقاً', 'Link is saved in group settings to open in 1-click', 'Wird für 1-Klick-Zugriff gespeichert')}
                </p>
              </div>

              {/* Section 2: Individual Parent WhatsApp & Phone Contacts */}
              <div className="space-y-2">
                <h4 className="text-xs font-black text-text-main flex items-center gap-1.5">
                  <Phone className="w-3.5 h-3.5 text-primary" />
                  {_t('أولياء أمور طلاب المجموعة', 'Group Students Parents', 'Eltern der Gruppenmitglieder')}
                  <span className="text-[10px] text-text-muted font-normal">({activeLessonStudents.length})</span>
                </h4>

                {activeLessonStudents.length === 0 ? (
                  <p className="text-xs text-text-muted text-center py-4">
                    {_t('لا يوجد طلاب مسجلين في هذه المجموعة حالياً', 'No students registered in this group yet', 'Keine Schüler in dieser Gruppe')}
                  </p>
                ) : (
                  <div className="space-y-1.5 max-h-56 overflow-y-auto pr-1">
                    {activeLessonStudents.map(st => {
                      const resolved = resolveStudentWhatsAppContact(st);
                      const parentPhone = st.parentPhone || '';
                      const studentPhone = st.studentPhone || st.phone || '';

                      return (
                        <div
                          key={st.id}
                          className="p-2.5 rounded-xl border border-surface-border bg-surface hover:bg-surface-hover/50 transition-colors flex items-center justify-between gap-2"
                        >
                          <div className="min-w-0 flex-1">
                            <div className="font-bold text-xs text-text-main truncate">
                              {st.name}
                            </div>
                            <div className="text-[10px] text-text-muted truncate">
                              {st.parentName ? `${st.parentName} • ` : ''}
                              {parentPhone || studentPhone || _t('بدون هاتف', 'No phone', 'Kein Telefon')}
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            {(parentPhone || resolved.hasContact) && (
                              <a
                                href={buildWhatsAppUrl(resolved.contact || parentPhone)}
                                target={whatsAppLinkTarget(buildWhatsAppUrl(resolved.contact || parentPhone))}
                                rel="noreferrer"
                                className="p-1.5 rounded-lg bg-primary-soft text-primary hover:bg-primary/20 transition-colors cursor-pointer"
                                title={_t('إرسال واتساب لولي الأمر', 'WhatsApp Parent', 'WhatsApp Eltern')}
                              >
                                <MessageCircle className="w-4 h-4" />
                              </a>
                            )}

                            {parentPhone && (
                              <a
                                href={`tel:${parentPhone.replace(/[^0-9+]/g, '')}`}
                                className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-1.5 rounded-lg bg-primary/10 text-primary hover:bg-primary/20 transition-colors cursor-pointer"
                                title={_t('اتصال بولي الأمر', 'Call Parent', 'Anruf Eltern')}
                              >
                                <Phone className="w-4 h-4" />
                              </a>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Idea 6 — one-tap certificate suggestion when a cycle completes.
          Shown after saving the last lesson of a cycle, above the send
          screen (z-70); one button per student of the lesson. */}
      {certificateSuggestion && certificateSuggestion.length > 0 && !certificateStudent && (
        <div className="fixed bottom-[max(1rem,env(safe-area-inset-bottom,0px))] inset-x-4 sm:inset-x-auto sm:right-4 z-[70] bg-white dark:bg-slate-900 border-2 border-primary rounded-2xl shadow-2xl p-3 space-y-2 sm:max-w-md">
          <div className="flex items-start gap-2">
            <Award className="w-5 h-5 text-primary shrink-0 mt-2" />
            <p className="text-xs font-black text-text-main flex-1 pt-2">
              {_t('🎓 اكتملت الدورة! أنشئ شهادة للطالب بنقرة واحدة؟', '🎓 Cycle complete! Create a certificate for the student in one tap?', '🎓 Kurs abgeschlossen! Zertifikat mit einem Klick erstellen?')}
            </p>
            <button
              type="button"
              onClick={() => setCertificateSuggestion(null)}
              aria-label={_t('إغلاق', 'Close', 'Schließen')}
              className="min-h-11 min-w-11 rounded-lg bg-surface-hover hover:bg-slate-200 dark:hover:bg-slate-800 flex items-center justify-center cursor-pointer shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {certificateSuggestion.map(s => (
              <button
                key={s.studentId}
                type="button"
                onClick={() => setCertificateStudent(s)}
                className="min-h-11 px-3 rounded-lg bg-primary text-white text-xs font-black cursor-pointer"
              >
                🎓 {_t('شهادة لـ', 'Certificate for', 'Zertifikat für')} {s.studentName}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setCertificateSuggestion(null)}
              className="min-h-11 px-3 rounded-lg bg-surface-hover text-text-main text-xs font-bold cursor-pointer"
            >
              {_t('لاحقاً', 'Later', 'Später')}
            </button>
          </div>
        </div>
      )}

      {/* Idea 6 — the one-tap certificate modal for the chosen student. */}
      {certificateStudent && (
        <React.Suspense fallback={null}>
          <CreateCertificateModal
            initialStudentId={certificateStudent.studentId}
            prefill={certificateStudent.prefill}
            onClose={() => setCertificateStudent(null)}
          />
        </React.Suspense>
      )}
    </DrillInPageShell>
  );
};
