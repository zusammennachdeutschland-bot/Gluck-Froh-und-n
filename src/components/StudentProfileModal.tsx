import React, { useState, useEffect, useRef } from 'react';
import { DrillInPageShell } from '../shared/components/DrillInPageShell';
import { escapeBelongsToOverlayOverPage } from '../shared/backNavigation';
import { useApp } from '../context/AppContext';
import { Student, GradeLevel, CertificateRecord, ScheduleRecurrence, PaymentDueTiming } from '../types';
import { resolvePaymentDueTiming } from '../shared/paymentDueTiming';
import { COURSE_LEVELS, SCHOOL_GRADES } from '../data/initialData';
import { getStudentCyclePricing } from '../utils/paymentUtils';
import { isLessonEffectivelyPaidForStudent, compareLessonsChronologically, filterSelectableGroups, isSelectableGroup, cleanSelectLabelName, resolveGroupOptionLabel } from '../utils/lessonUtils';
import { buildWhatsAppUrl, whatsAppLinkTarget, openWhatsAppUrl, isWhatsAppUsername, cleanWhatsAppUsername, formatContactDisplay, resolveStudentWhatsAppContact, cleanPhoneNumberForTel } from '../utils/phoneUtils';
import { CARTOON_AVATARS, DEFAULT_OFFLINE_AVATAR } from '../data/avatarPresets';
import { AvatarImage } from './AvatarImage';
import { 
  X, Phone, Send, FileText, Upload, Trash2, Calendar, Award, DollarSign, 
  BookOpen, CheckCircle2, AlertCircle, Download, FileCheck, User, Edit3, Save, Check, Sparkles,
  RefreshCw, Shield, Lock, MoreHorizontal, MessageSquare, Info, Star, GraduationCap, Users, Plus, Eye, Share2,
  AtSign, Video, ExternalLink, Loader2, Copy, Play, Repeat, RotateCcw, Link2, ShieldCheck, MessageCircle
} from 'lucide-react';
import { auth, getVercelPublicDomain } from '../shared/firebaseCloudSync';
import {
  buildParentPortalLink,
  createParentPortalToken,
  getLocalParentPortalToken,
  getParentPortalTokenDocStrict,
  isParentPortalPartialError,
  refreshLocalParentPortalTokensFromFirestore,
  regenerateParentPortalToken,
  removeLocalParentPortalToken,
  revokeParentPortalToken,
  revokePortalAccessForArchivedStudent
} from '../shared/parentPortalService';
import { isLivePortalTokenDocForStudent } from '../shared/parentPortalToken';
import { publishParentPortalSnapshotForStudentNow } from '../services/parentPortalSnapshotPublisher';
import { requestPortalRepublish } from '../shared/portalPublishEvents';
import { DeleteConfirmModal } from './DeleteConfirmModal';
import { buildOneTapCertificatePrefill } from '../utils/certificatePrefill';
// Hang hunt team 5 (2026-12-24): certificate modals are lazy — a
// static import dragged CreateCertificateModal/CertificatePreviewModal
// + certificateExportUtils into this surface's first-open parse.
const CreateCertificateModal = React.lazy(() =>
  import('./certificates/CreateCertificateModal').then(m => ({ default: m.CreateCertificateModal })));
const CertificatePreviewModal = React.lazy(() =>
  import('./certificates/CertificatePreviewModal').then(m => ({ default: m.CertificatePreviewModal })));
// Hang hunt team 5 (2026-12-24): certificateExportUtils is dynamic-
// imported at the export tap below; a static import dragged it
// (and jspdf/html2canvas) into first entry of Schedule/Students/
// Finance/Settings via GroupProfileModal -> this modal.
import { useCertificateExportGuard } from './certificates/useCertificateExportGuard';
import { isLikelyFemaleStudent } from '../utils/genderUtils';
import { ensureTwoPartName, transliterateArabicNameToEnglish } from '../utils/nameUtils';
import { normalizeEgyptianPhone, isPlausiblePhoneNumber } from '../utils/contactsStandardizer';
import { findDuplicateNameInGroup, isStrictWhatsAppUsernameInput } from '../utils/studentGroupGuards';
import { normalizeExtraGroupIds, toggleExtraGroupId } from '../utils/studentGroups';
import { inAppToast } from '../shared/inAppDialog';
import { useLocalToast } from '../shared/useLocalToast';
import { parseHumanNumber } from '../utils/timeUtils';

// Review23 round26: stored tokens arrive padded/capitalised and
// deleted/archived have several spellings — profile reads go
// through these so a variant equals canonical and archived/deleted
// = doesn't exist (portal link revoked, history absent).
const TOK35: Record<string, string> = { 'تم_استلام_الكاش': 'paid', 'money_is_in': 'paid', 'transfer_arrived': 'paid', 'geld_überwiesen': 'paid', 'قبضت_الفلوس': 'paid', 'bill_still_open': 'not_paid', 'ما_دفعوش_لسه': 'not_paid', 'payment_overdue': 'not_paid', 'دفعت_عشره_في_الميه': 'partial', 'دفعت_عشرة_في_المية': 'partial', 'ten_percent_paid': 'partial', 'zehn_prozent_bezahlt': 'partial', 'دفعت_حته_صغيره': 'partial', 'دفعت_حتة_صغيرة': 'partial', 'جزء_صغير_اتدفع': 'partial', 'كانت_حاضره_في_الحصه': 'present', 'كانت_حاضرة_في_الحصة': 'present', 'attended_the_session': 'present', 'حضرت_من_أول_الحصه': 'present', 'حضرت_من_اول_الحصه': 'present', 'ما_حضرتش_السيشن': 'absent', 'حصه_ويبكس': 'online', 'حصة_ويبكس': 'online', 'webex_lesson': 'online', 'per_webex': 'online', 'facebook_live_lesson': 'online', 'حصه_في_المدرسه': 'offline', 'حصة_في_المدرسة': 'offline', 'in_der_schule': 'offline', 'at_school_lesson': 'offline', 'الحصه_اتلغت_من_عندي': 'cancelled', 'الحصة_اتلغت_من_عندي': 'cancelled', 'lesson_got_cancelled': 'cancelled', 'stunde_wurde_abgesagt': 'cancelled', 'الدرس_اتكنسل': 'cancelled', 'الحصه_دي_هديه': 'exempted', 'الحصة_دي_هدية': 'exempted', 'بدون_مقابل_مادي': 'exempted', 'ohne_bezahlung': 'exempted', 'دروس_خصوصيه': 'income', 'دروس_خصوصية': 'income', 'private_lessons_income': 'income', 'nachhilfeeinnahmen': 'income', 'مصاريف_سفر': 'expense', 'travel_expenses': 'expense', 'reisekosten': 'expense', 'مصاريف_علاج': 'expense', 'كل_سبعتاشر_يوم': 'every_17_days', 'every_seventeen_days': 'every_17_days', 'alle_siebzehn_tage': 'every_17_days', 'كل_سبعتاشر_شهر': 'every_17_months', 'every_seventeen_months': 'every_17_months', 'alle_siebzehn_monate': 'every_17_months', 'كل_تمنتاشر_يوم': 'every_18_days', 'every_eighteen_days': 'every_18_days', 'alle_achtzehn_tage': 'every_18_days', 'كل_سبعين_يوم': 'every_70_days', 'every_seventy_days': 'every_70_days', 'alle_siebzig_tage': 'every_70_days', /* R57 lessons */ 'money_arrived': 'paid', 'payment_went_through': 'paid', 'تمت_عملية_الدفع': 'paid', 'تمت_عمليه_الدفع': 'paid', 'transfer_completed': 'paid', 'التحويل_تم': 'paid', 'استلمت_كاش': 'paid', 'geld_ist_da': 'paid', 'الفلوس_جت': 'paid', 'payment_still_outstanding': 'not_paid', 'لسه_ما_دفعوش': 'not_paid', 'awaiting_transfer': 'not_paid', 'invoice_unpaid': 'not_paid', 'الفاتورة_غير_مدفوعة': 'not_paid', 'الفاتوره_غير_مدفوعه': 'not_paid', 'no_payment_yet': 'not_paid', 'لسه_مفيش_دفع': 'not_paid', 'paid_a_fifth': 'partial', 'دفعت_الخمس': 'partial', 'twenty_percent_paid': 'partial', 'zwanzig_prozent_bezahlt': 'partial', 'دفعت_حتة_منها': 'partial', 'دفعت_حته_منها': 'partial', 'دفع_جزئي_من_المبلغ': 'partial', 'was_in_the_session': 'present', 'كانت_في_السيشن': 'present', 'حضرت_السيشن': 'present', 'joined_the_session': 'present', 'war_in_der_stunde': 'present', 'دخلت_الحصة': 'present', 'دخلت_الحصه': 'present', 'ما_ظهرتش': 'absent', 'غابت_عن_السيشن': 'absent', 'ما_دخلتش_الحصة': 'absent', 'ما_دخلتش_الحصه': 'absent', 'signal_lesson': 'online', 'حصة_سيجنال': 'online', 'حصه_سيجنال': 'online', 'per_signal': 'online', 'حصة_سكايب': 'online', 'حصه_سكايب': 'online', 'per_skype': 'online', 'حصة_أونلاين_على_زووم': 'online', 'حصه_أونلاين_علي_زووم': 'online', 'حصه_اونلاين_علي_زووم': 'online', 'حصة_في_السنتر': 'offline', 'حصه_في_السنتر': 'offline', 'vor_ort_stunde': 'offline', 'حضوري_في_السنتر': 'offline', 'im_zentrum': 'offline', 'حصة_في_المركز': 'offline', 'حصه_في_المركز': 'offline', 'الدرس_اتلغى_النهاردة': 'cancelled', 'الدرس_اتلغي_النهارده': 'cancelled', 'session_was_cancelled': 'cancelled', 'اتكنسلت_الحصة': 'cancelled', 'اتكنسلت_الحصه': 'cancelled', 'unterricht_fällt_aus': 'cancelled', 'no_charge_for_this_lesson': 'exempted', 'الحصة_دي_من_غير_حساب': 'exempted', 'الحصه_دي_من_غير_حساب': 'exempted', 'without_payment': 'exempted', 'بدون_دفع': 'exempted', 'gratis_stunde': 'exempted', 'كل_أربعتاشر_يوم': 'every_14_days', 'كل_اربعتاشر_يوم': 'every_14_days', 'every_fourteen_days': 'every_14_days', 'alle_vierzehn_tage': 'every_14_days', 'كل_أربعتاشر_شهر': 'every_14_months', 'كل_اربعتاشر_شهر': 'every_14_months', 'every_fourteen_months': 'every_14_months', 'alle_vierzehn_monate': 'every_14_months', 'كل_ستاشر_يوم': 'every_16_days', 'every_sixteen_days': 'every_16_days', 'alle_sechzehn_tage': 'every_16_days', 'كل_ستين_يوم': 'every_60_days', 'every_sixty_days': 'every_60_days', 'alle_sechzig_tage': 'every_60_days', 'بيع_مذكرات': 'income', 'notes_sales': 'income', 'skriptverkauf': 'income', 'side_income': 'income', 'دخل_جانبي': 'income', 'صيانة_لابتوب': 'expense', 'صيانه_لابتوب': 'expense', 'laptop_repair': 'expense', 'laptopreparatur': 'expense', 'مصاريف_أكل': 'expense', 'مصاريف_اكل': 'expense', /* R56 lessons */ 'amount_received_in_full': 'paid', 'تم_استلام_المبلغ_كاملا': 'paid', 'received_the_money': 'paid', 'وصلني_المبلغ': 'paid', 'payment_confirmed': 'paid', 'تم_تأكيد_الدفع': 'paid', 'zahlung_bestätigt': 'paid', 'payment_not_yet_received': 'not_paid', 'لسه_الفلوس_ما_وصلتش': 'not_paid', 'still_waiting_for_payment': 'not_paid', 'مستني_الدفع': 'not_paid', 'amount_still_pending': 'not_paid', 'المبلغ_لسه_معلق': 'not_paid', 'paid_a_third': 'partial', 'دفعت_التلت': 'partial', 'paid_one_third': 'partial', 'fifty_percent_paid': 'partial', 'fünfzig_prozent_bezahlt': 'partial', 'دفعت_شوية_منها': 'partial', 'دفعت_شويه_منها': 'partial', 'paid_a_little_of_it': 'partial', 'showed_up_for_class': 'present', 'حضرت_الحصة_كلها': 'present', 'حضرت_الحصه_كلها': 'present', 'كانت_موجودة_في_الحصة': 'present', 'كانت_موجوده_في_الحصه': 'present', 'attended_fully': 'present', 'غابت_عن_الحصة': 'absent', 'غابت_عن_الحصه': 'absent', 'war_abwesend': 'absent', 'ما_جتش_الحصة': 'absent', 'ما_جتش_الحصه': 'absent', 'skipped_the_lesson': 'absent', 'telegram_lesson': 'online', 'حصة_تيليجرام': 'online', 'حصه_تيليجرام': 'online', 'per_telegram': 'online', 'teams_lesson': 'online', 'حصة_تيمز': 'online', 'حصه_تيمز': 'online', 'google_meet_lesson': 'online', 'حصة_وجها_لوجه': 'offline', 'حصه_وجها_لوجه': 'offline', 'vor_ort_unterricht': 'offline', 'lesson_dropped': 'cancelled', 'اتلغت_حصة_النهاردة': 'cancelled', 'اتلغت_حصه_النهارده': 'cancelled', 'unterricht_abgesagt': 'cancelled', 'الحصة_اتكنسلت': 'cancelled', 'الحصه_اتكنسلت': 'cancelled', 'من_غير_مقابل': 'exempted', 'بدون_رسوم': 'exempted', 'مجانا_بالكامل': 'exempted', 'كل_تلاتاشر_يوم': 'every_13_days', 'every_thirteen_days': 'every_13_days', 'alle_dreizehn_tage': 'every_13_days', 'كل_تلاتاشر_شهر': 'every_13_months', 'every_thirteen_months': 'every_13_months', 'alle_dreizehn_monate': 'every_13_months', 'كل_خمستاشر_يوم': 'every_15_days', 'every_fifteen_days': 'every_15_days', 'alle_fünfzehn_tage': 'every_15_days', 'كل_خمسين_يوم': 'every_50_days', 'every_fifty_days': 'every_50_days', 'alle_fünfzig_tage': 'every_50_days', 'extra_income': 'income', 'بيع_كتب': 'income', 'book_sales': 'income', 'buchverkauf': 'income', 'household_expenses': 'expense', 'haushaltskosten': 'expense', 'تصليح_موبايل': 'expense', 'phone_repair': 'expense', 'handyreparatur': 'expense', /* R55 lessons */ 'zahlung_erledigt': 'paid', 'دفعته_خلاص': 'paid', 'paid_successfully': 'paid', 'erfolgreich_bezahlt': 'paid', 'betrag_eingezahlt': 'paid', 'cash_deposited': 'paid', 'أودعت_المبلغ': 'paid', 'اودعت_المبلغ': 'paid', 'balance_still_due': 'not_paid', 'عليها_مبلغ_لسه': 'not_paid', 'outstanding_balance': 'not_paid', 'لسه_ما_خلصش_الحساب': 'not_paid', 'rechnung_noch_offen': 'not_paid', 'المديونيه_لسه_قائمه': 'not_paid', 'المديونية_لسه_قائمة': 'not_paid', 'paid_two_thirds': 'partial', 'zwei_drittel_bezahlt': 'partial', 'دفعت_الربع': 'partial', 'quarter_paid': 'partial', 'ein_viertel_bezahlt': 'partial', 'دفعت_معظمها': 'partial', 'most_of_it_paid': 'partial', 'entered_the_lesson': 'present', 'war_im_unterricht': 'present', 'حضرت_الدرس': 'present', 'attended_the_class': 'present', 'am_unterricht_teilgenommen': 'present', 'nicht_teilgenommen': 'absent', 'ما_حضرتش_الدرس': 'absent', 'missed_the_lesson': 'absent', 'stunde_verpasst': 'absent', 'whatsapp_call_lesson': 'online', 'discord_lesson': 'online', 'حصه_ديسكورد': 'online', 'حصة_ديسكورد': 'online', 'meet_unterricht': 'online', 'حصه_واتساب': 'online', 'حصة_واتساب': 'online', 'per_whatsapp': 'online', 'الحصه_مش_هتتعمل': 'cancelled', 'الحصة_مش_هتتعمل': 'cancelled', 'lesson_will_not_take_place': 'cancelled', 'stunde_entfällt': 'cancelled', 'الدرس_مش_هيتعمل': 'cancelled', 'no_lesson_this_week': 'cancelled', 'مفيش_درس_الأسبوع_ده': 'cancelled', 'أول_حصه_مجانا': 'exempted', 'أول_حصة_مجانا': 'exempted', 'first_lesson_free': 'exempted', 'erste_stunde_gratis': 'exempted', 'حصه_تعارف_مجانيه': 'exempted', 'حصة_تعارف_مجانية': 'exempted', 'intro_lesson_free': 'exempted', 'كل_حداشر_يوم': 'every_11_days', 'every_eleven_days': 'every_11_days', 'alle_elf_tage': 'every_11_days', 'كل_حداشر_شهر': 'every_11_months', 'every_eleven_months': 'every_11_months', 'alle_elf_monate': 'every_11_months', 'كل_اتناشر_شهر': 'every_12_months', 'every_twelve_months': 'every_12_months', 'alle_zwölf_monate': 'every_12_months', 'كل_أربعين_يوم': 'every_40_days', 'كل_اربعين_يوم': 'every_40_days', 'every_forty_days': 'every_40_days', 'alle_vierzig_tage': 'every_40_days', 'هديه_ماليه': 'income', 'هدية_مالية': 'income', 'cash_gift': 'income', 'geldgeschenk': 'income', 'مكافأه_ماليه': 'income', 'مكافأة_مالية': 'income', 'اشتراك_جيم': 'expense', 'gym_membership': 'expense', 'مصاريف_عربيه': 'expense', 'مصاريف_عربية': 'expense', 'car_expenses': 'expense', 'autokosten': 'expense', /* R54 lessons */ 'مدفوع': 'paid', 'معلق': 'pending', 'جزئي': 'partial', 'معفي': 'exempted', 'معفى': 'exempted', 'إعفاء': 'exemption', 'غير مدفوع': 'not_paid', 'مكتملة': 'completed', 'مكتمل': 'completed', 'ملغاة': 'cancelled', 'ملغية': 'cancelled', 'مجدولة': 'scheduled', 'جارية': 'in_progress', 'حاضر': 'present', 'غائب': 'absent', 'متأخر': 'late', 'أونلاين': 'online', 'اونلاين': 'online', 'حضوري': 'offline', 'محذوف': 'deleted', 'مؤرشف': 'archived', 'مصروف': 'expense', 'مصروفات': 'expense', 'دخل': 'income', 'تحويل': 'transfer', 'نقدي': 'cash', 'كاش': 'cash', 'بنك': 'bank', 'محفظة': 'wallet', 'استثمار': 'investment', 'شهري': 'monthly', 'أسبوعي': 'weekly', 'سنوي': 'yearly', 'يومي': 'daily', 'باقة': 'package', 'بالحصة': 'per_lesson', 'مدفوعة': 'paid', 'تم_الدفع': 'paid', 'غير_مدفوع': 'not_paid', 'معفية': 'exempted', 'اعفاء': 'exemption', 'جزئيا': 'partial', 'قيد_الانتظار': 'pending', 'مقدم': 'advance_payment', 'تمت': 'completed', 'ملغي': 'cancelled', 'مجدول': 'scheduled', 'قيد_التنفيذ': 'in_progress', 'جاري': 'in_progress', 'حاضرة': 'present', 'غائبة': 'absent', 'متأخرة': 'late', 'حضور': 'present', 'غياب': 'absent', 'نشط': 'active', 'نشطة': 'active', 'بدون': 'none', canceled: 'cancelled', 'مدفوعه': 'paid', 'المدفوع': 'paid', 'paid_off': 'paid', 'معفاه': 'exempted', 'المعفي': 'exempted', 'waived': 'exempted', 'unpaid': 'not_paid', 'غير_مدفوعة': 'not_paid', 'غير_مدفوعه': 'not_paid', 'لم_يدفع': 'not_paid', 'جزئياً': 'partial', 'جزئيه': 'partial', 'ملغاه': 'cancelled', 'الملغاة': 'cancelled', 'اتلغت': 'cancelled', 'مكتمله': 'completed', 'انتهت': 'completed', 'منتهية': 'completed', 'خلصت': 'completed', 'finished': 'completed', 'غايب': 'absent', 'غايبة': 'absent', 'الغائب': 'absent', 'متاخر': 'late', 'متاخرة': 'late', 'حاضره': 'present', 'حضوريه': 'offline', 'وجها_لوجه': 'offline', 'in_person': 'offline', 'onsite': 'offline', 'face_to_face': 'offline', 'حضور_شخصي': 'offline', 'عن_بعد': 'online', 'remote': 'online', 'virtual': 'online', 'نعم': 'yes', 'لا': 'no', 'ايوه': 'yes', 'أيوه': 'yes', 'مجدوله': 'scheduled', 'جاريه': 'in_progress', 'نشطه': 'active', 'مؤرشفه': 'archived', 'محذوفه': 'deleted', 'مسددة': 'paid', 'مسدد': 'paid', 'مسدده': 'paid', 'المسددة': 'paid', 'المسدد': 'paid', 'خالصة': 'paid', 'خالص': 'paid', 'خالصه': 'paid', 'سدد': 'paid', 'تم_السداد': 'paid', settled: 'paid', cleared: 'paid', paid_in_full: 'paid', 'غير_مسددة': 'not_paid', 'غير_مسدد': 'not_paid', 'غير_مسدده': 'not_paid', 'مش_مسدد': 'not_paid', unsettled: 'not_paid', 'مجاناً': 'exempted', 'مجانا': 'exempted', 'مجاني': 'exempted', 'مجانية': 'exempted', 'مجانيه': 'exempted', 'بدون_مقابل': 'exempted', 'بلا_مقابل': 'exempted', free: 'exempted', complimentary: 'exempted', 'معفاة': 'exempted', 'بعذر': 'absent', 'معذور': 'absent', 'معذورة': 'absent', 'معذوره': 'absent', 'غياب_بعذر': 'absent', 'غائب_بعذر': 'absent', 'غائبة_بعذر': 'absent', 'غايب_بعذر': 'absent', 'بدون_عذر': 'absent', 'غير_معذور': 'absent', excused: 'absent', unexcused: 'absent', 'اعتذر': 'absent', 'اعتذار': 'absent', 'مكالمة': 'online', 'مكالمه': 'online', 'فيديو': 'online', 'مكالمة_فيديو': 'online', 'زوم': 'online', zoom: 'online', video: 'online', video_call: 'online', 'حضورية': 'offline', 'جزئية': 'partial', 'مؤرشفة': 'archived', 'محذوفة': 'deleted', 'إلغاء': 'cancelled', 'الغاء': 'cancelled', 'ألغيت': 'cancelled', 'الغيت': 'cancelled', 'منجزة': 'completed', 'منجزه': 'completed', 'أنجزت': 'completed', 'انجزت': 'completed', 'دفعها': 'paid', 'دفعت': 'paid', 'مدفوعاً': 'paid', 'مدفوعا': 'paid', 'سددت': 'paid', 'سددها': 'paid', 'paid_up': 'paid', 'لم_يتم_الدفع': 'not_paid', 'بانتظار_الدفع': 'not_paid', 'مستحق': 'not_paid', 'مستحقة': 'not_paid', 'مستحقه': 'not_paid', 'آجل': 'not_paid', 'اجل': 'not_paid', 'بالآجل': 'not_paid', 'نصف_مدفوع': 'partial', 'مدفوع_جزئياً': 'partial', 'مدفوع_جزئيا': 'partial', 'دفع_جزئي': 'partial', 'half_paid': 'partial', 'partly_paid': 'partial', 'عربون': 'advance_payment', 'دفعة_مقدمة': 'advance_payment', 'دفعه_مقدمه': 'advance_payment', 'مقدماً': 'advance_payment', 'مقدما': 'advance_payment', 'deposit': 'advance_payment', 'حضر': 'present', 'حضرت': 'present', 'موجود': 'present', 'موجودة': 'present', 'موجوده': 'present', 'غاب': 'absent', 'غابت': 'absent', 'لم_يحضر': 'absent', 'لم_تحضر': 'absent', 'غير_حاضر': 'absent', 'مش_حاضر': 'absent', 'ما_حضرش': 'absent', 'محضرش': 'absent', 'no_show': 'absent', 'تأخر': 'late', 'تاخر': 'late', 'تأخرت': 'late', 'وصل_متأخر': 'late', 'حاضر_متأخر': 'late', 'اون_لاين': 'online', 'أون_لاين': 'online', 'إنترنت': 'online', 'انترنت': 'online', 'internet': 'online', 'بالزوم': 'online', 'google_meet': 'online', 'جوجل_ميت': 'online', 'وجهاً_لوجه': 'offline', 'بالحضور': 'offline', 'شخصياً': 'offline', 'شخصيا': 'offline', 'حضور_فعلي': 'offline', 'اكتملت': 'completed', 'اكتمل': 'completed', 'تمت_الحصة': 'completed', 'خلصت_الحصة': 'completed', 'done': 'completed', 'ended': 'completed', 'تم_الإلغاء': 'cancelled', 'تم_الالغاء': 'cancelled', 'ألغيت_الحصة': 'cancelled', 'الغيت_الحصة': 'cancelled', 'اتحذفت': 'deleted', 'انحذفت': 'deleted', 'حذفت': 'deleted', 'أرشفت': 'archived', 'ارشفت': 'archived', 'في_الأرشيف': 'archived', 'قادمة': 'scheduled', 'قادمه': 'scheduled', 'مقررة': 'scheduled', 'مقرره': 'scheduled', 'upcoming': 'scheduled', 'قيد_التحصيل': 'pending', 'بانتظار': 'pending', 'بدأت': 'in_progress', 'بدات': 'in_progress', 'شغالة': 'in_progress', 'شغاله': 'in_progress', 'started': 'in_progress', 'ongoing': 'in_progress', 'كل_حصة': 'per_lesson', 'بالجلسة': 'per_lesson', 'شهرياً': 'monthly', 'شهريا': 'monthly', 'أسبوعياً': 'weekly', 'اسبوعيا': 'weekly', 'سنوياً': 'yearly', 'يومياً': 'daily', 'تم_التحصيل': 'paid', 'محصلة': 'paid', 'محصل': 'paid', 'قبضت': 'paid', 'تم_القبض': 'paid', 'مدفوع_بالكامل': 'paid', 'دفع_بالكامل': 'paid', 'سدد_بالكامل': 'paid', 'تم_استلام_المبلغ': 'paid', 'المدفوعة': 'paid', 'fully_paid': 'paid', 'payment_received': 'paid', 'prepaid': 'paid', 'مدفوع_مقدماً': 'paid', 'مش_دافع': 'not_paid', 'ما_دفعش': 'not_paid', 'مادفعش': 'not_paid', 'لم_يسدد': 'not_paid', 'ما_سددش': 'not_paid', 'مديون': 'not_paid', 'مديونة': 'not_paid', 'عليه_فلوس': 'not_paid', 'مش_مدفوعة': 'not_paid', 'متأخر_في_الدفع': 'not_paid', 'outstanding': 'not_paid', 'overdue': 'not_paid', 'معفيه': 'exempted', 'إعفاء_كامل': 'exempted', 'اعفاء_كامل': 'exempted', 'خصم_كامل': 'exempted', 'free_of_charge': 'exempted', 'no_charge': 'exempted', 'بدون_فلوس': 'exempted', 'من_غير_فلوس': 'exempted', 'على_حسابي': 'exempted', 'دفع_جزء': 'partial', 'جزء_مدفوع': 'partial', 'دفعة_جزئية': 'partial', 'سدد_جزء': 'partial', 'نص_المبلغ': 'partial', 'part_paid': 'partial', 'partially': 'partial', 'دفعة_أولى': 'advance_payment', 'دفعة_اولى': 'advance_payment', 'قسط_مقدم': 'advance_payment', 'مقدم_الحجز': 'advance_payment', 'رصيد_مقدم': 'advance_payment', 'تحت_الحساب': 'advance_payment', 'advance': 'advance_payment', 'دخل_الحصة': 'present', 'دخلت': 'present', 'انضم': 'present', 'انضمت': 'present', 'حضر_الحصة': 'present', 'joined': 'present', 'attended': 'present', 'ماجاش': 'absent', 'ما_جاش': 'absent', 'مجاش': 'absent', 'ما_حضرتش': 'absent', 'تغيب': 'absent', 'تغيبت': 'absent', 'متغيب': 'absent', 'متغيبة': 'absent', 'فاتته_الحصة': 'absent', 'فاتتها_الحصة': 'absent', 'مريض': 'absent', 'مريضة': 'absent', 'عيان': 'absent', 'عيانة': 'absent', 'sick': 'absent', 'جه_متأخر': 'late', 'جت_متأخرة': 'late', 'دخل_متأخر': 'late', 'دخلت_متأخرة': 'late', 'arrived_late': 'late', 'على_الزوم': 'online', 'عن_طريق_الزوم': 'online', 'عبر_الإنترنت': 'online', 'teams': 'online', 'microsoft_teams': 'online', 'تيمز': 'online', 'skype': 'online', 'سكايب': 'online', 'مكالمة_صوتية': 'online', 'هاتفي': 'online', 'في_السنتر': 'offline', 'بالسنتر': 'offline', 'سنتر': 'offline', 'حضور_في_السنتر': 'offline', 'in_centre': 'offline', 'لغيت': 'cancelled', 'لغيتها': 'cancelled', 'ألغيتها': 'cancelled', 'اتكنسلت': 'cancelled', 'كنسلت': 'cancelled', 'ملغيه': 'cancelled', 'الملغية': 'cancelled', 'تم_إلغاؤها': 'cancelled', 'تم_الغاؤها': 'cancelled', 'اتلغت_الحصة': 'cancelled', 'خلصنا': 'completed', 'خلصنا_الحصة': 'completed', 'الحصة_خلصت': 'completed', 'منتهيه': 'completed', 'المنتهية': 'completed', 'taught': 'completed', 'محجوزة': 'scheduled', 'محددة': 'scheduled', 'مخططة': 'scheduled', 'booked': 'scheduled', 'planned': 'scheduled', 'بدأنا': 'in_progress', 'شغالين': 'in_progress', 'في_الحصة': 'in_progress', 'live': 'in_progress', 'إيرادات': 'income', 'مدخول': 'income', 'مقبوضات': 'income', 'إيداع': 'income', 'ايداع': 'income', 'راتب': 'income', 'مرتب': 'income', 'نفقات': 'expense', 'سحب': 'expense', 'withdrawal': 'expense', 'حوالة': 'transfer', 'تحويل_بنكي': 'transfer', 'ربع_سنوي': 'quarterly', 'نصف_سنوي': 'semiannual', 'half_yearly': 'semiannual', 'كل_أسبوعين': 'biweekly', 'كل_اسبوعين': 'biweekly', 'كل_شهرين': 'every_2_months', 'مرتين_شهريا': 'semimonthly', 'مرتين_في_الشهر': 'semimonthly', 'twice_monthly': 'semimonthly', 'المسدده': 'paid', 'الملغاه': 'cancelled', 'غائبه': 'absent', 'متأخره': 'late', 'مكالمه_فيديو': 'online', 'غائبه_بعذر': 'absent', 'تمت_الحصه': 'completed', 'خلصت_الحصه': 'completed', 'ألغيت_الحصه': 'cancelled', 'الغيت_الحصه': 'cancelled', 'كل_حصه': 'per_lesson', 'بالجلسه': 'per_lesson', 'باقه': 'package', 'محفظه': 'wallet', 'تسويه': 'adjustment', 'أسبوعيا': 'weekly', 'سنويا': 'yearly', 'يوميا': 'daily', 'محصله': 'paid', 'المدفوعه': 'paid', 'مدفوع_مقدما': 'paid', 'مديونه': 'not_paid', 'مش_مدفوعه': 'not_paid', 'علي_حسابي': 'exempted', 'دفعه_جزئيه': 'partial', 'دفعه_أولي': 'advance_payment', 'دفعه_اولي': 'advance_payment', 'دخل_الحصه': 'present', 'حضر_الحصه': 'present', 'متغيبه': 'absent', 'فاتته_الحصه': 'absent', 'فاتتها_الحصه': 'absent', 'مريضه': 'absent', 'عيانه': 'absent', 'جت_متأخره': 'late', 'دخلت_متأخره': 'late', 'علي_الزوم': 'online', 'مكالمه_صوتيه': 'online', 'الملغيه': 'cancelled', 'اتلغت_الحصه': 'cancelled', 'خلصنا_الحصه': 'completed', 'الحصه_خلصت': 'completed', 'المنتهيه': 'completed', 'محجوزه': 'scheduled', 'محدده': 'scheduled', 'مخططه': 'scheduled', 'في_الحصه': 'in_progress', 'حواله': 'transfer', 'بالحصه': 'per_lesson', 'غايبه': 'absent', 'متاخره': 'late', 'لم_يتم': 'no', 'bezahlt': 'paid', 'vorausbezahlt': 'paid', 'unbezahlt': 'not_paid', 'nicht_bezahlt': 'not_paid', 'offen': 'not_paid', 'fällig': 'not_paid', 'faellig': 'not_paid', 'befreit': 'exempted', 'kostenlos': 'exempted', 'gratis': 'exempted', 'teilzahlung': 'partial', 'teilweise_bezahlt': 'partial', 'anzahlung': 'advance_payment', 'abgesagt': 'cancelled', 'ausgefallen': 'cancelled', 'stattgefunden': 'completed', 'abgeschlossen': 'completed', 'geplant': 'scheduled', 'anwesend': 'present', 'abwesend': 'absent', 'krank': 'absent', 'entschuldigt': 'absent', 'verspätet': 'late', 'präsenz': 'offline', 'praesenz': 'offline', 'المكتمله': 'completed', 'الحاضر': 'present', 'الحاضره': 'present', 'الغائبه': 'absent', 'المتأخر': 'late', 'المعلق': 'pending', 'المؤرشف': 'archived', 'المحذوف': 'deleted', 'النشط': 'active', 'المجدوله': 'scheduled', 'الجاريه': 'in_progress', 'الجزئي': 'partial', 'مدفوعين': 'paid', 'مسددين': 'paid', 'حاضرين': 'present', 'غائبين': 'absent', 'مكتملين': 'completed', 'ملغيين': 'cancelled', 'معفيين': 'exempted', 'متأخرين': 'late', 'استلمت': 'paid', 'وصلني': 'paid', 'تم_الاستلام': 'paid', 'وصل_المبلغ': 'paid', 'دفع_كامل': 'paid', 'سداد_كامل': 'paid', 'تم_الدفع_بنجاح': 'paid', 'خدت_الفلوس': 'paid', 'لسه_ما_دفعش': 'not_paid', 'لسا_مدفعش': 'not_paid', 'باقي_عليه': 'not_paid', 'عليه_مبلغ': 'not_paid', 'دفع_النص': 'partial', 'دفعت_النص': 'partial', 'دفع_نصف_المبلغ': 'partial', 'مجامله': 'exempted', 'إيراد': 'income', 'ايراد': 'income', 'أرباح': 'income', 'ارباح': 'income', 'einnahmen': 'income', 'einnahme': 'income', 'مصاريف': 'expense', 'خساره': 'expense', 'ausgaben': 'expense', 'ausgabe': 'expense', 'überweisung': 'transfer', 'ueberweisung': 'transfer', 'bar': 'cash', 'كل_شهر': 'monthly', 'كل_أسبوع': 'weekly', 'كل_اسبوع': 'weekly', 'كل_يوم': 'daily', 'كل_سنه': 'yearly', 'نصف_شهري': 'semimonthly', 'fortnightly': 'biweekly', 'every_two_weeks': 'biweekly', 'täglich': 'daily', 'wöchentlich': 'weekly', 'monatlich': 'monthly', 'jährlich': 'yearly', 'vierteljährlich': 'quarterly', 'halbjährlich': 'semiannual', 'مؤجله': 'scheduled', 'مؤجل': 'scheduled', 'المؤجله': 'scheduled', 'اتأجلت': 'scheduled', 'تأجيل': 'scheduled', postponed: 'scheduled', rescheduled: 'scheduled', deferred: 'scheduled', verschoben: 'scheduled', verlegt: 'scheduled', held: 'completed', conducted: 'completed', delivered: 'completed', gehalten: 'completed', 'durchgeführt': 'completed', paid_in_cash: 'paid', cash_paid: 'paid', received: 'paid', collected: 'paid', settled_up: 'paid', erhalten: 'paid', eingegangen: 'paid', partially_paid: 'partial', comped: 'exempted', in_arrears: 'not_paid', balance_due: 'not_paid', amount_due: 'not_paid', 'überfällig': 'not_paid', ueberfaellig: 'not_paid', ausstehend: 'not_paid', payment_pending: 'pending', tardy: 'late', on_time: 'present', 'pünktlich': 'present', puenktlich: 'present', absentee: 'absent', unentschuldigt: 'absent', fehlend: 'absent', distance_learning: 'online', e_learning: 'online', webinar: 'online', on_campus: 'offline', at_center: 'offline', at_centre: 'offline', classroom: 'offline', 'في_الفصل': 'offline', 'بالمدرسه': 'offline', salary: 'income', bonus: 'income', 'مكافأه': 'income', 'استرداد': 'income', rent: 'expense', 'إيجار': 'expense', 'ايجار': 'expense', 'فواتير': 'expense', 'مواصلات': 'expense', every_month: 'monthly', every_week: 'weekly', every_day: 'daily', every_year: 'yearly', alle_zwei_wochen: 'biweekly', zweimal_monatlich: 'semimonthly', '14_tägig': 'biweekly', 'كل_يومين': 'every_2_days', 'مرتين_في_الأسبوع': 'twice_weekly', 'مرتين_في_الاسبوع': 'twice_weekly', 'مرتين_أسبوعيا': 'twice_weekly', 'مرتين_اسبوعيا': 'twice_weekly', twice_a_week: 'twice_weekly', cancelled_by_student: 'cancelled', cancelled_by_teacher: 'cancelled', cancelled_by_parent: 'cancelled', canceled_by_student: 'cancelled', canceled_by_teacher: 'cancelled', canceled_by_parent: 'cancelled', in_session: 'in_progress', left_early: 'present', 'مشي_بدري': 'present', 'حضر_نص_الحصه': 'present', partial_attendance: 'present', refunded: 'not_paid', void: 'not_paid', voided: 'not_paid', 'تم_الاسترداد': 'not_paid', charged: 'not_paid', invoiced: 'not_paid', billed: 'not_paid', to_be_paid: 'not_paid', yet_to_pay: 'not_paid', pay_later: 'not_paid', 'لسه_هيدفع': 'not_paid', 'هيدفع_بعدين': 'not_paid', waived_fee: 'exempted', fee_waived: 'exempted', on_hold: 'pending', paused: 'pending', frozen: 'pending', 'معلقه': 'pending', 'موقوفه': 'pending', 'مجمده': 'pending', every_2_weeks: 'biweekly', every_other_week: 'biweekly', alle_2_wochen: 'biweekly', every_fortnight: 'biweekly', every_other_month: 'every_2_months', semi_annual: 'semiannual', 'كل_نصف_سنه': 'semiannual', 'كل_ربع_سنه': 'quarterly', jeden_monat: 'monthly', jede_woche: 'weekly', jeden_tag: 'daily', jedes_jahr: 'yearly', '3_times_a_week': 'thrice_weekly', three_times_a_week: 'thrice_weekly', 'ثلاث_مرات_أسبوعيا': 'thrice_weekly', 'ثلاث_مرات_اسبوعيا': 'thrice_weekly', 'كل_٣_أيام': 'every_3_days', 'كل_3_أيام': 'every_3_days', 'كل_٣_ايام': 'every_3_days', 'كل_3_ايام': 'every_3_days', 'كل_ثلاثه_أيام': 'every_3_days', 'كل_ثلاثه_ايام': 'every_3_days', gift: 'income', 'هديه': 'income', commission: 'income', 'عموله': 'income', taxes: 'expense', 'ضرائب': 'expense', insurance: 'expense', 'تأمين': 'expense', subscription: 'expense', 'اشتراك': 'expense', utilities: 'expense', 'مرافق': 'expense', 'كهرباء': 'expense', food: 'expense', 'طعام': 'expense', health: 'expense', 'علاج': 'expense', shopping: 'expense', 'تسوق': 'expense', travel: 'expense', 'سفر': 'expense', fees: 'expense', 'رسوم': 'expense', penalty: 'expense', 'غرامه': 'expense', donation: 'expense', 'تبرع': 'expense', fully_settled: 'paid', all_paid: 'paid', payment_complete: 'paid', payment_completed: 'paid', balance_cleared: 'paid', zero_balance: 'paid', no_balance_due: 'paid', nothing_due: 'paid', 'تمت_التسويه': 'paid', 'اتسددت': 'paid', 'اتسدد': 'paid', 'خلص_اللي_عليه': 'paid', 'خلصت_اللي_عليها': 'paid', 'مفيش_عليه_حاجه': 'paid', 'مفيش_عليها_حاجه': 'paid', overpaid: 'paid', 'دفع_زياده': 'paid', 'دفعت_زياده': 'paid', awaiting_payment: 'not_paid', pending_payment: 'not_paid', due_now: 'not_paid', will_pay: 'not_paid', promised_to_pay: 'not_paid', 'وعد_يدفع': 'not_paid', 'وعدت_تدفع': 'not_paid', 'لسه_عليه': 'not_paid', 'لسه_عليها': 'not_paid', 'متبقي_عليه': 'not_paid', 'متبقي_عليها': 'not_paid', refunded_to_parent: 'not_paid', partly_settled: 'partial', 'دفع_جزء_من_المبلغ': 'partial', 'دفعت_جزء_من_المبلغ': 'partial', 'سدد_نصها': 'partial', 'سددت_نصها': 'partial', partially_refunded: 'partial', scholarship: 'exempted', 'منحه': 'exempted', 'منحه_كامله': 'exempted', on_the_house: 'exempted', 'ضيافه': 'exempted', courtesy: 'exempted', called_off: 'cancelled', no_lesson: 'cancelled', 'مفيش_حصه': 'cancelled', 'ما_فيش_حصه': 'cancelled', lesson_done: 'completed', wrapped_up: 'completed', 'تمت_الحصه_بنجاح': 'completed', to_be_held: 'scheduled', 'لسه_هتتاخد': 'scheduled', 'لسه_هيتاخد': 'scheduled', came_late: 'late', 'وصلت_متأخره': 'late', 'وصلت_متاخره': 'late', excused_absence: 'absent', 'غياب_مبرر': 'absent', 'من_البيت': 'online', in_the_classroom: 'offline', cashback: 'income', groceries: 'expense', transportation: 'expense', medical: 'expense', education: 'expense', clothing: 'expense', entertainment: 'expense', charity: 'expense', loan_repayment: 'expense', 'زكاه': 'expense', 'صدقه': 'expense', 'بقاله': 'expense', 'أدويه': 'expense', 'ادويه': 'expense', 'ملابس': 'expense', 'ترفيه': 'expense', 'قسط': 'expense', 'مصاريف_مدرسه': 'expense', twice_a_month: 'semimonthly', once_a_week: 'weekly', once_a_month: 'monthly', 'مره_في_الأسبوع': 'weekly', 'مره_في_الاسبوع': 'weekly', 'مره_في_الشهر': 'monthly', einmal_pro_woche: 'weekly', einmal_im_monat: 'monthly', zweimal_im_monat: 'semimonthly', every_quarter: 'quarterly', twice_a_year: 'semiannual', 'مرتين_في_السنه': 'semiannual', 'تم_الدفع_بالكامل': 'paid', beglichen: 'paid', ausgeglichen: 'paid', unpaid_balance: 'not_paid', still_owes: 'not_paid', 'لسه_مدفعش': 'not_paid', noch_offen: 'not_paid', paid_half: 'partial', 'دفع_النصف': 'partial', 'fällt_aus': 'cancelled', faellt_aus: 'cancelled', fertig: 'completed', 'الجايه': 'scheduled', bevorstehend: 'scheduled', arrived_on_time: 'present', 'حضر_في_معاده': 'present', via_zoom: 'online', per_zoom: 'online', 'علي_زووم': 'online', vor_ort: 'offline', alle_zwei_monate: 'every_2_months', semi_monthly: 'semimonthly', once_a_year: 'yearly', einmal_pro_jahr: 'yearly', '4_times_a_month': 'four_times_monthly', four_times_a_month: 'four_times_monthly', 'أربع_مرات_في_الشهر': 'four_times_monthly', 'اربع_مرات_في_الشهر': 'four_times_monthly', interest: 'income', 'فوائد': 'income', dividend: 'income', pension: 'income', 'معاش': 'income', mortgage: 'expense', 'بنزين': 'expense', fuel: 'expense', parking: 'expense', 'صيانه': 'expense', maintenance: 'expense', 'حضانه': 'expense', childcare: 'expense', 'فاتوره': 'expense', bill: 'expense', 'كهربا': 'expense', 'مياه': 'expense', 'غاز': 'expense', 'تم_تحويل_المبلغ': 'paid', 'حول_المبلغ': 'paid', 'المبلغ_وصل': 'paid', 'استلمت_المبلغ': 'paid', cash_received: 'paid', money_received: 'paid', transfer_received: 'paid', 'لم_يتم_السداد': 'not_paid', payment_outstanding: 'not_paid', balance_outstanding: 'not_paid', still_to_pay: 'not_paid', offener_betrag: 'not_paid', noch_zu_zahlen: 'not_paid', 'غير_مسدد_بعد': 'not_paid', 'دفع_جزء_وباقي_جزء': 'partial', partial_payment_made: 'partial', paid_part: 'partial', 'معفي_من_الدفع': 'exempted', 'لا_يوجد_مبلغ_مستحق': 'exempted', no_fee: 'exempted', fee_exempt: 'exempted', 'gebührenfrei': 'exempted', 'الحصه_اتلغت': 'cancelled', lesson_cancelled: 'cancelled', session_cancelled: 'cancelled', wurde_abgesagt: 'cancelled', findet_nicht_statt: 'cancelled', lesson_finished: 'completed', session_completed: 'completed', 'انتهت_الحصه': 'completed', 'الحصه_انتهت': 'completed', lesson_scheduled: 'scheduled', 'الحصه_الجايه': 'scheduled', steht_an: 'scheduled', was_present: 'present', 'كان_حاضر': 'present', 'حضرت_الحصه': 'present', 'تأخرت_عن_الحصه': 'late', late_arrival: 'late', 'kam_zu_spät': 'late', 'كان_غائب': 'absent', 'لم_يحضر_الحصه': 'absent', was_absent: 'absent', nicht_erschienen: 'absent', online_via_zoom: 'online', zoom_lesson: 'online', 'حصه_أونلاين': 'online', per_video: 'online', 'über_zoom': 'online', via_meet: 'online', 'حصه_حضوريه': 'offline', in_person_lesson: 'offline', offline_lesson: 'offline', im_klassenzimmer: 'offline', 'في_المدرسه': 'offline', every_other_day: 'every_2_days', alle_zwei_tage: 'every_2_days', every_two_months: 'every_2_months', '3_times_a_month': 'three_times_monthly', three_times_a_month: 'three_times_monthly', every_half_year: 'semiannual', semi_annually: 'semiannual', alle_zwei_jahre: 'every_2_years', 'كل_سنتين': 'every_2_years', once_every_two_years: 'every_2_years', alle_drei_wochen: 'every_3_weeks', dreimal_pro_woche: 'thrice_weekly', every_six_months: 'every_6_months', 'عائد': 'income', rental_income: 'income', salary_payment: 'income', 'مرتب_شهري': 'income', supermarket: 'expense', 'سوبر_ماركت': 'expense', restaurant: 'expense', 'مطعم': 'expense', coffee: 'expense', 'قهوه': 'expense', taxi: 'expense', 'تاكسي': 'expense', pharmacy: 'expense', 'صيدليه': 'expense', doctor: 'expense', 'دكتور': 'expense', hospital: 'expense', 'مستشفي': 'expense', internet_bill: 'expense', 'اشتراك_إنترنت': 'expense', mobile_recharge: 'expense', 'شحن_موبايل': 'expense', books: 'expense', 'كتب': 'expense', printing: 'expense', 'طباعه': 'expense', car_repair: 'expense', 'تصليح_العربيه': 'expense', rent_payment: 'expense', 'دفع_الإيجار': 'expense', 'هدايا': 'expense', gifts: 'expense', 'تم_دفع_المبلغ': 'paid', 'دفع_المبلغ_كامل': 'paid', paid_the_amount: 'paid', payment_done: 'paid', 'تم_تحويل_الفلوس': 'paid', 'وصل_التحويل': 'paid', 'überwiesen': 'paid', zahlung_erhalten: 'paid', 'المبلغ_لم_يصل': 'not_paid', 'لسه_ما_وصلش': 'not_paid', not_received_yet: 'not_paid', zahlung_ausstehend: 'not_paid', rechnung_offen: 'not_paid', 'دفع_جزء_من_الفلوس': 'partial', 'جزء_اتدفع': 'partial', half_payment: 'partial', teilbetrag_bezahlt: 'partial', 'من_غير_ما_يدفع': 'exempted', kostenfrei: 'exempted', 'ohne_gebühr': 'exempted', fee_free: 'exempted', 'تم_إلغاء_الحصه': 'cancelled', lesson_was_cancelled: 'cancelled', 'stunde_fällt_aus': 'cancelled', 'الحصه_تمت': 'completed', lesson_over: 'completed', stunde_beendet: 'completed', 'الحصه_القادمه': 'scheduled', upcoming_lesson: 'scheduled', 'nächste_stunde': 'scheduled', 'حضر_في_الوقت': 'present', was_there: 'present', war_da: 'present', 'جاء_متأخر': 'late', 'verspätet_gekommen': 'late', 'ما_حضرش_الحصه': 'absent', did_not_attend: 'absent', nicht_da: 'absent', fehlte: 'absent', 'عن_طريق_الإنترنت': 'online', via_internet: 'online', online_lesson: 'online', im_online_unterricht: 'online', face_to_face_lesson: 'offline', 'حضور_في_المدرسه': 'offline', every_ten_days: 'every_10_days', alle_zehn_tage: 'every_10_days', 'كل_عشره_أيام': 'every_10_days', 'كل_عشره_ايام': 'every_10_days', 'alle_fünf_wochen': 'every_5_weeks', once_every_three_months: 'every_3_months', 'كل_ثلاثه_شهور': 'every_3_months', four_times_a_week: 'four_times_weekly', 'أربع_مرات_أسبوعيا': 'four_times_weekly', 'اربع_مرات_اسبوعيا': 'four_times_weekly', viermal_pro_woche: 'four_times_weekly', every_eighteen_months: 'every_18_months', alle_sechs_monate: 'every_6_months', freelance_income: 'income', 'دخل_إضافي': 'income', 'بيع': 'income', sales: 'income', bus_fare: 'expense', haircut: 'expense', 'حلاقه': 'expense', gym: 'expense', 'جيم': 'expense', petrol: 'expense', school_fees: 'expense', 'مصاريف_المدرسه': 'expense', water_bill: 'expense', 'فاتوره_المياه': 'expense', electricity: 'expense', 'سدد_المبلغ_بالكامل': 'paid', 'خلص_الحساب': 'paid', 'حسابه_خالص': 'paid', paid_the_full_amount: 'paid', fully_paid_up: 'paid', alles_bezahlt: 'paid', betrag_beglichen: 'paid', 'الفلوس_وصلت': 'paid', 'استلمت_الفلوس': 'paid', 'سدد_اللي_عليه': 'paid', 'دفع_اللي_عليه_كله': 'paid', 'ما_عليهوش_حاجه': 'paid', 'رصيده_صفر': 'paid', 'تمت_المحاسبه': 'paid', 'لسه_عليه_فلوس': 'not_paid', 'لسه_مديون': 'not_paid', 'في_ذمته': 'not_paid', outstanding_amount: 'not_paid', betrag_offen: 'not_paid', 'لم_يسدد_بعد': 'not_paid', 'ما_دفعش_لسه': 'not_paid', 'الفلوس_ما_وصلتش': 'not_paid', 'التحويل_ما_وصلش': 'not_paid', waiting_for_payment: 'not_paid', 'في_انتظار_التحويل': 'not_paid', 'سدد_نصف_المبلغ': 'partial', paid_half_the_amount: 'partial', paid_partly: 'partial', 'جزء_من_المبلغ_اتدفع': 'partial', 'دفع_العربون': 'advance_payment', deposit_paid: 'advance_payment', anzahlung_geleistet: 'advance_payment', 'مجاني_تماما': 'exempted', completely_free: 'exempted', lesson_cancelled_today: 'cancelled', stunde_abgesagt: 'cancelled', 'اتأجلت_الحصه': 'scheduled', 'تأجيل_الحصه': 'scheduled', lesson_postponed: 'scheduled', 'الحصه_اتأجلت_لبكره': 'scheduled', stunde_vorbei: 'completed', 'حصه_مجدوله': 'scheduled', 'معاد_الحصه_الجايه': 'scheduled', lesson_booked: 'scheduled', terminiert: 'scheduled', gebucht: 'scheduled', 'حصه_محجوزه': 'scheduled', present_today: 'present', 'تأخر_عن_الحصه': 'late', 'zu_spät': 'late', 'غاب_عن_الحصه': 'absent', absent_today: 'absent', 'مش_موجود': 'absent', remote_lesson: 'online', virtuell: 'online', 'علي_زوم': 'online', semiannually: 'semiannual', twice_yearly: 'semiannual', annually: 'yearly', 'ثلاث_مرات_شهريا': 'three_times_monthly', 'ثلاث_مرات_في_الشهر': 'three_times_monthly', dreimal_im_monat: 'three_times_monthly', rent_income: 'income', 'إيجار_وارد': 'income', 'ايجار_وارد': 'income', refund_received: 'income', 'هديه_وارده': 'income', transport: 'expense', uber: 'expense', 'أوبر': 'expense', medicine: 'expense', 'دواء': 'expense', 'طبيب': 'expense', clothes: 'expense', shoes: 'expense', 'حذاء': 'expense', 'فاتوره_النت': 'expense', phone_bill: 'expense', 'فاتوره_الموبايل': 'expense', stationery: 'expense', 'أدوات_مكتبيه': 'expense', zakat: 'expense', 'سداد_قرض': 'expense', tuition: 'expense', 'مصروفات_دراسيه': 'expense', 'خلصت_حسابها': 'paid', 'حسابها_خلص': 'paid', 'خلص_حسابه': 'paid', paid_in_full_today: 'paid', rechnung_bezahlt: 'paid', 'تم_إرسال_المبلغ': 'paid', 'وصلني_التحويل': 'paid', 'سددت_حسابها': 'paid', 'لسه_ما_سددش': 'not_paid', 'لسه_ما_سددتش': 'not_paid', 'مبلغ_مستحق': 'not_paid', 'الدفع_لم_يصل': 'not_paid', 'دفع_نص': 'partial', 'سددت_نص': 'partial', paid_a_portion: 'partial', 'الحصه_فاتت': 'completed', 'حاضر_النهارده': 'present', 'حاضره_النهارده': 'present', nicht_anwesend: 'absent', online_class: 'online', 'وجه_لوجه': 'offline', 'أسبوع_وأسبوع_لا': 'biweekly', 'كل_أسبوعين_مره': 'biweekly', zweimal_wöchentlich: 'twice_weekly', '٣_مرات_أسبوعيا': 'thrice_weekly', dreimal_wöchentlich: 'thrice_weekly', 'كل_ست_شهور': 'semiannual', 'راتب_وارد': 'income', gehalt: 'income', 'prämie': 'income', 'فوايد_بنك': 'income', zinsen: 'income', lebensmittel: 'expense', electricity_bill: 'expense', 'فاتوره_الكهربا': 'expense', stromrechnung: 'expense', 'فاتوره_الميه': 'expense', wasserrechnung: 'expense', miete: 'expense', benzin: 'expense', doctor_visit: 'expense', arzt: 'expense', apotheke: 'expense', schulgeld: 'expense', tax: 'expense', 'ضرايب': 'expense', steuer: 'expense', versicherung: 'expense', spende: 'expense', repair: 'expense', 'تصليح': 'expense', reparatur: 'expense', friseur: 'expense', 'حولت_الفلوس': 'paid', 'دفعت_كله': 'paid', 'خلاص_دفعت': 'paid', bezahlt_worden: 'paid', geld_erhalten: 'paid', all_paid_up: 'paid', 'أنهت_الدفع': 'paid', 'انهت_الدفع': 'paid', 'لسه_مديونه': 'not_paid', 'عليها_فلوس': 'not_paid', 'المبلغ_لسه_ما_وصلش': 'not_paid', 'ما_وصلش_الدفع': 'not_paid', 'لسه_عليها_حساب': 'not_paid', 'لم_يتم_الدفع_بعد': 'not_paid', 'دفعت_شويه': 'partial', 'جزء_من_المبلغ': 'partial', paid_some: 'partial', 'كانت_موجوده_النهارده': 'present', anwesend_gewesen: 'present', 'ما_جاتش': 'absent', 'غابت_النهارده': 'absent', 'präsenzunterricht': 'offline', stunde_gehalten: 'completed', 'يوم_ويوم_لا': 'every_2_days', jeden_zweiten_tag: 'every_2_days', every_two_days: 'every_2_days', 'كل_تلات_أيام': 'every_3_days', 'كل_تلات_ايام': 'every_3_days', 'نص_سنوي': 'semiannual', provision: 'income', gewinn: 'income', mieteinnahme: 'income', verkauf: 'income', geschenk: 'income', fahrtkosten: 'expense', 'أكل': 'expense', essen: 'expense', kleidung: 'expense', 'موبايل': 'expense', handy: 'expense', 'bücher': 'expense', abo: 'expense', fitnessstudio: 'expense', 'zahlung_eingegangen': 'paid', 'betrag_erhalten': 'paid', 'paid_completely': 'paid', 'vollständig_bezahlt': 'paid', 'اتحصل_المبلغ': 'paid', 'حولت_المبلغ_كامل': 'paid', 'دفعت_الحساب_كله': 'paid', 'لسه_ما_دفعتش': 'not_paid', 'ما_سددتش': 'not_paid', 'لم_تسدد_بعد': 'not_paid', 'offene_rechnung': 'not_paid', 'owes_money': 'not_paid', 'الدفع_متأخر': 'not_paid', 'لسه_الحساب_مفتوح': 'not_paid', 'دفعت_جزء': 'partial', 'سددت_جزء': 'partial', 'partial_payment': 'partial', 'سداد_جزئي': 'partial', 'دفعت_شويه_من_الحساب': 'partial', 'جات_النهارده': 'present', 'كانت_حاضره': 'present', 'war_anwesend': 'present', 'attended_today': 'present', 'showed_up': 'present', 'غايبه_النهارده': 'absent', 'مش_موجوده_النهارده': 'absent', 'war_nicht_da': 'absent', 'failed_to_attend': 'absent', 'fernunterricht': 'online', 'online_unterricht': 'online', 'في_المركز': 'offline', 'stunde_stattgefunden': 'completed', 'unterricht_gehalten': 'completed', 'lesson_held': 'completed', 'الحصه_اتعملت': 'completed', 'تم_عقد_الحصه': 'completed', 'lesson_called_off': 'cancelled', 'كل_أربع_أيام': 'every_4_days', 'كل_اربع_ايام': 'every_4_days', 'alle_drei_tage': 'every_3_days', 'every_three_days': 'every_3_days', 'كل_خمس_أيام': 'every_5_days', 'كل_خمس_ايام': 'every_5_days', 'alle_fünf_tage': 'every_5_days', 'every_five_days': 'every_5_days', 'zweimal_pro_woche': 'twice_weekly', 'كل_تلات_شهور': 'quarterly', 'كل_نص_شهر': 'semimonthly', 'zuschuss': 'income', 'دعم': 'income', 'rückerstattung': 'income', 'dividende': 'income', 'أرباح_أسهم': 'income', 'nebeneinkommen': 'income', 'honorar': 'income', 'أتعاب': 'income', 'fahrkarte': 'expense', 'kaffee': 'expense', 'gasrechnung': 'expense', 'فاتوره_الغاز': 'expense', 'wartung': 'expense', 'büromaterial': 'expense', 'druckkosten': 'expense', 'werbung': 'expense', 'إعلانات': 'expense', 'تسويق': 'expense', 'marketing': 'expense', 'وقود': 'expense', 'reise': 'expense', 'فندق': 'expense', 'hotel': 'expense', 'betrag_überwiesen': 'paid', 'amount_received': 'paid', 'سددت_الحساب': 'paid', 'حسابها_اتسدد': 'paid', 'money_transferred': 'paid', 'الفلوس_اتحولت': 'paid', 'ausstehende_zahlung': 'not_paid', 'الفاتوره_مفتوحه': 'not_paid', 'لسه_الفاتوره_مفتوحه': 'not_paid', 'offener_posten': 'not_paid', 'balance_still_owed': 'not_paid', 'دفعت_نص_الحساب': 'partial', 'سددت_نصف_الحساب': 'partial', 'half_of_it_paid': 'partial', 'دفعت_ربع_المبلغ': 'partial', 'حضرت_النهارده': 'present', 'وصلت_الحصه': 'present', 'sie_war_da': 'present', 'she_attended': 'present', 'ما_جاتش_النهارده': 'absent', 'did_not_show_up': 'absent', 'هي_ما_جاتش': 'absent', 'zoom_unterricht': 'online', 'video_lesson': 'online', 'حصه_فيديو': 'online', 'عن_طريق_النت': 'online', 'الدرس_خلص': 'completed', 'stunde_ausgefallen': 'cancelled', 'free_lesson': 'exempted', 'حصه_مجانيه': 'exempted', 'معفيه_من_الدفع': 'exempted', 'كل_ست_أيام': 'every_6_days', 'كل_ست_ايام': 'every_6_days', 'alle_sechs_tage': 'every_6_days', 'every_six_days': 'every_6_days', 'كل_عشر_أيام': 'every_10_days', 'كل_عشر_ايام': 'every_10_days', 'كل_أربع_شهور': 'every_4_months', 'كل_اربع_شهور': 'every_4_months', 'alle_vier_monate': 'every_4_months', 'every_four_months': 'every_4_months', 'كل_خمس_شهور': 'every_5_months', 'alle_fünf_monate': 'every_5_months', 'every_five_months': 'every_5_months', 'راتب_شهري': 'income', 'gehaltseingang': 'income', 'دخل_شهري': 'income', 'schulmaterial': 'expense', 'أدوات_مدرسيه': 'expense', 'ضريبه': 'expense', 'رسوم_بنكيه': 'expense', 'bankgebühren': 'expense', 'medikamente': 'expense', 'إيجار_شقه': 'expense', 'geschenke': 'expense', 'مصاريف_بيت': 'expense', 'supermarkt': 'expense', 'versicherungsbeitrag': 'expense', 'اشتراك_شهري': 'expense' , payment_cleared: 'paid', 'تم_استلام_الدفع': 'paid', 'überweisung_erhalten': 'paid', cash_handed_over: 'paid', 'betrag_fällig': 'not_paid', 'المبلغ_مستحق': 'not_paid', 'لسه_عليهم_فلوس': 'not_paid', 'دفعت_تلت_المبلغ': 'partial', a_third_paid: 'partial', ein_drittel_bezahlt: 'partial', 'دفعت_معظم_المبلغ': 'partial', 'هي_موجوده': 'present', she_showed_up: 'present', 'حاضره_معانا': 'present', 'هي_غايبه': 'absent', she_was_away: 'absent', fehlte_heute: 'absent', 'حصه_جوجل_ميت': 'online', teams_unterricht: 'online', 'الدرس_اتعمل': 'completed', 'الدرس_اتلغي': 'cancelled', kostenlose_stunde: 'exempted', no_charge_lesson: 'exempted', 'كل_سبع_أيام': 'every_7_days', 'كل_سبع_ايام': 'every_7_days', every_seven_days: 'every_7_days', alle_sieben_tage: 'every_7_days', 'كل_تمن_أيام': 'every_8_days', 'كل_تمن_ايام': 'every_8_days', every_eight_days: 'every_8_days', alle_acht_tage: 'every_8_days', 'كل_سبع_شهور': 'every_7_months', every_seven_months: 'every_7_months', alle_sieben_monate: 'every_7_months', 'كل_تمن_شهور': 'every_8_months', every_eight_months: 'every_8_months', alle_acht_monate: 'every_8_months', bonus_payment: 'income', 'مكافأه_شهريه': 'income', 'كورسات': 'expense', weiterbildung: 'expense', 'أكل_وشرب': 'expense', geld_eingegangen: 'paid', rechnung_beglichen: 'paid', 'دفعت_كاش_النهارده': 'paid', paid_via_instapay: 'paid', 'حولت_انستاباي': 'paid', 'الرصيد_لسه_مفتوح': 'not_paid', 'في_ذمتها_مبلغ': 'not_paid', 'في_ذمته_مبلغ': 'not_paid', 'دفعت_جزء_بسيط': 'partial', small_part_paid: 'partial', einen_teil_bezahlt: 'partial', joined_the_lesson: 'present', 'ما_وصلتش': 'absent', did_not_show: 'absent', skype_lesson: 'online', 'حصه_فيس_تايم': 'online', 'مفيش_حصه_النهارده': 'cancelled', 'حصه_تجريبيه_مجانيه': 'exempted', trial_lesson_free: 'exempted', schnupperstunde_kostenlos: 'exempted', 'كل_تسع_أيام': 'every_9_days', 'كل_تسع_ايام': 'every_9_days', every_nine_days: 'every_9_days', alle_neun_tage: 'every_9_days', 'كل_تسع_شهور': 'every_9_months', every_nine_months: 'every_9_months', alle_neun_monate: 'every_9_months', 'كل_عشر_شهور': 'every_10_months', every_ten_months: 'every_10_months', alle_zehn_monate: 'every_10_months', 'فوايد': 'income', bank_interest: 'income', 'اشتراك_نت': 'expense', internet_subscription: 'expense', handyvertrag: 'expense', 'اشتراك_موبايل': 'expense' /* R53 paid/owing/att/platform/freq/finance-cat */ /* R52 paid/owing/att/platform/freq/finance-cat */ /* R51 paid/owing/att/platform/freq/finance-cat */ /* R50 paid/owing/att/platform/freq/finance-cat */ /* R49 paid/owing/att/platform/freq/finance-cat */ /* R48 paid/owing/att/platform/freq/finance-cat */ /* R47 settled/owing/postponed/att/platform/freq/finance-cat */ /* R46 paid-in-full/owing/att/platform/freq/finance-cat */ /* R45 transfer-received/owing/exempt/cancelled/att/platform/freq/finance-cat */ /* R44 beglichen/owes/fällt-aus/zoom/freq/finance-cat */ /* R43 settled/owing/scholarship/called-off/freq/finance-cat */ /* R42 cancelled-by/refund/on-hold/freq/finance-cat */ /* R41 postponed/held/en-de-pay/att/platform/finance/freq */ /* R40 german/definite/plural/received/finance/freq */ /* R39 folded keys */ /* R39 phrases/folding */ /* R38b verb forms */ }; // R38 settled/free/excused/online
const normTok26 = (v: unknown): string => { const t = typeof v === 'string' ? v.normalize('NFKC').trim().toLowerCase().replace(/[\u064B-\u0652\u0670\u0640\u200B-\u200F\uFEFF]/g, '').replace(/[\s-]+/g, '_').replace(/^[^a-z0-9\u00C0-\u024F\u0600-\u06FF]+/u, '').replace(/[^a-z0-9\u00C0-\u024F\u0600-\u06FF]+$/u, '').replace(/ة/g, 'ه').replace(/ى/g, 'ي') : ''; return TOK35[t] || t; }; // R35 Arabic/synonym tokens
// R32: 'on'/'y'/'1'/نعم flags + archivedAt/Arabic-status tombstones.
const flag26 = (v: unknown): boolean => v === true || v === 1 || ['true', 'yes', 'on', 'y', '1', 'نعم'].includes(normTok26(v));
const trimId26 = (v: unknown): string => (typeof v === 'string' ? v.trim() : v == null ? '' : String(v).trim());
const text26 = (v: unknown): string => (typeof v === 'string' ? v.trim() : '');
const isDeleted26 = (e: any): boolean => Boolean(e) && (
  flag26(e.deleted) || flag26(e.isDeleted)
  || (typeof e.deletedAt === 'string' && e.deletedAt.trim() !== '' && !['false', 'no', '0'].includes(normTok26(e.deletedAt)))
  || (typeof e.deletedAt === 'number' && e.deletedAt > 0)
  || ['deleted', 'محذوف'].includes(normTok26(e.status)));
export const isStudentProfileArchived = (student: any): boolean => Boolean(student) && (
  ['archived', 'مؤرشف'].includes(normTok26(student.status)) || flag26(student.archived) || flag26(student.isArchived)
  || (typeof (student as any).archivedAt === 'string' && (student as any).archivedAt.trim() !== '' && !['false', 'no', '0'].includes(normTok26((student as any).archivedAt)))
  || (typeof (student as any).archivedAt === 'number' && (student as any).archivedAt > 0));
export const isStudentProfilePortalArchived = (student: any): boolean =>
  isStudentProfileArchived(student) || isDeleted26(student);
const isGone26 = (e: any): boolean => isDeleted26(e) || isStudentProfileArchived(e);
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
const matchesProfileStudent26 = (row: any, student: any): boolean => {
  const sid = trimId26(row?.studentId);
  if (sid) return sid === trimId26(student?.id);
  return Boolean(normTok26(row?.studentName)) && normTok26(row?.studentName) === normTok26(student?.name);
};

export function selectStudentProfileLessons(lessons: any[], student: any): any[] {
  return dedupe26((lessons || []).filter(l => {
    if (!l || isGone26(l) || normTok26(l.status) === 'cancelled') return false;
    const gid = trimId26(student?.groupId);
    const matchesGroup = Boolean(gid) && trimId26(l.groupId) === gid
      && (!trimId26(l.studentId) || trimId26(l.studentId) === trimId26(student?.id));
    return matchesGroup || matchesProfileStudent26(l, student);
  }));
}

export function selectStudentProfilePayments(payments: any[], student: any): any[] {
  return dedupe26((payments || []).filter(p =>
    p && !isGone26(p) && matchesProfileStudent26(p, student)));
}

export function selectStudentProfileCertificates(certificates: any[], student: any): any[] {
  return dedupe26((certificates || []).filter(c =>
    c && !isGone26(c) && trimId26(c.studentId) === trimId26(student?.id)));
}

const profileAttendanceOf26 = (l: any, student: any): string | undefined => {
  const map = l?.report?.studentAttendance;
  if (map && typeof map === 'object' && Object.keys(map).length > 0) {
    const entry = Object.entries(map).find(([k]) => trimId26(k) === trimId26(student?.id));
    return entry ? normTok26(entry[1]) : undefined;
  }
  const own = trimId26(l?.studentId) === trimId26(student?.id) || !trimId26(l?.groupId);
  return own ? (normTok26(l?.report?.attendanceStatus) || 'present') : undefined;
};

export function computeStudentProfileCycleInputs(args: {
  lessons: any[]; studentLessons: any[]; studentPayments: any[];
  student: any; assignedGroupId?: unknown; assignedStartingSessionNumber?: unknown;
  isEffectivelyPaid?: (lesson: any) => boolean;
}) {
  const { student } = args;
  const paidLessonIds = new Set<string>();
  for (const p of args.studentPayments || []) {
    if (normTok26(p?.status) !== 'paid') continue;
    const ids = Array.isArray(p.lessonIds) ? p.lessonIds
      : typeof p.lessonIds === 'string' && p.lessonIds.trim() ? [p.lessonIds] : [];
    ids.forEach((id: unknown) => { const t = trimId26(id); if (t) paidLessonIds.add(t); });
  }
  // Review20 money P4: only a genuinely open record drives cycle
  // progress — a paid/exempted record with lessonDates is not open.
  const openPaymentRecord = (args.studentPayments || []).find(p =>
    ['pending', 'partial', 'due'].includes(normTok26(p?.status)));
  const gid = trimId26(args.assignedGroupId);
  const unbilledCompletedLessons = dedupe26((args.lessons || []).filter(l => {
    if (!l || isGone26(l) || normTok26(l.status) !== 'completed') return false;
    const matchesGroup = Boolean(gid) && trimId26(l.groupId) === gid
      && (!trimId26(l.studentId) || trimId26(l.studentId) === trimId26(student?.id));
    if (!matchesGroup && !matchesProfileStudent26(l, student)) return false;
    const att = !l.report ? 'present' : profileAttendanceOf26(l, student);
    // Review21: no entry = not billable as attended.
    if (att !== 'present' && att !== 'late') return false;
    if (args.isEffectivelyPaid?.(l)) return false;
    return !paidLessonIds.has(trimId26(l.id));
  }));
  const countAtt = (want: string) => (args.studentLessons || []).filter(l =>
    normTok26(l?.status) === 'completed' && l.report
    && profileAttendanceOf26(l, student) === want).length;
  const starting = Math.floor(money26(args.assignedStartingSessionNumber));
  return {
    paidLessonIds,
    openPaymentRecord,
    unbilledCompletedLessons,
    maxCompletedSessionNum: Math.max(0, ...unbilledCompletedLessons.map(l => Math.floor(money26(l.sessionNumber)))),
    virtualOffset: starting > 1 && paidLessonIds.size === 0 ? starting - 1 : 0,
    presentCount: countAtt('present'),
    lateCount: countAtt('late'),
    absentCount: countAtt('absent'),
  };
}

/** Payment-history row: variant paid shows collected, open shows
 * net owed; boolean/missing money is 0 and 0 is never paid. */
export function studentProfilePaymentDisplay(p: any): { isPaid: boolean; amount: number } {
  const due = money26(p?.amountDue);
  const paid = money26(p?.amountPaid);
  const discount = money26(p?.discountAmount);
  const round2 = (v: number) => Math.max(0, Math.round(v * 100) / 100);
  if (normTok26(p?.status) === 'paid') {
    const amount = round2(paid > 0 ? paid : due - discount);
    return { isPaid: amount > 0, amount };
  }
  return { isPaid: false, amount: round2(due - paid - discount) };
}

interface StudentProfileModalProps {
  student: Student;
  onClose: () => void;
  initialTab?: 'overview' | 'attendance' | 'scores' | 'payments' | 'files' | 'certificates' | 'recordings' | 'edit';
}

export const StudentProfileModal: React.FC<StudentProfileModalProps> = ({ student, onClose, initialTab = 'overview' }) => {
  const { students, groups, lessons, getFullLessonsSnapshot, groupWeeklySessions, payments, certificates, profile, uploadStudentDocument, deleteStudentDocument, updateStudent, moveStudent, updateStudentCertificateName, deleteStudent, archiveStudent, t, _t } = useApp();

  // Always resolve the live, updated student record from AppContext
  const currentStudent = (students || []).find(s => trimId26(s.id) === trimId26(student.id)) || student;

  const [activeTab, setActiveTab] = useState<'overview' | 'attendance' | 'scores' | 'payments' | 'files' | 'certificates' | 'recordings' | 'edit'>(initialTab);
  const [selectedCategory, setSelectedCategory] = useState<'homework' | 'exam' | 'doc'>('homework');
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
  const [isIssueCertModalOpen, setIsIssueCertModalOpen] = useState(false);
  const [previewCert, setPreviewCert] = useState<CertificateRecord | null>(null);
  const [latinNameInput, setLatinNameInput] = useState(currentStudent.certificateName || '');
  // Pass10 P3-4: sequenced toast + persistent live region (was a
  // boolean + bare timer; repeat saves never re-announced).
  const { toastMsg: latinSavedToast, showToast: showLatinSavedToast } = useLocalToast(2000);
  // Certs P2-2: profile cert icons busy/feedback guard.
  const { busyKey: certExportBusyKey, isBusy: certExportBusy, run: runCertExport, feedbackMsg: certExportFeedback } =
    useCertificateExportGuard(_t('تعذّر تصدير الشهادة، حاول مرة أخرى', 'Certificate export failed, please try again', 'Zertifikat-Export fehlgeschlagen, bitte erneut versuchen'));
  const [copiedRecId, setCopiedRecId] = useState<string | null>(null);

  // --- Parent portal link (fixed per student; token map is local-only) ---
  const [portalToken, setPortalToken] = useState<string | null>(() =>
    getLocalParentPortalToken(student.id)
  );
  const [portalBusy, setPortalBusy] = useState(false);
  const [portalNotice, setPortalNotice] = useState<string | null>(null);
  const [portalConfirm, setPortalConfirm] = useState<'regenerate' | 'revoke' | null>(null);
  const [portalLastSnapshotAt, setPortalLastSnapshotAt] = useState<string | null>(null);
  // Review20 fix3 (army18 P2-1): the local token map is only a cache.
  // The link is shown/copied/sent/published ONLY after the server doc
  // proves it live for THIS student (or it was just minted/reused by a
  // server-accepted create/regenerate/partial). A revoked/missing/
  // no-longer-covering doc refreshes the map from the server list and
  // re-seeds, or clears to the create state — never a dead link
  // presented as live, never "update succeeded" behind a dead link.
  const [portalVerifiedToken, setPortalVerifiedToken] = useState<string | null>(null);
  const [portalVerifyFailed, setPortalVerifyFailed] = useState(false);
  const [portalVerifyNonce, setPortalVerifyNonce] = useState(0);
  const portalStudentIdRef = useRef(student.id);
  useEffect(() => {
    if (portalStudentIdRef.current === student.id) return;
    portalStudentIdRef.current = student.id;
    setPortalVerifiedToken(null);
    setPortalVerifyFailed(false);
    setPortalToken(getLocalParentPortalToken(student.id));
  }, [student.id]);

  useEffect(() => {
    if (!portalToken) {
      setPortalLastSnapshotAt(null);
      setPortalVerifiedToken(null);
      return;
    }
    if (portalVerifiedToken === portalToken) return;
    let cancelled = false;
    setPortalVerifyFailed(false);
    void (async () => {
      let doc;
      try {
        doc = await getParentPortalTokenDocStrict(portalToken);
      } catch {
        // Could not verify (offline/network): keep the token, show
        // nothing copyable, offer retry. Never guess live or dead.
        if (!cancelled) setPortalVerifyFailed(true);
        return;
      }
      if (cancelled) return;
      if (isLivePortalTokenDocForStudent(doc, currentStudent.id)) {
        setPortalLastSnapshotAt(doc?.lastSnapshotAt || null);
        setPortalVerifiedToken(portalToken);
        return;
      }
      // Dead local token: refresh the map from server truth (a family
      // link created on the paired device may cover this student now).
      await refreshLocalParentPortalTokensFromFirestore({ force: true }).catch(() => 0);
      if (cancelled) return;
      const refreshed = getLocalParentPortalToken(currentStudent.id);
      if (refreshed && refreshed !== portalToken) {
        setPortalToken(refreshed); // effect re-verifies the new token
      } else {
        removeLocalParentPortalToken(currentStudent.id);
        setPortalToken(null);
        setPortalLastSnapshotAt(null);
      }
    })();
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [portalToken, portalVerifyNonce, currentStudent.id]);

  const portalLink =
    portalToken && portalVerifiedToken === portalToken
      ? buildParentPortalLink(getVercelPublicDomain(), portalToken)
      : null;

  // Review20 P2-2: archived = portal link revoked + snapshot deleted.
  // No create/regenerate/publish/copy/send from an archived profile;
  // only revoking a leftover link stays available as cleanup.
  // Team30 #5: deleted (even status:'active') = archived here.
  // Round-6: legacy archived:true counts too (see publisher sweep).
  // Round-7: effective archived state — legacy archived:true with
  // status 'active'/unset is archived everywhere (round-6 lists/
  // portal), so the edit form, save transitions and delete modal
  // must derive from this, never from status alone. Otherwise the
  // form showed 'active', a restore sent no status/flag change and
  // never landed, and re-archiving destroyed the restore batch.
  // Round26: variant spellings (' Archived ', archived:'true',
  // isDeleted/deletedAt) derive the same effective state.
  const wasArchived = isStudentProfileArchived(currentStudent);
  const initialEditStatus: 'active' | 'archived' = wasArchived ? 'archived' : 'active';
  const portalArchived = isStudentProfilePortalArchived(currentStudent);
  const portalGuardOpts = {
    studentStatus: wasArchived ? 'archived' : currentStudent.status,
    studentDeleted: isDeleted26(currentStudent),
    studentArchived: wasArchived,
  };

  const handlePortalPublishNow = async (freshToken?: string): Promise<boolean> => {
    if (portalArchived) return false;
    const uid = auth?.currentUser?.uid || '';
    if (!uid) return false;
    // Publish stamps the snapshot with this token: only a verified-live
    // (or just server-accepted) token may stamp it.
    const stampToken =
      freshToken ||
      (portalToken && portalVerifiedToken === portalToken ? portalToken : null);
    if (!stampToken) return false;
    const ok = await publishParentPortalSnapshotForStudentNow(
      currentStudent,
      assignedGroup,
      getFullLessonsSnapshot ? getFullLessonsSnapshot() : lessons || [],
      groups || [],
      groupWeeklySessions || [],
      uid,
      payments || [],
      undefined,
      stampToken,
      // A2 (sixth-pass 2026-12-07): earned certificates ride the snapshot.
      certificates || []
    );
    if (ok) setPortalLastSnapshotAt(new Date().toISOString());
    return ok;
  };

  const handlePortalCreate = async () => {
    if (portalArchived) return;
    setPortalBusy(true);
    setPortalNotice(null);
    try {
      const token = await createParentPortalToken(currentStudent.id, portalGuardOpts);
      setPortalToken(token);
      setPortalVerifiedToken(token);
      const published = await handlePortalPublishNow(token);
      // R1-19: the notice promises an automatic publish — make it true:
      // the publisher hook runs a (debounced) pass with its own 60s retry.
      if (!published) requestPortalRepublish();
      setPortalNotice(
        published
          ? _t('تم إنشاء الرابط ونشر البيانات', 'Link created and data published', 'Link erstellt und Daten veröffentlicht')
          : _t('تم إنشاء الرابط — سيتم نشر البيانات تلقائياً', 'Link created — data will publish automatically', 'Link erstellt — Daten werden automatisch veröffentlicht')
      );
    } catch (err: any) {
      if (isParentPortalPartialError(err)) {
        // The link IS live — publish it and warn about the old
        // duplicate instead of claiming creation failed.
        setPortalToken(err.token);
        setPortalVerifiedToken(err.token);
        const published = await handlePortalPublishNow(err.token);
        if (!published) requestPortalRepublish();
        setPortalNotice(err.message);
      } else {
        setPortalNotice(err?.message || _t('تعذر إنشاء الرابط', 'Could not create link', 'Link konnte nicht erstellt werden'));
      }
    } finally {
      setPortalBusy(false);
    }
  };

  const handlePortalRegenerate = async () => {
    if (portalArchived) return;
    setPortalBusy(true);
    setPortalNotice(null);
    try {
      const token = await regenerateParentPortalToken(currentStudent.id, portalGuardOpts);
      setPortalToken(token);
      setPortalVerifiedToken(token);
      // Re-stamp the snapshot with the NEW token now (it still carries
      // the revoked one the rules bind it to).
      const published = await handlePortalPublishNow(token);
      if (!published) requestPortalRepublish();
      setPortalNotice(_t('تم إنشاء رابط جديد — الرابط القديم توقف', 'New link created — old link stopped', 'Neuer Link erstellt — alter Link gestoppt'));
    } catch (err: any) {
      if (isParentPortalPartialError(err)) {
        setPortalToken(err.token);
        setPortalVerifiedToken(err.token);
        const published = await handlePortalPublishNow(err.token);
        if (!published) requestPortalRepublish();
        setPortalNotice(err.message);
      } else {
        setPortalNotice(err?.message || _t('تعذر إعادة التوليد', 'Could not regenerate', 'Regenerierung fehlgeschlagen'));
      }
    } finally {
      setPortalBusy(false);
      setPortalConfirm(null);
    }
  };

  const handlePortalRevoke = async () => {
    setPortalBusy(true);
    setPortalNotice(null);
    try {
      // Honest result (2026-12-03): on a failed server revoke the link
      // is still live, so keep the token and say so — don't clear it
      // and toast success.
      const ok = await revokeParentPortalToken(currentStudent.id);
      if (!ok) {
        setPortalNotice(_t('تعذر إلغاء الرابط — حاول مرة أخرى', 'Could not revoke the link — please try again', 'Link konnte nicht widerrufen werden — bitte erneut versuchen'));
        return;
      }
      setPortalToken(null);
      setPortalVerifiedToken(null);
      setPortalLastSnapshotAt(null);
      setPortalNotice(_t('تم إلغاء الرابط', 'Link revoked', 'Link widerrufen'));
    } catch (err: any) {
      setPortalNotice(err?.message || _t('تعذر الإلغاء', 'Could not revoke', 'Widerruf fehlgeschlagen'));
    } finally {
      setPortalBusy(false);
      setPortalConfirm(null);
    }
  };

  const handlePortalCopy = async () => {
    if (!portalLink || portalArchived) return;
    try {
      await navigator.clipboard.writeText(portalLink);
      setPortalNotice(_t('تم نسخ الرابط', 'Link copied', 'Link kopiert'));
    } catch {
      setPortalNotice(_t('تعذر النسخ', 'Copy failed', 'Kopieren fehlgeschlagen'));
    }
  };

  const handlePortalWhatsApp = () => {
    if (!portalLink || portalArchived) return;
    const message = `رابط متابعة ${currentStudent.name}: ${portalLink}`;
    openWhatsAppUrl(buildWhatsAppUrl(currentStudent.parentPhone || '', message));
  };

  const handlePortalUpdateNow = async () => {
    if (portalArchived) return;
    setPortalBusy(true);
    setPortalNotice(null);
    try {
      const ok = await handlePortalPublishNow();
      // R1-19: the notice promises an automatic retry — make it true.
      if (!ok) requestPortalRepublish();
      setPortalNotice(
        ok
          ? _t('تم تحديث بيانات البوابة', 'Portal data updated', 'Portaldaten aktualisiert')
          : _t('تعذر التحديث الآن — سيُعاد تلقائياً', 'Update failed — will retry automatically', 'Aktualisierung fehlgeschlagen — wird automatisch wiederholt')
      );
    } finally {
      setPortalBusy(false);
    }
  };

  // Lock body scroll while modal is active and handle Escape key
  useEffect(() => {
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';

    const handleKeyDown = (e: KeyboardEvent) => {
      // Pass8 P3-1: Escape belongs to a visible overlay stacked over
      // this page, not to the page underneath it.
      if (e.key === 'Escape' && !escapeBelongsToOverlayOverPage()) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = originalOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [onClose]);

  // Editable Student Fields
  const initialGender = (normTok26(currentStudent.gender) === 'female' || normTok26(currentStudent.gender) === 'male')
    ? normTok26(currentStudent.gender) as 'male' | 'female'
    : (isLikelyFemaleStudent(currentStudent.name) ? 'female' : 'male');
  const initialParentContactType: 'phone' | 'username' =
    isWhatsAppUsername(currentStudent.parentPhone) || normTok26(currentStudent.parentContactType) === 'username' ? 'username' : 'phone';
  const initialStudentContactType: 'phone' | 'username' =
    isWhatsAppUsername(currentStudent.studentPhone) || normTok26(currentStudent.studentContactType) === 'username' ? 'username' : 'phone';
  const [editName, setEditName] = useState(currentStudent.name || '');
  const [editCertificateName, setEditCertificateName] = useState(currentStudent.certificateName || '');
  const [editGender, setEditGender] = useState<'male' | 'female'>(initialGender);
  const [editGroupId, setEditGroupId] = useState(currentStudent.groupId || '');
  // Two-groups (2026-12-22): additional groups beyond the primary.
  const [editExtraGroupIds, setEditExtraGroupIds] = useState<string[]>(() => normalizeExtraGroupIds(currentStudent.extraGroupIds, currentStudent.groupId));
  const [editGrade, setEditGrade] = useState<GradeLevel>(currentStudent.grade);
  const [editParentName, setEditParentName] = useState(currentStudent.parentName || '');
  const [editParentContactType, setEditParentContactType] = useState<'phone' | 'username'>(initialParentContactType);
  const [editParentPhone, setEditParentPhone] = useState(currentStudent.parentPhone || '');
  const [editStudentContactType, setEditStudentContactType] = useState<'phone' | 'username'>(initialStudentContactType);
  const [editStudentPhone, setEditStudentPhone] = useState(currentStudent.studentPhone || '');
  const [editNotes, setEditNotes] = useState(currentStudent.notes || '');
  const [editScheduleRecurrence, setEditScheduleRecurrence] = useState<ScheduleRecurrence>(currentStudent.scheduleRecurrence || 'weekly');
  // Payment timing for this student's cycle/package fee. Old students have no
  // value stored — resolvePaymentDueTiming() falls back to 'on_completion'.
  const [editPaymentDueTiming, setEditPaymentDueTiming] = useState<PaymentDueTiming>(() => resolvePaymentDueTiming(currentStudent));
  const [editStatus, setEditStatus] = useState<'active' | 'archived'>(initialEditStatus);
  const { toastMsg: saveSuccessToast, showToast: showSaveSuccessToast } = useLocalToast(1000);
  // Pass10 P3-3: pending post-save tab switch, cleared on unmount.
  const saveTabTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => () => {
    if (saveTabTimerRef.current) clearTimeout(saveTabTimerRef.current);
  }, []);

  // S8-81: synchronize the edit form only when a DIFFERENT student is
  // opened — an external update to the same student must not wipe
  // in-progress edits.
  const formSyncedStudentIdRef = useRef(currentStudent.id);
  useEffect(() => {
    if (formSyncedStudentIdRef.current === currentStudent.id) return;
    formSyncedStudentIdRef.current = currentStudent.id;
    setEditName(currentStudent.name || '');
    setEditCertificateName(currentStudent.certificateName || '');
    setEditGender(initialGender);
    setEditGroupId(currentStudent.groupId || ''); setEditExtraGroupIds(normalizeExtraGroupIds(currentStudent.extraGroupIds, currentStudent.groupId));
    setEditGrade(currentStudent.grade);
    setEditParentName(currentStudent.parentName || '');
    setEditParentContactType(initialParentContactType);
    setEditParentPhone(currentStudent.parentPhone || '');
    setEditStudentContactType(initialStudentContactType);
    setEditStudentPhone(currentStudent.studentPhone || '');
    setEditNotes(currentStudent.notes || '');
    setEditScheduleRecurrence(currentStudent.scheduleRecurrence || 'weekly');
    setEditPaymentDueTiming(resolvePaymentDueTiming(currentStudent));
    setEditStatus(initialEditStatus);
    setLatinNameInput(currentStudent.certificateName || '');
    // eslint-disable-next-line react-hooks/exhaustive-deps -- S8-81 identity only
  }, [currentStudent.id]);

  // Track modified fields compared against current student state
  const isNameDiff = editName.trim() !== (currentStudent.name || '').trim();
  const isCertificateNameDiff = editCertificateName.trim() !== (currentStudent.certificateName || '').trim();
  const isGenderDiff = editGender !== initialGender;
  const isGroupDiff = trimId26(editGroupId) !== trimId26(currentStudent.groupId);
  const storedExtraGroupIds = normalizeExtraGroupIds(currentStudent.extraGroupIds, currentStudent.groupId);
  const isExtraGroupsDiff = JSON.stringify([...normalizeExtraGroupIds(editExtraGroupIds, editGroupId)].sort()) !== JSON.stringify([...storedExtraGroupIds].sort());
  const isGradeDiff = editGrade !== currentStudent.grade;
  const isScheduleDiff = editScheduleRecurrence !== (currentStudent.scheduleRecurrence || 'weekly');
  const isPaymentDueTimingDiff = editPaymentDueTiming !== resolvePaymentDueTiming(currentStudent);
  const isParentNameDiff = editParentName.trim() !== (currentStudent.parentName || '').trim();
  const isParentPhoneDiff = editParentPhone.trim() !== (currentStudent.parentPhone || '').trim();
  const isStudentPhoneDiff = editStudentPhone.trim() !== (currentStudent.studentPhone || '').trim();
  const isNotesDiff = editNotes.trim() !== (currentStudent.notes || '').trim();
  const isStatusDiff = editStatus !== initialEditStatus;

  const modifiedFieldsCount = [
    isNameDiff,
    isCertificateNameDiff,
    isGenderDiff,
    isGroupDiff,
    isExtraGroupsDiff,
    isGradeDiff,
    isScheduleDiff,
    isPaymentDueTimingDiff,
    isParentNameDiff,
    isParentPhoneDiff,
    isStudentPhoneDiff,
    isNotesDiff,
    isStatusDiff
  ].filter(Boolean).length;

  const handleResetAllEdits = () => {
    setEditName(currentStudent.name || '');
    setEditCertificateName(currentStudent.certificateName || '');
    setEditGender(initialGender);
    setEditGroupId(currentStudent.groupId || ''); setEditExtraGroupIds(normalizeExtraGroupIds(currentStudent.extraGroupIds, currentStudent.groupId));
    setEditGrade(currentStudent.grade);
    setEditParentName(currentStudent.parentName || '');
    setEditParentContactType(initialParentContactType);
    setEditParentPhone(currentStudent.parentPhone || '');
    setEditStudentContactType(initialStudentContactType);
    setEditStudentPhone(currentStudent.studentPhone || '');
    setEditNotes(currentStudent.notes || '');
    setEditScheduleRecurrence(currentStudent.scheduleRecurrence || 'weekly');
    setEditPaymentDueTiming(resolvePaymentDueTiming(currentStudent));
    setEditStatus(initialEditStatus);
  };

  const assignedGroup = (groups || []).find(g => trimId26(g.id) === trimId26(activeTab === 'edit' ? editGroupId : currentStudent.groupId));
  const studentCertificates = selectStudentProfileCertificates(certificates || [], currentStudent);
  const studentLessons = selectStudentProfileLessons(lessons || [], currentStudent);
  // Review20 money P4: identity by studentId (name only as a legacy
  // fallback when the record has no studentId), never deleted rows —
  // a same-name classmate's or a soft-deleted record must not show
  // in this student's payment history.
  const studentPayments = selectStudentProfilePayments(payments || [], currentStudent);

  const studentRecordings = (studentLessons || []).filter(l => {
    const r1 = text26(l.recordingLink) || text26(l.report?.recordingLink);
    const r2 = text26(l.recordingLink2) || text26(l.report?.recordingLink2);
    return Boolean(r1 || r2);
  }).sort((a, b) => compareLessonsChronologically(b, a)); // Fix165-L

  const handleCopyStudentRecLink = (lessonId: string, link: string) => {
    navigator.clipboard.writeText(link);
    setCopiedRecId(`${lessonId}_${link}`);
    setTimeout(() => setCopiedRecId(null), 2000);
  };

  const handleShareStudentRecWhatsApp = (lesson: any) => {
    const r1 = text26(lesson.recordingLink) || text26(lesson.report?.recordingLink);
    const r2 = text26(lesson.recordingLink2) || text26(lesson.report?.recordingLink2);
    const targetPhone = currentStudent.studentPhone || currentStudent.parentPhone || ''; // Discovery A3: live contact, not the prop snapshot

    let msg = _t(
      `🎥 *تسجيل الحصة للطالب/ة: ${currentStudent.name}*\n📅 التاريخ: ${lesson.date} (${lesson.time || ''})\n`,
      `🎥 *Lesson Recording for: ${currentStudent.name}*\n📅 Date: ${lesson.date} (${lesson.time || ''})\n`,
      `🎥 *Lektionsaufnahme für: ${currentStudent.name}*\n📅 Datum: ${lesson.date} (${lesson.time || ''})\n`
    );
    if (lesson.sessionNumber) {
      msg += _t(`🔢 الحصة رقم: ${lesson.sessionNumber}\n`, `🔢 Session No: ${lesson.sessionNumber}\n`, `🔢 Lektionsnummer: ${lesson.sessionNumber}\n`);
    }
    const topic = text26(lesson.report?.homeworkTitle) || text26(lesson.title);
    if (topic) {
      msg += _t(`📖 الموضوع: ${topic}\n`, `📖 Topic: ${topic}\n`, `📖 Thema: ${topic}\n`);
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

    const url = buildWhatsAppUrl(targetPhone, msg);
    openWhatsAppUrl(url);
  };

  // Dynamic cycle pricing & package progress calculation
  const { cycleLength, amountDue, pricePerSession } = getStudentCyclePricing(currentStudent, assignedGroup);

  // One source of truth for cycle progress (round26: variant
  // paid/open/completed/attendance tokens read canonically).
  const {
    paidLessonIds, openPaymentRecord, unbilledCompletedLessons,
    maxCompletedSessionNum, virtualOffset, presentCount, lateCount, absentCount,
  } = computeStudentProfileCycleInputs({
    lessons: lessons || [],
    studentLessons,
    studentPayments,
    student: currentStudent,
    assignedGroupId: assignedGroup?.id,
    assignedStartingSessionNumber: assignedGroup?.startingSessionNumber,
    isEffectivelyPaid: (l) => isLessonEffectivelyPaidForStudent(l, currentStudent.id, { group: assignedGroup, hasPrice: amountDue > 0 }),
  });

  let currentCycleProgress = 0;
  if (openPaymentRecord && openPaymentRecord.lessonDates && openPaymentRecord.lessonDates.length > 0) {
    currentCycleProgress = Math.min(cycleLength, openPaymentRecord.lessonDates.length);
  } else if (maxCompletedSessionNum >= cycleLength) {
    currentCycleProgress = cycleLength;
  } else if (maxCompletedSessionNum > 0) {
    currentCycleProgress = (maxCompletedSessionNum % cycleLength) || cycleLength;
  } else if (unbilledCompletedLessons.length + virtualOffset > 0) {
    const totalCount = unbilledCompletedLessons.length + virtualOffset;
    currentCycleProgress = totalCount >= cycleLength ? cycleLength : ((totalCount % cycleLength) || cycleLength);
  }

  // One-tap certificate (A7): prefill from the student's EXISTING data —
  // academic level (group level, else CEFR grade) + attendance.
  const oneTapCertificatePrefill = buildOneTapCertificatePrefill({
    level: assignedGroup?.level,
    grade: currentStudent.grade,
    presentCount,
    lateCount,
    absentCount
  });

  const handleSaveStudent = (e: React.FormEvent) => {
    e.preventDefault();
    // Review21: empty name / empty-or-garbage parent contact used to
    // save silently, orphaning the student from every send path.
    if (!editName.trim()) {
      inAppToast(_t('اسم الطالب لا يمكن أن يكون فارغاً — لم يُحفظ شيء', 'Student name cannot be empty — nothing was saved', 'Name darf nicht leer sein — nichts gespeichert'));
      return;
    }
    // Discovery A3: a plausible mobile is a PHONE even if the toggle
    // is stale on 'username' (never saved as "@01…"), and a username
    // must be valid exactly as typed — never silently cleaned into a
    // different username.
    const parentUserCheck = !isPlausiblePhoneNumber(editParentPhone)
      && (editParentContactType === 'username' || isWhatsAppUsername(editParentPhone));
    if (parentUserCheck ? !isStrictWhatsAppUsernameInput(editParentPhone) : !isPlausiblePhoneNumber(editParentPhone)) {
      inAppToast(_t('رقم هاتف ولي الأمر غير صالح — لم يُحفظ شيء', 'Parent phone is invalid — nothing was saved', 'Ungültige Eltern-Telefonnummer — nichts gespeichert'));
      return;
    }
    if (editStudentPhone.trim()) {
      const studentUserCheck = !isPlausiblePhoneNumber(editStudentPhone)
        && (editStudentContactType === 'username' || isWhatsAppUsername(editStudentPhone));
      if (studentUserCheck ? !isStrictWhatsAppUsernameInput(editStudentPhone) : !isPlausiblePhoneNumber(editStudentPhone)) {
        inAppToast(_t('رقم هاتف الطالب غير صالح — لم يُحفظ شيء', 'Student phone is invalid — nothing was saved', 'Ungültige Schüler-Telefonnummer — nichts gespeichert'));
        return;
      }
    }
    if (
      editName.trim() &&
      findDuplicateNameInGroup(students, editName, editStatus === 'archived' ? '' : (editGroupId || ''), new Set([currentStudent.id])) // S8-80 target-group scope; Discovery A3 Arabic respellings
    ) {
      inAppToast(_t(
        'يوجد طالب آخر بنفس الاسم بالفعل! لا يمكن تكرار اسم الطالب.',
        'Another student with the same name already exists! Duplicate names are blocked.',
        'Ein anderer Schüler mit demselben Namen existiert bereits!'
      ));
      return;
    }
    const isParentUser = parentUserCheck;
    const cleanParentUser = cleanWhatsAppUsername(editParentPhone);
    const finalParentPhone = isParentUser 
      ? (cleanParentUser ? `@${cleanParentUser}` : '') 
      : normalizeEgyptianPhone(editParentPhone.trim());

    const hasStudentVal = !!editStudentPhone.trim();
    const isStudentUser = hasStudentVal && !isPlausiblePhoneNumber(editStudentPhone)
      && (editStudentContactType === 'username' || isWhatsAppUsername(editStudentPhone));
    const cleanStudentUser = hasStudentVal ? cleanWhatsAppUsername(editStudentPhone) : '';
    const finalStudentPhone = hasStudentVal 
      ? (isStudentUser ? (cleanStudentUser ? `@${cleanStudentUser}` : '') : normalizeEgyptianPhone(editStudentPhone.trim())) 
      : '';

    const groupChanged = editStatus !== 'archived' && (editGroupId || '') !== (currentStudent.groupId || '');
    const restoring = wasArchived && editStatus === 'active';
    // FIX165-B: validate the target group BEFORE any write — a refused
    // move used to land after updateStudent, silently partial-saving
    // (incl. un-archiving groupless). Archived/deleted/missing targets
    // abort the whole save; nothing is persisted.
    if (editStatus !== 'archived' && editGroupId && (groupChanged || restoring)
      && !isSelectableGroup(groups.find(g => g.id === editGroupId))) {
      inAppToast(_t(
        'المجموعة المستهدفة مؤرشفة أو محذوفة — لم يتم حفظ أي تغيير',
        'Target group is archived/deleted — nothing was saved',
        'Zielgruppe archiviert/gelöscht — nichts wurde gespeichert'
      ));
      return;
    }
    // Review20 pass11 P3-5: scope updateStudent's duplicate guard to
    // the TARGET group when a move follows (it used the group being
    // left, silently vetoing the whole edit while the success toast
    // still showed). A refused save/move aborts — no fake success.
    const saved = updateStudent(currentStudent.id, {
      name: editName.trim(),
      certificateName: editCertificateName.trim(),
      gender: editGender,
      // S8-77: an active group change goes through moveStudent below
      // (history/pricing/portal), not a raw groupId write. FIX165-B
      // exception: restoring an archived student writes groupId here —
      // moveStudent refuses archived students (and its closure still
      // sees the pre-save archived status), so restore+assign in one
      // save could never land via moveStudent. updateStudent's
      // restore alignment handles the recurrence for this path.
      // Review21: re-saving an already-archived student must not
      // re-send status:'archived' — updateStudent treats it as a
      // fresh individual archive and clears the group-restore batch
      // (archivedWithGroupId), so the student no longer revives with
      // their group. Only a real status transition sends status.
      ...(wasArchived && editStatus === 'archived'
        ? {}
        : editStatus === 'archived' ? { groupId: '' } : groupChanged && !restoring ? {} : { groupId: editGroupId }),
      ...(wasArchived && editStatus === 'archived'
        ? {}
        : { archivedGroupId: editStatus === 'archived' ? (currentStudent.groupId || currentStudent.archivedGroupId || editGroupId || '') : '' }),
      // Two-groups: extras normalized vs the chosen primary (kept
      // stored while archived so restore revives both memberships).
      extraGroupIds: normalizeExtraGroupIds(editExtraGroupIds, editGroupId || currentStudent.groupId),
      scheduleRecurrence: editScheduleRecurrence,
      paymentDueTiming: editPaymentDueTiming,
      grade: editGrade,
      parentName: editParentName.trim(),
      parentPhone: finalParentPhone,
      parentUsername: isParentUser ? cleanParentUser : '',
      parentContactType: isParentUser ? 'username' : 'phone',
      studentPhone: finalStudentPhone,
      studentUsername: isStudentUser ? cleanStudentUser : '',
      studentContactType: isStudentUser ? 'username' : (hasStudentVal ? 'phone' : 'phone'),
      notes: editNotes.trim(),
      // Round-7: status transition is measured against the
      // EFFECTIVE archived state (legacy flag included) and the
      // legacy flag is written to match, so restoring an
      // archived:true student actually lands and archiving an
      // active one sets both markers. Unchanged-archived sends no
      // status (Review21 batch preservation above) but still
      // normalizes archived:true.
      ...(editStatus !== initialEditStatus ? { status: editStatus } : {}),
      ...({ archived: editStatus === 'archived' } as any),
      updatedAt: Date.now()
    }, groupChanged ? { duplicateScopeGroupId: editGroupId || '' } : undefined);
    if (!saved) return;
    if (groupChanged && !restoring && !moveStudent(currentStudent.id, editGroupId || '')) return;
    // Archiving through the edit form revokes the portal link inside
    // updateStudent, but a failed revoke there is only retried by the
    // publisher sweep — arm it now (the archive button / delete paths
    // already republish; this path did not, so a failed revoke could
    // leave the link live until the next unrelated save/cancel).
    if (!wasArchived && editStatus === 'archived') {
      requestPortalRepublish();
    }
    // Round11: restore never revives the old portal link —
    // revoke unconditionally (AppContext does too; idempotent).
    if (restoring) {
      void revokePortalAccessForArchivedStudent(currentStudent.id).then(() => requestPortalRepublish());
    }

    // Pass10 P3-3: tab-switch timer starts when the toast lands.
    showSaveSuccessToast('✓ Schülerdaten erfolgreich aktualisiert!', 1000, () => {
      if (saveTabTimerRef.current) clearTimeout(saveTabTimerRef.current);
      saveTabTimerRef.current = setTimeout(() => setActiveTab('overview'), 1000);
    });
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files[0]) {
      uploadStudentDocument(student.id, e.target.files[0], selectedCategory);
      /* confetti removed */
    }
  };

  const cleanParentPhone = cleanPhoneNumberForTel(currentStudent.parentPhone);

  // Helper translations or fallback strings
  

  return (
    <DrillInPageShell
      pageId="student-profile"
      title={_t('بطاقة الطالب', 'Student Card', 'Schülerkarte')}
      onBack={onClose}
      backLabel={_t('رجوع', 'Back', 'Zurück')}
      width="wide"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        onTouchStart={(e) => e.stopPropagation()}
        onTouchMove={(e) => e.stopPropagation()}
        onTouchEnd={(e) => e.stopPropagation()}
        className="bg-surface w-full flex-1 min-h-0 overflow-hidden flex flex-col"
      >
        <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">{saveSuccessToast ?? ''}</div>
        <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">{latinSavedToast ?? ''}</div>
        <div role="status" aria-live="polite" aria-atomic="true" className="sr-only">{certExportFeedback ?? ''}</div>
        {certExportFeedback && <p className="text-[11px] font-bold text-rose-600 dark:text-rose-400 px-4">{certExportFeedback}</p>}
        
        {/* Fixed Top Control Bar */}
        <div className="flex items-center justify-between px-3.5 sm:px-5 py-2.5 border-b border-surface-border bg-surface shrink-0">
          <div className="flex items-center gap-2 flex-wrap min-w-0">
            <span className="text-[10px] sm:text-xs font-black tracking-wider text-text-muted uppercase shrink-0">
              {_t('بطاقة الطالب الذكية', 'STUDENT CARD', 'SCHÜLER SMART CARD')}
            </span>
            <span className="text-[10px] font-black text-primary shrink-0">
              {currentStudent.grade}
            </span>
            <span className="text-text-muted/40">•</span>
            <span className="text-[10px] font-bold text-text-muted shrink-0">
              {(currentStudent.gender || (isLikelyFemaleStudent(currentStudent.name) ? 'female' : 'male')) === 'female' ? '👧 طالبة' : '👦 طالب'}
            </span>
            <span className="text-text-muted/40">•</span>
            <span className={`text-[10px] font-bold shrink-0 ${
              !wasArchived ? 'text-primary' : 'text-text-muted'
            }`}>
              {!wasArchived ? _t('نشط ✓', 'Active ✓', 'Aktiv ✓') : _t('مؤرشف ⚪', 'Archived ⚪', 'Archiviert ⚪')}
            </span>
          </div>

        </div>

        {/* Scroll Container with tightened compact spacing */}
        <div className="flex-1 overflow-y-auto overscroll-contain min-h-0 px-3 sm:px-5 py-2.5 space-y-2.5 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-slate-300 dark:[&::-webkit-scrollbar-thumb]:bg-slate-700">
          
          {/* Hero Profile Identity Card - Sleek, compact & tight spacing */}
          <div className="p-2.5 sm:p-3 bg-surface-hover/60 border border-surface-border rounded-xl space-y-2">
            <div className="flex items-center justify-between gap-2" dir="rtl">
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <AvatarImage
                  name={currentStudent.name}
                  className="w-10 h-10 sm:w-12 sm:h-12 rounded-xl text-base sm:text-lg font-black shadow-2xs border border-surface-border shrink-0"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <h2 dir="auto" title={currentStudent.name} className="text-sm sm:text-base font-black text-text-main tracking-tight line-clamp-2 break-words text-start min-w-0">
                      {currentStudent.name}
                    </h2>
                    <button
                      type="button"
                      onClick={() => {
                        const nextGender = (currentStudent.gender || (isLikelyFemaleStudent(currentStudent.name) ? 'female' : 'male')) === 'female' ? 'male' : 'female';
                        updateStudent(currentStudent.id, { gender: nextGender });
                      }}
                      className="min-h-[44px] text-[10px] font-bold text-text-muted hover:text-primary transition-colors cursor-pointer"
                      title={_t('انقر لتغيير التحديد بين ولد وبنت', 'Click to toggle gender', 'Klicken zum Ändern')}
                    >
                      ✏️
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5 flex-wrap text-[10.5px] text-text-muted mt-0.5">
                    {assignedGroup ? (
                      <span dir="auto" title={assignedGroup.name} className="font-extrabold text-primary bg-primary-soft border border-primary-border/40 px-1.5 py-1 rounded-md break-words text-start min-w-0">
                        {assignedGroup.name}
                      </span>
                    ) : (
                      <span className="font-medium bg-surface-hover px-1.5 py-0.2 rounded-md">
                        {_t('بدون مجموعة', 'No Group', 'Keine Gruppe')}
                      </span>
                    )}

                    {currentStudent.scheduleRecurrence === 'biweekly_a' && (
                      <span className="font-bold text-[9.5px] px-1.5 py-0.2 rounded-md bg-sky-500/10 text-sky-600 dark:text-sky-400 border border-sky-500/20">
                        🅰️ {_t('أسبوع (أ)', 'Bi-weekly (A)', 'Alle 2 Wochen (A)')}
                      </span>
                    )}
                    {currentStudent.scheduleRecurrence === 'biweekly_b' && (
                      <span className="font-bold text-[9.5px] px-1.5 py-0.2 rounded-md bg-purple-500/10 text-purple-600 dark:text-purple-400 border border-purple-500/20">
                        🅱️ {_t('أسبوع (ب)', 'Bi-weekly (B)', 'Alle 2 Wochen (B)')}
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Quick Action Buttons (Edit & Delete) positioned neatly inline */}
              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setActiveTab('edit')}
                  className="min-h-[44px] px-2 py-1 bg-surface hover:bg-surface-hover border border-surface-border text-text-main rounded-lg text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-1 shadow-2xs"
                >
                  <Edit3 className="w-3.5 h-3.5 text-primary" />
                  <span>{_t('تعديل', 'Edit', 'Bearbeiten')}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setIsConfirmingDelete(true)}
                  className="min-h-[44px] px-2 py-1 bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/30 text-rose-600 dark:text-rose-400 border border-rose-200/70 dark:border-rose-900/40 rounded-lg text-xs font-bold transition-all cursor-pointer inline-flex items-center gap-1 shadow-2xs"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{_t('حذف', 'Delete', 'Löschen')}</span>
                </button>
              </div>
            </div>

            {/* Bottom Row inside card: Phone Bar */}
            <div className="flex items-center justify-between gap-2 pt-1 border-t border-surface-border/50 text-[10.5px]">
              {currentStudent.parentPhone && (
                <span className="font-mono text-text-muted font-bold flex items-center gap-1 truncate" dir="ltr">
                  📞 {formatContactDisplay(currentStudent.parentPhone)}
                </span>
              )}
            </div>
          </div>

          {/* Quick Communication Actions (Responsive 3-Column Grid) */}
          {(() => {
            const resolvedWhatsApp = resolveStudentWhatsAppContact(currentStudent);
            const parentHasCallNumber = !!(currentStudent.parentPhone && !isWhatsAppUsername(currentStudent.parentPhone));
            const studentHasCallNumber = !!(currentStudent.studentPhone && !isWhatsAppUsername(currentStudent.studentPhone));

            return (
              <div className="grid grid-cols-3 gap-1.5 sm:gap-2.5">
                <a
                  href={resolvedWhatsApp.hasContact ? buildWhatsAppUrl(resolvedWhatsApp.contact) : '#'}
                  target={resolvedWhatsApp.hasContact ? whatsAppLinkTarget(buildWhatsAppUrl(resolvedWhatsApp.contact)) : '_blank'}
                  rel="noreferrer"
                  className={`min-h-[44px] font-black text-[11px] sm:text-xs py-2 sm:py-2.5 px-2 rounded-xl transition-all flex items-center justify-center gap-1.5 min-w-0 ${
                    resolvedWhatsApp.hasContact
                      ? 'bg-primary hover:bg-primary-hover active:scale-[0.98] text-white cursor-pointer shadow-xs'
                      : 'bg-surface-hover text-text-muted cursor-not-allowed pointer-events-none'
                  }`}
                >
                  <Send className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{_t('واتساب', 'WhatsApp', 'WhatsApp')}</span>
                </a>

                <a
                  href={parentHasCallNumber ? `tel:${currentStudent.parentPhone}` : '#'}
                  className={`min-h-[44px] font-black text-[11px] sm:text-xs py-2 sm:py-2.5 px-2 rounded-xl transition-all flex items-center justify-center gap-1.5 text-center min-w-0 ${
                    parentHasCallNumber 
                      ? 'bg-primary hover:bg-primary-hover active:scale-[0.98] text-white cursor-pointer shadow-xs' 
                      : 'bg-surface-hover text-text-muted cursor-not-allowed pointer-events-none'
                  }`}
                >
                  <Phone className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{_t('اتصال بالأب', 'Call Parent', 'Eltern anrufen')}</span>
                </a>

                <a
                  href={studentHasCallNumber ? `tel:${currentStudent.studentPhone}` : '#'}
                  className={`min-h-[44px] font-black text-[11px] sm:text-xs py-2 sm:py-2.5 px-2 rounded-xl transition-all flex items-center justify-center gap-1.5 text-center min-w-0 ${
                    studentHasCallNumber 
                      ? 'bg-slate-800 hover:bg-slate-700 active:scale-[0.98] text-white cursor-pointer shadow-xs' 
                      : 'bg-surface-hover text-text-muted cursor-not-allowed pointer-events-none'
                  }`}
                >
                  <Phone className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{_t('اتصال بالطالب', 'Call Student', 'Schüler anrufen')}</span>
                </a>
              </div>
            );
          })()}

          {/* 3-Stat Metric Cards - Perfectly Proportioned */}
          <div className="grid grid-cols-3 gap-1.5 sm:gap-2.5 text-center" dir="ltr">
            {/* SITZUNGEN */}
            <div className="p-2 sm:p-3 bg-surface border border-surface-border rounded-xl flex flex-col items-center justify-center gap-0.5 shadow-2xs">
              <div className="flex items-center gap-1 text-primary">
                <Calendar className="w-3.5 h-3.5" />
                <span className="text-[8.5px] sm:text-[9.5px] font-black uppercase tracking-wider text-text-muted">{_t('الحصص', 'SESSIONS', 'SITZUNGEN')}</span>
              </div>
              <span className="text-sm sm:text-lg font-black text-text-main leading-tight font-mono">{studentLessons.length}</span>
              <span className="text-[8px] sm:text-[9px] text-text-muted font-bold">{_t('الحصص الكلية', 'Total Sessions', 'Gesamt')}</span>
            </div>

            {/* ANWESEND */}
            <div className="p-2 sm:p-3 bg-surface border border-surface-border rounded-xl flex flex-col items-center justify-center gap-0.5 shadow-2xs">
              <div className="flex items-center gap-1 text-emerald-500">
                <User className="w-3.5 h-3.5" />
                <span className="text-[8.5px] sm:text-[9.5px] font-black uppercase tracking-wider text-text-muted">{_t('الحضور', 'ATTENDED', 'ANWESEND')}</span>
              </div>
              <span className="text-sm sm:text-lg font-black text-text-main leading-tight font-mono">{presentCount}</span>
              <span className="text-[8px] sm:text-[9px] text-text-muted font-bold">{_t('حضور الحصص', 'Attended', 'Anwesend')}</span>
            </div>

            {/* PAKETZYKLUS */}
            <div className="p-2 sm:p-3 bg-surface border border-surface-border rounded-xl flex flex-col items-center justify-center gap-0.5 shadow-2xs">
              <div className="flex items-center gap-1 text-primary">
                <RefreshCw className="w-3.5 h-3.5" />
                <span className="text-[8.5px] sm:text-[9.5px] font-black uppercase tracking-wider text-text-muted">{_t('الدورة', 'CYCLE', 'PAKETZYKLUS')}</span>
              </div>
              <span className="text-sm sm:text-lg font-black text-text-main leading-tight font-mono">{currentCycleProgress}/{cycleLength}</span>
              <span className="text-[8px] sm:text-[9px] text-text-muted font-bold">{_t('دورة الحساب', 'Billing Cycle', 'Paketzyklus')}</span>
            </div>
          </div>

          {/* One-tap certificate (A7) — opens the certificate flow pre-filled
              from this student's name, level and attendance; no re-typing */}
          <button
            type="button"
            onClick={() => setIsIssueCertModalOpen(true)}
            className="min-h-[44px] w-full py-2.5 px-3 bg-amber-500 hover:bg-amber-600 active:scale-[0.98] text-white rounded-xl font-black text-xs flex items-center justify-center gap-2 transition-all cursor-pointer shadow-xs"
          >
            <Award className="w-4 h-4 shrink-0" />
            <span>{_t('شهادة بضغطة واحدة 🏆', 'One-tap certificate 🏆', 'Zertifikat mit einem Klick 🏆')}</span>
          </button>

          {/* Tabs Navigation (Same UI as HOD Hub) */}
          <div className="flex w-full items-center justify-start sm:justify-center gap-1 bg-surface p-1 rounded-xl border border-surface-border shadow-2xs overflow-x-auto no-scrollbar scrollbar-none [&::-webkit-scrollbar]:hidden">
            {[
              { id: 'overview' as const, title: _t('الرئيسية', 'Overview', 'Übersicht'), icon: Info, count: undefined, activeClass: 'bg-primary text-white' },
              { id: 'attendance' as const, title: _t('الحضور', 'Attendance', 'Anwesenheit'), icon: Calendar, count: presentCount + lateCount + absentCount, activeClass: 'bg-primary text-white' },
              { id: 'scores' as const, title: _t('الدرجات', 'Grades & HW', 'Noten'), icon: GraduationCap, count: undefined, activeClass: 'bg-primary text-white' },
              { id: 'payments' as const, title: _t('المالية', 'Payments', 'Zahlungen'), icon: DollarSign, count: undefined, activeClass: 'bg-primary text-white' },
              { id: 'files' as const, title: _t('الملفات', 'Files', 'Dateien'), icon: FileText, count: (currentStudent.documents || []).length, activeClass: 'bg-primary text-white' },
              { id: 'certificates' as const, title: _t('الشهادات', 'Certificates', 'Zertifikate'), icon: Award, count: studentCertificates.length, activeClass: 'bg-primary text-white' },
              { id: 'recordings' as const, title: _t('التسجيلات', 'Recordings', 'Aufnahmen'), icon: Video, count: studentRecordings.length, activeClass: 'bg-primary text-white' },
            ].map(tab => {
              const isActive = activeTab === tab.id;
              const Icon = tab.icon;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`min-h-[44px] relative h-8 sm:h-9 flex items-center justify-center rounded-lg transition-all duration-200 cursor-pointer select-none shrink-0 ${
                    isActive 
                      ? `${tab.activeClass} px-2.5 sm:px-3 gap-1 sm:gap-1.5 shadow-xs font-black` 
                      : 'w-11 sm:w-11 text-text-muted hover:bg-surface-hover hover:text-text-main'
                  }`}
                  title={tab.title}
                >
                  <Icon className="w-3.5 h-3.5 sm:w-4 sm:h-4 shrink-0" />
                  {isActive && (
                    <span className="text-[10px] sm:text-[11px] font-bold whitespace-nowrap overflow-hidden flex items-center gap-1">
                      <span>{tab.title}</span>
                      {tab.count !== undefined && tab.count > 0 && (
                        <span className="text-[9px] bg-white/25 text-white px-1 py-0.2 rounded-full font-mono font-bold">
                          {tab.count}
                        </span>
                      )}
                    </span>
                  )}
                  {!isActive && tab.count !== undefined && tab.count > 0 && (
                    <span className="absolute -top-1 -right-1 bg-primary text-white text-[8px] font-mono font-bold px-1 min-w-[14px] h-[14px] rounded-full flex items-center justify-center shadow-2xs">
                      {tab.count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Edit Mode Alert Banner (if in edit mode) */}
          {activeTab === 'edit' && (
            <div className="flex items-center justify-between px-3 py-2 bg-amber-50 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-800/60 rounded-xl text-amber-800 dark:text-amber-300 text-xs font-bold">
              <div className="flex items-center gap-1.5">
                <Edit3 className="w-3.5 h-3.5 text-amber-600" />
                <span>{_t('وضع تعديل بيانات الطالب', 'Editing Student Profile', 'Schülerprofil bearbeiten')}</span>
              </div>
              <button
                type="button"
                onClick={() => setActiveTab('overview')}
                className="text-[11px] underline hover:text-amber-900 dark:hover:text-amber-200 cursor-pointer font-extrabold"
              >
                {_t('إلغاء والعودة للبيانات ✕', 'Cancel & Return ✕', 'Zurück ✕')}
              </button>
            </div>
          )}

          {/* Dynamic Tab Body Component View - Flowing naturally without nested scroll */}
          <div className="space-y-4 pt-1">
            
            {/* OVERVIEW TAB */}
            {activeTab === 'overview' && (
              <div className="space-y-3.5">
                {/* Info Card Block */}
                <div className="p-4 sm:p-5 bg-slate-50/70 dark:bg-slate-900/50 border border-slate-200/80 dark:border-slate-800/80 rounded-2xl sm:rounded-3xl space-y-3">
                  <div className="flex items-center gap-2 text-primary font-black text-xs uppercase tracking-widest border-b border-slate-100 dark:border-slate-800 pb-2">
                    <Info className="w-4 h-4 text-primary" />
                    <span>{_t('بيانات ومعلومات الطالب', 'STUDENT INFORMATION', 'ALLGEMEINE INFORMATIONEN')}</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    {/* Gruppe */}
                    <div className="flex items-center justify-between p-2.5 bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-xl">
                      <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                        <Users className="w-4 h-4 text-blue-500" />
                        <span className="font-bold text-slate-500 dark:text-slate-400">Gruppe:</span>
                      </div>
                      <span className="font-black text-slate-800 dark:text-white">{assignedGroup?.name || 'N/A'}</span>
                    </div>

                    {/* Klasse */}
                    <div className="flex items-center justify-between p-2.5 bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-xl">
                      <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                        <GraduationCap className="w-4 h-4 text-indigo-500" />
                        <span className="font-bold text-slate-500 dark:text-slate-400">Klasse:</span>
                      </div>
                      <span className="font-black text-slate-800 dark:text-white">{currentStudent.grade}</span>
                    </div>

                    {/* Elternteil */}
                    <div className="flex items-center justify-between p-2.5 bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-xl">
                      <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                        <User className="w-4 h-4 text-sky-500" />
                        <span className="font-bold text-slate-500 dark:text-slate-400">Elternteil:</span>
                      </div>
                      <span className="font-black text-slate-800 dark:text-white">{currentStudent.parentName || 'N/A'}</span>
                    </div>

                    {/* Telefon Eltern */}
                    <div className="flex items-center justify-between p-2.5 bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-xl">
                      <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                        <Phone className="w-4 h-4 text-emerald-500" />
                        <span className="font-bold text-slate-500 dark:text-slate-400">Telefon Eltern:</span>
                      </div>
                      <span className="font-mono font-black text-slate-800 dark:text-white">{currentStudent.parentPhone || 'N/A'}</span>
                    </div>

                    {/* Telefon Schüler */}
                    <div className="flex items-center justify-between p-2.5 bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-xl">
                      <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                        <Phone className="w-4 h-4 text-emerald-400" />
                        <span className="font-bold text-slate-500 dark:text-slate-400">Telefon Schüler:</span>
                      </div>
                      <span className="font-mono font-black text-slate-800 dark:text-white">{currentStudent.studentPhone || 'N/A'}</span>
                    </div>

                    {/* Beigetreten */}
                    <div className="flex items-center justify-between p-2.5 bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-xl">
                      <div className="flex items-center gap-2 text-slate-600 dark:text-slate-300">
                        <Calendar className="w-4 h-4 text-rose-500" />
                        <span className="font-bold text-slate-500 dark:text-slate-400">Beigetreten:</span>
                      </div>
                      <span className="font-mono font-black text-slate-800 dark:text-white">{currentStudent.joinedDate || '2026-08-10'}</span>
                    </div>
                  </div>

                  {/* Quick Recordings summary row */}
                  {studentRecordings.length > 0 && (
                    <div 
                      onClick={() => setActiveTab('recordings')}
                      className="p-3 bg-primary-soft hover:bg-primary-soft/80 border border-primary-border rounded-2xl flex items-center justify-between cursor-pointer transition-all"
                    >
                      <div className="flex items-center gap-2.5">
                        <Video className="w-5 h-5 text-primary shrink-0" />
                        <div>
                          <p className="text-xs font-black text-text-main">
                            {_t(`تسجيلات الحصص المتاحة (${studentRecordings.length})`, `Available Session Recordings (${studentRecordings.length})`, `Verfügbare Aufnahmen (${studentRecordings.length})`)}
                          </p>
                          <p className="text-[10px] text-text-muted">
                            {_t('انقر لعرض ومشاركة تسجيلات الأجزاء مع الطالب أو ولي الأمر', 'Click to view and share part recordings', 'Klicken zum Anzeigen und Teilen')}
                          </p>
                        </div>
                      </div>
                      <span className="text-xs font-black text-primary">
                        {_t('عرض التسجيلات ←', 'View →', 'Anzeigen →')}
                      </span>
                    </div>
                  )}

                  {/* Notes Block */}

                  {currentStudent.notes && (
                    <div className="pt-3 border-t border-slate-100 dark:border-slate-800">
                      <span className="font-bold text-slate-400 uppercase tracking-widest text-[9px] block mb-1">Notizen</span>
                      <p className="text-text-main font-semibold italic text-slate-700 dark:text-slate-300 leading-normal">{currentStudent.notes}</p>
                    </div>
                  )}
                </div>

                {/* Parent portal link — fixed per student (local-only token map) */}
                <div className="p-4 sm:p-5 bg-teal-50/60 dark:bg-teal-950/20 border border-teal-100 dark:border-teal-900/40 rounded-2xl sm:rounded-3xl space-y-3">
                  <div className="flex items-center gap-2 text-teal-700 dark:text-teal-300 font-black text-xs uppercase tracking-widest border-b border-teal-100 dark:border-teal-900/40 pb-2">
                    <ShieldCheck className="w-4 h-4" />
                    <span>{_t('رابط متابعة ولي الأمر', 'PARENT PORTAL LINK', 'ELTERNPORTAL-LINK')}</span>
                  </div>

                  {portalArchived ? (
                    <div className="space-y-2">
                      <p className="text-xs text-text-muted leading-relaxed">
                        {_t(
                          'الطالب مؤرشف — رابط متابعة ولي الأمر ملغى وبيانات البوابة محذوفة. فك الأرشفة الأول لو رجع عشان تعمل رابط جديد.',
                          'This student is archived — the parent portal link is revoked and portal data deleted. Unarchive first to create a new link.',
                          'Dieser Schüler ist archiviert — der Elternportal-Link ist widerrufen. Zuerst entarchivieren, um einen neuen Link zu erstellen.'
                        )}
                      </p>
                      {portalToken ? (
                        portalConfirm === 'revoke' ? (
                          <span className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={portalBusy}
                              onClick={() => void handlePortalRevoke()}
                              className="min-h-[44px] px-3 py-2 rounded-xl bg-red-600 text-white text-[11px] font-black cursor-pointer disabled:opacity-50"
                            >
                              {_t('تأكيد الإلغاء؟', 'Confirm revoke?', 'Wirklich widerrufen?')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setPortalConfirm(null)}
                              className="min-h-[44px] px-2 py-2 rounded-xl text-[11px] font-bold cursor-pointer"
                            >
                              {_t('إلغاء', 'Cancel', 'Abbrechen')}
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={portalBusy}
                            onClick={() => setPortalConfirm('revoke')}
                            className="min-h-[44px] px-3 py-2 rounded-xl bg-red-50 dark:bg-red-950/30 text-red-600 dark:text-red-400 text-[11px] font-black cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            {_t('إلغاء الرابط المتبقي', 'Revoke leftover link', 'Restlink widerrufen')}
                          </button>
                        )
                      ) : null}
                    </div>
                  ) : portalToken && !portalLink ? (
                    <div className="space-y-2">
                      <p className="text-xs text-text-muted leading-relaxed">
                        {portalVerifyFailed
                          ? _t('تعذر التحقق من رابط المتابعة الآن — الرابط مش هيظهر ولا يتبعت غير لما نتأكد إنه شغال.', 'Could not verify the follow-up link right now — it stays hidden until verified live.', 'Der Link konnte nicht verifiziert werden.')
                          : _t('جاري التحقق من رابط المتابعة…', 'Verifying the follow-up link…', 'Link wird verifiziert…')}
                      </p>
                      {portalVerifyFailed ? (
                        <button
                          type="button"
                          disabled={portalBusy}
                          onClick={() => setPortalVerifyNonce((n) => n + 1)}
                          className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-primary text-white text-xs font-black cursor-pointer disabled:opacity-50 flex items-center gap-2"
                        >
                          <RefreshCw className="w-4 h-4" />
                          {_t('حاول التحقق تاني', 'Retry verification', 'Erneut verifizieren')}
                        </button>
                      ) : null}
                    </div>
                  ) : !portalLink ? (
                    <div className="space-y-2">
                      <p className="text-xs text-text-muted leading-relaxed">
                        {_t(
                          'رابط ثابت لولي الأمر — يفتحه من غير باسورد ويشوف الهومورك والحضور والحصة الجاية والدفع وآخر ملاحظة.',
                          'A fixed link for the parent — opens without a password and shows homework, attendance, the next lesson, payment and the latest note.',
                          'Ein fester Link für die Eltern — ohne Passwort, zeigt Hausaufgaben, Anwesenheit, nächste Stunde, Zahlungen und neueste Notiz.'
                        )}
                      </p>
                      <button
                        type="button"
                        disabled={portalBusy}
                        onClick={() => void handlePortalCreate()}
                        className="min-h-[44px] px-3.5 py-2.5 rounded-xl bg-primary text-white text-xs font-black cursor-pointer disabled:opacity-50 flex items-center gap-2"
                      >
                        <Link2 className="w-4 h-4" />
                        {_t('إنشاء رابط المتابعة', 'Create follow-up link', 'Follow-up-Link erstellen')}
                      </button>
                    </div>
                  ) : (
                    <div className="space-y-2.5">
                      <p className="text-[11px] font-mono text-slate-600 dark:text-slate-300 break-all bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl px-3 py-2" dir="ltr">
                        {portalLink}
                      </p>
                      <p className="text-[11px] text-text-muted font-bold">
                        {_t('آخر تحديث للبيانات:', 'Last data update:', 'Letzte Datenaktualisierung:')}{' '}
                        {portalLastSnapshotAt
                          ? new Date(portalLastSnapshotAt).toLocaleString('ar-EG', { dateStyle: 'short', timeStyle: 'short', timeZone: 'Africa/Cairo' })
                          : _t('لسه متنشرتش', 'Not published yet', 'Noch nicht veröffentlicht')}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          disabled={portalBusy}
                          onClick={() => void handlePortalCopy()}
                          className="min-h-[44px] px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-black cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                        >
                          <Copy className="w-3.5 h-3.5" />
                          {_t('نسخ الرابط', 'Copy link', 'Link kopieren')}
                        </button>
                        <button
                          type="button"
                          disabled={portalBusy}
                          onClick={handlePortalWhatsApp}
                          className="min-h-[44px] px-3 py-2 rounded-xl bg-primary text-white text-[11px] font-black cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                          {_t('إرسال واتساب', 'Send WhatsApp', 'Per WhatsApp senden')}
                        </button>
                        <button
                          type="button"
                          disabled={portalBusy}
                          onClick={() => void handlePortalUpdateNow()}
                          className="min-h-[44px] px-3 py-2 rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 text-[11px] font-black cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                        >
                          <RefreshCw className="w-3.5 h-3.5" />
                          {_t('تحديث البيانات الآن', 'Update data now', 'Daten jetzt aktualisieren')}
                        </button>
                        {portalConfirm === 'regenerate' ? (
                          <span className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={portalBusy}
                              onClick={() => void handlePortalRegenerate()}
                              className="min-h-[44px] px-3 py-2 rounded-xl bg-amber-600 text-white text-[11px] font-black cursor-pointer disabled:opacity-50"
                            >
                              {_t('تأكيد إعادة التوليد؟', 'Confirm regenerate?', 'Wirklich neu generieren?')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setPortalConfirm(null)}
                              className="min-h-[44px] px-2 py-2 rounded-xl text-[11px] font-bold cursor-pointer"
                            >
                              {_t('إلغاء', 'Cancel', 'Abbrechen')}
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={portalBusy}
                            onClick={() => setPortalConfirm('regenerate')}
                            className="min-h-[44px] px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/30 text-amber-700 dark:text-amber-400 text-[11px] font-black cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            {_t('إعادة توليد', 'Regenerate', 'Neu generieren')}
                          </button>
                        )}
                        {portalConfirm === 'revoke' ? (
                          <span className="flex items-center gap-2">
                            <button
                              type="button"
                              disabled={portalBusy}
                              onClick={() => void handlePortalRevoke()}
                              className="min-h-[44px] px-3 py-2 rounded-xl bg-red-600 text-white text-[11px] font-black cursor-pointer disabled:opacity-50"
                            >
                              {_t('تأكيد الإلغاء؟', 'Confirm revoke?', 'Wirklich widerrufen?')}
                            </button>
                            <button
                              type="button"
                              onClick={() => setPortalConfirm(null)}
                              className="min-h-[44px] px-2 py-2 rounded-xl text-[11px] font-bold cursor-pointer"
                            >
                              {_t('إلغاء', 'Cancel', 'Abbrechen')}
                            </button>
                          </span>
                        ) : (
                          <button
                            type="button"
                            disabled={portalBusy}
                            onClick={() => setPortalConfirm('revoke')}
                            className="min-h-[44px] px-3 py-2 rounded-xl bg-red-50 dark:bg-red-950/30 text-red-600 dark:text-red-400 text-[11px] font-black cursor-pointer disabled:opacity-50 flex items-center gap-1.5"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                            {_t('إلغاء الرابط', 'Revoke link', 'Link widerrufen')}
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                  {portalNotice ? (
                    <p className="text-[11px] text-emerald-600 dark:text-emerald-400 font-bold">{portalNotice}</p>
                  ) : null}
                </div>

                {/* Security Bottom Notice matching mockup */}
                <div className="p-3 bg-primary-soft/40 border border-primary-border/40 rounded-2xl flex items-center justify-between text-xs text-primary font-bold">
                  <div className="flex items-center gap-2">
                    <Shield className="w-4.5 h-4.5 text-primary" />
                    <span>Alle Daten werden sicher gespeichert und regelmäßig gesichert.</span>
                  </div>
                  <Lock className="w-4 h-4 opacity-70" />
                </div>
              </div>
            )}

            {/* ATTENDANCE TAB */}
            {activeTab === 'attendance' && (
              <div className="space-y-3">
                <div className="grid grid-cols-3 gap-2 text-center text-xs font-bold">
                  <div className="p-2.5 bg-emerald-50 dark:bg-emerald-950/20 rounded-xl border border-emerald-100 dark:border-emerald-900/30 text-emerald-600 dark:text-emerald-400">
                    <span className="block text-[9px] uppercase tracking-wider text-slate-400">Anwesend</span>
                    <span className="text-lg font-black font-mono">{presentCount}</span>
                  </div>
                  <div className="p-2.5 bg-amber-50 dark:bg-amber-950/20 rounded-xl border border-amber-100 dark:border-amber-900/30 text-amber-600 dark:text-amber-400">
                    <span className="block text-[9px] uppercase tracking-wider text-slate-400">Verspätet</span>
                    <span className="text-lg font-black font-mono">{lateCount}</span>
                  </div>
                  <div className="p-2.5 bg-red-50 dark:bg-red-950/20 rounded-xl border border-red-100 dark:border-red-900/30 text-red-600 dark:text-red-400">
                    <span className="block text-[9px] uppercase tracking-wider text-slate-400">Abwesend</span>
                    <span className="text-lg font-black font-mono">{absentCount}</span>
                  </div>
                </div>

                <div className="space-y-2">
                  <h4 className="text-[10px] font-black uppercase text-slate-400 tracking-wider">Anwesenheitsprotokoll</h4>
                  {studentLessons.length === 0 ? (
                    <p className="text-xs text-text-muted/70 italic text-center py-4">Noch keine Sitzungen vorhanden.</p>
                  ) : (
                    studentLessons.map((l) => {
                      const status = l.report?.studentAttendance?.[student.id] || l.report?.attendanceStatus || 'present';
                      return (
                        <div key={l.id} className="p-3 bg-slate-50/50 dark:bg-slate-800/30 rounded-xl border border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                          <div>
                            <p className="font-extrabold text-slate-800 dark:text-white">{l.title}</p>
                            <p className="text-[10px] text-slate-400 dark:text-slate-500 font-bold">{l.date} • {l.time} Uhr</p>
                          </div>
                          <span className={`px-2.5 py-1 rounded-lg font-black text-[11px] ${
                            status === 'present' ? 'bg-emerald-50 dark:bg-emerald-950/30 text-emerald-600 dark:text-emerald-400' :
                            status === 'late' ? 'bg-amber-50 dark:bg-amber-950/30 text-amber-600 dark:text-amber-400' :
                            'bg-red-50 dark:bg-red-950/30 text-red-600 dark:text-red-400'
                          }`}>
                            {status === 'present' ? 'Anwesend' : status === 'late' ? 'Verspätet' : 'Abwesend'}
                          </span>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {/* SCORES & HOMEWORK TAB */}
            {activeTab === 'scores' && (
              <div className="space-y-3">
                <h3 className="text-[10px] font-black uppercase text-slate-400 tracking-wider">Hausaufgaben & Prüfungsergebnisse</h3>
                {studentLessons.filter(l => l.report?.homeworkTitle || l.report?.studentDictationGrade?.[student.id] || l.report?.studentExamGrade?.[student.id]).length === 0 ? (
                  <p className="text-xs text-text-muted/70 italic text-center py-4">Keine Prüfungsergebnisse oder Hausaufgaben verzeichnet.</p>
                ) : (
                  studentLessons.map((l) => {
                    const isStudentAbsent = profileAttendanceOf26(l, student) === 'absent'; // R36 غائبة/padded keys
                    const mapVal36 = (map: any): any => map && typeof map === 'object'
                      ? (map[student.id] ?? Object.entries(map).find(([k]) => trimId26(k) === trimId26(student.id))?.[1]) : undefined; // R36 padded keys
                    const hwDoneRaw37 = isStudentAbsent ? undefined : mapVal36(l.report?.studentHomeworkDone);
                    const hwTok37 = ({ 'نعم': 'yes', 'ايوه': 'yes', 'أيوه': 'yes', 'تم': 'yes', 'لا': 'no', 'لم يتم': 'no', 'بدون': 'none' } as Record<string,string>)[String(hwDoneRaw37 || '').trim().toLowerCase()] || (typeof hwDoneRaw37 === 'string' ? hwDoneRaw37.trim().toLowerCase() : hwDoneRaw37); // R37 نعم was shown not-done
                    const hwDone = hwTok37 === 'yes' || hwTok37 === 'no' ? hwTok37 : undefined;
                    const dictationGrade = isStudentAbsent ? undefined : mapVal36(l.report?.studentDictationGrade);
                    const examGrade = isStudentAbsent ? undefined : mapVal36(l.report?.studentExamGrade);
                    const remark = mapVal36(l.report?.studentNotes);

                    if (!isStudentAbsent && !hwDone && dictationGrade === undefined && examGrade === undefined && !remark) return null;

                    return (
                      <div key={l.id} className="p-3.5 bg-slate-50/50 dark:bg-slate-800/30 rounded-2xl border border-slate-100 dark:border-slate-800 text-xs space-y-2">
                        <div className="flex items-center justify-between font-extrabold border-b border-slate-100 dark:border-slate-800 pb-1.5">
                          <span className="text-slate-800 dark:text-white">{l.title}</span>
                          <span className="text-[10px] text-slate-400 dark:text-slate-500 font-bold">{l.date}</span>
                        </div>
                        
                        {isStudentAbsent ? (
                          <div className="p-2 bg-red-50 dark:bg-red-950/30 text-red-600 dark:text-red-400 rounded-xl border border-red-200 dark:border-red-900/40 text-center font-bold text-[11px]">
                            {_t('❌ غائب عن الحصة (لم تسجل درجات أو واجبات)', '❌ Absent from lesson (No grades recorded)', '❌ Fehlend')}
                          </div>
                        ) : (
                        <div className="grid grid-cols-2 gap-2 text-[11px] font-bold">
                          {hwDone !== undefined && (
                            <div className="flex items-center justify-between p-2 bg-white dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-800">
                              <span className="text-slate-400">{_t('الواجب السابق:', 'Previous Homework:', 'Hausaufgabe:')}</span>
                              <span className={hwDone === 'yes' ? 'text-emerald-600' : 'text-red-500'}>
                                {hwDone === 'yes' ? _t('تم الحل 👍', 'Done 👍', 'Erledigt 👍') : _t('لم يحل 👎', 'Not Done 👎', 'Nicht erledigt 👎')}
                              </span>
                            </div>
                          )}

                          {dictationGrade !== undefined && (
                            <div className="flex items-center justify-between p-2 bg-white dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-800">
                              <span className="text-slate-400">{_t('درجة الإملاء:', 'Dictation:', 'Diktat:')}</span>
                              <span className={`font-mono ${dictationGrade === -1 ? 'text-amber-600 dark:text-amber-400 text-[10px] font-bold' : 'text-primary'}`}>
                                {dictationGrade === -1 ? _t('مكانش فيه', 'None', 'Keine') : `${dictationGrade} / 10`}
                              </span>
                            </div>
                          )}

                          {examGrade !== undefined && (
                            <div className="flex items-center justify-between p-2 bg-white dark:bg-slate-900 rounded-xl border border-slate-100 dark:border-slate-800">
                              <span className="text-slate-400">{_t('درجة الامتحان:', 'Exam Grade:', 'Prüfungsnote:')}</span>
                              <span className={`font-mono ${examGrade === -1 ? 'text-amber-600 dark:text-amber-400 text-[10px] font-bold' : 'text-primary'}`}>
                                {examGrade === -1 ? _t('مكانش فيه', 'None', 'Keine') : `${examGrade} / 10`}
                              </span>
                            </div>
                          )}
                        </div>
                        )}

                        {remark && (
                          <p className="text-[11px] text-slate-600 dark:text-slate-300 italic pt-1">
                            <span className="font-extrabold block text-[10px] text-slate-400 uppercase tracking-widest not-italic mb-0.5">{_t('ملاحظات الحصة', 'Session Notes', 'Notizen')}</span>
                            &ldquo;{remark}&rdquo;
                          </p>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {/* PAYMENTS TAB */}
            {activeTab === 'payments' && (
              <div className="space-y-2">
                <h3 className="text-[10px] font-black uppercase text-slate-400 tracking-wider">Zahlungshistorie (Payment History)</h3>
                {studentPayments.length === 0 ? (
                  <p className="text-xs text-text-muted/70 italic text-center py-4">Keine Zahlungsunterlagen vorhanden.</p>
                ) : (
                  studentPayments.map((p) => (
                    <div key={p.id} className="p-3 bg-slate-50/50 dark:bg-slate-800/30 rounded-xl border border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
                      <div>
                        <p className="font-extrabold text-slate-800 dark:text-white">{p.groupName}</p>
                        <p className="text-[10px] text-slate-400 dark:text-slate-500 font-bold">Fällig am: {p.dueDate}</p>
                      </div>
                      <span className={`font-mono font-black text-xs px-2 py-1 rounded-lg ${studentProfilePaymentDisplay(p).isPaid ? 'bg-emerald-50 text-emerald-600' : 'bg-red-50 text-red-600'}`}>
                        {/* Review20 money P4: paid shows what was collected,
                            open shows the net still owed — never gross. */}
                        {studentProfilePaymentDisplay(p).amount} {profile.currency} ({String(p.status || '').trim().toUpperCase()})
                      </span>
                    </div>
                  ))
                )}
              </div>
            )}

            {/* FILES & DOCUMENTS TAB */}
            {activeTab === 'files' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h3 className="text-[10px] font-black uppercase text-slate-400 tracking-wider">Dokumente</h3>
                  
                  {/* Category selector */}
                  <select
                    value={selectedCategory}
                    onChange={(e) => setSelectedCategory(e.target.value as 'homework' | 'exam' | 'doc')}
                    className="min-h-[44px] px-2 py-1 bg-surface-hover border border-surface-border rounded-lg text-[11px] font-bold"
                  >
                    <option value="homework">Homework File</option>
                    <option value="exam">Exam File</option>
                    <option value="doc">Student Doc</option>
                  </select>
                </div>

                {/* Upload Input */}
                <label className="border-2 border-dashed border-primary-border dark:border-primary-border/40 hover:border-primary bg-primary-soft dark:bg-primary-soft/10 rounded-2xl p-5 flex flex-col items-center justify-center text-center cursor-pointer transition-colors">
                  <Upload className="w-7 h-7 text-primary mb-1.5 animate-bounce" />
                  <span className="text-xs font-black text-slate-800 dark:text-slate-200">
                    Klicken zum Hochladen (Upload PDF / Document)
                  </span>
                  <span className="text-[10px] text-slate-400 mt-0.5">PDF, Word, PNG oder Exam Dokumente</span>
                  <input type="file" onChange={handleFileUpload} className="hidden" />
                </label>

                {/* Uploaded Files List */}
                <div className="space-y-2">
                  {(currentStudent.documents || []).length === 0 ? (
                    <p className="text-xs text-text-muted/70 text-center py-4 italic">
                      Keine Dokumente hochgeladen.
                    </p>
                  ) : (
                    (currentStudent.documents || []).map((doc) => (
                      <div
                        key={doc.id}
                        className="p-3 bg-slate-50/50 dark:bg-slate-800/30 rounded-xl border border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs"
                      >
                        <div className="flex items-center gap-2.5">
                          <div className="p-2 bg-primary-soft dark:bg-primary-soft text-primary rounded-xl">
                            <FileText className="w-4 h-4" />
                          </div>
                          <div>
                            <p className="font-extrabold text-slate-800 dark:text-white line-clamp-1">{doc.fileName}</p>
                            <p className="text-[10px] text-slate-400 dark:text-slate-500 font-semibold">
                              {doc.fileSize} • {doc.uploadedAt} • <span className="uppercase font-bold text-primary">{doc.category}</span>
                            </p>
                          </div>
                        </div>

                        <div className="flex items-center gap-1">
                          <a
                            href={doc.url}
                            download={doc.fileName}
                            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-1.5 hover:bg-slate-200 dark:hover:bg-slate-700 rounded-lg transition-colors text-primary"
                            title="Herunterladen"
                          >
                            <Download className="w-4 h-4" />
                          </a>
                          <button
                            onClick={() => deleteStudentDocument(student.id, doc.id)}
                            className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-1.5 hover:bg-red-100 text-red-600 rounded-lg transition-colors cursor-pointer"
                            title="Löschen"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* CERTIFICATES TAB */}
            {activeTab === 'certificates' && (
              <div className="space-y-4">
                {/* Header with quick action */}
                <div className="flex items-center justify-between p-3.5 bg-amber-500/10 dark:bg-amber-500/10 border border-amber-500/20 rounded-2xl">
                  <div className="flex items-center gap-2.5">
                    <Award className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0" />
                    <div>
                      <h4 className="font-black text-xs text-text-main">
                        {_t('سجل شهادات وتكريم الطالب', 'Student Certificates & Honors', 'Zertifikate & Ehrungen')}
                      </h4>
                      <p className="text-[10px] text-text-muted">
                        {studentCertificates.length} {_t('شهادات تم إصدارها', 'certificates issued', 'Zertifikate ausgestellt')}
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setIsIssueCertModalOpen(true)}
                    className="min-h-[44px] px-3 py-1.5 bg-amber-500 hover:bg-amber-600 text-white rounded-xl font-black text-xs flex items-center gap-1 shadow-xs transition-all cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>{_t('شهادة بضغطة واحدة', 'One-tap certificate', 'Zertifikat mit einem Klick')}</span>
                  </button>
                </div>

                {/* Latin Name on Certificate Setting */}
                <div className="p-3 bg-slate-50 dark:bg-slate-800/40 border border-slate-100 dark:border-slate-800 rounded-xl space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-black text-slate-700 dark:text-slate-300">
                      {_t('الاسم بالإنجليزية / اللاتينية للشهادات:', 'Name on Certificate (Latin):', 'Name auf dem Zertifikat (Latein):')}
                    </label>
                    {latinSavedToast && (
                      <span className="text-[10px] font-bold text-emerald-500 flex items-center gap-1">
                        <Check className="w-3 h-3" /> {latinSavedToast}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      dir="ltr"
                      value={latinNameInput}
                      onChange={e => setLatinNameInput(e.target.value)}
                      placeholder="e.g. Ahmed Ali"
                      className="min-h-[44px] flex-1 px-3 py-1.5 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-bold text-slate-800 dark:text-white focus:outline-none focus:ring-1 focus:ring-primary"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        if (!latinNameInput.trim()) { inAppToast(_t('الاسم بالإنجليزية لا يمكن أن يكون فارغاً', 'English name cannot be empty', 'Englischer Name darf nicht leer sein')); return; }
                        updateStudentCertificateName(student.id, latinNameInput.trim());
                        showLatinSavedToast(_t('تم الحفظ', 'Saved', 'Gespeichert'), 2000);
                      }}
                      className="min-h-[44px] px-3 py-1.5 bg-primary text-white text-xs font-bold rounded-xl hover:bg-primary-hover transition-colors cursor-pointer"
                    >
                      {_t('حفظ', 'Save', 'Speichern')}
                    </button>
                  </div>
                </div>

                {/* Certificates List */}
                <div className="space-y-2">
                  {studentCertificates.length === 0 ? (
                    <div className="p-6 text-center bg-slate-50/50 dark:bg-slate-800/30 rounded-2xl border border-slate-100 dark:border-slate-800 space-y-2">
                      <Award className="w-8 h-8 text-slate-300 dark:text-slate-600 mx-auto" />
                      <p className="text-xs font-bold text-slate-600 dark:text-slate-400">
                        {_t('لم يتم إصدار شهادات لهذا الطالب حتى الآن', 'No certificates issued for this student yet', 'Noch keine Zertifikate ausgestellt')}
                      </p>
                      <button
                        type="button"
                        onClick={() => setIsIssueCertModalOpen(true)}
                        className="text-xs font-black text-primary hover:underline cursor-pointer"
                      >
                        {_t('انقر هنا لإصدار أول شهادة تقدير 🏆', 'Click here to issue first certificate 🏆', 'Erstes Zertifikat jetzt ausstellen 🏆')}
                      </button>
                    </div>
                  ) : (
                    studentCertificates.map(cert => (
                      <div
                        key={cert.id}
                        className="p-3 bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-xl flex items-center justify-between gap-2 shadow-2xs hover:border-slate-200 transition-all"
                      >
                        <div
                          onClick={() => setPreviewCert(cert)}
                          className="min-w-0 cursor-pointer flex-1"
                        >
                          <div className="flex items-center gap-1.5">
                            <span className="font-black text-xs text-slate-800 dark:text-white truncate">
                              {cert.courseOrLevelTitle}
                            </span>
                            <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-primary/10 text-primary">
                              {cert.language}
                            </span>
                          </div>
                          <span className="block text-[10px] text-slate-400 dark:text-slate-500 mt-0.5">
                            {cert.issueDate} • {cert.instructorName}
                          </span>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => setPreviewCert(cert)}
                            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-slate-400 hover:text-primary transition-colors cursor-pointer"
                            title="View"
                          >
                            <Eye className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => void runCertExport(`${cert.id}:pdf`, async () => (await import('../utils/certificateExportUtils')).downloadCertificatePDF(cert))}
                            disabled={certExportBusy} aria-busy={certExportBusyKey === `${cert.id}:pdf`}
                            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-slate-400 hover:text-primary transition-colors cursor-pointer disabled:opacity-50"
                            title="Download PDF"
                          >
                            {certExportBusyKey === `${cert.id}:pdf` ? <Loader2 className="w-4 h-4 animate-spin" /> : <Download className="w-4 h-4" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => void runCertExport(`${cert.id}:whatsapp`, async () => (await import('../utils/certificateExportUtils')).shareCertificateWhatsApp(cert, currentStudent.parentPhone || currentStudent.studentPhone))}
                            disabled={certExportBusy} aria-busy={certExportBusyKey === `${cert.id}:whatsapp`}
                            className="min-w-[44px] min-h-[44px] inline-flex items-center justify-center text-slate-400 hover:text-emerald-500 transition-colors cursor-pointer disabled:opacity-50"
                            title="Share WhatsApp"
                          >
                            {certExportBusyKey === `${cert.id}:whatsapp` ? <Loader2 className="w-4 h-4 animate-spin" /> : <Share2 className="w-4 h-4" />}
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            )}

            {/* RECORDINGS TAB */}
            {activeTab === 'recordings' && (
              <div className="space-y-4">
                {/* Header with Grain Quick Access */}
                <div className="flex items-center justify-between p-3.5 bg-primary-soft/40 border border-primary-border/40 rounded-2xl">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <Video className="w-5 h-5 text-primary shrink-0" />
                    <div className="min-w-0">
                      <h4 className="font-black text-xs text-text-main truncate">
                        {_t('تسجيلات حصص الطالب', 'Student Lesson Recordings', 'Schüler-Aufnahmen')}
                      </h4>
                      <p className="text-[10px] text-text-muted truncate">
                        {studentRecordings.length} {_t('تسجيلات متاحة لمشاهدتها ومشاركتها', 'recordings available', 'Aufnahmen verfügbar')}
                      </p>
                    </div>
                  </div>

                  <a
                    href="https://grain.com/app/meetings"
                    target="_blank"
                    rel="noreferrer"
                    className="min-h-[44px] px-3 py-1.5 bg-primary hover:bg-primary-hover text-white rounded-xl font-black text-xs flex items-center gap-1.5 shadow-xs transition-all cursor-pointer shrink-0"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open Grain</span>
                  </a>
                </div>

                {/* Recordings List */}
                <div className="space-y-2.5">
                  {studentRecordings.length === 0 ? (
                    <div className="p-8 text-center bg-slate-50 dark:bg-slate-800/20 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800">
                      <Video className="w-10 h-10 mx-auto text-slate-300 dark:text-slate-600 mb-2" />
                      <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
                        {_t('لا توجد تسجيلات محفوظة لحصص هذا الطالب حتى الآن', 'No recordings saved for this student yet', 'Noch keine Aufnahmen vorhanden')}
                      </p>
                      <p className="text-[10px] text-slate-400 mt-1">
                        {_t('عند تسجيل تقرير الحصة وإضافة رابط Grain أو غيره، ستظهر هنا تلقائياً', 'Recordings added to lesson reports will appear here automatically', 'Werden automatisch aus den Berichten geladen')}
                      </p>
                    </div>
                  ) : (
                    studentRecordings.map((lesson) => {
                      const r1 = text26(lesson.recordingLink) || text26(lesson.report?.recordingLink);
                      const r2 = text26(lesson.recordingLink2) || text26(lesson.report?.recordingLink2);
                      const attStatus = lesson.report?.studentAttendance?.[student.id] || (lesson.studentId === student.id ? lesson.report?.attendanceStatus : undefined);

                      return (
                        <div
                          key={lesson.id}
                          className="p-3.5 bg-white dark:bg-slate-900 border border-slate-100 dark:border-slate-800 rounded-2xl shadow-3xs hover:border-primary/40 transition-all space-y-2.5"
                        >
                          {/* Top: Session Badge, Title, Date & Time */}
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2 min-w-0">
                              <span className="px-2 py-0.5 bg-primary/10 text-primary font-black text-[10px] rounded-md shrink-0 font-mono">
                                {lesson.sessionNumber ? `${_t('حصة', 'Session', 'Lektion')} ${lesson.sessionNumber}` : `${lesson.date}`}
                              </span>
                              <span className="text-xs font-black text-slate-800 dark:text-white truncate">
                                {lesson.title || lesson.groupName}
                              </span>
                            </div>

                            <div className="flex items-center gap-1.5 shrink-0">
                              {attStatus && (
                                <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-md ${
                                  attStatus === 'present' 
                                    ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-600 dark:text-emerald-400' 
                                    : attStatus === 'late'
                                    ? 'bg-amber-50 dark:bg-amber-950/40 text-amber-600 dark:text-amber-400'
                                    : 'bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400'
                                }`}>
                                  {attStatus === 'present' ? _t('حاضر', 'Present', 'Anwesend') : attStatus === 'late' ? _t('متأخر', 'Late', 'Verspätet') : _t('غائب', 'Absent', 'Abwesend')}
                                </span>
                              )}
                              <span className="text-[10px] text-slate-400 font-bold font-mono">
                                {lesson.date}{lesson.time ? ` • ${lesson.time}` : ''}
                              </span>
                            </div>
                          </div>

                          {/* Grain Verified Metadata Badge & Duration */}
                          {(lesson.grainMeta?.recordingTitle || lesson.grainMeta?.durationMinutes) && (
                            <div className="flex items-center gap-2 text-[10px] text-purple-700 dark:text-purple-300 bg-purple-50/60 dark:bg-purple-950/30 px-2.5 py-1 rounded-lg border border-purple-100 dark:border-purple-900/40">
                              <Video className="w-3 h-3 shrink-0 text-purple-600" />
                              <span className="font-bold truncate">
                                {lesson.grainMeta?.recordingTitle || _t('تسجيل Grain مرتبط', 'Linked Grain Recording', 'Verknüpfte Grain-Aufnahme')}
                              </span>
                              {lesson.grainMeta?.durationMinutes ? (
                                <span className="font-mono text-[10px] text-purple-600 dark:text-purple-400 shrink-0">
                                  • {lesson.grainMeta.durationMinutes} min
                                </span>
                              ) : null}
                            </div>
                          )}

                          {/* Homework / Topic summary */}
                          {(lesson.report?.homeworkTitle || lesson.whatWasTaught) && (
                            <p className="text-[11px] text-slate-600 dark:text-slate-300 font-medium line-clamp-1">
                              <span className="font-bold text-slate-800 dark:text-white">{_t('موضوع الحصة: ', 'Topic: ', 'Thema: ')}</span>
                              {lesson.report?.homeworkTitle || lesson.whatWasTaught}
                            </p>
                          )}

                          {/* Teacher-approved Grain summary (only shown if approved by teacher, never raw transcript) */}
                          {(lesson.grainMeta?.approvedSummary || lesson.report?.grainMeta?.approvedSummary) && (
                            <p className="text-[11px] text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-800/50 px-2.5 py-1.5 rounded-lg border border-slate-100 dark:border-slate-800">
                              <span className="font-bold text-slate-800 dark:text-white">
                                {_t('ملخص الحصة المعتمد: ', 'Approved Lesson Summary: ', 'Bestätigte Zusammenfassung: ')}
                              </span>
                              {lesson.grainMeta?.approvedSummary || lesson.report?.grainMeta?.approvedSummary}
                            </p>
                          )}

                          {/* Recording Links & Actions */}
                          <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100 dark:border-slate-800/80">
                            {r1 && (
                              <div className="inline-flex items-center gap-1 bg-violet-50 dark:bg-violet-950/30 border border-violet-200 dark:border-violet-900/50 rounded-xl p-1">
                                <a
                                  href={r1}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="min-h-[44px] px-2.5 py-1 bg-violet-600 hover:bg-violet-700 text-white font-black text-xs rounded-lg transition-all flex items-center gap-1 shadow-2xs"
                                >
                                  <Play className="w-3 h-3 fill-white" />
                                  <span>{r2 ? _t('مشاهدة الجزء 1', 'Watch Part 1', 'Teil 1 ansehen') : _t('مشاهدة التسجيل', 'Watch Recording', 'Aufnahme ansehen')}</span>
                                </a>
                                <button
                                  type="button"
                                  onClick={() => handleCopyStudentRecLink(lesson.id, r1)}
                                  className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-1.5 hover:bg-violet-200 dark:hover:bg-violet-900/50 text-violet-700 dark:text-violet-300 rounded-lg cursor-pointer transition-colors"
                                  title={_t('نسخ رابط التسجيل', 'Copy Link', 'Link kopieren')}
                                >
                                  {copiedRecId === `${lesson.id}_${r1}` ? (
                                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              </div>
                            )}

                            {r2 && (
                              <div className="inline-flex items-center gap-1 bg-fuchsia-50 dark:bg-fuchsia-950/30 border border-fuchsia-200 dark:border-fuchsia-900/50 rounded-xl p-1">
                                <a
                                  href={r2}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="min-h-[44px] px-2.5 py-1 bg-fuchsia-600 hover:bg-fuchsia-700 text-white font-black text-xs rounded-lg transition-all flex items-center gap-1 shadow-2xs"
                                >
                                  <Play className="w-3 h-3 fill-white" />
                                  <span>{_t('مشاهدة الجزء 2', 'Watch Part 2', 'Teil 2 ansehen')}</span>
                                </a>
                                <button
                                  type="button"
                                  onClick={() => handleCopyStudentRecLink(lesson.id, r2)}
                                  className="min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-1.5 hover:bg-fuchsia-200 dark:hover:bg-fuchsia-900/50 text-fuchsia-700 dark:text-fuchsia-300 rounded-lg cursor-pointer transition-colors"
                                  title={_t('نسخ رابط الجزء 2', 'Copy Part 2 Link', 'Link kopieren')}
                                >
                                  {copiedRecId === `${lesson.id}_${r2}` ? (
                                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                                  ) : (
                                    <Copy className="w-3.5 h-3.5" />
                                  )}
                                </button>
                              </div>
                            )}

                            {/* Direct WhatsApp Share to student / parent */}
                            <button
                              type="button"
                              onClick={() => handleShareStudentRecWhatsApp(lesson)}
                              className="min-h-[44px] px-3 py-1 bg-primary hover:bg-primary-hover text-white font-bold text-xs rounded-xl transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs ml-auto"
                              title={_t('إرسال التسجيل عبر واتساب', 'Send via WhatsApp', 'Per WhatsApp senden')}
                            >
                              <Send className="w-3.5 h-3.5" />
                              <span>{_t('إرسال لواتساب الطالب', 'Share WhatsApp', 'Per WhatsApp')}</span>
                            </button>
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            )}

            {/* EDIT STUDENT DATA TAB */}
            {activeTab === 'edit' && (
              <form onSubmit={handleSaveStudent} className="space-y-3.5 pt-1">
                {/* Change Tracker Summary Banner */}
                <div className={`p-3 rounded-2xl border transition-all flex items-center justify-between gap-2 shadow-2xs ${
                  modifiedFieldsCount > 0 
                    ? 'bg-amber-500/10 dark:bg-amber-950/40 border-amber-500/30' 
                    : 'bg-surface-hover border-surface-border'
                }`}>
                  <div className="flex items-center gap-2 min-w-0">
                    <div className={`p-1.5 rounded-xl shrink-0 ${
                      modifiedFieldsCount > 0 
                        ? 'bg-amber-500 text-white shadow-2xs' 
                        : 'bg-surface border border-surface-border text-text-muted'
                    }`}>
                      <RefreshCw className={`w-4 h-4 ${modifiedFieldsCount > 0 ? 'animate-spin-slow' : ''}`} />
                    </div>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <h4 className="text-xs font-black text-text-main truncate">
                          {modifiedFieldsCount > 0 
                            ? _t(`تم تعديل ${modifiedFieldsCount} من الحقول`, `${modifiedFieldsCount} fields modified`, `${modifiedFieldsCount} Felder geändert`)
                            : _t('لم يتم إدخال أي تعديلات حتى الآن', 'No field modifications yet', 'Keine Änderungen bisher')}
                        </h4>
                        {modifiedFieldsCount > 0 ? (
                          <span className="text-[10px] font-black px-2 py-0.5 rounded-full bg-amber-500 text-white animate-pulse">
                            {_t('مُعدَّل', 'Modified', 'Geändert')}
                          </span>
                        ) : (
                          <span className="text-[10px] font-bold px-2 py-0.5 rounded-full bg-surface border border-surface-border text-text-muted">
                            {_t('غير مُعدَّل', 'Untouched', 'Unverändert')}
                          </span>
                        )}
                      </div>
                      <p className="text-[10px] text-text-muted truncate mt-0.5">
                        {modifiedFieldsCount > 0
                          ? _t('تم تعليق الحقول المعدلة بشارة صفراء، يمكنك التراجع عن أي حقل على حدة', 'Modified fields are tagged in amber. Revert individually or all at once.', 'Geänderte Felder sind hervorgehoben.')
                          : _t('عدِّل أي حقل لتمييزه ومتابعة ما قمت بتغييره قبل الحفظ', 'Change any field to track modified vs unchanged data.', 'Ändern Sie ein Feld zur Verfolgung.')}
                      </p>
                    </div>
                  </div>

                  {modifiedFieldsCount > 0 && (
                    <button
                      type="button"
                      onClick={handleResetAllEdits}
                      className="min-h-[44px] px-2.5 py-1.5 bg-surface hover:bg-surface-hover text-rose-600 dark:text-rose-400 border border-surface-border hover:border-rose-300 rounded-xl text-xs font-extrabold transition-all cursor-pointer shrink-0 flex items-center gap-1 shadow-2xs"
                      title={_t('استعادة القيمة الأصلية لكافة الحقول', 'Revert all fields to initial state', 'Alle zurücksetzen')}
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">{_t('تراجع عن الكل', 'Revert All', 'Alle zurücksetzen')}</span>
                    </button>
                  )}
                </div>

                {/* Student Name & English Name */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">

                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-black text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                        <span>{_t('اسم الطالب (Student Name) *', 'Student Name *', 'Schüler Name *')}</span>
                        {isNameDiff ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                            <span>✏️ {_t('مُعدَّل', 'Modified', 'Geändert')}</span>
                            <button type="button" onClick={() => setEditName(currentStudent.name)} className="ms-1 text-rose-600 dark:text-rose-400 hover:underline cursor-pointer" title={_t('تراجع', 'Revert', 'Zurück')}>↺</button>
                          </span>
                        ) : (
                          <span className="text-[10px] font-medium text-text-muted/60">✓ {_t('غير مُعدَّل', 'Original', 'Original')}</span>
                        )}
                      </label>
                      {editName.trim() && (
                        <button
                          type="button"
                          onClick={() => {
                            const formatted = ensureTwoPartName(editName);
                            setEditName(formatted);
                            if (!editCertificateName.trim() || editCertificateName === transliterateArabicNameToEnglish(editName)) {
                              setEditCertificateName(transliterateArabicNameToEnglish(formatted));
                            }
                          }}
                          className="min-h-[44px] text-[10px] font-bold text-primary hover:underline flex items-center gap-1 cursor-pointer"
                        >
                          <Sparkles className="w-3 h-3 text-primary" />
                          <span>{_t('ضبط كاسم ثنائي', '2-Part Name', '2-Teiliger Name')}</span>
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      required
                      value={editName}
                      onChange={(e) => setEditName(e.target.value)}
                      className={`min-h-[44px] w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-primary text-slate-800 dark:text-white transition-all ${
                        isNameDiff ? 'ring-2 ring-amber-500/40 border-amber-500/60 bg-amber-500/5 dark:bg-amber-950/20' : 'border-slate-100 dark:border-slate-800'
                      }`}
                    />
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-black text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                        <span>{_t('الاسم بالإنجليزية للشهادات', 'English Name for Certificates', 'Englischer Name für Zertifikate')}</span>
                        {isCertificateNameDiff ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                            <span>✏️ {_t('مُعدَّل', 'Modified', 'Geändert')}</span>
                            <button type="button" onClick={() => setEditCertificateName(currentStudent.certificateName || '')} className="ms-1 text-rose-600 dark:text-rose-400 hover:underline cursor-pointer" title={_t('تراجع', 'Revert', 'Zurück')}>↺</button>
                          </span>
                        ) : (
                          <span className="text-[10px] font-medium text-text-muted/60">✓ {_t('غير مُعدَّل', 'Original', 'Original')}</span>
                        )}
                      </label>
                      {editCertificateName.trim() && (
                        <button
                          type="button"
                          onClick={() => setEditCertificateName(ensureTwoPartName(editCertificateName))}
                          className="min-h-[44px] text-[10px] font-bold text-primary hover:underline flex items-center gap-1 cursor-pointer"
                        >
                          <Sparkles className="w-3 h-3 text-primary" />
                          <span>{_t('ضبط كاسم ثنائي', '2-Part Name', '2-Teiliger Name')}</span>
                        </button>
                      )}
                    </div>
                    <input
                      type="text"
                      value={editCertificateName}
                      onChange={(e) => setEditCertificateName(e.target.value)}
                      placeholder="e.g. Ahmed Ali"
                      className={`min-h-[44px] w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-primary text-slate-800 dark:text-white font-mono tracking-wide transition-all ${
                        isCertificateNameDiff ? 'ring-2 ring-amber-500/40 border-amber-500/60 bg-amber-500/5 dark:bg-amber-950/20' : 'border-slate-100 dark:border-slate-800'
                      }`}
                    />
                  </div>
                </div>

                {/* Gender Toggle */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-black text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                      <span>{_t('جنس الطالب (Gender)', 'Gender', 'Geschlecht')}</span>
                      {isGenderDiff ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                          <span>✏️ {_t('مُعدَّل', 'Modified', 'Geändert')}</span>
                          <button type="button" onClick={() => setEditGender(initialGender)} className="ms-1 text-rose-600 dark:text-rose-400 hover:underline cursor-pointer" title={_t('تراجع', 'Revert', 'Zurück')}>↺</button>
                        </span>
                      ) : (
                        <span className="text-[10px] font-medium text-text-muted/60">✓ {_t('غير مُعدَّل', 'Original', 'Original')}</span>
                      )}
                    </label>
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setEditGender('male')}
                      className={`min-h-[44px] py-2 px-3 rounded-xl text-xs font-black border transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                        editGender === 'male'
                          ? 'bg-primary text-white border-primary shadow-xs'
                          : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <span>👦</span>
                      <span>{_t('ولد (طالب)', 'Boy', 'Junge')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditGender('female')}
                      className={`min-h-[44px] py-2 px-3 rounded-xl text-xs font-black border transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                        editGender === 'female'
                          ? 'bg-rose-600 text-white border-rose-500 shadow-xs'
                          : 'bg-slate-50 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <span>👧</span>
                      <span>{_t('بنت (طالبة)', 'Girl', 'Mädchen')}</span>
                    </button>
                  </div>
                </div>

                {/* Group & Grade */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-black text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                        <span>Zugewiesene Gruppe (Group)</span>
                        {isGroupDiff ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                            <span>✏️ {_t('مُعدَّل', 'Modified', 'Geändert')}</span>
                            <button type="button" onClick={() => setEditGroupId(currentStudent.groupId || '')} className="ms-1 text-rose-600 dark:text-rose-400 hover:underline cursor-pointer" title={_t('تراجع', 'Revert', 'Zurück')}>↺</button>
                          </span>
                        ) : (
                          <span className="text-[10px] font-medium text-text-muted/60">✓ {_t('غير مُعدَّل', 'Original', 'Original')}</span>
                        )}
                      </label>
                    </div>
                    <select
                      value={editGroupId}
                      onChange={(e) => { setEditGroupId(e.target.value); setEditExtraGroupIds(prev => normalizeExtraGroupIds(prev, e.target.value)); }}
                      className={`min-h-[44px] w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-primary text-slate-800 dark:text-white transition-all ${
                        isGroupDiff ? 'ring-2 ring-amber-500/40 border-amber-500/60 bg-amber-500/5 dark:bg-amber-950/20' : 'border-slate-100 dark:border-slate-800'
                      }`}
                    >
                      {/* FIX165-B: only selectable groups + explicit
                          no-group; current group stays visible (disabled)
                          if archived/deleted so the select never lies. */}
                      <option value="">{_t('بدون مجموعة', 'No group', 'Keine Gruppe')}</option>
                      {filterSelectableGroups(groups).map(g => (
                        <option key={g.id} value={g.id}>
                          {resolveGroupOptionLabel(g, _t('مجموعة بدون اسم', 'Unnamed group', 'Gruppe ohne Namen'))}
                        </option>
                      ))}
                      {editGroupId && !isSelectableGroup(groups.find(g => g.id === editGroupId)) && (
                        <option value={editGroupId} disabled>
                          {groups.find(g => g.id === editGroupId)
                            ? `${cleanSelectLabelName(groups.find(g => g.id === editGroupId)!.name) || _t('مجموعة بدون اسم', 'Unnamed group', 'Gruppe ohne Namen')} (${_t('مؤرشفة/محذوفة', 'archived/deleted', 'archiviert/gelöscht')})`
                            : _t('مجموعة غير موجودة', 'Missing group', 'Fehlende Gruppe')}
                        </option>
                      )}
                    </select>
                    {/* Two-groups (2026-12-22): additional groups the
                        student also attends — multi-select, primary
                        above stays the money/cycle group. */}
                    <div className="pt-1 space-y-1">
                      <span className="text-[11px] font-black text-slate-600 dark:text-slate-300">
                        {_t('مجموعات إضافية (يحضرها كمان)', 'Additional groups (also attends)', 'Zusatzgruppen')}
                        {isExtraGroupsDiff && <span className="ms-1 text-amber-600 dark:text-amber-400">✏️</span>}
                      </span>
                      <div className="max-h-36 overflow-y-auto rounded-xl border border-slate-100 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/60 p-1.5 space-y-0.5">
                        {filterSelectableGroups(groups).filter(g => trimId26(g.id) !== trimId26(editGroupId)).map(g => {
                          const checked = editExtraGroupIds.includes(g.id);
                          return (
                            <label key={g.id} className="flex items-center gap-2 min-h-[36px] px-2 rounded-lg text-xs font-semibold text-slate-700 dark:text-slate-200 cursor-pointer hover:bg-slate-100 dark:hover:bg-slate-700/60">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => setEditExtraGroupIds(prev => toggleExtraGroupId(prev, g.id, editGroupId))}
                                className="w-4 h-4 accent-primary cursor-pointer"
                              />
                              <span className="truncate">{resolveGroupOptionLabel(g, _t('مجموعة بدون اسم', 'Unnamed group', 'Gruppe ohne Namen'))}</span>
                            </label>
                          );
                        })}
                        {editExtraGroupIds.filter(id => !isSelectableGroup(groups.find(g => g.id === id))).map(id => (
                          <label key={id} className="flex items-center gap-2 min-h-[36px] px-2 rounded-lg text-xs font-semibold text-slate-400 cursor-pointer">
                            <input
                              type="checkbox"
                              checked
                              onChange={() => setEditExtraGroupIds(prev => toggleExtraGroupId(prev, id, editGroupId))}
                              className="w-4 h-4 accent-primary cursor-pointer"
                            />
                            <span className="truncate">{cleanSelectLabelName(groups.find(g => g.id === id)?.name || '') || _t('مجموعة غير موجودة', 'Missing group', 'Fehlende Gruppe')} ({_t('مؤرشفة/محذوفة', 'archived/deleted', 'archiviert/gelöscht')})</span>
                          </label>
                        ))}
                        {filterSelectableGroups(groups).filter(g => trimId26(g.id) !== trimId26(editGroupId)).length === 0 && editExtraGroupIds.length === 0 && (
                          <p className="px-2 py-1 text-[11px] text-text-muted">{_t('مفيش مجموعات تانية', 'No other groups', 'Keine weiteren Gruppen')}</p>
                        )}
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-black text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                        <span>{_t('المستوى / الصف الدراسي', 'Grade / Course Level', 'Klassenstufe / Niveau')}</span>
                        {isGradeDiff ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                            <span>✏️ {_t('مُعدَّل', 'Modified', 'Geändert')}</span>
                            <button type="button" onClick={() => setEditGrade(currentStudent.grade)} className="ms-1 text-rose-600 dark:text-rose-400 hover:underline cursor-pointer" title={_t('تراجع', 'Revert', 'Zurück')}>↺</button>
                          </span>
                        ) : (
                          <span className="text-[10px] font-medium text-text-muted/60">✓ {_t('غير مُعدَّل', 'Original', 'Original')}</span>
                        )}
                      </label>
                    </div>
                    <select
                      value={editGrade}
                      onChange={(e) => setEditGrade(e.target.value as GradeLevel)}
                      className={`min-h-[44px] w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-primary text-slate-800 dark:text-white transition-all ${
                        isGradeDiff ? 'ring-2 ring-amber-500/40 border-amber-500/60 bg-amber-500/5 dark:bg-amber-950/20' : 'border-slate-100 dark:border-slate-800'
                      }`}
                    >
                      <optgroup label={_t('مستويات الكورسات واللغات (Courses)', 'Course Levels (Language)', 'Sprachniveaus')}>
                        {COURSE_LEVELS.map(g => (
                          <option key={g} value={g}>
                            {g} - {_t(g === 'A1' ? 'A1 (مبتدئ أول)' : g === 'A2' ? 'A2 (مبتدئ متقدم)' : g === 'B1' ? 'B1 (متوسط أول)' : g === 'B2' ? 'B2 (متوسط متقدم)' : g === 'C1' ? 'C1 (متقدم)' : 'C2 (متقن)', g, g)}
                          </option>
                        ))}
                      </optgroup>
                      <optgroup label={_t('الصفوف المدرسية (School Grades)', 'School Grades', 'Schulklassen')}>
                        {SCHOOL_GRADES.map(g => (
                          <option key={g} value={g}>{g}</option>
                        ))}
                      </optgroup>
                    </select>
                  </div>
                </div>

                {/* Alternating Week Attendance Selector */}
                <div className={`space-y-1.5 p-3 rounded-xl border transition-all ${
                  isScheduleDiff ? 'bg-amber-500/5 dark:bg-amber-950/20 border-amber-500/40 ring-2 ring-amber-500/30' : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700'
                }`}>
                  <label className="text-xs font-black text-slate-700 dark:text-slate-300 flex items-center justify-between">
                    <span className="flex items-center gap-1.5">
                      <Repeat className="w-3.5 h-3.5 text-primary" />
                      {_t('نظام حضور الطالب (أسبوعي / أسبوع وآسبوع)', 'Attendance Recurrence (Weekly / Bi-weekly)', 'Teilnahme-Rhythmus')}
                    </span>
                    {isScheduleDiff ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                        <span>✏️ {_t('مُعدَّل', 'Modified', 'Geändert')}</span>
                        <button type="button" onClick={() => setEditScheduleRecurrence(currentStudent.scheduleRecurrence || 'weekly')} className="ms-1 text-rose-600 dark:text-rose-400 hover:underline cursor-pointer" title={_t('تراجع', 'Revert', 'Zurück')}>↺</button>
                      </span>
                    ) : (
                      <span className="text-[10px] text-slate-500 font-normal">
                        {_t('أسبوع آه وأسبوع لأ', 'Alternating weeks', 'Alle 2 Wochen')}
                      </span>
                    )}
                  </label>
                  <div className="grid grid-cols-3 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEditScheduleRecurrence('weekly')}
                      className={`min-h-[44px] py-2 px-1.5 rounded-lg text-xs font-bold border transition-all text-center cursor-pointer ${
                        editScheduleRecurrence === 'weekly'
                          ? 'bg-primary text-white border-primary shadow-xs'
                          : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <div>{_t('كل أسبوع', 'Every Week', 'Jede Woche')}</div>
                      <div className="text-[9px] opacity-80 font-normal">{_t('حضور أسبوعي', 'Weekly', 'Wöchentlich')}</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditScheduleRecurrence('biweekly_a')}
                      className={`min-h-[44px] py-2 px-1.5 rounded-lg text-xs font-bold border transition-all text-center cursor-pointer ${
                        editScheduleRecurrence === 'biweekly_a'
                          ? 'bg-sky-600 text-white border-sky-600 shadow-xs'
                          : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <div>🅰️ {_t('أسبوع (أ)', 'Week A', 'Woche A')}</div>
                      <div className="text-[9px] opacity-80 font-normal">{_t('هذا الأسبوع', 'This week', 'Diese Woche')}</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditScheduleRecurrence('biweekly_b')}
                      className={`min-h-[44px] py-2 px-1.5 rounded-lg text-xs font-bold border transition-all text-center cursor-pointer ${
                        editScheduleRecurrence === 'biweekly_b'
                          ? 'bg-purple-600 text-white border-purple-600 shadow-xs'
                          : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <div>🅱️ {_t('أسبوع (ب)', 'Week B', 'Woche B')}</div>
                      <div className="text-[9px] opacity-80 font-normal">{_t('الأسبوع القادم', 'Next week', 'Nächste Woche')}</div>
                    </button>
                  </div>
                  {editScheduleRecurrence === 'biweekly_a' && (
                    <p className="text-[10px] text-primary font-medium mt-1">
                      {_t('يحضر هذا الطالب في أسبوع (أ) فقط بالتناوب. متوافق مع جدول الحصص والمالية.', 'Attends on Week A only. Synced with schedule & finance.', 'Nimmt nur an Woche A teil.')}
                    </p>
                  )}
                  {editScheduleRecurrence === 'biweekly_b' && (
                    <p className="text-[10px] text-primary font-medium mt-1">
                      {_t('يحضر هذا الطالب في أسبوع (ب) فقط بالتناوب. متوافق مع جدول الحصص والمالية.', 'Attends on Week B only. Synced with schedule & finance.', 'Nimmt nur an Woche B teil.')}
                    </p>
                  )}
                </div>

                {/* Payment Due Timing — when this student's cycle/package fee is due */}
                <div className={`space-y-1.5 p-3 rounded-xl border transition-all ${
                  isPaymentDueTimingDiff ? 'bg-amber-500/5 dark:bg-amber-950/20 border-amber-500/40 ring-2 ring-amber-500/30' : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200 dark:border-slate-700'
                }`}>
                  <label className="text-xs font-black text-slate-700 dark:text-slate-300 flex items-center justify-between">
                    <span className="flex items-center gap-1.5">
                      <DollarSign className="w-3.5 h-3.5 text-primary" />
                      {_t('الدفع', 'Payment Due', 'Zahlung fällig')}
                    </span>
                    {isPaymentDueTimingDiff ? (
                      <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                        <span>✏️ {_t('مُعدَّل', 'Modified', 'Geändert')}</span>
                        <button type="button" onClick={() => setEditPaymentDueTiming(resolvePaymentDueTiming(currentStudent))} className="ms-1 text-rose-600 dark:text-rose-400 hover:underline cursor-pointer" title={_t('تراجع', 'Revert', 'Zurück')}>↺</button>
                      </span>
                    ) : (
                      <span className="text-[10px] text-slate-500 font-normal">
                        {_t('موعد استحقاق رسوم السايكل', 'Cycle fee due date', 'Fälligkeit der Paketgebühr')}
                      </span>
                    )}
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    <button
                      type="button"
                      onClick={() => setEditPaymentDueTiming('upfront')}
                      className={`min-h-[44px] py-2 px-1.5 rounded-lg text-xs font-bold border transition-all text-center cursor-pointer ${
                        editPaymentDueTiming === 'upfront'
                          ? 'bg-primary text-white border-primary shadow-xs'
                          : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <div>{_t('مقدماً مع بداية السايكل', 'Upfront at cycle start', 'Im Voraus')}</div>
                      <div className="text-[9px] opacity-80 font-normal">{_t('يستحق مع بداية السايكل', 'Due at cycle start', 'Fällig zu Beginn')}</div>
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditPaymentDueTiming('on_completion')}
                      className={`min-h-[44px] py-2 px-1.5 rounded-lg text-xs font-bold border transition-all text-center cursor-pointer ${
                        editPaymentDueTiming === 'on_completion'
                          ? 'bg-primary text-white border-primary shadow-xs'
                          : 'bg-white dark:bg-slate-800 text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white border-slate-200 dark:border-slate-700'
                      }`}
                    >
                      <div>{_t('مع اكتمال السايكل', 'On cycle completion', 'Nach Abschluss')}</div>
                      <div className="text-[9px] opacity-80 font-normal">{_t('يستحق بعد اكتمال السايكل', 'Due after cycle completes', 'Fällig nach Abschluss')}</div>
                    </button>
                  </div>
                </div>

                {/* Parent Name & Phone */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-black text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                        <span>Eltern Name (Parent Name)</span>
                        {isParentNameDiff ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                            <span>✏️ {_t('مُعدَّل', 'Modified', 'Geändert')}</span>
                            <button type="button" onClick={() => setEditParentName(currentStudent.parentName)} className="ms-1 text-rose-600 dark:text-rose-400 hover:underline cursor-pointer" title={_t('تراجع', 'Revert', 'Zurück')}>↺</button>
                          </span>
                        ) : (
                          <span className="text-[10px] font-medium text-text-muted/60">✓ {_t('غير مُعدَّل', 'Original', 'Original')}</span>
                        )}
                      </label>
                    </div>
                    <input
                      type="text"
                      value={editParentName}
                      onChange={(e) => setEditParentName(e.target.value)}
                      placeholder="Herr / Frau Ali"
                      className={`min-h-[44px] w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border rounded-xl text-xs font-semibold focus:outline-none focus:ring-2 focus:ring-primary text-slate-800 dark:text-white transition-all ${
                        isParentNameDiff ? 'ring-2 ring-amber-500/40 border-amber-500/60 bg-amber-500/5 dark:bg-amber-950/20' : 'border-slate-100 dark:border-slate-800'
                      }`}
                    />
                  </div>

                  <div className={`space-y-1.5 p-2.5 rounded-xl border transition-all ${
                    isParentPhoneDiff ? 'bg-amber-500/5 dark:bg-amber-950/20 border-amber-500/40 ring-2 ring-amber-500/30' : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200/60 dark:border-slate-800'
                  }`}>
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-black text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                        <span>{_t('هاتف / يوزر نيم ولي الأمر', 'Parent Phone / WhatsApp Username', 'Eltern Telefon / WhatsApp-User')}</span>
                        {isParentPhoneDiff ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                            <span>✏️ {_t('مُعدَّل', 'Modified', 'Geändert')}</span>
                            <button type="button" onClick={() => { setEditParentPhone(currentStudent.parentPhone); setEditParentContactType(initialParentContactType); }} className="ms-1 text-rose-600 dark:text-rose-400 hover:underline cursor-pointer" title={_t('تراجع', 'Revert', 'Zurück')}>↺</button>
                          </span>
                        ) : (
                          <span className="text-[10px] font-medium text-text-muted/60">✓ {_t('غير مُعدَّل', 'Original', 'Original')}</span>
                        )}
                      </label>
                      <div className="flex items-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-0.5 text-[10px] font-bold">
                        <button
                          type="button"
                          onClick={() => {
                            setEditParentContactType('phone');
                            if (editParentPhone.startsWith('@')) setEditParentPhone(editParentPhone.replace(/^@/, ''));
                          }}
                          className={`min-h-[44px] px-2 py-0.5 rounded-md flex items-center gap-1 transition-all cursor-pointer ${
                            editParentContactType === 'phone'
                              ? 'bg-primary text-white shadow-2xs'
                              : 'text-slate-500 hover:text-slate-700 dark:text-slate-400'
                          }`}
                        >
                          <Phone className="w-2.5 h-2.5" />
                          <span>{_t('هاتف', 'Phone', 'Tel')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditParentContactType('username');
                            if (editParentPhone && !editParentPhone.startsWith('@')) setEditParentPhone(`@${editParentPhone}`);
                          }}
                          className={`min-h-[44px] px-2 py-0.5 rounded-md flex items-center gap-1 transition-all cursor-pointer ${
                            editParentContactType === 'username'
                              ? 'bg-primary text-white shadow-2xs'
                              : 'text-slate-500 hover:text-slate-700 dark:text-slate-400'
                          }`}
                        >
                          <AtSign className="w-2.5 h-2.5" />
                          <span>{_t('يوزر نيم', 'Username', 'User')}</span>
                        </button>
                      </div>
                    </div>
                    <div className="relative">
                      <div className="absolute inset-y-0 start-0 ps-3 flex items-center pointer-events-none text-slate-400">
                        {editParentContactType === 'username' ? (
                          <AtSign className="w-3.5 h-3.5 text-primary" />
                        ) : (
                          <Phone className="w-3.5 h-3.5 text-primary" />
                        )}
                      </div>
                      <input
                        type="text"
                        inputMode={editParentContactType === 'phone' ? 'tel' : 'text'}
                        dir="ltr"
                        value={editParentPhone}
                        onChange={(e) => {
                          const val = e.target.value;
                          setEditParentPhone(val);
                          if (isPlausiblePhoneNumber(val)) {
                            setEditParentContactType('phone'); // Discovery A3: never leave a mobile in username mode
                          } else if (val.startsWith('@') || (val.length > 2 && /[a-zA-Z]/.test(val))) {
                            setEditParentContactType('username');
                          }
                        }}
                        placeholder={editParentContactType === 'username' ? '@username (e.g. @ahmed_ali)' : '+20 10...'}
                        className="min-h-[44px] w-full ps-9 pe-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono font-semibold focus:outline-none focus:ring-2 focus:ring-primary text-slate-800 dark:text-white"
                      />
                    </div>
                  </div>
                </div>

                {/* Student Phone & Status */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className={`space-y-1.5 p-2.5 rounded-xl border transition-all ${
                    isStudentPhoneDiff ? 'bg-amber-500/5 dark:bg-amber-950/20 border-amber-500/40 ring-2 ring-amber-500/30' : 'bg-slate-50 dark:bg-slate-800/60 border-slate-200/60 dark:border-slate-800'
                  }`}>
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-black text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                        <span>{_t('هاتف / يوزر نيم الطالب (اختياري)', 'Student Direct Phone / Username (Optional)', 'Schüler Telefon / User')}</span>
                        {isStudentPhoneDiff ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                            <span>✏️ {_t('مُعدَّل', 'Modified', 'Geändert')}</span>
                            <button type="button" onClick={() => { setEditStudentPhone(currentStudent.studentPhone); setEditStudentContactType(initialStudentContactType); }} className="ms-1 text-rose-600 dark:text-rose-400 hover:underline cursor-pointer" title={_t('تراجع', 'Revert', 'Zurück')}>↺</button>
                          </span>
                        ) : (
                          <span className="text-[10px] font-medium text-text-muted/60">✓ {_t('غير مُعدَّل', 'Original', 'Original')}</span>
                        )}
                      </label>
                      <div className="flex items-center bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-lg p-0.5 text-[10px] font-bold">
                        <button
                          type="button"
                          onClick={() => {
                            setEditStudentContactType('phone');
                            if (editStudentPhone.startsWith('@')) setEditStudentPhone(editStudentPhone.replace(/^@/, ''));
                          }}
                          className={`min-h-[44px] px-2 py-0.5 rounded-md flex items-center gap-1 transition-all cursor-pointer ${
                            editStudentContactType === 'phone'
                              ? 'bg-primary text-white shadow-2xs'
                              : 'text-slate-500 hover:text-slate-700 dark:text-slate-400'
                          }`}
                        >
                          <Phone className="w-2.5 h-2.5" />
                          <span>{_t('هاتف', 'Phone', 'Tel')}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditStudentContactType('username');
                            if (editStudentPhone && !editStudentPhone.startsWith('@')) setEditStudentPhone(`@${editStudentPhone}`);
                          }}
                          className={`min-h-[44px] px-2 py-0.5 rounded-md flex items-center gap-1 transition-all cursor-pointer ${
                            editStudentContactType === 'username'
                              ? 'bg-primary text-white shadow-2xs'
                              : 'text-slate-500 hover:text-slate-700 dark:text-slate-400'
                          }`}
                        >
                          <AtSign className="w-2.5 h-2.5" />
                          <span>{_t('يوزر نيم', 'Username', 'User')}</span>
                        </button>
                      </div>
                    </div>
                    <div className="relative">
                      <div className="absolute inset-y-0 start-0 ps-3 flex items-center pointer-events-none text-slate-400">
                        {editStudentContactType === 'username' ? (
                          <AtSign className="w-3.5 h-3.5 text-primary" />
                        ) : (
                          <Phone className="w-3.5 h-3.5 text-primary" />
                        )}
                      </div>
                      <input
                        type="text"
                        inputMode={editStudentContactType === 'phone' ? 'tel' : 'text'}
                        dir="ltr"
                        value={editStudentPhone}
                        onChange={(e) => {
                          const val = e.target.value;
                          setEditStudentPhone(val);
                          if (isPlausiblePhoneNumber(val)) {
                            setEditStudentContactType('phone'); // Discovery A3
                          } else if (val.startsWith('@') || (val.length > 2 && /[a-zA-Z]/.test(val))) {
                            setEditStudentContactType('username');
                          }
                        }}
                        placeholder={editStudentContactType === 'username' ? '@student_user' : '+20 11...'}
                        className="min-h-[44px] w-full ps-9 pe-3 py-2 bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-xl text-xs font-mono font-semibold focus:outline-none focus:ring-2 focus:ring-primary text-slate-800 dark:text-white"
                      />
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between">
                      <label className="text-xs font-black text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                        <span>Status (Student Status)</span>
                        {isStatusDiff ? (
                          <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                            <span>✏️ {_t('مُعدَّل', 'Modified', 'Geändert')}</span>
                            <button type="button" onClick={() => setEditStatus(initialEditStatus)} className="ms-1 text-rose-600 dark:text-rose-400 hover:underline cursor-pointer" title={_t('تراجع', 'Revert', 'Zurück')}>↺</button>
                          </span>
                        ) : (
                          <span className="text-[10px] font-medium text-text-muted/60">✓ {_t('غير مُعدَّل', 'Original', 'Original')}</span>
                        )}
                      </label>
                    </div>
                    <select
                      value={editStatus}
                      onChange={(e) => setEditStatus(e.target.value as 'active' | 'archived')}
                      className={`min-h-[44px] w-full px-3 py-2.5 bg-slate-50 dark:bg-slate-800 border rounded-xl text-xs font-bold focus:outline-none focus:ring-2 focus:ring-primary text-slate-800 dark:text-white transition-all ${
                        isStatusDiff ? 'ring-2 ring-amber-500/40 border-amber-500/60 bg-amber-500/5 dark:bg-amber-950/20' : 'border-slate-100 dark:border-slate-800'
                      }`}
                    >
                      <option value="active">🟢 Aktiv (Active Student)</option>
                      <option value="archived">⚪ Pausiert / Archiviert (Archived)</option>
                    </select>
                  </div>
                </div>

                {/* Notes */}
                <div className="space-y-1">
                  <div className="flex items-center justify-between">
                    <label className="text-xs font-black text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                      <span>Notizen (Teacher Notes)</span>
                      {isNotesDiff ? (
                        <span className="inline-flex items-center gap-1 text-[10px] font-extrabold px-1.5 py-0.2 rounded bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30">
                          <span>✏️ {_t('مُعدَّل', 'Modified', 'Geändert')}</span>
                          <button type="button" onClick={() => setEditNotes(currentStudent.notes || '')} className="ms-1 text-rose-600 dark:text-rose-400 hover:underline cursor-pointer" title={_t('تراجع', 'Revert', 'Zurück')}>↺</button>
                        </span>
                      ) : (
                        <span className="text-[10px] font-medium text-text-muted/60">✓ {_t('غير مُعدَّل', 'Original', 'Original')}</span>
                      )}
                    </label>
                  </div>
                  <textarea
                    rows={2}
                    value={editNotes}
                    onChange={(e) => setEditNotes(e.target.value)}
                    placeholder="Notizen zum Schüler, Lernstand..."
                    className={`min-h-[44px] w-full px-3.5 py-2.5 bg-slate-50 dark:bg-slate-800 border rounded-xl text-xs font-medium focus:outline-none focus:ring-2 focus:ring-primary text-slate-800 dark:text-white transition-all ${
                      isNotesDiff ? 'ring-2 ring-amber-500/40 border-amber-500/60 bg-amber-500/5 dark:bg-amber-950/20' : 'border-slate-100 dark:border-slate-800'
                    }`}
                  />
                </div>

                {saveSuccessToast && (
                  <div className="bg-primary text-white text-xs font-bold p-2.5 rounded-xl flex items-center justify-center gap-2 animate-scale-up">
                    <Check className="w-4 h-4" />
                    <span>{saveSuccessToast}</span>
                  </div>
                )}

                <button
                  type="submit"
                  className="min-h-[44px] w-full bg-primary hover:bg-primary-hover active:scale-[0.99] text-white font-black text-xs py-3 rounded-xl shadow-md transition-all cursor-pointer flex items-center justify-center gap-1.5"
                >
                  <Save className="w-4 h-4" />
                  <span>Änderungen Speichern (Save Changes)</span>
                </button>
              </form>
            )}
          </div>
        </div>

      </div>

      <DeleteConfirmModal
        isOpen={isConfirmingDelete}
        itemType="student"
        itemName={currentStudent.name}
        alreadyArchived={wasArchived}
        recordsSummary={{
          lessonsCount: studentLessons.length,
          paymentsCount: studentPayments.length,
          attendanceCount: studentLessons.filter(l => l.report?.attendanceStatus).length,
        }}
        onConfirmDelete={() => {
          deleteStudent(student.id);
          setIsConfirmingDelete(false);
          onClose();
        }}
        onConfirmArchive={() => {
          archiveStudent(student.id);
          setIsConfirmingDelete(false);
          onClose();
        }}
        onClose={() => setIsConfirmingDelete(false)}
      />

      {/* Certificate Modals */}
      {isIssueCertModalOpen && (
        <React.Suspense fallback={null}>
          <CreateCertificateModal
            initialStudentId={student.id}
            prefill={oneTapCertificatePrefill}
            onClose={() => setIsIssueCertModalOpen(false)}
          />
        </React.Suspense>
      )}

      {previewCert && (
        <React.Suspense fallback={null}>
          <CertificatePreviewModal
            certificate={previewCert}
            onClose={() => setPreviewCert(null)}
          />
        </React.Suspense>
      )}
    </DrillInPageShell>
  );
};
