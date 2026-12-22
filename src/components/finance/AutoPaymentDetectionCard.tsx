/**
 * Auto Payment Detection card — Phase 1 (2026-12-11, plan §4/§5/§6/§11).
 *
 * Lives at the top of Finance → Students. One manual scan button (last
 * 7 days, whitelisted InstaPay senders only), a manual-paste fallback
 * for web/testing, one confirmation card per detected transfer, an
 * "unknown transfers" state (no student suggested), and the learned
 * sender→student map manager (delete one / clear all).
 *
 * HARD RULE (plan §7): nothing here records a payment on its own. The
 * ONLY recording path is the teacher tapping «تأكيد الدفع» on a card,
 * which calls the existing manual `markCyclePaymentPaid`
 * (buildCyclePaymentId + calculateDuePaymentCycles) — the same path as
 * marking a cycle paid by hand. Amount 0 can never be confirmed.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { DrillInPageShell } from '../../shared/components/DrillInPageShell';
import {
  ScanSearch, Check, X, Trash2, AlertTriangle, ShieldCheck,
  Banknote, HelpCircle, BookOpen, Eraser, ChevronLeft,
} from 'lucide-react';
import type { FinanceAccount, Student } from '../../types';
import { freshShareBundleSize, type DuePaymentCycle } from '../../utils/paymentUtils';
import { normalizeDateToISO } from '../../utils/timeUtils';

import {
  capacitorSmsReader,
  clearAllSenderMappings,
  cycleHasLessonOnDay,
  deleteSenderMapping,
  familyStudentsFor,
  findCycleCoverage,
  ingestParsedTransfers,
  learnSenderMapping,
  localDetectionStore,
  markDetectedConfirmed,
  markDetectedDismissed,
  parsePastedSmsTextWithAi,
  recordTransferAllocation,
  suggestTransferAccountId,
  remainingTransferAllocations,
  confirmRemainderBlock,
  scanTransferMessages,
  splitAmountAcrossCycles,
  transferChannelLabel,
  type CycleCoverage,
  type DetectedTransfer,
  type DetectionStore,
  type SenderPaymentMapping,
} from '../../services/autoPaymentDetectionService';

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
 * Review18 #4: money from this transfer that was recorded vs still
 * unrecorded after a partial confirm (one cycle recorded, the next
 * failed). Dismissing then hid the card forever with no reminder that
 * part of the transfer was never recorded. Pure.
 */
export function partiallyRecordedRemaining(
  transfer: Pick<DetectedTransfer, 'amount' | 'recordedAllocations'>
): { recorded: number; remaining: number } {
  const recorded = Math.round(
    (transfer.recordedAllocations || []).reduce((sum, r) => sum + (money21(r.amount)), 0) * 100
  ) / 100;
  const remaining = Math.max(0, Math.round(((money21(transfer.amount)) - recorded) * 100) / 100);
  return { recorded, remaining };
}

/**
 * Review19 #3: cycles a confirm tap may record under the day filter.
 * The filter narrows what the teacher SEES — a selected cycle hidden
 * by it must never be confirmed unseen. No filter = the whole
 * selection. Pure.
 */
export function confirmableCyclesForDayFilter<T extends { id: string }>(
  selected: T[],
  visible: T[],
  day: string
): T[] {
  const seen = new Set<string>();
  const unique = (selected || []).filter((c) => {
    if (!c?.id) return Boolean(c);
    if (seen.has(c.id)) return false;
    seen.add(c.id);
    return true;
  });
  if (!day) return unique;
  const visibleIds = new Set((visible || []).map((c) => c.id));
  return unique.filter((c) => visibleIds.has(c.id));
}

export interface AutoPaymentDetectionCardProps {
  students: Student[];
  dueCycles: DuePaymentCycle[];
  markCyclePaymentPaid: (data: {
    studentId: string;
    studentName: string;
    groupId: string;
    groupName: string;
    amountDue: number;
    amountPaid: number;
    lessonDates: string[];
    lessonIds: string[];
    existingPaymentRecordId?: string;
    bundleSize?: number;
    notes?: string;
    accountId?: string;
    paidDate?: string;
  }) => Promise<{ ok: boolean; error?: unknown }>;
  /** Review17 #3: receiving-account picker options (live accounts). */
  financeAccounts?: FinanceAccount[];
  triggerToast: (message: string) => void;
  _t: (ar: string, en: string, de: string) => string;
  /** Injectable store (tests pass a memory store; default is device-local). */
  store?: DetectionStore;
}

export const AutoPaymentDetectionCard: React.FC<AutoPaymentDetectionCardProps> = ({
  students,
  dueCycles,
  financeAccounts,
  markCyclePaymentPaid,
  triggerToast,
  _t,
  store,
}) => {
  const activeStore = useMemo(() => store || localDetectionStore, [store]);
  const [detected, setDetected] = useState<DetectedTransfer[]>([]);
  const [mappings, setMappings] = useState<SenderPaymentMapping[]>([]);
  const [scanning, setScanning] = useState(false);
  const [scanNote, setScanNote] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [pasteOpen, setPasteOpen] = useState(false);
  const [showMappings, setShowMappings] = useState(false);
  const [clearArmed, setClearArmed] = useState(false);
  // Cards-to-pages: the tool lives on its own drill-in page; this
  // component stays mounted in Finance so scan results / unconfirmed
  // matches survive leaving and re-entering the page.
  const [pageOpen, setPageOpen] = useState(false);
  // Review18 #4: dismissing a partially-recorded transfer needs a
  // second, warned tap — the first only arms it.
  const [dismissArmedRef, setDismissArmedRef] = useState<string | null>(null);
  const [confirmingRef, setConfirmingRef] = useState<string | null>(null);
  // Team15: SYNCHRONOUS in-flight guard. The disabled button reads
  // React state, which updates async — two rapid taps both entered
  // handleConfirm before the re-render and recorded the transfer
  // twice. This ref flips in the same tick as the first tap.
  const recordingRef = useRef<Set<string>>(new Set());
  const [learningRef, setLearningRef] = useState<string | null>(null);
  // Per-card teacher choices (student + covered cycles), seeded from the suggestion.
  const [chosenStudent, setChosenStudent] = useState<Record<string, string>>({});
  const [chosenCycles, setChosenCycles] = useState<Record<string, string[]>>({});
  // Day filter per card (2026-12-11): the picker lists are crowded —
  // a YYYY-MM-DD narrows the student + cycle lists to that day's lessons.
  const [dayFilter, setDayFilter] = useState<Record<string, string>>({});
  // Review17 #3: receiving account per card (default: channel match).
  const [chosenAccount, setChosenAccount] = useState<Record<string, string>>({});
  // Review19 #7: only an active EGP account may receive a detected
  // (EGP) transfer — suspended/foreign-currency accounts are not even
  // offered, so the money can never land somewhere other than the
  // account the card shows.
  const liveAccounts = useMemo(
    () => (financeAccounts || []).filter((a) =>
      a && !isGone21(a) && isActive21(a.isActive)
      && String(a.currency || 'EGP').trim().toUpperCase() === 'EGP'),
    [financeAccounts]
  );
  const accountFor = (transfer: DetectedTransfer): string => {
    const chosen = chosenAccount[transfer.id];
    if (chosen && liveAccounts.some((a) => a.id === chosen)) return chosen;
    // Channel suggestion, else the first eligible account — either way
    // the select SHOWS it; there is no hidden "default" destination.
    return suggestTransferAccountId(transfer, liveAccounts) ?? liveAccounts[0]?.id ?? '';
  };

  const activeStudents = useMemo(
    () => (students || []).filter((s) => s && !isGone21(s) && !isArchived21(s)),
    [students]
  );

  const reload = useCallback(async () => {
    setDetected(await activeStore.loadDetected());
    setMappings(await activeStore.loadMappings());
  }, [activeStore]);

  useEffect(() => {
    void reload();
  }, [reload]);

  const pending = useMemo(
    () => detected.filter((d) => normTok21(d.status) === 'pending'),
    [detected]
  );
  const unknownCount = pending.filter((d) => normTok21(d.confidence) === 'unknown').length;

  const studentFor = (transfer: DetectedTransfer): string =>
    chosenStudent[transfer.id] ?? transfer.suggestedStudentId ?? '';

  /** Due cycles of the whole family (siblings share the parent phone). */
  const familyCyclesFor = (studentId: string): DuePaymentCycle[] => {
    if (!studentId) return [];
    const familyIds = new Set(familyStudentsFor(studentId, students).map((s) => s.id));
    return (dueCycles || []).filter((c) => c && familyIds.has(c.studentId));
  };

  /** What the transfer is suggested to cover (siblings / exact / overpay / partial / none). */
  const coverageFor = (transfer: DetectedTransfer): CycleCoverage => {
    const studentId = studentFor(transfer);
    if (!studentId) return { kind: 'none', cycles: [], total: 0, leftover: 0 };
    return findCycleCoverage(money21(transfer.amount), familyCyclesFor(studentId));
  };

  /** Cycles the teacher picked for this transfer (default: the suggested coverage). */
  const selectedCyclesFor = (transfer: DetectedTransfer): DuePaymentCycle[] => {
    const studentId = studentFor(transfer);
    if (!studentId) return [];
    const family = familyCyclesFor(studentId);
    const chosen = chosenCycles[transfer.id];
    if (chosen !== undefined) {
      return family.filter((c) => chosen.includes(c.id));
    }
    const suggested = transfer.matchedCycleIds?.length
      ? transfer.matchedCycleIds
      : transfer.matchedCycleId
        ? [transfer.matchedCycleId]
        : coverageFor(transfer).cycles.map((c) => c.id);
    return family.filter((c) => suggested.includes(c.id));
  };

  const selectedTotalFor = (transfer: DetectedTransfer): number =>
    selectedCyclesFor(transfer).reduce((sum, c) => sum + (money21(c.amountDue)), 0);

  const handleScan = async () => {
    setScanning(true);
    setScanNote('');
    try {
      const summary = await scanTransferMessages(
        capacitorSmsReader,
        activeStore,
        students,
        dueCycles
      );
      await reload();
      if (!summary.available) {
        // Web / no native SMS inbox — the paste fallback below is the path.
        setPasteOpen(true);
        setScanNote(_t(
          'لا توجد رسائل SMS على الويب — الصق نص رسالة التحويل يدوياً بالأسفل.',
          'No SMS inbox on the web — paste a transfer SMS manually below.',
          'Kein SMS-Posteingang im Web – bitte unten eine Überweisungs-SMS manuell einfügen.'
        ));
      } else if (!summary.permissionGranted) {
        setScanNote(_t(
          'لم يُمنح إذن قراءة الرسائل — فعّل الإذن من إعدادات التطبيق ثم أعد الفحص.',
          'SMS permission was not granted — enable it in the app settings, then scan again.',
          'SMS-Berechtigung wurde nicht erteilt – bitte in den App-Einstellungen aktivieren und erneut scannen.'
        ));
      } else {
        setScanNote(_t(
          `تم الفحص: ${summary.parsed} تحويل جديد (${summary.added})، مكرر ${summary.duplicates}، غير معروف المرسل ${summary.ignoredSenders}.`,
          `Scan done: ${summary.parsed} transfer(s), ${summary.added} new, ${summary.duplicates} duplicate(s), ${summary.ignoredSenders} ignored sender(s).`,
          `Scan fertig: ${summary.parsed} Überweisung(en), ${summary.added} neu, ${summary.duplicates} Duplikat(e), ${summary.ignoredSenders} ignorierte Absender.`
        ));
      }
    } catch (e) {
      console.warn('Auto-payment scan failed:', e);
      setScanNote(_t(
        'تعذّر فحص الرسائل — أعد المحاولة.',
        'Could not scan messages — please try again.',
        'SMS konnten nicht gescannt werden – bitte erneut versuchen.'
      ));
    } finally {
      setScanning(false);
    }
  };

  const handlePaste = async () => {
    // AI first (Arabic or English, InstaPay or Vodafone Cash), regex
    // fallback when the AI path is unavailable — same as the scan.
    const result = await parsePastedSmsTextWithAi(pasteText.trim(), { enabled: true });
    if (!result.ok) {
      triggerToast(_t(
        'النص لا يطابق صيغة رسالة تحويل واردة (InstaPay أو Vodafone Cash) — تأكد أنك نسخت الرسالة كاملة.',
        'This text does not match an inbound transfer SMS (InstaPay or Vodafone Cash) — make sure you pasted the full message.',
        'Dieser Text passt nicht zu einer eingehenden Überweisungs-SMS (InstaPay oder Vodafone Cash) – bitte die vollständige Nachricht einfügen.'
      ));
      return;
    }
    const summary = await ingestParsedTransfers(
      activeStore,
      [result.transfer],
      students,
      dueCycles
    );
    setPasteText('');
    await reload();
    triggerToast(
      summary.added > 0
        ? _t(
            `تم اكتشاف تحويل ${result.transfer.amount} ج من ${result.transfer.senderName} — راجعه بالأسفل قبل التأكيد.`,
            `Detected a transfer of ${result.transfer.amount} EGP from ${result.transfer.senderName} — review it below before confirming.`,
            `Überweisung über ${result.transfer.amount} EGP von ${result.transfer.senderName} erkannt – bitte unten vor dem Bestätigen prüfen.`
          )
        : _t(
            'هذا التحويل مسجَّل من قبل (نفس الرقم المرجعي).',
            'This transfer was already recorded (same reference).',
            'Diese Überweisung wurde bereits erfasst (gleiche Referenz).'
          )
    );
  };

  // THE ONLY recording path in this feature: a teacher tap, through the
  // existing manual cycle-payment path. Never called automatically.
  // One tap may record SEVERAL cycles (siblings: one transfer paying
  // both siblings' cycles) — one markCyclePaymentPaid call per selected
  // cycle, the transfer amount split across them oldest first. If any
  // call fails, nothing is marked confirmed and the card stays pending.
  const handleConfirm = async (transfer: DetectedTransfer) => {
    if (recordingRef.current.has(transfer.id)) return;
    recordingRef.current.add(transfer.id);
    try {
      await confirmTransferOnce(transfer);
    } finally {
      recordingRef.current.delete(transfer.id);
    }
  };

  const confirmTransferOnce = async (transfer: DetectedTransfer) => {
    const studentId = studentFor(transfer);
    // Review19 #3: confirm records only the selected cycles the day
    // filter currently SHOWS — never a hidden one.
    const day = dayFilter[transfer.id] || '';
    const visible = day
      ? familyCyclesFor(studentId).filter((c) => cycleHasLessonOnDay(c, day))
      : selectedCyclesFor(transfer);
    const selected = confirmableCyclesForDayFilter(selectedCyclesFor(transfer), visible, day);
    if (!studentId || selected.length === 0) return;
    // Review21: a needsPricingReview cycle's amount excludes lessons
    // whose fee is unknown — confirming would settle ALL its lessons
    // at the incomplete sum (the manual Finance path blocks this).
    if (selected.some((c) => c.needsPricingReview)) {
      triggerToast(_t(
        'لا يمكن تأكيد الدفع — دورة مختارة سعر بعض حصصها غير معروف والمبلغ ناقص. سجّل السعر أولاً.',
        'Cannot confirm — a selected cycle has unknown lesson fees and its amount is incomplete. Record the price first.',
        'Bestätigung nicht möglich – ein gewählter Zyklus hat unbekannte Preise und der Betrag ist unvollständig.'
      ));
      return;
    }
    // Review19 #7: with accounts known, the money must land in the
    // exact account the card shows — no eligible account, no confirm
    // (never a silent redirect to the default).
    if (financeAccounts !== undefined && !accountFor(transfer)) {
      triggerToast(_t(
        'لا يوجد حساب جنيه نشط لاستلام التحويل — فعّل حساباً بالجنيه أولاً.',
        'No active EGP account to receive this transfer — activate an EGP account first.',
        'Kein aktives EGP-Konto für diese Überweisung – bitte zuerst ein EGP-Konto aktivieren.'
      ));
      return;
    }
    // Defence in depth: a 0 amount never records (ingest already rejects it).
    for (const cycle of selected) {
      if (money21(transfer.amount) <= 0 || money21(cycle.amountDue) <= 0) return; // round21 boolean is no money
    }
    const student = activeStudents.find((s) => s.id === studentId);
    if (!student) return;
    // #6: a retry after a partial failure records only what is left —
    // already-recorded sibling cycles are skipped and their money is
    // not split again over the remaining cycle.
    const remaining = remainingTransferAllocations(transfer, selected);
    // FIX165-J (team23 P2-5): never close a partially-recorded
    // transfer while money is still unrecorded (selection holds only
    // already-recorded cycles), and never close it while selected
    // cycles are unrecorded but the amount is already fully
    // recorded. Warn and keep the card pending instead.
    const remainderBlock = confirmRemainderBlock(transfer, selected);
    if (remainderBlock === 'unrecorded-remainder') {
      triggerToast(_t(
        `لسه فيه ${remaining.amountLeft} ج من التحويل ده ما اتسجلتش — اختر دورة لسه ما اتسجلتش عشان يتسجل الباقي، البطاقة مش هتتقفل قبل كده.`,
        `${remaining.amountLeft} EGP of this transfer is still unrecorded — select a cycle that is not recorded yet so the remainder gets recorded; the card will not close before that.`,
        `${remaining.amountLeft} EGP dieser Überweisung sind noch nicht erfasst – bitte einen noch nicht erfassten Zyklus wählen; die Karte bleibt offen.`
      ));
      return;
    }
    if (remainderBlock === 'already-fully-recorded') {
      triggerToast(_t(
        'مبلغ التحويل ده اتسجل بالكامل قبل كده، بس فيه دورات مختارة لسه ما اتسجلتش — شيل اختيارها أو راجع التسجيل، البطاقة مش هتتقفل وهي مختارة.',
        'This transfer amount was already fully recorded, but selected cycles are still unrecorded — deselect them or review the recording; the card will not close while they are selected.',
        'Der Betrag wurde bereits vollständig erfasst, aber gewählte Zyklen sind noch nicht erfasst – bitte Auswahl aufheben oder Erfassung prüfen.'
      ));
      return;
    }
    const allocations = splitAmountAcrossCycles(remaining.amountLeft, remaining.cycles);
    const coveredTotal = allocations.reduce((sum, a) => sum + a.amountPaid, 0)
      + (transfer.recordedAllocations || []).reduce((sum, r) => sum + (money21(r.amount)), 0);
    if (coveredTotal <= 0) return;
    setConfirmingRef(transfer.id);
    try {
      let failed = 0;
      const paidNames: string[] = [];
      for (const { cycle, amountPaid } of allocations) {
        const cycleStudent = activeStudents.find((s) => s.id === cycle.studentId) || student;
        const res = await markCyclePaymentPaid({
          studentId: cycle.studentId,
          studentName: cycleStudent.name,
          groupId: cycle.groupId,
          groupName: cycle.groupName,
          amountDue: money21(cycle.amountDue),
          amountPaid,
          lessonDates: cycle.lessonDates,
          lessonIds: cycle.lessonIds,
          existingPaymentRecordId: cycle.existingPaymentRecordId,
          bundleSize: freshShareBundleSize(cycle),
          notes: `تحويل ${transferChannelLabel(transfer.source)} — مرجع ${transfer.reference}`,
          // Review17 #3/#4: land in the picked account (bank/wallet,
          // not default cash) on the transfer's own date.
          accountId: accountFor(transfer) || undefined,
          // Review23r3: substring bucketed a Cairo-evening transfer
          // on its UTC day — paidDate is the Cairo calendar day.
          paidDate: transfer.transferDateIso ? (normalizeDateToISO(transfer.transferDateIso) || undefined) : undefined,
        });
        if (res.ok) {
          paidNames.push(cycleStudent.name);
          // #6: persist this allocation before attempting the next,
          // so a failure (or crash) mid-loop cannot double-record it.
          await recordTransferAllocation(activeStore, transfer.id, {
            cycleId: cycle.id, studentId: cycle.studentId, amount: amountPaid,
          });
        } else failed += 1;
      }
      if (failed > 0) {
        await reload(); // #6: refresh recordedAllocations for the retry
        triggerToast(_t(
          'تعذّر تسجيل بعض الدورات — ما سُجِّل محفوظ ولن يتكرر، أعد المحاولة للباقي.',
          'Some cycles could not be recorded — nothing was fully recorded, please try again.',
          'Einige Zyklen konnten nicht erfasst werden – nichts wurde vollständig erfasst, bitte erneut versuchen.'
        ));
        return;
      }
      // Learn only AFTER a successful recording (plan §6).
      await learnSenderMapping(activeStore, transfer, student.id);
      await markDetectedConfirmed(activeStore, transfer.id);
      await reload();
      const names = [...new Set(paidNames)].join('، ');
      triggerToast(_t(
        `تم تسجيل ${coveredTotal} ج دفعة لـ ${names}.`,
        `Recorded ${coveredTotal} EGP as a payment for ${names}.`,
        `${coveredTotal} EGP als Zahlung für ${names} erfasst.`
      ));
    } catch (e) {
      // Team15: a throw AFTER a cycle was recorded (allocation
      // persist / learn / mark-confirmed on full storage) used to
      // escape unhandled — no toast, card still pending, and a
      // blind retry could re-record. Surface it and reload so the
      // recorded allocations show before any retry.
      console.warn('Auto-payment confirm failed:', e);
      await reload().catch(() => undefined);
      triggerToast(_t(
        'حدث خطأ أثناء التسجيل — راجع البطاقة قبل إعادة المحاولة، ما سُجِّل محفوظ ولن يتكرر.',
        'Something failed while recording — review the card before retrying; what was recorded is saved and will not repeat.',
        'Fehler beim Erfassen – bitte Karte vor erneutem Versuch prüfen; Erfasstes bleibt gespeichert.'
      ));
    } finally {
      setConfirmingRef(null);
    }
  };

  // Learn-only (2026-12-11): the parent sent money but NOTHING is due
  // right now — no payment is recorded, the sender→student link is just
  // learned so the NEXT transfer auto-fills the student. The card still
  // shows, with only this button (plus dismiss).
  const handleLearn = async (transfer: DetectedTransfer) => {
    if (recordingRef.current.has(transfer.id)) return;
    const studentId = studentFor(transfer);
    if (!studentId) return;
    const student = activeStudents.find((s) => s.id === studentId);
    if (!student) return;
    setLearningRef(transfer.id);
    try {
      await learnSenderMapping(activeStore, transfer, student.id);
      await reload();
      triggerToast(_t(
        `تم التعلّم: ${transfer.senderName} هو ولي أمر ${student.name} — التحويل التالي منه سيُملأ تلقائياً. لم يُسجَّل أي دفع.`,
        `Learned: ${transfer.senderName} is ${student.name}'s parent — the next transfer from this sender will auto-fill. No payment was recorded.`,
        `Gelernt: ${transfer.senderName} ist der Elternteil von ${student.name} – die nächste Überweisung von diesem Absender wird automatisch ausgefüllt. Es wurde keine Zahlung erfasst.`
      ));
    } finally {
      setLearningRef(null);
    }
  };

  const handleDismiss = async (transfer: DetectedTransfer) => {
    // Team15: dismissing mid-recording raced mark-confirmed and
    // could hide a card whose payment was just recorded.
    if (recordingRef.current.has(transfer.id)) return;
    // Review18 #4: part recorded + part not — the first tap warns
    // with the exact unrecorded remainder instead of hiding the card
    // (and the missing money) forever. Only the second tap dismisses.
    const { recorded, remaining } = partiallyRecordedRemaining(transfer);
    if (recorded > 0 && remaining > 0 && dismissArmedRef !== transfer.id) {
      setDismissArmedRef(transfer.id);
      triggerToast(_t(
        `تنبيه: سُجِّل ${recorded} ج من هذا التحويل ويتبقى ${remaining} ج لم تُسجَّل — اضغط «تجاهل» مرة أخرى لإخفاء البطاقة رغم ذلك.`,
        `Warning: ${recorded} EGP of this transfer was recorded and ${remaining} EGP was not — tap Dismiss again to hide the card anyway.`,
        `Warnung: ${recorded} EGP dieser Überweisung wurden erfasst, ${remaining} EGP nicht – erneut auf Ignorieren tippen, um die Karte trotzdem auszublenden.`
      ));
      return;
    }
    setDismissArmedRef(null);
    await markDetectedDismissed(activeStore, transfer.id);
    await reload();
  };

  const handleDeleteMapping = async (senderKey: string) => {
    await deleteSenderMapping(activeStore, senderKey);
    await reload();
  };

  const handleClearAll = async () => {
    if (!clearArmed) {
      setClearArmed(true);
      return;
    }
    await clearAllSenderMappings(activeStore);
    setClearArmed(false);
    await reload();
    triggerToast(_t(
      'تم مسح كل الروابط المُتعلَّمة.',
      'All learned sender links were cleared.',
      'Alle gelernten Absender-Verknüpfungen wurden gelöscht.'
    ));
  };

  if (!pageOpen) {
    return (
      <button
        type="button"
        onClick={() => setPageOpen(true)}
        aria-label={_t('كشف الدفع من الرسائل', 'Payment detection from messages', 'Zahlungserkennung aus Nachrichten')}
        className="w-full bg-surface border border-surface-border rounded-xl p-3 shadow-2xs flex items-center justify-between gap-2 text-start cursor-pointer hover:bg-surface-hover transition-colors min-h-[44px]"
      >
        <span className="flex items-center gap-2 min-w-0">
          <Banknote className="w-4 h-4 text-primary shrink-0" />
          <span className="text-sm font-black truncate">
            {_t('كشف الدفع من الرسائل', 'Payment detection from messages', 'Zahlungserkennung aus Nachrichten')}
          </span>
          {pending.length > 0 && (
            <span className="bg-amber-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full shrink-0">
              {pending.length}
            </span>
          )}
        </span>
        <ChevronLeft className="w-5 h-5 text-text-muted shrink-0 rtl:rotate-180" />
      </button>
    );
  }

  return (
    <DrillInPageShell
      pageId="auto-payment-detection"
      title={_t('كشف الدفع من الرسائل', 'Payment detection from messages', 'Zahlungserkennung aus Nachrichten')}
      onBack={() => setPageOpen(false)}
      backLabel={_t('رجوع', 'Back', 'Zurück')}
      width="wide"
    >
    <div className="bg-surface flex-1 min-h-0 overflow-y-auto p-3 space-y-3">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <div className="flex items-center gap-2">
          <Banknote className="w-4 h-4 text-primary shrink-0" />
          <h3 className="text-sm font-black">
            {_t('كشف الدفع من الرسائل', 'Payment detection from messages', 'Zahlungserkennung aus Nachrichten')}
          </h3>
          {pending.length > 0 && (
            <span className="bg-amber-500 text-white text-[10px] font-bold px-1.5 py-0.5 rounded-full">
              {pending.length}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleScan}
            disabled={scanning}
            className="h-8 px-2.5 rounded-lg bg-primary text-white text-[11px] font-bold flex items-center gap-1 disabled:opacity-50"
          >
            <ScanSearch className="w-3.5 h-3.5" />
            {scanning
              ? _t('جارٍ الفحص…', 'Scanning…', 'Scannen…')
              : _t('افحص رسائل التحويلات', 'Scan transfer messages', 'Überweisungs-SMS scannen')}
          </button>
        </div>
      </div>

      {scanNote && (
        <p className="text-[11px] bg-surface-hover rounded-lg px-2 py-1.5">{scanNote}</p>
      )}

      {pasteOpen && (
        <div className="space-y-1.5">
          <textarea
            value={pasteText}
            onChange={(e) => setPasteText(e.target.value)}
            rows={3}
            dir="auto"
            placeholder={_t(
              'الصق هنا نص رسالة تحويل كاملاً (InstaPay أو Vodafone Cash — للويب وللاختبار)…',
              'Paste the full transfer SMS text here (InstaPay or Vodafone Cash — web / testing)…',
              'Hier den vollständigen Text einer Überweisungs-SMS einfügen (InstaPay oder Vodafone Cash – Web / Test)…'
            )}
            className="w-full text-xs bg-surface-hover border border-surface-border rounded-lg p-2 outline-none"
          />
          <div className="flex justify-end">
            <button
              type="button"
              onClick={handlePaste}
              disabled={!pasteText.trim()}
              className="h-8 px-3 rounded-lg bg-primary text-white text-[11px] font-bold disabled:opacity-50"
            >
              {_t('حلّل الرسالة', 'Parse message', 'Nachricht auswerten')}
            </button>
          </div>
        </div>
      )}

      {/* Pending confirmation cards */}
      {pending.length === 0 ? (
        <p className="text-[11px] text-text-muted">
          {_t(
            'لا توجد تحويلات بانتظار المراجعة.',
            'No transfers waiting for review.',
            'Keine Überweisungen zur Prüfung.'
          )}
        </p>
      ) : (
        <div className="space-y-2">
          {unknownCount > 0 && (
            <p className="text-[11px] font-bold text-amber-600 flex items-center gap-1">
              <HelpCircle className="w-3.5 h-3.5" />
              {_t(
                `تحويلات غير معروفة: ${unknownCount} — اختر الطالب يدوياً.`,
                `Unknown transfers: ${unknownCount} — pick the student manually.`,
                `Unbekannte Überweisungen: ${unknownCount} – bitte den Schüler manuell wählen.`
              )}
            </p>
          )}
          {pending.map((transfer) => {
            const studentId = studentFor(transfer);
            const day = dayFilter[transfer.id] || '';
            const familyAll = familyCyclesFor(studentId);
            const familyCycles = day
              ? familyAll.filter((c) => cycleHasLessonOnDay(c, day))
              : familyAll;
            const coverage = coverageFor(transfer);
            // Review19 #3: totals/confirm read the VISIBLE selection;
            // hidden selected cycles stay chosen but unconfirmed, and
            // the confirm button never vanishes just because the
            // filter hides everything (it disables with a note).
            const rawSelected = selectedCyclesFor(transfer);
            const selected = confirmableCyclesForDayFilter(rawSelected, familyCycles, day);
            const hiddenSelectedCount = rawSelected.length - selected.length;
            const selectedTotal = selected.reduce((sum, c) => sum + (money21(c.amountDue)), 0);
            const hasDueCycles = familyAll.length > 0;
            // Confirm stays possible for a partial amount (old behaviour:
            // one cycle selected, amount < its due → partial payment).
            // Review19 #7: and only into a shown eligible account.
            const canConfirm = Boolean(studentId && selected.length > 0 && money21(transfer.amount) > 0
              && !selected.some((c) => c.needsPricingReview)
              && (financeAccounts === undefined || accountFor(transfer)));
            const studentOptions = day
              ? activeStudents.filter(
                  (s) =>
                    s.id === studentId ||
                    (dueCycles || []).some(
                      (c) => c && c.studentId === s.id && cycleHasLessonOnDay(c, day)
                    )
                )
              : activeStudents;
            const coverageText =
              coverage.kind === 'siblings'
                ? _t(
                    `المبلغ يغطي دورتي الأخوين (${coverage.cycles
                      .map((c) => `${c.studentName} — ${c.groupName}`)
                      .join(' + ')}) — اختر الدورات للتأكيد.`,
                    `This amount covers both siblings' cycles (${coverage.cycles
                      .map((c) => `${c.studentName} — ${c.groupName}`)
                      .join(' + ')}) — pick the cycles to confirm.`,
                    `Dieser Betrag deckt die Zyklen beider Geschwister (${coverage.cycles
                      .map((c) => `${c.studentName} — ${c.groupName}`)
                      .join(' + ')}) – bitte die zu bestätigenden Zyklen wählen.`
                  )
                : coverage.kind === 'exact'
                  ? _t(
                      'المبلغ يساوي دين الدورة بالظبط.',
                      'The amount exactly equals the cycle debt.',
                      'Der Betrag entspricht genau der Zyklusschuld.'
                    )
                  : coverage.kind === 'overpay'
                    ? _t(
                        `المبلغ يغطي كل الدورات المستحقة للعائلة (${coverage.total} ج) ويتبقى ${coverage.leftover} ج كمقدم.`,
                        `The amount covers all the family's due cycles (${coverage.total} EGP) with ${coverage.leftover} EGP left as an advance.`,
                        `Der Betrag deckt alle fälligen Zyklen der Familie (${coverage.total} EGP), ${coverage.leftover} EGP bleiben als Vorauszahlung.`
                      )
                    : coverage.kind === 'partial'
                      ? _t(
                          'المبلغ أقل من أي دورة مستحقة — سيُسجَّل كدفعة جزئية للدورة المختارة.',
                          'The amount is less than any due cycle — it will be recorded as a partial payment for the chosen cycle.',
                          'Der Betrag ist kleiner als jeder fällige Zyklus – er wird als Teilzahlung für den gewählten Zyklus erfasst.'
                        )
                      : '';
            return (
              <div
                key={transfer.id}
                className="border border-surface-border rounded-lg p-2.5 space-y-2 bg-surface-hover/50"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="text-sm font-black">
                      {transfer.amount} {_t('ج', 'EGP', 'EGP')} — {transfer.senderName}
                    </p>
                    <p className="text-[11px] text-text-muted">
                      {transfer.transferDateIso.replace('T', ' ')} • {transferChannelLabel(transfer.source)}
                      {transfer.accountLast4 ? ` • ****${transfer.accountLast4}` : ''}
                      {transfer.senderPhone ? ` • ${transfer.senderPhone}` : ''}
                    </p>
                  </div>
                  <span
                    className={`text-[10px] font-bold px-1.5 py-0.5 rounded-full shrink-0 ${
                      normTok21(transfer.confidence) === 'learned'
                        ? 'bg-emerald-500/15 text-emerald-600'
                        : normTok21(transfer.confidence) === 'suggested'
                          ? 'bg-sky-500/15 text-sky-600'
                          : 'bg-amber-500/15 text-amber-600'
                    }`}
                  >
                    {normTok21(transfer.confidence) === 'learned'
                      ? _t('معروف ✓', 'Known ✓', 'Bekannt ✓')
                      : normTok21(transfer.confidence) === 'suggested'
                        ? _t('مقترح', 'Suggested', 'Vorgeschlagen')
                        : _t('غير معروف', 'Unknown', 'Unbekannt')}
                  </span>
                </div>

                {/* Day filter: narrows the crowded picker lists to one day's lessons. */}
                <label className="text-[11px] font-bold flex items-center gap-1.5">
                  <span>{_t('فلترة باليوم', 'Filter by day', 'Nach Tag filtern')}</span>
                  <input
                    type="date"
                    value={day}
                    onChange={(e) =>
                      setDayFilter((prev) => ({ ...prev, [transfer.id]: e.target.value }))
                    }
                    className="h-8 text-xs bg-surface border border-surface-border rounded-lg px-2 outline-none"
                  />
                  {day && (
                    <button
                      type="button"
                      onClick={() =>
                        setDayFilter((prev) => ({ ...prev, [transfer.id]: '' }))
                      }
                      className="h-8 px-2 rounded-lg border border-surface-border text-[11px] font-bold hover:bg-surface-hover"
                    >
                      {_t('مسح', 'Clear', 'Löschen')}
                    </button>
                  )}
                </label>

                <div className="space-y-1.5">
                  <label className="text-[11px] font-bold space-y-1 block">
                    <span>{_t('ده ولي أمر مين؟', 'Whose parent is this?', 'Wessen Elternteil ist das?')}</span>
                    <select
                      value={studentId}
                      onChange={(e) => {
                        setChosenStudent((prev) => ({ ...prev, [transfer.id]: e.target.value }));
                        setChosenCycles((prev) => {
                          const next = { ...prev };
                          delete next[transfer.id];
                          return next;
                        });
                      }}
                      className="w-full h-8 text-xs bg-surface border border-surface-border rounded-lg px-2 outline-none"
                    >
                      <option value="">
                        {_t('— اختر الطالب —', '— Pick a student —', '— Schüler wählen —')}
                      </option>
                      {studentOptions.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name}
                        </option>
                      ))}
                    </select>
                  </label>

                  {/* Review17 #3: receiving account — defaults to the
                      channel's account (bank/wallet), never silently
                      the default cash account. */}
                  {financeAccounts !== undefined && liveAccounts.length === 0 && (
                    <p className="text-[11px] font-bold text-amber-600">
                      {_t(
                        'لا يوجد حساب جنيه نشط لاستلام التحويل — فعّل حساباً بالجنيه أولاً.',
                        'No active EGP account to receive this transfer — activate an EGP account first.',
                        'Kein aktives EGP-Konto für diese Überweisung – bitte zuerst ein EGP-Konto aktivieren.'
                      )}
                    </p>
                  )}
                  {liveAccounts.length > 0 && (
                    <label className="text-[11px] font-bold space-y-1 block">
                      <span>{_t('وصل على حساب', 'Received in account', 'Eingegangen auf Konto')}</span>
                      <select
                        value={accountFor(transfer)}
                        onChange={(e) =>
                          setChosenAccount((prev) => ({ ...prev, [transfer.id]: e.target.value }))
                        }
                        className="w-full h-8 text-xs bg-surface border border-surface-border rounded-lg px-2 outline-none"
                      >
                        {liveAccounts.map((a) => (
                          <option key={a.id} value={a.id}>
                            {a.name}
                          </option>
                        ))}
                      </select>
                    </label>
                  )}

                  {/* Covered cycles: checkboxes so the teacher picks which
                      lessons this transfer pays (siblings: both cycles). */}
                  <div className="text-[11px] font-bold space-y-1">
                    <span>{_t('الدورات التي يغطيها التحويل', 'Cycles this transfer covers', 'Zyklen, die diese Überweisung abdeckt')}</span>
                    {!studentId ? (
                      <p className="font-normal text-text-muted">
                        {_t('اختر الطالب أولاً.', 'Pick a student first.', 'Bitte zuerst einen Schüler wählen.')}
                      </p>
                    ) : !hasDueCycles ? (
                      <p className="font-normal text-text-muted">
                        {_t(
                          'لا توجد دورة مستحقة لهذا الطالب (أو لعائلته) — لا يمكن تسجيل دفع الآن، لكن يمكنك تعلّم المرسل بالزر بالأسفل.',
                          'No due cycle for this student (or their family) — no payment can be recorded now, but you can still learn the sender with the button below.',
                          'Kein fälliger Zyklus für diesen Schüler (oder seine Familie) – es kann jetzt keine Zahlung erfasst werden, aber der Absender kann mit der Schaltfläche unten gelernt werden.'
                        )}
                      </p>
                    ) : (
                      <div className="space-y-1">
                        {/* Review19 #3: hidden-by-filter selections are
                            named, never silently confirmed. */}
                        {day && familyCycles.length === 0 && (
                          <p className="font-normal text-amber-600">
                            {_t(
                              'فلتر اليوم يخفي كل الدورات — امسح الفلتر لعرضها وتأكيدها.',
                              'The day filter hides every cycle — clear it to see and confirm them.',
                              'Der Tagesfilter blendet alle Zyklen aus – bitte löschen, um sie zu sehen und zu bestätigen.'
                            )}
                          </p>
                        )}
                        {hiddenSelectedCount > 0 && (
                          <p className="font-normal text-amber-600">
                            {_t(
                              `${hiddenSelectedCount} دورة مختارة مخفية بالفلتر — لن تُؤكَّد الآن.`,
                              `${hiddenSelectedCount} selected cycle(s) hidden by the filter — they will not be confirmed now.`,
                              `${hiddenSelectedCount} ausgewählte(r) Zyklus/Zyklen durch den Filter ausgeblendet – sie werden jetzt nicht bestätigt.`
                            )}
                          </p>
                        )}
                        {familyCycles.map((c) => {
                          const checked = selected.some((s) => s.id === c.id);
                          return (
                            <label
                              key={c.id}
                              className="flex items-center gap-2 font-normal bg-surface border border-surface-border rounded-lg px-2 py-1.5 cursor-pointer"
                            >
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() =>
                                  setChosenCycles((prev) => {
                                    // #3: toggle against the FULL selection,
                                    // so filtering never drops hidden picks.
                                    const current = prev[transfer.id] ?? rawSelected.map((s) => s.id);
                                    const next = checked
                                      ? current.filter((id) => id !== c.id)
                                      : [...current, c.id];
                                    return { ...prev, [transfer.id]: next };
                                  })
                                }
                                className="w-4 h-4 shrink-0"
                              />
                              <span className="min-w-0">
                                {c.studentName} — {c.groupName} — {c.amountDue} {_t('ج', 'EGP', 'EGP')}
                              </span>
                            </label>
                          );
                        })}
                        <p className="font-normal text-text-muted">
                          {_t(
                            `المختار: ${selectedTotal} ج من ${transfer.amount} ج` +
                              (selectedTotal < transfer.amount
                                ? ` — يتبقى ${transfer.amount - selectedTotal} ج كمقدم.`
                                : selectedTotal > transfer.amount
                                  ? ' — المبلغ أقل من المختار، سيُسجَّل كدفعة جزئية.'
                                  : '.'),
                            `Selected: ${selectedTotal} EGP of ${transfer.amount} EGP` +
                              (selectedTotal < transfer.amount
                                ? ` — ${transfer.amount - selectedTotal} EGP left as an advance.`
                                : selectedTotal > transfer.amount
                                  ? ' — the amount is less than the selection, it will be recorded as a partial payment.'
                                  : '.'),
                            `Ausgewählt: ${selectedTotal} EGP von ${transfer.amount} EGP` +
                              (selectedTotal < transfer.amount
                                ? ` — ${transfer.amount - selectedTotal} EGP bleiben als Vorauszahlung.`
                                : selectedTotal > transfer.amount
                                  ? ' – der Betrag ist kleiner als die Auswahl, er wird als Teilzahlung erfasst.'
                                  : '.')
                          )}
                        </p>
                      </div>
                    )}
                  </div>
                </div>

                {coverageText && (
                  <p className="text-[11px] text-emerald-600 flex items-center gap-1">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    {coverageText}
                  </p>
                )}

                {/* Review18 #4: a partially recorded transfer keeps its
                    unrecorded remainder visible on the card itself. */}
                {(() => {
                  const partial = partiallyRecordedRemaining(transfer);
                  if (!(partial.recorded > 0 && partial.remaining > 0)) return null;
                  return (
                    <p className="text-[11px] font-bold text-amber-600 dark:text-amber-400 bg-amber-500/10 border border-amber-500/20 rounded-lg px-2 py-1.5 flex items-center gap-1">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      {_t(
                        `سُجِّل ${partial.recorded} ج من ${transfer.amount} ج — يتبقى ${partial.remaining} ج لم تُسجَّل بعد.`,
                        `${partial.recorded} EGP of ${transfer.amount} EGP recorded — ${partial.remaining} EGP still unrecorded.`,
                        `${partial.recorded} EGP von ${transfer.amount} EGP erfasst – ${partial.remaining} EGP noch nicht erfasst.`
                      )}
                    </p>
                  );
                })()}

                <div className="flex items-center gap-1.5 flex-wrap">
                  {hasDueCycles ? (
                    <button
                      type="button"
                      onClick={() => void handleConfirm(transfer)}
                      disabled={!canConfirm || confirmingRef === transfer.id}
                      className="h-8 px-3 rounded-lg bg-emerald-600 text-white text-[11px] font-bold flex items-center gap-1 disabled:opacity-50"
                    >
                      <Check className="w-3.5 h-3.5" />
                      {confirmingRef === transfer.id
                        ? _t('جارٍ التسجيل…', 'Recording…', 'Wird erfasst…')
                        : _t('تأكيد الدفع', 'Confirm payment', 'Zahlung bestätigen')}
                    </button>
                  ) : (
                    studentId && (
                      <button
                        type="button"
                        onClick={() => void handleLearn(transfer)}
                        disabled={learningRef === transfer.id}
                        className="h-8 px-3 rounded-lg bg-sky-600 text-white text-[11px] font-bold flex items-center gap-1 disabled:opacity-50"
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        {learningRef === transfer.id
                          ? _t('جارٍ التعلّم…', 'Learning…', 'Wird gelernt…')
                          : _t('تعلّم المرسل فقط', 'Learn sender only', 'Nur Absender lernen')}
                      </button>
                    )
                  )}
                  <button
                    type="button"
                    onClick={() => void handleDismiss(transfer)}
                    disabled={confirmingRef === transfer.id}
                    className="h-8 px-3 rounded-lg border border-surface-border text-[11px] font-bold flex items-center gap-1 hover:bg-surface-hover disabled:opacity-50"
                  >
                    <X className="w-3.5 h-3.5" />
                    {dismissArmedRef === transfer.id
                      ? _t('تجاهل رغم الباقي؟', 'Dismiss despite remainder?', 'Trotz Rest ignorieren?')
                      : _t('تجاهل', 'Dismiss', 'Ignorieren')}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Learned map manager */}
      <div className="pt-1 border-t border-surface-border">
        <button
          type="button"
          onClick={() => setShowMappings((v) => !v)}
          className="text-[11px] font-bold flex items-center gap-1 hover:underline"
        >
          <ShieldCheck className="w-3.5 h-3.5" />
          {_t(
            `المرسلون المُتعلَّمون (${mappings.length}) — على جهازك فقط`,
            `Learned senders (${mappings.length}) — on this device only`,
            `Gelernte Absender (${mappings.length}) – nur auf diesem Gerät`
          )}
        </button>
        {showMappings && (
          <div className="mt-2 space-y-1.5">
            {mappings.length === 0 ? (
              <p className="text-[11px] text-text-muted">
                {_t(
                  'لم يتعلّم البرنامج أي مرسل بعد — يُحفظ الربط بعد أول تأكيد دفع.',
                  'No sender learned yet — a link is saved after the first confirmed payment.',
                  'Noch kein Absender gelernt – eine Verknüpfung wird nach der ersten bestätigten Zahlung gespeichert.'
                )}
              </p>
            ) : (
              mappings.map((m) => {
                const student = activeStudents.find((s) => s.id === m.studentId);
                return (
                  <div
                    key={m.senderKey}
                    className="flex items-center justify-between gap-2 text-[11px] bg-surface-hover rounded-lg px-2 py-1.5"
                  >
                    <span className="min-w-0">
                      <span className="font-bold">{m.senderName}</span>
                      {' → '}
                      <span>{student?.name || _t('طالب محذوف', 'Deleted student', 'Gelöschter Schüler')}</span>
                      <span className="text-text-muted"> ({m.confirmCount}×)</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleDeleteMapping(m.senderKey)}
                      title={_t('حذف الربط', 'Delete link', 'Verknüpfung löschen')}
                      className="p-1 rounded hover:bg-surface text-text-muted shrink-0"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                );
              })
            )}
            {mappings.length > 0 && (
              <button
                type="button"
                onClick={() => void handleClearAll()}
                className={`h-8 px-3 rounded-lg text-[11px] font-bold flex items-center gap-1 border ${
                  clearArmed
                    ? 'bg-red-600 text-white border-red-600'
                    : 'border-surface-border hover:bg-surface-hover'
                }`}
              >
                <Eraser className="w-3.5 h-3.5" />
                {clearArmed
                  ? _t('اضغط مجدداً للتأكيد: امسح كل ما تعلّمته', 'Tap again to confirm: clear everything learned', 'Zum Bestätigen erneut tippen: alles Gelernte löschen')
                  : _t('امسح كل ما تعلّمته', 'Clear everything learned', 'Alles Gelernte löschen')}
              </button>
            )}
            <p className="text-[10px] text-text-muted flex items-center gap-1">
              <BookOpen className="w-3 h-3 shrink-0" />
              {_t(
                'الروابط المُتعلَّمة لا تُزامَن ولا تُرفع — تبقى على هذا الجهاز فقط.',
                'Learned links are never synced or uploaded — they stay on this device only.',
                'Gelernte Verknüpfungen werden nie synchronisiert oder hochgeladen – sie bleiben nur auf diesem Gerät.'
              )}
            </p>
          </div>
        )}
      </div>
    </div>
    </DrillInPageShell>
  );
};
