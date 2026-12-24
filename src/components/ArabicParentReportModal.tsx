import { App as CapacitorApp } from '@capacitor/app';
import { Toast } from '@capacitor/toast';
import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { DrillInPageShell } from '../shared/components/DrillInPageShell';
import { useLocalToast } from '../shared/useLocalToast';
import { escapeBelongsToOverlayOverPage } from '../shared/backNavigation';
import { Lesson, Student, TeacherProfile, LessonReport } from '../types';
import { useApp } from '../context/AppContext';
import { buildWhatsAppUrl, openWhatsAppUrl, buildWhatsAppGroupUrl, resolveStudentWhatsAppContact, isWhatsAppUsername, cleanWhatsAppUsername, formatContactDisplay } from '../utils/phoneUtils';
import { getTeacherArabicName } from '../utils/teacherUtils';
import { formatTimeDisplay, parseLocalDate, getLocalDateStr, formatLocalTimeCompact, normalizeDateToISO } from '../utils/timeUtils';
import { isLikelyFemaleStudent, getStudentRoleLabel, getArabicAttendanceString } from '../utils/genderUtils';
import { calculateSequentialSessionNumber, resolveLessonCycleNumber, getLessonSessionNumber, resolveTaughtTodayTopic, resolveStudentReportAttendance, resolveReportHomework, resolvePreviousHomeworkStatusText, stripAbsentStudentGradesFromReport, normalizeTime } from '../utils/lessonUtils';
import { getTimeBasedGreeting, getCairoHour } from '../utils/greetingUtils';
import { isStudentMatchingLessonWeek } from '../utils/scheduleUtils';
import { 
  X, Copy, Check, Clock, Send, Sparkles, User, MessageSquare, Users, AtSign, Video, ExternalLink, Plus, RefreshCw, ClipboardCheck, BookOpen, Flame, ArrowRight, AlertCircle, Award, Loader2
} from 'lucide-react';
// Hang hunt team 5 (2026-12-24): GroupProfileModal is tap-opened only; lazy so
// it is not parsed on first entry/open of this surface.
const GroupProfileModal = React.lazy(() =>
  import('./GroupProfileModal').then(m => ({ default: m.GroupProfileModal })));
import { ReportLanguageToggle } from './ReportLanguageToggle';
import { WhatsAppDispatchQueueModal } from './WhatsAppDispatchQueueModal';
import { recordStudentReportDispatched, isStudentReportDispatched } from '../utils/whatsappQueueUtils';
import { saveToPhoneSubfolderAndRegister } from '../services/downloadedFilesService';
import { accompanyReportSend, groupReportSendPlan, resolveGroupInviteLink, shareLessonReportCard } from '../utils/reportCardShare';
import { useSyncedHomeworkData } from '../hooks/useSyncedHomeworkData';
import { insertParentPortalLinkLineAtStudentData, getLocalParentPortalToken, createParentPortalToken, isParentPortalPartialError, PARENT_PORTAL_TOKEN_MAP_KEY, refreshLocalParentPortalTokensFromFirestore } from '../shared/parentPortalService';
import { requestPortalRepublish } from '../shared/portalPublishEvents';
import { buildParentPortalLink, buildTokensByStudentMap, type ParentPortalTokenDoc } from '../shared/parentPortalToken';
import { getVercelPublicDomain } from '../shared/firebaseCloudSync';
import { useParentPortalTokens } from '../hooks/useParentPortalTokens';
import {
  findLatestEligiblePreviousLesson,
  formatStudentPersonalPreviousHwLines,
  resolveLinkedOnlineHomeworkForLesson,
  resolveStudentPersonalOnlineHomeworkResult
} from '../utils/lessonHomeworkLinkUtils';
import {
  isGrainRecordingUrl,
  normalizeZoomMeetingUrl,
  classifyGrainRecordingShareAccess,
  getLessonRecordingShareClassification,
  sortLessonsNewestFirst,
  buildMultiLessonParentReportData
} from '../services/grainService';
import {
  loadRecordingMirrors,
  resolveMirrorPrimaryProvider,
  resolveRecordingUrlWithMirror,
  resolveYoutubePlaylistUrl,
  formatReportChannelLinks,
  type RecordingMirror
} from '../shared/recordingMirrors';
import { loadMirrorProvider } from '../shared/mirrorSettings';
import { loadTelegramInviteLinks, type TelegramInviteLinks } from '../shared/telegramChannelLink';
import { createPendingPersistQueue, getMissingGradesGapsForReport, stableStringify, type ReportGradesGap } from '../utils/gradesNudge';
import { pickRecordingLinkFromMessageText } from '../utils/recordingLinkUtils';
import { buildOneTapCertificatePrefill } from '../utils/certificatePrefill';
// Hang hunt team 5 (2026-12-24): certificate modals are lazy — a
// static import dragged CreateCertificateModal/CertificatePreviewModal
// + certificateExportUtils into this surface's first-open parse.
const CreateCertificateModal = React.lazy(() =>
  import('./certificates/CreateCertificateModal').then(m => ({ default: m.CreateCertificateModal })));
import type { OneTapCertificatePrefill } from '../utils/certificatePrefill';
// Hang hunt team 5 (2026-12-24): shareCertificate dynamic-imported
// at its two call sites; static import dragged certificate export
// (jspdf/html2canvas chain) into LessonControl first-open parse.
import { inAppConfirm } from '../shared/inAppDialog';
import { countStudentAttendanceForCertificate, pickLatestStudentCertificate } from '../utils/certificateUtils';

// Review23 round21: variant stored tokens / flag spellings / boolean
// money must read as canonical (boolean is not 1 EGP).
const TOK35: Record<string, string> = { 'تم_استلام_الكاش': 'paid', 'money_is_in': 'paid', 'transfer_arrived': 'paid', 'geld_überwiesen': 'paid', 'قبضت_الفلوس': 'paid', 'bill_still_open': 'not_paid', 'ما_دفعوش_لسه': 'not_paid', 'payment_overdue': 'not_paid', 'دفعت_عشره_في_الميه': 'partial', 'دفعت_عشرة_في_المية': 'partial', 'ten_percent_paid': 'partial', 'zehn_prozent_bezahlt': 'partial', 'دفعت_حته_صغيره': 'partial', 'دفعت_حتة_صغيرة': 'partial', 'جزء_صغير_اتدفع': 'partial', 'كانت_حاضره_في_الحصه': 'present', 'كانت_حاضرة_في_الحصة': 'present', 'attended_the_session': 'present', 'حضرت_من_أول_الحصه': 'present', 'حضرت_من_اول_الحصه': 'present', 'ما_حضرتش_السيشن': 'absent', 'حصه_ويبكس': 'online', 'حصة_ويبكس': 'online', 'webex_lesson': 'online', 'per_webex': 'online', 'facebook_live_lesson': 'online', 'حصه_في_المدرسه': 'offline', 'حصة_في_المدرسة': 'offline', 'in_der_schule': 'offline', 'at_school_lesson': 'offline', 'الحصه_اتلغت_من_عندي': 'cancelled', 'الحصة_اتلغت_من_عندي': 'cancelled', 'lesson_got_cancelled': 'cancelled', 'stunde_wurde_abgesagt': 'cancelled', 'الدرس_اتكنسل': 'cancelled', 'الحصه_دي_هديه': 'exempted', 'الحصة_دي_هدية': 'exempted', 'بدون_مقابل_مادي': 'exempted', 'ohne_bezahlung': 'exempted', 'دروس_خصوصيه': 'income', 'دروس_خصوصية': 'income', 'private_lessons_income': 'income', 'nachhilfeeinnahmen': 'income', 'مصاريف_سفر': 'expense', 'travel_expenses': 'expense', 'reisekosten': 'expense', 'مصاريف_علاج': 'expense', 'كل_سبعتاشر_يوم': 'every_17_days', 'every_seventeen_days': 'every_17_days', 'alle_siebzehn_tage': 'every_17_days', 'كل_سبعتاشر_شهر': 'every_17_months', 'every_seventeen_months': 'every_17_months', 'alle_siebzehn_monate': 'every_17_months', 'كل_تمنتاشر_يوم': 'every_18_days', 'every_eighteen_days': 'every_18_days', 'alle_achtzehn_tage': 'every_18_days', 'كل_سبعين_يوم': 'every_70_days', 'every_seventy_days': 'every_70_days', 'alle_siebzig_tage': 'every_70_days', /* R57 lessons */ 'money_arrived': 'paid', 'payment_went_through': 'paid', 'تمت_عملية_الدفع': 'paid', 'تمت_عمليه_الدفع': 'paid', 'transfer_completed': 'paid', 'التحويل_تم': 'paid', 'استلمت_كاش': 'paid', 'geld_ist_da': 'paid', 'الفلوس_جت': 'paid', 'payment_still_outstanding': 'not_paid', 'لسه_ما_دفعوش': 'not_paid', 'awaiting_transfer': 'not_paid', 'invoice_unpaid': 'not_paid', 'الفاتورة_غير_مدفوعة': 'not_paid', 'الفاتوره_غير_مدفوعه': 'not_paid', 'no_payment_yet': 'not_paid', 'لسه_مفيش_دفع': 'not_paid', 'paid_a_fifth': 'partial', 'دفعت_الخمس': 'partial', 'twenty_percent_paid': 'partial', 'zwanzig_prozent_bezahlt': 'partial', 'دفعت_حتة_منها': 'partial', 'دفعت_حته_منها': 'partial', 'دفع_جزئي_من_المبلغ': 'partial', 'was_in_the_session': 'present', 'كانت_في_السيشن': 'present', 'حضرت_السيشن': 'present', 'joined_the_session': 'present', 'war_in_der_stunde': 'present', 'دخلت_الحصة': 'present', 'دخلت_الحصه': 'present', 'ما_ظهرتش': 'absent', 'غابت_عن_السيشن': 'absent', 'ما_دخلتش_الحصة': 'absent', 'ما_دخلتش_الحصه': 'absent', 'signal_lesson': 'online', 'حصة_سيجنال': 'online', 'حصه_سيجنال': 'online', 'per_signal': 'online', 'حصة_سكايب': 'online', 'حصه_سكايب': 'online', 'per_skype': 'online', 'حصة_أونلاين_على_زووم': 'online', 'حصه_أونلاين_علي_زووم': 'online', 'حصه_اونلاين_علي_زووم': 'online', 'حصة_في_السنتر': 'offline', 'حصه_في_السنتر': 'offline', 'vor_ort_stunde': 'offline', 'حضوري_في_السنتر': 'offline', 'im_zentrum': 'offline', 'حصة_في_المركز': 'offline', 'حصه_في_المركز': 'offline', 'الدرس_اتلغى_النهاردة': 'cancelled', 'الدرس_اتلغي_النهارده': 'cancelled', 'session_was_cancelled': 'cancelled', 'اتكنسلت_الحصة': 'cancelled', 'اتكنسلت_الحصه': 'cancelled', 'unterricht_fällt_aus': 'cancelled', 'no_charge_for_this_lesson': 'exempted', 'الحصة_دي_من_غير_حساب': 'exempted', 'الحصه_دي_من_غير_حساب': 'exempted', 'without_payment': 'exempted', 'بدون_دفع': 'exempted', 'gratis_stunde': 'exempted', 'كل_أربعتاشر_يوم': 'every_14_days', 'كل_اربعتاشر_يوم': 'every_14_days', 'every_fourteen_days': 'every_14_days', 'alle_vierzehn_tage': 'every_14_days', 'كل_أربعتاشر_شهر': 'every_14_months', 'كل_اربعتاشر_شهر': 'every_14_months', 'every_fourteen_months': 'every_14_months', 'alle_vierzehn_monate': 'every_14_months', 'كل_ستاشر_يوم': 'every_16_days', 'every_sixteen_days': 'every_16_days', 'alle_sechzehn_tage': 'every_16_days', 'كل_ستين_يوم': 'every_60_days', 'every_sixty_days': 'every_60_days', 'alle_sechzig_tage': 'every_60_days', 'بيع_مذكرات': 'income', 'notes_sales': 'income', 'skriptverkauf': 'income', 'side_income': 'income', 'دخل_جانبي': 'income', 'صيانة_لابتوب': 'expense', 'صيانه_لابتوب': 'expense', 'laptop_repair': 'expense', 'laptopreparatur': 'expense', 'مصاريف_أكل': 'expense', 'مصاريف_اكل': 'expense', /* R56 lessons */ 'amount_received_in_full': 'paid', 'تم_استلام_المبلغ_كاملا': 'paid', 'received_the_money': 'paid', 'وصلني_المبلغ': 'paid', 'payment_confirmed': 'paid', 'تم_تأكيد_الدفع': 'paid', 'zahlung_bestätigt': 'paid', 'payment_not_yet_received': 'not_paid', 'لسه_الفلوس_ما_وصلتش': 'not_paid', 'still_waiting_for_payment': 'not_paid', 'مستني_الدفع': 'not_paid', 'amount_still_pending': 'not_paid', 'المبلغ_لسه_معلق': 'not_paid', 'paid_a_third': 'partial', 'دفعت_التلت': 'partial', 'paid_one_third': 'partial', 'fifty_percent_paid': 'partial', 'fünfzig_prozent_bezahlt': 'partial', 'دفعت_شوية_منها': 'partial', 'دفعت_شويه_منها': 'partial', 'paid_a_little_of_it': 'partial', 'showed_up_for_class': 'present', 'حضرت_الحصة_كلها': 'present', 'حضرت_الحصه_كلها': 'present', 'كانت_موجودة_في_الحصة': 'present', 'كانت_موجوده_في_الحصه': 'present', 'attended_fully': 'present', 'غابت_عن_الحصة': 'absent', 'غابت_عن_الحصه': 'absent', 'war_abwesend': 'absent', 'ما_جتش_الحصة': 'absent', 'ما_جتش_الحصه': 'absent', 'skipped_the_lesson': 'absent', 'telegram_lesson': 'online', 'حصة_تيليجرام': 'online', 'حصه_تيليجرام': 'online', 'per_telegram': 'online', 'teams_lesson': 'online', 'حصة_تيمز': 'online', 'حصه_تيمز': 'online', 'google_meet_lesson': 'online', 'حصة_وجها_لوجه': 'offline', 'حصه_وجها_لوجه': 'offline', 'vor_ort_unterricht': 'offline', 'lesson_dropped': 'cancelled', 'اتلغت_حصة_النهاردة': 'cancelled', 'اتلغت_حصه_النهارده': 'cancelled', 'unterricht_abgesagt': 'cancelled', 'الحصة_اتكنسلت': 'cancelled', 'الحصه_اتكنسلت': 'cancelled', 'من_غير_مقابل': 'exempted', 'بدون_رسوم': 'exempted', 'مجانا_بالكامل': 'exempted', 'كل_تلاتاشر_يوم': 'every_13_days', 'every_thirteen_days': 'every_13_days', 'alle_dreizehn_tage': 'every_13_days', 'كل_تلاتاشر_شهر': 'every_13_months', 'every_thirteen_months': 'every_13_months', 'alle_dreizehn_monate': 'every_13_months', 'كل_خمستاشر_يوم': 'every_15_days', 'every_fifteen_days': 'every_15_days', 'alle_fünfzehn_tage': 'every_15_days', 'كل_خمسين_يوم': 'every_50_days', 'every_fifty_days': 'every_50_days', 'alle_fünfzig_tage': 'every_50_days', 'extra_income': 'income', 'بيع_كتب': 'income', 'book_sales': 'income', 'buchverkauf': 'income', 'household_expenses': 'expense', 'haushaltskosten': 'expense', 'تصليح_موبايل': 'expense', 'phone_repair': 'expense', 'handyreparatur': 'expense', /* R55 lessons */ 'zahlung_erledigt': 'paid', 'دفعته_خلاص': 'paid', 'paid_successfully': 'paid', 'erfolgreich_bezahlt': 'paid', 'betrag_eingezahlt': 'paid', 'cash_deposited': 'paid', 'أودعت_المبلغ': 'paid', 'اودعت_المبلغ': 'paid', 'balance_still_due': 'not_paid', 'عليها_مبلغ_لسه': 'not_paid', 'outstanding_balance': 'not_paid', 'لسه_ما_خلصش_الحساب': 'not_paid', 'rechnung_noch_offen': 'not_paid', 'المديونيه_لسه_قائمه': 'not_paid', 'المديونية_لسه_قائمة': 'not_paid', 'paid_two_thirds': 'partial', 'zwei_drittel_bezahlt': 'partial', 'دفعت_الربع': 'partial', 'quarter_paid': 'partial', 'ein_viertel_bezahlt': 'partial', 'دفعت_معظمها': 'partial', 'most_of_it_paid': 'partial', 'entered_the_lesson': 'present', 'war_im_unterricht': 'present', 'حضرت_الدرس': 'present', 'attended_the_class': 'present', 'am_unterricht_teilgenommen': 'present', 'nicht_teilgenommen': 'absent', 'ما_حضرتش_الدرس': 'absent', 'missed_the_lesson': 'absent', 'stunde_verpasst': 'absent', 'whatsapp_call_lesson': 'online', 'discord_lesson': 'online', 'حصه_ديسكورد': 'online', 'حصة_ديسكورد': 'online', 'meet_unterricht': 'online', 'حصه_واتساب': 'online', 'حصة_واتساب': 'online', 'per_whatsapp': 'online', 'الحصه_مش_هتتعمل': 'cancelled', 'الحصة_مش_هتتعمل': 'cancelled', 'lesson_will_not_take_place': 'cancelled', 'stunde_entfällt': 'cancelled', 'الدرس_مش_هيتعمل': 'cancelled', 'no_lesson_this_week': 'cancelled', 'مفيش_درس_الأسبوع_ده': 'cancelled', 'أول_حصه_مجانا': 'exempted', 'أول_حصة_مجانا': 'exempted', 'first_lesson_free': 'exempted', 'erste_stunde_gratis': 'exempted', 'حصه_تعارف_مجانيه': 'exempted', 'حصة_تعارف_مجانية': 'exempted', 'intro_lesson_free': 'exempted', 'كل_حداشر_يوم': 'every_11_days', 'every_eleven_days': 'every_11_days', 'alle_elf_tage': 'every_11_days', 'كل_حداشر_شهر': 'every_11_months', 'every_eleven_months': 'every_11_months', 'alle_elf_monate': 'every_11_months', 'كل_اتناشر_شهر': 'every_12_months', 'every_twelve_months': 'every_12_months', 'alle_zwölf_monate': 'every_12_months', 'كل_أربعين_يوم': 'every_40_days', 'كل_اربعين_يوم': 'every_40_days', 'every_forty_days': 'every_40_days', 'alle_vierzig_tage': 'every_40_days', 'هديه_ماليه': 'income', 'هدية_مالية': 'income', 'cash_gift': 'income', 'geldgeschenk': 'income', 'مكافأه_ماليه': 'income', 'مكافأة_مالية': 'income', 'اشتراك_جيم': 'expense', 'gym_membership': 'expense', 'مصاريف_عربيه': 'expense', 'مصاريف_عربية': 'expense', 'car_expenses': 'expense', 'autokosten': 'expense', /* R54 lessons */ 'مدفوع': 'paid', 'معلق': 'pending', 'جزئي': 'partial', 'معفي': 'exempted', 'معفى': 'exempted', 'إعفاء': 'exemption', 'غير مدفوع': 'not_paid', 'مكتملة': 'completed', 'مكتمل': 'completed', 'ملغاة': 'cancelled', 'ملغية': 'cancelled', 'مجدولة': 'scheduled', 'جارية': 'in_progress', 'حاضر': 'present', 'غائب': 'absent', 'متأخر': 'late', 'أونلاين': 'online', 'اونلاين': 'online', 'حضوري': 'offline', 'محذوف': 'deleted', 'مؤرشف': 'archived', 'مصروف': 'expense', 'مصروفات': 'expense', 'دخل': 'income', 'تحويل': 'transfer', 'نقدي': 'cash', 'كاش': 'cash', 'بنك': 'bank', 'محفظة': 'wallet', 'استثمار': 'investment', 'شهري': 'monthly', 'أسبوعي': 'weekly', 'سنوي': 'yearly', 'يومي': 'daily', 'باقة': 'package', 'بالحصة': 'per_lesson', 'مدفوعة': 'paid', 'تم_الدفع': 'paid', 'غير_مدفوع': 'not_paid', 'معفية': 'exempted', 'اعفاء': 'exemption', 'جزئيا': 'partial', 'قيد_الانتظار': 'pending', 'مقدم': 'advance_payment', 'تمت': 'completed', 'ملغي': 'cancelled', 'مجدول': 'scheduled', 'قيد_التنفيذ': 'in_progress', 'جاري': 'in_progress', 'حاضرة': 'present', 'غائبة': 'absent', 'متأخرة': 'late', 'حضور': 'present', 'غياب': 'absent', 'نشط': 'active', 'نشطة': 'active', 'بدون': 'none', canceled: 'cancelled', 'مدفوعه': 'paid', 'المدفوع': 'paid', 'paid_off': 'paid', 'معفاه': 'exempted', 'المعفي': 'exempted', 'waived': 'exempted', 'unpaid': 'not_paid', 'غير_مدفوعة': 'not_paid', 'غير_مدفوعه': 'not_paid', 'لم_يدفع': 'not_paid', 'جزئياً': 'partial', 'جزئيه': 'partial', 'ملغاه': 'cancelled', 'الملغاة': 'cancelled', 'اتلغت': 'cancelled', 'مكتمله': 'completed', 'انتهت': 'completed', 'منتهية': 'completed', 'خلصت': 'completed', 'finished': 'completed', 'غايب': 'absent', 'غايبة': 'absent', 'الغائب': 'absent', 'متاخر': 'late', 'متاخرة': 'late', 'حاضره': 'present', 'حضوريه': 'offline', 'وجها_لوجه': 'offline', 'in_person': 'offline', 'onsite': 'offline', 'face_to_face': 'offline', 'حضور_شخصي': 'offline', 'عن_بعد': 'online', 'remote': 'online', 'virtual': 'online', 'نعم': 'yes', 'لا': 'no', 'ايوه': 'yes', 'أيوه': 'yes', 'مجدوله': 'scheduled', 'جاريه': 'in_progress', 'نشطه': 'active', 'مؤرشفه': 'archived', 'محذوفه': 'deleted', 'مسددة': 'paid', 'مسدد': 'paid', 'مسدده': 'paid', 'المسددة': 'paid', 'المسدد': 'paid', 'خالصة': 'paid', 'خالص': 'paid', 'خالصه': 'paid', 'سدد': 'paid', 'تم_السداد': 'paid', settled: 'paid', cleared: 'paid', paid_in_full: 'paid', 'غير_مسددة': 'not_paid', 'غير_مسدد': 'not_paid', 'غير_مسدده': 'not_paid', 'مش_مسدد': 'not_paid', unsettled: 'not_paid', 'مجاناً': 'exempted', 'مجانا': 'exempted', 'مجاني': 'exempted', 'مجانية': 'exempted', 'مجانيه': 'exempted', 'بدون_مقابل': 'exempted', 'بلا_مقابل': 'exempted', free: 'exempted', complimentary: 'exempted', 'معفاة': 'exempted', 'بعذر': 'absent', 'معذور': 'absent', 'معذورة': 'absent', 'معذوره': 'absent', 'غياب_بعذر': 'absent', 'غائب_بعذر': 'absent', 'غائبة_بعذر': 'absent', 'غايب_بعذر': 'absent', 'بدون_عذر': 'absent', 'غير_معذور': 'absent', excused: 'absent', unexcused: 'absent', 'اعتذر': 'absent', 'اعتذار': 'absent', 'مكالمة': 'online', 'مكالمه': 'online', 'فيديو': 'online', 'مكالمة_فيديو': 'online', 'زوم': 'online', zoom: 'online', video: 'online', video_call: 'online', 'حضورية': 'offline', 'جزئية': 'partial', 'مؤرشفة': 'archived', 'محذوفة': 'deleted', 'إلغاء': 'cancelled', 'الغاء': 'cancelled', 'ألغيت': 'cancelled', 'الغيت': 'cancelled', 'منجزة': 'completed', 'منجزه': 'completed', 'أنجزت': 'completed', 'انجزت': 'completed', 'دفعها': 'paid', 'دفعت': 'paid', 'مدفوعاً': 'paid', 'مدفوعا': 'paid', 'سددت': 'paid', 'سددها': 'paid', 'paid_up': 'paid', 'لم_يتم_الدفع': 'not_paid', 'بانتظار_الدفع': 'not_paid', 'مستحق': 'not_paid', 'مستحقة': 'not_paid', 'مستحقه': 'not_paid', 'آجل': 'not_paid', 'اجل': 'not_paid', 'بالآجل': 'not_paid', 'نصف_مدفوع': 'partial', 'مدفوع_جزئياً': 'partial', 'مدفوع_جزئيا': 'partial', 'دفع_جزئي': 'partial', 'half_paid': 'partial', 'partly_paid': 'partial', 'عربون': 'advance_payment', 'دفعة_مقدمة': 'advance_payment', 'دفعه_مقدمه': 'advance_payment', 'مقدماً': 'advance_payment', 'مقدما': 'advance_payment', 'deposit': 'advance_payment', 'حضر': 'present', 'حضرت': 'present', 'موجود': 'present', 'موجودة': 'present', 'موجوده': 'present', 'غاب': 'absent', 'غابت': 'absent', 'لم_يحضر': 'absent', 'لم_تحضر': 'absent', 'غير_حاضر': 'absent', 'مش_حاضر': 'absent', 'ما_حضرش': 'absent', 'محضرش': 'absent', 'no_show': 'absent', 'تأخر': 'late', 'تاخر': 'late', 'تأخرت': 'late', 'وصل_متأخر': 'late', 'حاضر_متأخر': 'late', 'اون_لاين': 'online', 'أون_لاين': 'online', 'إنترنت': 'online', 'انترنت': 'online', 'internet': 'online', 'بالزوم': 'online', 'google_meet': 'online', 'جوجل_ميت': 'online', 'وجهاً_لوجه': 'offline', 'بالحضور': 'offline', 'شخصياً': 'offline', 'شخصيا': 'offline', 'حضور_فعلي': 'offline', 'اكتملت': 'completed', 'اكتمل': 'completed', 'تمت_الحصة': 'completed', 'خلصت_الحصة': 'completed', 'done': 'completed', 'ended': 'completed', 'تم_الإلغاء': 'cancelled', 'تم_الالغاء': 'cancelled', 'ألغيت_الحصة': 'cancelled', 'الغيت_الحصة': 'cancelled', 'اتحذفت': 'deleted', 'انحذفت': 'deleted', 'حذفت': 'deleted', 'أرشفت': 'archived', 'ارشفت': 'archived', 'في_الأرشيف': 'archived', 'قادمة': 'scheduled', 'قادمه': 'scheduled', 'مقررة': 'scheduled', 'مقرره': 'scheduled', 'upcoming': 'scheduled', 'قيد_التحصيل': 'pending', 'بانتظار': 'pending', 'بدأت': 'in_progress', 'بدات': 'in_progress', 'شغالة': 'in_progress', 'شغاله': 'in_progress', 'started': 'in_progress', 'ongoing': 'in_progress', 'كل_حصة': 'per_lesson', 'بالجلسة': 'per_lesson', 'شهرياً': 'monthly', 'شهريا': 'monthly', 'أسبوعياً': 'weekly', 'اسبوعيا': 'weekly', 'سنوياً': 'yearly', 'يومياً': 'daily', 'تم_التحصيل': 'paid', 'محصلة': 'paid', 'محصل': 'paid', 'قبضت': 'paid', 'تم_القبض': 'paid', 'مدفوع_بالكامل': 'paid', 'دفع_بالكامل': 'paid', 'سدد_بالكامل': 'paid', 'تم_استلام_المبلغ': 'paid', 'المدفوعة': 'paid', 'fully_paid': 'paid', 'payment_received': 'paid', 'prepaid': 'paid', 'مدفوع_مقدماً': 'paid', 'مش_دافع': 'not_paid', 'ما_دفعش': 'not_paid', 'مادفعش': 'not_paid', 'لم_يسدد': 'not_paid', 'ما_سددش': 'not_paid', 'مديون': 'not_paid', 'مديونة': 'not_paid', 'عليه_فلوس': 'not_paid', 'مش_مدفوعة': 'not_paid', 'متأخر_في_الدفع': 'not_paid', 'outstanding': 'not_paid', 'overdue': 'not_paid', 'معفيه': 'exempted', 'إعفاء_كامل': 'exempted', 'اعفاء_كامل': 'exempted', 'خصم_كامل': 'exempted', 'free_of_charge': 'exempted', 'no_charge': 'exempted', 'بدون_فلوس': 'exempted', 'من_غير_فلوس': 'exempted', 'على_حسابي': 'exempted', 'دفع_جزء': 'partial', 'جزء_مدفوع': 'partial', 'دفعة_جزئية': 'partial', 'سدد_جزء': 'partial', 'نص_المبلغ': 'partial', 'part_paid': 'partial', 'partially': 'partial', 'دفعة_أولى': 'advance_payment', 'دفعة_اولى': 'advance_payment', 'قسط_مقدم': 'advance_payment', 'مقدم_الحجز': 'advance_payment', 'رصيد_مقدم': 'advance_payment', 'تحت_الحساب': 'advance_payment', 'advance': 'advance_payment', 'دخل_الحصة': 'present', 'دخلت': 'present', 'انضم': 'present', 'انضمت': 'present', 'حضر_الحصة': 'present', 'joined': 'present', 'attended': 'present', 'ماجاش': 'absent', 'ما_جاش': 'absent', 'مجاش': 'absent', 'ما_حضرتش': 'absent', 'تغيب': 'absent', 'تغيبت': 'absent', 'متغيب': 'absent', 'متغيبة': 'absent', 'فاتته_الحصة': 'absent', 'فاتتها_الحصة': 'absent', 'مريض': 'absent', 'مريضة': 'absent', 'عيان': 'absent', 'عيانة': 'absent', 'sick': 'absent', 'جه_متأخر': 'late', 'جت_متأخرة': 'late', 'دخل_متأخر': 'late', 'دخلت_متأخرة': 'late', 'arrived_late': 'late', 'على_الزوم': 'online', 'عن_طريق_الزوم': 'online', 'عبر_الإنترنت': 'online', 'teams': 'online', 'microsoft_teams': 'online', 'تيمز': 'online', 'skype': 'online', 'سكايب': 'online', 'مكالمة_صوتية': 'online', 'هاتفي': 'online', 'في_السنتر': 'offline', 'بالسنتر': 'offline', 'سنتر': 'offline', 'حضور_في_السنتر': 'offline', 'in_centre': 'offline', 'لغيت': 'cancelled', 'لغيتها': 'cancelled', 'ألغيتها': 'cancelled', 'اتكنسلت': 'cancelled', 'كنسلت': 'cancelled', 'ملغيه': 'cancelled', 'الملغية': 'cancelled', 'تم_إلغاؤها': 'cancelled', 'تم_الغاؤها': 'cancelled', 'اتلغت_الحصة': 'cancelled', 'خلصنا': 'completed', 'خلصنا_الحصة': 'completed', 'الحصة_خلصت': 'completed', 'منتهيه': 'completed', 'المنتهية': 'completed', 'taught': 'completed', 'محجوزة': 'scheduled', 'محددة': 'scheduled', 'مخططة': 'scheduled', 'booked': 'scheduled', 'planned': 'scheduled', 'بدأنا': 'in_progress', 'شغالين': 'in_progress', 'في_الحصة': 'in_progress', 'live': 'in_progress', 'إيرادات': 'income', 'مدخول': 'income', 'مقبوضات': 'income', 'إيداع': 'income', 'ايداع': 'income', 'راتب': 'income', 'مرتب': 'income', 'نفقات': 'expense', 'سحب': 'expense', 'withdrawal': 'expense', 'حوالة': 'transfer', 'تحويل_بنكي': 'transfer', 'ربع_سنوي': 'quarterly', 'نصف_سنوي': 'semiannual', 'half_yearly': 'semiannual', 'كل_أسبوعين': 'biweekly', 'كل_اسبوعين': 'biweekly', 'كل_شهرين': 'every_2_months', 'مرتين_شهريا': 'semimonthly', 'مرتين_في_الشهر': 'semimonthly', 'twice_monthly': 'semimonthly', 'المسدده': 'paid', 'الملغاه': 'cancelled', 'غائبه': 'absent', 'متأخره': 'late', 'مكالمه_فيديو': 'online', 'غائبه_بعذر': 'absent', 'تمت_الحصه': 'completed', 'خلصت_الحصه': 'completed', 'ألغيت_الحصه': 'cancelled', 'الغيت_الحصه': 'cancelled', 'كل_حصه': 'per_lesson', 'بالجلسه': 'per_lesson', 'باقه': 'package', 'محفظه': 'wallet', 'تسويه': 'adjustment', 'أسبوعيا': 'weekly', 'سنويا': 'yearly', 'يوميا': 'daily', 'محصله': 'paid', 'المدفوعه': 'paid', 'مدفوع_مقدما': 'paid', 'مديونه': 'not_paid', 'مش_مدفوعه': 'not_paid', 'علي_حسابي': 'exempted', 'دفعه_جزئيه': 'partial', 'دفعه_أولي': 'advance_payment', 'دفعه_اولي': 'advance_payment', 'دخل_الحصه': 'present', 'حضر_الحصه': 'present', 'متغيبه': 'absent', 'فاتته_الحصه': 'absent', 'فاتتها_الحصه': 'absent', 'مريضه': 'absent', 'عيانه': 'absent', 'جت_متأخره': 'late', 'دخلت_متأخره': 'late', 'علي_الزوم': 'online', 'مكالمه_صوتيه': 'online', 'الملغيه': 'cancelled', 'اتلغت_الحصه': 'cancelled', 'خلصنا_الحصه': 'completed', 'الحصه_خلصت': 'completed', 'المنتهيه': 'completed', 'محجوزه': 'scheduled', 'محدده': 'scheduled', 'مخططه': 'scheduled', 'في_الحصه': 'in_progress', 'حواله': 'transfer', 'بالحصه': 'per_lesson', 'غايبه': 'absent', 'متاخره': 'late', 'bezahlt': 'paid', 'vorausbezahlt': 'paid', 'unbezahlt': 'not_paid', 'nicht_bezahlt': 'not_paid', 'offen': 'not_paid', 'fällig': 'not_paid', 'faellig': 'not_paid', 'befreit': 'exempted', 'kostenlos': 'exempted', 'gratis': 'exempted', 'teilzahlung': 'partial', 'teilweise_bezahlt': 'partial', 'anzahlung': 'advance_payment', 'abgesagt': 'cancelled', 'ausgefallen': 'cancelled', 'stattgefunden': 'completed', 'abgeschlossen': 'completed', 'geplant': 'scheduled', 'anwesend': 'present', 'abwesend': 'absent', 'krank': 'absent', 'entschuldigt': 'absent', 'verspätet': 'late', 'präsenz': 'offline', 'praesenz': 'offline', 'المكتمله': 'completed', 'الحاضر': 'present', 'الحاضره': 'present', 'الغائبه': 'absent', 'المتأخر': 'late', 'المعلق': 'pending', 'المؤرشف': 'archived', 'المحذوف': 'deleted', 'النشط': 'active', 'المجدوله': 'scheduled', 'الجاريه': 'in_progress', 'الجزئي': 'partial', 'مدفوعين': 'paid', 'مسددين': 'paid', 'حاضرين': 'present', 'غائبين': 'absent', 'مكتملين': 'completed', 'ملغيين': 'cancelled', 'معفيين': 'exempted', 'متأخرين': 'late', 'استلمت': 'paid', 'وصلني': 'paid', 'تم_الاستلام': 'paid', 'وصل_المبلغ': 'paid', 'دفع_كامل': 'paid', 'سداد_كامل': 'paid', 'تم_الدفع_بنجاح': 'paid', 'خدت_الفلوس': 'paid', 'لسه_ما_دفعش': 'not_paid', 'لسا_مدفعش': 'not_paid', 'باقي_عليه': 'not_paid', 'عليه_مبلغ': 'not_paid', 'دفع_النص': 'partial', 'دفعت_النص': 'partial', 'دفع_نصف_المبلغ': 'partial', 'مجامله': 'exempted', 'إيراد': 'income', 'ايراد': 'income', 'أرباح': 'income', 'ارباح': 'income', 'einnahmen': 'income', 'einnahme': 'income', 'مصاريف': 'expense', 'خساره': 'expense', 'ausgaben': 'expense', 'ausgabe': 'expense', 'überweisung': 'transfer', 'ueberweisung': 'transfer', 'bar': 'cash', 'كل_شهر': 'monthly', 'كل_أسبوع': 'weekly', 'كل_اسبوع': 'weekly', 'كل_يوم': 'daily', 'كل_سنه': 'yearly', 'نصف_شهري': 'semimonthly', 'fortnightly': 'biweekly', 'every_two_weeks': 'biweekly', 'täglich': 'daily', 'wöchentlich': 'weekly', 'monatlich': 'monthly', 'jährlich': 'yearly', 'vierteljährlich': 'quarterly', 'halbjährlich': 'semiannual', 'مؤجله': 'scheduled', 'مؤجل': 'scheduled', 'المؤجله': 'scheduled', 'اتأجلت': 'scheduled', 'تأجيل': 'scheduled', postponed: 'scheduled', rescheduled: 'scheduled', deferred: 'scheduled', verschoben: 'scheduled', verlegt: 'scheduled', held: 'completed', conducted: 'completed', delivered: 'completed', gehalten: 'completed', 'durchgeführt': 'completed', paid_in_cash: 'paid', cash_paid: 'paid', received: 'paid', collected: 'paid', settled_up: 'paid', erhalten: 'paid', eingegangen: 'paid', partially_paid: 'partial', comped: 'exempted', in_arrears: 'not_paid', balance_due: 'not_paid', amount_due: 'not_paid', 'überfällig': 'not_paid', ueberfaellig: 'not_paid', ausstehend: 'not_paid', payment_pending: 'pending', tardy: 'late', on_time: 'present', 'pünktlich': 'present', puenktlich: 'present', absentee: 'absent', unentschuldigt: 'absent', fehlend: 'absent', distance_learning: 'online', e_learning: 'online', webinar: 'online', on_campus: 'offline', at_center: 'offline', at_centre: 'offline', classroom: 'offline', 'في_الفصل': 'offline', 'بالمدرسه': 'offline', salary: 'income', bonus: 'income', 'مكافأه': 'income', 'استرداد': 'income', rent: 'expense', 'إيجار': 'expense', 'ايجار': 'expense', 'فواتير': 'expense', 'مواصلات': 'expense', every_month: 'monthly', every_week: 'weekly', every_day: 'daily', every_year: 'yearly', alle_zwei_wochen: 'biweekly', zweimal_monatlich: 'semimonthly', '14_tägig': 'biweekly', 'كل_يومين': 'every_2_days', 'مرتين_في_الأسبوع': 'twice_weekly', 'مرتين_في_الاسبوع': 'twice_weekly', 'مرتين_أسبوعيا': 'twice_weekly', 'مرتين_اسبوعيا': 'twice_weekly', twice_a_week: 'twice_weekly', cancelled_by_student: 'cancelled', cancelled_by_teacher: 'cancelled', cancelled_by_parent: 'cancelled', canceled_by_student: 'cancelled', canceled_by_teacher: 'cancelled', canceled_by_parent: 'cancelled', in_session: 'in_progress', left_early: 'present', 'مشي_بدري': 'present', 'حضر_نص_الحصه': 'present', partial_attendance: 'present', refunded: 'not_paid', void: 'not_paid', voided: 'not_paid', 'تم_الاسترداد': 'not_paid', charged: 'not_paid', invoiced: 'not_paid', billed: 'not_paid', to_be_paid: 'not_paid', yet_to_pay: 'not_paid', pay_later: 'not_paid', 'لسه_هيدفع': 'not_paid', 'هيدفع_بعدين': 'not_paid', waived_fee: 'exempted', fee_waived: 'exempted', on_hold: 'pending', paused: 'pending', frozen: 'pending', 'معلقه': 'pending', 'موقوفه': 'pending', 'مجمده': 'pending', every_2_weeks: 'biweekly', every_other_week: 'biweekly', alle_2_wochen: 'biweekly', every_fortnight: 'biweekly', every_other_month: 'every_2_months', semi_annual: 'semiannual', 'كل_نصف_سنه': 'semiannual', 'كل_ربع_سنه': 'quarterly', jeden_monat: 'monthly', jede_woche: 'weekly', jeden_tag: 'daily', jedes_jahr: 'yearly', '3_times_a_week': 'thrice_weekly', three_times_a_week: 'thrice_weekly', 'ثلاث_مرات_أسبوعيا': 'thrice_weekly', 'ثلاث_مرات_اسبوعيا': 'thrice_weekly', 'كل_٣_أيام': 'every_3_days', 'كل_3_أيام': 'every_3_days', 'كل_٣_ايام': 'every_3_days', 'كل_3_ايام': 'every_3_days', 'كل_ثلاثه_أيام': 'every_3_days', 'كل_ثلاثه_ايام': 'every_3_days', gift: 'income', 'هديه': 'income', commission: 'income', 'عموله': 'income', taxes: 'expense', 'ضرائب': 'expense', insurance: 'expense', 'تأمين': 'expense', subscription: 'expense', 'اشتراك': 'expense', utilities: 'expense', 'مرافق': 'expense', 'كهرباء': 'expense', food: 'expense', 'طعام': 'expense', health: 'expense', 'علاج': 'expense', shopping: 'expense', 'تسوق': 'expense', travel: 'expense', 'سفر': 'expense', fees: 'expense', 'رسوم': 'expense', penalty: 'expense', 'غرامه': 'expense', donation: 'expense', 'تبرع': 'expense', fully_settled: 'paid', all_paid: 'paid', payment_complete: 'paid', payment_completed: 'paid', balance_cleared: 'paid', zero_balance: 'paid', no_balance_due: 'paid', nothing_due: 'paid', 'تمت_التسويه': 'paid', 'اتسددت': 'paid', 'اتسدد': 'paid', 'خلص_اللي_عليه': 'paid', 'خلصت_اللي_عليها': 'paid', 'مفيش_عليه_حاجه': 'paid', 'مفيش_عليها_حاجه': 'paid', overpaid: 'paid', 'دفع_زياده': 'paid', 'دفعت_زياده': 'paid', awaiting_payment: 'not_paid', pending_payment: 'not_paid', due_now: 'not_paid', will_pay: 'not_paid', promised_to_pay: 'not_paid', 'وعد_يدفع': 'not_paid', 'وعدت_تدفع': 'not_paid', 'لسه_عليه': 'not_paid', 'لسه_عليها': 'not_paid', 'متبقي_عليه': 'not_paid', 'متبقي_عليها': 'not_paid', refunded_to_parent: 'not_paid', partly_settled: 'partial', 'دفع_جزء_من_المبلغ': 'partial', 'دفعت_جزء_من_المبلغ': 'partial', 'سدد_نصها': 'partial', 'سددت_نصها': 'partial', partially_refunded: 'partial', scholarship: 'exempted', 'منحه': 'exempted', 'منحه_كامله': 'exempted', on_the_house: 'exempted', 'ضيافه': 'exempted', courtesy: 'exempted', called_off: 'cancelled', no_lesson: 'cancelled', 'مفيش_حصه': 'cancelled', 'ما_فيش_حصه': 'cancelled', lesson_done: 'completed', wrapped_up: 'completed', 'تمت_الحصه_بنجاح': 'completed', to_be_held: 'scheduled', 'لسه_هتتاخد': 'scheduled', 'لسه_هيتاخد': 'scheduled', came_late: 'late', 'وصلت_متأخره': 'late', 'وصلت_متاخره': 'late', excused_absence: 'absent', 'غياب_مبرر': 'absent', 'من_البيت': 'online', in_the_classroom: 'offline', cashback: 'income', groceries: 'expense', transportation: 'expense', medical: 'expense', education: 'expense', clothing: 'expense', entertainment: 'expense', charity: 'expense', loan_repayment: 'expense', 'زكاه': 'expense', 'صدقه': 'expense', 'بقاله': 'expense', 'أدويه': 'expense', 'ادويه': 'expense', 'ملابس': 'expense', 'ترفيه': 'expense', 'قسط': 'expense', 'مصاريف_مدرسه': 'expense', twice_a_month: 'semimonthly', once_a_week: 'weekly', once_a_month: 'monthly', 'مره_في_الأسبوع': 'weekly', 'مره_في_الاسبوع': 'weekly', 'مره_في_الشهر': 'monthly', einmal_pro_woche: 'weekly', einmal_im_monat: 'monthly', zweimal_im_monat: 'semimonthly', every_quarter: 'quarterly', twice_a_year: 'semiannual', 'مرتين_في_السنه': 'semiannual', 'تم_الدفع_بالكامل': 'paid', beglichen: 'paid', ausgeglichen: 'paid', unpaid_balance: 'not_paid', still_owes: 'not_paid', 'لسه_مدفعش': 'not_paid', noch_offen: 'not_paid', paid_half: 'partial', 'دفع_النصف': 'partial', 'fällt_aus': 'cancelled', faellt_aus: 'cancelled', fertig: 'completed', 'الجايه': 'scheduled', bevorstehend: 'scheduled', arrived_on_time: 'present', 'حضر_في_معاده': 'present', via_zoom: 'online', per_zoom: 'online', 'علي_زووم': 'online', vor_ort: 'offline', alle_zwei_monate: 'every_2_months', semi_monthly: 'semimonthly', once_a_year: 'yearly', einmal_pro_jahr: 'yearly', '4_times_a_month': 'four_times_monthly', four_times_a_month: 'four_times_monthly', 'أربع_مرات_في_الشهر': 'four_times_monthly', 'اربع_مرات_في_الشهر': 'four_times_monthly', interest: 'income', 'فوائد': 'income', dividend: 'income', pension: 'income', 'معاش': 'income', mortgage: 'expense', 'بنزين': 'expense', fuel: 'expense', parking: 'expense', 'صيانه': 'expense', maintenance: 'expense', 'حضانه': 'expense', childcare: 'expense', 'فاتوره': 'expense', bill: 'expense', 'كهربا': 'expense', 'مياه': 'expense', 'غاز': 'expense', 'تم_تحويل_المبلغ': 'paid', 'حول_المبلغ': 'paid', 'المبلغ_وصل': 'paid', 'استلمت_المبلغ': 'paid', cash_received: 'paid', money_received: 'paid', transfer_received: 'paid', 'لم_يتم_السداد': 'not_paid', payment_outstanding: 'not_paid', balance_outstanding: 'not_paid', still_to_pay: 'not_paid', offener_betrag: 'not_paid', noch_zu_zahlen: 'not_paid', 'غير_مسدد_بعد': 'not_paid', 'دفع_جزء_وباقي_جزء': 'partial', partial_payment_made: 'partial', paid_part: 'partial', 'معفي_من_الدفع': 'exempted', 'لا_يوجد_مبلغ_مستحق': 'exempted', no_fee: 'exempted', fee_exempt: 'exempted', 'gebührenfrei': 'exempted', 'الحصه_اتلغت': 'cancelled', lesson_cancelled: 'cancelled', session_cancelled: 'cancelled', wurde_abgesagt: 'cancelled', findet_nicht_statt: 'cancelled', lesson_finished: 'completed', session_completed: 'completed', 'انتهت_الحصه': 'completed', 'الحصه_انتهت': 'completed', lesson_scheduled: 'scheduled', 'الحصه_الجايه': 'scheduled', steht_an: 'scheduled', was_present: 'present', 'كان_حاضر': 'present', 'حضرت_الحصه': 'present', 'تأخرت_عن_الحصه': 'late', late_arrival: 'late', 'kam_zu_spät': 'late', 'كان_غائب': 'absent', 'لم_يحضر_الحصه': 'absent', was_absent: 'absent', nicht_erschienen: 'absent', online_via_zoom: 'online', zoom_lesson: 'online', 'حصه_أونلاين': 'online', per_video: 'online', 'über_zoom': 'online', via_meet: 'online', 'حصه_حضوريه': 'offline', in_person_lesson: 'offline', offline_lesson: 'offline', im_klassenzimmer: 'offline', 'في_المدرسه': 'offline', every_other_day: 'every_2_days', alle_zwei_tage: 'every_2_days', every_two_months: 'every_2_months', '3_times_a_month': 'three_times_monthly', three_times_a_month: 'three_times_monthly', every_half_year: 'semiannual', semi_annually: 'semiannual', alle_zwei_jahre: 'every_2_years', 'كل_سنتين': 'every_2_years', once_every_two_years: 'every_2_years', alle_drei_wochen: 'every_3_weeks', dreimal_pro_woche: 'thrice_weekly', every_six_months: 'every_6_months', 'عائد': 'income', rental_income: 'income', salary_payment: 'income', 'مرتب_شهري': 'income', supermarket: 'expense', 'سوبر_ماركت': 'expense', restaurant: 'expense', 'مطعم': 'expense', coffee: 'expense', 'قهوه': 'expense', taxi: 'expense', 'تاكسي': 'expense', pharmacy: 'expense', 'صيدليه': 'expense', doctor: 'expense', 'دكتور': 'expense', hospital: 'expense', 'مستشفي': 'expense', internet_bill: 'expense', 'اشتراك_إنترنت': 'expense', mobile_recharge: 'expense', 'شحن_موبايل': 'expense', books: 'expense', 'كتب': 'expense', printing: 'expense', 'طباعه': 'expense', car_repair: 'expense', 'تصليح_العربيه': 'expense', rent_payment: 'expense', 'دفع_الإيجار': 'expense', 'هدايا': 'expense', gifts: 'expense', 'تم_دفع_المبلغ': 'paid', 'دفع_المبلغ_كامل': 'paid', paid_the_amount: 'paid', payment_done: 'paid', 'تم_تحويل_الفلوس': 'paid', 'وصل_التحويل': 'paid', 'überwiesen': 'paid', zahlung_erhalten: 'paid', 'المبلغ_لم_يصل': 'not_paid', 'لسه_ما_وصلش': 'not_paid', not_received_yet: 'not_paid', zahlung_ausstehend: 'not_paid', rechnung_offen: 'not_paid', 'دفع_جزء_من_الفلوس': 'partial', 'جزء_اتدفع': 'partial', half_payment: 'partial', teilbetrag_bezahlt: 'partial', 'من_غير_ما_يدفع': 'exempted', kostenfrei: 'exempted', 'ohne_gebühr': 'exempted', fee_free: 'exempted', 'تم_إلغاء_الحصه': 'cancelled', lesson_was_cancelled: 'cancelled', 'stunde_fällt_aus': 'cancelled', 'الحصه_تمت': 'completed', lesson_over: 'completed', stunde_beendet: 'completed', 'الحصه_القادمه': 'scheduled', upcoming_lesson: 'scheduled', 'nächste_stunde': 'scheduled', 'حضر_في_الوقت': 'present', was_there: 'present', war_da: 'present', 'جاء_متأخر': 'late', 'verspätet_gekommen': 'late', 'ما_حضرش_الحصه': 'absent', did_not_attend: 'absent', nicht_da: 'absent', fehlte: 'absent', 'عن_طريق_الإنترنت': 'online', via_internet: 'online', online_lesson: 'online', im_online_unterricht: 'online', face_to_face_lesson: 'offline', 'حضور_في_المدرسه': 'offline', every_ten_days: 'every_10_days', alle_zehn_tage: 'every_10_days', 'كل_عشره_أيام': 'every_10_days', 'كل_عشره_ايام': 'every_10_days', 'alle_fünf_wochen': 'every_5_weeks', once_every_three_months: 'every_3_months', 'كل_ثلاثه_شهور': 'every_3_months', four_times_a_week: 'four_times_weekly', 'أربع_مرات_أسبوعيا': 'four_times_weekly', 'اربع_مرات_اسبوعيا': 'four_times_weekly', viermal_pro_woche: 'four_times_weekly', every_eighteen_months: 'every_18_months', alle_sechs_monate: 'every_6_months', freelance_income: 'income', 'دخل_إضافي': 'income', 'بيع': 'income', sales: 'income', bus_fare: 'expense', haircut: 'expense', 'حلاقه': 'expense', gym: 'expense', 'جيم': 'expense', petrol: 'expense', school_fees: 'expense', 'مصاريف_المدرسه': 'expense', water_bill: 'expense', 'فاتوره_المياه': 'expense', electricity: 'expense', 'سدد_المبلغ_بالكامل': 'paid', 'خلص_الحساب': 'paid', 'حسابه_خالص': 'paid', paid_the_full_amount: 'paid', fully_paid_up: 'paid', alles_bezahlt: 'paid', betrag_beglichen: 'paid', 'الفلوس_وصلت': 'paid', 'استلمت_الفلوس': 'paid', 'سدد_اللي_عليه': 'paid', 'دفع_اللي_عليه_كله': 'paid', 'ما_عليهوش_حاجه': 'paid', 'رصيده_صفر': 'paid', 'تمت_المحاسبه': 'paid', 'لسه_عليه_فلوس': 'not_paid', 'لسه_مديون': 'not_paid', 'في_ذمته': 'not_paid', outstanding_amount: 'not_paid', betrag_offen: 'not_paid', 'لم_يسدد_بعد': 'not_paid', 'ما_دفعش_لسه': 'not_paid', 'الفلوس_ما_وصلتش': 'not_paid', 'التحويل_ما_وصلش': 'not_paid', waiting_for_payment: 'not_paid', 'في_انتظار_التحويل': 'not_paid', 'سدد_نصف_المبلغ': 'partial', paid_half_the_amount: 'partial', paid_partly: 'partial', 'جزء_من_المبلغ_اتدفع': 'partial', 'دفع_العربون': 'advance_payment', deposit_paid: 'advance_payment', anzahlung_geleistet: 'advance_payment', 'مجاني_تماما': 'exempted', completely_free: 'exempted', lesson_cancelled_today: 'cancelled', stunde_abgesagt: 'cancelled', 'اتأجلت_الحصه': 'scheduled', 'تأجيل_الحصه': 'scheduled', lesson_postponed: 'scheduled', 'الحصه_اتأجلت_لبكره': 'scheduled', stunde_vorbei: 'completed', 'حصه_مجدوله': 'scheduled', 'معاد_الحصه_الجايه': 'scheduled', lesson_booked: 'scheduled', terminiert: 'scheduled', gebucht: 'scheduled', 'حصه_محجوزه': 'scheduled', present_today: 'present', 'تأخر_عن_الحصه': 'late', 'zu_spät': 'late', 'غاب_عن_الحصه': 'absent', absent_today: 'absent', 'مش_موجود': 'absent', remote_lesson: 'online', virtuell: 'online', 'علي_زوم': 'online', semiannually: 'semiannual', twice_yearly: 'semiannual', annually: 'yearly', 'ثلاث_مرات_شهريا': 'three_times_monthly', 'ثلاث_مرات_في_الشهر': 'three_times_monthly', dreimal_im_monat: 'three_times_monthly', rent_income: 'income', 'إيجار_وارد': 'income', 'ايجار_وارد': 'income', refund_received: 'income', 'هديه_وارده': 'income', transport: 'expense', uber: 'expense', 'أوبر': 'expense', medicine: 'expense', 'دواء': 'expense', 'طبيب': 'expense', clothes: 'expense', shoes: 'expense', 'حذاء': 'expense', 'فاتوره_النت': 'expense', phone_bill: 'expense', 'فاتوره_الموبايل': 'expense', stationery: 'expense', 'أدوات_مكتبيه': 'expense', zakat: 'expense', 'سداد_قرض': 'expense', tuition: 'expense', 'مصروفات_دراسيه': 'expense', 'خلصت_حسابها': 'paid', 'حسابها_خلص': 'paid', 'خلص_حسابه': 'paid', paid_in_full_today: 'paid', rechnung_bezahlt: 'paid', 'تم_إرسال_المبلغ': 'paid', 'وصلني_التحويل': 'paid', 'سددت_حسابها': 'paid', 'لسه_ما_سددش': 'not_paid', 'لسه_ما_سددتش': 'not_paid', 'مبلغ_مستحق': 'not_paid', 'الدفع_لم_يصل': 'not_paid', 'دفع_نص': 'partial', 'سددت_نص': 'partial', paid_a_portion: 'partial', 'الحصه_فاتت': 'completed', 'حاضر_النهارده': 'present', 'حاضره_النهارده': 'present', nicht_anwesend: 'absent', online_class: 'online', 'وجه_لوجه': 'offline', 'أسبوع_وأسبوع_لا': 'biweekly', 'كل_أسبوعين_مره': 'biweekly', zweimal_wöchentlich: 'twice_weekly', '٣_مرات_أسبوعيا': 'thrice_weekly', dreimal_wöchentlich: 'thrice_weekly', 'كل_ست_شهور': 'semiannual', 'راتب_وارد': 'income', gehalt: 'income', 'prämie': 'income', 'فوايد_بنك': 'income', zinsen: 'income', lebensmittel: 'expense', electricity_bill: 'expense', 'فاتوره_الكهربا': 'expense', stromrechnung: 'expense', 'فاتوره_الميه': 'expense', wasserrechnung: 'expense', miete: 'expense', benzin: 'expense', doctor_visit: 'expense', arzt: 'expense', apotheke: 'expense', schulgeld: 'expense', tax: 'expense', 'ضرايب': 'expense', steuer: 'expense', versicherung: 'expense', spende: 'expense', repair: 'expense', 'تصليح': 'expense', reparatur: 'expense', friseur: 'expense', 'حولت_الفلوس': 'paid', 'دفعت_كله': 'paid', 'خلاص_دفعت': 'paid', bezahlt_worden: 'paid', geld_erhalten: 'paid', all_paid_up: 'paid', 'أنهت_الدفع': 'paid', 'انهت_الدفع': 'paid', 'لسه_مديونه': 'not_paid', 'عليها_فلوس': 'not_paid', 'المبلغ_لسه_ما_وصلش': 'not_paid', 'ما_وصلش_الدفع': 'not_paid', 'لسه_عليها_حساب': 'not_paid', 'لم_يتم_الدفع_بعد': 'not_paid', 'دفعت_شويه': 'partial', 'جزء_من_المبلغ': 'partial', paid_some: 'partial', 'كانت_موجوده_النهارده': 'present', anwesend_gewesen: 'present', 'ما_جاتش': 'absent', 'غابت_النهارده': 'absent', 'präsenzunterricht': 'offline', stunde_gehalten: 'completed', 'يوم_ويوم_لا': 'every_2_days', jeden_zweiten_tag: 'every_2_days', every_two_days: 'every_2_days', 'كل_تلات_أيام': 'every_3_days', 'كل_تلات_ايام': 'every_3_days', 'نص_سنوي': 'semiannual', provision: 'income', gewinn: 'income', mieteinnahme: 'income', verkauf: 'income', geschenk: 'income', fahrtkosten: 'expense', 'أكل': 'expense', essen: 'expense', kleidung: 'expense', 'موبايل': 'expense', handy: 'expense', 'bücher': 'expense', abo: 'expense', fitnessstudio: 'expense', 'zahlung_eingegangen': 'paid', 'betrag_erhalten': 'paid', 'paid_completely': 'paid', 'vollständig_bezahlt': 'paid', 'اتحصل_المبلغ': 'paid', 'حولت_المبلغ_كامل': 'paid', 'دفعت_الحساب_كله': 'paid', 'لسه_ما_دفعتش': 'not_paid', 'ما_سددتش': 'not_paid', 'لم_تسدد_بعد': 'not_paid', 'offene_rechnung': 'not_paid', 'owes_money': 'not_paid', 'الدفع_متأخر': 'not_paid', 'لسه_الحساب_مفتوح': 'not_paid', 'دفعت_جزء': 'partial', 'سددت_جزء': 'partial', 'partial_payment': 'partial', 'سداد_جزئي': 'partial', 'دفعت_شويه_من_الحساب': 'partial', 'جات_النهارده': 'present', 'كانت_حاضره': 'present', 'war_anwesend': 'present', 'attended_today': 'present', 'showed_up': 'present', 'غايبه_النهارده': 'absent', 'مش_موجوده_النهارده': 'absent', 'war_nicht_da': 'absent', 'failed_to_attend': 'absent', 'fernunterricht': 'online', 'online_unterricht': 'online', 'في_المركز': 'offline', 'stunde_stattgefunden': 'completed', 'unterricht_gehalten': 'completed', 'lesson_held': 'completed', 'الحصه_اتعملت': 'completed', 'تم_عقد_الحصه': 'completed', 'lesson_called_off': 'cancelled', 'كل_أربع_أيام': 'every_4_days', 'كل_اربع_ايام': 'every_4_days', 'alle_drei_tage': 'every_3_days', 'every_three_days': 'every_3_days', 'كل_خمس_أيام': 'every_5_days', 'كل_خمس_ايام': 'every_5_days', 'alle_fünf_tage': 'every_5_days', 'every_five_days': 'every_5_days', 'zweimal_pro_woche': 'twice_weekly', 'كل_تلات_شهور': 'quarterly', 'كل_نص_شهر': 'semimonthly', 'zuschuss': 'income', 'دعم': 'income', 'rückerstattung': 'income', 'dividende': 'income', 'أرباح_أسهم': 'income', 'nebeneinkommen': 'income', 'honorar': 'income', 'أتعاب': 'income', 'fahrkarte': 'expense', 'kaffee': 'expense', 'gasrechnung': 'expense', 'فاتوره_الغاز': 'expense', 'wartung': 'expense', 'büromaterial': 'expense', 'druckkosten': 'expense', 'werbung': 'expense', 'إعلانات': 'expense', 'تسويق': 'expense', 'marketing': 'expense', 'وقود': 'expense', 'reise': 'expense', 'فندق': 'expense', 'hotel': 'expense', 'betrag_überwiesen': 'paid', 'amount_received': 'paid', 'سددت_الحساب': 'paid', 'حسابها_اتسدد': 'paid', 'money_transferred': 'paid', 'الفلوس_اتحولت': 'paid', 'ausstehende_zahlung': 'not_paid', 'الفاتوره_مفتوحه': 'not_paid', 'لسه_الفاتوره_مفتوحه': 'not_paid', 'offener_posten': 'not_paid', 'balance_still_owed': 'not_paid', 'دفعت_نص_الحساب': 'partial', 'سددت_نصف_الحساب': 'partial', 'half_of_it_paid': 'partial', 'دفعت_ربع_المبلغ': 'partial', 'حضرت_النهارده': 'present', 'وصلت_الحصه': 'present', 'sie_war_da': 'present', 'she_attended': 'present', 'ما_جاتش_النهارده': 'absent', 'did_not_show_up': 'absent', 'هي_ما_جاتش': 'absent', 'zoom_unterricht': 'online', 'video_lesson': 'online', 'حصه_فيديو': 'online', 'عن_طريق_النت': 'online', 'الدرس_خلص': 'completed', 'stunde_ausgefallen': 'cancelled', 'free_lesson': 'exempted', 'حصه_مجانيه': 'exempted', 'معفيه_من_الدفع': 'exempted', 'كل_ست_أيام': 'every_6_days', 'كل_ست_ايام': 'every_6_days', 'alle_sechs_tage': 'every_6_days', 'every_six_days': 'every_6_days', 'كل_عشر_أيام': 'every_10_days', 'كل_عشر_ايام': 'every_10_days', 'كل_أربع_شهور': 'every_4_months', 'كل_اربع_شهور': 'every_4_months', 'alle_vier_monate': 'every_4_months', 'every_four_months': 'every_4_months', 'كل_خمس_شهور': 'every_5_months', 'alle_fünf_monate': 'every_5_months', 'every_five_months': 'every_5_months', 'راتب_شهري': 'income', 'gehaltseingang': 'income', 'دخل_شهري': 'income', 'schulmaterial': 'expense', 'أدوات_مدرسيه': 'expense', 'ضريبه': 'expense', 'رسوم_بنكيه': 'expense', 'bankgebühren': 'expense', 'medikamente': 'expense', 'إيجار_شقه': 'expense', 'geschenke': 'expense', 'مصاريف_بيت': 'expense', 'supermarkt': 'expense', 'versicherungsbeitrag': 'expense', 'اشتراك_شهري': 'expense' , payment_cleared: 'paid', 'تم_استلام_الدفع': 'paid', 'überweisung_erhalten': 'paid', cash_handed_over: 'paid', 'betrag_fällig': 'not_paid', 'المبلغ_مستحق': 'not_paid', 'لسه_عليهم_فلوس': 'not_paid', 'دفعت_تلت_المبلغ': 'partial', a_third_paid: 'partial', ein_drittel_bezahlt: 'partial', 'دفعت_معظم_المبلغ': 'partial', 'هي_موجوده': 'present', she_showed_up: 'present', 'حاضره_معانا': 'present', 'هي_غايبه': 'absent', she_was_away: 'absent', fehlte_heute: 'absent', 'حصه_جوجل_ميت': 'online', teams_unterricht: 'online', 'الدرس_اتعمل': 'completed', 'الدرس_اتلغي': 'cancelled', kostenlose_stunde: 'exempted', no_charge_lesson: 'exempted', 'كل_سبع_أيام': 'every_7_days', 'كل_سبع_ايام': 'every_7_days', every_seven_days: 'every_7_days', alle_sieben_tage: 'every_7_days', 'كل_تمن_أيام': 'every_8_days', 'كل_تمن_ايام': 'every_8_days', every_eight_days: 'every_8_days', alle_acht_tage: 'every_8_days', 'كل_سبع_شهور': 'every_7_months', every_seven_months: 'every_7_months', alle_sieben_monate: 'every_7_months', 'كل_تمن_شهور': 'every_8_months', every_eight_months: 'every_8_months', alle_acht_monate: 'every_8_months', bonus_payment: 'income', 'مكافأه_شهريه': 'income', 'كورسات': 'expense', weiterbildung: 'expense', 'أكل_وشرب': 'expense', geld_eingegangen: 'paid', rechnung_beglichen: 'paid', 'دفعت_كاش_النهارده': 'paid', paid_via_instapay: 'paid', 'حولت_انستاباي': 'paid', 'الرصيد_لسه_مفتوح': 'not_paid', 'في_ذمتها_مبلغ': 'not_paid', 'في_ذمته_مبلغ': 'not_paid', 'دفعت_جزء_بسيط': 'partial', small_part_paid: 'partial', einen_teil_bezahlt: 'partial', joined_the_lesson: 'present', 'ما_وصلتش': 'absent', did_not_show: 'absent', skype_lesson: 'online', 'حصه_فيس_تايم': 'online', 'مفيش_حصه_النهارده': 'cancelled', 'حصه_تجريبيه_مجانيه': 'exempted', trial_lesson_free: 'exempted', schnupperstunde_kostenlos: 'exempted', 'كل_تسع_أيام': 'every_9_days', 'كل_تسع_ايام': 'every_9_days', every_nine_days: 'every_9_days', alle_neun_tage: 'every_9_days', 'كل_تسع_شهور': 'every_9_months', every_nine_months: 'every_9_months', alle_neun_monate: 'every_9_months', 'كل_عشر_شهور': 'every_10_months', every_ten_months: 'every_10_months', alle_zehn_monate: 'every_10_months', 'فوايد': 'income', bank_interest: 'income', 'اشتراك_نت': 'expense', internet_subscription: 'expense', handyvertrag: 'expense', 'اشتراك_موبايل': 'expense' /* R53 paid/owing/att/platform/freq/finance-cat */ /* R52 paid/owing/att/platform/freq/finance-cat */ /* R51 paid/owing/att/platform/freq/finance-cat */ /* R50 paid/owing/att/platform/freq/finance-cat */ /* R49 paid/owing/att/platform/freq/finance-cat */ /* R48 paid/owing/att/platform/freq/finance-cat */ /* R47 settled/owing/postponed/att/platform/freq/finance-cat */ /* R46 paid-in-full/owing/att/platform/freq/finance-cat */ /* R45 transfer-received/owing/exempt/cancelled/att/platform/freq/finance-cat */ /* R44 beglichen/owes/fällt-aus/zoom/freq/finance-cat */ /* R43 settled/owing/scholarship/called-off/freq/finance-cat */ /* R42 cancelled-by/refund/on-hold/freq/finance-cat */ /* R41 postponed/held/en-de-pay/att/platform/finance/freq */ /* R40 german/definite/plural/received/finance/freq */ /* R39 folded keys */ /* R39 phrases/folding */ /* R38b verb forms */ }; // R38 settled/free/excused/online
const normTok21 = (v: unknown): string => { const t = typeof v === 'string' ? v.normalize('NFKC').trim().toLowerCase().replace(/[\u064B-\u0652\u0670\u0640\u200B-\u200F\uFEFF]/g, '').replace(/[\s-]+/g, '_').replace(/^[^a-z0-9\u00C0-\u024F\u0600-\u06FF]+/u, '').replace(/[^a-z0-9\u00C0-\u024F\u0600-\u06FF]+$/u, '').replace(/ة/g, 'ه').replace(/ى/g, 'ي') : ''; return TOK35[t] || t; }; // R35 Arabic/synonym tokens
// R37: homework yes/no spellings (نعم/تم/لم يتم) read as canonical.
const hwTok37 = (v: unknown): string => {
  const t = normTok21(v);
  return ({ 'تم': 'yes', 'عمل': 'yes', 'لم_يتم': 'no', 'معملش': 'no', done: 'yes' } as Record<string, string>)[t] || t;
};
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


export { isLikelyFemaleStudent } from '../utils/genderUtils';
export { resolveTaughtTodayTopic, resolveStudentReportAttendance, resolveReportHomework, resolvePreviousHomeworkStatusText } from '../utils/lessonUtils';

const ARABIC_DAYS = ['الأحد', 'الإثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت'];

/**
 * Review20 #4: previous-homework detection for the parent report,
 * pure and testable. The old inline version had an UNGUARDED fallback
 * (newest homework-bearing lesson, even a FUTURE one) and parsed times
 * with `new Date(date + 'T' + time)`, which is NaN for '3:00 PM' /
 * '٥:٠٠ م' and defaulted isPrior to true. Same rule as the reminder
 * modal's findReminderPreviousHomework (X-P2-16/N9-L14): normalizeTime
 * parses range/Arabic-marker times, and an unparseable time counts as
 * prior ONLY when the date alone proves it (strictly earlier date).
 * No earlier homework = '' — never a later lesson's homework.
 */
export function findArabicReportPreviousHomework(
  lessons: Lesson[] | undefined | null,
  currentLesson: Lesson,
  groupId: string | undefined,
  studentId: string | undefined,
  studentName: string | undefined
): string {
  const nameKey = (studentName || '').trim().toLowerCase();
  const trimId21 = (v: unknown): string => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim());
  const candidates = (lessons || []).filter(l => {
    if (!l || trimId21(l.id) === trimId21(currentLesson.id)) return false; // R32 padded dup id
    if (isGone21(l)) return false; // R32
    if (normTok21(l.status) === 'cancelled') return false;
    // Review21: a classmate's PRIVATE lesson shares the groupId — its
    // homework is not this student's previous homework.
    const matchGroup = groupId && trimId21(l.groupId) === trimId21(groupId) && (!trimId21(l.studentId) || trimId21(l.studentId) === trimId21(studentId));
    const matchStudent = (studentId && (trimId21(l.studentId) === trimId21(studentId) || Object.keys(l.report?.studentAttendance || {}).some((k) => trimId21(k) === trimId21(studentId)))) ||
      // CrossB: name match only for legacy lessons with no studentId
      // — a same-named classmate's private lesson is not this child's.
      (nameKey && l.studentName && l.studentName.trim().toLowerCase() === nameKey && (!trimId21(l.studentId) || trimId21(l.studentId) === trimId21(studentId)));
    return Boolean(matchGroup || matchStudent);
  });
  if (candidates.length === 0) return '';

  const lessonStartMs = (l: Lesson): number | null => {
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
  const lessonDateMs = (l: Lesson): number | null => {
    if (!l.date) return null;
    try {
      const d = parseLocalDate(l.date);
      return Number.isNaN(d.getTime()) ? null : d.getTime();
    } catch {
      return null;
    }
  };
  const currentMs = lessonStartMs(currentLesson);
  const currentDateMs = lessonDateMs(currentLesson);
  const isPriorLesson = (l: Lesson): boolean => {
    const lMs = lessonStartMs(l);
    // Team12: same start time is not "previous" (a parallel/duplicate
    // lesson's homework was carried over as الواجب السابق).
    if (lMs !== null && currentMs !== null) return lMs < currentMs;
    const lDateMs = lessonDateMs(l);
    if (lDateMs !== null && currentDateMs !== null) return lDateMs < currentDateMs;
    return false;
  };
  const homeworkOf = (l: Lesson): string => {
    const hwRaw = l.report?.arabicHomeworkRequired || l.report?.homeworkDescription
      || l.report?.homeworkTitle || l.homeworkDescription || l.homeworkTitle || '';
    const hw = (typeof hwRaw === 'string' ? hwRaw : '').trim(); // round21 junk-typed homework
    // Team12: explicit "لا يوجد واجب" / "غير محدد" is not homework
    // text — carrying it over printed "الواجب السابق كان: لا يوجد واجب".
    const bare = hw.toLowerCase().replace(/[.!؟?،,؛;]+$/u, '').trim();
    if (!hw || bare === 'غير محدد' || bare === 'لا يوجد واجب' || bare === 'لا يوجد' || bare === 'none' || bare === 'none assigned' || bare === 'keine hausaufgabe' || bare === 'keine') return '';
    return hw;
  };

  candidates.sort((a, b) => {
    const timeA = lessonStartMs(a);
    const timeB = lessonStartMs(b);
    if (timeA !== null && timeB !== null && timeA !== timeB) return timeB - timeA;
    if (timeA !== null && timeB === null) return -1;
    if (timeA === null && timeB !== null) return 1;
    return money21(b.sessionNumber) - money21(a.sessionNumber);
  });

  const earlier = candidates.find(l => isPriorLesson(l) && Boolean(homeworkOf(l)));
  return earlier ? homeworkOf(earlier) : '';
}

const getLessonArabicDay = (dateStr?: string, fallbackDay?: string): string => {
  if (dateStr) {
    try {
      const d = parseLocalDate(dateStr);
      const dayIdx = d.getDay();
      if (dayIdx >= 0 && dayIdx < 7) {
        return ARABIC_DAYS[dayIdx];
      }
    } catch (e) {}
  }
  if (fallbackDay) {
    const map: Record<string, string> = {
      sunday: 'الأحد',
      monday: 'الإثنين',
      tuesday: 'الثلاثاء',
      wednesday: 'الأربعاء',
      thursday: 'الخميس',
      friday: 'الجمعة',
      saturday: 'السبت',
      sonntag: 'الأحد',
      montag: 'الإثنين',
      dienstag: 'الثلاثاء',
      mittwoch: 'الأربعاء',
      donnerstag: 'الخميس',
      freitag: 'الجمعة',
      samstag: 'السبت'
    };
    const clean = fallbackDay.toLowerCase().trim();
    if (map[clean]) return map[clean];
  }
  return '';
};

const formatArabicDate = (dateStr?: string): string => {
  if (!dateStr) return '';
  const parts = dateStr.split('-');
  if (parts.length === 3) {
    return `${parts[2]}/${parts[1]}/${parts[0]}`; // DD/MM/YYYY
  }
  return dateStr;
};

const formatArabicTime = (timeStr?: string): string => {
  if (!timeStr) return '';
  if (timeStr.includes('م') || timeStr.includes('ص')) return timeStr;
  if (timeStr.includes('-')) {
    const parts = timeStr.split('-').map(s => s.trim());
    return parts.map(p => formatTimeDisplay(p, 'ar')).join(' - ');
  }
  return formatTimeDisplay(timeStr, 'ar');
};

const formatReportTime = (timeStr?: string, lang: string = 'ar'): string => {
  if (!timeStr) return '';
  if (lang === 'ar') return formatArabicTime(timeStr);
  if (timeStr.includes('AM') || timeStr.includes('PM') || timeStr.includes('م') || timeStr.includes('ص')) return timeStr;
  if (timeStr.includes('-')) {
    const parts = timeStr.split('-').map(s => s.trim());
    return parts.map(p => formatTimeDisplay(p, lang)).join(' - ');
  }
  return formatTimeDisplay(timeStr, lang);
};

// Avatar initials for the redesigned student card (first letters of the
// first two name parts, e.g. "Rital Ayman" -> "RA").
const getStudentInitials = (name?: string): string => {
  if (!name) return '?';
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
};

// Recording "open & test" links are teacher-typed/pasted: only http(s)
// may become an href — a javascript:/data: value would execute in the
// app origin on tap. Non-http values render no test link (clear stays).
export const safeRecordingTestHref = (value: string): string | null => {
  const trimmed = (value || '').trim();
  return /^https?:\/\//i.test(trimmed) ? trimmed : null;
};

interface ArabicParentReportModalProps {
  lesson: Lesson;
  student?: Student;
  profile: TeacherProfile;
  onClose: () => void;
  onSaveReport?: (arabicReportText: string, updatedFields?: Record<string, any>) => void;
  // Optional: what the in-screen "back to report" button does. When the
  // parent (LessonControlModal) wires it, tapping the button dismisses ONLY
  // this send screen and re-opens the lesson report form underneath in edit
  // mode. The form lives in LessonControlModal, not in this modal, so there
  // is no in-place edit view to switch to. When absent, the button falls
  // back to plain onClose() (same screen, form visible underneath).
  onBackToReport?: () => void;
}

export const ArabicParentReportModal: React.FC<ArabicParentReportModalProps> = ({
  lesson,
  student,
  profile,
  onClose,
  onSaveReport,
  onBackToReport
}) => {
  const { students, groups, lessons, certificates, getFullLessonsSnapshot, updateLesson, updateGroup, saveLessonReport, _t, language, t, reportLanguage, reportT, showAbsentNamesInGroupReport, setShowAbsentNamesInGroupReport } = useApp();
  const { assignments: syncedAssignments, submissions: syncedSubmissions, currentOwnerUid, refresh: refreshHomeworkAssignments } = useSyncedHomeworkData({ pollWhileOpen: true });
  const [copied, setCopied] = useState(false);
  const [showGroupProfile, setShowGroupProfile] = useState(false);
  const [showDispatchQueueModal, setShowDispatchQueueModal] = useState(false);

  // Check if this lesson is scheduled for today
  const isLessonToday = Boolean(lesson.date && lesson.date === getLocalDateStr());

  // Find the associated group robustly (by groupId, student's groupId, groupName, or title match)
  const safeLessonTitleLower = typeof lesson.title === 'string' ? lesson.title.toLowerCase() : '';
  const associatedGroup = groups.find(g => g.id === lesson.groupId)
    || (student?.groupId ? groups.find(g => g.id === student.groupId) : undefined)
    || (lesson.groupName ? groups.find(g => typeof g.name === 'string' && g.name.trim().toLowerCase() === lesson.groupName.trim().toLowerCase()) : undefined)
    || (safeLessonTitleLower ? groups.find(g => typeof g.name === 'string' && g.name.trim() && safeLessonTitleLower.includes(g.name.toLowerCase())) : undefined);
  const groupWhatsAppLink = associatedGroup?.whatsAppGroupLink || '';

  // Group WhatsApp invite link (Abdo 2026-12-11): a group has no
  // phone, so the invite link is the ONLY address that opens its chat
  // directly — no wa.me URL or jid can name a group. The link is
  // pasted once here (same one-time pattern as LessonControlModal)
  // and saved on the group; the override makes this very send use it
  // immediately, before the context round-trip lands.
  const [groupLinkInput, setGroupLinkInput] = useState('');
  const [groupLinkOverride, setGroupLinkOverride] = useState('');
  const effectiveGroupWhatsAppLink = resolveGroupInviteLink(groupLinkOverride || groupWhatsAppLink);
  const handleSaveGroupWhatsAppLink = () => {
    const link = resolveGroupInviteLink(groupLinkInput);
    if (!link) {
      void Toast.show({
        text: _t(
          'رابط غير صالح — الصق رابط دعوة واتساب (chat.whatsapp.com/…)',
          'Invalid link — paste a WhatsApp invite link (chat.whatsapp.com/…)',
          'Ungültiger Link — WhatsApp-Einladungslink einfügen (chat.whatsapp.com/…)'
        ),
        duration: 'long'
      }).catch(() => {});
      return;
    }
    const groupId = associatedGroup?.id || lesson.groupId;
    if (groupId) updateGroup(groupId, { whatsAppGroupLink: link });
    setGroupLinkOverride(link);
    setGroupLinkInput('');
    void Toast.show({
      text: _t(
        '✅ رابط الجروب اتحفظ — الإرسال دلوقتي هيفتح الجروب على طول',
        '✅ Group link saved — sends will now open the group directly',
        '✅ Gruppen-Link gespeichert — das Senden öffnet die Gruppe jetzt direkt'
      ),
      duration: 'long'
    }).catch(() => {});
  };

  // Offline (in-person) lesson: lesson.type wins, group type is the
  // fallback for legacy lessons without a type (same rule as
  // aiMeetingExportService). Offline lessons have no recording.
  const isOfflineLesson = normTok21(lesson.type) === 'offline' || (!lesson.type && normTok21(associatedGroup?.type) === 'offline');

  // Check if the lesson/group operates on a cycle package (not per-lesson / single session)
  // If the group has sessionCount > 1 (e.g. 4, 8, 12 sessions), it is strictly a cycle package!
  const isPerLesson = Boolean(
    (associatedGroup && (
      associatedGroup.paymentCycle === 'per_lesson' ||
      associatedGroup.paymentModel === 'per_session' ||
      (associatedGroup.sessionCount !== undefined && associatedGroup.sessionCount <= 1)
    )) ||
    (!associatedGroup && (lesson.isQuickLesson || !lesson.totalSessionsInPackage || lesson.totalSessionsInPackage <= 1))
  );

  const hasCycle = !isPerLesson;
  const totalCycleSessions = (associatedGroup?.sessionCount && associatedGroup.sessionCount > 1) 
    ? associatedGroup.sessionCount 
    : (lesson.totalSessionsInPackage && lesson.totalSessionsInPackage > 1 ? lesson.totalSessionsInPackage : 4);

  // Find students associated with this lesson or group
  const allGroupStudents = useMemo(() => {
    // Review21: studentId wins — a 1:1 lesson carries the student's
    // groupId, and the whole group became report tabs / group-send
    // recipients for a private lesson.
    if (lesson.studentId) {
      return students.filter(s => !isGone21(s) && !isArchived21(s) && s.id === lesson.studentId);
    }
    return lesson.groupId ? students.filter(s => !isGone21(s) && !isArchived21(s) && s.groupId === lesson.groupId) : [];
  }, [lesson.groupId, lesson.studentId, students]);

  // Scheduled students for this lesson based on alternating week schedule (or students who have explicit recorded attendance)
  const groupStudents = useMemo(() => {
    if (!lesson.groupId && !lesson.studentId) return [];
    return allGroupStudents.filter(s => {
      // Review21: the named private student is always in their lesson,
      // whatever their alternating-week recurrence says.
      if (lesson.studentId && s.id === lesson.studentId) return true;
      // If student has explicit attendance record in this lesson, keep them!
      if (lesson.report?.studentAttendance?.[s.id] !== undefined) return true;
      if (!lesson.date) return true;
      return isStudentMatchingLessonWeek(s.scheduleRecurrence, lesson.date);
    });
  }, [allGroupStudents, lesson.groupId, lesson.studentId, lesson.date, lesson.report?.studentAttendance]);

  const isGroupLesson = (Boolean(lesson.groupId) || groupStudents.length > 0) && groupStudents.length > 1;

  // Tabs: 'individual' | 'bulk' - Default to individual student report so it speaks in singular directly to the parent
  const [activeTab, setActiveTab] = useState<'individual' | 'bulk'>('individual');

  const initialResolvedStudent = student || 
    students.find(s => (lesson.studentId && s.id === lesson.studentId) || (lesson.studentName && s.name && s.name.trim().toLowerCase() === lesson.studentName.trim().toLowerCase())) || 
    (groupStudents.length > 0 ? groupStudents[0] : (lesson.studentName ? ({
      id: lesson.studentId || lesson.id || 'quick_student',
      name: lesson.studentName,
      groupId: 'quick_group',
      parentName: lesson.quickParentName,
      parentPhone: lesson.quickParentPhone,
      studentPhone: lesson.quickStudentPhone,
      grade: lesson.grade || 'Grade 9',
      currency: profile.currency,
      notes: lesson.quickNotes || '',
      createdAt: lesson.date || new Date().toISOString(),
      documents: [],
      joinedDate: lesson.date || new Date().toISOString()
    } as unknown as Student) : undefined));

  const [selectedStudentId, setSelectedStudentId] = useState<string>(
    initialResolvedStudent?.id || ''
  );

  const activeStudent = students.find(s => s.id === selectedStudentId) || initialResolvedStudent;

  // Certificate PDF with the report (2026-12-01, Abdo: the certificate PDF
  // with his logo is sent with the parent report). Individual mode only —
  // one student, one certificate. The latest certificate record for this
  // student wins; if there is none, the one-tap prefill opens the create
  // flow for this student on the spot (same prefill as Idea 6).
  const [isSharingCertPdf, setIsSharingCertPdf] = useState(false);
  const [certCreatePrefill, setCertCreatePrefill] = useState<OneTapCertificatePrefill | null>(null);

  const latestStudentCertificate = useMemo(
    // F2: deleted (tombstoned) certificates are never shared.
    () => pickLatestStudentCertificate(certificates, activeStudent?.id),
    [certificates, activeStudent?.id]
  );

  // P2-2 (review 2026-12-02): the Award button shares the latest
  // certificate as-is — show its issue date in the button title, so an
  // old certificate from a past cycle is visible before it is shared.
  // (No reliable "current cycle" boundary exists on the record itself,
  // so the date is always shown and the teacher judges the staleness.)
  const latestCertDateStr = useMemo(() => {
    const c = latestStudentCertificate;
    if (!c) return '';
    const iso = c.issueDate || (c.createdAt ? new Date(c.createdAt).toISOString().slice(0, 10) : '');
    if (!iso) return '';
    return iso.split('-').reverse().join('.');
  }, [latestStudentCertificate]);

  // Parent portal link in the report (2026-12-01, Abdo: the portal link
  // belongs in the report). The link is read from the LOCAL token map at
  // send time (insertParentPortalLinkLineAtStudentData) — it only exists when the
  // student already has a token. portalLinkVersion re-reads the map after
  // a token is created from this screen.
  //
  // Docs-first resolution (2026-12-03): the local map has proven it can be
  // empty on-device even when the server docs are loaded (Youssef: the
  // report said "no link" although his token + snapshot exist on the
  // server) — never say "no link" while a server doc exists. The loaded
  // docs win; the local map stays as the fallback.
  const { tokens: portalTokenDocs, docsLoaded: portalDocsLoaded, error: portalDocsError } = useParentPortalTokens();
  const portalTokensByStudent = useMemo(() => {
    // Review20 fix3 (army18 P2-2): family-first canonical pick, not
    // last-doc-wins over the unordered Firestore list.
    const map = new Map<string, ParentPortalTokenDoc>();
    for (const [id, doc] of buildTokensByStudentMap(portalTokenDocs || [])) {
      if (!doc.revoked) map.set(id, doc);
    }
    return map;
  }, [portalTokenDocs]);
  const portalTokenForStudent = useCallback(
    (studentId: string): string | null => {
      // Archived/deleted = portal link revoked (StudentProfileModal
      // guard): a leftover token in the docs/local map must never be
      // shown, copied, or inserted into a report send. Creation was
      // already blocked; this closes display + both send paths, which
      // all resolve through here.
      const known = students.find(s => s.id === studentId)
        || (activeStudent?.id === studentId ? activeStudent : undefined);
      if (known && isGone21(known)) return null; // R32
      // Local-map fallback must return the TOKEN, not a built link — the
      // link builder below (and the send-time insert) wrap it as a token,
      // so returning a link double-wrapped it into a broken URL whenever
      // the server token docs had not loaded yet.
      const serverToken = portalTokensByStudent.get(studentId)?.token;
      if (serverToken) return serverToken;
      // Team30 #11: local fallback only before docs load / on load
      // failure — never over loaded server truth (revoked link).
      if (portalDocsLoaded && !portalDocsError) return null;
      return getLocalParentPortalToken(studentId);
    },
    [portalTokensByStudent, students, activeStudent, portalDocsLoaded, portalDocsError]
  );
  const portalLinkForStudent = useCallback(
    (studentId: string): string | null => {
      const token = portalTokenForStudent(studentId);
      return token ? buildParentPortalLink(getVercelPublicDomain(), token) : null;
    },
    [portalTokenForStudent]
  );
  const [portalLinkVersion, setPortalLinkVersion] = useState(0);
  const [isCreatingPortalLink, setIsCreatingPortalLink] = useState(false);
  const [portalLinkError, setPortalLinkError] = useState<string | null>(null);
  const [linkCopied, setLinkCopied] = useState(false);

  const activeStudentPortalLink = useMemo(() => {
    if (!activeStudent?.id) return null;
    return portalLinkForStudent(activeStudent.id);
  }, [activeStudent?.id, portalLinkVersion, portalLinkForStudent]);

  const bulkPortalCoverage = useMemo(() => {
    const withLink = groupStudents.filter(st => !!portalLinkForStudent(st.id)).length;
    return { withLink, total: groupStudents.length };
  }, [groupStudents, portalLinkVersion, portalLinkForStudent]);

  // P2-18 (review round 3): the preview above is a useMemo over
  // [activeStudent?.id, portalLinkVersion] — portalLinkVersion only grew
  // when a link was created from this screen, so a token arriving while
  // the modal is open (management page in another tab, a sync) left the
  // preview saying "no link" while the send itself re-reads the map and
  // ADDS the link. Re-read the map when it changes anywhere (storage
  // event), when the tab comes back to the foreground, and when the
  // window regains focus — the send already reads live at send time.
  useEffect(() => {
    const bump = () => setPortalLinkVersion((v) => v + 1);
    const onStorage = (e: StorageEvent) => {
      if (e.key === PARENT_PORTAL_TOKEN_MAP_KEY) bump();
    };
    const onVisibility = () => {
      if (!document.hidden) bump();
    };
    window.addEventListener('storage', onStorage);
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('focus', bump);
    return () => {
      window.removeEventListener('storage', onStorage);
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('focus', bump);
    };
  }, []);

  // Create the student's portal link on demand (user-initiated, never
  // inside the send — token creation is async Firestore + auth and must
  // never block or fail a send). Matches the StudentProfileModal pattern.
  const handleCreatePortalLink = async () => {
    if (!activeStudent?.id || isCreatingPortalLink) return;
    // Review20 pass2 #2: an archived student must never get a fresh
    // portal link from the report (archived = does not exist; the
    // archive sweep revoked their link on purpose).
    if (isArchived21(activeStudent) || isGone21(activeStudent)) {
      setPortalLinkError(
        _t('الطالب مؤرشف — رابط البوابة متوقف ولا يمكن إنشاء رابط جديد له.', 'This student is archived — the portal link is stopped and no new link can be created.', 'Dieser Schüler ist archiviert – der Portal-Link ist gestoppt.')
      );
      return;
    }
    setIsCreatingPortalLink(true);
    setPortalLinkError(null);
    try {
      await createParentPortalToken(activeStudent.id, { studentStatus: (activeStudent as { status?: string }).status, studentDeleted: isGone21(activeStudent), studentArchived: isArchived21(activeStudent) });
      // New link = no snapshot yet; publish so the parent sees data, not
      // an empty portal (createParentPortalToken also requests this —
      // the debounced pass collapses both into one).
      requestPortalRepublish();
      setPortalLinkVersion(v => v + 1);
    } catch (err: any) {
      // Review20 fix3 (broad P2-1): a partial error means a LIVE link
      // exists (an old duplicate could not be revoked). Adopt it —
      // publish + re-read the map so the link row/copy button appears —
      // and show the warning; never read as total creation failure.
      if (isParentPortalPartialError(err)) {
        requestPortalRepublish();
        setPortalLinkVersion(v => v + 1);
      }
      setPortalLinkError(
        err?.message || _t('تعذّر إنشاء الرابط', 'Could not create the link', 'Link konnte nicht erstellt werden')
      );
    } finally {
      setIsCreatingPortalLink(false);
    }
  };

  const handleCopyPortalLink = async () => {
    if (!activeStudentPortalLink) return;
    try {
      await navigator.clipboard.writeText(activeStudentPortalLink);
      setLinkCopied(true);
      setTimeout(() => setLinkCopied(false), 2000);
    } catch {
      const msg = _t('❌ تعذّر نسخ الرابط', '❌ Could not copy the link', '❌ Link konnte nicht kopiert werden');
      showAutoSavedNotice(msg, 3000);
      void Toast.show({ text: msg, duration: 'long' }).catch(() => {});
    }
  };

  // Dynamically compute the exact sequential session number strictly among NON-CANCELLED lessons
  const cycleResolution = useMemo(() => {
    return resolveLessonCycleNumber(lesson, getFullLessonsSnapshot(), {
      group: associatedGroup,
      student: activeStudent,
      students
    });
  }, [lesson, lessons, getFullLessonsSnapshot, associatedGroup, activeStudent, students]);

  // UNIFIED numbering (2026-12-11): show the STORED session number, not a recomputation.
  const currentSessionNumber = getLessonSessionNumber(lesson, getFullLessonsSnapshot(), {
    group: associatedGroup,
    student: activeStudent,
    students
  });

  // Helper to find previous homework from earlier lesson or lesson report
  const detectedPreviousHomework = React.useMemo(() => {
    if (lesson.report?.arabicPreviousHomework?.trim()) {
      return lesson.report.arabicPreviousHomework.trim();
    }
    if (lesson.report?.previousHomeworkDescription?.trim()) {
      return lesson.report.previousHomeworkDescription.trim();
    }

    // Review20 #4: time-guarded previous-homework lookup (pure helper
    // above) — a future lesson's homework is never "الواجب السابق".
    return findArabicReportPreviousHomework(
      lessons,
      lesson,
      lesson.groupId || activeStudent?.groupId,
      activeStudent?.id || lesson.studentId,
      activeStudent?.name || lesson.studentName
    );
  }, [lessons, lesson, activeStudent]);

  const [previousHomework, setPreviousHomework] = useState<string>(() => {
    return (
      lesson.report?.arabicPreviousHomework || 
      lesson.report?.previousHomeworkDescription || 
      detectedPreviousHomework || 
      ''
    );
  });

  // Sync if active student changes or detectedPreviousHomework changes when field is empty
  useEffect(() => {
    if (detectedPreviousHomework && !previousHomework) {
      setPreviousHomework(detectedPreviousHomework);
    }
  }, [detectedPreviousHomework]);
  // Team12: switching the report student kept the PREVIOUS student's
  // auto-filled previous-homework (only an empty field refilled).
  const prevHwStudentRef = React.useRef<string | undefined>(activeStudent?.id);
  useEffect(() => {
    if (prevHwStudentRef.current !== activeStudent?.id) {
      prevHwStudentRef.current = activeStudent?.id;
      setPreviousHomework(detectedPreviousHomework || '');
    }
  }, [activeStudent?.id, detectedPreviousHomework]);

  const parentName = activeStudent?.parentName || lesson.quickParentName || activeStudent?.name || lesson.studentName || 'ولي الأمر المحترم';
  
  // Resolve contact with smart fallback: phone or username
  const resolvedContact = resolveStudentWhatsAppContact(activeStudent, {
    quickParentPhone: lesson.quickParentPhone,
    quickStudentPhone: lesson.quickStudentPhone
  });
  const parentPhone = resolvedContact.contact;

  // Editable generated report
  const [copiedCodeInModal, setCopiedCodeInModal] = useState<boolean>(false);
  const [finalGeneratedText, setFinalGeneratedText] = useState<string>('');
  const [isManualEdited, setIsManualEdited] = useState<boolean>(false);
  const [reportStyle, setReportStyle] = useState<'egyptian' | 'standard' | 'concise' | 'student'>('egyptian');
  const [styleSeed, setStyleSeed] = useState<number>(0);

  // 2026-12-11 rebuild: no Grain text is injected into the parent report
  // any more. The old suggestion row inserted the teacher-approved Grain
  // summary (written by the removed title picker) or the regex-extracted
  // lesson summary into the message and into "ما تم شرحه" — the same
  // wrong-text source Abdo re-scoped away. The parent message now uses
  // only what is in the lesson report: his own text, or the reviewed AI
  // lecture summary he applied there.

  // Local editable copy of the report — declared before first use (TS2448:
  // explanationFieldText below reads it during render).
  const [localReport, setLocalReport] = useState<LessonReport>(() => ({ ...(lesson.report || {}) }));

  // Raw 'what was explained' field value (before the lesson.topic fallback
  // that resolveTaughtTodayTopic applies for the generated report text).
  const explanationFieldText = localReport?.arabicTopicsExplained ?? lesson.report?.arabicTopicsExplained ?? '';

  const persistExplanationField = (nextText: string) => {
    const updatedReport: LessonReport = {
      ...(localReport || lesson.report || {}),
      arabicTopicsExplained: nextText
    };
    setLocalReport(updatedReport);
    if (lesson.id) {
      // Grades/level nudge gate (OLD-GRADES-NUDGE): the blur-save used to
      // persist straight past the gate — a report could be saved with
      // empty Grades/Level sections. The text stays in the local form;
      // only the persistence defers until Skip / grades are added.
      if (deferSaveIfGradesMissing(updatedReport, { kind: 'explanation', report: updatedReport })) return;
      // P2-12 (review round 3): the absent-strip lived only in
      // saveLessonReport, so updateLesson wrote the unstripped report
      // into state first — a momentary state with an absent student's
      // grades that a listener (P2P sync, portal publisher) could read.
      // Strip before ANY write.
      const reportToWrite = stripAbsentStudentGradesFromReport(updatedReport);
      updateLesson(lesson.id, { report: reportToWrite });
      saveLessonReport(lesson.id, reportToWrite);
    }
  };

  const [recordingLink, setRecordingLink] = useState<string>(
    lesson.report?.recordingLink || lesson.recordingLink || lesson.grainMeta?.recordingUrl || ''
  );
  const [recordingLink2, setRecordingLink2] = useState<string>(
    lesson.report?.recordingLink2 || lesson.recordingLink2 || lesson.grainMeta?.recordingUrlPart2 || ''
  );
  // Grain -> YouTube / Dailymotion mirrors (2026-12-05): complete
  // mirrors for this lesson (and the selected multi-lesson lessons),
  // loaded one-shot below. The SENT report text uses the resolved
  // links; the stored lesson/report links and the inputs above always
  // keep the Grain URL.
  const [recordingMirrors, setRecordingMirrors] = useState<Map<string, RecordingMirror>>(
    () => new Map()
  );
  // Mirror provider (Dailymotion mirror, 2026-12-05): which provider's
  // URL the resolved links carry — loaded once on mount from
  // mirror_settings (default 'youtube', Server 1 — S4, sixth-pass
  // 2026-12-07; 'both' maps to YouTube for the single link — see
  // resolveMirrorPrimaryProvider). A failed load keeps the default;
  // the report never breaks on settings.
  const [mirrorPrimaryProvider, setMirrorPrimaryProvider] = useState<'youtube' | 'dailymotion'>(
    'youtube'
  );
  // Channel links in the report (Abdo 2026-12-10): Telegram group
  // channel + YouTube playlist, with emojis, after the recording
  // links. Telegram invite is per family (individual = own link,
  // bulk = only when identical for everyone); YouTube = the group's
  // playlist from mirror data. Missing links are omitted silently.
  const [telegramInvites, setTelegramInvites] = useState<TelegramInviteLinks>({
    byStudent: {},
    unanimous: ''
  });
  const telegramStudentIdsKey = (groupStudents.length ? groupStudents : activeStudent ? [activeStudent] : [])
    .map((st) => st.id)
    .join(',');
  useEffect(() => {
    let cancelled = false;
    const ids = telegramStudentIdsKey ? telegramStudentIdsKey.split(',') : [];
    if (!ids.length) return;
    void loadTelegramInviteLinks({
      groupId: lesson.groupId,
      groupName: associatedGroup?.name || lesson.title,
      studentIds: ids
    }).then((links) => {
      if (!cancelled) setTelegramInvites(links);
    });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lesson.groupId, telegramStudentIdsKey]);
  const youtubePlaylistUrl = useMemo(
    () =>
      resolveYoutubePlaylistUrl(recordingMirrors, [
        lesson.grainMeta?.recordingId,
        lesson.grainMeta?.recordingIdPart2
      ]),
    [recordingMirrors, lesson.grainMeta]
  );
  const channelLinksSection = (lang: 'ar' | 'en' | 'de', bulk: boolean): string =>
    // Offline lessons have no recordings/channels (Abdo 2026-12-15).
    isOfflineLesson ? '' : formatReportChannelLinks({
      telegramUrl: bulk
        ? telegramInvites.unanimous
        : (activeStudent?.id ? telegramInvites.byStudent[activeStudent.id] : '') ||
          telegramInvites.unanimous,
      youtubeUrl: youtubePlaylistUrl,
      lang
    });
  useEffect(() => {
    let cancelled = false;
    void loadMirrorProvider()
      .then((settings) => {
        if (!cancelled) setMirrorPrimaryProvider(resolveMirrorPrimaryProvider(settings.provider));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);
  // Resolved links for the report text: the primary provider's URL when
  // this slot's Grain recording has a complete mirror on it, the other
  // provider's URL when only that one is complete, the Grain URL
  // otherwise. (evaluateParentRecordingSlot already allows external
  // YouTube links, so a resolved link passes the same parent-safety
  // gate as before.)
  const resolvedRecordingLink = useMemo(
    () =>
      resolveRecordingUrlWithMirror({
        currentUrl: recordingLink,
        grainRecordingUrl: lesson.grainMeta?.recordingUrl,
        grainRecordingId: lesson.grainMeta?.recordingId,
        mirrors: recordingMirrors,
        primaryProvider: mirrorPrimaryProvider
      }),
    [recordingLink, lesson.grainMeta, recordingMirrors, mirrorPrimaryProvider]
  );
  const resolvedRecordingLink2 = useMemo(
    () =>
      resolveRecordingUrlWithMirror({
        currentUrl: recordingLink2,
        grainRecordingUrl: lesson.grainMeta?.recordingUrlPart2,
        grainRecordingId: lesson.grainMeta?.recordingIdPart2,
        mirrors: recordingMirrors,
        primaryProvider: mirrorPrimaryProvider
      }),
    [recordingLink2, lesson.grainMeta, recordingMirrors, mirrorPrimaryProvider]
  );
  const [showRecordingLink2, setShowRecordingLink2] = useState<boolean>(
    Boolean(lesson.report?.recordingLink2 || lesson.recordingLink2 || lesson.grainMeta?.recordingUrlPart2)
  );
  // Offline lessons show a "no recording" placeholder instead of the link
  // input; the teacher can still reveal the input to paste a link if one
  // exists (redesign: offline variant).
  const [showRecordingInput, setShowRecordingInput] = useState<boolean>(false);
  // Pass10 P3-4: sequenced toast + persistent live region (was a
  // boolean + bare timer; repeat saves never re-announced).
  const { toastMsg: autoSavedNotice, showToast: showAutoSavedNotice } = useLocalToast(2500);
  // Grades/level nudge (NON-BLOCKING, OLD-GRADES-NUDGE): same reminder as
  // the lesson-report form, shared helper src/utils/gradesNudge.ts. This
  // modal's saves bypass handleSaveReport, so the gate lives here — in
  // deferSaveIfGradesMissing below, shared by persistRecordings, the
  // explanation blur-save (persistExplanationField) and the attendance
  // tap-save (handleStudentAttendanceChange). A deferred save waits here
  // until the teacher taps Skip (runs it) or "Add grades" (drops it).
  const [gradesNudge, setGradesNudge] = useState<{ students: ReportGradesGap[] } | null>(null);
  const gradesNudgeSkippedRef = React.useRef(false);
  // P1-2 (review round 3): the deferred saves are a PER-KIND queue, not
  // one slot — a single slot let a deferred recordings save overwrite a
  // deferred attendance save (the attendance tap was silently lost), and
  // Skip replayed a stale snapshot over a newer saved report. One pending
  // per kind, latest per kind wins; Skip drains them all (direct report
  // saves first, then recordings) and ignores entries deferred before
  // the last successful save.
  const pendingPersistRef = React.useRef(createPendingPersistQueue());
  // Monotonic save sequence: stamped whenever a save succeeds — at
  // gate-pass time here, or when a newer saved report arrives via
  // lesson.report (report-form save, or a P2P-synced save from another
  // device; see the sync effect below). A pending deferred before the
  // last successful save is stale and Skip ignores it.
  const saveSeqRef = React.useRef(0);
  const lastSeenSavedReportRef = React.useRef<string | null>(null);

  // Grades/level nudge gate (NON-BLOCKING, OLD-GRADES-NUDGE) — the single
  // check every save path in this modal funnels through. Returns true when
  // the save was deferred: the pending save is kept in the per-kind queue
  // (pendingPersistRef) and the banner is shown; Skip runs all pendings,
  // "Add grades" drops them. Local UI state (setLocalReport /
  // setLocalAttendance) is updated by the caller BEFORE this call — only
  // the persistence is deferred, so the teacher never loses what they
  // typed or tapped. When the gate PASSES (grades present), the save about
  // to run supersedes anything deferred earlier — the queue is cleared,
  // the save sequence is stamped and the banner hides, so no stale Skip
  // is left behind (P1-2).
  function deferSaveIfGradesMissing(
    report: LessonReport,
    pending: {
      kind: 'recordings' | 'explanation' | 'attendance';
      r1?: string;
      r2?: string;
      currentText?: string;
      report?: LessonReport;
    }
  ): boolean {
    if (gradesNudgeSkippedRef.current) return false;
    const nudgeStudents = groupStudents.length > 0
      ? groupStudents
      : (activeStudent ? [activeStudent] : []);
    const gaps = getMissingGradesGapsForReport(nudgeStudents, report);
    if (gaps.length === 0) {
      saveSeqRef.current += 1;
      pendingPersistRef.current.clear();
      setGradesNudge(null);
      return false;
    }
    pendingPersistRef.current.defer(pending, saveSeqRef.current);
    setGradesNudge({ students: gaps });
    return true;
  }
  const [teacherVerifiedPublicSlot1, setTeacherVerifiedPublicSlot1] = useState<boolean>(
    Boolean(
      lesson.grainMeta?.shareAccessClassification === 'public_access_verified' ||
      lesson.report?.grainMeta?.shareAccessClassification === 'public_access_verified'
    )
  );
  const [teacherVerifiedPublicSlot2, setTeacherVerifiedPublicSlot2] = useState<boolean>(
    Boolean(
      lesson.grainMeta?.shareAccessClassificationPart2 === 'public_access_verified' ||
      lesson.report?.grainMeta?.shareAccessClassificationPart2 === 'public_access_verified'
    )
  );

  // Part 11: Multi-Lesson Selection State (Sorted Newest first -> Oldest last)
  const [showMultiLessonSelector, setShowMultiLessonSelector] = useState<boolean>(false);
  const [selectedMultiLessonIds, setSelectedMultiLessonIds] = useState<string[]>([lesson.id]);
  const [multiLessonSearchQuery, setMultiLessonSearchQuery] = useState<string>('');
  const [multiLessonRecordingFilter, setMultiLessonRecordingFilter] = useState<'all' | 'with_recording' | 'without_recording'>('all');

  const candidateStudentOrGroupLessons = useMemo(() => {
    const allList = lessons || [];
    const filtered = allList.filter((l) => {
      if (l.id === lesson.id) return true;
      if (isGone21(l) || normTok21(l.status) === 'cancelled') return false; // CrossB+R32: gone/cancelled recordings are not candidates
      // Review21: private lessons of classmates (same groupId) are not
      // candidates for this report's multi-lesson/recording pick.
      if (!l.studentId && !lesson.studentId && lesson.groupId && l.groupId === lesson.groupId) return true;
      if (activeStudent?.id && (l.studentId === activeStudent.id || l.attendance?.[activeStudent.id] || l.report?.studentAttendance?.[activeStudent.id])) {
        return true;
      }
      if (lesson.studentId && l.studentId === lesson.studentId) return true;
      return false;
    });
    return sortLessonsNewestFirst(filtered);
  }, [lessons, lesson.id, lesson.groupId, lesson.studentId, activeStudent?.id]);

  const filteredMultiLessons = useMemo(() => {
    const q = multiLessonSearchQuery.trim().toLowerCase();
    return candidateStudentOrGroupLessons.filter((l) => {
      const hasRec = Boolean(
        (l.recordingLink || l.report?.recordingLink || l.recordingLink2 || l.report?.recordingLink2 || l.grainMeta?.recordingUrl)?.trim()
      );
      if (multiLessonRecordingFilter === 'with_recording' && !hasRec) return false;
      if (multiLessonRecordingFilter === 'without_recording' && hasRec) return false;
      if (!q) return true;
      const topic = resolveTaughtTodayTopic(l, l.report).text || l.title || '';
      const hay = `${l.date || ''} ${l.time || ''} ${topic} ${l.groupName || ''} ${l.studentName || ''}`.toLowerCase();
      return hay.includes(q);
    });
  }, [candidateStudentOrGroupLessons, multiLessonSearchQuery, multiLessonRecordingFilter]);

  const multiLessonReportResult = useMemo(() => {
    if (selectedMultiLessonIds.length <= 1) return null;
    const picked = candidateStudentOrGroupLessons.filter((l) => selectedMultiLessonIds.includes(l.id));
    if (picked.length <= 1) return null;
    // Dailymotion mirror (2026-12-05): the multi-lesson links use the
    // same Settings provider as the single-lesson links above.
    return buildMultiLessonParentReportData({
      lessons: picked,
      targetStudent: activeTab === 'individual' ? activeStudent : null,
      allGroupStudents,
      language: reportLanguage === 'de' ? 'de' : reportLanguage === 'en' ? 'en' : 'ar',
      recordingMirrors,
      primaryProvider: mirrorPrimaryProvider
    });
  }, [selectedMultiLessonIds, candidateStudentOrGroupLessons, activeTab, activeStudent, allGroupStudents, reportLanguage, recordingMirrors, mirrorPrimaryProvider]);

  // Load the YouTube / Dailymotion mirrors for this lesson + the selected multi-lesson
  // lessons (one-shot, <=20 reads). Re-runs when the lesson's Grain ids
  // or the selection change; a failed lookup leaves the Grain links.
  useEffect(() => {
    const ids: string[] = [];
    const pushLessonIds = (les: Lesson) => {
      const g1 = String(les.grainMeta?.recordingId || '').trim();
      const g2 = String(les.grainMeta?.recordingIdPart2 || '').trim();
      if (g1) ids.push(g1);
      if (g2) ids.push(g2);
    };
    pushLessonIds(lesson);
    if (selectedMultiLessonIds.length > 1) {
      for (const l of candidateStudentOrGroupLessons || []) {
        if (selectedMultiLessonIds.includes(l.id)) pushLessonIds(l);
      }
    }
    const unique = Array.from(new Set(ids)).slice(0, 20);
    if (unique.length === 0) return;
    let cancelled = false;
    void loadRecordingMirrors(unique)
      .then((found) => {
        if (!cancelled && found.size > 0) setRecordingMirrors(found);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [lesson.id, lesson.grainMeta, selectedMultiLessonIds, candidateStudentOrGroupLessons]);

  // S12 (sixth pass): the absent-names flag is report CONTENT, so it is
  // owned by AppContext and synced in the settings record — the same
  // group report built on either paired device now lists the same names.
  // (The old per-device localStorage key stays as the local mirror.)

  // Local student attendance state for real-time toggling & syncing
  const [localAttendance, setLocalAttendance] = useState<Record<string, 'present' | 'late' | 'absent'>>(() => {
    return { ...(lesson.report?.studentAttendance || {}) };
  });

  useEffect(() => {
    if (lesson.report) {
      // P1-2: a newer saved report arriving here (report-form save, or a
      // P2P-synced save from another device) supersedes anything deferred
      // before it — stamp the save sequence so Skip ignores those stale
      // pendings instead of replaying them over the newer report. Own
      // saves stamp the sequence at gate-pass time already; stamping
      // again here is harmless (the sequence only moves forward).
      // Fingerprint is content-based (stableStringify: key order does
      // not matter), so a mere object-identity change with identical
      // content does not falsely stale a pending.
      const fingerprint = stableStringify(lesson.report);
      if (lastSeenSavedReportRef.current !== fingerprint) {
        lastSeenSavedReportRef.current = fingerprint;
        saveSeqRef.current += 1;
      }
      setLocalReport(prev => ({ ...prev, ...lesson.report }));
      if (lesson.report.studentAttendance) {
        setLocalAttendance(prev => ({ ...prev, ...lesson.report?.studentAttendance }));
      }
    }
  }, [lesson.report]);

  const handleStudentAttendanceChange = (studentId: string, status: 'present' | 'late' | 'absent') => {
    const keysToUpdate = [studentId];
    if (activeStudent?.id && !keysToUpdate.includes(activeStudent.id)) keysToUpdate.push(activeStudent.id);
    if (lesson.studentId && !keysToUpdate.includes(lesson.studentId)) keysToUpdate.push(lesson.studentId);
    if (!lesson.groupId && !keysToUpdate.includes('single')) keysToUpdate.push('single');

    setLocalAttendance(prev => {
      const next = { ...prev };
      keysToUpdate.forEach(k => { next[k] = status; });
      return next;
    });
    setIsManualEdited(false);

    const currentReport = localReport || lesson.report || {};
    const updatedStudentAttendance = {
      ...(currentReport.studentAttendance || {})
    };
    keysToUpdate.forEach(k => { updatedStudentAttendance[k] = status; });

    const updatedHwDone = { ...(currentReport.studentHomeworkDone || {}) };
    const updatedDict = { ...(currentReport.studentDictationGrade || {}) };
    const updatedExam = { ...(currentReport.studentExamGrade || {}) };

    if (status === 'absent') {
      keysToUpdate.forEach(k => {
        delete updatedHwDone[k];
        delete updatedDict[k];
        delete updatedExam[k];
      });
    }

    const updatedReport: LessonReport = {
      ...currentReport,
      attendanceStatus: status,
      studentAttendance: updatedStudentAttendance,
      studentHomeworkDone: updatedHwDone,
      studentDictationGrade: updatedDict,
      studentExamGrade: updatedExam
    };

    setLocalReport(updatedReport);

    if (lesson.id) {
      // Grades/level nudge gate (OLD-GRADES-NUDGE): the attendance
      // tap-save used to persist straight past the gate, like the
      // explanation blur-save. The tap stays visible in the local UI;
      // only the persistence defers until Skip / grades are added.
      if (deferSaveIfGradesMissing(updatedReport, { kind: 'attendance', report: updatedReport })) return;
      // P2-12 (review round 3): strip before ANY write — see
      // persistExplanationField above.
      const reportToWrite = stripAbsentStudentGradesFromReport(updatedReport);
      updateLesson(lesson.id, {
        report: reportToWrite
      });
      saveLessonReport(lesson.id, reportToWrite);
    }
  };

  // Auto save recording links directly to lists & lesson database
  const persistRecordings = React.useCallback((r1?: string, r2?: string, currentText?: string) => {
    const raw1 = r1 !== undefined ? r1 : recordingLink;
    const raw2 = r2 !== undefined ? r2 : recordingLink2;
    const textToCheck = currentText !== undefined ? currentText : finalGeneratedText;

    // Grades/level nudge (NON-BLOCKING, OLD-GRADES-NUDGE): this save
    // bypasses LessonControlModal.handleSaveReport, so without this gate a
    // report could go out with empty Grades + Level sections in the parent
    // portal. Same shared check as the form (gradesNudge.ts) — via
    // deferSaveIfGradesMissing, which the explanation blur-save and the
    // attendance tap-save also use. Defer this save only — "تخطي" runs the
    // pending save below.
    if (deferSaveIfGradesMissing(
      { ...(lesson.report || {}), ...(localReport || {}) },
      { kind: 'recordings', r1, r2, currentText }
    )) return;
    let finalR1 = raw1.trim();
    let finalR2 = raw2.trim();

    // If direct link field is empty, detect video recording links from custom edited message.
    // P19 (fifth-pass 2026-12-07): ONLY a URL on a recording host
    // (grain/zoom/youtube/loom/vimeo) may be auto-saved as the recording
    // link — the old catch-all took the first URL of any kind, so a
    // pasted worksheet / LearningApps / Drive material link became the
    // lesson's "recording". No recording-host URL => no auto-save.
    if (!finalR1 && textToCheck) {
      // Review 12 #15: exclude the part-2 link (field + grainMeta) so
      // it is never harvested into the part-1 slot; join/playlist
      // links are skipped inside the picker.
      const match = pickRecordingLinkFromMessageText(textToCheck, [
        finalR2,
        lesson.grainMeta?.recordingUrlPart2
      ]);

      if (match) {
        finalR1 = match;
        setRecordingLink(match);
      }
    }

    const rec1 = finalR1 || undefined;
    const rec2 = finalR2 || undefined;

    // P2-12 (review round 3): strip absent-student grades before ANY
    // write — the strip lived only in saveLessonReport, so updateLesson
    // wrote the unstripped report into state first. Both literals keep
    // the P1-2 local-report spread: a recordings save must not wipe local
    // edits from the stored report.
    updateLesson(lesson.id, {
      recordingLink: rec1,
      recordingLink2: rec2,
      report: stripAbsentStudentGradesFromReport({
        ...(lesson.report || {}),
        // P1-2: spread the modal's local report — without it a recordings
        // save built from lesson.report alone wiped local edits (an
        // attendance tap / explanation text deferred earlier) from the
        // stored report while the UI and the sent text still showed them.
        ...(localReport || {}),
        onlineHomeworkAssignmentId: localReport?.onlineHomeworkAssignmentId ?? lesson.report?.onlineHomeworkAssignmentId,
        onlineHomeworkShortId: localReport?.onlineHomeworkShortId ?? lesson.report?.onlineHomeworkShortId,
        onlineHomeworkTitle: localReport?.onlineHomeworkTitle ?? lesson.report?.onlineHomeworkTitle,
        recordingLink: rec1,
        recordingLink2: rec2,
        arabicFullGeneratedReport: textToCheck,
        arabicPreviousHomework: previousHomework.trim() || undefined,
        previousHomeworkDescription: previousHomework.trim() || undefined
      })
    });

    saveLessonReport(lesson.id, stripAbsentStudentGradesFromReport({
      ...(lesson.report || {}),
      // P1-2: same local-report spread as the updateLesson above — a
      // recordings save must not wipe local edits from the stored report.
      ...(localReport || {}),
      onlineHomeworkAssignmentId: localReport?.onlineHomeworkAssignmentId ?? lesson.report?.onlineHomeworkAssignmentId,
      onlineHomeworkShortId: localReport?.onlineHomeworkShortId ?? lesson.report?.onlineHomeworkShortId,
      onlineHomeworkTitle: localReport?.onlineHomeworkTitle ?? lesson.report?.onlineHomeworkTitle,
      recordingLink: rec1,
      recordingLink2: rec2,
      arabicFullGeneratedReport: textToCheck,
      arabicPreviousHomework: previousHomework.trim() || undefined,
      previousHomeworkDescription: previousHomework.trim() || undefined
    }));

    if (onSaveReport) {
      onSaveReport(textToCheck, {
        recordingLink: rec1,
        recordingLink2: rec2,
        arabicPreviousHomework: previousHomework.trim() || undefined,
        previousHomeworkDescription: previousHomework.trim() || undefined
      });
    }

    showAutoSavedNotice(_t('تم الحفظ في القوائم تلقائياً ✓', 'Saved to lists ✓', 'Gespeichert ✓'), 2500);
  }, [lesson.id, lesson.report, localReport, groupStudents, activeStudent, recordingLink, recordingLink2, finalGeneratedText, previousHomework, updateLesson, saveLessonReport, onSaveReport, _t, showAutoSavedNotice]);

  // Grades/level nudge actions (NON-BLOCKING): Skip runs ALL deferred
  // saves — direct report saves first (in deferral order), then
  // recordings — then re-arms the nudge for the next save, same as the
  // report form, where a successful save clears the skip. Pendings
  // deferred before the last successful save are stale and ignored:
  // replaying them would write the old snapshot over the newer report.
  // "Add grades" only dismisses the banner and drops the deferred saves;
  // the teacher adds the grades from the report form (back-to-report) and
  // the next save attempt nudges again if grades are still missing.
  const handleGradesNudgeSkip = () => {
    gradesNudgeSkippedRef.current = true;
    setGradesNudge(null);
    const pendings = pendingPersistRef.current.drain(saveSeqRef.current);
    for (const pending of pendings) {
      if (pending.kind === 'recordings') {
        persistRecordings(pending.r1, pending.r2, pending.currentText);
      } else if (pending.report && lesson.id) {
        // Deferred explanation / attendance save: the report snapshot was
        // kept at defer time; run the same direct persist it skipped.
        updateLesson(lesson.id, { report: pending.report });
        saveLessonReport(lesson.id, pending.report);
      }
    }
    gradesNudgeSkippedRef.current = false;
  };
  const handleGradesNudgeDismiss = () => {
    pendingPersistRef.current.clear();
    setGradesNudge(null);
  };

  // Debounce-sync recording link updates automatically to the list
  useEffect(() => {
    const timer = setTimeout(() => {
      const currentR1 = lesson.recordingLink || lesson.report?.recordingLink || '';
      const currentR2 = lesson.recordingLink2 || lesson.report?.recordingLink2 || '';
      if (recordingLink.trim() !== currentR1.trim() || recordingLink2.trim() !== currentR2.trim()) {
        persistRecordings();
      }
    }, 450);
    return () => clearTimeout(timer);
  }, [recordingLink, recordingLink2, persistRecordings, lesson.recordingLink, lesson.report?.recordingLink, lesson.recordingLink2, lesson.report?.recordingLink2]);

  // Part 2 (FIX-1): Verify whether a recording link is safe and publicly accessible for parents
  const evaluateParentRecordingSlot = React.useCallback(
    (rawUrl: string, slot: 'recordingLink' | 'recordingLink2') => {
      const trimmed = rawUrl.trim();
      if (!trimmed) {
        return {
          allowedForParent: false,
          classification: 'link_unavailable' as const,
          isZoomLink: false,
          isGrainLink: false,
          url: ''
        };
      }
      if (normalizeZoomMeetingUrl(trimmed) !== null) {
        return {
          allowedForParent: false,
          classification: 'link_unavailable' as const,
          isZoomLink: true,
          isGrainLink: false,
          url: trimmed
        };
      }
      if (isGrainRecordingUrl(trimmed)) {
        const teacherVerified = slot === 'recordingLink2' ? teacherVerifiedPublicSlot2 : teacherVerifiedPublicSlot1;
        const baseClass = getLessonRecordingShareClassification(
          {
            ...lesson,
            recordingLink: slot === 'recordingLink' ? trimmed : lesson.recordingLink,
            recordingLink2: slot === 'recordingLink2' ? trimmed : lesson.recordingLink2
          },
          slot
        );
        const effectiveClass = teacherVerified
          ? 'public_access_verified'
          : baseClass === 'public_access_verified'
          ? 'public_access_verified'
          : classifyGrainRecordingShareAccess({
              recordingUrl: trimmed,
              public_url: trimmed.includes('/share/') ? trimmed : null,
              share_state: teacherVerified ? 'public' : undefined,
              teacherVerifiedPublic: teacherVerified
            }).classification;
        return {
          allowedForParent: effectiveClass === 'public_access_verified',
          classification: effectiveClass,
          isZoomLink: false,
          isGrainLink: true,
          url: trimmed
        };
      }
      // External non-Grain / non-Zoom link (e.g., YouTube/Drive explicitly pasted by teacher)
      const isForbiddenApiOrRaw = /\/_\/public-api\/|\/transcript|\.mp4($|\?)|\.webm($|\?)/i.test(trimmed);
      return {
        allowedForParent: !isForbiddenApiOrRaw,
        classification: isForbiddenApiOrRaw ? ('link_unavailable' as const) : ('public_access_verified' as const),
        isZoomLink: false,
        isGrainLink: false,
        url: trimmed
      };
    },
    [lesson, teacherVerifiedPublicSlot1, teacherVerifiedPublicSlot2]
  );

  // Redesign (removal #8): the three recording-warning paragraphs are one
  // status dot per slot. Tapping a Grain dot IS the confirmation that the
  // link is public for parents (toggles the same grainMeta classification
  // the old checkbox wrote). Zoom links stay red and un-tappable — they
  // are never sent as recordings.
  const toggleRecordingPublicConfirm = (slot: 'recordingLink' | 'recordingLink2') => {
    const isSlot2 = slot === 'recordingLink2';
    const currentlyVerified = isSlot2 ? teacherVerifiedPublicSlot2 : teacherVerifiedPublicSlot1;
    const next = !currentlyVerified;
    if (isSlot2) setTeacherVerifiedPublicSlot2(next); else setTeacherVerifiedPublicSlot1(next);
    setIsManualEdited(false);
    if (lesson.id && updateLesson && lesson.grainMeta) {
      updateLesson(lesson.id, {
        grainMeta: {
          ...lesson.grainMeta,
          ...(isSlot2
            ? { shareAccessClassificationPart2: next ? 'public_access_verified' : 'workspace_only' }
            : { shareAccessClassification: next ? 'public_access_verified' : 'workspace_only' })
        }
      });
    }
  };

  const renderRecordingStatusDot = (rawUrl: string, slot: 'recordingLink' | 'recordingLink2') => {
    const trimmed = rawUrl.trim();
    if (!trimmed) {
      return (
        <span
          className="w-3 h-3 rounded-full bg-slate-300 dark:bg-slate-600 shrink-0 shadow-[0_0_0_3px_rgba(148,163,184,0.15)]"
          title={_t('لا يوجد رابط تسجيل', 'No recording link', 'Kein Aufnahmelink')}
        />
      );
    }
    const ev = evaluateParentRecordingSlot(rawUrl, slot);
    if (ev.isZoomLink) {
      return (
        <span
          className="w-3 h-3 rounded-full bg-red-500 shrink-0 shadow-[0_0_0_3px_rgba(239,68,68,0.2)]"
          title={_t('رابط Zoom لا يُرسل كرابط تسجيل لولي الأمر', 'Zoom links are not sent to parents as recordings', 'Zoom-Links werden nicht an Eltern gesendet')}
        />
      );
    }
    if (ev.isGrainLink) {
      const verified = ev.allowedForParent;
      return (
        <button
          type="button"
          onClick={() => toggleRecordingPublicConfirm(slot)}
          className={`w-3 h-3 rounded-full shrink-0 cursor-pointer ${verified ? 'bg-emerald-500 shadow-[0_0_0_3px_rgba(16,185,129,0.2)]' : 'bg-amber-500 shadow-[0_0_0_3px_rgba(245,158,11,0.25)]'}`}
          title={verified
            ? _t('رابط Grain عام ومؤكد — اضغط لإلغاء التأكيد', 'Public Grain link verified — tap to un-verify', 'Öffentlicher Grain-Link bestätigt — tippen zum Aufheben')
            : _t('اضغط للتأكيد أن الرابط عام لولي الأمر', 'Tap to confirm the link is public for parents', 'Tippen, um öffentlichen Zugang zu bestätigen')}
        />
      );
    }
    return (
      <span
        className="w-3 h-3 rounded-full bg-emerald-500 shrink-0 shadow-[0_0_0_3px_rgba(16,185,129,0.2)]"
        title={_t('رابط خارجي يُرسل لولي الأمر', 'External link sent to parents', 'Externer Link wird an Eltern gesendet')}
      />
    );
  };

  // Helper to format recording link(s) for the Arabic report (strictly excluding non-public Grain or Zoom links)
  const formatRecordingsArabic = (link1: string, link2: string): string => {
    const eval1 = evaluateParentRecordingSlot(link1, 'recordingLink');
    const eval2 = evaluateParentRecordingSlot(link2, 'recordingLink2');
    const l1 = eval1.allowedForParent ? eval1.url : '';
    const l2 = eval2.allowedForParent ? eval2.url : '';
    if (l1 && l2) {
      return `\n\n🎥 تسجيلات الحصة (جزئين):\n• الجزء الأول: ${l1}\n• الجزء الثاني: ${l2}`;
    }
    if (l1) {
      return `\n\n🎥 رابط تسجيل الحصة:\n${l1}`;
    }
    if (l2) {
      return `\n\n🎥 رابط تسجيل الحصة:\n${l2}`;
    }
    return '';
  };

  const formatRecordingsByLang = (link1: string, link2: string, lang: 'ar' | 'en' | 'de'): string => {
    if (lang === 'ar') return formatRecordingsArabic(link1, link2);
    const eval1 = evaluateParentRecordingSlot(link1, 'recordingLink');
    const eval2 = evaluateParentRecordingSlot(link2, 'recordingLink2');
    const l1 = eval1.allowedForParent ? eval1.url : '';
    const l2 = eval2.allowedForParent ? eval2.url : '';
    if (lang === 'de') {
      if (l1 && l2) {
        return `\n\n🎥 Unterrichtsaufnahmen (2 Teile):\n• Teil 1: ${l1}\n• Teil 2: ${l2}`;
      }
      if (l1) return `\n\n🎥 Unterrichtsaufnahme:\n${l1}`;
      if (l2) return `\n\n🎥 Unterrichtsaufnahme:\n${l2}`;
      return '';
    }
    if (l1 && l2) {
      return `\n\n🎥 Lesson Recordings (2 Parts):\n• Part 1: ${l1}\n• Part 2: ${l2}`;
    }
    if (l1) return `\n\n🎥 Lesson Recording:\n${l1}`;
    if (l2) return `\n\n🎥 Lesson Recording:\n${l2}`;
    return '';
  };

  const taughtTodayInfo = useMemo(() => resolveTaughtTodayTopic(lesson, localReport), [lesson, localReport]);
  const homeworkInfo = useMemo(
    () => resolveReportHomework(lesson.report, localReport, reportLanguage === 'en' || reportLanguage === 'de' ? reportLanguage : 'ar'),
    [lesson.report, localReport, reportLanguage]
  );

  // Resolve Current Lesson Online Homework (verified live; never shares invalid/deleted/revoked short links)
  const effectiveCurrentReport = useMemo<Partial<LessonReport>>(
    () => ({ ...(lesson.report || {}), ...(localReport || {}) }),
    [lesson.report, localReport]
  );

  const currentOnlineHwInfo = useMemo(() => {
    if (!effectiveCurrentReport.onlineHomeworkAssignmentId?.trim()) return null;
    return resolveLinkedOnlineHomeworkForLesson(
      { ...lesson, report: effectiveCurrentReport as LessonReport },
      syncedAssignments,
      { currentOwnerUid }
    );
  }, [lesson, effectiveCurrentReport, syncedAssignments, currentOwnerUid]);

  // P2 (2026-12-08): if the explicitly linked assignment is missing from
  // the local list, pull once from the cloud before the share text is
  // built without it — a cloud-existing homework must appear in the
  // report, not silently drop out as "not found".
  const homeworkRefreshAttemptedRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    const linkedId = (effectiveCurrentReport.onlineHomeworkAssignmentId || '').trim();
    if (!linkedId || currentOnlineHwInfo?.assignment) return;
    if (homeworkRefreshAttemptedRef.current.has(linkedId)) return;
    homeworkRefreshAttemptedRef.current.add(linkedId);
    void refreshHomeworkAssignments();
  }, [effectiveCurrentReport.onlineHomeworkAssignmentId, currentOnlineHwInfo?.assignment, refreshHomeworkAssignments]);

  // Resolve Previous Lesson Online Homework strictly from latest eligible prior lesson of the same group/student
  const latestPrevEligibleLesson = useMemo(() => {
    return findLatestEligiblePreviousLesson(
      {
        ...lesson,
        studentId: activeStudent?.id ?? lesson.studentId,
        studentName: activeStudent?.name ?? lesson.studentName
      },
      // CrossB: group lookup ignores studentId — exclude classmates'
      // private lessons from this student's previous-homework source.
      (lessons || []).filter(l => !l.studentId || l.studentId === (activeStudent?.id ?? lesson.studentId)),
      { requireCompletedOrReported: true }
    );
  }, [lesson, activeStudent?.id, activeStudent?.name, lessons]);

  const prevOnlineHwInfo = useMemo(() => {
    if (!latestPrevEligibleLesson?.report?.onlineHomeworkAssignmentId?.trim()) return null;
    return resolveLinkedOnlineHomeworkForLesson(latestPrevEligibleLesson, syncedAssignments, {
      currentOwnerUid
    });
  }, [latestPrevEligibleLesson, syncedAssignments, currentOwnerUid]);

  const prevStudentOnlineResult = useMemo(() => {
    if (!prevOnlineHwInfo?.assignment || !activeStudent) return null;
    if (normTok21(prevOnlineHwInfo.status) === 'unauthorized') return null;
    return resolveStudentPersonalOnlineHomeworkResult(
      prevOnlineHwInfo.assignment,
      syncedSubmissions,
      activeStudent,
      latestPrevEligibleLesson,
      { currentOwnerUid }
    );
  }, [prevOnlineHwInfo, syncedSubmissions, activeStudent, latestPrevEligibleLesson, currentOwnerUid]);

  const formatCurrentHomeworkWithOnline = (baseHwText: string, lang: 'ar' | 'en' | 'de'): string => {
    const cleanBase = baseHwText.trim();
    if (!currentOnlineHwInfo?.isValid || !currentOnlineHwInfo.shareUrl) {
      return cleanBase;
    }
    const onlinePart =
      lang === 'en'
        ? `🎯 Online HW: ${currentOnlineHwInfo.title}\n🔗 Link: ${currentOnlineHwInfo.shareUrl}`
        : lang === 'de'
        ? `🎯 Online-Aufgabe: ${currentOnlineHwInfo.title}\n🔗 Link: ${currentOnlineHwInfo.shareUrl}`
        : `🎯 واجب أونلاين: ${currentOnlineHwInfo.title}\n🔗 رابط الواجب: ${currentOnlineHwInfo.shareUrl}`;
    return [cleanBase, onlinePart].filter(Boolean).join('\n');
  };

  const unrecordedStudents = useMemo(() => {
    if (isGroupLesson) {
      return groupStudents.filter(
        st => resolveStudentReportAttendance(st.id, lesson, localAttendance, localReport, true) === 'unrecorded'
      );
    }
    if (activeStudent) {
      return resolveStudentReportAttendance(activeStudent.id, lesson, localAttendance, localReport, false) === 'unrecorded'
        ? [activeStudent]
        : [];
    }
    return [];
  }, [isGroupLesson, groupStudents, activeStudent, lesson, localAttendance, localReport]);

  // Generate Bulk Group Report Text
  const getBulkReportText = () => {
    const taughtToday = taughtTodayInfo.text;
    const bulkLang: 'ar' | 'en' | 'de' = reportLanguage === 'en' ? 'en' : reportLanguage === 'de' ? 'de' : 'ar';
    const nextHomework = formatCurrentHomeworkWithOnline(homeworkInfo.text, bulkLang);
    
    const isLessonToday = Boolean(lesson.date && lesson.date === getLocalDateStr());
    const dayName = getLessonArabicDay(lesson.date, lesson.dayOfWeek);
    const dateFormatted = formatArabicDate(lesson.date);
    const timeFormatted = formatArabicTime(lesson.time);

    const dayDateLine = dayName && dateFormatted 
      ? `📅 ${isLessonToday ? 'اليوم' : 'موعد الحصة'}: ${dayName} (${dateFormatted})`
      : dayName 
        ? `📅 ${isLessonToday ? 'اليوم' : 'يوم الحصة'}: ${dayName}`
        : dateFormatted 
          ? `📅 ${isLessonToday ? 'التاريخ' : 'تاريخ الحصة'}: ${dateFormatted}` 
          : '';

    const timeLine = timeFormatted ? `⏰ الساعة: ${timeFormatted}` : '';
    const cycleLine = hasCycle ? `🔢 رقم الحصة: الحصة (${currentSessionNumber} من ${totalCycleSessions})` : '';

    const recordingSection = formatRecordingsArabic(resolvedRecordingLink, resolvedRecordingLink2) + channelLinksSection('ar', true);

    const teacherArName = getTeacherArabicName(profile, 'المعلم');
    const hasPrefix = /^(أ\.|أ\/|أستاذ|الأستاذ|د\.|د\/|دكتور|م\.|م\/|مهندس)/.test(teacherArName);
    const teacherSig = hasPrefix ? teacherArName : `أ. ${teacherArName}`;

    const isMorning = getCairoHour() < 12;

    const absentsOrLates = groupStudents.filter(st => {
      const stAtt = resolveStudentReportAttendance(st.id, lesson, localAttendance, localReport, true);
      return stAtt === 'absent' || stAtt === 'late';
    });
    const absentCount = absentsOrLates.filter(st => resolveStudentReportAttendance(st.id, lesson, localAttendance, localReport, true) === 'absent').length;
    const lateCount = absentsOrLates.filter(st => resolveStudentReportAttendance(st.id, lesson, localAttendance, localReport, true) === 'late').length;

    if (reportLanguage === 'en') {
      const groupTitle = associatedGroup?.name || lesson.title || 'German Group';
      const enTimeFormatted = formatReportTime(lesson.time, 'en');
      const enGreeting = getTimeBasedGreeting('en', { isGroup: true });
      let text = `${enGreeting}\n📊 Group Session Report: *${groupTitle}* 🇩🇪\n`;
      if (dateFormatted) text += `📅 Date: ${dateFormatted}\n`;
      if (enTimeFormatted) text += `⏰ Time: ${enTimeFormatted}\n`;
      if (hasCycle) text += `🔢 Session: Session ${currentSessionNumber} of ${totalCycleSessions}\n`;
      if (taughtToday) text += `\n📖 ${isLessonToday ? "Today's Topic" : 'Lesson Topic'}:\n${taughtToday}`;
      if (nextHomework) text += `\n\n📝 Homework for all students:\n${nextHomework}`;
      if (previousHomework.trim()) text += `\n\n📋 Previous Homework:\n• ${previousHomework.trim()}`;
      text += formatRecordingsByLang(resolvedRecordingLink, resolvedRecordingLink2, 'en');
      text += channelLinksSection('en', true);
      if (absentsOrLates.length > 0) {
        text += `\n----------------------------------\n⚠️ Attendance Notes:\n`;
        if (showAbsentNamesInGroupReport) {
          absentsOrLates.forEach((st) => {
            const stAtt = resolveStudentReportAttendance(st.id, lesson, localAttendance, localReport, true);
            const stEnName = st.certificateName || st.displayNameEn || st.nameEn;
            const stDisplayName = stEnName || st.name;
            text += `• ${stDisplayName}: ${stAtt === 'late' ? 'Late ⚠️' : 'Absent ❌'}\n`;
          });
        } else {
          const summaryParts: string[] = [];
          if (absentCount > 0) summaryParts.push(`Absent: ${absentCount} ❌`);
          if (lateCount > 0) summaryParts.push(`Late: ${lateCount} ⚠️`);
          text += `• ${summaryParts.join(' | ')}\n`;
        }
      }
      text += `\n\nThank you,\n${profile.displayName || teacherSig} - German Language Teacher 🇩🇪`;
      return text;
    }

    if (reportLanguage === 'de') {
      const groupTitle = associatedGroup?.name || lesson.title || 'Deutsch-Gruppe';
      const deTimeFormatted = formatReportTime(lesson.time, 'de');
      const deGreeting = getTimeBasedGreeting('de', { isGroup: true });
      let text = `${deGreeting}\n📊 Gruppenbericht: *${groupTitle}* 🇩🇪\n`;
      if (dateFormatted) text += `📅 Datum: ${dateFormatted}\n`;
      if (deTimeFormatted) text += `⏰ Uhrzeit: ${deTimeFormatted}\n`;
      if (hasCycle) text += `🔢 Unterrichtsstunde: Sitzung ${currentSessionNumber} von ${totalCycleSessions}\n`;
      if (taughtToday) text += `\n📖 ${isLessonToday ? 'Heute durchgenommen' : 'Im Unterricht durchgenommen'}:\n${taughtToday}`;
      if (nextHomework) text += `\n\n📝 Hausaufgabe:\n${nextHomework}`;
      if (previousHomework.trim()) text += `\n\n📋 Vorherige Hausaufgabe:\n• ${previousHomework.trim()}`;
      text += formatRecordingsByLang(resolvedRecordingLink, resolvedRecordingLink2, 'de');
      text += channelLinksSection('de', true);
      if (absentsOrLates.length > 0) {
        text += `\n----------------------------------\n⚠️ Anwesenheitshinweise:\n`;
        if (showAbsentNamesInGroupReport) {
          absentsOrLates.forEach((st) => {
            const stAtt = resolveStudentReportAttendance(st.id, lesson, localAttendance, localReport, true);
            const stEnName = st.certificateName || st.displayNameEn || st.nameEn;
            const stDisplayName = stEnName || st.name;
            text += `• ${stDisplayName}: ${stAtt === 'late' ? 'Verspätet ⚠️' : 'Abwesend ❌'}\n`;
          });
        } else {
          const summaryParts: string[] = [];
          if (absentCount > 0) summaryParts.push(`Abwesend: ${absentCount} ❌`);
          if (lateCount > 0) summaryParts.push(`Verspätet: ${lateCount} ⚠️`);
          text += `• ${summaryParts.join(' | ')}\n`;
        }
      }
      text += `\n\nMit freundlichen Grüßen,\n${profile.displayName || teacherSig} - Deutschlehrer 🇩🇪`;
      return text;
    }

    const renderArabicAttendanceNotes = (headerText: string): string => {
      if (absentsOrLates.length === 0) return '';
      let out = headerText;
      if (showAbsentNamesInGroupReport) {
        absentsOrLates.forEach((st) => {
          const stAtt = resolveStudentReportAttendance(st.id, lesson, localAttendance, localReport, true);
          out += `• ${st.name}: ${stAtt === 'late' ? 'متأخر ⚠️' : 'غائب ❌'}\n`;
        });
      } else {
        const parts: string[] = [];
        if (absentCount > 0) parts.push(`عدد الغياب: ${absentCount} ❌`);
        if (lateCount > 0) parts.push(`عدد التأخير: ${lateCount} ⚠️`);
        out += `• ${parts.join(' | ')}\n`;
      }
      return out;
    };

    if (reportStyle === 'egyptian') {
      const egyptianGreetings = isMorning ? [
        'السلام عليكم ورحمة الله وبركاته يا فندم 👋',
        'السلام عليكم ورحمة الله وبركاته، صباح الخير بحضراتكم جميعاً 👋',
        'السلام عليكم ورحمة الله وبركاته، أهلاً بحضراتكم 👋',
        'السلام عليكم يا فندم 👋'
      ] : [
        'السلام عليكم ورحمة الله وبركاته يا فندم 👋',
        'السلام عليكم ورحمة الله وبركاته، مساء الخير بحضراتكم جميعاً 👋',
        'السلام عليكم ورحمة الله وبركاته، أهلاً بحضراتكم 👋',
        'السلام عليكم يا فندم 👋'
      ];
      const selectedGreeting = egyptianGreetings[styleSeed % egyptianGreetings.length];
      const groupTitle = associatedGroup?.name || lesson.title || 'مجموعة الألماني';

      const topicBlock = taughtToday ? `\n\n📖 ${isLessonToday ? 'اللي اتشرح النهاردة في الحصة' : 'اللي اتشرح في الحصة'}:\n${taughtToday}` : '';
      const hwBlock = nextHomework ? `\n\n📝 الواجب المطلوب:\n${nextHomework}` : '';
      const prevHwBlock = previousHomework.trim() ? `\n\n📋 الواجب السابق المطلوب كان:\n• ${previousHomework.trim()}` : '';

      let text = `${selectedGreeting}
📊 تقرير حصة الألماني لمجموعة: *${groupTitle}* 🇩🇪
${[dayDateLine, timeLine, cycleLine].filter(Boolean).join('\n')}${topicBlock}${hwBlock}${prevHwBlock}${recordingSection}
`;

      text += renderArabicAttendanceNotes(`\n----------------------------------\n⚠️ تنبيهات الغياب والتأخير:\n`);
      text += `\nمع تحيات: *${teacherSig}* 🇩🇪`;
      return text;
    }

    if (reportStyle === 'concise') {
      const conciseGreeting = isMorning ? 'السلام عليكم ورحمة الله وبركاته، صباح الخير 👋' : 'السلام عليكم ورحمة الله وبركاته، مساء الخير 👋';
      const topicBlock = taughtToday ? `\n📌 ${isLessonToday ? 'ما تم شرحه اليوم' : 'ما تم شرحه'}: ${taughtToday}` : '';
      const hwBlock = nextHomework ? `\n📝 الواجب المقرر: ${nextHomework}` : '';
      const prevHwBlock = previousHomework.trim() ? `\n• الواجب السابق: ${previousHomework.trim()}` : '';

      let text = `${conciseGreeting}\n⚡ تقرير سريع - ${associatedGroup?.name || lesson.title || 'حصة ألماني'} 🇩🇪
${dayDateLine} ${timeLine ? `• ${timeLine}` : ''}
${topicBlock}${hwBlock}${prevHwBlock}${recordingSection}
`;

      text += renderArabicAttendanceNotes(`\n⚠️ الغياب والتأخير:\n`);
      text += `\nمع تحيات: *${teacherSig}* 🇩🇪`;
      return text;
    }

    // Standard Arabic
    const headerParts = [
      isMorning ? 'السلام عليكم ورحمة الله وبركاته، صباح الخير يا فندم 👋' : 'السلام عليكم ورحمة الله وبركاته، مساء الخير يا فندم 👋',
      `📊 تقرير الحصة لمجموعة: ${associatedGroup?.name || lesson.title || 'مجموعة اللغة الألمانية'}`,
      dayDateLine,
      timeLine,
      cycleLine
    ].filter(Boolean).join('\n');

    const topicBlock = taughtToday ? `\n\n📖 ${isLessonToday ? 'تم اليوم شرح' : 'تم شرح'}:\n${taughtToday}` : '';
    const hwBlock = nextHomework ? `\n\n📝 الواجب المقرر:\n${nextHomework}` : '';
    const prevHwBlock = previousHomework.trim() ? `\n\n📋 الواجب السابق المطلوب كان:\n• ${previousHomework.trim()}` : '';

    let text = `${headerParts}${topicBlock}${hwBlock}${prevHwBlock}${recordingSection}
`;

    text += renderArabicAttendanceNotes(`\n----------------------------------\n⚠️ تنبيهات الغياب والتأخير:\n`);
    text += `\nمع تحيات: *${teacherSig}* 🇩🇪`;
    return text;
  };

  // Streamlined Student Report (اليوم والتاريخ + اللي اتشرح + الهومورك اللي جاي بس)
  const getStudentCleanReportText = () => {
    const taughtToday = taughtTodayInfo.text;
    // Team12: the clean/student report omitted absence entirely —
    // an absent student's parent read it as attended (same fix the
    // queue streamlined template already got).
    const cleanAtt = resolveStudentReportAttendance(
      activeStudent?.id, lesson, localAttendance, localReport, isGroupLesson
    );
    const cleanAttLine = (lang: 'ar' | 'en' | 'de'): string =>
      cleanAtt === 'absent'
        ? lang === 'en' ? '❌ Absent from this session.' : lang === 'de' ? '❌ Abwesend in dieser Stunde.' : '❌ تنبيه: غياب عن الحصة.'
        : cleanAtt === 'late'
          ? lang === 'en' ? '⚠️ Arrived late.' : lang === 'de' ? '⚠️ Verspätet angekommen.' : '⚠️ ملاحظة: حضور متأخر.'
          : '';
    const studentLang: 'ar' | 'en' | 'de' = reportLanguage === 'en' ? 'en' : reportLanguage === 'de' ? 'de' : 'ar';
    const nextHomework = formatCurrentHomeworkWithOnline(homeworkInfo.text, studentLang);
    const dayName = getLessonArabicDay(lesson.date, lesson.dayOfWeek);
    const dateFormatted = formatArabicDate(lesson.date);

    if (reportLanguage === 'en') {
      const parts: string[] = [];
      if (dateFormatted) parts.push(`📅 Date: ${dateFormatted}`);
      if (cleanAttLine('en')) parts.push(cleanAttLine('en'));
      if (taughtToday) parts.push(`📖 Covered in Class:\n${taughtToday}`);
      if (nextHomework) parts.push(`📝 Next Homework:\n${nextHomework}`);
      // Clean style had no recording line — the parent report must carry
      // the recording (YouTube when mirrored, Grain otherwise), under the
      // same parent-safety gate as the full report.
      const recordingSection = formatRecordingsByLang(
        resolvedRecordingLink,
        resolvedRecordingLink2,
        'en'
      ).trim();
      if (recordingSection) parts.push(recordingSection);
      const channelSection = channelLinksSection('en', false).trim();
      if (channelSection) parts.push(channelSection);
      return parts.join('\n\n');
    }

    if (reportLanguage === 'de') {
      const parts: string[] = [];
      if (dateFormatted) parts.push(`📅 Datum: ${dateFormatted}`);
      if (cleanAttLine('de')) parts.push(cleanAttLine('de'));
      if (taughtToday) parts.push(`📖 Im Unterricht behandelt:\n${taughtToday}`);
      if (nextHomework) parts.push(`📝 Hausaufgabe:\n${nextHomework}`);
      const recordingSection = formatRecordingsByLang(
        resolvedRecordingLink,
        resolvedRecordingLink2,
        'de'
      ).trim();
      if (recordingSection) parts.push(recordingSection);
      const channelSection = channelLinksSection('de', false).trim();
      if (channelSection) parts.push(channelSection);
      return parts.join('\n\n');
    }

    const dayDateLine =
      dayName && dateFormatted
        ? `📅 اليوم والتاريخ: ${dayName} (${dateFormatted})`
        : dayName
          ? `📅 اليوم: ${dayName}`
          : dateFormatted
            ? `📅 التاريخ: ${dateFormatted}`
            : '';

    const parts: string[] = [];
    if (dayDateLine) parts.push(dayDateLine);
    if (cleanAttLine('ar')) parts.push(cleanAttLine('ar'));
    if (taughtToday) parts.push(`📖 اللي اتشرح:\n${taughtToday}`);
    if (nextHomework) parts.push(`📝 الهومورك الجاي:\n${nextHomework}`);
    const recordingSection = formatRecordingsByLang(
      resolvedRecordingLink,
      resolvedRecordingLink2,
      'ar'
    ).trim();
    if (recordingSection) parts.push(recordingSection);
    const channelSection = channelLinksSection('ar', false).trim();
    if (channelSection) parts.push(channelSection);

    return parts.join('\n\n');
  };

  // Auto-generate report based on student data or bulk mode
  useEffect(() => {
    if (isManualEdited) return;

    // Part 11: Multi-lesson combined parent report mode
    if (multiLessonReportResult && multiLessonReportResult.entries.length > 1) {
      const teacherArName = getTeacherArabicName(profile, 'المعلم');
      const hasPrefix = /^(أ\.|أ\/|أستاذ|الأستاذ|د\.|د\/|دكتور|م\.|م\/|مهندس)/.test(teacherArName);
      const teacherSig = hasPrefix ? teacherArName : `أ. ${teacherArName}`;
      const studentDisplayName =
        reportLanguage === 'de' || reportLanguage === 'en'
          ? activeStudent?.certificateName || activeStudent?.displayNameEn || activeStudent?.nameEn || activeStudent?.name || lesson.studentName || associatedGroup?.name || lesson.title
          : activeStudent?.displayNameAr || activeStudent?.nameAr || activeStudent?.name || lesson.studentName || associatedGroup?.name || lesson.title;
      const header =
        reportLanguage === 'en'
          ? `${getTimeBasedGreeting('en')}\n📊 Combined Multi-Lesson Report for: *${studentDisplayName}* 🇩🇪`
          : reportLanguage === 'de'
          ? `${getTimeBasedGreeting('de')}\n📊 Kombinierter Unterrichtsbericht für: *${studentDisplayName}* 🇩🇪`
          : `السلام عليكم ورحمة الله وبركاته 👋\n📊 تقرير مجمع للحصص لـ *${studentDisplayName}* 🇩🇪:`;
      const footer =
        reportLanguage === 'en'
          ? `Thank you,\n${profile.displayName || teacherSig} - German Language Teacher 🇩🇪`
          : reportLanguage === 'de'
          ? `Vielen Dank,\n${profile.displayName || teacherSig} - Deutschlehrer 🇩🇪`
          : `مع تحيات: *${teacherSig}* 🇩🇪`;
      setFinalGeneratedText(`${header}\n\n${multiLessonReportResult.formattedReportText}\n\n${footer}`);
      return;
    }

    if (activeTab === 'bulk') {
      setFinalGeneratedText(getBulkReportText());
      return;
    }

    if (reportStyle === 'student') {
      setFinalGeneratedText(getStudentCleanReportText());
      return;
    }

    let homeworkOption = '';
    let dictationScore = 'مكانش فيه';
    let examScore = 'مكانش فيه';
    let studentNote = '';
    let perfFeedback = '';
    let attendanceAlert = '';

    const englishStudentName = activeStudent?.certificateName || activeStudent?.displayNameEn || activeStudent?.nameEn;
    const studentDisplayName = (reportLanguage === 'de' || reportLanguage === 'en')
      ? (englishStudentName || activeStudent?.name || lesson.studentName || 'Student')
      : (activeStudent?.displayNameAr || activeStudent?.nameAr || activeStudent?.name || lesson.studentName || 'الطالب');
    const explicitGender = activeStudent ? (activeStudent.gender || lesson.report?.studentPerformance?.[activeStudent.id]?.gender) : undefined;
    const isFemale = isLikelyFemaleStudent(studentDisplayName, explicitGender);
    const studentRoleLabel = isFemale ? 'الطالبة' : 'الطالب';

    const activeStudentId = activeStudent?.id;
    const resolvedAtt = resolveStudentReportAttendance(activeStudentId, lesson, localAttendance, localReport, isGroupLesson);
    const isAbsent = resolvedAtt === 'absent';
    const isLate = resolvedAtt === 'late';

    const hwMapVal37 = (map: any, id: unknown): any => map && typeof map === 'object'
      ? (map[id as string] ?? Object.entries(map).find(([k]) => k.trim() === String(id ?? '').trim())?.[1]) : undefined; // R37 padded hw key
    const hwDoneRaw36 = activeStudentId
      ? (hwMapVal37(localReport?.studentHomeworkDone, activeStudentId) ?? hwMapVal37(lesson.report?.studentHomeworkDone, activeStudentId))
      : (hwMapVal37(lesson.report?.studentHomeworkDone, lesson.studentId || '') ?? lesson.report?.studentHomeworkDone?.['single']);
    const hwDone: string = hwTok37(hwDoneRaw36); // R37 (was TS2322 at the completion loop)
    const hasHwStatus = !isAbsent && (normTok21(hwDone) === 'yes' || normTok21(hwDone) === 'no' || normTok21(hwDone) === 'none');

    const dictationGrade = activeStudentId 
      ? (localReport?.studentDictationGrade?.[activeStudentId] ?? lesson.report?.studentDictationGrade?.[activeStudentId]) 
      : (lesson.report?.studentDictationGrade?.[lesson.studentId || ''] ?? lesson.report?.studentDictationGrade?.['single']);
    const hasDictation = !isAbsent && dictationGrade !== undefined && dictationGrade !== null && dictationGrade !== -1;

    const examGrade = activeStudentId 
      ? (localReport?.studentExamGrade?.[activeStudentId] ?? lesson.report?.studentExamGrade?.[activeStudentId]) 
      : (lesson.report?.studentExamGrade?.[lesson.studentId || ''] ?? lesson.report?.studentExamGrade?.['single']);
    const hasExam = !isAbsent && examGrade !== undefined && examGrade !== null && examGrade !== -1;

    // Homework completion over the last 10 countable reported lessons
    // (studentHomeworkDone 'yes'/'no'; 'none' and missing are skipped).
    // Absent students get no completion line (same rule as dictation/quiz).
    let hwCompletion: { done: number; total: number } | null = null;
    if (!isAbsent && activeStudentId) {
      const sid = activeStudentId;
      // Team12: future/cancelled lessons with prefilled homework
      // status counted in "last 10" — only lessons up to this one.
      const seenHwLessonIds = new Set<string>();
      // R37: lexical keys put 9:00 after 10:00 (same-day earlier hw
      // dropped, later counted), slash/Arabic dates misordered, padded
      // ids/maps missed, raw نعم/لا never counted.
      const key37 = (l: any): string => {
        const iso = normalizeDateToISO(typeof l?.date === 'string' ? l.date : '');
        return iso ? `${iso}T${normalizeTime(typeof l?.time === 'string' ? l.time.split('-')[0] : '') || '00:00'}` : '';
      };
      const ck37 = key37(lesson);
      const sorted = (lessons || [])
        .filter(
          (l) => {
            if (!l || isGone21(l) || normTok21(l.status) === 'cancelled' || !l.report) return false; // R32
            if (!(String(l.groupId ?? '').trim() === String(lesson.groupId ?? '').trim() && String(lesson.groupId ?? '').trim() !== ''
              || String(l.studentId ?? '').trim() === String(sid).trim())) return false;
            const id37 = String(l.id ?? '').trim();
            if (id37 && id37 !== String(lesson.id ?? '').trim()) {
              if (seenHwLessonIds.has(id37)) return false;
              seenHwLessonIds.add(id37);
            }
            const lk = key37(l);
            return !!lk && !!ck37 && lk <= ck37;
          }
        )
        .sort((a, b) => {
          const ka = key37(a); const kb = key37(b);
          return ka < kb ? 1 : ka > kb ? -1 : 0;
        });
      let done = 0;
      let total = 0;
      for (const l of sorted) {
        const hwMap37: any = l.report?.studentHomeworkDone || {};
        let v: string = hwTok37(hwMap37[sid] ?? Object.entries(hwMap37).find(([k]) => k.trim() === String(sid).trim())?.[1]);
        if (String(l.id ?? '').trim() === String(lesson.id ?? '').trim()) v = hwDone;
        if (v !== 'yes' && v !== 'no') continue;
        total += 1;
        if (v === 'yes') done += 1;
        if (total >= 10) break;
      }
      if (total > 0) hwCompletion = { done, total };
    }
    const hwCompletionLineAr = hwCompletion
      ? `إنجاز الواجب: عمل ${hwCompletion.done} من آخر ${hwCompletion.total} واجبات`
      : '';
    const hwCompletionLineEn = hwCompletion
      ? `Homework completion: ${hwCompletion.done} of last ${hwCompletion.total}`
      : '';
    const hwCompletionLineDe = hwCompletion
      ? `Hausaufgaben-Quote: ${hwCompletion.done} von ${hwCompletion.total}`
      : '';

    if (isAbsent) {
      attendanceAlert = '❌ تنبيه: غياب عن الحصة';
      homeworkOption = 'غياب';
      dictationScore = '';
      examScore = '';
      perfFeedback = '';
      studentNote = (activeStudentId ? (localReport?.studentNotes?.[activeStudentId] || lesson.report?.studentNotes?.[activeStudentId]) : '') || '';
    } else {
      if (isLate) {
        attendanceAlert = '⚠️ تنبيه: حضور متأخر';
      }

      homeworkOption = resolvePreviousHomeworkStatusText(hwDone, 'ar');
      dictationScore = hasDictation ? `${dictationGrade} / 10` : '';
      examScore = hasExam ? `${examGrade} / 10` : '';

      perfFeedback = activeStudentId 
        ? (localReport?.studentPerformance?.[activeStudentId]?.generatedFeedback?.parent || lesson.report?.studentPerformance?.[activeStudentId]?.generatedFeedback?.parent || '') 
        : '';

      studentNote = (activeStudentId ? (localReport?.studentNotes?.[activeStudentId] || lesson.report?.studentNotes?.[activeStudentId]) : '') || '';
    }

    const isLessonToday = Boolean(lesson.date && lesson.date === getLocalDateStr());
    const dayName = getLessonArabicDay(lesson.date, lesson.dayOfWeek);
    const dateFormatted = formatArabicDate(lesson.date);
    const timeFormatted = formatArabicTime(lesson.time);

    const dayDateLine = dayName && dateFormatted 
      ? `📅 ${isLessonToday ? 'اليوم' : 'موعد الحصة'}: ${dayName} (${dateFormatted})`
      : dayName 
        ? `📅 ${isLessonToday ? 'اليوم' : 'يوم الحصة'}: ${dayName}`
        : dateFormatted 
          ? `📅 ${isLessonToday ? 'التاريخ' : 'تاريخ الحصة'}: ${dateFormatted}` 
          : '';

    const timeLine = timeFormatted ? `⏰ الساعة: ${timeFormatted}` : '';
    const cycleLine = hasCycle ? `🔢 رقم الحصة: الحصة (${currentSessionNumber} من ${totalCycleSessions})` : '';
    const codeLine = '';

    const sessionTimingPhrase = isLessonToday
      ? 'اليوم'
      : (dayName ? `ليوم ${dayName} (${dateFormatted})` : (dateFormatted ? `بتاريخ ${dateFormatted}` : 'في الحصة'));

    const sessionTopicHeader = isLessonToday
      ? 'اللي اتشرح النهاردة في الحصة'
      : 'اللي اتشرح في الحصة';

    const sessionStandardTopicHeader = isLessonToday
      ? 'ما تم شرحه اليوم في الحصة'
      : 'ما تم شرحه في الحصة';

    const cleanPerfFeedback = (!isLessonToday && perfFeedback)
      ? perfFeedback.replace(/النهارده/g, 'في الحصة').replace(/النهاردة/g, 'في الحصة').replace(/\bاليوم\b/g, 'في الحصة')
      : perfFeedback;

    const taughtToday = taughtTodayInfo.text;
    const activeReportLang: 'ar' | 'en' | 'de' = reportLanguage === 'en' ? 'en' : reportLanguage === 'de' ? 'de' : 'ar';
    const nextHomework = formatCurrentHomeworkWithOnline(homeworkInfo.text, activeReportLang);
    const personalOnlinePrevLines =
      !isAbsent && prevStudentOnlineResult && !prevStudentOnlineResult.wasAbsent
        ? formatStudentPersonalPreviousHwLines(prevStudentOnlineResult, activeReportLang)
        : [];
    const cleanStudentNote = studentNote.trim();

    const teacherArName = getTeacherArabicName(profile, 'المعلم');
    const hasPrefix = /^(أ\.|أ\/|أستاذ|الأستاذ|د\.|د\/|دكتور|م\.|م\/|مهندس)/.test(teacherArName);
    const teacherSig = hasPrefix ? teacherArName : `أ. ${teacherArName}`;

    const notesSection = cleanStudentNote ? `\n\n📌 ملاحظات المعلم:\n• ${cleanStudentNote}` : '';
    const recordingSection = formatRecordingsArabic(resolvedRecordingLink, resolvedRecordingLink2) + channelLinksSection('ar', false);
    const alertSection = attendanceAlert ? `\n\n${attendanceAlert}` : '';

    const isMorning = getCairoHour() < 12;

    // ENGLISH REPORT FORMULA
    if (reportLanguage === 'en') {
      // Team12: unrecorded attendance printed as Present.
      const attendanceStr = isAbsent ? '❌ Absent' : isLate ? '⚠️ Late' : resolvedAtt === 'present' ? '✅ Present' : '';
      const hwStr = resolvePreviousHomeworkStatusText(hwDone, 'en');
      const greeting = getTimeBasedGreeting('en');
      const enTimeFormatted = formatReportTime(lesson.time, 'en');
      const datePart = dateFormatted ? `📅 Date: ${dateFormatted}` : '';
      const timePart = enTimeFormatted ? `⏰ Time: ${enTimeFormatted}` : '';
      const cyclePart = hasCycle ? `🔢 Session: Session ${currentSessionNumber} of ${totalCycleSessions}` : '';
      const headerText = [greeting, `📊 Session Report for: *${studentDisplayName}* 🇩🇪`, datePart, timePart, cyclePart].filter(Boolean).join('\n');
      
      let body = attendanceStr ? `${headerText}\n\n• Attendance: ${attendanceStr}` : headerText;
      if (!isAbsent) {
        if (hasHwStatus) {
          if (normTok21(hwDone) === 'none') {
            body += `\n• Previous Homework: None assigned`;
          } else {
            const prevHwEn = previousHomework.trim() ? `${previousHomework.trim()} (${hwStr})` : hwStr;
            body += `\n• Previous Homework: ${prevHwEn}`;
          }
        } else if (previousHomework.trim()) {
          body += `\n• Previous Homework: ${previousHomework.trim()}`;
        }
        if (personalOnlinePrevLines.length > 0) {
          body += `\n${personalOnlinePrevLines.join('\n')}`;
        }
        if (dictationScore) body += `\n• Quiz / Dictation: ${dictationScore}`;
        if (examScore) body += `\n• Exam Score: ${examScore}`;
        if (hwCompletionLineEn) body += `\n• ${hwCompletionLineEn}`;
      }
      if (taughtToday) body += `\n\n📖 ${isLessonToday ? "Today's Topic" : 'Lesson Topic'}:\n${taughtToday}`;
      if (nextHomework) body += `\n\n📝 Homework:\n${nextHomework}`;
      body += formatRecordingsByLang(resolvedRecordingLink, resolvedRecordingLink2, 'en');
      body += channelLinksSection('en', false);
      if (cleanStudentNote) body += `\n\n📌 Teacher Notes:\n${cleanStudentNote}`;
      if (perfFeedback) body += `\n\n🌟 Performance Feedback:\n${perfFeedback}`;
      body += `\n\nThank you,\n${profile.displayName || teacherSig} - German Language Teacher 🇩🇪`;
      setFinalGeneratedText(body);
      return;
    }

    // GERMAN REPORT FORMULA
    if (reportLanguage === 'de') {
      const attendanceStr = isAbsent ? '❌ Abwesend' : isLate ? '⚠️ Verspätet' : resolvedAtt === 'present' ? '✅ Anwesend' : '';
      const hwStr = resolvePreviousHomeworkStatusText(hwDone, 'de');
      const greeting = getTimeBasedGreeting('de');
      const deTimeFormatted = formatReportTime(lesson.time, 'de');
      const datePart = dateFormatted ? `📅 Datum: ${dateFormatted}` : '';
      const timePart = deTimeFormatted ? `⏰ Uhrzeit: ${deTimeFormatted}` : '';
      const cyclePart = hasCycle ? `🔢 Unterrichtsstunde: Sitzung ${currentSessionNumber} von ${totalCycleSessions}` : '';
      const headerText = [greeting, `📊 Unterrichtsbericht für: *${studentDisplayName}* 🇩🇪`, datePart, timePart, cyclePart].filter(Boolean).join('\n');

      let body = attendanceStr ? `${headerText}\n\n• Anwesenheit: ${attendanceStr}` : headerText;
      if (!isAbsent) {
        if (hasHwStatus) {
          if (normTok21(hwDone) === 'none') {
            body += `\n• Vorherige Hausaufgabe: Keine Hausaufgabe`;
          } else {
            const prevHwDe = previousHomework.trim() ? `${previousHomework.trim()} (${hwStr})` : hwStr;
            body += `\n• Vorherige Hausaufgabe: ${prevHwDe}`;
          }
        } else if (previousHomework.trim()) {
          body += `\n• Vorherige Hausaufgabe: ${previousHomework.trim()}`;
        }
        if (personalOnlinePrevLines.length > 0) {
          body += `\n${personalOnlinePrevLines.join('\n')}`;
        }
        if (dictationScore) body += `\n• Diktat / Quiz: ${dictationScore}`;
        if (examScore) body += `\n• Prüfung / Test: ${examScore}`;
        if (hwCompletionLineDe) body += `\n• ${hwCompletionLineDe}`;
      }
      if (taughtToday) body += `\n\n📖 ${isLessonToday ? 'Heute durchgenommen' : 'Im Unterricht durchgenommen'}:\n${taughtToday}`;
      if (nextHomework) body += `\n\n📝 Hausaufgabe:\n${nextHomework}`;
      body += formatRecordingsByLang(resolvedRecordingLink, resolvedRecordingLink2, 'de');
      body += channelLinksSection('de', false);
      if (cleanStudentNote) body += `\n\n📌 Anmerkung der Lehrkraft:\n${cleanStudentNote}`;
      if (perfFeedback) body += `\n\n🌟 Unterrichtsbeteiligung:\n${perfFeedback}`;
      body += `\n\nVielen Dank,\n${profile.displayName || teacherSig} - Deutschlehrer 🇩🇪`;
      setFinalGeneratedText(body);
      return;
    }

    // EGYPTIAN DIALECT FORMULA (صيغة مصرية راقية ومحبوبة لأولياء الأمور)
    if (reportStyle === 'egyptian') {
      const egyptianGreetings = isMorning ? [
        'السلام عليكم ورحمة الله وبركاته يا فندم 👋',
        'السلام عليكم ورحمة الله وبركاته، صباح الخير يا فندم 👋',
        'السلام عليكم ورحمة الله وبركاته، أهلاً بحضرتك يا فندم 👋',
        'السلام عليكم يا فندم 👋',
        'السلام عليكم ورحمة الله وبركاته، تحياتي لحضرتك يا فندم 👋',
        `السلام عليكم ورحمة الله وبركاته، أهلاً بولي أمر ${studentRoleLabel} العزيز${isFemale ? 'ة' : ''} 👋`
      ] : [
        'السلام عليكم ورحمة الله وبركاته يا فندم 👋',
        'السلام عليكم ورحمة الله وبركاته، مساء الخير يا فندم 👋',
        'السلام عليكم ورحمة الله وبركاته، أهلاً بحضرتك يا فندم 👋',
        'السلام عليكم يا فندم 👋',
        'السلام عليكم ورحمة الله وبركاته، تحياتي لحضرتك يا فندم 👋',
        `السلام عليكم ورحمة الله وبركاته، أهلاً بولي أمر ${studentRoleLabel} العزيز${isFemale ? 'ة' : ''} 👋`
      ];
      const selectedGreeting = egyptianGreetings[styleSeed % egyptianGreetings.length];
      
      const egyptianIntros = isLessonToday ? [
        `حبيت أبلغ حضرتك بتقرير حصة الألماني لـ ${studentRoleLabel} *${studentDisplayName}* اليوم 🇩🇪:`,
        `تقرير حصة الألماني اليوم لـ ${studentRoleLabel} *${studentDisplayName}* 🇩🇪:`,
        `ملخص حصة الألماني ومستوى ${studentRoleLabel} *${studentDisplayName}* اليوم 🇩🇪:`,
        `تفاصيل ومتابعة حصة الألماني لـ ${studentRoleLabel} *${studentDisplayName}* النهارده 🇩🇪:`,
        `تقرير ومتابعة أداء ${studentRoleLabel} *${studentDisplayName}* في حصة الألماني 🇩🇪:`
      ] : [
        `حبيت أبلغ حضرتك بتقرير حصة الألماني لـ ${studentRoleLabel} *${studentDisplayName}* (${sessionTimingPhrase}) 🇩🇪:`,
        `تقرير حصة الألماني لـ ${studentRoleLabel} *${studentDisplayName}* (${sessionTimingPhrase}) 🇩🇪:`,
        `ملخص حصة الألماني ومستوى ${studentRoleLabel} *${studentDisplayName}* (${sessionTimingPhrase}) 🇩🇪:`,
        `تفاصيل ومتابعة حصة الألماني لـ ${studentRoleLabel} *${studentDisplayName}* (${sessionTimingPhrase}) 🇩🇪:`,
        `تقرير ومتابعة أداء ${studentRoleLabel} *${studentDisplayName}* في حصة الألماني 🇩🇪:`
      ];
      const selectedIntro = egyptianIntros[styleSeed % egyptianIntros.length];

      const egyptianOutros = [
        `مع تحيات: *${teacherSig}* 🇩🇪`,
        `مع أطيب التحيات: *${teacherSig}* 🇩🇪`,
        `تحياتي لحضرتك: *${teacherSig}* 🇩🇪`,
        `مع تحيات معلم المادة: *${teacherSig}* 🇩🇪`
      ];
      const selectedOutro = egyptianOutros[styleSeed % egyptianOutros.length];

      // If student was absent: do NOT print homework solved, dictation, or quiz grades
      if (isAbsent) {
        const topicBlock = taughtToday ? `\n\n📖 ${sessionTopicHeader} (يرجى مذاكرته وتعويضه):\n${taughtToday}` : '';
        const hwBlock = nextHomework ? `\n\n📝 الواجب المطلوب للمرة الجاية:\n${nextHomework}` : '';
        const absenceNotice = isLessonToday 
          ? `• ${studentRoleLabel} غائب${isFemale ? 'ة' : ''} عن الحصة اليوم، أتمنى ${isFemale ? 'لها' : 'له'} دوام الصحة والتوفيق وأرجو الاطمئنان ${isFemale ? 'عليها' : 'عليه'} 🌸`
          : `• ${studentRoleLabel} كان${isFemale ? 'ت' : ''} غائب${isFemale ? 'ة' : ''} عن الحصة (${sessionTimingPhrase})، نتمنى ${isFemale ? 'لها' : 'له'} دوام الصحة والتوفيق 🌸`;

        const generated = `${selectedGreeting}
${selectedIntro}
${[dayDateLine, timeLine, cycleLine, codeLine].filter(Boolean).join('\n')}

❌ تنبيه الغياب:
${absenceNotice}${topicBlock}${hwBlock}${recordingSection}${notesSection}

${selectedOutro}`;

        setFinalGeneratedText(generated);
        return;
      }

      let prevHwSection = '';
      if (hasHwStatus || personalOnlinePrevLines.length > 0) {
        if (normTok21(hwDone) === 'none' && personalOnlinePrevLines.length === 0) {
          prevHwSection = `\n\n📋 الواجب السابق:\n• لا يوجد واجب سابق`;
        } else {
          const manualPart = hasHwStatus
            ? (previousHomework.trim()
                ? `• الواجب كان: ${previousHomework.trim()}\n• حالة الحل: ${homeworkOption}`
                : homeworkOption)
            : '';
          const combinedPrev = [manualPart, ...personalOnlinePrevLines].filter(Boolean).join('\n');
          prevHwSection = `\n\n📋 حل الواجب السابق:\n${combinedPrev}`;
        }
      }

      const dictationSection = hasDictation ? `\n\n✍️ درجة الإملاء:\n${dictationGrade} / 10` : '';
      const examSection = hasExam ? `\n\n🎯 درجة الكويز (Quiz):\n${examGrade} / 10` : '';
      const completionSection = hwCompletionLineAr ? `\n\n📊 إنجاز الواجب:\n${hwCompletionLineAr}` : '';
      const topicBlock = taughtToday ? `\n\n📖 ${sessionTopicHeader}:\n${taughtToday}` : '';
      const hwBlock = nextHomework ? `\n\n📝 الواجب المطلوب للمرة الجاية:\n${nextHomework}` : '';

      const perfSection = perfFeedback 
        ? (isLessonToday ? `\n\n🌟 مستوى وأداء ${studentRoleLabel} اليوم:\n• ${perfFeedback}` : `\n\n🌟 مستوى وأداء ${studentRoleLabel} في الحصة:\n• ${cleanPerfFeedback}`)
        : '';

      const generated = `${selectedGreeting}
${selectedIntro}
${[dayDateLine, timeLine, cycleLine, codeLine].filter(Boolean).join('\n')}${topicBlock}${hwBlock}${recordingSection}${prevHwSection}${dictationSection}${examSection}${completionSection}${notesSection}${perfSection}${alertSection}

${selectedOutro}`;

      setFinalGeneratedText(generated);
      return;
    }

    // CONCISE FORMULA (صيغة كبسولة سريعة ومختصرة)
    if (reportStyle === 'concise') {
      const conciseGreeting = isMorning ? 'السلام عليكم ورحمة الله وبركاته، صباح الخير 👋' : 'السلام عليكم ورحمة الله وبركاته، مساء الخير 👋';
      // If student was absent: remove the evaluation block with homework, quiz, dictation
      if (isAbsent) {
        const topicBlock = taughtToday ? `\n📖 ما تم شرحه: ${taughtToday}` : '';
        const hwBlock = nextHomework ? `\n📝 الواجب المقرر: ${nextHomework}` : '';
        const generated = `${conciseGreeting}
⚡ كبسولة تقرير حصة الألماني:
👤 ${studentRoleLabel}: *${studentDisplayName}*
${dayDateLine} ${timeLine ? `• ${timeLine}` : ''}

❌ حالة الحضور: ${isLessonToday ? `غائب${isFemale ? 'ة' : ''} عن الحصة اليوم` : `كان${isFemale ? 'ت' : ''} غائب${isFemale ? 'ة' : ''} عن الحصة`}${topicBlock}${hwBlock}${recordingSection}${cleanStudentNote ? `\n📌 ملاحظة: ${cleanStudentNote}` : ''}

تحياتي، *${teacherSig}* 🇩🇪`;

        setFinalGeneratedText(generated);
        return;
      }

      const evalLines: string[] = [];
      if (hasHwStatus) {
        if (normTok21(hwDone) === 'none') {
          evalLines.push(`• الواجب السابق: لا يوجد`);
        } else {
          const prevHwConcise = previousHomework.trim()
            ? `${previousHomework.trim()} (${homeworkOption})`
            : homeworkOption;
          evalLines.push(`• الواجب السابق: ${prevHwConcise}`);
        }
      }
      if (personalOnlinePrevLines.length > 0) {
        evalLines.push(...personalOnlinePrevLines);
      }

      if (hasExam && hasDictation) {
        evalLines.push(`• الكويز: ${examGrade} / 10 | الإملاء: ${dictationGrade} / 10`);
      } else if (hasExam) {
        evalLines.push(`• الكويز: ${examGrade} / 10`);
      } else if (hasDictation) {
        evalLines.push(`• الإملاء: ${dictationGrade} / 10`);
      }

      if (hwCompletionLineAr) {
        evalLines.push(`• ${hwCompletionLineAr}`);
      }

      if (attendanceAlert) {
        evalLines.push(`• ${attendanceAlert}`);
      }

      const evalSection = evalLines.length > 0 ? `\n\n📊 التقييم:\n${evalLines.join('\n')}` : '';
      const topicBlock = taughtToday ? `\n📖 ما تم شرحه: ${taughtToday}` : '';
      const hwBlock = nextHomework ? `\n📝 الواجب: ${nextHomework}` : '';
      const perfSection = perfFeedback
        ? `\n\n🌟 التقييم: ${isLessonToday ? perfFeedback : cleanPerfFeedback}`
        : '';

      const generated = `${conciseGreeting}
🇩🇪 كبسولة تقرير حصة الألماني:
👤 ${studentRoleLabel}: *${studentDisplayName}*
${dayDateLine} ${timeLine ? `• ${timeLine}` : ''}
${topicBlock}${hwBlock}${recordingSection}${evalSection}${perfSection}${cleanStudentNote ? `\n📌 ملاحظة: ${cleanStudentNote}` : ''}

تحياتي، *${teacherSig}*`;

      setFinalGeneratedText(generated);
      return;
    }

    // STANDARD ARABIC FORMULA (الصيغة الفصحى المنظمة)
    const standardGreeting = isMorning 
      ? 'السلام عليكم ورحمة الله وبركاته، صباح الخير يا فندم 👋' 
      : 'السلام عليكم ورحمة الله وبركاته، مساء الخير يا فندم 👋';
    const headerParts = [
      standardGreeting,
      isLessonToday ? `📊 تقرير متابعة الحصة:` : `📊 تقرير متابعة الحصة (${sessionTimingPhrase}):`,
      `👤 ${studentRoleLabel}: ${studentDisplayName}`,
      dayDateLine,
      timeLine,
      cycleLine
    ].filter(Boolean).join('\n');

    // If student was absent: remove previous homework, dictation, and exam score
    if (isAbsent) {
      const topicBlock = taughtToday ? `\n\n📖 ${sessionStandardTopicHeader} (يرجى الاستدراك):\n${taughtToday}` : '';
      const hwBlock = nextHomework ? `\n\n📝 الواجب المقرر للمرة القادمة:\n${nextHomework}` : '';
      const generated = `${headerParts}

❌ حالة الحضور:
• ${studentRoleLabel} ${isLessonToday ? `غائب${isFemale ? 'ة' : ''} عن الحصة اليوم.` : `كان${isFemale ? 'ت' : ''} غائب${isFemale ? 'ة' : ''} عن الحصة.`}${topicBlock}${hwBlock}${recordingSection}${notesSection}

مع تحيات: *${teacherSig}* 🇩🇪`;

      setFinalGeneratedText(generated);
      return;
    }

    let prevHwSection = '';
    if (hasHwStatus || personalOnlinePrevLines.length > 0) {
      if (normTok21(hwDone) === 'none' && personalOnlinePrevLines.length === 0) {
        prevHwSection = `\n\n📋 الواجب السابق:\n• لا يوجد واجب سابق`;
      } else {
        const manualPart = hasHwStatus
          ? (previousHomework.trim()
              ? `• موضوع الواجب: ${previousHomework.trim()}\n• حالة الإنجاز: ${homeworkOption}`
              : homeworkOption)
          : '';
        const combinedPrev = [manualPart, ...personalOnlinePrevLines].filter(Boolean).join('\n');
        prevHwSection = `\n\n📋 الواجب السابق:\n${combinedPrev}`;
      }
    }

    const dictationSection = hasDictation ? `\n\n✍️ درجة الإملاء:\n${dictationGrade} / 10` : '';
    const examSection = hasExam ? `\n\n🎯 درجة الامتحان (Quiz):\n${examGrade} / 10` : '';
    const completionSection = hwCompletionLineAr ? `\n\n📊 إنجاز الواجب:\n${hwCompletionLineAr}` : '';
    const topicBlock = taughtToday ? `\n\n📖 ${isLessonToday ? 'تم اليوم شرح' : 'تم شرح'}:\n${taughtToday}` : '';
    const hwBlock = nextHomework ? `\n\n📝 الواجب:\n${nextHomework}` : '';

    const perfSection = perfFeedback 
      ? (isLessonToday ? `\n\n🌟 أداء الحصة:\n• ${perfFeedback}` : `\n\n🌟 أداء الحصة:\n• ${cleanPerfFeedback}`)
      : '';

    const generated = `${headerParts}${topicBlock}${hwBlock}${recordingSection}${prevHwSection}${dictationSection}${examSection}${completionSection}${notesSection}${perfSection}${alertSection}

مع تحيات: *${teacherSig}* 🇩🇪`;

    setFinalGeneratedText(generated);
  }, [
    selectedStudentId,
    lesson.report,
    lessons,
    localReport,
    localAttendance,
    lesson.sessionNumber,
    lesson.totalSessionsInPackage,
    hasCycle,
    currentSessionNumber,
    totalCycleSessions,
    activeStudent,
    isManualEdited,
    activeTab,
    previousHomework,
    recordingLink,
    recordingLink2,
    reportStyle,
    styleSeed,
    profile.displayName,
    profile.displayNameAr,
    profile.nameAr,
    reportLanguage,
    showAbsentNamesInGroupReport,
    taughtTodayInfo,
    homeworkInfo,
    currentOnlineHwInfo,
    prevStudentOnlineResult,
    teacherVerifiedPublicSlot1,
    teacherVerifiedPublicSlot2,
    multiLessonReportResult,
    recordingMirrors,
    telegramInvites,
    youtubePlaylistUrl
  ]);

  const handleCopyText = async () => {
    persistRecordings(undefined, undefined, finalGeneratedText);
    try {
      // CrossD P3-3: await the clipboard — the ✓ must mean copied, not
      // attempted (denial previously showed success + unhandled rejection).
      await navigator.clipboard.writeText(finalGeneratedText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
      const msg = _t('❌ تعذّر النسخ — انسخ النص يدوياً', '❌ Copy failed — copy the text manually', '❌ Kopieren fehlgeschlagen – Text bitte manuell kopieren');
      showAutoSavedNotice(msg, 3000);
      void Toast.show({ text: msg, duration: 'long' }).catch(() => {});
    }
  };

  // Report summary-card image (Abdo 2026-12-10, v2 navy+gold): PNG
  // from real report data, shared as a FILE (shareFileNative never
  // mixes text — Android/WhatsApp root cause); text report unchanged.
  const [isSharingCard, setIsSharingCard] = useState(false);
  // Card for a send target: group report = group card (no per-student
  // evaluation); parent/student = that student's own card only.
  const shareCardForSend = (target: 'parent' | 'group' | 'student', captionText?: string, recipientPhone?: string, groupInviteLink?: string, saveOnly?: boolean) =>
    shareLessonReportCard({
      lesson,
      group: associatedGroup,
      students: groupStudents,
      student: activeStudent,
      mode: target === 'group' ? 'group' : 'individual',
      topicOverride: taughtTodayInfo.text,
      homeworkOverride: homeworkInfo.text,
      localAttendance,
      localReport,
      recipientPhone,
      captionText,
      groupInviteLink,
      saveOnly
    });
  const handleShareReportCard = async () => {
    if (isSharingCard) return;
    setIsSharingCard(true);
    try {
      const outcome = await shareCardForSend(
        activeTab === 'bulk' ? 'group' : 'parent',
        undefined,
        undefined,
        activeTab === 'bulk' ? effectiveGroupWhatsAppLink || undefined : undefined
      );
      if (outcome === 'failed') {
        await Toast.show({ text: 'تعذّر إنشاء صورة التقرير — التقرير النصي كما هو.', duration: 'long' }).catch(() => {});
      }
    } finally {
      setIsSharingCard(false);
    }
  };

  // X-P1-9: opening WhatsApp is NOT a send. Nothing is recorded as
  // dispatched until the teacher confirms the message was actually sent.
  // One pending confirmation PER SEND (2026-12-04, Abdo: the old
  // per-target keys — 'parent' | 'group' | 'student' — shared ONE slot
  // for every parent send, so a pending confirmation for Tim's parent
  // silently blocked the next parent send to Youssef until it was
  // answered). Keys are 'group' for the group send and
  // `parent:<studentId>` / `student:<studentId>` for individual sends,
  // so any number of confirmations can wait at once. Confirmations NEVER
  // gate a send — the guard below only blocks a double-tap while a send
  // is in flight. Each card carries its own studentId, so confirming it
  // marks exactly that student even after the teacher switched to
  // another one. Nothing is ever auto-marked as sent.
  type PendingSendConfirmTarget = 'parent' | 'group' | 'student';
  type PendingSendConfirm = {
    target: PendingSendConfirmTarget;
    studentId?: string;
    studentName: string;
    timeStr: string;
  };
  const pendingConfirmKey = (target: PendingSendConfirmTarget, studentId?: string): string =>
    target === 'group' ? 'group' : `${target}:${studentId || 'single'}`;
  const [pendingSendConfirms, setPendingSendConfirms] = useState<Record<string, PendingSendConfirm>>({});

  // Certificate PDF with the report (2026-12-01): share the student's
  // P2-2 (review 2026-12-02): shareCertificate returns false on a real
  // failure (render/save), so its result must not be discarded — the
  // teacher otherwise believes the certificate was sent. On failure show
  // a clear error toast; on success, if the report text for this
  // lesson+student has not been sent yet, remind the teacher that the
  // PDF and the text are two separate steps ("مع التقرير" in the button
  // title notwithstanding). The toast is fire-and-forget with a swallowed
  // rejection (same pattern as RandomStudentPickerModal) so the web
  // build — where the native Toast plugin is absent — never throws.
  const notifyCertShareResult = (shared: boolean) => {
    if (!shared) {
      void Toast.show({
        text: _t(
          '❌ تعذّرت مشاركة شهادة PDF — حاول مرة أخرى',
          '❌ Certificate PDF share failed — please try again',
          '❌ Teilen des Zertifikat-PDFs fehlgeschlagen — bitte erneut versuchen'
        ),
        duration: 'long'
      }).catch(() => {});
      return;
    }
    if (!activeStudent?.id) return;
    const reportAlreadySent =
      Object.keys(pendingSendConfirms).length > 0 ||
      isStudentReportDispatched(activeStudent.id, {
        lessonId: lesson.id,
        dateStr: lesson.date,
        lessonDispatchedStudents: lesson.whatsAppDispatchedStudents
      }).isSent;
    if (!reportAlreadySent) {
      void Toast.show({
        text: _t(
          '✅ الشهادة اتبعتت — ابعت نص التقرير دلوقتي',
          '✅ Certificate sent — now send the report text',
          '✅ Zertifikat gesendet — jetzt den Berichtstext senden'
        ),
        duration: 'long'
      }).catch(() => {});
    }
  };

  // certificate as a PDF (with the teacher crest) via the native share
  // sheet — Abdo picks WhatsApp and the parent receives the PDF. If the
  // student has no certificate yet, open the one-tap create flow instead
  // (same prefill as Idea 6); the PDF is shared right after it is saved.
  // NOTE: the PDF and the report TEXT cannot go in one share call — on
  // Android a file+text share turns text-only (see sendCertificateWhatsApp
  // in certificateExportUtils). The report text still goes through the
  // existing wa.me send button, untouched, as its own step.
  const handleShareCertificatePdf = async () => {
    if (!activeStudent?.id || isSharingCertPdf) return;
    if (latestStudentCertificate) {
      setIsSharingCertPdf(true);
      try {
        const shared = await (await import('../utils/certificateExportUtils')).shareCertificate(
          latestStudentCertificate,
          latestStudentCertificate.title,
          latestStudentCertificate.recipientName || latestStudentCertificate.studentName,
          'pdf'
        );
        notifyCertShareResult(shared);
      } catch {
        // Hang hunt (2026-12-24): shareCertificate itself never throws
        // (it returns false), but the dynamic import can reject (chunk
        // load failure) — that must toast like a failed share (P2-2),
        // not fail silently.
        notifyCertShareResult(false);
      } finally {
        setIsSharingCertPdf(false);
      }
      return;
    }
    const currentAttendance =
      lesson.report?.studentAttendance?.[activeStudent.id] ?? lesson.report?.attendanceStatus;
    const counts = countStudentAttendanceForCertificate(
      lessons,
      activeStudent.id,
      lesson.groupId || activeStudent.groupId,
      lesson.id,
      currentAttendance
    );
    setCertCreatePrefill(
      buildOneTapCertificatePrefill({
        level: associatedGroup?.level,
        grade: activeStudent.grade,
        ...counts
      })
    );
  };

  // Double-send guard: a second tap while a send is in flight is ignored.
  // Without it, a fast double-click opened two wa.me tabs and saved two
  // phone files. The guard releases as soon as the send finishes.
  // Pending "did you send it?" confirmations NEVER gate a send
  // (2026-12-04, Abdo): the teacher can send to the next parent while
  // an earlier confirmation is still unanswered — each confirmation
  // stays up as its own inline reminder until it is answered or
  // dismissed, and nothing is ever recorded as sent without that tap.
  const isReportSendingRef = useRef(false);
  const [isSendingReport, setIsSendingReport] = useState(false);

  const handleWhatsAppSend = async (target?: 'parent' | 'group' | 'student') => {
    if (isReportSendingRef.current) return;
    isReportSendingRef.current = true;
    setIsSendingReport(true);
    try {
      await handleWhatsAppSendInner(target);
    } finally {
      isReportSendingRef.current = false;
      setIsSendingReport(false);
    }
  };

  const handleWhatsAppSendInner = async (target?: 'parent' | 'group' | 'student') => {
    // S9 (sixth pass): refresh the local portal-token map from Firestore
    // at send time (throttled, silent on failure) — a token created or
    // regenerated on the paired device must not be missing from this send
    // just because the management page was never opened here.
    await refreshLocalParentPortalTokensFromFirestore();
    persistRecordings(undefined, undefined, finalGeneratedText);
    const nowTime = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    if (target === 'student') {
      // X-P1-9: record nothing yet — the send is recorded only after the
      // teacher confirms it (handleConfirmSent, after WhatsApp opens).

      const studentReportText =
        reportStyle === 'student' && isManualEdited
          ? finalGeneratedText
          : getStudentCleanReportText();

      try {
        await navigator.clipboard.writeText(studentReportText);
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      } catch {}

      const studentContact = resolveStudentWhatsAppContact(activeStudent, {
        quickStudentPhone: studentPhoneVal,
        preferStudent: true,
        targetRecipient: 'student'
      });

      // Save report to phone internal folder (Documents/Gluck_Lernstudio/Parent_Reports) BEFORE sharing to WhatsApp
      // P2-13 (review 2026-12-02): a failed save must not kill the send
      // silently — warn and continue to WhatsApp (the text is in the clipboard).
      try {
        await saveToPhoneSubfolderAndRegister({
          title: `تقرير طالب (واتساب): ${activeStudent?.name || 'طالب'}`,
          // G6 (sixth-pass 2026-12-07, F9 residual): date-only names collide
          // when the same report is sent twice — the second file overwrites
          // the first on disk while both registry entries still point at
          // the same path. Same `formatLocalTimeCompact()` fix as the
          // payment notice / backup names.
          fileName: `Student_Report_${activeStudent?.name || 'Student'}_${lesson.date || getLocalDateStr()}_${formatLocalTimeCompact()}.txt`,
          category: 'parent_reports',
          actionType: 'whatsapp',
          format: 'txt',
          textContent: studentReportText,
          studentId: activeStudent?.id,
          studentName: activeStudent?.name,
          groupId: lesson.groupId,
          groupName: lesson.groupName || lesson.title,
          recipientPhone: studentContact.hasContact ? studentContact.contact : ''
        });
      } catch (err) {
        console.warn('Saving the report copy to the phone failed:', err);
        await Toast.show({
          text: _t(
            'تعذّر حفظ نسخة التقرير على الهاتف — سيتم فتح واتساب بالنص المنسوخ.',
            'Could not save the report copy on the phone — opening WhatsApp with the copied text.',
            'Berichtskopie konnte nicht auf dem Telefon gespeichert werden — WhatsApp wird mit dem kopierten Text geöffnet.'
          ),
          duration: 'long'
        }).catch(() => {});
      }

      // Parent portal link: inserted with the student-data header at SEND time only, in a local variable —
      // the saved report copy and the clipboard keep the clean text.
      const studentTextToSend = insertParentPortalLinkLineAtStudentData(
        studentReportText,
        activeStudent?.id,
        activeStudent ? portalTokenForStudent(activeStudent.id) : null
      );
      const url = buildWhatsAppUrl(
        studentContact.hasContact ? studentContact.contact : '',
        studentTextToSend
      );
      await accompanyReportSend(() => shareCardForSend('student', studentTextToSend, studentContact.hasContact ? studentContact.contact : undefined), () => openWhatsAppUrl(url));
      setPendingSendConfirms((prev) => ({
        ...prev,
        [pendingConfirmKey('student', activeStudent?.id)]: {
          target: 'student',
          studentId: activeStudent?.id,
          studentName: activeStudent?.name || '',
          timeStr: nowTime
        }
      }));
      return;
    }

    if (target === 'group' || (activeTab === 'bulk' && target !== 'parent')) {
      // Portal link (2026-12-01): deliberately NOT appended here. This is
      // ONE combined message to the shared WhatsApp group chat — every
      // parent in the group would see every child's passwordless portal
      // link. Each student's link belongs only in that student's own
      // parent message (individual sends + the dispatch queue). The bulk
      // preview row above shows how many students have a link.
      const groupText = activeTab === 'bulk' ? finalGeneratedText : getBulkReportText();
      // X-P1-9: record nothing yet — the send is recorded only after the
      // teacher confirms it (handleConfirmSent, after WhatsApp opens).

      let groupCopyOk = true;
      try {
        await navigator.clipboard.writeText(groupText);
        setCopied(true);
        setTimeout(() => setCopied(false), 2500);
      } catch (err) {
        groupCopyOk = false;
        console.warn('Clipboard write failed:', err);
      }
      // Direct-open group send relies on pasting the copied report —
      // a failed copy would paste stale clipboard text into the group
      // while the toast claims the report is copied. Stop honestly.
      if (!groupCopyOk && groupReportSendPlan(effectiveGroupWhatsAppLink) === 'direct-open') {
        await Toast.show({
          text: _t(
            'تعذّر نسخ تقرير الجروب — انسخه يدوياً قبل فتح الجروب. لم يُفتح شيء.',
            'Could not copy the group report — copy it manually before opening the group. Nothing was opened.',
            'Gruppenbericht konnte nicht kopiert werden – bitte manuell kopieren. Nichts wurde geöffnet.'
          ),
          duration: 'long'
        }).catch(() => {});
        return;
      }

      // Save group report to phone internal folder BEFORE sharing on WhatsApp
      // P2-13 (review 2026-12-02): a failed save must not kill the send
      // silently — warn and continue to WhatsApp (the text is in the clipboard).
      try {
        await saveToPhoneSubfolderAndRegister({
          title: `تقرير مجموعة مجمع (واتساب): ${lesson.groupName || lesson.title || 'مجموعة'}`,
          fileName: `Group_Report_${lesson.groupName || lesson.title || 'Group'}_${lesson.date || getLocalDateStr()}_${formatLocalTimeCompact()}.txt`,
          category: 'parent_reports',
          actionType: 'whatsapp',
          format: 'txt',
          textContent: groupText,
          groupId: lesson.groupId,
          groupName: lesson.groupName || lesson.title
        });
      } catch (err) {
        console.warn('Saving the report copy to the phone failed:', err);
        await Toast.show({
          text: _t(
            'تعذّر حفظ نسخة التقرير على الهاتف — سيتم فتح واتساب بالنص المنسوخ.',
            'Could not save the report copy on the phone — opening WhatsApp with the copied text.',
            'Berichtskopie konnte nicht auf dem Telefon gespeichert werden — WhatsApp wird mit dem kopierten Text geöffnet.'
          ),
          duration: 'long'
        }).catch(() => {});
      }

      // Group chat opens DIRECTLY through its invite link (Abdo
      // 2026-12-11: the send made him search for the group; again
      // 2026-12-12: "بيفتح واتس و بيقولي اختار إنت الجروب").
      // The link is the only address that names a group chat — a
      // group has no phone, so wa.me can never deep-link it, and an
      // image ACTION_SEND cannot name it either: WhatsApp always
      // answered the card-image share with its chat picker, and when
      // the report fit the caption that picker WAS the whole send.
      // So with a saved link there is NO image share at all: the
      // card PNG is saved to the phone, the report text is already
      // on the clipboard (copied above), and the invite link opens
      // the group itself — he pastes the text in the open chat and
      // can attach the saved card from the gallery. Only a group
      // with NO saved link keeps the image-picker flow (nothing can
      // name its chat), and the modal offers pasting the link once
      // so that state is one-time, not permanent.
      const effectiveGroupLink = effectiveGroupWhatsAppLink;
      if (groupReportSendPlan(effectiveGroupLink) === 'direct-open') {
        await shareCardForSend('group', groupText, undefined, effectiveGroupLink, true).catch(() => 'failed' as const);
        await Toast.show({
          text: _t(
            'هيتفتح الجروب على طول — التقرير منسوخ، الصقه في الشات. صورة الكارت اتحفظت على الموبايل لو عايز ترفقها.',
            'Opening the group directly — the report is copied, paste it in the chat. The card image was saved to the phone if you want to attach it.',
            'Die Gruppe wird direkt geöffnet — der Bericht ist kopiert, einfach im Chat einfügen. Das Kartenbild wurde auf dem Handy gespeichert.'
          ),
          duration: 'long'
        }).catch(() => {});
        openWhatsAppUrl(buildWhatsAppGroupUrl(effectiveGroupLink));
      } else {
        const groupOpenUrl = buildWhatsAppUrl('', groupText);
        await accompanyReportSend(() => shareCardForSend('group', groupText, undefined, effectiveGroupLink || undefined), () => openWhatsAppUrl(groupOpenUrl));
      }
      setPendingSendConfirms((prev) => ({
        ...prev,
        group: {
          target: 'group',
          studentName: lesson.groupName || lesson.title || '',
          timeStr: nowTime
        }
      }));
      try {
        /* confetti removed */
      } catch (e) {}
      return;
    }

    // Send to student's parent
    // X-P1-9: record nothing yet — the send is recorded only after the
    // teacher confirms it (handleConfirmSent, after WhatsApp opens).

    try {
      await navigator.clipboard.writeText(finalGeneratedText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}

    // Save parent report to phone internal folder BEFORE sharing on WhatsApp
    // P2-13 (review 2026-12-02): a failed save must not kill the send
    // silently — warn and continue to WhatsApp (the text is in the clipboard).
    try {
      await saveToPhoneSubfolderAndRegister({
        title: `تقرير ولي أمر (واتساب): ${activeStudent?.name || lesson.groupName || 'طالب'}`,
        fileName: `Parent_Report_${activeStudent?.name || 'Student'}_${lesson.date || getLocalDateStr()}_${formatLocalTimeCompact()}.txt`,
        category: 'parent_reports',
        actionType: 'whatsapp',
        format: 'txt',
        textContent: finalGeneratedText,
        studentId: activeStudent?.id,
        studentName: activeStudent?.name,
        groupId: lesson.groupId,
        groupName: lesson.groupName || lesson.title,
        recipientPhone: parentPhone
      });
    } catch (err) {
      console.warn('Saving the report copy to the phone failed:', err);
      await Toast.show({
        text: _t(
          'تعذّر حفظ نسخة التقرير على الهاتف — سيتم فتح واتساب بالنص المنسوخ.',
          'Could not save the report copy on the phone — opening WhatsApp with the copied text.',
          'Berichtskopie konnte nicht auf dem Telefon gespeichert werden — WhatsApp wird mit dem kopierten Text geöffnet.'
        ),
        duration: 'long'
      }).catch(() => {});
    }

    // Parent portal link: inserted with the student-data header at SEND time only, in a local variable —
    // the saved report copy and the clipboard keep the clean text.
    const parentTextToSend = insertParentPortalLinkLineAtStudentData(
      finalGeneratedText,
      activeStudent?.id,
      activeStudent ? portalTokenForStudent(activeStudent.id) : null
    );
    const fallbackUrl = buildWhatsAppUrl(parentPhone, parentTextToSend);
    await accompanyReportSend(() => shareCardForSend('parent', parentTextToSend, parentPhone), () => openWhatsAppUrl(fallbackUrl));
    setPendingSendConfirms((prev) => ({
      ...prev,
      [pendingConfirmKey('parent', activeStudent?.id)]: {
        target: 'parent',
        studentId: activeStudent?.id,
        studentName: activeStudent?.name || '',
        timeStr: nowTime
      }
    }));
    try {
      /* confetti removed */
    } catch (e) {}
  };

  // X-P1-9 confirm handler — the ONLY place a report send from this modal
  // is recorded as dispatched (recordStudentReportDispatched + the lesson's
  // whatsAppDispatchedStudents map). Runs only after the teacher confirms
  // they actually sent the WhatsApp message. Takes the pending card's key
  // because each pending card confirms ONLY its own send — confirming the
  // group card marks every group member sent; confirming a parent card
  // marks only the student stored on that card (never the currently
  // selected one). Clears only that card's entry, so a still-open
  // confirmation is never lost when another send is confirmed.
  const handleConfirmSent = (key: string) => {
    const pending = pendingSendConfirms[key];
    if (!pending) return;
    const { target, timeStr } = pending;
    // The student is taken from the pending card itself, NOT from the
    // currently selected student: the teacher may have switched to the
    // next student before answering an earlier card, and confirming it
    // must still mark the student it was sent to.
    const studentIdToMark = pending.studentId || activeStudent?.id;
    if (target === 'student') {
      if (studentIdToMark) {
        recordStudentReportDispatched(lesson.id, studentIdToMark, lesson.date, 'student', 'session_modal', timeStr);
        if (lesson.id && updateLesson) {
          updateLesson(lesson.id, {
            whatsAppDispatchedStudents: {
              ...(lesson.whatsAppDispatchedStudents || {}),
              [studentIdToMark]: timeStr
            }
          });
        }
      }
    } else if (target === 'group') {
      const updatedDispatched = { ...(lesson.whatsAppDispatchedStudents || {}) };
      groupStudents.forEach((st) => {
        recordStudentReportDispatched(lesson.id, st.id, lesson.date, 'group', 'session_modal', timeStr);
        updatedDispatched[st.id] = timeStr;
      });
      if (lesson.id && updateLesson) {
        updateLesson(lesson.id, { whatsAppDispatchedStudents: updatedDispatched });
      }
    } else if (target === 'parent') {
      if (studentIdToMark) {
        recordStudentReportDispatched(lesson.id, studentIdToMark, lesson.date, 'parent', 'session_modal', timeStr);
        if (lesson.id && updateLesson) {
          updateLesson(lesson.id, {
            whatsAppDispatchedStudents: {
              ...(lesson.whatsAppDispatchedStudents || {}),
              [studentIdToMark]: timeStr
            }
          });
        }
      }
    }
    setPendingSendConfirms((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  // Back to the lesson report form (LessonControlModal, still mounted
  // underneath): dismiss ONLY this send screen — no confirmation, no
  // unmount of the form, no in-place edit view (the form lives in
  // LessonControlModal, not in this modal). The prepared send survives
  // the round-trip because nothing about it lives in this modal's local
  // state: the report data is already saved in lesson.report plus the
  // still-mounted LessonControlModal form state, and the dispatch markers
  // live in AppContext/localStorage — so tapping "confirm" again reopens
  // this screen regenerated from that same state and the send completes.
  // Flush any just-typed in-modal edits first: a recording link pasted
  // seconds ago may still be inside the 450ms debounce (attendance
  // already persists immediately, the explanation field on blur).
  const handleBackToReport = () => {
    if (finalGeneratedText.trim()) {
      persistRecordings(undefined, undefined, finalGeneratedText);
    }
    if (onBackToReport) {
      onBackToReport();
    } else {
      onClose();
    }
  };

  // P2-36 (2026-12-15): backdrop / X / Escape used to close instantly,
  // discarding manual edits to the report text (isManualEdited) with no
  // warning. Guarded close: confirm the discard first. The back-to-
  // report path above is untouched (it flushes instead of discarding).
  const closeConfirmOpenRef = useRef(false);
  const handleRequestClose = async () => {
    if (closeConfirmOpenRef.current) return;
    if (isManualEdited) {
      closeConfirmOpenRef.current = true;
      const discard = await inAppConfirm(
        _t(
          'عدّلت نص التقرير يدوياً ولم يُرسل بعد. إغلاق الشاشة سيحذف تعديلاتك. متأكد؟',
          'You edited the report text manually and it has not been sent yet. Closing will discard your edits. Sure?',
          'Du hast den Berichtstext manuell bearbeitet und er wurde noch nicht gesendet. Schließen verwirft deine Änderungen. Sicher?'
        )
      );
      closeConfirmOpenRef.current = false;
      if (!discard) return;
    }
    onClose();
  };

  // Escape closes through the same guard — unless a nested modal
  // (group profile / dispatch queue / certificate) is on top, in which
  // case Escape belongs to it.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (showGroupProfile || showDispatchQueueModal || certCreatePrefill) return;
      if (escapeBelongsToOverlayOverPage()) return; // pass8 P3-1
      void handleRequestClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isManualEdited, showGroupProfile, showDispatchQueueModal, certCreatePrefill]);

  const studentPhoneVal = (activeStudent?.studentPhone || activeStudent?.phone || '').trim();
  const parentPhoneVal = (activeStudent?.parentPhone || '').trim();
  const hasStudentDirectPhone = Boolean(
    studentPhoneVal &&
    studentPhoneVal.length > 0 &&
    (!parentPhoneVal || studentPhoneVal.replace(/\D/g, '') !== parentPhoneVal.replace(/\D/g, ''))
  );

  return (
    <DrillInPageShell
      pageId="parent-report"
      title={t('auto_share_session_report')}
      onBack={() => void handleRequestClose()}
      backLabel={_t('رجوع', 'Back', 'Zurück')}
      width="narrow"
      dir={language === 'ar' ? 'rtl' : 'ltr'}
      flushBottom
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="bg-surface w-full flex-1 min-h-0 flex flex-col overflow-hidden" 
        dir={language === 'ar' ? 'rtl' : 'ltr'}
      >
        <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">{autoSavedNotice ?? ''}</div>

        {/* Header: title + who/date + language (segmented, in header) + close */}
        <div className="bg-surface px-3.5 py-2.5 sm:px-5 sm:py-3 border-b border-surface-border shrink-0">
          <div className="flex items-center gap-2 sm:gap-2.5">
            <div className="p-2 bg-primary-soft text-primary rounded-xl shrink-0 shadow-2xs border border-primary-border/40">
              <Sparkles className="w-4 h-4 sm:w-5 sm:h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <h2 className="text-xs sm:text-sm font-black text-text-main truncate">
                {t('auto_share_session_report')}
              </h2>
              <div className="text-[10px] sm:text-xs text-text-muted truncate flex items-center gap-1.5 flex-wrap mt-0.5">
                {activeTab === 'bulk' && associatedGroup ? (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setShowGroupProfile(true);
                    }}
                    className="font-bold text-primary hover:underline inline-flex items-center gap-1 cursor-pointer truncate"
                    title={_t('انقر لفتح قائمة وبيانات المجموعة', 'Click to open group details & profile', 'Klicken, um Gruppendetails zu öffnen')}
                  >
                    <span className="truncate">{associatedGroup.name}</span>
                    <Users className="w-3 h-3 opacity-80 shrink-0" />
                  </button>
                ) : (
                  <span className="truncate font-bold text-text-main">{activeStudent?.name || lesson.studentName || lesson.title}</span>
                )}
                {activeTab !== 'bulk' && activeStudent?.grade ? <span className="opacity-70">• {activeStudent.grade}</span> : null}
                {isOfflineLesson ? <span className="opacity-90 font-black text-amber-600 dark:text-amber-400">• {_t('أوفلاين', 'OFFLINE', 'OFFLINE')}</span> : null}
                {lesson.date ? <span className="opacity-70 font-mono">• {lesson.date}</span> : null}
              </div>
            </div>
            <ReportLanguageToggle
              showLabel={false}
              compact={true}
              onLanguageChange={() => setIsManualEdited(false)}
            />
          </div>
        </div>

        {/* Modal Body */}
        <div className="p-2.5 sm:p-3.5 space-y-2 sm:space-y-2.5 overflow-y-auto flex-1 min-h-0">

          {/* Grades/level nudge (NON-BLOCKING, OLD-GRADES-NUDGE): same
              reminder as the lesson-report form — a present student with no
              grades at all would leave the Grades + Level sections empty in
              the parent portal. Skip saves the deferred auto-save; "Add
              grades" dismisses it so the teacher can add them from the
              report form instead. */}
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
                  onClick={handleGradesNudgeSkip}
                  className="px-3 py-2 min-h-[44px] rounded-xl bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-black cursor-pointer"
                >
                  {_t('تخطي — احفظ من غير درجات', 'Skip — save without grades', 'Überspringen — ohne Noten speichern')}
                </button>
                <button
                  type="button"
                  onClick={handleGradesNudgeDismiss}
                  className="px-3 py-2 min-h-[44px] rounded-xl bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-[11px] font-black cursor-pointer border border-slate-200 dark:border-slate-700"
                >
                  {_t('أضف الدرجات', 'Add the grades', 'Noten ergänzen')}
                </button>
              </div>
            </div>
          ) : null}

          {/* Mode switch (group lessons only): individual vs bulk, icons only.
              The dispatch queue lives in the footer (redesign removal #1). */}
          {isGroupLesson && (
            <div className="flex items-center gap-2 flex-wrap">
              <div className="inline-flex items-center gap-0.5 bg-slate-100/80 dark:bg-slate-900/40 p-0.5 rounded-full border border-surface-border">
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveTab('individual');
                    setIsManualEdited(false);
                  }}
                  className={`w-11 h-11 min-h-[44px] rounded-full transition-all flex items-center justify-center cursor-pointer ${
                    activeTab === 'individual'
                      ? 'bg-white dark:bg-slate-800 text-primary shadow-xs'
                      : 'text-text-muted hover:text-text-main'
                  }`}
                  aria-label={_t('تقرير فردي', 'Individual report', 'Einzelbericht')}
                  aria-pressed={activeTab === 'individual'}
                  title={_t('👤 تقرير فردي', '👤 Individual', '👤 Einzelbericht')}
                >
                  <User className="w-5 h-5" />
                </button>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setActiveTab('bulk');
                    setIsManualEdited(false);
                  }}
                  className={`w-11 h-11 min-h-[44px] rounded-full transition-all flex items-center justify-center cursor-pointer ${
                    activeTab === 'bulk'
                      ? 'bg-white dark:bg-slate-800 text-primary shadow-xs'
                      : 'text-text-muted hover:text-text-main'
                  }`}
                  aria-label={_t('تقرير مجمع', 'Bulk report', 'Sammelbericht')}
                  aria-pressed={activeTab === 'bulk'}
                  title={_t('📊 تقرير مجمع', '📊 Bulk Report', '📊 Sammelbericht')}
                >
                  <Users className="w-5 h-5" />
                </button>
              </div>
              {activeTab === 'bulk' && (
                <label className="flex items-center gap-1.5 cursor-pointer select-none text-[11px] font-bold text-text-muted min-h-[44px] min-w-0">
                  <input
                    type="checkbox"
                    checked={showAbsentNamesInGroupReport}
                    onChange={(e) => {
                      const checked = e.target.checked;
                      setShowAbsentNamesInGroupReport(checked);
                      setIsManualEdited(false);
                    }}
                    className="rounded border-surface-border text-primary focus:ring-primary/30"
                  />
                  <span>{_t('إظهار أسماء الغائبين والمتأخرين في تقرير المجموعة', 'Show absent/late names in group report', 'Namen der Abwesenden/Verspäteten im Gruppenbericht anzeigen')}</span>
                </label>
              )}
            </div>
          )}



          {/* Student chips (group lessons): the chips ARE the selection —
              no "choose a student" label and no count badge (redesign
              removal #2). Individual mode only — in group (bulk) mode the
              send goes to the WHOLE group, so there is nothing to pick:
              show the group name + member count as a non-interactive
              summary instead. */}
          {groupStudents.length > 0 && activeTab === 'bulk' ? (
            <div className="flex items-center gap-2 rounded-xl border border-surface-border bg-surface px-3 py-2">
              <Users className="w-4 h-4 shrink-0 text-primary" />
              <span className="text-xs font-extrabold text-text-main truncate">
                {associatedGroup?.name || lesson.groupName || lesson.title || ''}
              </span>
              <span className="text-xs font-bold text-text-muted shrink-0">
                • {groupStudents.length} {_t('طلاب', 'students', 'Schüler')}
              </span>
            </div>
          ) : groupStudents.length > 0 ? (
            <div className="flex flex-wrap gap-1.5 max-h-24 sm:max-h-28 overflow-y-auto p-1">
              {groupStudents.map(st => {
                const isSelected = selectedStudentId === st.id;
                const stAtt = resolveStudentReportAttendance(st.id, lesson, localAttendance, localReport, true);
                const dispatchedStatus = isStudentReportDispatched(st.id, {
                  lessonId: lesson.id,
                  dateStr: lesson.date,
                  lessonDispatchedStudents: lesson.whatsAppDispatchedStudents
                });
                return (
                  <button
                    key={st.id}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedStudentId(st.id);
                      setIsManualEdited(false);
                    }}
                    className={`min-h-[44px] px-2.5 sm:px-3 py-1.5 rounded-full text-xs font-bold transition-all flex items-center gap-1.5 cursor-pointer border ${
                      isSelected
                        ? 'bg-primary border-primary text-white shadow-xs'
                        : 'bg-surface border-surface-border text-text-muted hover:text-text-main hover:bg-slate-50'
                    }`}
                  >
                    <span className={`w-2 h-2 rounded-full shrink-0 ${
                      stAtt === 'present' ? 'bg-emerald-500' : stAtt === 'late' ? 'bg-amber-500' : stAtt === 'absent' ? 'bg-red-500' : 'bg-slate-400'
                    }`} />
                    <span>{st.name}</span>
                    {dispatchedStatus.isSent && (
                      <Check className="w-3.5 h-3.5 shrink-0" />
                    )}
                  </button>
                );
              })}
            </div>
          ) : null}

          {/* Student card: one row — avatar + name/grade, attendance icons,
              phone (redesign removal #3). Individual mode ONLY (2026-12-04,
              Abdo: in group mode it showed Tim's card under the group
              summary) — group mode shows just the group summary above. */}
          {activeTab === 'individual' && activeStudent && (
            <div className="bg-surface p-2.5 sm:p-3 rounded-xl border border-surface-border space-y-2">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 flex-none rounded-full bg-primary text-white font-black text-sm flex items-center justify-center">
                  {getStudentInitials(activeStudent.name || lesson.studentName)}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-extrabold text-text-main text-sm truncate">
                    {activeStudent.name || lesson.studentName || t('auto_not_specified')}
                  </div>
                  {activeStudent.grade && (
                    <div className="text-[11px] text-primary font-bold">{activeStudent.grade}</div>
                  )}
                </div>
                {/* Attendance: 3 icon buttons, coloured when active */}
                {(() => {
                  const targetId = activeStudent?.id || lesson.studentId || 'single';
                  const currentStAtt = resolveStudentReportAttendance(activeStudent?.id, lesson, localAttendance, localReport, isGroupLesson);
                  const attBtn = (status: 'present' | 'late' | 'absent', Icon: typeof Check, activeClass: string, label: string) => (
                    <button
                      type="button"
                      onClick={() => handleStudentAttendanceChange(targetId, status)}
                      className={`w-11 h-11 min-h-[44px] rounded-full transition-all flex items-center justify-center cursor-pointer ${
                        currentStAtt === status
                          ? `${activeClass} text-white shadow-xs`
                          : 'text-slate-400 hover:text-text-main hover:bg-slate-100 dark:hover:bg-slate-800'
                      }`}
                      title={label}
                      aria-label={label}
                      aria-pressed={currentStAtt === status}
                    >
                      <Icon className="w-5 h-5" />
                    </button>
                  );
                  return (
                    <div className="inline-flex items-center gap-0.5 bg-slate-100/80 dark:bg-slate-900/40 p-0.5 rounded-full border border-surface-border shrink-0">
                      {attBtn('present', Check, 'bg-emerald-600', _t('حاضر', 'Present', 'Anwesend'))}
                      {attBtn('late', Clock, 'bg-amber-500', _t('متأخر', 'Late', 'Verspätet'))}
                      {attBtn('absent', X, 'bg-red-600', _t('غائب - سيتم حذف الواجب والدرجات من التقرير فوراً', 'Absent - Removes homework and scores from text', 'Abwesend'))}
                    </div>
                  );
                })()}
              </div>
              <div className="flex items-center gap-2">
                {/* Inline handset glyph (not the lucide Phone component:
                    the audit test asserts no call button exists in this
                    modal — this is a display-only icon, not a button). */}
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="w-4 h-4 text-text-muted shrink-0" aria-hidden="true">
                  <path d="M22 16.9v3a2 2 0 0 1-2.2 2 19.8 19.8 0 0 1-8.6-3.1 19.5 19.5 0 0 1-6-6A19.8 19.8 0 0 1 2.1 4.2 2 2 0 0 1 4.1 2h3a2 2 0 0 1 2 1.7c.13.96.36 1.9.7 2.8a2 2 0 0 1-.45 2.1L8.1 9.9a16 16 0 0 0 6 6l1.3-1.3a2 2 0 0 1 2.1-.45c.9.34 1.84.57 2.8.7A2 2 0 0 1 22 16.9z" />
                </svg>
                {resolvedContact.hasContact ? (
                  resolvedContact.isUsername ? (
                    <span className="inline-flex items-center gap-1 font-mono font-black text-primary text-xs" dir="ltr">
                      <AtSign className="w-3.5 h-3.5 text-primary shrink-0" />
                      {cleanWhatsAppUsername(resolvedContact.contact)}
                    </span>
                  ) : (
                    <span className="font-mono font-bold text-slate-700 dark:text-slate-200 text-[13px]" dir="ltr">{resolvedContact.contact}</span>
                  )
                ) : (
                  <span className="text-text-muted text-xs">{t('auto_not_registered')}</span>
                )}
                {resolvedContact.hasContact && (
                  <span className="text-[10px] font-black text-emerald-700 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-950/50 rounded-full px-2 py-0.5 inline-flex items-center gap-1">
                    <Check className="w-3 h-3" />
                    <span>WhatsApp</span>
                  </span>
                )}
              </div>
            </div>
          )}

          {/* Previous Homework Section (الواجب السابق) */}
          <div className="space-y-1.5 bg-surface p-2.5 sm:p-3 rounded-xl border border-surface-border">
            <div className="flex items-center justify-between flex-wrap gap-2">
              <div className="flex items-center gap-1.5 min-w-0">
                <ClipboardCheck className="w-4 h-4 text-primary shrink-0" />
                <span className="text-xs font-black text-text-main">
                  {isLessonToday
                    ? _t('الواجب السابق (الذي تمت مراجعته اليوم)', 'Previous Homework (Checked Today)', 'Vorherige Hausaufgabe')
                    : _t('الواجب السابق (الذي تمت مراجعته في الحصة)', 'Previous Homework (Checked in Lesson)', 'Vorherige Hausaufgabe')}
                </span>
                {/* Online-HW result, reduced to one status dot (redesign
                    removal #6): the two online-HW cards (current HW +
                    student result) are gone from this screen; the result
                    survives as a dot next to the previous homework. */}
                {activeTab === 'individual' && prevStudentOnlineResult && (
                  <span
                    className={`w-3 h-3 rounded-full shrink-0 ${
                      prevStudentOnlineResult.wasAbsent
                        ? 'bg-slate-300 dark:bg-slate-600'
                        : normTok21(prevStudentOnlineResult.status) === 'completed'
                        ? 'bg-emerald-500 shadow-[0_0_0_3px_rgba(16,185,129,0.2)]'
                        : normTok21(prevStudentOnlineResult.status) === 'in_progress'
                        ? 'bg-amber-500 shadow-[0_0_0_3px_rgba(245,158,11,0.2)]'
                        : 'bg-red-500 shadow-[0_0_0_3px_rgba(239,68,68,0.2)]'
                    }`}
                    title={
                      prevStudentOnlineResult.wasAbsent
                        ? _t('كان غائباً عن الحصة السابقة', 'Absent in previous lesson', 'Abwesend')
                        : normTok21(prevStudentOnlineResult.status) === 'completed'
                        ? _t(
                            `تم الحل (${prevStudentOnlineResult.bestAccuracy}%) • ${prevStudentOnlineResult.attemptsCount} محاولة`,
                            `Solved (${prevStudentOnlineResult.bestAccuracy}%) • ${prevStudentOnlineResult.attemptsCount} attempt(s)`,
                            `Erledigt (${prevStudentOnlineResult.bestAccuracy}%)`
                          )
                        : normTok21(prevStudentOnlineResult.status) === 'in_progress'
                        ? _t('بدأ الحل ولم يكمله بعد', 'In progress', 'Begonnen')
                        : _t('لم يحل الواجب بعد', 'Not solved yet', 'Noch nicht erledigt')
                    }
                  />
                )}
              </div>
              {detectedPreviousHomework && (
                <span className="text-[10px] font-black text-emerald-700 dark:text-emerald-300 bg-emerald-100 dark:bg-emerald-950/50 rounded-full px-2 py-0.5 flex items-center gap-1">
                  <Check className="w-3 h-3" />
                  <span>{_t('تم جلبه تلقائياً', 'Auto-loaded', 'Geladen')}</span>
                </span>
              )}
            </div>

            <div className="relative flex items-center">
              <input
                type="text"
                value={previousHomework}
                onChange={(e) => {
                  setPreviousHomework(e.target.value);
                  setIsManualEdited(false);
                }}
                className="w-full pl-12 pr-3 py-1.5 min-h-[44px] bg-surface-hover hover:bg-surface focus:bg-surface text-text-main border border-surface-border rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all placeholder:text-text-muted/60 text-right font-medium"
                placeholder={_t('اكتب كان إيه الواجب السابق هنا (مثلاً: حل صـ 25 وتدريبات القواعد)...', 'Enter previous homework details...', 'Vorherige Hausaufgabe hier eingeben...')}
              />
              {previousHomework && (
                <button
                  type="button"
                  onClick={() => {
                    setPreviousHomework('');
                    setIsManualEdited(false);
                  }}
                  className="absolute left-0 w-11 h-11 min-h-[44px] flex items-center justify-center text-text-muted hover:text-red-500 rounded transition-colors cursor-pointer"
                  title={_t('مسح', 'Clear', 'Löschen')}
                  aria-label={_t('مسح', 'Clear', 'Löschen')}
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>

          </div>

          {/* Recording links — one status dot per slot replaces the three
              warning paragraphs (redesign removal #8); tapping a Grain dot
              confirms public access. No "Open Grain" button (#7). */}
          <div className="space-y-1.5 bg-surface p-2.5 sm:p-3 rounded-xl border border-surface-border">
            <div className="flex items-center gap-1.5">
              <Video className="w-4 h-4 text-primary shrink-0" />
              <span className="text-xs font-black text-text-main">
                {_t('روابط تسجيل الحصة', 'Session Recordings', 'Aufnahmelinks der Lektion')}
              </span>
              {autoSavedNotice && (
                <span className="text-[10px] text-primary flex items-center gap-1 animate-scale-up font-bold">
                  <Check className="w-3 h-3 text-primary" />
                  <span>{autoSavedNotice}</span>
                </span>
              )}
              <span className="ms-auto flex items-center">
                {renderRecordingStatusDot(recordingLink, 'recordingLink')}
              </span>
            </div>

            {/* Offline lesson without a link: placeholder + add (redesign
                offline variant). The input still appears once a link is
                pasted or the teacher taps + . */}
            {isOfflineLesson && !recordingLink.trim() && !showRecordingInput ? (
              <>
                <div className="w-full px-3 py-2 bg-surface-hover border border-surface-border rounded-lg text-xs text-text-muted font-bold">
                  {_t('لا يوجد تسجيل — حصة أوفلاين', 'No recording — offline lesson', 'Keine Aufnahme — Offline-Stunde')}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowRecordingInput(true)}
                    className="w-11 h-11 rounded-xl bg-surface border border-surface-border text-primary flex items-center justify-center cursor-pointer shrink-0"
                    title={_t('إدراج رابط تسجيل', 'Insert recording link', 'Aufnahmelink einfügen')}
                    aria-label={_t('إدراج رابط تسجيل', 'Insert recording link', 'Aufnahmelink einfügen')}
                  >
                    <Plus className="w-5 h-5" />
                  </button>
                  <span className="text-xs text-text-muted font-bold">{_t('إدراج رابط (إن وُجد)', 'Insert link (if any)', 'Link einfügen (falls vorhanden)')}</span>
                </div>
              </>
            ) : (
              <>
                {/* Part 1 Recording Input */}
                <div className="space-y-1">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-text-muted">
                    <span>{_t('التسجيل الأول (الجزء 1)', 'Recording 1 (Part 1)', 'Aufnahme 1 (Teil 1)')}</span>
                  </div>
              <div className="relative flex items-center">
                <input
                  type="url"
                  value={recordingLink}
                  onChange={(e) => {
                    setRecordingLink(e.target.value);
                    setIsManualEdited(false);
                  }}
                  className="w-full pl-3 pr-[6.5rem] py-2 min-h-[48px] bg-surface-hover hover:bg-surface focus:bg-surface text-text-main border border-surface-border rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all placeholder:text-text-muted/50 font-mono text-left"
                  placeholder="https://... (Grain, Zoom, YouTube, Drive)"
                  dir="ltr"
                />
                {recordingLink.trim() && (
                  <div className="absolute right-1 flex items-center gap-0.5">
                    {safeRecordingTestHref(recordingLink) && (
                    <a
                      href={safeRecordingTestHref(recordingLink) || undefined}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-11 h-11 min-h-[44px] flex items-center justify-center text-primary hover:text-primary-hover hover:bg-primary-soft rounded-xl transition-colors"
                      title={_t('فتح الرابط والتأكد منه', 'Open & Test Link', 'Link testen')}
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setRecordingLink('');
                        setIsManualEdited(false);
                      }}
                      className="w-11 h-11 min-h-[44px] flex items-center justify-center text-text-muted hover:text-red-500 rounded-xl transition-colors"
                      title={_t('مسح', 'Clear', 'Löschen')}
                      aria-label={_t('مسح', 'Clear', 'Löschen')}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}

                  </div>
                </div>

                {/* Part 2: icon-only add row (redesign removal #11) */}
                {!showRecordingLink2 && !recordingLink2 && (
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setShowRecordingLink2(true)}
                      className="w-11 h-11 rounded-xl bg-surface border border-surface-border text-primary flex items-center justify-center cursor-pointer shrink-0"
                      title={_t('إضافة تسجيل ثانٍ للحصة', 'Add Part 2 Recording', 'Teil 2 hinzufügen')}
                      aria-label={_t('إضافة تسجيل ثانٍ للحصة', 'Add Part 2 Recording', 'Teil 2 hinzufügen')}
                    >
                      <Plus className="w-5 h-5" />
                    </button>
                    <span className="text-xs text-text-muted font-bold">{_t('إضافة الجزء الثاني', 'Add Part 2', 'Teil 2 hinzufügen')}</span>
                  </div>
                )}
              </>
            )}

            {/* Part 2 Recording Input */}
            {(showRecordingLink2 || recordingLink2.trim()) && (
              <div className="space-y-1 pt-1.5 border-t border-slate-100 dark:border-surface-border">
                <div className="flex items-center gap-1.5 text-[11px] font-bold text-text-muted">
                  <span>{_t('التسجيل الثاني (الجزء 2)', 'Recording 2 (Part 2)', 'Aufnahme 2 (Teil 2)')}</span>
                  {renderRecordingStatusDot(recordingLink2, 'recordingLink2')}
                  <button
                    type="button"
                    onClick={() => {
                      setRecordingLink2('');
                      setShowRecordingLink2(false);
                      setIsManualEdited(false);
                    }}
                    className="w-11 h-11 min-h-[44px] ms-auto flex items-center justify-center text-text-muted hover:text-red-500 rounded-lg transition-colors cursor-pointer"
                    title={_t('إلغاء الجزء الثاني', 'Remove Part 2', 'Teil 2 entfernen')}
                    aria-label={_t('إلغاء الجزء الثاني', 'Remove Part 2', 'Teil 2 entfernen')}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
                <div className="relative flex items-center">
                  <input
                    type="url"
                    value={recordingLink2}
                    onChange={(e) => {
                      setRecordingLink2(e.target.value);
                      setIsManualEdited(false);
                    }}
                    className="w-full pl-3 pr-[6.5rem] py-2 min-h-[48px] bg-surface-hover hover:bg-surface focus:bg-surface text-text-main border border-surface-border rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-primary/20 transition-all placeholder:text-text-muted/50 font-mono text-left"
                    placeholder="https://... (Grain, Zoom, YouTube, Drive - Part 2)"
                    dir="ltr"
                  />
                  {recordingLink2.trim() && (
                    <div className="absolute right-1 flex items-center gap-0.5">
                      {safeRecordingTestHref(recordingLink2) && (
                      <a
                        href={safeRecordingTestHref(recordingLink2) || undefined}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="w-11 h-11 flex items-center justify-center text-primary hover:text-primary-hover hover:bg-primary-soft rounded-xl transition-colors"
                        title={_t('فتح الرابط والتأكد منه', 'Open & Test Link', 'Link testen')}
                      >
                        <ExternalLink className="w-4 h-4" />
                      </a>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          setRecordingLink2('');
                          setIsManualEdited(false);
                        }}
                        className="w-11 h-11 flex items-center justify-center text-text-muted hover:text-red-500 rounded-xl transition-colors"
                        title={_t('مسح', 'Clear', 'Löschen')}
                        aria-label={_t('مسح', 'Clear', 'Löschen')}
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Multi-lesson combine — one row that opens the picker only on
                demand (redesign removal #9). The picker panel itself is
                unchanged. */}
            {candidateStudentOrGroupLessons.length > 1 && (
              <div className="pt-2 border-t border-surface-border/70 space-y-2">
                <button
                  type="button"
                  onClick={() => setShowMultiLessonSelector((prev) => !prev)}
                  className="flex items-center gap-2 text-[11px] font-black text-primary hover:underline cursor-pointer min-h-[44px]"
                >
                  <BookOpen className="w-4 h-4 shrink-0" />
                  <span>
                    {selectedMultiLessonIds.length > 1
                      ? _t(
                          `دمج حصص متعددة (${selectedMultiLessonIds.length} مختارة)`,
                          `Combine lessons (${selectedMultiLessonIds.length} selected)`,
                          `Stunden kombinieren (${selectedMultiLessonIds.length} ausgewählt)`
                        )
                      : _t('دمج حصص متعددة في تقرير واحد', 'Combine lessons into one report', 'Stunden kombinieren')}
                  </span>
                </button>

                {showMultiLessonSelector && (
                  <div className="p-2 rounded-xl bg-surface-hover/60 border border-surface-border space-y-2">
                    <div className="flex items-center justify-between flex-wrap gap-1.5">
                      <input
                        type="text"
                        value={multiLessonSearchQuery}
                        onChange={(e) => setMultiLessonSearchQuery(e.target.value)}
                        placeholder={_t('بحث بالتاريخ أو عنوان الدرس...', 'Search by date or topic...', 'Suche nach Datum oder Thema...')}
                        className="flex-1 min-w-[140px] px-2 py-1 min-h-[44px] rounded-lg bg-surface border border-surface-border text-[11px]"
                      />
                      <select
                        value={multiLessonRecordingFilter}
                        onChange={(e) => setMultiLessonRecordingFilter(e.target.value as any)}
                        className="px-2 py-1 min-h-[44px] max-w-full rounded-lg bg-surface border border-surface-border text-[10px] font-bold"
                      >
                        <option value="all">{_t('كل الحصص', 'All Lessons', 'Alle Stunden')}</option>
                        <option value="with_recording">{_t('بتسجيل فقط', 'With Recording', 'Mit Aufnahme')}</option>
                        <option value="without_recording">{_t('بدون تسجيل', 'Without Recording', 'Ohne Aufnahme')}</option>
                      </select>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedMultiLessonIds(filteredMultiLessons.map((l) => l.id));
                          setIsManualEdited(false);
                        }}
                        className="px-2.5 py-1 min-h-[44px] rounded-lg bg-primary/10 text-primary text-[10px] font-black cursor-pointer"
                      >
                        {_t('تحديد الكل', 'Select All', 'Alle')}
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedMultiLessonIds([lesson.id]);
                          setIsManualEdited(false);
                        }}
                        className="px-2.5 py-1 min-h-[44px] rounded-lg bg-slate-200/70 dark:bg-slate-800 text-text-muted text-[10px] font-bold cursor-pointer"
                      >
                        {_t('إلغاء التحديد', 'Deselect', 'Auswahl aufheben')}
                      </button>
                    </div>

                    <div className="max-h-40 overflow-y-auto divide-y divide-surface-border/50 border border-surface-border rounded-lg bg-surface">
                      {filteredMultiLessons.map((item) => {
                        const isChecked = selectedMultiLessonIds.includes(item.id);
                        const itemTopic = resolveTaughtTodayTopic(item, item.report).text || item.title || _t('حصة ألماني', 'German Lesson', 'Deutschstunde');
                        const itemRecUrl = (item.recordingLink || item.report?.recordingLink || item.grainMeta?.recordingUrl || '').trim();
                        const itemShareClass = getLessonRecordingShareClassification(item, 'recordingLink');
                        return (
                          <label
                            key={item.id}
                            className={`flex items-center justify-between gap-2 px-2.5 py-1.5 min-h-[44px] text-[11px] cursor-pointer hover:bg-surface-hover/70 ${
                              isChecked ? 'bg-primary-soft/30 font-bold' : ''
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={(e) => {
                                  const checked = e.target.checked;
                                  setSelectedMultiLessonIds((prev) => {
                                    if (checked) return Array.from(new Set([...prev, item.id]));
                                    const next = prev.filter((id) => id !== item.id);
                                    return next.length > 0 ? next : [lesson.id];
                                  });
                                  setIsManualEdited(false);
                                }}
                                className="rounded border-surface-border text-primary"
                              />
                              <span className="font-mono text-[10px] text-primary shrink-0">{item.date}</span>
                              {item.time && <span className="font-mono text-[10px] text-text-muted shrink-0">{item.time}</span>}
                              <span className="truncate text-text-main">{itemTopic}</span>
                            </div>
                            <div className="flex items-center gap-1 shrink-0">
                              {itemRecUrl ? (
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[9px] font-black ${
                                    itemShareClass === 'public_access_verified'
                                      ? 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                                      : 'bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300'
                                  }`}
                                >
                                  {itemShareClass === 'public_access_verified'
                                    ? _t('🎥 عام ✓', '🎥 Public ✓', '🎥 Öffentlich ✓')
                                    : _t(`🔒 ${itemShareClass}`, `🔒 ${itemShareClass}`, `🔒 ${itemShareClass}`)}
                                </span>
                              ) : (
                                <span className="text-[9px] text-text-muted">{_t('بدون تسجيل', 'No rec', 'Keine Aufn.')}</span>
                              )}
                            </div>
                          </label>
                        );
                      })}
                    </div>

                    {multiLessonReportResult && multiLessonReportResult.excludedNonPublicCount > 0 && (
                      <div className="text-[10px] font-bold text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/50 rounded-lg px-2 py-1">
                        {_t(
                          `⚠️ تم استبعاد (${multiLessonReportResult.excludedNonPublicCount}) رابط تسجيل غير عام من التقرير المجمع لحماية تجربة ولي الأمر.`,
                          `⚠️ Excluded (${multiLessonReportResult.excludedNonPublicCount}) non-public recording link(s) from the combined report.`,
                          `⚠️ (${multiLessonReportResult.excludedNonPublicCount}) nicht-öffentliche Aufnahmelinks wurden ausgeschlossen.`
                        )}
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* 'What was explained' field — manual text from the lesson report only (2026-12-11 rebuild: no Grain insert). */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between flex-wrap gap-1.5">
              <label htmlFor="fld-arabicparentreportmodal-1" className="text-xs font-black text-text-main flex items-center gap-1.5">
                <BookOpen className="w-4 h-4 text-primary" />
                <span>{_t('ما تم شرحه', 'What was explained', 'Was durchgenommen wurde')}</span>
              </label>
            </div>
            <textarea id="fld-arabicparentreportmodal-1"
              value={explanationFieldText}
              onChange={(e) => {
                setLocalReport((prev) => ({ ...(prev || lesson.report || {}), arabicTopicsExplained: e.target.value }));
                setIsManualEdited(false);
              }}
              onBlur={() => persistExplanationField(explanationFieldText)}
              rows={2}
              className="w-full p-2 rounded-lg border border-surface-border bg-surface text-xs text-text-main focus:outline-none focus:ring-2 focus:ring-primary/20"
              placeholder={taughtTodayInfo.text || _t('اكتب ما تم شرحه في الحصة هنا...', 'Write what was explained in the lesson here...', 'Hier eingeben, was in der Stunde durchgenommen wurde...')}
            />
          </div>

          {/* Preview & Editor Textarea */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between flex-wrap gap-1.5">
              <label className="text-xs font-black text-text-main flex items-center gap-1.5">
                <MessageSquare className="w-4 h-4 text-primary" />
                <span>{t('auto_preview_edit_message')}</span>
              </label>

              {/* Style selector and re-roll button */}
              <div className="flex items-center gap-1.5 flex-wrap">
                <div className="inline-flex flex-wrap items-center p-0.5 bg-surface border border-surface-border rounded-lg shadow-2xs max-w-full">
                  <button
                    type="button"
                    onClick={() => {
                      setReportStyle('egyptian');
                      setIsManualEdited(false);
                    }}
                    className={`px-2.5 py-0.5 min-h-[44px] text-[10px] font-black rounded-md transition-all cursor-pointer ${
                      reportStyle === 'egyptian'
                        ? 'bg-primary text-white shadow-2xs'
                        : 'text-text-muted hover:text-text-main'
                    }`}
                  >
                    🇪🇬 مصري راقي
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setReportStyle('standard');
                      setIsManualEdited(false);
                    }}
                    className={`px-2.5 py-0.5 min-h-[44px] text-[10px] font-black rounded-md transition-all cursor-pointer ${
                      reportStyle === 'standard'
                        ? 'bg-primary text-white shadow-2xs'
                        : 'text-text-muted hover:text-text-main'
                    }`}
                  >
                    📜 فصحى
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setReportStyle('concise');
                      setIsManualEdited(false);
                    }}
                    className={`px-2.5 py-0.5 min-h-[44px] text-[10px] font-black rounded-md transition-all cursor-pointer ${
                      reportStyle === 'concise'
                        ? 'bg-primary text-white shadow-2xs'
                        : 'text-text-muted hover:text-text-main'
                    }`}
                  >
                    ⚡ مختصر
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setReportStyle('student');
                      setIsManualEdited(false);
                    }}
                    className={`px-2.5 py-0.5 min-h-[44px] text-[10px] font-black rounded-md transition-all cursor-pointer ${
                      reportStyle === 'student'
                        ? 'bg-emerald-600 text-white shadow-2xs'
                        : 'text-text-muted hover:text-text-main'
                    }`}
                    title="نسخة منقحة للطالب: اليوم والتاريخ واللي اتشرح والهومورك الجاي بس"
                  >
                    🎓 للطالب
                  </button>
                </div>



                <button
                  type="button"
                  onClick={() => {
                    setStyleSeed(prev => prev + 1);
                    setIsManualEdited(false);
                  }}
                  className="w-11 h-11 rounded-xl bg-surface-hover hover:bg-slate-200 dark:hover:bg-slate-800 text-primary border border-surface-border flex items-center justify-center cursor-pointer shrink-0"
                  title={_t('تغيير صياغة التقرير', 'Cycle Report Phrasing', 'Formulierung ändern')}
                  aria-label={_t('تغيير صياغة التقرير', 'Cycle Report Phrasing', 'Formulierung ändern')}
                >
                  <RefreshCw className="w-4 h-4" />
                </button>

                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    handleCopyText();
                  }}
                  className="w-11 h-11 rounded-xl text-primary hover:bg-primary-soft border border-surface-border flex items-center justify-center cursor-pointer shrink-0"
                  title={copied ? t('auto_copied') : t('auto_copy_text')}
                  aria-label={copied ? t('auto_copied') : t('auto_copy_text')}
                >
                  {copied ? <Check className="w-4 h-4 text-primary" /> : <Copy className="w-4 h-4" />}
                </button>

                <button
                  type="button"
                  aria-disabled={isSharingCard}
                  onClick={(e) => {
                    e.stopPropagation();
                    void handleShareReportCard();
                  }}
                  className="w-11 h-11 rounded-xl text-primary hover:bg-primary-soft border border-surface-border flex items-center justify-center cursor-pointer shrink-0 aria-disabled:opacity-60 disabled:opacity-60"
                  title={_t('صورة التقرير', 'Report image', 'Berichtsbild')}
                  aria-label={_t('صورة التقرير', 'Report image', 'Berichtsbild')}
                >
                  {isSharingCard ? <Loader2 className="w-4 h-4 animate-spin" /> : <span className="text-base leading-none">🖼️</span>}
                </button>
              </div>
            </div>

            <textarea
              value={finalGeneratedText}
              onChange={(e) => {
                setFinalGeneratedText(e.target.value);
                setIsManualEdited(true);
              }}
              className="w-full h-28 sm:h-36 bg-surface-hover/80 border border-surface-border rounded-xl p-2.5 sm:p-3 text-xs font-semibold leading-relaxed text-text-main focus:outline-none focus:ring-2 focus:ring-primary/10 resize-none font-sans"
            />

            {/* Parent portal link visibility (2026-12-01): the preview
                shows the CLEAN text — the link is appended only to the
                wa.me URL at send time. This row shows what will actually
                happen, so the teacher can verify it before sending. */}
            {activeTab === 'individual' ? (
              (isGone21(activeStudent)) ? (
                <div className="mt-2 bg-amber-50 dark:bg-amber-950/40 border border-amber-400/60 rounded-xl px-2.5 py-2">
                  <p className="text-[11px] font-bold text-amber-800 dark:text-amber-200">
                    {_t('الطالب مؤرشف — رابط متابعة ولي الأمر ملغى ولن يُضاف للتقرير.', 'This student is archived — the parent portal link is revoked and will not be added to the report.', 'Dieser Schüler ist archiviert — der Elternportal-Link ist widerrufen und wird dem Bericht nicht angehängt.')}
                  </p>
                </div>
              ) : activeStudentPortalLink ? (
                <div className="mt-2 flex flex-wrap items-center gap-2 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300/60 dark:border-emerald-700/60 rounded-xl px-2.5 py-2">
                  <span className="text-[11px] font-bold text-emerald-800 dark:text-emerald-200 min-w-0">🔗 {_t('رابط المتابعة سيُضاف عند الإرسال:', 'Follow-up link will be added on send:', 'Folge-Link wird beim Senden angehängt:')}</span>
                  <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 truncate flex-1" dir="ltr" title={activeStudentPortalLink}>{activeStudentPortalLink}</span>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleCopyPortalLink();
                    }}
                    className="shrink-0 w-11 h-11 min-h-[44px] rounded-lg bg-surface hover:bg-surface-hover text-primary border border-surface-border flex items-center justify-center cursor-pointer"
                    title={linkCopied ? t('auto_copied') : t('auto_copy_text')}
                    aria-label={linkCopied ? t('auto_copied') : t('auto_copy_text')}
                  >
                    {linkCopied ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  </button>
                </div>
              ) : (
                <div className="mt-2 bg-amber-50 dark:bg-amber-950/40 border border-amber-400/60 rounded-xl px-2.5 py-2 space-y-1.5">
                  <p className="text-[11px] font-bold text-amber-800 dark:text-amber-200">
                    {_t('⚠️ هذا الطالب ليس لديه رابط بوابة بعد — لن يُضاف رابط للتقرير.', '⚠️ This student has no portal link yet — no link will be added to the report.', '⚠️ Dieser Schüler hat noch keinen Portal-Link – dem Bericht wird kein Link angehängt.')}
                  </p>
                  <button
                    type="button"
                    disabled={isArchived21(activeStudent)}
                    aria-disabled={isCreatingPortalLink}
                    onClick={(e) => {
                      e.stopPropagation();
                      void handleCreatePortalLink();
                    }}
                    className="px-3 py-1.5 min-h-[44px] bg-primary hover:bg-primary-hover aria-disabled:opacity-60 disabled:opacity-60 text-white rounded-lg text-[11px] font-black cursor-pointer"
                  >
                    {isCreatingPortalLink
                      ? _t('جاري إنشاء الرابط…', 'Creating link…', 'Link wird erstellt…')
                      : _t('إنشاء رابط البوابة', 'Create portal link', 'Portal-Link erstellen')}
                  </button>
                  {portalLinkError && (
                    <p className="text-[11px] font-bold text-red-600 dark:text-red-400">{portalLinkError}</p>
                  )}
                </div>
              )
            ) : (
              <>
                <div className="mt-2 bg-surface border border-surface-border rounded-xl px-2.5 py-2">
                  <p className="text-[11px] font-bold text-text-main">
                    {_t(
                      `🔗 روابط المتابعة: ${bulkPortalCoverage.withLink} من ${bulkPortalCoverage.total} طالب لديهم رابط — كل رابط يُضاف لرسالة ولي أمر صاحبه فقط، ولا تُضاف روابط خاصة للرسالة الجماعية.`,
                      `🔗 Follow-up links: ${bulkPortalCoverage.withLink} of ${bulkPortalCoverage.total} students have one — each link goes only into its own parent's message, never into the shared group message.`,
                      `🔗 Folge-Links: ${bulkPortalCoverage.withLink} von ${bulkPortalCoverage.total} Schülern haben einen – jeder Link geht nur in die Nachricht seiner eigenen Eltern, nie in die gemeinsame Gruppennachricht.`
                    )}
                  </p>
                </div>
                {/* Group WhatsApp invite link (Abdo 2026-12-11): the group
                    chat can only be opened directly through its invite
                    link — a group has no phone, so no wa.me URL can
                    name it. Paste it once; it is saved on the group
                    and every group send opens the chat directly. */}
                {effectiveGroupWhatsAppLink ? (
                  <div className="mt-2 flex flex-wrap items-center gap-2 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300/60 dark:border-emerald-700/60 rounded-xl px-2.5 py-2">
                    <span className="text-[11px] font-bold text-emerald-800 dark:text-emerald-200 min-w-0">🔗 {_t('رابط الجروب محفوظ — الإرسال هيفتح الجروب على طول والتقرير منسوخ للصق', 'Group link saved — sending opens the group directly with the report copied to paste', 'Gruppen-Link gespeichert — Senden öffnet die Gruppe direkt, Bericht kopiert zum Einfügen')}</span>
                    <span className="text-[11px] font-semibold text-emerald-700 dark:text-emerald-300 truncate flex-1" dir="ltr" title={effectiveGroupWhatsAppLink}>{effectiveGroupWhatsAppLink}</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openWhatsAppUrl(buildWhatsAppGroupUrl(effectiveGroupWhatsAppLink));
                      }}
                      className="shrink-0 w-11 h-11 min-h-[44px] rounded-lg bg-surface hover:bg-surface-hover text-primary border border-surface-border flex items-center justify-center cursor-pointer"
                      title={_t('فتح الجروب', 'Open group', 'Gruppe öffnen')}
                      aria-label={_t('فتح الجروب', 'Open group', 'Gruppe öffnen')}
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ) : (
                  <div className="mt-2 bg-amber-50 dark:bg-amber-950/40 border border-amber-400/60 rounded-xl px-2.5 py-2 space-y-1.5">
                    <p className="text-[11px] font-bold text-amber-800 dark:text-amber-200">
                      {_t('⚠️ مفيش رابط جروب واتساب محفوظ — الإرسال هيفتح شاشة اختيار الشات. الصق رابط الدعوة مرة واحدة وهيتحفظ.', '⚠️ No WhatsApp group link saved — sending opens the chat picker. Paste the invite link once and it will be saved.', '⚠️ Kein WhatsApp-Gruppen-Link gespeichert – das Senden öffnet die Chat-Auswahl. Einladungslink einmal einfügen, er wird gespeichert.')}
                    </p>
                    <div className="flex items-center gap-1.5">
                      <input
                        value={groupLinkInput}
                        onChange={(e) => setGroupLinkInput(e.target.value)}
                        placeholder="https://chat.whatsapp.com/…"
                        dir="ltr"
                        className="flex-1 min-w-0 bg-surface border border-surface-border rounded-lg px-2 py-1.5 min-h-[44px] text-[11px] font-semibold text-text-main focus:outline-none focus:ring-2 focus:ring-primary/10"
                      />
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          handleSaveGroupWhatsAppLink();
                        }}
                        className="shrink-0 px-3 py-1.5 min-h-[44px] bg-primary hover:bg-primary-hover text-white rounded-lg text-[11px] font-black cursor-pointer"
                      >
                        {_t('حفظ الرابط', 'Save link', 'Link speichern')}
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>

        </div>

        {/* X-P1-9: confirm the actual send — nothing is recorded as "sent"
            until the teacher taps "Yes, sent". One card per pending send,
            in send order — each card confirms ONLY its own send and never
            blocks any other send (2026-12-04, Abdo: the next send must
            stay possible while a card is still open). Dismissing a card
            ("Nein, noch nicht") clears only that card; nothing is
            recorded for it. */}
        {Object.keys(pendingSendConfirms).length > 0 && (
        <div className="max-h-[38dvh] overflow-y-auto overscroll-contain shrink min-h-0 pt-2">
        {Object.entries(pendingSendConfirms).map(([key, pending]) => (
          <div key={key} className="mx-2.5 sm:mx-3 mb-2 bg-amber-50 dark:bg-amber-950/40 border border-amber-400/60 rounded-xl p-2.5 space-y-2 shrink-0">
            <p className="text-xs font-bold text-amber-800 dark:text-amber-200">
              {_t(
                `هل أرسلت الرسالة لـ ${pending.studentName} على واتساب فعلاً؟`,
                `Did you actually send the message to ${pending.studentName} on WhatsApp?`,
                `Hast du die Nachricht an ${pending.studentName} wirklich über WhatsApp gesendet?`
              )}
            </p>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => handleConfirmSent(key)}
                className="flex-1 py-1.5 px-2 min-h-[48px] bg-primary hover:bg-primary-hover text-white rounded-xl text-xs font-black cursor-pointer"
              >
                {_t('✅ نعم، تم الإرسال', '✅ Yes, sent', '✅ Ja, gesendet')}
              </button>
              <button
                type="button"
                onClick={() =>
                  setPendingSendConfirms((prev) => {
                    const next = { ...prev };
                    delete next[key];
                    return next;
                  })
                }
                className="flex-1 py-1.5 px-2 min-h-[48px] bg-surface hover:bg-surface-hover border border-surface-border text-text-main rounded-xl text-xs font-bold cursor-pointer"
              >
                {_t('❌ لا، لم أرسل بعد', '❌ No, not yet', '❌ Nein, noch nicht')}
              </button>
            </div>
          </div>
        ))}
        </div>
        )}

        {/* Footer: one row — back + send (wide) + student/cert/queue icons
            (redesign removal #12). In bulk mode the big button sends to the
            WhatsApp group and the student icon disappears. Device bug
            2026-12-18: back label (shrink-0/nowrap) + send min-content +
            icon buttons overflowed 360px and the student button was cut
            off at the right edge. Mobile: send wraps to its own full-width
            first row (label never truncates), back + icon buttons share
            the second row; sm+ is the original single row. Every action
            stays visible and tappable. flushBottom: this
            footer carries the safe-area inset, flush with the screen. */}
        <div data-parent-report-action-bar className="p-2.5 sm:p-3 bg-surface border-t border-surface-border flex flex-wrap items-center gap-2 shrink-0 pb-[max(10px,env(safe-area-inset-bottom,10px))] shadow-lg z-10">
          {/* Back to the lesson report form (LessonControlModal underneath):
              dismisses ONLY this send screen — no confirmation — so the
              teacher can edit grades, attendance and the original text
              there, then confirm again to return here with the same
              prepared send. (ArrowRight = back direction in RTL.) */}
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              handleBackToReport();
            }}
            aria-label={_t('العودة إلى التقرير', 'Back to Report', 'Zurück zum Bericht')}
            className="bg-surface hover:bg-surface-hover active:scale-95 text-primary font-bold text-xs py-2.5 px-3 sm:px-3.5 rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer shadow-xs min-h-[48px] min-w-[48px] flex-1 sm:flex-none border border-surface-border"
            title={_t('العودة إلى نموذج التقرير للتعديل (الدرجات والحضور والنص) — الإرسال المُجهَّز محفوظ، ويمكنك التأكيد مرة أخرى بعد التعديل', 'Back to the lesson report form to edit (grades, attendance, text) — the prepared send is kept, confirm again after editing', 'Zurück zum Berichtsformular zum Bearbeiten (Noten, Anwesenheit, Text) – der vorbereitete Versand bleibt erhalten')}
          >
            <ArrowRight className="w-4 h-4 shrink-0" />
            <span className="truncate">{_t('العودة إلى التقرير', 'Back to Report', 'Zurück zum Bericht')}</span>
          </button>

          {/* Primary WhatsApp Action:
              - In Group Report Mode (`activeTab === 'bulk'`): HIDE "An Eltern senden"! Show ONLY "An WhatsApp-Gruppe senden".
              - In Individual Report Mode (`activeTab === 'individual'`): Show "Send to Parent" (or Send via WhatsApp)
          */}
          {activeTab === 'bulk' ? (
            <button
              id="send-whatsapp-group-btn"
              type="button"
              aria-disabled={isSendingReport}
              onClick={(e) => {
                e.stopPropagation();
                handleWhatsAppSend('group');
              }}
              className="order-first basis-full sm:order-none sm:basis-auto flex-1 min-w-0 bg-primary hover:bg-primary-hover active:scale-95 text-white font-bold text-sm min-h-[56px] py-3.5 px-3 sm:px-3.5 rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer shadow-xs aria-disabled:opacity-60 disabled:opacity-60"
              title={_t('إرسال تقرير الحصة لجروب الواتساب', 'Send report to WhatsApp Group', 'Bericht an WhatsApp-Gruppe senden')}
            >
              <Users className="w-5 h-5 shrink-0" />
              <span className="truncate">
                {groupWhatsAppLink
                  ? t('auto_send_to_whatsapp_group')
                  : _t('إرسال لجروب الواتساب', 'Send to WhatsApp Group', 'An WhatsApp-Gruppe senden')}
              </span>
            </button>
          ) : (
            <button
              id="send-whatsapp-parent-btn"
              type="button"
              aria-disabled={isSendingReport}
              onClick={(e) => {
                e.stopPropagation();
                handleWhatsAppSend('parent');
              }}
              className="order-first basis-full sm:order-none sm:basis-auto flex-1 min-w-0 bg-primary hover:bg-primary-hover active:scale-95 text-white font-bold text-sm min-h-[56px] py-3.5 px-3 sm:px-3.5 rounded-xl transition-all flex items-center justify-center gap-2 cursor-pointer shadow-xs aria-disabled:opacity-60 disabled:opacity-60"
              title={_t(`إرسال تقرير لولي أمر (${activeStudent?.name || 'الطالب'})`, `Send to parent (${activeStudent?.name || 'Student'})`, `An Eltern senden`)}
            >
              <Send className="w-5 h-5 shrink-0" />
              <span className="truncate">
                {_t('إرسال لولي الأمر', 'Send to Parent', 'An Eltern senden')}
              </span>
            </button>
          )}

          {/* Direct Student WhatsApp Button (individual mode only; sends
              streamlined student version) — icon only */}
          {activeTab === 'individual' && (
            <button
              type="button"
              aria-disabled={isSendingReport}
              onClick={(e) => {
                e.stopPropagation();
                handleWhatsAppSend('student');
              }}
              className="w-12 h-12 min-h-[48px] bg-surface hover:bg-surface-hover active:scale-95 text-primary rounded-xl transition-all flex items-center justify-center cursor-pointer shadow-xs shrink-0 border border-surface-border aria-disabled:opacity-60 disabled:opacity-60"
              aria-label={_t('إرسال نسخة الطالب المنقحة (اليوم والتاريخ + اللي اتشرح + الهومورك الجاي بس)', 'Send clean student version (Date, Topic & Next Homework only)', 'Kurzversion an Schüler senden')}
              title={_t('إرسال نسخة الطالب المنقحة (اليوم والتاريخ + اللي اتشرح + الهومورك الجاي بس)', 'Send clean student version (Date, Topic & Next Homework only)', 'Kurzversion an Schüler senden')}
            >
              <User className="w-5 h-5 shrink-0" />
            </button>
          )}

          {/* Certificate PDF with the report (individual mode only; icon
              only, like the student/queue buttons): if the student already
              has a certificate, share its PDF via the native sheet; if
              not, open the one-tap create flow for this student. The
              report text itself still goes through the send button. */}
          {activeTab === 'individual' && activeStudent?.id && (
            <button
              type="button"
              aria-disabled={isSharingCertPdf}
              onClick={(e) => {
                e.stopPropagation();
                void handleShareCertificatePdf();
              }}
              className="w-12 h-12 min-h-[48px] bg-surface hover:bg-surface-hover active:scale-95 text-primary rounded-xl transition-all flex items-center justify-center cursor-pointer shadow-xs shrink-0 border border-surface-border aria-disabled:opacity-60 disabled:opacity-60"
              aria-label={_t('شهادة الطالب PDF', 'Student certificate PDF', 'Schülerzertifikat PDF')}
              title={
                latestStudentCertificate
                  ? _t(
                      `إرسال شهادة الطالب PDF مع التقرير (باللوجو)${latestCertDateStr ? ` — صادرة في ${latestCertDateStr}` : ''}`,
                      `Send the student certificate PDF with the report (with logo)${latestCertDateStr ? ` — issued ${latestCertDateStr}` : ''}`,
                      `Zertifikat-PDF mit dem Bericht senden (mit Logo)${latestCertDateStr ? ` — ausgestellt am ${latestCertDateStr}` : ''}`
                    )
                  : _t('إنشاء شهادة الطالب PDF وإرسالها مع التقرير', 'Create the student certificate PDF and send it with the report', 'Zertifikat-PDF erstellen und mit dem Bericht senden')
              }
            >
              {isSharingCertPdf ? (
                <Loader2 className="w-5 h-5 shrink-0 animate-spin" />
              ) : (
                <Award className="w-5 h-5 shrink-0" />
              )}
            </button>
          )}

          {/* Quick WhatsApp Dispatch Queue Button — icon only */}
          {groupStudents.length > 1 && (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setShowDispatchQueueModal(true);
              }}
              className="w-12 h-12 min-h-[48px] bg-surface hover:bg-surface-hover active:scale-95 text-primary rounded-xl transition-all flex items-center justify-center cursor-pointer shadow-xs shrink-0 border border-surface-border"
              aria-label={_t('فتح طابور إرسال رسائل الواتساب المتتالية لجميع الطلاب مع مؤشر إنجاز', 'Open WhatsApp Dispatch Queue for all students', 'WhatsApp-Warteschlange starten')}
              title={_t('فتح طابور إرسال رسائل الواتساب المتتالية لجميع الطلاب مع مؤشر إنجاز', 'Open WhatsApp Dispatch Queue for all students', 'WhatsApp-Warteschlange starten')}
            >
              <Flame className="w-5 h-5 shrink-0 text-primary" />
            </button>
          )}
        </div>

      </div>

      {showGroupProfile && associatedGroup && (
        <React.Suspense fallback={null}>
        <GroupProfileModal
          group={associatedGroup}
          onClose={() => setShowGroupProfile(false)}
        />
        </React.Suspense>
      )}

      {showDispatchQueueModal && (
        <WhatsAppDispatchQueueModal
          isOpen={showDispatchQueueModal}
          onClose={() => setShowDispatchQueueModal(false)}
          lesson={lesson}
          initialStudents={groupStudents}
          initialGroup={associatedGroup}
          title={associatedGroup?.name || lesson.title}
        />
      )}

      {/* Certificate PDF with the report — one-tap create flow for this
          student (no certificate yet). On save, the create modal closes
          and the fresh certificate PDF is shared right away. */}
      {certCreatePrefill && activeStudent?.id && (
        <React.Suspense fallback={null}>
        <CreateCertificateModal
          initialStudentId={activeStudent.id}
          prefill={certCreatePrefill}
          onClose={() => setCertCreatePrefill(null)}
          onCertificateSaved={(cert) => {
            setCertCreatePrefill(null);
            // P2-2 (review 2026-12-02): capture the result — a failed share must toast, a success reminds about the report text.
            void (async () => {
              try {
                const shared = await (await import('../utils/certificateExportUtils')).shareCertificate(
                  cert,
                  cert.title,
                  cert.recipientName || cert.studentName,
                  'pdf'
                );
                notifyCertShareResult(shared);
              } catch {
                // Dynamic-import rejection (chunk load failure) must
                // toast like a failed share (P2-2), not fail silently.
                notifyCertShareResult(false);
              }
            })();
          }}
        />
        </React.Suspense>
      )}
    </DrillInPageShell>
  );
};
