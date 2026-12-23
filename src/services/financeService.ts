import { FinanceAccount, FinanceCategory, FinanceInstallment, FinanceRecurring, FinanceTransaction, PaymentRecord } from '../types';
import { advanceDueDateByFrequency, formatLocalDate, normalizeDateToISO, parseHumanNumber } from '../utils/timeUtils';
import { normalizeDigits } from '../utils/phoneUtils';
import { v4 as uuidv4 } from 'uuid';

/**
 * Review23 round13: ONE strict amount parser for the transaction
 * form guard and the booked amount. parseFloat read "1,000" as 1
 * (booking one pound for a thousand), could not read Arabic-digit
 * amounts at all, and accepted "100abc" as 100. Thousands separators
 * (comma/space/Arabic) and Arabic digits parse; trailing junk is NaN.
 */
export const parseFinanceTransactionAmount = (raw: unknown): number => {
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : NaN;
  if (typeof raw !== 'string') return NaN;
  const t = normalizeDigits(raw).trim().replace(/٫/g, '.').replace(/٬/g, ',');
  if (!/^[+-]?(\d[\d\s.,]*|[.,]\d+)([eE][+-]?\d+)?$/.test(t)) return NaN;
  const num = parseHumanNumber(t);
  return Number.isFinite(num) ? num : NaN;
};

// Review23 round14: stored status/type tokens arrive capitalised or
// padded from sync/import ("Income", "Credit", " Completed ").
// R38: this was the last finance reader with NO Arabic map — دخل
// signed 0, مصروف never debited, أسبوعي commitment read monthly,
// مدفوع/مسددة records never settled, مجاناً billed as debt.
// R58: تم سداد المبلغ/settled the bill re-billed, لسه عليها فلوس
// owing, دفعت خمسة في المية partial, حاضرة من البداية present,
// Microsoft Teams/حصة زووم online, حصة وش لوش offline, اتلغت من
// عندهم cancelled, حصة مجانية بالكامل exempt, مرتب المدرسة/
// مصاريف مواصلات finance categories, كل تسعتاشر/عشرين/تمانين/
// تسعين frequencies read unknown/monthly.
// R59: الفلوس وصلت خلاص/payment received in full re-billed, المبلغ
// لسه مستحق owing, partially settled/سددت نصف المبلغ partial,
// attended the whole lesson present, جوجل ميت/per Google Meet
// online, حصة في المقر offline, الحصة اتلغت خلاص cancelled,
// هدية مني exempt, additional income/عوائد الاستثمار/إيجار السنتر
// finance categories, كل واحد وعشرين/خمسة وعشرين/مية/ميتين
// frequencies read unknown/monthly.
// R60: تم استلام الفلوس/alles beglichen re-billed, المبلغ ما
// اتحولش/balance remaining owing, حوّلت جزء من المبلغ partial,
// كانت موجودة طول الحصة present, غيبت عن الحصة absent, حصة
// مكالمة فيديو online, حصة حضورية في السنتر offline, اتلغت
// الحصة النهاردة cancelled, complimentary lesson exempt,
// مبيعات الكتب/عائد الإعلانات/أجرة القاعة/تأمين صحي finance
// categories, كل اتنين وعشرين/تلتمية frequencies unknown/monthly.
// R61: استلمت المبلغ كامل/المبلغ اتحول خلاص re-billed, amount not
// yet paid owing, دفعت مبلغ على الحساب partial, present throughout
// present, غابت النهاردة absent, حصة عن بعد بالفيديو online, حصة
// في الفصل offline, Stunde findet nicht statt cancelled, حصة بدون
// رسوم exempt, مبيعات المذكرات/cleaning costs finance categories,
// كل سبعة وعشرين/تلاتين/أربعمية frequencies unknown/monthly.
// R62: تم تحويل المبلغ بالكامل/الفلوس بقت عندي re-billed, لسه المبلغ
// ما وصلش owing, دفعت دفعة أولى partial, حضرت من أول الحصة present,
// ما جاتش الحصة absent, حصة لايف أونلاين online, in-person class
// session offline, der Unterricht fällt heute aus cancelled, حصة
// مجانا من غير مقابل exempt, مبيعات الكورسات/hospitality costs
// finance categories, كل اتنين وتلاتين/ستمية frequencies monthly.
// R63: الفلوس دخلت جيبي/وصلني التحويل كامل re-billed, لسه الحساب
// ما اتسددش owing, دفعت أول قسط partial, حضرت الدرس كامل present,
// ما حضرتش درس النهاردة absent, حصة عبر الإنترنت مباشرة online,
// on-site lesson offline, der Termin wurde gestrichen cancelled,
// حصة من غير فلوس خالص exempt, دخل الدروس الخصوصية/marketing
// expenses finance categories, كل أربعة وتلاتين/سبعمية frequencies.
// R65: استلمت فلوس الحصة كاملة/وصلني المبلغ على المحفظة re-billed,
// لسه ما دفعتش حاجة owing, دفعت نص المبلغ partial, حضرت الحصة كلها
// من الأول للآخر present, ما جاتش الحصة خالص absent, حصة لايف على
// زوم online, حصة في السنتر offline, der Unterricht ist ausgefallen
// cancelled, completely free lesson exempt, دخل حصص التقوية/مصاريف
// المواصلات finance categories, كل واحد وأربعين/تسعمية frequencies.
// R86: قبضت فلوس الحصة كلها/فلوس الحصة وصلتني كلها
// re-billed, لسه تمن الحصة ما وصلنيش خالص owing, دفع
// سبعتاشر تمن الحصة بس partial, حضر من أول لحظة في
// الدرس present, ما ظهرش في درس النهاردة خالص absent,
// درس لايف عبر ديسكورد online, وجاهية في مقر الأكاديمية
// الخاصة offline, اتمسح من الجدول الزمني cancelled,
// دراسة مجانية تماما exempt, دخل بيع الاختبارات/مصاريف
// شراء الكراسات finance categories, كل سبعة وسبعين
// شهر/ستة وسبعين يوم/اتناشر سنة وست شهور frequencies.
// R92: استلمت مبلغ الحصة كاملة re-billed, لسه مبلغ
// الحصة ما وصلنيش أبدا owing (AR already read —
// EN/DE fresh), دفع تلاتة وعشرين تمن الحصة بس
// partial, حضر من أول ثانية في الحصة present (R90
// kin already read — DE der Stunde fresh), ما طلعش
// في الحصة النهاردة خالص absent, درس لايف عبر
// جوتوميتينج online, وجاهية في مقر المدرسة الكندية
// offline, اتحذف من جدول الحصص cancelled, منحة
// مجانية تماما exempt (AR already read — EN/DE
// fresh), دخل بيع الدروس الصوتية/مصاريف شراء
// الأقلام الحبر finance categories, كل تلاتة
// وتمانين شهر/اتنين وتمانين يوم/تمنتاشر سنة وست
// شهور frequencies.
// R97: قبضت مبلغ الحصة بالكامل re-billed, لسه فلوس
// الحصة ما اتبعتليش خالص owing, دفع تمانية وعشرين
// تمن الحصة بس partial, حضر من لحظة بداية المحاضرة
// present, ما حضرش المحاضرة النهاردة خالص absent,
// درس لايف عبر جوتو online, وجاهية في مقر المدرسة
// اليابانية offline, انشال من جدول الحصص
// cancelled, معسكر مجاني تماما exempt, دخل بيع
// الحوارات الصوتية/مصاريف شراء البراجل finance
// categories, كل تمانية وتمانين شهر/سبعة وتمانين
// يوم/تلاتة وعشرين سنة وست شهور frequencies.
// R98: استلمت مبلغ الدرس بالكامل re-billed, لسه فلوس
// الحصة ما وصلتليش خالص owing, دفع تسعة وعشرين
// تمن الحصة بس partial, حضر من لحظة بداية الندوة
// present, ما حضرش الندوة النهاردة خالص absent,
// درس لايف عبر تشايم online, وجاهية في مقر المدرسة
// الكورية offline, انلغى من جدول الحصص
// cancelled, ملتقى مجاني تماما exempt, دخل بيع
// المناقشات الصوتية/مصاريف شراء المناقل finance
// categories, كل تسعة وتمانين شهر/تمانية وتمانين
// يوم/أربعة وعشرين سنة وست شهور frequencies.
// R99: قبضت مبلغ الدرس كاملا re-billed, لسه فلوس
// الحصة ما جاتليش خالص owing, دفع تلاتين تمن
// الحصة بس partial, حضر من لحظة بداية الورشة
// present, ما حضرش الورشة النهاردة خالص absent,
// درس لايف عبر لايف ستورم online, وجاهية في مقر
// المدرسة الصينية offline, انمسح من جدول الحصص
// cancelled, حلقة مجانية تماما exempt, دخل بيع
// التلخيصات الصوتية/مصاريف شراء المثلثات finance
// categories, كل تسعين شهر/تسعة وتمانين يوم/خمسة
// وعشرين سنة وست شهور frequencies.
// R108: قبضت مبلغ الحصة/المحاضرة التدريبية كاملا re-billed,
// لسه فلوس الحصة ما اتفهرستليش/ما اتبوبتليش خالص owing,
// دفع تسعة وتلاتين تمن الحصة بس partial, حضر من لحظة
// بداية المجلس present, ما حضرش المجلس النهاردة خالص
// absent, درس لايف عبر لايكي online, وجاهية في مقر
// المدرسة الإستونية/اللاتفية offline, اتزاح/اتدفع من
// جدول الحصص cancelled, جلسة مجانية تماما exempt
// (منتدى/مؤتمر مجاني already read — swapped), دخل بيع
// الأناشيد الصوتية/مصاريف شراء المبارد finance
// categories, كل تسعة وتسعين شهر/تمانية وتسعين
// يوم/أربعة وتلاتين سنة وست شهور frequencies.
// R142: قبضت مبلغ التجمع/اللقاء التأسيسي بالكامل
// re-billed (التمكيني already read — neighbour),
// لسه فلوس الحصة ما اتلهبتليش/ما اتشعللتليش خالص owing,
// دفع تلاتة وسبعين تمن الحصة بس partial, حضر من لحظة
// بداية التجمع/اللقاء التأسيسي present, ما حضرش التجمع/
// اللقاء التأسيسي النهاردة خالص absent, درس لايف عبر مامبل/
// تطبيق مامبل online, وجاهية في مقر المدرسة
// البرازيلية/الفنزويلية offline (الغيانية/السورينامية
// already read — neighbours), اترعب من جدول الحصص
// cancelled, تجمع/لقاء تأسيسي مجاني بالكامل exempt,
// عوائد بيع روايات رومانسية/تكاليف شراء دفاتر ملاحظات
// finance categories, كل مائة وتلاتة وتلاتين شهر/مائة
// واتنين وتلاتين يوم/تمانية وستين سنة وست شهور frequencies.
// R146: قبضت مبلغ التجمع/اللقاء التوعوي بالكامل
// re-billed (التثقيفي already read — neighbour),
// لسه فلوس الحصة ما اشتعلتليش/ما اتحمرتليش خالص owing
// (اتقدت/اتجمرت R145 + اتوهجت/اتلهبت already read —
// swapped), دفع سبعة وسبعين تمن الحصة بس partial, حضر
// من لحظة بداية التجمع/اللقاء التوعوي present, ما حضرش
// التجمع/اللقاء التوعوي النهاردة خالص absent, حصة لايف
// عبر جوتو ميتينج/تطبيق جوتو ميتينج online (درس لايف
// عبر جوتو ميتينج already read — swapped), وجاهية في
// مقر المدرسة الباراغوانية/الأوروغوانية offline
// (التشيلية/الأرجنتينية already read — neighbours),
// اتهز من جدول الحصص cancelled (اتزحزح R138 already
// read — swapped), تجمع/لقاء توعوي مجاني بالكامل
// exempt, عوائد بيع روايات رعب/تكاليف شراء مساطر
// معدنية finance categories, كل مائة وسبعة وتلاتين
// شهر/مائة وستة وتلاتين يوم/اتنين وسبعين سنة وست
// شهور frequencies.
// R151: قبضت مبلغ التجمع/اللقاء التمهيدي بالكامل
// re-billed (الإعدادي R150 + التوجيهي R149 already read —
// neighbours), لسه فلوس الحصة ما اترقرقتليش/ما
// اتزهرتليش خالص owing (اترونقت/اتوهجت/اتضوت/
// hervoraufgeflackert already read — swapped), دفع
// اتنين وتمانين تمن الحصة بس partial, حضر بداية
// التجمع/اللقاء التمهيدي present (حضر بداية التجمع
// الإعدادي already read — neighbour), ما حضرش
// التجمع/اللقاء التمهيدي خالص absent, حصة لايف عبر
// تطبيق لايف ستورم/بيج بلو باتن online (bare عبر لايف
// ستورم already read — swapped), وجاهية في مقر
// المدرسة الأوغندية/التنزانية offline
// (النيجيرية/الإثيوبية R150 already read —
// neighbours), اتكحت/اتسلخ من جدول الحصص cancelled
// (اتحش/اتقشط already read — swapped), تجمع/لقاء
// تمهيدي مجاني بالكامل exempt (preparatory free
// already read — neighbour), Geschichtsromane
// Verkaufserlöse/تكاليف شراء مناشير معدنية finance
// categories (روايات تاريخية already signed —
// neighbour), كل مائة واتنين وأربعين شهر/مائة وواحد
// وأربعين يوم/سبعة وسبعين سنة وست شهور frequencies.
// R164: قبضت مبلغ التجمع/اللقاء البيئي/الصحي
// بالكامل re-billed (السياسي/الاقتصادي R163 already
// read — neighbours), لسه فلوس الحصة ما اتهزهزليش/ما
// اتنططليش خالص owing (اتدغدغ/اتكركب/vibrated kin
// probe-failed fresh; quivered/shuddered held),
// دفع خمسة وتسعين تمن الحصة بس partial, حضر بداية
// التجمع/اللقاء البيئي/الصحي present, ما حضرش
// التجمع/اللقاء البيئي/الصحي خالص absent, حصة لايف
// على ديميو/هوبين online (إيرميت R163 already
// read — neighbour; live via hopin probe-held),
// وجاهية في مقر المدرسة النيجرية/البوركينية
// offline (البنينية/التوغولية R163 already read —
// neighbours), اتجلّى/اتورنش من جدول الحصص
// cancelled (اتلمّع/polished probe-held — swapped;
// varnished/galvanized kin probe-failed fresh),
// تجمع/لقاء بيئي/صحي مجاني بالكامل exempt,
// Generationenromane/Schelmenromane Verkaufserlöse/
// تكاليف شراء مفصلات/مقابض معدنية finance
// categories (Entwicklungsromane/صواميل already
// signed — neighbours), كل مائة وخمسة وخمسين
// شهر/مائة وأربعة وخمسين يوم/تسعين سنة وست شهور
// frequencies.
const R164_TOK: Record<string, string> = {
  "قبضت_مبلغ_التجمع_البيئي_بالكامل": "paid", "استلمت_مبلغ_التجمع_البيئي_بالكامل": "paid",
  "قبضت_مبلغ_اللقاء_البيئي_بالكامل": "paid", "استلمت_مبلغ_اللقاء_البيئي_بالكامل": "paid",
  "قبضت_مبلغ_التجمع_الصحي_بالكامل": "paid", "استلمت_مبلغ_التجمع_الصحي_بالكامل": "paid",
  "قبضت_مبلغ_اللقاء_الصحي_بالكامل": "paid", "استلمت_مبلغ_اللقاء_الصحي_بالكامل": "paid",
  "collected_the_environmental_gathering_amount_in_full": "paid", "received_the_environmental_gathering_amount_in_full": "paid",
  "collected_the_environmental_meeting_amount_in_full": "paid", "received_the_environmental_meeting_amount_in_full": "paid",
  "collected_the_health_gathering_amount_in_full": "paid", "received_the_health_gathering_amount_in_full": "paid",
  "collected_the_health_meeting_amount_in_full": "paid", "received_the_health_meeting_amount_in_full": "paid",
  "umwelttreffenbeitrag_komplett_bekommen": "paid", "umweltbegegnungsbeitrag_komplett_bekommen": "paid",
  "gesundheitstreffenbeitrag_komplett_bekommen": "paid", "gesundheitsbegegnungsbeitrag_komplett_bekommen": "paid",
  "لسه_فلوس_الحصه_ما_اتهزهزليش_خالص": "not_paid", "لسه_فلوس_الدرس_ما_اتهزهزليش_خالص": "not_paid",
  "لسه_فلوس_الحصه_ما_اتنططليش_خالص": "not_paid", "لسه_فلوس_الدرس_ما_اتنططليش_خالص": "not_paid",
  "session_money_has_still_not_vibrated_for_me_at_all": "not_paid", "lesson_money_has_still_not_vibrated_for_me_at_all": "not_paid",
  "session_money_has_still_not_shaken_for_me_at_all": "not_paid", "lesson_money_has_still_not_shaken_for_me_at_all": "not_paid",
  "sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgebrummt_worden": "not_paid", "stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgebrummt_worden": "not_paid",
  "sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgesurrt_worden": "not_paid", "stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgesurrt_worden": "not_paid",
  "دفع_خمسه_وتسعين_تمن_الحصه_بس": "partial", "paid_a_ninety_fifth_of_the_lesson_price": "partial",
  "nur_ein_fünfundneunzigstel_des_stundenpreises_bezahlt": "partial", "حضر_بدايه_التجمع_البيئي": "present",
  "حضر_بدايه_اللقاء_البيئي": "present", "حضر_بدايه_التجمع_الصحي": "present",
  "حضر_بدايه_اللقاء_الصحي": "present", "حضر_من_لحظه_بدايه_التجمع_البيئي": "present",
  "حضر_من_لحظه_بدايه_اللقاء_البيئي": "present", "حضر_من_لحظه_بدايه_التجمع_الصحي": "present",
  "حضر_من_لحظه_بدايه_اللقاء_الصحي": "present", "present_from_the_moment_the_environmental_gathering_started": "present",
  "present_from_the_moment_the_environmental_meeting_started": "present", "present_from_the_moment_the_health_gathering_started": "present",
  "present_from_the_moment_the_health_meeting_started": "present", "ab_dem_moment_des_umwelttreffenbeginns_anwesend": "present",
  "ab_dem_moment_des_umweltbegegnungsbeginns_anwesend": "present", "ab_dem_moment_des_gesundheitstreffenbeginns_anwesend": "present",
  "ab_dem_moment_des_gesundheitsbegegnungsbeginns_anwesend": "present", "ما_حضرش_التجمع_البيئي_خالص": "absent",
  "ما_حضرش_اللقاء_البيئي_خالص": "absent", "ما_حضرش_التجمع_الصحي_خالص": "absent",
  "ما_حضرش_اللقاء_الصحي_خالص": "absent", "ما_حضرش_التجمع_البيئي_النهارده_خالص": "absent",
  "ما_حضرش_اللقاء_البيئي_النهارده_خالص": "absent", "ما_حضرش_التجمع_الصحي_النهارده_خالص": "absent",
  "ما_حضرش_اللقاء_الصحي_النهارده_خالص": "absent", "did_not_attend_the_environmental_gathering_at_all_today": "absent",
  "did_not_attend_the_environmental_meeting_at_all_today": "absent", "did_not_attend_the_health_gathering_at_all_today": "absent",
  "did_not_attend_the_health_meeting_at_all_today": "absent", "war_überhaupt_nicht_bei_der_heutigen_umweltveranstaltung": "absent",
  "war_überhaupt_nicht_beim_heutigen_umwelttreffen": "absent", "war_überhaupt_nicht_bei_der_heutigen_gesundheitsveranstaltung": "absent",
  "war_überhaupt_nicht_beim_heutigen_gesundheitstreffen": "absent", "حصه_لايف_علي_ديميو": "online",
  "حصه_مباشره_عبر_تطبيق_ديميو": "online", "درس_مباشر_علي_ديميو": "online",
  "حصه_لايف_عبر_تطبيق_ديميو": "online", "درس_لايف_عبر_تطبيق_ديميو": "online",
  "حصه_لايف_علي_هوبين": "online", "حصه_مباشره_عبر_تطبيق_هوبين": "online",
  "درس_مباشر_علي_هوبين": "online", "حصه_لايف_عبر_تطبيق_هوبين": "online",
  "درس_مباشر_علي_هوب_إن": "online", "live_lesson_via_the_demio_app": "online",
  "online_lesson_via_demio_app": "online", "live_lesson_via_demio": "online",
  "online_lesson_via_the_hopin_app": "online", "live_lesson_via_hop_in": "online",
  "online_lesson_via_hop_in_app": "online", "online_stunde_über_demio_app": "online",
  "live_stunde_über_die_demio_app": "online", "live_stunde_über_hopin_app": "online",
  "online_stunde_über_die_hopin_app": "online", "وجاهيه_في_مقر_المدرسه_النيجريه": "offline",
  "حضوري_في_مقر_المدرسه_النيجريه": "offline", "وجاهيه_في_مقر_المدرسه_البوركينيه": "offline",
  "حضوري_في_مقر_المدرسه_البوركينيه": "offline", "face_to_face_at_the_nigerien_school": "offline",
  "präsenz_in_der_nigrischen_schule": "offline", "face_to_face_at_the_burkinabe_school": "offline",
  "präsenz_in_der_burkinischen_schule": "offline", "اتجلي_من_جدول_الحصص": "cancelled",
  "اتورنش_من_جدول_الحصص": "cancelled", "was_varnished_off_the_schedule": "cancelled",
  "aus_dem_stundenplan_abgeschmirgelt_worden": "cancelled", "was_galvanized_off_the_schedule": "cancelled",
  "aus_dem_stundenplan_abgehobelt_worden": "cancelled", "تجمع_بيئي_مجاني_بالكامل": "exempted",
  "لقاء_بيئي_مجاني_بالكامل": "exempted", "تجمع_صحي_مجاني_بالكامل": "exempted",
  "لقاء_صحي_مجاني_بالكامل": "exempted", "completely_free_environmental_gathering": "exempted",
  "wholly_free_environmental_gathering": "exempted", "completely_free_environmental_meeting": "exempted",
  "wholly_free_environmental_meeting": "exempted", "completely_free_health_gathering": "exempted",
  "wholly_free_health_gathering": "exempted", "completely_free_health_meeting": "exempted",
  "wholly_free_health_meeting": "exempted", "völlig_kostenlose_umweltveranstaltung": "exempted",
  "gänzlich_kostenloses_umwelttreffen": "exempted", "völlig_kostenloses_umwelttreffen": "exempted",
  "gänzlich_kostenlose_gesundheitsveranstaltung": "exempted", "gänzlich_kostenloses_gesundheitstreffen": "exempted",
  "völlig_kostenlose_gesundheitsveranstaltung": "exempted", "generationenromane_verkaufserlöse": "income",
  "schelmenromane_verkaufserlöse": "income", "stadtromane_verkaufserlöse": "income",
  "bergromane_verkaufserlöse": "income", "inselromane_verkaufserlöse": "income",
  "waldromane_verkaufserlöse": "income", "تكاليف_شراء_مفصلات_معدنيه": "expense",
  "metal_hinges_purchase_costs": "expense", "metallscharniere_anschaffungskosten": "expense",
  "تكاليف_شراء_مقابض_معدنيه": "expense", "metal_handles_purchase_costs": "expense",
  "metallgriffe_anschaffungskosten": "expense", "كل_مائه_وخمسه_وخمسين_شهر": "every_155_months",
  "كل_مائه_وخمسه_وخمسون_شهر": "every_155_months", "every_one_hundred_fifty_five_months": "every_155_months",
  "alle_einhundertfünfundfünfzig_monate": "every_155_months", "كل_مائه_وأربعه_وخمسين_يوم": "every_154_days",
  "every_one_hundred_fifty_four_days": "every_154_days", "alle_einhundertvierundfünfzig_tage": "every_154_days",
  "كل_تسعين_سنه_وست_شهور": "every_1086_months", "every_ninety_years_and_six_months": "every_1086_months",
  "alle_neunzig_jahre_und_sechs_monate": "every_1086_months", "كل_مائه_وأربعه_وخمسون_يوم": "every_154_days",
};
// R163: قبضت مبلغ التجمع/اللقاء السياسي/الاقتصادي
// بالكامل re-billed (الديني/الوطني R162 already
// read — neighbours), لسه فلوس الحصة ما اتدغدغليش/ما
// اتكركبليش خالص owing (اترجف/اتلجلج/throbbed kin
// probe-failed fresh), دفع أربعة وتسعين تمن
// الحصة بس partial, حضر بداية التجمع/اللقاء
// السياسي/الاقتصادي present, ما حضرش التجمع/اللقاء
// السياسي/الاقتصادي خالص absent, حصة لايف على
// إيرميت/ايرميت online (إي زد تولكس R162 already
// read — neighbour), وجاهية في مقر المدرسة
// البنينية/التوغولية offline (الإيفوارية/الليبيرية
// R162 already read — neighbours), اتنعّم/اتحفّ من
// جدول الحصص cancelled (اتشحذ/اتدعك/buffed kin
// probe-failed fresh), تجمع/لقاء سياسي/اقتصادي
// مجاني بالكامل exempt, Entwicklungsromane/
// Bildungsromane Verkaufserlöse/تكاليف شراء صواميل/
// أسلاك معدنية finance categories (Spionageromane/
// مسامير already signed — neighbours), كل مائة
// وأربعة وخمسين شهر/مائة وتلاتة وخمسين يوم/تسعة
// وتمانين سنة وست شهور frequencies.
const R163_TOK: Record<string, string> = {
  "قبضت_مبلغ_التجمع_السياسي_بالكامل": "paid", "استلمت_مبلغ_التجمع_السياسي_بالكامل": "paid",
  "قبضت_مبلغ_اللقاء_السياسي_بالكامل": "paid", "استلمت_مبلغ_اللقاء_السياسي_بالكامل": "paid",
  "قبضت_مبلغ_التجمع_الاقتصادي_بالكامل": "paid", "استلمت_مبلغ_التجمع_الاقتصادي_بالكامل": "paid",
  "قبضت_مبلغ_اللقاء_الاقتصادي_بالكامل": "paid", "استلمت_مبلغ_اللقاء_الاقتصادي_بالكامل": "paid",
  "collected_the_political_gathering_amount_in_full": "paid", "received_the_political_gathering_amount_in_full": "paid",
  "collected_the_political_meeting_amount_in_full": "paid", "received_the_political_meeting_amount_in_full": "paid",
  "collected_the_economic_gathering_amount_in_full": "paid", "received_the_economic_gathering_amount_in_full": "paid",
  "collected_the_economic_meeting_amount_in_full": "paid", "received_the_economic_meeting_amount_in_full": "paid",
  "politiktreffenbeitrag_komplett_bekommen": "paid", "politikbegegnungsbeitrag_komplett_bekommen": "paid",
  "wirtschaftstreffenbeitrag_komplett_bekommen": "paid", "wirtschaftsbegegnungsbeitrag_komplett_bekommen": "paid",
  "لسه_فلوس_الحصه_ما_اتدغدغليش_خالص": "not_paid", "لسه_فلوس_الدرس_ما_اتدغدغليش_خالص": "not_paid",
  "لسه_فلوس_الحصه_ما_اتكركبليش_خالص": "not_paid", "لسه_فلوس_الدرس_ما_اتكركبليش_خالص": "not_paid",
  "session_money_has_still_not_throbbed_for_me_at_all": "not_paid", "lesson_money_has_still_not_throbbed_for_me_at_all": "not_paid",
  "session_money_has_still_not_pulsated_for_me_at_all": "not_paid", "lesson_money_has_still_not_pulsated_for_me_at_all": "not_paid",
  "sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgedonnert_worden": "not_paid", "stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgedonnert_worden": "not_paid",
  "sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgeknattert_worden": "not_paid", "stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgeknattert_worden": "not_paid",
  "دفع_أربعه_وتسعين_تمن_الحصه_بس": "partial", "paid_a_ninety_fourth_of_the_lesson_price": "partial",
  "nur_ein_vierundneunzigstel_des_stundenpreises_bezahlt": "partial", "حضر_بدايه_التجمع_السياسي": "present",
  "حضر_بدايه_اللقاء_السياسي": "present", "حضر_بدايه_التجمع_الاقتصادي": "present",
  "حضر_بدايه_اللقاء_الاقتصادي": "present", "حضر_من_لحظه_بدايه_التجمع_السياسي": "present",
  "حضر_من_لحظه_بدايه_اللقاء_السياسي": "present", "حضر_من_لحظه_بدايه_التجمع_الاقتصادي": "present",
  "حضر_من_لحظه_بدايه_اللقاء_الاقتصادي": "present", "present_from_the_moment_the_political_gathering_started": "present",
  "present_from_the_moment_the_political_meeting_started": "present", "present_from_the_moment_the_economic_gathering_started": "present",
  "present_from_the_moment_the_economic_meeting_started": "present", "ab_dem_moment_des_politiktreffenbeginns_anwesend": "present",
  "ab_dem_moment_des_politikbegegnungsbeginns_anwesend": "present", "ab_dem_moment_des_wirtschaftstreffenbeginns_anwesend": "present",
  "ab_dem_moment_des_wirtschaftsbegegnungsbeginns_anwesend": "present", "ما_حضرش_التجمع_السياسي_خالص": "absent",
  "ما_حضرش_اللقاء_السياسي_خالص": "absent", "ما_حضرش_التجمع_الاقتصادي_خالص": "absent",
  "ما_حضرش_اللقاء_الاقتصادي_خالص": "absent", "ما_حضرش_التجمع_السياسي_النهارده_خالص": "absent",
  "ما_حضرش_اللقاء_السياسي_النهارده_خالص": "absent", "ما_حضرش_التجمع_الاقتصادي_النهارده_خالص": "absent",
  "ما_حضرش_اللقاء_الاقتصادي_النهارده_خالص": "absent", "did_not_attend_the_political_gathering_at_all_today": "absent",
  "did_not_attend_the_political_meeting_at_all_today": "absent", "did_not_attend_the_economic_gathering_at_all_today": "absent",
  "did_not_attend_the_economic_meeting_at_all_today": "absent", "war_überhaupt_nicht_bei_der_heutigen_politikveranstaltung": "absent",
  "war_überhaupt_nicht_beim_heutigen_politiktreffen": "absent", "war_überhaupt_nicht_bei_der_heutigen_wirtschaftsveranstaltung": "absent",
  "war_überhaupt_nicht_beim_heutigen_wirtschaftstreffen": "absent", "حصه_لايف_علي_إيرميت": "online",
  "حصه_لايف_علي_ايرميت": "online", "حصه_مباشره_عبر_تطبيق_إيرميت": "online",
  "حصه_لايف_عبر_تطبيق_ايرميت": "online", "حصه_مباشره_علي_أيرميت": "online",
  "درس_مباشر_علي_إيرميت": "online", "درس_مباشر_علي_اير_ميت": "online",
  "درس_مباشر_علي_إير_ميت": "online", "درس_لايف_عبر_تطبيق_إيرميت": "online",
  "حصه_لايف_عبر_تطبيق_أيرميت": "online", "live_lesson_via_the_airmeet_app": "online",
  "online_lesson_via_airmeet_app": "online", "live_lesson_via_airmeet": "online",
  "online_lesson_via_the_airmeet_app": "online", "live_lesson_via_air_meet": "online",
  "online_lesson_via_air_meet_app": "online", "online_stunde_über_airmeet_app": "online",
  "live_stunde_über_die_airmeet_app": "online", "live_stunde_über_airmeet_app": "online",
  "online_stunde_über_die_airmeet_app": "online", "وجاهيه_في_مقر_المدرسه_البنينيه": "offline",
  "حضوري_في_مقر_المدرسه_البنينيه": "offline", "وجاهيه_في_مقر_المدرسه_التوغوليه": "offline",
  "حضوري_في_مقر_المدرسه_التوغوليه": "offline", "face_to_face_at_the_beninese_school": "offline",
  "präsenz_in_der_beninischen_schule": "offline", "face_to_face_at_the_togolese_school": "offline",
  "präsenz_in_der_togoischen_schule": "offline", "اتنعم_من_جدول_الحصص": "cancelled",
  "اتحف_من_جدول_الحصص": "cancelled", "was_buffed_off_the_schedule": "cancelled",
  "aus_dem_stundenplan_abgerieben_worden": "cancelled", "was_whetted_off_the_schedule": "cancelled",
  "aus_dem_stundenplan_abgescheuert_worden": "cancelled", "تجمع_سياسي_مجاني_بالكامل": "exempted",
  "لقاء_سياسي_مجاني_بالكامل": "exempted", "تجمع_اقتصادي_مجاني_بالكامل": "exempted",
  "لقاء_اقتصادي_مجاني_بالكامل": "exempted", "completely_free_political_gathering": "exempted",
  "wholly_free_political_gathering": "exempted", "completely_free_political_meeting": "exempted",
  "wholly_free_political_meeting": "exempted", "completely_free_economic_gathering": "exempted",
  "wholly_free_economic_gathering": "exempted", "completely_free_economic_meeting": "exempted",
  "wholly_free_economic_meeting": "exempted", "völlig_kostenlose_politikveranstaltung": "exempted",
  "gänzlich_kostenloses_politiktreffen": "exempted", "völlig_kostenloses_politiktreffen": "exempted",
  "gänzlich_kostenlose_wirtschaftsveranstaltung": "exempted", "gänzlich_kostenloses_wirtschaftstreffen": "exempted",
  "völlig_kostenlose_wirtschaftsveranstaltung": "exempted", "entwicklungsromane_verkaufserlöse": "income",
  "bildungsromane_verkaufserlöse": "income", "familienromane_verkaufserlöse": "income",
  "gesellschaftsromane_verkaufserlöse": "income", "zeitromane_verkaufserlöse": "income",
  "künstlerromane_verkaufserlöse": "income", "تكاليف_شراء_صواميل_معدنيه": "expense",
  "metal_nuts_purchase_costs": "expense", "metallmuttern_anschaffungskosten": "expense",
  "تكاليف_شراء_أسلاك_معدنيه": "expense", "metal_wires_purchase_costs": "expense",
  "metalldrähte_anschaffungskosten": "expense", "كل_مائه_وأربعه_وخمسين_شهر": "every_154_months",
  "كل_مائه_وأربعه_وخمسون_شهر": "every_154_months", "every_one_hundred_fifty_four_months": "every_154_months",
  "alle_einhundertvierundfünfzig_monate": "every_154_months", "كل_مائه_وتلاته_وخمسين_يوم": "every_153_days",
  "كل_مائه_وثلاثه_وخمسين_يوم": "every_153_days", "every_one_hundred_fifty_three_days": "every_153_days",
  "alle_einhundertdreiundfünfzig_tage": "every_153_days", "كل_تسعه_وتمانين_سنه_وست_شهور": "every_1074_months",
  "كل_تسعه_وثمانين_سنه_وست_شهور": "every_1074_months", "every_eighty_nine_years_and_six_months": "every_1074_months",
  "alle_neunundachtzig_jahre_und_sechs_monate": "every_1074_months", "كل_مائه_وتلاته_وخمسون_يوم": "every_153_days",
};
// R162: قبضت مبلغ التجمع/اللقاء الديني/الوطني
// بالكامل re-billed (العلمي/الأدبي R161 already
// read — neighbours), لسه فلوس الحصة ما اترجفليش/ما
// اتلجلجليش خالص owing (اترعش/اتنفض/shivered kin
// already read — swapped; shuddered/quaked probe
// held), دفع تلاتة وتسعين تمن الحصة بس partial, حضر
// بداية التجمع/اللقاء الديني/الوطني present, ما
// حضرش التجمع/اللقاء الديني/الوطني خالص absent, حصة
// لايف على إي زد تولكس/ازتولكس online (زوهو ميتينج/
// جو تو ميتينج R161 already read — neighbours),
// وجاهية في مقر المدرسة الإيفوارية/الليبيرية
// offline (الموزمبيقية/الزامبية probe held —
// swapped; الجيبوتية/المدغشقرية R161 already read —
// neighbours), اتشحذ/اتدعك من جدول الحصص cancelled
// (اتجلخ/اتصقل/ground already read — swapped;
// اتلمع/polished probe held), تجمع/لقاء ديني/وطني
// مجاني بالكامل exempt, Spionageromane/Kriegsromane
// Verkaufserlöse/تكاليف شراء مسامير/براغي معدنية
// finance categories (Science-Fiction-Romane/سلاسل
// already signed — neighbours swapped;
// Abenteuerromane probe held), كل مائة وتلاتة وخمسين
// شهر/مائة واتنين وخمسين يوم/تمانية وتمانين سنة وست
// شهور frequencies.
const R162_TOK: Record<string, string> = {
  "قبضت_مبلغ_التجمع_الديني_بالكامل": "paid", "استلمت_مبلغ_التجمع_الديني_بالكامل": "paid",
  "قبضت_مبلغ_اللقاء_الديني_بالكامل": "paid", "استلمت_مبلغ_اللقاء_الديني_بالكامل": "paid",
  "قبضت_مبلغ_التجمع_الوطني_بالكامل": "paid", "استلمت_مبلغ_التجمع_الوطني_بالكامل": "paid",
  "قبضت_مبلغ_اللقاء_الوطني_بالكامل": "paid", "استلمت_مبلغ_اللقاء_الوطني_بالكامل": "paid",
  "collected_the_religious_gathering_amount_in_full": "paid", "received_the_religious_gathering_amount_in_full": "paid",
  "collected_the_religious_meeting_amount_in_full": "paid", "received_the_religious_meeting_amount_in_full": "paid",
  "collected_the_national_gathering_amount_in_full": "paid", "received_the_national_gathering_amount_in_full": "paid",
  "collected_the_national_meeting_amount_in_full": "paid", "received_the_national_meeting_amount_in_full": "paid",
  "religionstreffenbeitrag_komplett_bekommen": "paid", "religionsbegegnungsbeitrag_komplett_bekommen": "paid",
  "nationaltreffenbeitrag_komplett_bekommen": "paid", "nationalbegegnungsbeitrag_komplett_bekommen": "paid",
  "لسه_فلوس_الحصه_ما_اترجفليش_خالص": "not_paid", "لسه_فلوس_الدرس_ما_اترجفليش_خالص": "not_paid",
  "لسه_فلوس_الحصه_ما_اتلجلجليش_خالص": "not_paid", "لسه_فلوس_الدرس_ما_اتلجلجليش_خالص": "not_paid",
  "session_money_has_still_not_juddered_for_me_at_all": "not_paid", "lesson_money_has_still_not_juddered_for_me_at_all": "not_paid",
  "session_money_has_still_not_twitched_for_me_at_all": "not_paid", "lesson_money_has_still_not_twitched_for_me_at_all": "not_paid",
  "sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgepoltert_worden": "not_paid", "stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgepoltert_worden": "not_paid",
  "sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgerumpelt_worden": "not_paid", "stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgerumpelt_worden": "not_paid",
  "دفع_تلاته_وتسعين_تمن_الحصه_بس": "partial", "paid_a_ninety_third_of_the_lesson_price": "partial",
  "nur_ein_dreiundneunzigstel_des_stundenpreises_bezahlt": "partial", "حضر_بدايه_التجمع_الديني": "present",
  "حضر_بدايه_اللقاء_الديني": "present", "حضر_بدايه_التجمع_الوطني": "present",
  "حضر_بدايه_اللقاء_الوطني": "present", "حضر_من_لحظه_بدايه_التجمع_الديني": "present",
  "حضر_من_لحظه_بدايه_اللقاء_الديني": "present", "حضر_من_لحظه_بدايه_التجمع_الوطني": "present",
  "حضر_من_لحظه_بدايه_اللقاء_الوطني": "present", "present_from_the_moment_the_religious_gathering_started": "present",
  "present_from_the_moment_the_religious_meeting_started": "present", "present_from_the_moment_the_national_gathering_started": "present",
  "present_from_the_moment_the_national_meeting_started": "present", "ab_dem_moment_des_religionstreffenbeginns_anwesend": "present",
  "ab_dem_moment_des_religionsbegegnungsbeginns_anwesend": "present", "ab_dem_moment_des_nationaltreffenbeginns_anwesend": "present",
  "ab_dem_moment_des_nationalbegegnungsbeginns_anwesend": "present", "ما_حضرش_التجمع_الديني_خالص": "absent",
  "ما_حضرش_اللقاء_الديني_خالص": "absent", "ما_حضرش_التجمع_الوطني_خالص": "absent",
  "ما_حضرش_اللقاء_الوطني_خالص": "absent", "ما_حضرش_التجمع_الديني_النهارده_خالص": "absent",
  "ما_حضرش_اللقاء_الديني_النهارده_خالص": "absent", "ما_حضرش_التجمع_الوطني_النهارده_خالص": "absent",
  "ما_حضرش_اللقاء_الوطني_النهارده_خالص": "absent", "did_not_attend_the_religious_gathering_at_all_today": "absent",
  "did_not_attend_the_religious_meeting_at_all_today": "absent", "did_not_attend_the_national_gathering_at_all_today": "absent",
  "did_not_attend_the_national_meeting_at_all_today": "absent", "war_überhaupt_nicht_bei_der_heutigen_religionsveranstaltung": "absent",
  "war_überhaupt_nicht_beim_heutigen_religionstreffen": "absent", "war_überhaupt_nicht_bei_der_heutigen_nationalveranstaltung": "absent",
  "war_überhaupt_nicht_beim_heutigen_nationaltreffen": "absent", "حصه_لايف_علي_إي_زد_تولكس": "online",
  "حصه_لايف_علي_ازتولكس": "online", "حصه_مباشره_عبر_تطبيق_إي_زد_تولكس": "online",
  "حصه_لايف_عبر_تطبيق_ازتولكس": "online", "حصه_مباشره_علي_إيزتولكس": "online",
  "درس_مباشر_علي_إيزدتولكس": "online", "درس_مباشر_علي_از_تولكس": "online",
  "درس_مباشر_علي_إي_زد_تولكس": "online", "درس_لايف_عبر_تطبيق_إي_زد_تولكس": "online",
  "حصه_لايف_عبر_تطبيق_إيزتولكس": "online", "live_lesson_via_the_eztalks_app": "online",
  "online_lesson_via_eztalks_app": "online", "live_lesson_via_eztalks": "online",
  "online_lesson_via_the_eztalks_app": "online", "live_lesson_via_ez_talks": "online",
  "online_lesson_via_ez_talks_app": "online", "online_stunde_über_eztalks_app": "online",
  "live_stunde_über_die_eztalks_app": "online", "live_stunde_über_eztalks_app": "online",
  "online_stunde_über_die_eztalks_app": "online", "وجاهيه_في_مقر_المدرسه_الإيفواريه": "offline",
  "حضوري_في_مقر_المدرسه_الإيفواريه": "offline", "وجاهيه_في_مقر_المدرسه_الليبيريه": "offline",
  "حضوري_في_مقر_المدرسه_الليبيريه": "offline", "face_to_face_at_the_ivorian_school": "offline",
  "präsenz_in_der_ivorischen_schule": "offline", "face_to_face_at_the_liberian_school": "offline",
  "präsenz_in_der_liberianischen_schule": "offline", "اتشحذ_من_جدول_الحصص": "cancelled",
  "اتدعك_من_جدول_الحصص": "cancelled", "was_honed_off_the_schedule": "cancelled",
  "aus_dem_stundenplan_abgeschärft_worden": "cancelled", "was_sharpened_off_the_schedule": "cancelled",
  "aus_dem_stundenplan_abgewetzt_worden": "cancelled", "تجمع_ديني_مجاني_بالكامل": "exempted",
  "لقاء_ديني_مجاني_بالكامل": "exempted", "تجمع_وطني_مجاني_بالكامل": "exempted",
  "لقاء_وطني_مجاني_بالكامل": "exempted", "completely_free_religious_gathering": "exempted",
  "wholly_free_religious_gathering": "exempted", "completely_free_religious_meeting": "exempted",
  "wholly_free_religious_meeting": "exempted", "completely_free_national_gathering": "exempted",
  "wholly_free_national_gathering": "exempted", "completely_free_national_meeting": "exempted",
  "wholly_free_national_meeting": "exempted", "völlig_kostenlose_religionsveranstaltung": "exempted",
  "gänzlich_kostenloses_religionstreffen": "exempted", "völlig_kostenloses_religionstreffen": "exempted",
  "gänzlich_kostenlose_nationalveranstaltung": "exempted", "gänzlich_kostenloses_nationaltreffen": "exempted",
  "völlig_kostenlose_nationalveranstaltung": "exempted", "spionageromane_verkaufserlöse": "income",
  "kriegsromane_verkaufserlöse": "income", "heimatromane_verkaufserlöse": "income",
  "schauerromane_verkaufserlöse": "income", "vampirromane_verkaufserlöse": "income",
  "märchenromane_verkaufserlöse": "income", "تكاليف_شراء_مسامير_معدنيه": "expense",
  "metal_screws_purchase_costs": "expense", "metallschrauben_anschaffungskosten": "expense",
  "تكاليف_شراء_براغي_معدنيه": "expense", "metal_bolts_purchase_costs": "expense",
  "metallbolzen_anschaffungskosten": "expense", "كل_مائه_وتلاته_وخمسين_شهر": "every_153_months",
  "كل_مائه_وثلاثه_وخمسين_شهر": "every_153_months", "every_one_hundred_fifty_three_months": "every_153_months",
  "alle_einhundertdreiundfünfzig_monate": "every_153_months", "كل_مائه_واتنين_وخمسين_يوم": "every_152_days",
  "كل_مائه_واتنين_وخمسون_يوم": "every_152_days", "every_one_hundred_fifty_two_days": "every_152_days",
  "alle_einhundertzweiundfünfzig_tage": "every_152_days", "كل_تمانيه_وتمانين_سنه_وست_شهور": "every_1062_months",
  "كل_ثمانيه_وثمانين_سنه_وست_شهور": "every_1062_months", "every_eighty_eight_years_and_six_months": "every_1062_months",
  "alle_achtundachtzig_jahre_und_sechs_monate": "every_1062_months", "كل_مائه_واثنين_وخمسين_يوم": "every_152_days",
};
// R161: قبضت مبلغ التجمع/اللقاء العلمي/الأدبي
// بالكامل re-billed (الثقافي/الاجتماعي R160 already
// read — neighbours), لسه فلوس الحصة ما اترعشليش/ما
// اتنفضليش خالص owing (اترفرفت/اتخبطت/fluttered kin
// already read — swapped), دفع اتنين وتسعين تمن
// الحصة بس partial, حضر بداية التجمع/اللقاء
// العلمي/الأدبي present, ما حضرش التجمع/اللقاء
// العلمي/الأدبي خالص absent, حصة لايف على زوهو
// ميتينج/جو تو ميتينج online (تروكونف/كليك ميتينج
// R160 already read — neighbours; some GoTo forms
// probe held — swapped), وجاهية في مقر المدرسة
// الجيبوتية/المدغشقرية offline (الإريترية/الصومالية
// R160 already read — neighbours), اتجلخ/اتصقل من
// جدول الحصص cancelled (اتبرد/اتخرط/filed already
// read — swapped), تجمع/لقاء علمي/أدبي مجاني
// بالكامل exempt, Science-Fiction-Romane/Thriller
// Verkaufserlöse/تكاليف شراء سلاسل/أقفال معدنية
// finance categories (Kinderromane/ملاقط already
// signed — neighbours swapped), كل مائة واتنين
// وخمسين شهر/مائة وواحد وخمسين يوم/سبعة وتمانين
// سنة وست شهور frequencies.
const R161_TOK: Record<string, string> = {
  "قبضت_مبلغ_التجمع_العلمي_بالكامل": "paid", "استلمت_مبلغ_التجمع_العلمي_بالكامل": "paid",
  "قبضت_مبلغ_اللقاء_العلمي_بالكامل": "paid", "استلمت_مبلغ_اللقاء_العلمي_بالكامل": "paid",
  "قبضت_مبلغ_التجمع_الأدبي_بالكامل": "paid", "استلمت_مبلغ_التجمع_الأدبي_بالكامل": "paid",
  "قبضت_مبلغ_اللقاء_الأدبي_بالكامل": "paid", "استلمت_مبلغ_اللقاء_الأدبي_بالكامل": "paid",
  "collected_the_scientific_gathering_amount_in_full": "paid", "received_the_scientific_gathering_amount_in_full": "paid",
  "collected_the_scientific_meeting_amount_in_full": "paid", "received_the_scientific_meeting_amount_in_full": "paid",
  "collected_the_literary_gathering_amount_in_full": "paid", "received_the_literary_gathering_amount_in_full": "paid",
  "collected_the_literary_meeting_amount_in_full": "paid", "received_the_literary_meeting_amount_in_full": "paid",
  "wissenschaftstreffenbeitrag_komplett_bekommen": "paid", "wissenschaftsbegegnungsbeitrag_komplett_bekommen": "paid",
  "literaturtreffenbeitrag_komplett_bekommen": "paid", "literaturbegegnungsbeitrag_komplett_bekommen": "paid",
  "لسه_فلوس_الحصه_ما_اترعشليش_خالص": "not_paid", "لسه_فلوس_الدرس_ما_اترعشليش_خالص": "not_paid",
  "لسه_فلوس_الحصه_ما_اتنفضليش_خالص": "not_paid", "لسه_فلوس_الدرس_ما_اتنفضليش_خالص": "not_paid",
  "session_money_has_still_not_shivered_for_me_at_all": "not_paid", "lesson_money_has_still_not_shivered_for_me_at_all": "not_paid",
  "session_money_has_still_not_jiggled_for_me_at_all": "not_paid", "lesson_money_has_still_not_jiggled_for_me_at_all": "not_paid",
  "sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgezappelt_worden": "not_paid", "stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgezappelt_worden": "not_paid",
  "sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgeklappert_worden": "not_paid", "stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgeklappert_worden": "not_paid",
  "دفع_اتنين_وتسعين_تمن_الحصه_بس": "partial", "paid_a_ninety_second_of_the_lesson_price": "partial",
  "nur_ein_zweiundneunzigstel_des_stundenpreises_bezahlt": "partial", "حضر_بدايه_التجمع_العلمي": "present",
  "حضر_بدايه_اللقاء_العلمي": "present", "حضر_بدايه_التجمع_الأدبي": "present",
  "حضر_بدايه_اللقاء_الأدبي": "present", "حضر_من_لحظه_بدايه_التجمع_العلمي": "present",
  "حضر_من_لحظه_بدايه_اللقاء_العلمي": "present", "حضر_من_لحظه_بدايه_التجمع_الأدبي": "present",
  "حضر_من_لحظه_بدايه_اللقاء_الأدبي": "present", "present_from_the_moment_the_scientific_gathering_started": "present",
  "present_from_the_moment_the_scientific_meeting_started": "present", "present_from_the_moment_the_literary_gathering_started": "present",
  "present_from_the_moment_the_literary_meeting_started": "present", "ab_dem_moment_des_wissenschaftstreffenbeginns_anwesend": "present",
  "ab_dem_moment_des_wissenschaftsbegegnungsbeginns_anwesend": "present", "ab_dem_moment_des_literaturtreffenbeginns_anwesend": "present",
  "ab_dem_moment_des_literaturbegegnungsbeginns_anwesend": "present", "ما_حضرش_التجمع_العلمي_خالص": "absent",
  "ما_حضرش_اللقاء_العلمي_خالص": "absent", "ما_حضرش_التجمع_الأدبي_خالص": "absent",
  "ما_حضرش_اللقاء_الأدبي_خالص": "absent", "ما_حضرش_التجمع_العلمي_النهارده_خالص": "absent",
  "ما_حضرش_اللقاء_العلمي_النهارده_خالص": "absent", "ما_حضرش_التجمع_الأدبي_النهارده_خالص": "absent",
  "ما_حضرش_اللقاء_الأدبي_النهارده_خالص": "absent", "did_not_attend_the_scientific_gathering_at_all_today": "absent",
  "did_not_attend_the_scientific_meeting_at_all_today": "absent", "did_not_attend_the_literary_gathering_at_all_today": "absent",
  "did_not_attend_the_literary_meeting_at_all_today": "absent", "war_überhaupt_nicht_bei_der_heutigen_wissenschaftsveranstaltung": "absent",
  "war_überhaupt_nicht_beim_heutigen_wissenschaftstreffen": "absent", "war_überhaupt_nicht_bei_der_heutigen_literaturveranstaltung": "absent",
  "war_überhaupt_nicht_beim_heutigen_literaturtreffen": "absent", "حصه_لايف_علي_زوهو_ميتينج": "online",
  "حصه_لايف_علي_جو_تو_ميتينج": "online", "حصه_مباشره_عبر_تطبيق_زوهو_ميتينج": "online",
  "حصه_لايف_عبر_تطبيق_جو_تو_ميتينج": "online", "حصه_مباشره_علي_زوهوميتينج": "online",
  "درس_مباشر_علي_جوتوميتينج": "online", "درس_مباشر_علي_جو_تو_ميتينج": "online",
  "درس_مباشر_علي_زوهو_ميتينج": "online", "درس_لايف_عبر_تطبيق_زوهوميتينج": "online",
  "حصه_لايف_عبر_تطبيق_جوتوميتينج": "online", "live_lesson_via_the_zoho_meeting_app": "online",
  "online_lesson_via_goto_meeting_app": "online", "live_lesson_via_zoho_meeting": "online",
  "online_lesson_via_goto_meeting": "online", "live_lesson_via_goto_meeting": "online",
  "online_lesson_via_the_zoho_meeting_app": "online", "online_stunde_über_zoho_meeting_app": "online",
  "live_stunde_über_die_goto_meeting_app": "online", "live_stunde_über_zoho_meeting_app": "online",
  "online_stunde_über_die_goto_meeting_app": "online", "وجاهيه_في_مقر_المدرسه_الجيبوتيه": "offline",
  "حضوري_في_مقر_المدرسه_الجيبوتيه": "offline", "وجاهيه_في_مقر_المدرسه_المدغشقريه": "offline",
  "حضوري_في_مقر_المدرسه_المدغشقريه": "offline", "face_to_face_at_the_djiboutian_school": "offline",
  "präsenz_in_der_dschibutischen_schule": "offline", "face_to_face_at_the_madagascan_school": "offline",
  "face_to_face_at_the_malagasy_school": "offline", "präsenz_in_der_madagassischen_schule": "offline",
  "اتجلخ_من_جدول_الحصص": "cancelled", "اتصقل_من_جدول_الحصص": "cancelled",
  "was_ground_off_the_schedule": "cancelled", "aus_dem_stundenplan_abpoliert_worden": "cancelled",
  "was_burnished_off_the_schedule": "cancelled", "aus_dem_stundenplan_abgeraspelt_worden": "cancelled",
  "تجمع_علمي_مجاني_بالكامل": "exempted", "لقاء_علمي_مجاني_بالكامل": "exempted",
  "تجمع_أدبي_مجاني_بالكامل": "exempted", "لقاء_أدبي_مجاني_بالكامل": "exempted",
  "completely_free_scientific_gathering": "exempted", "wholly_free_scientific_gathering": "exempted",
  "completely_free_scientific_meeting": "exempted", "wholly_free_scientific_meeting": "exempted",
  "completely_free_literary_gathering": "exempted", "wholly_free_literary_gathering": "exempted",
  "completely_free_literary_meeting": "exempted", "wholly_free_literary_meeting": "exempted",
  "völlig_kostenlose_wissenschaftsveranstaltung": "exempted", "gänzlich_kostenloses_wissenschaftstreffen": "exempted",
  "völlig_kostenloses_wissenschaftstreffen": "exempted", "gänzlich_kostenlose_literaturveranstaltung": "exempted",
  "gänzlich_kostenloses_literaturtreffen": "exempted", "völlig_kostenlose_literaturveranstaltung": "exempted",
  "science_fiction_romane_verkaufserlöse": "income", "science_fiction_roman_verkaufserlöse": "income",
  "sci_fi_romane_verkaufserlöse": "income", "thriller_verkaufserlöse": "income",
  "thrillerromane_verkaufserlöse": "income", "spannungsromane_verkaufserlöse": "income",
  "تكاليف_شراء_سلاسل_معدنيه": "expense", "metal_chains_purchase_costs": "expense",
  "metallketten_anschaffungskosten": "expense", "تكاليف_شراء_أقفال_معدنيه": "expense",
  "metal_locks_purchase_costs": "expense", "metallschlösser_anschaffungskosten": "expense",
  "كل_مائه_واتنين_وخمسين_شهر": "every_152_months", "كل_مائه_واثنين_وخمسين_شهر": "every_152_months",
  "every_one_hundred_fifty_two_months": "every_152_months", "alle_einhundertzweiundfünfzig_monate": "every_152_months",
  "كل_مائه_وواحد_وخمسين_يوم": "every_151_days", "كل_مائه_وواحد_وخمسون_يوم": "every_151_days",
  "every_one_hundred_fifty_one_days": "every_151_days", "alle_einhunderteinundfünfzig_tage": "every_151_days",
  "كل_سبعه_وتمانين_سنه_وست_شهور": "every_1050_months", "كل_سبعه_وثمانين_سنه_وست_شهور": "every_1050_months",
  "every_eighty_seven_years_and_six_months": "every_1050_months", "alle_siebenundachtzig_jahre_und_sechs_monate": "every_1050_months",
};
// R160: قبضت مبلغ التجمع/اللقاء الثقافي/الاجتماعي
// بالكامل re-billed (الرياضي/الفني R159 already
// read — neighbours), لسه فلوس الحصة ما اترفرفتليش/ما
// اتخبطتليش خالص owing (اتهزهزت/trembled kin
// already read — swapped), دفع واحد وتسعين تمن
// الحصة بس partial, حضر بداية التجمع/اللقاء
// الثقافي/الاجتماعي present, ما حضرش التجمع/اللقاء
// الثقافي/الاجتماعي خالص absent, حصة لايف على
// تروكونف/كليك ميتينج online (أني ميتينج/فوناج R159
// already read — neighbours), وجاهية في مقر
// المدرسة الإريترية/الصومالية offline (الإثيوبية/
// الأنجولية probe held — swapped; المالية/التشادية
// R159 already read — neighbours), اتبرد/اتخرط من
// جدول الحصص cancelled (اتنحت/carved already read
// — swapped), تجمع/لقاء ثقافي/اجتماعي مجاني
// بالكامل exempt, Kinderromane Verkaufserlöse/تكاليف
// شراء ملاقط معدنية finance categories (Liebesromane/
// مناشير already signed — neighbours swapped), كل
// مائة وواحد وخمسين شهر/مائة وخمسين يوم/ستة وتمانين
// سنة وست شهور frequencies.
const R160_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_الثقافي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_الثقافي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_الثقافي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_الثقافي_بالكامل': 'paid',
  'قبضت_مبلغ_التجمع_الاجتماعي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_الاجتماعي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_الاجتماعي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_الاجتماعي_بالكامل': 'paid',
  'collected_the_cultural_gathering_amount_in_full': 'paid', 'received_the_cultural_gathering_amount_in_full': 'paid',
  'collected_the_cultural_meeting_amount_in_full': 'paid', 'received_the_cultural_meeting_amount_in_full': 'paid',
  'collected_the_social_gathering_amount_in_full': 'paid', 'received_the_social_gathering_amount_in_full': 'paid',
  'collected_the_social_meeting_amount_in_full': 'paid', 'received_the_social_meeting_amount_in_full': 'paid',
  'kulturtreffenbeitrag_komplett_bekommen': 'paid', 'kulturbegegnungsbeitrag_komplett_bekommen': 'paid',
  'sozialtreffenbeitrag_komplett_bekommen': 'paid', 'sozialbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اترفرفتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اترفرفتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتخبطتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتخبطتليش_خالص': 'not_paid',
  'session_money_has_still_not_fluttered_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_fluttered_for_me_at_all': 'not_paid',
  'session_money_has_still_not_wiggled_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_wiggled_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgeflattert_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgeflattert_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgeschüttelt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgeschüttelt_worden': 'not_paid',
  'دفع_واحد_وتسعين_تمن_الحصه_بس': 'partial', 'paid_a_ninety_first_of_the_lesson_price': 'partial',
  'nur_ein_einundneunzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_بدايه_التجمع_الثقافي': 'present',
  'حضر_بدايه_اللقاء_الثقافي': 'present', 'حضر_بدايه_التجمع_الاجتماعي': 'present',
  'حضر_بدايه_اللقاء_الاجتماعي': 'present', 'حضر_من_لحظه_بدايه_التجمع_الثقافي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_الثقافي': 'present', 'حضر_من_لحظه_بدايه_التجمع_الاجتماعي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_الاجتماعي': 'present', 'present_from_the_moment_the_cultural_gathering_started': 'present',
  'present_from_the_moment_the_cultural_meeting_started': 'present', 'present_from_the_moment_the_social_gathering_started': 'present',
  'present_from_the_moment_the_social_meeting_started': 'present', 'ab_dem_moment_des_kulturtreffenbeginns_anwesend': 'present',
  'ab_dem_moment_des_kulturbegegnungsbeginns_anwesend': 'present', 'ab_dem_moment_des_sozialtreffenbeginns_anwesend': 'present',
  'ab_dem_moment_des_sozialbegegnungsbeginns_anwesend': 'present', 'ما_حضرش_التجمع_الثقافي_خالص': 'absent',
  'ما_حضرش_اللقاء_الثقافي_خالص': 'absent', 'ما_حضرش_التجمع_الاجتماعي_خالص': 'absent',
  'ما_حضرش_اللقاء_الاجتماعي_خالص': 'absent', 'ما_حضرش_التجمع_الثقافي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_الثقافي_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_الاجتماعي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_الاجتماعي_النهارده_خالص': 'absent', 'did_not_attend_the_cultural_gathering_at_all_today': 'absent',
  'did_not_attend_the_cultural_meeting_at_all_today': 'absent', 'did_not_attend_the_social_gathering_at_all_today': 'absent',
  'did_not_attend_the_social_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_kulturveranstaltung': 'absent',
  'war_überhaupt_nicht_beim_heutigen_kulturtreffen': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_sozialveranstaltung': 'absent',
  'war_überhaupt_nicht_beim_heutigen_sozialtreffen': 'absent', 'حصه_لايف_علي_تروكونف': 'online',
  'حصه_لايف_علي_كليك_ميتينج': 'online', 'حصه_مباشره_عبر_تطبيق_تروكونف': 'online',
  'درس_لايف_عبر_تطبيق_كليك_ميتينج': 'online', 'حصه_مباشره_علي_ترو_كونف': 'online',
  'درس_مباشر_علي_كليكميتينج': 'online', 'حصه_مباشره_علي_كليك_ميتينج': 'online',
  'درس_مباشر_علي_تروكونف': 'online', 'درس_لايف_عبر_تطبيق_ترو_كونف': 'online',
  'حصه_لايف_عبر_تطبيق_كليكميتينج': 'online', 'live_lesson_via_the_trueconf_app': 'online',
  'online_lesson_via_clickmeeting_app': 'online', 'live_lesson_via_trueconf': 'online',
  'online_lesson_via_the_clickmeeting_app': 'online', 'live_lesson_via_clickmeeting': 'online',
  'online_lesson_via_the_trueconf_app': 'online', 'online_stunde_über_trueconf_app': 'online',
  'live_stunde_über_die_clickmeeting_app': 'online', 'live_stunde_über_trueconf_app': 'online',
  'online_stunde_über_die_clickmeeting_app': 'online', 'وجاهيه_في_مقر_المدرسه_الإريتريه': 'offline',
  'حضوري_في_مقر_المدرسه_الإريتريه': 'offline', 'وجاهيه_في_مقر_المدرسه_الصوماليه': 'offline',
  'حضوري_في_مقر_المدرسه_الصوماليه': 'offline', 'face_to_face_at_the_eritrean_school': 'offline',
  'präsenz_in_der_eritreischen_schule': 'offline', 'face_to_face_at_the_somali_school': 'offline',
  'präsenz_in_der_somalischen_schule': 'offline', 'اتبرد_من_جدول_الحصص': 'cancelled',
  'اتخرط_من_جدول_الحصص': 'cancelled', 'was_filed_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_abgefeilt_worden': 'cancelled', 'was_lathed_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_abgedreht_worden': 'cancelled', 'تجمع_ثقافي_مجاني_بالكامل': 'exempted',
  'لقاء_ثقافي_مجاني_بالكامل': 'exempted', 'تجمع_اجتماعي_مجاني_بالكامل': 'exempted',
  'لقاء_اجتماعي_مجاني_بالكامل': 'exempted', 'completely_free_cultural_gathering': 'exempted',
  'wholly_free_cultural_gathering': 'exempted', 'completely_free_cultural_meeting': 'exempted',
  'wholly_free_cultural_meeting': 'exempted', 'completely_free_social_gathering': 'exempted',
  'wholly_free_social_gathering': 'exempted', 'completely_free_social_meeting': 'exempted',
  'wholly_free_social_meeting': 'exempted', 'völlig_kostenlose_kulturveranstaltung': 'exempted',
  'gänzlich_kostenloses_kulturtreffen': 'exempted', 'völlig_kostenloses_kulturtreffen': 'exempted',
  'gänzlich_kostenlose_sozialveranstaltung': 'exempted', 'gänzlich_kostenloses_sozialtreffen': 'exempted',
  'völlig_kostenlose_sozialveranstaltung': 'exempted', 'kinderromane_verkaufserlöse': 'income',
  'jugendromane_verkaufserlöse': 'income', 'kinderroman_verkaufserlöse': 'income',
  'تكاليف_شراء_ملاقط_معدنيه': 'expense', 'metal_tweezers_purchase_costs': 'expense',
  'metallpinzetten_anschaffungskosten': 'expense', 'كل_مائه_وواحد_وخمسين_شهر': 'every_151_months',
  'every_one_hundred_fifty_one_months': 'every_151_months', 'alle_einhunderteinundfünfzig_monate': 'every_151_months',
  'كل_مائه_وخمسين_يوم': 'every_150_days', 'كل_مائه_وخمسون_يوم': 'every_150_days',
  'every_one_hundred_fifty_days': 'every_150_days', 'alle_einhundertfünfzig_tage': 'every_150_days',
  'كل_سته_وتمانين_سنه_وست_شهور': 'every_1038_months', 'كل_سته_وثمانين_سنه_وست_شهور': 'every_1038_months',
  'every_eighty_six_years_and_six_months': 'every_1038_months', 'alle_sechsundachtzig_jahre_und_sechs_monate': 'every_1038_months',
};
// R159: قبضت مبلغ التجمع/اللقاء الرياضي/الفني
// بالكامل re-billed (الترفيهي/التسلوي R158 already
// read — neighbours), لسه فلوس الحصة ما اتنططتليش/ما
// اتقافزتليش خالص owing (اتدحرجت/اتزحلقت/rolled kin
// already read — swapped), دفع تسعين تمن الحصة بس
// partial, حضر بداية التجمع/اللقاء الرياضي/الفني
// present, ما حضرش التجمع/اللقاء الرياضي/الفني خالص
// absent, حصة لايف على أني ميتينج/فوناج online
// (لايف سايز/بيكسيب R158 already read; some Vonage
// forms already read — neighbours), وجاهية في مقر
// المدرسة المالية/التشادية offline (الجابونية/
// الكونغولية R158 already read — neighbours),
// اتصنفر/اتلمع من جدول الحصص cancelled (اتقشع/
// brushed/abgeschabt already read — swapped),
// تجمع/لقاء رياضي/فني مجاني بالكامل exempt,
// Horrorromane Verkaufserlöse/تكاليف شراء فؤوس
// معدنية finance categories (Fantasyromane/مجارف
// already signed — neighbours), كل مائة وخمسين
// شهر/مائة وتسعة وأربعين يوم/خمسة وتمانين سنة وست
// شهور frequencies.
const R159_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_الرياضي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_الرياضي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_الرياضي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_الرياضي_بالكامل': 'paid',
  'قبضت_مبلغ_التجمع_الفني_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_الفني_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_الفني_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_الفني_بالكامل': 'paid',
  'collected_the_sporty_gathering_amount_in_full': 'paid', 'received_the_sporty_gathering_amount_in_full': 'paid',
  'collected_the_sporty_meeting_amount_in_full': 'paid', 'received_the_sporty_meeting_amount_in_full': 'paid',
  'collected_the_artistic_gathering_amount_in_full': 'paid', 'received_the_artistic_gathering_amount_in_full': 'paid',
  'collected_the_artistic_meeting_amount_in_full': 'paid', 'received_the_artistic_meeting_amount_in_full': 'paid',
  'sporttreffenbeitrag_komplett_bekommen': 'paid', 'sportbegegnungsbeitrag_komplett_bekommen': 'paid',
  'kunsttreffenbeitrag_komplett_bekommen': 'paid', 'kunstbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتنططتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتنططتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتقافزتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتقافزتليش_خالص': 'not_paid',
  'session_money_has_still_not_bounced_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_bounced_for_me_at_all': 'not_paid',
  'session_money_has_still_not_jumped_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_jumped_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgehüpft_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgehüpft_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgesprungen_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgesprungen_worden': 'not_paid',
  'دفع_تسعين_تمن_الحصه_بس': 'partial', 'paid_a_ninetieth_of_the_lesson_price': 'partial',
  'nur_ein_neunzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_بدايه_التجمع_الرياضي': 'present',
  'حضر_بدايه_اللقاء_الرياضي': 'present', 'حضر_بدايه_التجمع_الفني': 'present',
  'حضر_بدايه_اللقاء_الفني': 'present', 'حضر_من_لحظه_بدايه_التجمع_الرياضي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_الرياضي': 'present', 'حضر_من_لحظه_بدايه_التجمع_الفني': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_الفني': 'present', 'present_from_the_moment_the_sporty_gathering_started': 'present',
  'present_from_the_moment_the_sporty_meeting_started': 'present', 'present_from_the_moment_the_artistic_gathering_started': 'present',
  'present_from_the_moment_the_artistic_meeting_started': 'present', 'ab_dem_moment_des_sporttreffenbeginns_anwesend': 'present',
  'ab_dem_moment_des_sportbegegnungsbeginns_anwesend': 'present', 'ab_dem_moment_des_kunsttreffenbeginns_anwesend': 'present',
  'ab_dem_moment_des_kunstbegegnungsbeginns_anwesend': 'present', 'ما_حضرش_التجمع_الرياضي_خالص': 'absent',
  'ما_حضرش_اللقاء_الرياضي_خالص': 'absent', 'ما_حضرش_التجمع_الفني_خالص': 'absent',
  'ما_حضرش_اللقاء_الفني_خالص': 'absent', 'ما_حضرش_التجمع_الرياضي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_الرياضي_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_الفني_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_الفني_النهارده_خالص': 'absent', 'did_not_attend_the_sporty_gathering_at_all_today': 'absent',
  'did_not_attend_the_sporty_meeting_at_all_today': 'absent', 'did_not_attend_the_artistic_gathering_at_all_today': 'absent',
  'did_not_attend_the_artistic_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_sportveranstaltung': 'absent',
  'war_überhaupt_nicht_beim_heutigen_sporttreffen': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_kunstveranstaltung': 'absent',
  'war_überhaupt_nicht_beim_heutigen_kunsttreffen': 'absent', 'حصه_لايف_علي_أني_ميتينج': 'online',
  'حصه_لايف_علي_فوناج': 'online', 'حصه_مباشره_عبر_تطبيق_أني_ميتينج': 'online',
  'درس_لايف_عبر_تطبيق_فوناج': 'online', 'حصه_مباشره_علي_أنيميتينج': 'online',
  'درس_مباشر_علي_فوناج': 'online', 'حصه_مباشره_علي_فوناج': 'online',
  'درس_مباشر_علي_أني_ميتينج': 'online', 'درس_لايف_عبر_تطبيق_أنيميتينج': 'online',
  'حصه_لايف_عبر_تطبيق_فوناج': 'online', 'live_lesson_via_the_anymeeting_app': 'online',
  'online_lesson_via_vonage_app': 'online', 'live_lesson_via_anymeeting': 'online',
  'online_lesson_via_the_vonage_app': 'online', 'live_lesson_via_vonage': 'online',
  'online_lesson_via_the_anymeeting_app': 'online', 'online_stunde_über_anymeeting_app': 'online',
  'live_stunde_über_die_vonage_app': 'online', 'live_stunde_über_anymeeting_app': 'online',
  'online_stunde_über_die_vonage_app': 'online', 'وجاهيه_في_مقر_المدرسه_الماليه': 'offline',
  'حضوري_في_مقر_المدرسه_الماليه': 'offline', 'وجاهيه_في_مقر_المدرسه_التشاديه': 'offline',
  'حضوري_في_مقر_المدرسه_التشاديه': 'offline', 'face_to_face_at_the_malian_school': 'offline',
  'präsenz_in_der_malischen_schule': 'offline', 'face_to_face_at_the_chadian_school': 'offline',
  'präsenz_in_der_tschadischen_schule': 'offline', 'اتصنفر_من_جدول_الحصص': 'cancelled',
  'اتلمع_من_جدول_الحصص': 'cancelled', 'was_sanded_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_abgeschliffen_worden': 'cancelled', 'was_polished_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_abgerissen_worden': 'cancelled', 'تجمع_رياضي_مجاني_بالكامل': 'exempted',
  'لقاء_رياضي_مجاني_بالكامل': 'exempted', 'تجمع_فني_مجاني_بالكامل': 'exempted',
  'لقاء_فني_مجاني_بالكامل': 'exempted', 'completely_free_sporty_gathering': 'exempted',
  'wholly_free_sporty_gathering': 'exempted', 'completely_free_sporty_meeting': 'exempted',
  'wholly_free_sporty_meeting': 'exempted', 'completely_free_artistic_gathering': 'exempted',
  'wholly_free_artistic_gathering': 'exempted', 'completely_free_artistic_meeting': 'exempted',
  'wholly_free_artistic_meeting': 'exempted', 'völlig_kostenlose_sportveranstaltung': 'exempted',
  'gänzlich_kostenloses_sporttreffen': 'exempted', 'völlig_kostenloses_sporttreffen': 'exempted',
  'gänzlich_kostenlose_kunstveranstaltung': 'exempted', 'gänzlich_kostenloses_kunsttreffen': 'exempted',
  'völlig_kostenlose_kunstveranstaltung': 'exempted', 'horrorromane_verkaufserlöse': 'income',
  'gruselromane_verkaufserlöse': 'income', 'horrorroman_verkaufserlöse': 'income',
  'تكاليف_شراء_فؤوس_معدنيه': 'expense', 'metal_axes_purchase_costs': 'expense',
  'metalläxte_anschaffungskosten': 'expense', 'كل_مائه_وخمسين_شهر': 'every_150_months',
  'every_one_hundred_fifty_months': 'every_150_months', 'alle_einhundertfünfzig_monate': 'every_150_months',
  'كل_مائه_وتسعه_وأربعين_يوم': 'every_149_days', 'every_one_hundred_forty_nine_days': 'every_149_days',
  'alle_einhundertneunundvierzig_tage': 'every_149_days', 'كل_خمسه_وتمانين_سنه_وست_شهور': 'every_1026_months',
  'كل_خمسه_وثمانين_سنه_وست_شهور': 'every_1026_months', 'every_eighty_five_years_and_six_months': 'every_1026_months',
  'alle_fünfundachtzig_jahre_und_sechs_monate': 'every_1026_months',
};
// R158: قبضت مبلغ التجمع/اللقاء الترفيهي/التسلوي
// بالكامل re-billed (التشجيعي/التحفيزي R157 already
// read — neighbours), لسه فلوس الحصة ما اتدحرجتليش/ما
// اتزحلقتليش خالص owing (اتأرجحت/اتمايلت/swung kin
// already read — swapped), دفع تسعة وتمانين تمن
// الحصة بس partial, حضر بداية التجمع/اللقاء
// الترفيهي/التسلوي present, ما حضرش التجمع/اللقاء
// الترفيهي/التسلوي خالص absent, حصة لايف على لايف
// سايز/بيكسيب online (دايالباد/بلوي جينز R157
// already read — neighbours), وجاهية في مقر المدرسة
// الجابونية/الكونغولية offline (الكاميرونية probe
// held — swapped; الموريتانية/الغينية R157 already
// read — neighbours), اتقشع/اتفرك من جدول الحصص
// cancelled (اتجرف/scraped/weggefegt already read —
// swapped), تجمع/لقاء ترفيهي/تسلوي مجاني بالكامل
// exempt, Fantasyromane Verkaufserlöse/تكاليف شراء
// مجارف معدنية finance categories (Abenteuerromane/
// Detektivromane Verkaufserlöse already signed —
// neighbours), كل مائة وتسعة وأربعين شهر/مائة
// وثمانية وأربعين يوم/أربعة وتمانين سنة وست شهور
// frequencies.
const R158_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_الترفيهي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_الترفيهي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_الترفيهي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_الترفيهي_بالكامل': 'paid',
  'قبضت_مبلغ_التجمع_التسلوي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_التسلوي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_التسلوي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_التسلوي_بالكامل': 'paid',
  'collected_the_entertaining_gathering_amount_in_full': 'paid', 'received_the_entertaining_gathering_amount_in_full': 'paid',
  'collected_the_entertaining_meeting_amount_in_full': 'paid', 'received_the_entertaining_meeting_amount_in_full': 'paid',
  'collected_the_amusing_gathering_amount_in_full': 'paid', 'received_the_amusing_gathering_amount_in_full': 'paid',
  'collected_the_amusing_meeting_amount_in_full': 'paid', 'received_the_amusing_meeting_amount_in_full': 'paid',
  'unterhaltungstreffenbeitrag_komplett_bekommen': 'paid', 'unterhaltungsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'vergnügungstreffenbeitrag_komplett_bekommen': 'paid', 'vergnügungsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتدحرجتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتدحرجتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتزحلقتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتزحلقتليش_خالص': 'not_paid',
  'session_money_has_still_not_rolled_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_rolled_for_me_at_all': 'not_paid',
  'session_money_has_still_not_slid_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_slid_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgerollt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgerollt_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgerutscht_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgerutscht_worden': 'not_paid',
  'دفع_تسعه_وتمانين_تمن_الحصه_بس': 'partial', 'paid_an_eighty_ninth_of_the_lesson_price': 'partial',
  'nur_ein_neunundachtzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_بدايه_التجمع_الترفيهي': 'present',
  'حضر_بدايه_اللقاء_الترفيهي': 'present', 'حضر_بدايه_التجمع_التسلوي': 'present',
  'حضر_بدايه_اللقاء_التسلوي': 'present', 'حضر_من_لحظه_بدايه_التجمع_الترفيهي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_الترفيهي': 'present', 'حضر_من_لحظه_بدايه_التجمع_التسلوي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_التسلوي': 'present', 'present_from_the_moment_the_entertaining_gathering_started': 'present',
  'present_from_the_moment_the_entertaining_meeting_started': 'present', 'present_from_the_moment_the_amusing_gathering_started': 'present',
  'present_from_the_moment_the_amusing_meeting_started': 'present', 'ab_dem_moment_des_unterhaltungstreffenbeginns_anwesend': 'present',
  'ab_dem_moment_des_unterhaltungsbegegnungsbeginns_anwesend': 'present', 'ab_dem_moment_des_vergnügungstreffenbeginns_anwesend': 'present',
  'ab_dem_moment_des_vergnügungsbegegnungsbeginns_anwesend': 'present', 'ما_حضرش_التجمع_الترفيهي_خالص': 'absent',
  'ما_حضرش_اللقاء_الترفيهي_خالص': 'absent', 'ما_حضرش_التجمع_التسلوي_خالص': 'absent',
  'ما_حضرش_اللقاء_التسلوي_خالص': 'absent', 'ما_حضرش_التجمع_الترفيهي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_الترفيهي_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_التسلوي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_التسلوي_النهارده_خالص': 'absent', 'did_not_attend_the_entertaining_gathering_at_all_today': 'absent',
  'did_not_attend_the_entertaining_meeting_at_all_today': 'absent', 'did_not_attend_the_amusing_gathering_at_all_today': 'absent',
  'did_not_attend_the_amusing_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_unterhaltungsveranstaltung': 'absent',
  'war_überhaupt_nicht_beim_heutigen_unterhaltungstreffen': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_vergnügungsveranstaltung': 'absent',
  'war_überhaupt_nicht_beim_heutigen_vergnügungstreffen': 'absent', 'حصه_لايف_علي_لايف_سايز': 'online',
  'حصه_لايف_علي_بيكسيب': 'online', 'حصه_مباشره_عبر_تطبيق_لايف_سايز': 'online',
  'درس_لايف_عبر_تطبيق_بيكسيب': 'online', 'حصه_مباشره_علي_لايفسايز': 'online',
  'درس_مباشر_علي_بيكسيب': 'online', 'حصه_مباشره_علي_بيكسيب': 'online',
  'درس_مباشر_علي_لايف_سايز': 'online', 'درس_لايف_عبر_تطبيق_لايفسايز': 'online',
  'حصه_لايف_عبر_تطبيق_بيكسيب': 'online', 'live_lesson_via_the_lifesize_app': 'online',
  'online_lesson_via_pexip_app': 'online', 'live_lesson_via_lifesize': 'online',
  'online_lesson_via_the_pexip_app': 'online', 'live_lesson_via_pexip': 'online',
  'online_lesson_via_the_lifesize_app': 'online', 'online_stunde_über_lifesize_app': 'online',
  'live_stunde_über_die_pexip_app': 'online', 'live_stunde_über_lifesize_app': 'online',
  'online_stunde_über_die_pexip_app': 'online', 'وجاهيه_في_مقر_المدرسه_الجابونيه': 'offline',
  'حضوري_في_مقر_المدرسه_الجابونيه': 'offline', 'وجاهيه_في_مقر_المدرسه_الكونغوليه': 'offline',
  'حضوري_في_مقر_المدرسه_الكونغوليه': 'offline', 'face_to_face_at_the_gabonese_school': 'offline',
  'präsenz_in_der_gabunischen_schule': 'offline', 'face_to_face_at_the_congolese_school': 'offline',
  'präsenz_in_der_kongolesischen_schule': 'offline', 'اتقشع_من_جدول_الحصص': 'cancelled',
  'اتفرك_من_جدول_الحصص': 'cancelled', 'was_brushed_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_abgeschabt_worden': 'cancelled', 'was_scrubbed_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_abgekratzt_worden': 'cancelled', 'تجمع_ترفيهي_مجاني_بالكامل': 'exempted',
  'لقاء_ترفيهي_مجاني_بالكامل': 'exempted', 'تجمع_تسلوي_مجاني_بالكامل': 'exempted',
  'لقاء_تسلوي_مجاني_بالكامل': 'exempted', 'completely_free_entertaining_gathering': 'exempted',
  'wholly_free_entertaining_gathering': 'exempted', 'completely_free_entertaining_meeting': 'exempted',
  'wholly_free_entertaining_meeting': 'exempted', 'completely_free_amusing_gathering': 'exempted',
  'wholly_free_amusing_gathering': 'exempted', 'completely_free_amusing_meeting': 'exempted',
  'wholly_free_amusing_meeting': 'exempted', 'völlig_kostenlose_unterhaltungsveranstaltung': 'exempted',
  'gänzlich_kostenloses_unterhaltungstreffen': 'exempted', 'völlig_kostenloses_unterhaltungstreffen': 'exempted',
  'gänzlich_kostenlose_vergnügungsveranstaltung': 'exempted', 'gänzlich_kostenloses_vergnügungstreffen': 'exempted',
  'völlig_kostenlose_vergnügungsveranstaltung': 'exempted', 'fantasyromane_verkaufserlöse': 'income',
  'fantastische_romane_verkaufserlöse': 'income', 'fantasyroman_verkaufserlöse': 'income',
  'تكاليف_شراء_مجارف_معدنيه': 'expense', 'metal_shovels_purchase_costs': 'expense',
  'metallschaufeln_anschaffungskosten': 'expense', 'كل_مائه_وتسعه_وأربعين_شهر': 'every_149_months',
  'every_one_hundred_forty_nine_months': 'every_149_months', 'alle_einhundertneunundvierzig_monate': 'every_149_months',
  'كل_مائه_وثمانيه_وأربعين_يوم': 'every_148_days', 'every_one_hundred_forty_eight_days': 'every_148_days',
  'alle_einhundertachtundvierzig_tage': 'every_148_days', 'كل_أربعه_وتمانين_سنه_وست_شهور': 'every_1014_months',
  'كل_أربعه_وثمانين_سنه_وست_شهور': 'every_1014_months', 'every_eighty_four_years_and_six_months': 'every_1014_months',
  'alle_vierundachtzig_jahre_und_sechs_monate': 'every_1014_months',
};
// R157: قبضت مبلغ التجمع/اللقاء التشجيعي بالكامل
// re-billed (التحفيزي/الترحيبي R156 already read —
// neighbours), لسه فلوس الحصة ما اتأرجحتليش/ما
// اتمايلتليش خالص owing (اتزلزلت/اتهزت/rocked kin
// already read — swapped), دفع تمانية وتمانين تمن
// الحصة بس partial, حضر بداية التجمع/اللقاء
// التشجيعي present, ما حضرش التجمع/اللقاء
// التشجيعي خالص absent, حصة لايف على دايالباد/
// بلوي جينز online (بلوجينز/bluejeans/جو تو R156
// already read — neighbours), وجاهية في مقر المدرسة
// الموريتانية/الغينية offline (السنغالية probe held
// — swapped; المالاوية/الليسوتية R156 already read
// — neighbours), اتقلع/اتجذب من جدول الحصص
// cancelled (اتفكك/اتحلل R156 already read —
// swapped), تجمع/لقاء تشجيعي مجاني بالكامل exempt,
// Detektivromane Verkaufserlöse/تكاليف شراء معاول
// معدنية finance categories (Piratenromane
// Verkaufserlöse already signed — neighbour), كل
// مائة وثمانية وأربعين شهر/مائة وسبعة وأربعين
// يوم/تلاتة وتمانين سنة وست شهور frequencies.
const R157_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_التشجيعي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_التشجيعي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_التشجيعي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_التشجيعي_بالكامل': 'paid',
  'collected_the_encouraging_gathering_amount_in_full': 'paid', 'received_the_encouraging_gathering_amount_in_full': 'paid',
  'collected_the_encouraging_meeting_amount_in_full': 'paid', 'received_the_encouraging_meeting_amount_in_full': 'paid',
  'ermutigungstreffenbeitrag_komplett_bekommen': 'paid', 'ermutigungsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتأرجحتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتأرجحتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتمايلتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتمايلتليش_خالص': 'not_paid',
  'session_money_has_still_not_swung_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_swung_for_me_at_all': 'not_paid',
  'session_money_has_still_not_wobbled_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_wobbled_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgeschwungen_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgeschwungen_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgewankt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgewankt_worden': 'not_paid',
  'دفع_تمانيه_وتمانين_تمن_الحصه_بس': 'partial', 'paid_an_eighty_eighth_of_the_lesson_price': 'partial',
  'nur_ein_achtundachtzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_بدايه_التجمع_التشجيعي': 'present',
  'حضر_بدايه_اللقاء_التشجيعي': 'present', 'حضر_من_لحظه_بدايه_التجمع_التشجيعي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_التشجيعي': 'present', 'present_from_the_moment_the_encouraging_gathering_started': 'present',
  'present_from_the_moment_the_encouraging_meeting_started': 'present', 'ab_dem_moment_des_ermutigungstreffenbeginns_anwesend': 'present',
  'ab_dem_moment_des_ermutigungsbegegnungsbeginns_anwesend': 'present', 'ab_dem_moment_des_motivationstreffenbeginns_anwesend': 'present',
  'ab_dem_moment_des_motivationsbegegnungsbeginns_anwesend': 'present', 'ما_حضرش_التجمع_التشجيعي_خالص': 'absent',
  'ما_حضرش_اللقاء_التشجيعي_خالص': 'absent', 'ما_حضرش_التجمع_التشجيعي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_التشجيعي_النهارده_خالص': 'absent', 'did_not_attend_the_encouraging_gathering_at_all_today': 'absent',
  'did_not_attend_the_encouraging_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_ermutigungsveranstaltung': 'absent',
  'war_überhaupt_nicht_beim_heutigen_ermutigungstreffen': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_motivationsveranstaltung': 'absent',
  'war_überhaupt_nicht_beim_heutigen_motivationstreffen': 'absent', 'حصه_لايف_علي_دايالباد': 'online',
  'حصه_لايف_علي_بلوي_جينز': 'online', 'حصه_مباشره_عبر_تطبيق_دايال_باد': 'online',
  'درس_لايف_عبر_تطبيق_بلوي_جينز': 'online', 'حصه_مباشره_علي_دايالباد': 'online',
  'درس_مباشر_علي_بلوي_جينز': 'online', 'حصه_مباشره_علي_دايال_باد': 'online',
  'درس_مباشر_علي_دايالباد': 'online', 'درس_لايف_عبر_تطبيق_دايالباد': 'online',
  'حصه_لايف_عبر_تطبيق_بلوي_جينز': 'online', 'live_lesson_via_the_dialpad_app': 'online',
  'online_lesson_via_dialpad_app': 'online', 'live_lesson_via_dialpad_app': 'online',
  'online_lesson_via_the_dialpad_app': 'online', 'online_stunde_über_dialpad_app': 'online',
  'live_stunde_über_die_dialpad_app': 'online', 'live_stunde_über_dialpad_app': 'online',
  'online_stunde_über_die_dialpad_app': 'online', 'وجاهيه_في_مقر_المدرسه_الموريتانيه': 'offline',
  'حضوري_في_مقر_المدرسه_الموريتانيه': 'offline', 'وجاهيه_في_مقر_المدرسه_الغينيه': 'offline',
  'حضوري_في_مقر_المدرسه_الغينيه': 'offline', 'face_to_face_at_the_mauritanian_school': 'offline',
  'präsenz_in_der_mauretanischen_schule': 'offline', 'face_to_face_at_the_guinean_school': 'offline',
  'präsenz_in_der_guineischen_schule': 'offline', 'اتقلع_من_جدول_الحصص': 'cancelled',
  'اتجذب_من_جدول_الحصص': 'cancelled', 'was_levered_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_herausgelöst_worden': 'cancelled', 'was_wrenched_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_herausgezwängt_worden': 'cancelled', 'تجمع_تشجيعي_مجاني_بالكامل': 'exempted',
  'لقاء_تشجيعي_مجاني_بالكامل': 'exempted', 'completely_free_encouraging_gathering': 'exempted',
  'wholly_free_encouraging_gathering': 'exempted', 'completely_free_encouraging_meeting': 'exempted',
  'wholly_free_encouraging_meeting': 'exempted', 'völlig_kostenlose_ermutigungsveranstaltung': 'exempted',
  'gänzlich_kostenloses_ermutigungstreffen': 'exempted', 'völlig_kostenloses_ermutigungstreffen': 'exempted',
  'gänzlich_kostenlose_motivationsveranstaltung': 'exempted', 'gänzlich_kostenloses_motivationstreffen': 'exempted',
  'völlig_kostenlose_motivationsveranstaltung': 'exempted', 'detektivromane_verkaufserlöse': 'income',
  'detektivische_romane_verkaufserlöse': 'income', 'detektivroman_verkaufserlöse': 'income',
  'تكاليف_شراء_معاول_معدنيه': 'expense', 'metal_pickaxes_purchase_costs': 'expense',
  'metallspitzhacken_anschaffungskosten': 'expense', 'كل_مائه_وثمانيه_وأربعين_شهر': 'every_148_months',
  'every_one_hundred_forty_eight_months': 'every_148_months', 'alle_einhundertachtundvierzig_monate': 'every_148_months',
  'كل_مائه_وسبعه_وأربعين_يوم': 'every_147_days', 'every_one_hundred_forty_seven_days': 'every_147_days',
  'alle_einhundertsiebenundvierzig_tage': 'every_147_days', 'كل_تلاته_وتمانين_سنه_وست_شهور': 'every_1002_months',
  'كل_ثلاثه_وثمانين_سنه_وست_شهور': 'every_1002_months', 'every_eighty_three_years_and_six_months': 'every_1002_months',
  'alle_dreiundachtzig_jahre_und_sechs_monate': 'every_1002_months',
};
// R156: قبضت مبلغ التجمع/اللقاء الترحيبي/الاستقبالي
// بالكامل re-billed (التكريمي/الاحتفالي R155 already
// read — neighbours), لسه فلوس الحصة ما اتزلزلتليش/ما
// اتهزتليش خالص owing (اترجفت/اترجرجت/quaked kin
// already read — swapped), دفع سبعة وتمانين تمن الحصة
// بس partial, حضر بداية التجمع/اللقاء
// الترحيبي/الاستقبالي present, ما حضرش التجمع/اللقاء
// الترحيبي/الاستقبالي خالص absent, حصة لايف على جو
// تو/ستارليف online (تشايم/رينجسنترال R155 already
// read — neighbours), وجاهية في مقر المدرسة
// المالاوية/الليسوتية offline (البوتسوانية/الناميبية
// R155 already read — neighbours), اتفكك/اتحلل من
// جدول الحصص cancelled (اتنسل/اتفتل R155 already
// read — swapped), تجمع/لقاء ترحيبي/استقبالي مجاني
// بالكامل exempt, Piratenromane Verkaufserlöse/
// تكاليف شراء مناجل معدنية finance categories
// (Westernromane Verkaufserlöse already signed —
// neighbour), كل مائة وسبعة وأربعين شهر/مائة وستة
// وأربعين يوم/اتنين وتمانين سنة وست شهور frequencies.
const R156_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_الترحيبي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_الترحيبي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_الترحيبي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_الترحيبي_بالكامل': 'paid',
  'قبضت_مبلغ_التجمع_الاستقبالي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_الاستقبالي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_الاستقبالي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_الاستقبالي_بالكامل': 'paid',
  'collected_the_welcoming_gathering_amount_in_full': 'paid', 'received_the_welcoming_gathering_amount_in_full': 'paid',
  'collected_the_welcoming_meeting_amount_in_full': 'paid', 'received_the_welcoming_meeting_amount_in_full': 'paid',
  'collected_the_reception_gathering_amount_in_full': 'paid', 'received_the_reception_gathering_amount_in_full': 'paid',
  'collected_the_reception_meeting_amount_in_full': 'paid', 'received_the_reception_meeting_amount_in_full': 'paid',
  'willkommenstreffenbeitrag_komplett_bekommen': 'paid', 'willkommensbegegnungsbeitrag_komplett_bekommen': 'paid',
  'empfangstreffenbeitrag_komplett_bekommen': 'paid', 'empfangsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتزلزلتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتزلزلتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتهزتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتهزتليش_خالص': 'not_paid',
  'session_money_has_still_not_rocked_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_rocked_for_me_at_all': 'not_paid',
  'session_money_has_still_not_swayed_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_swayed_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgeschwankt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgeschwankt_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgependelt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgependelt_worden': 'not_paid',
  'دفع_سبعه_وتمانين_تمن_الحصه_بس': 'partial', 'paid_an_eighty_seventh_of_the_lesson_price': 'partial',
  'nur_ein_siebenundachtzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_بدايه_التجمع_الترحيبي': 'present',
  'حضر_بدايه_اللقاء_الترحيبي': 'present', 'حضر_بدايه_التجمع_الاستقبالي': 'present',
  'حضر_بدايه_اللقاء_الاستقبالي': 'present', 'حضر_من_لحظه_بدايه_التجمع_الترحيبي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_الترحيبي': 'present', 'حضر_من_لحظه_بدايه_التجمع_الاستقبالي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_الاستقبالي': 'present', 'present_from_the_moment_the_welcoming_gathering_started': 'present',
  'present_from_the_moment_the_welcoming_meeting_started': 'present', 'present_from_the_moment_the_reception_gathering_started': 'present',
  'present_from_the_moment_the_reception_meeting_started': 'present', 'ab_dem_moment_des_willkommenstreffenbeginns_anwesend': 'present',
  'ab_dem_moment_des_willkommensbegegnungsbeginns_anwesend': 'present', 'ab_dem_moment_des_empfangstreffenbeginns_anwesend': 'present',
  'ab_dem_moment_des_empfangsbegegnungsbeginns_anwesend': 'present', 'ما_حضرش_التجمع_الترحيبي_خالص': 'absent',
  'ما_حضرش_اللقاء_الترحيبي_خالص': 'absent', 'ما_حضرش_التجمع_الاستقبالي_خالص': 'absent',
  'ما_حضرش_اللقاء_الاستقبالي_خالص': 'absent', 'ما_حضرش_التجمع_الترحيبي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_الترحيبي_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_الاستقبالي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_الاستقبالي_النهارده_خالص': 'absent', 'did_not_attend_the_welcoming_gathering_at_all_today': 'absent',
  'did_not_attend_the_welcoming_meeting_at_all_today': 'absent', 'did_not_attend_the_reception_gathering_at_all_today': 'absent',
  'did_not_attend_the_reception_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_willkommensveranstaltung': 'absent',
  'war_überhaupt_nicht_beim_heutigen_willkommenstreffen': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_empfangsveranstaltung': 'absent',
  'war_überhaupt_nicht_beim_heutigen_empfangstreffen': 'absent', 'حصه_لايف_علي_جو_تو': 'online',
  'حصه_لايف_علي_ستارليف': 'online', 'حصه_مباشره_عبر_تطبيق_جو_تو': 'online',
  'درس_لايف_عبر_تطبيق_ستار_ليف': 'online', 'حصه_مباشره_علي_جو_تو_ميتينج': 'online',
  'درس_مباشر_علي_ستارليف': 'online', 'حصه_مباشره_علي_ستار_ليف': 'online',
  'درس_مباشر_علي_جو_تو': 'online', 'درس_لايف_عبر_تطبيق_جو_تو_ميتينج': 'online',
  'حصه_لايف_عبر_تطبيق_ستارليف': 'online', 'live_lesson_via_the_goto_app': 'online',
  'online_lesson_via_goto_meeting': 'online', 'live_lesson_via_goto_meeting_app': 'online',
  'online_lesson_via_the_goto_meeting_app': 'online', 'live_lesson_via_starleaf': 'online',
  'online_lesson_via_starleaf_app': 'online', 'live_lesson_via_the_starleaf_app': 'online',
  'online_lesson_via_the_starleaf_app': 'online', 'online_stunde_über_goto_app': 'online',
  'live_stunde_über_die_starleaf_app': 'online', 'live_stunde_über_goto_meeting_app': 'online',
  'online_stunde_über_starleaf_app': 'online', 'وجاهيه_في_مقر_المدرسه_المالاويه': 'offline',
  'حضوري_في_مقر_المدرسه_المالاويه': 'offline', 'وجاهيه_في_مقر_المدرسه_الليسوتيه': 'offline',
  'حضوري_في_مقر_المدرسه_الليسوتيه': 'offline', 'face_to_face_at_the_malawian_school': 'offline',
  'präsenz_in_der_malawischen_schule': 'offline', 'face_to_face_at_the_lesotho_school': 'offline',
  'präsenz_in_der_lesothischen_schule': 'offline', 'اتفكك_من_جدول_الحصص': 'cancelled',
  'اتحلل_من_جدول_الحصص': 'cancelled', 'was_disentangled_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_entwirrt_worden': 'cancelled', 'was_unwound_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_abgewickelt_worden': 'cancelled', 'تجمع_ترحيبي_مجاني_بالكامل': 'exempted',
  'لقاء_ترحيبي_مجاني_بالكامل': 'exempted', 'تجمع_استقبالي_مجاني_بالكامل': 'exempted',
  'لقاء_استقبالي_مجاني_بالكامل': 'exempted', 'completely_free_welcoming_gathering': 'exempted',
  'wholly_free_welcoming_gathering': 'exempted', 'completely_free_welcoming_meeting': 'exempted',
  'wholly_free_welcoming_meeting': 'exempted', 'completely_free_reception_gathering': 'exempted',
  'wholly_free_reception_gathering': 'exempted', 'completely_free_reception_meeting': 'exempted',
  'wholly_free_reception_meeting': 'exempted', 'völlig_kostenlose_willkommensveranstaltung': 'exempted',
  'gänzlich_kostenloses_willkommenstreffen': 'exempted', 'völlig_kostenloses_willkommenstreffen': 'exempted',
  'gänzlich_kostenlose_empfangsveranstaltung': 'exempted', 'völlig_kostenloses_empfangstreffen': 'exempted',
  'piratenromane_verkaufserlöse': 'income', 'piratische_romane_verkaufserlöse': 'income',
  'piratenroman_verkaufserlöse': 'income', 'تكاليف_شراء_مناجل_معدنيه': 'expense',
  'metal_sickles_purchase_costs': 'expense', 'metallsicheln_anschaffungskosten': 'expense',
  'كل_مائه_وسبعه_وأربعين_شهر': 'every_147_months', 'every_one_hundred_forty_seven_months': 'every_147_months',
  'alle_einhundertsiebenundvierzig_monate': 'every_147_months', 'كل_مائه_وسته_وأربعين_يوم': 'every_146_days',
  'every_one_hundred_forty_six_days': 'every_146_days', 'alle_einhundertsechsundvierzig_tage': 'every_146_days',
  'كل_اتنين_وتمانين_سنه_وست_شهور': 'every_990_months', 'كل_اثنين_وثمانين_سنه_وست_شهور': 'every_990_months',
  'every_eighty_two_years_and_six_months': 'every_990_months', 'alle_zweiundachtzig_jahre_und_sechs_monate': 'every_990_months',
};
// R155: قبضت مبلغ التجمع/اللقاء التكريمي/الاحتفالي
// بالكامل re-billed (الوداعي/التوديعي R154 already
// read — neighbours), لسه فلوس الحصة ما اترجفتليش/ما
// اترجرجتليش خالص owing (اتنفضت/اتهزهزت/quivered kin
// already read — swapped), دفع ستة وتمانين تمن الحصة
// بس partial, حضر بداية التجمع/اللقاء
// التكريمي/الاحتفالي present, ما حضرش التجمع/اللقاء
// التكريمي/الاحتفالي خالص absent, حصة لايف على
// تشايم/رينجسنترال online (على رينج سنترال/bare chime/
// ringcentral app already read — swapped), وجاهية في
// مقر المدرسة البوتسوانية/الناميبية offline
// (الزامبية/الزيمبابوية R154 already read —
// neighbours), اتنسل/اتفتل من جدول الحصص cancelled
// (اتمط/اتشد R154 already read — swapped), تجمع/لقاء
// تكريمي/احتفالي مجاني بالكامل exempt,
// Westernromane Verkaufserlöse/تكاليف شراء كماشات
// معدنية finance categories (Abenteuerromane
// Verkaufserlöse already signed — neighbour), كل مائة
// وستة وأربعين شهر/مائة وخمسة وأربعين يوم/واحد
// وتمانين سنة وست شهور frequencies.
const R155_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_التكريمي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_التكريمي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_التكريمي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_التكريمي_بالكامل': 'paid',
  'قبضت_مبلغ_التجمع_الاحتفالي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_الاحتفالي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_الاحتفالي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_الاحتفالي_بالكامل': 'paid',
  'collected_the_honorary_gathering_amount_in_full': 'paid', 'received_the_honorary_gathering_amount_in_full': 'paid',
  'collected_the_honorary_meeting_amount_in_full': 'paid', 'received_the_honorary_meeting_amount_in_full': 'paid',
  'collected_the_celebratory_gathering_amount_in_full': 'paid', 'received_the_celebratory_gathering_amount_in_full': 'paid',
  'collected_the_celebratory_meeting_amount_in_full': 'paid', 'received_the_celebratory_meeting_amount_in_full': 'paid',
  'ehrungstreffenbeitrag_komplett_bekommen': 'paid', 'ehrungsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'feiertreffenbeitrag_komplett_bekommen': 'paid', 'feierbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اترجفتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اترجفتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اترجرجتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اترجرجتليش_خالص': 'not_paid',
  'session_money_has_still_not_quaked_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_quaked_for_me_at_all': 'not_paid',
  'session_money_has_still_not_jolted_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_jolted_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgebebt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgebebt_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgewackelt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgewackelt_worden': 'not_paid',
  'دفع_سته_وتمانين_تمن_الحصه_بس': 'partial', 'paid_an_eighty_sixth_of_the_lesson_price': 'partial',
  'nur_ein_sechsundachtzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_بدايه_التجمع_التكريمي': 'present',
  'حضر_بدايه_اللقاء_التكريمي': 'present', 'حضر_بدايه_التجمع_الاحتفالي': 'present',
  'حضر_بدايه_اللقاء_الاحتفالي': 'present', 'حضر_من_لحظه_بدايه_التجمع_التكريمي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_التكريمي': 'present', 'حضر_من_لحظه_بدايه_التجمع_الاحتفالي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_الاحتفالي': 'present', 'present_from_the_moment_the_honorary_gathering_started': 'present',
  'present_from_the_moment_the_honorary_meeting_started': 'present', 'present_from_the_moment_the_celebratory_gathering_started': 'present',
  'present_from_the_moment_the_celebratory_meeting_started': 'present', 'ab_dem_moment_des_ehrungstreffenbeginns_anwesend': 'present',
  'ab_dem_moment_des_ehrungsbegegnungsbeginns_anwesend': 'present', 'ab_dem_moment_des_feiertreffenbeginns_anwesend': 'present',
  'ab_dem_moment_des_feierbegegnungsbeginns_anwesend': 'present', 'ما_حضرش_التجمع_التكريمي_خالص': 'absent',
  'ما_حضرش_اللقاء_التكريمي_خالص': 'absent', 'ما_حضرش_التجمع_الاحتفالي_خالص': 'absent',
  'ما_حضرش_اللقاء_الاحتفالي_خالص': 'absent', 'ما_حضرش_التجمع_التكريمي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_التكريمي_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_الاحتفالي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_الاحتفالي_النهارده_خالص': 'absent', 'did_not_attend_the_honorary_gathering_at_all_today': 'absent',
  'did_not_attend_the_honorary_meeting_at_all_today': 'absent', 'did_not_attend_the_celebratory_gathering_at_all_today': 'absent',
  'did_not_attend_the_celebratory_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_ehrungsveranstaltung': 'absent',
  'war_überhaupt_nicht_beim_heutigen_ehrungstreffen': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_feierveranstaltung': 'absent',
  'war_überhaupt_nicht_beim_heutigen_feiertreffen': 'absent', 'حصه_لايف_علي_تشايم': 'online',
  'حصه_لايف_علي_رينجسنترال': 'online', 'حصه_مباشره_عبر_تطبيق_تشايم': 'online',
  'درس_لايف_عبر_تطبيق_تشايم': 'online', 'حصه_مباشره_علي_تشايم': 'online',
  'درس_مباشر_علي_تشايم': 'online', 'درس_لايف_عبر_تطبيق_رينج_سنترال': 'online',
  'حصه_مباشره_علي_رينج_سنترال': 'online', 'درس_مباشر_علي_رينج_سنترال': 'online',
  'حصه_لايف_عبر_تطبيق_رينجسنترال': 'online', 'live_lesson_via_the_chime_app': 'online',
  'online_lesson_via_chime_app': 'online', 'live_lesson_via_chime_app': 'online',
  'online_lesson_via_the_chime_app': 'online', 'live_lesson_via_amazon_chime': 'online',
  'online_lesson_via_amazon_chime': 'online', 'live_lesson_via_the_amazon_chime_app': 'online',
  'online_lesson_via_the_amazon_chime_app': 'online', 'online_stunde_über_chime_app': 'online',
  'live_stunde_über_die_chime_app': 'online', 'live_stunde_über_chime_app': 'online',
  'online_stunde_über_die_chime_app': 'online', 'وجاهيه_في_مقر_المدرسه_البوتسوانيه': 'offline',
  'حضوري_في_مقر_المدرسه_البوتسوانيه': 'offline', 'وجاهيه_في_مقر_المدرسه_الناميبيه': 'offline',
  'حضوري_في_مقر_المدرسه_الناميبيه': 'offline', 'face_to_face_at_the_botswanan_school': 'offline',
  'präsenz_in_der_botsuanischen_schule': 'offline', 'face_to_face_at_the_namibian_school': 'offline',
  'präsenz_in_der_namibischen_schule': 'offline', 'اتنسل_من_جدول_الحصص': 'cancelled',
  'اتفتل_من_جدول_الحصص': 'cancelled', 'was_unraveled_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_aufgefasert_worden': 'cancelled', 'was_untwisted_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_aufgedreht_worden': 'cancelled', 'تجمع_تكريمي_مجاني_بالكامل': 'exempted',
  'لقاء_تكريمي_مجاني_بالكامل': 'exempted', 'تجمع_احتفالي_مجاني_بالكامل': 'exempted',
  'لقاء_احتفالي_مجاني_بالكامل': 'exempted', 'completely_free_honorary_gathering': 'exempted',
  'wholly_free_honorary_gathering': 'exempted', 'completely_free_honorary_meeting': 'exempted',
  'wholly_free_honorary_meeting': 'exempted', 'completely_free_celebratory_gathering': 'exempted',
  'wholly_free_celebratory_gathering': 'exempted', 'completely_free_celebratory_meeting': 'exempted',
  'wholly_free_celebratory_meeting': 'exempted', 'völlig_kostenlose_ehrungsveranstaltung': 'exempted',
  'gänzlich_kostenloses_ehrungstreffen': 'exempted', 'völlig_kostenloses_ehrungstreffen': 'exempted',
  'gänzlich_kostenlose_feierveranstaltung': 'exempted', 'völlig_kostenloses_feiertreffen': 'exempted',
  'westernromane_verkaufserlöse': 'income', 'westliche_romane_verkaufserlöse': 'income',
  'westernroman_verkaufserlöse': 'income', 'تكاليف_شراء_كماشات_معدنيه': 'expense',
  'metal_pliers_purchase_costs': 'expense', 'metallzangen_anschaffungskosten': 'expense',
  'كل_مائه_وسته_وأربعين_شهر': 'every_146_months', 'every_one_hundred_forty_six_months': 'every_146_months',
  'alle_einhundertsechsundvierzig_monate': 'every_146_months', 'كل_مائه_وخمسه_وأربعين_يوم': 'every_145_days',
  'every_one_hundred_forty_five_days': 'every_145_days', 'alle_einhundertfünfundvierzig_tage': 'every_145_days',
  'كل_واحد_وتمانين_سنه_وست_شهور': 'every_978_months', 'كل_واحد_وثمانين_سنه_وست_شهور': 'every_978_months',
  'every_eighty_one_years_and_six_months': 'every_978_months', 'alle_einundachtzig_jahre_und_sechs_monate': 'every_978_months',
};
// R154: قبضت مبلغ التجمع/اللقاء الوداعي/التوديعي
// بالكامل re-billed (الختامي/النهائي R153 already
// read — neighbours), لسه فلوس الحصة ما اتنفضتليش/ما
// اتهزهزتليش خالص owing (اترعشت/اتخفقت/trembled kin
// hervoraufgeflimmert already read — swapped), دفع
// خمسة وتمانين تمن الحصة بس partial, حضر بداية
// التجمع/اللقاء الوداعي/التوديعي present, ما حضرش
// التجمع/اللقاء الوداعي/التوديعي خالص absent, حصة
// لايف على ويرباي/ايت باي ايت online (عبر تطبيق
// ويرباي/bare whereby already read — swapped),
// وجاهية في مقر المدرسة الزامبية/الزيمبابوية
// offline (الموزمبيقية/الأنجولية R153 already read —
// neighbours), اتمط/اتشد من جدول الحصص cancelled
// (اتكشط R153 already read — swapped), تجمع/لقاء
// وداعي/توديعي مجاني بالكامل exempt,
// Kriminalromane Verkaufserlöse/تكاليف شراء مفكات
// معدنية finance categories (عوائد روايات بوليسية/
// crime novels already signed — neighbours), كل مائة
// وخمسة وأربعين شهر/مائة وأربعة وأربعين يوم/تمانين
// سنة وست شهور frequencies.
const R154_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_الوداعي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_الوداعي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_الوداعي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_الوداعي_بالكامل': 'paid',
  'قبضت_مبلغ_التجمع_التوديعي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_التوديعي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_التوديعي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_التوديعي_بالكامل': 'paid',
  'collected_the_farewell_gathering_amount_in_full': 'paid', 'received_the_farewell_gathering_amount_in_full': 'paid',
  'collected_the_farewell_meeting_amount_in_full': 'paid', 'received_the_farewell_meeting_amount_in_full': 'paid',
  'collected_the_valedictory_gathering_amount_in_full': 'paid', 'received_the_valedictory_gathering_amount_in_full': 'paid',
  'collected_the_valedictory_meeting_amount_in_full': 'paid', 'received_the_valedictory_meeting_amount_in_full': 'paid',
  'abschiedstreffenbeitrag_komplett_bekommen': 'paid', 'abschiedsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'verabschiedungstreffenbeitrag_komplett_bekommen': 'paid', 'verabschiedungsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتنفضتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتنفضتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتهزهزتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتهزهزتليش_خالص': 'not_paid',
  'session_money_has_still_not_trembled_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_trembled_for_me_at_all': 'not_paid',
  'session_money_has_still_not_shuddered_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_shuddered_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgezittert_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgezittert_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgeschauert_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgeschauert_worden': 'not_paid',
  'دفع_خمسه_وتمانين_تمن_الحصه_بس': 'partial', 'paid_an_eighty_fifth_of_the_lesson_price': 'partial',
  'nur_ein_fünfundachtzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_بدايه_التجمع_الوداعي': 'present',
  'حضر_بدايه_اللقاء_الوداعي': 'present', 'حضر_بدايه_التجمع_التوديعي': 'present',
  'حضر_بدايه_اللقاء_التوديعي': 'present', 'حضر_من_لحظه_بدايه_التجمع_الوداعي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_الوداعي': 'present', 'حضر_من_لحظه_بدايه_التجمع_التوديعي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_التوديعي': 'present', 'present_from_the_moment_the_farewell_gathering_started': 'present',
  'present_from_the_moment_the_farewell_meeting_started': 'present', 'present_from_the_moment_the_valedictory_gathering_started': 'present',
  'present_from_the_moment_the_valedictory_meeting_started': 'present', 'ab_dem_moment_des_abschiedstreffenbeginns_anwesend': 'present',
  'ab_dem_moment_des_abschiedsbegegnungsbeginns_anwesend': 'present', 'ab_dem_moment_des_verabschiedungstreffenbeginns_anwesend': 'present',
  'ab_dem_moment_des_verabschiedungsbegegnungsbeginns_anwesend': 'present', 'ما_حضرش_التجمع_الوداعي_خالص': 'absent',
  'ما_حضرش_اللقاء_الوداعي_خالص': 'absent', 'ما_حضرش_التجمع_التوديعي_خالص': 'absent',
  'ما_حضرش_اللقاء_التوديعي_خالص': 'absent', 'ما_حضرش_التجمع_الوداعي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_الوداعي_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_التوديعي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_التوديعي_النهارده_خالص': 'absent', 'did_not_attend_the_farewell_gathering_at_all_today': 'absent',
  'did_not_attend_the_farewell_meeting_at_all_today': 'absent', 'did_not_attend_the_valedictory_gathering_at_all_today': 'absent',
  'did_not_attend_the_valedictory_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_abschiedsveranstaltung': 'absent',
  'war_überhaupt_nicht_beim_heutigen_abschiedstreffen': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_verabschiedungsveranstaltung': 'absent',
  'war_überhaupt_nicht_beim_heutigen_verabschiedungstreffen': 'absent', 'حصه_لايف_علي_ويرباي': 'online',
  'حصه_لايف_علي_ايت_باي_ايت': 'online', 'حصه_مباشره_عبر_تطبيق_ايت_باي_ايت': 'online',
  'درس_لايف_عبر_تطبيق_ايت_باي_ايت': 'online', 'حصه_مباشره_علي_ايت_باي_ايت': 'online',
  'درس_مباشر_علي_ايت_باي_ايت': 'online', 'حصه_لايف_عبر_تطبيق_ايت_باي_ايت': 'online',
  'live_lesson_via_the_whereby_app': 'online', 'online_lesson_via_whereby_app': 'online',
  'live_lesson_via_8x8_app': 'online', 'online_lesson_via_8x8_app': 'online',
  'live_lesson_via_the_8x8_app': 'online', 'online_lesson_via_the_8x8_app': 'online',
  'live_lesson_via_8x8': 'online', 'online_stunde_über_whereby_app': 'online',
  'live_stunde_über_die_whereby_app': 'online', 'live_stunde_über_8x8_app': 'online',
  'online_stunde_über_die_8x8_app': 'online', 'وجاهيه_في_مقر_المدرسه_الزامبيه': 'offline',
  'حضوري_في_مقر_المدرسه_الزامبيه': 'offline', 'face_to_face_at_the_zambian_school': 'offline',
  'präsenz_in_der_sambischen_schule': 'offline', 'وجاهيه_في_مقر_المدرسه_الزيمبابويه': 'offline',
  'حضوري_في_مقر_المدرسه_الزيمبابويه': 'offline', 'face_to_face_at_the_zimbabwean_school': 'offline',
  'präsenz_in_der_simbabwischen_schule': 'offline', 'اتمط_من_جدول_الحصص': 'cancelled',
  'اتشد_من_جدول_الحصص': 'cancelled', 'was_stretched_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_gedehnt_worden': 'cancelled', 'was_pulled_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_gezogen_worden': 'cancelled', 'تجمع_وداعي_مجاني_بالكامل': 'exempted',
  'لقاء_وداعي_مجاني_بالكامل': 'exempted', 'تجمع_توديعي_مجاني_بالكامل': 'exempted',
  'لقاء_توديعي_مجاني_بالكامل': 'exempted', 'completely_free_farewell_gathering': 'exempted',
  'wholly_free_farewell_gathering': 'exempted', 'completely_free_farewell_meeting': 'exempted',
  'wholly_free_farewell_meeting': 'exempted', 'completely_free_valedictory_gathering': 'exempted',
  'wholly_free_valedictory_gathering': 'exempted', 'completely_free_valedictory_meeting': 'exempted',
  'wholly_free_valedictory_meeting': 'exempted', 'völlig_kostenlose_abschiedsveranstaltung': 'exempted',
  'gänzlich_kostenloses_abschiedstreffen': 'exempted', 'völlig_kostenloses_abschiedstreffen': 'exempted',
  'gänzlich_kostenlose_verabschiedungsveranstaltung': 'exempted', 'völlig_kostenloses_verabschiedungstreffen': 'exempted',
  'kriminalromane_verkaufserlöse': 'income', 'kriminelle_romane_verkaufserlöse': 'income',
  'kriminalroman_verkaufserlöse': 'income', 'تكاليف_شراء_مفكات_معدنيه': 'expense',
  'metal_screwdrivers_purchase_costs': 'expense', 'metallschraubendreher_anschaffungskosten': 'expense',
  'كل_مائه_وخمسه_وأربعين_شهر': 'every_145_months', 'every_one_hundred_forty_five_months': 'every_145_months',
  'alle_einhundertfünfundvierzig_monate': 'every_145_months', 'كل_مائه_وأربعه_وأربعين_يوم': 'every_144_days',
  'كل_مائه_واربعه_وأربعين_يوم': 'every_144_days', 'every_one_hundred_forty_four_days': 'every_144_days',
  'alle_einhundertvierundvierzig_tage': 'every_144_days', 'كل_تمانين_سنه_وست_شهور': 'every_966_months',
  'كل_ثمانين_سنه_وست_شهور': 'every_966_months', 'every_eighty_years_and_six_months': 'every_966_months',
  'alle_achtzig_jahre_und_sechs_monate': 'every_966_months',
};
// R153: قبضت مبلغ التجمع/اللقاء الختامي/النهائي
// بالكامل re-billed (الافتتاحي/الاستهلالي R152 already
// read — neighbours), لسه فلوس الحصة ما اترعشتليش/ما
// اتخفقتليش خالص owing (اتوهجت/اتشعشعت/incandesced/
// hervoraufgeglüht already read — swapped), دفع أربعة
// وتمانين تمن الحصة بس partial, حضر بداية التجمع/
// اللقاء الختامي/النهائي present, ما حضرش التجمع/
// اللقاء الختامي/النهائي خالص absent, حصة لايف عبر
// تطبيق فوناج/بلوجينز online (bare vonage/bluejeans-
// app already read — swapped), وجاهية في مقر المدرسة
// الموزمبيقية/الأنجولية offline (الرواندية/البوروندية
// R152 already read — neighbours), اتكشط/اتحك من جدول
// الحصص cancelled (اتقشر R152/was scraped already
// read — swapped), تجمع/لقاء ختامي/نهائي مجاني
// بالكامل exempt, Fantasieromane Verkaufserlöse/
// تكاليف شراء مطارق معدنية finance categories (fantasy
// novels already signed — neighbour), كل مائة وأربعة
// وأربعين شهر/مائة وتلاتة وأربعين يوم/تسعة وسبعين
// سنة وست شهور frequencies.
const R153_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_الختامي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_الختامي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_الختامي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_الختامي_بالكامل': 'paid',
  'قبضت_مبلغ_التجمع_النهائي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_النهائي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_النهائي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_النهائي_بالكامل': 'paid',
  'collected_the_closing_gathering_amount_in_full': 'paid', 'received_the_closing_gathering_amount_in_full': 'paid',
  'collected_the_closing_meeting_amount_in_full': 'paid', 'received_the_closing_meeting_amount_in_full': 'paid',
  'collected_the_final_gathering_amount_in_full': 'paid', 'received_the_final_gathering_amount_in_full': 'paid',
  'collected_the_final_meeting_amount_in_full': 'paid', 'received_the_final_meeting_amount_in_full': 'paid',
  'abschlusstreffenbeitrag_komplett_bekommen': 'paid', 'abschlussbegegnungsbeitrag_komplett_bekommen': 'paid',
  'endtreffenbeitrag_komplett_bekommen': 'paid', 'endbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اترعشتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اترعشتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتخفقتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتخفقتليش_خالص': 'not_paid',
  'session_money_has_still_not_quivered_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_quivered_for_me_at_all': 'not_paid',
  'session_money_has_still_not_palpitated_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_palpitated_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgeschimmert_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgeschimmert_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgeblinkt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgeblinkt_worden': 'not_paid',
  'دفع_أربعه_وتمانين_تمن_الحصه_بس': 'partial', 'paid_an_eighty_fourth_of_the_lesson_price': 'partial',
  'nur_ein_vierundachtzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_بدايه_التجمع_الختامي': 'present',
  'حضر_بدايه_اللقاء_الختامي': 'present', 'حضر_بدايه_التجمع_النهائي': 'present',
  'حضر_بدايه_اللقاء_النهائي': 'present', 'حضر_من_لحظه_بدايه_التجمع_الختامي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_الختامي': 'present', 'حضر_من_لحظه_بدايه_التجمع_النهائي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_النهائي': 'present', 'present_from_the_moment_the_closing_gathering_started': 'present',
  'present_from_the_moment_the_closing_meeting_started': 'present', 'present_from_the_moment_the_final_gathering_started': 'present',
  'present_from_the_moment_the_final_meeting_started': 'present', 'ab_dem_moment_des_abschlusstreffenbeginns_anwesend': 'present',
  'ab_dem_moment_des_abschlussbegegnungsbeginns_anwesend': 'present', 'ab_dem_moment_des_endtreffenbeginns_anwesend': 'present',
  'ab_dem_moment_des_endbegegnungsbeginns_anwesend': 'present', 'ما_حضرش_التجمع_الختامي_خالص': 'absent',
  'ما_حضرش_اللقاء_الختامي_خالص': 'absent', 'ما_حضرش_التجمع_النهائي_خالص': 'absent',
  'ما_حضرش_اللقاء_النهائي_خالص': 'absent', 'ما_حضرش_التجمع_الختامي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_الختامي_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_النهائي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_النهائي_النهارده_خالص': 'absent', 'did_not_attend_the_closing_gathering_at_all_today': 'absent',
  'did_not_attend_the_closing_meeting_at_all_today': 'absent', 'did_not_attend_the_final_gathering_at_all_today': 'absent',
  'did_not_attend_the_final_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_abschlussveranstaltung': 'absent',
  'war_überhaupt_nicht_beim_heutigen_abschlusstreffen': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_endveranstaltung': 'absent',
  'war_überhaupt_nicht_beim_heutigen_endtreffen': 'absent', 'حصه_لايف_عبر_تطبيق_فوناج': 'online',
  'درس_مباشر_عبر_تطبيق_فوناج': 'online', 'درس_لايف_علي_تطبيق_فوناج': 'online',
  'حصه_لايف_علي_تطبيق_فوناج': 'online', 'حصه_لايف_علي_فوناج': 'online',
  'حصه_لايف_علي_بلوجينز': 'online', 'حصه_مباشره_عبر_تطبيق_بلوجينز': 'online',
  'درس_لايف_عبر_تطبيق_بلوجينز': 'online', 'حصه_مباشره_علي_بلوجينز': 'online',
  'درس_مباشر_علي_بلوجينز': 'online', 'online_lesson_via_the_vonage_app': 'online',
  'live_lesson_via_the_vonage_app': 'online', 'live_lesson_via_vonage_app': 'online',
  'online_lesson_via_vonage_app': 'online', 'live_lesson_via_blue_jeans_app': 'online',
  'online_lesson_via_blue_jeans_app': 'online', 'live_lesson_via_the_blue_jeans_app': 'online',
  'online_lesson_via_the_blue_jeans_app': 'online', 'live_stunde_über_vonage_app': 'online',
  'online_stunde_über_vonage_app': 'online', 'live_stunde_über_die_vonage_app': 'online',
  'online_stunde_über_die_vonage_app': 'online', 'وجاهيه_في_مقر_المدرسه_الموزمبيقيه': 'offline',
  'حضوري_في_مقر_المدرسه_الموزمبيقيه': 'offline', 'face_to_face_at_the_mozambican_school': 'offline',
  'präsenz_in_der_mosambikanischen_schule': 'offline', 'وجاهيه_في_مقر_المدرسه_الأنجوليه': 'offline',
  'حضوري_في_مقر_المدرسه_الأنجوليه': 'offline', 'face_to_face_at_the_angolan_school': 'offline',
  'präsenz_in_der_angolanischen_schule': 'offline', 'اتكشط_من_جدول_الحصص': 'cancelled',
  'اتحك_من_جدول_الحصص': 'cancelled', 'was_rubbed_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_gekratzt_worden': 'cancelled', 'was_grazed_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_gerieben_worden': 'cancelled', 'تجمع_ختامي_مجاني_بالكامل': 'exempted',
  'لقاء_ختامي_مجاني_بالكامل': 'exempted', 'تجمع_نهائي_مجاني_بالكامل': 'exempted',
  'لقاء_نهائي_مجاني_بالكامل': 'exempted', 'completely_free_closing_gathering': 'exempted',
  'wholly_free_closing_gathering': 'exempted', 'completely_free_closing_meeting': 'exempted',
  'wholly_free_closing_meeting': 'exempted', 'completely_free_final_gathering': 'exempted',
  'wholly_free_final_gathering': 'exempted', 'completely_free_final_meeting': 'exempted',
  'wholly_free_final_meeting': 'exempted', 'völlig_kostenlose_abschlussveranstaltung': 'exempted',
  'gänzlich_kostenloses_abschlusstreffen': 'exempted', 'völlig_kostenloses_abschlusstreffen': 'exempted',
  'gänzlich_kostenlose_endveranstaltung': 'exempted', 'völlig_kostenloses_endtreffen': 'exempted',
  'fantasieromane_verkaufserlöse': 'income', 'fantastische_romane_verkaufserlöse': 'income',
  'fantasieroman_verkaufserlöse': 'income', 'عوائد_بيع_روايات_خياليه': 'income',
  'einnahmen_aus_verkauf_von_fantasieromanen': 'income', 'تكاليف_شراء_مطارق_معدنيه': 'expense',
  'metal_hammers_purchase_costs': 'expense', 'metallhämmer_anschaffungskosten': 'expense',
  'كل_مائه_وأربعه_وأربعين_شهر': 'every_144_months', 'كل_مائه_واربعه_وأربعين_شهر': 'every_144_months',
  'every_one_hundred_forty_four_months': 'every_144_months', 'alle_einhundertvierundvierzig_monate': 'every_144_months',
  'كل_مائه_وتلاته_وأربعين_يوم': 'every_143_days', 'كل_مائه_وثلاثه_وأربعين_يوم': 'every_143_days',
  'every_one_hundred_forty_three_days': 'every_143_days', 'alle_einhundertdreiundvierzig_tage': 'every_143_days',
  'كل_تسعه_وسبعين_سنه_وست_شهور': 'every_954_months', 'every_seventy_nine_years_and_six_months': 'every_954_months',
  'alle_neunundsiebzig_jahre_und_sechs_monate': 'every_954_months',
};
// R152: قبضت مبلغ التجمع/اللقاء الافتتاحي/الاستهلالي
// بالكامل re-billed (التمهيدي R151 already read —
// neighbour), لسه فلوس الحصة ما اتبهرتليش/ما
// اتوهوهتليش خالص owing (اتنورت/اتلمعت/scintillated/
// hervoraufgeleuchtet already read — swapped), دفع
// تلاتة وتمانين تمن الحصة بس partial, حضر بداية
// التجمع/اللقاء الافتتاحي/الاستهلالي present, ما حضرش
// التجمع/اللقاء الافتتاحي/الاستهلالي خالص absent,
// حصة لايف عبر تطبيق ريستريم/ستريم لابز online (bare
// via restream already read — swapped), وجاهية في مقر
// المدرسة الرواندية/البوروندية offline (الأوغندية/
// التنزانية R151 already read — neighbours), اتقشر/
// اتنحت من جدول الحصص cancelled (اتكحت R151 already
// read — swapped), تجمع/لقاء افتتاحي/استهلالي مجاني
// بالكامل exempt, Liebesromane Verkaufserlöse/تكاليف
// شراء مثاقب معدنية finance categories (روايات
// رومانسية already signed — neighbour), كل مائة
// وتلاتة وأربعين شهر/مائة واتنين وأربعين يوم/تمانية
// وسبعين سنة وست شهور frequencies.
const R152_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_الافتتاحي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_الافتتاحي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_الافتتاحي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_الافتتاحي_بالكامل': 'paid',
  'قبضت_مبلغ_التجمع_الاستهلالي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_الاستهلالي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_الاستهلالي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_الاستهلالي_بالكامل': 'paid',
  'collected_the_opening_gathering_amount_in_full': 'paid', 'received_the_opening_gathering_amount_in_full': 'paid',
  'collected_the_opening_meeting_amount_in_full': 'paid', 'received_the_opening_meeting_amount_in_full': 'paid',
  'collected_the_inaugural_gathering_amount_in_full': 'paid', 'received_the_inaugural_gathering_amount_in_full': 'paid',
  'collected_the_inaugural_meeting_amount_in_full': 'paid', 'received_the_inaugural_meeting_amount_in_full': 'paid',
  'eröffnungstreffenbeitrag_komplett_bekommen': 'paid', 'eröffnungsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'einleitungstreffenbeitrag_komplett_bekommen': 'paid', 'einleitungsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتبهرتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتبهرتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتوهوهتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتوهوهتليش_خالص': 'not_paid',
  'session_money_has_still_not_phosphoresced_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_phosphoresced_for_me_at_all': 'not_paid',
  'session_money_has_still_not_radioluminesced_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_radioluminesced_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgephosphoresziert_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgephosphoresziert_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgeszintilliert_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgeszintilliert_worden': 'not_paid',
  'دفع_تلاته_وتمانين_تمن_الحصه_بس': 'partial', 'paid_an_eighty_third_of_the_lesson_price': 'partial',
  'nur_ein_dreiundachtzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_بدايه_التجمع_الافتتاحي': 'present',
  'حضر_بدايه_اللقاء_الافتتاحي': 'present', 'حضر_بدايه_التجمع_الاستهلالي': 'present',
  'حضر_بدايه_اللقاء_الاستهلالي': 'present', 'حضر_من_لحظه_بدايه_التجمع_الافتتاحي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_الافتتاحي': 'present', 'حضر_من_لحظه_بدايه_التجمع_الاستهلالي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_الاستهلالي': 'present', 'present_from_the_moment_the_opening_gathering_started': 'present',
  'present_from_the_moment_the_opening_meeting_started': 'present', 'present_from_the_moment_the_inaugural_gathering_started': 'present',
  'present_from_the_moment_the_inaugural_meeting_started': 'present', 'ab_dem_moment_des_eröffnungstreffenbeginns_anwesend': 'present',
  'ab_dem_moment_des_eröffnungsbegegnungsbeginns_anwesend': 'present', 'ab_dem_moment_des_einleitungstreffenbeginns_anwesend': 'present',
  'ab_dem_moment_des_einleitungsbegegnungsbeginns_anwesend': 'present', 'ما_حضرش_التجمع_الافتتاحي_خالص': 'absent',
  'ما_حضرش_اللقاء_الافتتاحي_خالص': 'absent', 'ما_حضرش_التجمع_الاستهلالي_خالص': 'absent',
  'ما_حضرش_اللقاء_الاستهلالي_خالص': 'absent', 'ما_حضرش_التجمع_الافتتاحي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_الافتتاحي_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_الاستهلالي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_الاستهلالي_النهارده_خالص': 'absent', 'did_not_attend_the_opening_gathering_at_all_today': 'absent',
  'did_not_attend_the_opening_meeting_at_all_today': 'absent', 'did_not_attend_the_inaugural_gathering_at_all_today': 'absent',
  'did_not_attend_the_inaugural_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_eröffnungsveranstaltung': 'absent',
  'war_überhaupt_nicht_beim_heutigen_eröffnungstreffen': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_einleitungsveranstaltung': 'absent',
  'war_überhaupt_nicht_beim_heutigen_einleitungstreffen': 'absent', 'حصه_لايف_عبر_تطبيق_ريستريم': 'online',
  'درس_مباشر_عبر_تطبيق_ريستريم': 'online', 'درس_لايف_علي_تطبيق_ريستريم': 'online',
  'حصه_لايف_علي_تطبيق_ريستريم': 'online', 'حصه_لايف_علي_ريستريم': 'online',
  'حصه_لايف_عبر_تطبيق_ستريم_لابز': 'online', 'درس_مباشر_عبر_تطبيق_ستريم_لابز': 'online',
  'درس_لايف_علي_تطبيق_ستريم_لابز': 'online', 'حصه_لايف_علي_تطبيق_ستريم_لابز': 'online',
  'حصه_لايف_علي_ستريم_لابز': 'online', 'online_lesson_via_the_restream_app': 'online',
  'live_lesson_via_the_restream_app': 'online', 'live_lesson_via_streamlabs_app': 'online',
  'online_lesson_via_the_streamlabs_app': 'online', 'online_lesson_via_streamlabs_app': 'online',
  'live_lesson_via_the_streamlabs_app': 'online', 'live_lesson_via_stream_labs_app': 'online',
  'online_lesson_via_the_stream_labs_app': 'online', 'live_stunde_über_die_restream_app': 'online',
  'online_stunde_über_die_restream_app': 'online', 'live_stunde_über_streamlabs_app': 'online',
  'online_stunde_über_die_streamlabs_app': 'online', 'live_stunde_über_die_streamlabs_app': 'online',
  'online_stunde_über_streamlabs_app': 'online', 'وجاهيه_في_مقر_المدرسه_الروانديه': 'offline',
  'حضوري_في_مقر_المدرسه_الروانديه': 'offline', 'face_to_face_at_the_rwandan_school': 'offline',
  'präsenz_in_der_ruandischen_schule': 'offline', 'وجاهيه_في_مقر_المدرسه_البورونديه': 'offline',
  'حضوري_في_مقر_المدرسه_البورونديه': 'offline', 'face_to_face_at_the_burundian_school': 'offline',
  'präsenz_in_der_burundischen_schule': 'offline', 'اتقشر_من_جدول_الحصص': 'cancelled',
  'اتنحت_من_جدول_الحصص': 'cancelled', 'was_peeled_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_geschält_worden': 'cancelled', 'was_carved_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_geschnitzt_worden': 'cancelled', 'تجمع_افتتاحي_مجاني_بالكامل': 'exempted',
  'لقاء_افتتاحي_مجاني_بالكامل': 'exempted', 'تجمع_استهلالي_مجاني_بالكامل': 'exempted',
  'لقاء_استهلالي_مجاني_بالكامل': 'exempted', 'completely_free_opening_gathering': 'exempted',
  'wholly_free_opening_meeting': 'exempted', 'completely_free_opening_meeting': 'exempted',
  'wholly_free_opening_gathering': 'exempted', 'completely_free_inaugural_gathering': 'exempted',
  'wholly_free_inaugural_meeting': 'exempted', 'completely_free_inaugural_meeting': 'exempted',
  'wholly_free_inaugural_gathering': 'exempted', 'völlig_kostenlose_eröffnungsveranstaltung': 'exempted',
  'gänzlich_kostenloses_eröffnungstreffen': 'exempted', 'völlig_kostenloses_eröffnungstreffen': 'exempted',
  'gänzlich_kostenlose_einleitungsveranstaltung': 'exempted', 'völlig_kostenloses_einleitungstreffen': 'exempted',
  'liebesromane_verkaufserlöse': 'income', 'romantische_romane_verkaufserlöse': 'income',
  'liebesroman_verkaufserlöse': 'income', 'تكاليف_شراء_مثاقب_معدنيه': 'expense',
  'metal_drills_purchase_costs': 'expense', 'metallbohrer_anschaffungskosten': 'expense',
  'كل_مائه_وتلاته_وأربعين_شهر': 'every_143_months', 'كل_مائه_وثلاثه_وأربعين_شهر': 'every_143_months',
  'every_one_hundred_forty_three_months': 'every_143_months', 'alle_einhundertdreiundvierzig_monate': 'every_143_months',
  'كل_مائه_واتنين_وأربعين_يوم': 'every_142_days', 'كل_مائه_واثنين_وأربعين_يوم': 'every_142_days',
  'every_one_hundred_forty_two_days': 'every_142_days', 'alle_einhundertzweiundvierzig_tage': 'every_142_days',
  'كل_تمانيه_وسبعين_سنه_وست_شهور': 'every_942_months', 'كل_ثمانيه_وسبعين_سنه_وست_شهور': 'every_942_months',
  'every_seventy_eight_years_and_six_months': 'every_942_months', 'alle_achtundsiebzig_jahre_und_sechs_monate': 'every_942_months',
};
const R151_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_التمهيدي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_التمهيدي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_التمهيدي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_التمهيدي_بالكامل': 'paid',
  'collected_the_introductory_gathering_amount_in_full': 'paid', 'received_the_introductory_gathering_amount_in_full': 'paid',
  'collected_the_introductory_meeting_amount_in_full': 'paid', 'received_the_introductory_meeting_amount_in_full': 'paid',
  'einführungstreffenbeitrag_komplett_bekommen': 'paid', 'einführungsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اترقرقتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اترقرقتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتزهرتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتزهرتليش_خالص': 'not_paid',
  'session_money_has_still_not_fluoresced_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_fluoresced_for_me_at_all': 'not_paid',
  'session_money_has_still_not_luminesced_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_luminesced_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgeflimmert_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgeflimmert_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgeglitzert_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgeglitzert_worden': 'not_paid',
  'دفع_اتنين_وتمانين_تمن_الحصه_بس': 'partial', 'paid_an_eighty_second_of_the_lesson_price': 'partial',
  'nur_ein_zweiundachtzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_بدايه_التجمع_التمهيدي': 'present',
  'حضر_بدايه_اللقاء_التمهيدي': 'present', 'حضر_من_لحظه_بدايه_التجمع_التمهيدي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_التمهيدي': 'present', 'present_from_the_moment_the_introductory_gathering_started': 'present',
  'present_from_the_moment_the_introductory_meeting_started': 'present', 'ab_dem_moment_des_einführungstreffenbeginns_anwesend': 'present',
  'ab_dem_moment_des_einführungsbegegnungsbeginns_anwesend': 'present', 'ما_حضرش_التجمع_التمهيدي_خالص': 'absent',
  'ما_حضرش_اللقاء_التمهيدي_خالص': 'absent', 'ما_حضرش_التجمع_التمهيدي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_التمهيدي_النهارده_خالص': 'absent', 'did_not_attend_the_introductory_gathering_at_all_today': 'absent',
  'did_not_attend_the_introductory_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_einführungsveranstaltung': 'absent',
  'war_überhaupt_nicht_beim_heutigen_einführungstreffen': 'absent', 'حصه_لايف_عبر_تطبيق_لايف_ستورم': 'online',
  'درس_مباشر_عبر_تطبيق_لايف_ستورم': 'online', 'درس_لايف_علي_تطبيق_لايف_ستورم': 'online',
  'حصه_لايف_علي_تطبيق_لايف_ستورم': 'online', 'حصه_لايف_علي_لايف_ستورم': 'online',
  'حصه_لايف_عبر_تطبيق_بيج_بلو_باتن': 'online', 'درس_مباشر_عبر_تطبيق_بيج_بلو_باتن': 'online',
  'درس_لايف_علي_تطبيق_بيج_بلو_باتن': 'online', 'حصه_لايف_علي_تطبيق_بيج_بلو_باتن': 'online',
  'حصه_لايف_علي_بيج_بلو_باتن': 'online', 'live_lesson_via_livestorm_app': 'online',
  'online_lesson_via_the_livestorm_app': 'online', 'online_lesson_via_livestorm_app': 'online',
  'live_lesson_via_the_livestorm_app': 'online', 'live_lesson_via_bigbluebutton_app': 'online',
  'online_lesson_via_the_bigbluebutton_app': 'online', 'online_lesson_via_bigbluebutton_app': 'online',
  'live_lesson_via_the_bigbluebutton_app': 'online', 'live_lesson_via_big_blue_button_app': 'online',
  'live_stunde_über_livestorm_app': 'online', 'online_stunde_über_die_livestorm_app': 'online',
  'live_stunde_über_die_livestorm_app': 'online', 'online_stunde_über_livestorm_app': 'online',
  'live_stunde_über_bigbluebutton_app': 'online', 'online_stunde_über_die_bigbluebutton_app': 'online',
  'live_stunde_über_die_bigbluebutton_app': 'online', 'online_stunde_über_bigbluebutton_app': 'online',
  'وجاهيه_في_مقر_المدرسه_الأوغنديه': 'offline', 'حضوري_في_مقر_المدرسه_الأوغنديه': 'offline',
  'face_to_face_at_the_ugandan_school': 'offline', 'präsenz_in_der_ugandischen_schule': 'offline',
  'وجاهيه_في_مقر_المدرسه_التنزانيه': 'offline', 'حضوري_في_مقر_المدرسه_التنزانيه': 'offline',
  'face_to_face_at_the_tanzanian_school': 'offline', 'präsenz_in_der_tansanischen_schule': 'offline',
  'اتكحت_من_جدول_الحصص': 'cancelled', 'اتسلخ_من_جدول_الحصص': 'cancelled',
  'was_scraped_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_geschabt_worden': 'cancelled',
  'was_shaved_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_rasiert_worden': 'cancelled',
  'تجمع_تمهيدي_مجاني_بالكامل': 'exempted', 'لقاء_تمهيدي_مجاني_بالكامل': 'exempted',
  'completely_free_introductory_gathering': 'exempted', 'wholly_free_introductory_meeting': 'exempted',
  'completely_free_introductory_meeting': 'exempted', 'wholly_free_introductory_gathering': 'exempted',
  'völlig_kostenlose_einführungsveranstaltung': 'exempted', 'gänzlich_kostenloses_einführungstreffen': 'exempted',
  'völlig_kostenloses_einführungstreffen': 'exempted', 'geschichtsromane_verkaufserlöse': 'income',
  'einnahmen_aus_verkauf_von_geschichtsromanen': 'income', 'historische_romane_verkaufserlöse': 'income',
  'تكاليف_شراء_مناشير_معدنيه': 'expense', 'metal_saws_purchase_costs': 'expense',
  'metallsägen_anschaffungskosten': 'expense', 'كل_مائه_واتنين_وأربعين_شهر': 'every_142_months',
  'كل_مائه_واثنين_وأربعين_شهر': 'every_142_months', 'every_one_hundred_forty_two_months': 'every_142_months',
  'alle_einhundertzweiundvierzig_monate': 'every_142_months', 'كل_مائه_وواحد_وأربعين_يوم': 'every_141_days',
  'كل_مائه_وواحد_واربعين_يوم': 'every_141_days', 'every_one_hundred_forty_one_days': 'every_141_days',
  'alle_einhunderteinundvierzig_tage': 'every_141_days', 'كل_سبعه_وسبعين_سنه_وست_شهور': 'every_930_months',
  'every_seventy_seven_years_and_six_months': 'every_930_months', 'alle_siebenundsiebzig_jahre_und_sechs_monate': 'every_930_months',
};
// R150: قبضت مبلغ التجمع/اللقاء الإعدادي بالكامل
// re-billed (التوجيهي R149 + التأهيلي R148 already read —
// neighbours), لسه فلوس الحصة ما اترونقتليش/ما
// اتزهزهتليش خالص owing (اتلهوجت/اتشوطت/اتبرقت/
// shimmered already read — swapped), دفع واحد وتمانين
// تمن الحصة بس partial, حضر بداية التجمع/اللقاء
// الإعدادي present (حضر بداية التجمع التوجيهي already
// read — neighbour), ما حضرش التجمع/اللقاء الإعدادي
// خالص absent, حصة لايف عبر تطبيق جيتسي/ديلي online
// (bare عبر جيتسي already read — swapped), وجاهية في
// مقر المدرسة النيجيرية/الإثيوبية offline
// (الكاميرونية/السنغالية R149 already read —
// neighbours), اتحش/اتنتف من جدول الحصص cancelled
// (اتجز/اتقصف already read — swapped), تجمع/لقاء
// إعدادي مجاني بالكامل exempt (orientation free
// already read — neighbour), عوائد بيع روايات
// أسطورية/تكاليف شراء مبارد معدنية finance
// categories, كل مائة وواحد وأربعين شهر/مائة وأربعين
// يوم/ستة وسبعين سنة وست شهور frequencies.
const R150_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_الإعدادي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_الإعدادي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_الإعدادي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_الإعدادي_بالكامل': 'paid',
  'collected_the_preparatory_gathering_amount_in_full': 'paid', 'received_the_preparatory_gathering_amount_in_full': 'paid',
  'collected_the_preparatory_meeting_amount_in_full': 'paid', 'received_the_preparatory_meeting_amount_in_full': 'paid',
  'vorbereitungstreffenbeitrag_komplett_bekommen': 'paid', 'vorbereitungsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اترونقتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اترونقتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتزهزهتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتزهزهتليش_خالص': 'not_paid',
  'session_money_has_still_not_fulgurated_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_fulgurated_for_me_at_all': 'not_paid',
  'session_money_has_still_not_refulged_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_refulged_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgestrahlt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgestrahlt_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgeglänzt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgeglänzt_worden': 'not_paid',
  'دفع_واحد_وتمانين_تمن_الحصه_بس': 'partial', 'paid_an_eighty_first_of_the_lesson_price': 'partial',
  'nur_ein_einundachtzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_بدايه_التجمع_الإعدادي': 'present',
  'حضر_بدايه_اللقاء_الإعدادي': 'present', 'حضر_من_لحظه_بدايه_التجمع_الإعدادي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_الإعدادي': 'present', 'present_from_the_moment_the_preparatory_gathering_started': 'present',
  'present_from_the_moment_the_preparatory_meeting_started': 'present', 'ab_dem_moment_des_vorbereitungstreffenbeginns_anwesend': 'present',
  'ab_dem_moment_des_vorbereitungsbegegnungsbeginns_anwesend': 'present', 'ما_حضرش_التجمع_الإعدادي_خالص': 'absent',
  'ما_حضرش_اللقاء_الإعدادي_خالص': 'absent', 'ما_حضرش_التجمع_الإعدادي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_الإعدادي_النهارده_خالص': 'absent', 'did_not_attend_the_preparatory_gathering_at_all_today': 'absent',
  'did_not_attend_the_preparatory_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_vorbereitungsveranstaltung': 'absent',
  'war_überhaupt_nicht_beim_heutigen_vorbereitungstreffen': 'absent', 'حصه_لايف_عبر_تطبيق_جيتسي': 'online',
  'درس_مباشر_عبر_تطبيق_جيتسي': 'online', 'درس_لايف_علي_تطبيق_جيتسي': 'online',
  'حصه_لايف_علي_تطبيق_جيتسي': 'online', 'حصه_لايف_عبر_تطبيق_ديلي': 'online',
  'درس_مباشر_عبر_تطبيق_ديلي': 'online', 'درس_لايف_علي_تطبيق_ديلي': 'online',
  'حصه_لايف_علي_تطبيق_ديلي': 'online', 'حصه_لايف_عبر_ديلي': 'online',
  'حصه_لايف_علي_ديلي': 'online', 'درس_مباشر_عبر_ديلي': 'online',
  'live_lesson_via_jitsi_app': 'online', 'online_lesson_via_the_jitsi_app': 'online',
  'online_lesson_via_jitsi_app': 'online', 'live_lesson_via_the_jitsi_app': 'online',
  'live_lesson_via_daily_app': 'online', 'online_lesson_via_the_daily_app': 'online',
  'online_lesson_via_daily_app': 'online', 'live_lesson_via_the_daily_app': 'online',
  'live_lesson_via_daily': 'online', 'live_stunde_über_jitsi_app': 'online',
  'online_stunde_über_die_jitsi_app': 'online', 'live_stunde_über_die_jitsi_app': 'online',
  'online_stunde_über_jitsi_app': 'online', 'live_stunde_über_daily_app': 'online',
  'online_stunde_über_die_daily_app': 'online', 'live_stunde_über_die_daily_app': 'online',
  'online_stunde_über_daily_app': 'online', 'وجاهيه_في_مقر_المدرسه_النيجيريه': 'offline',
  'حضوري_في_مقر_المدرسه_النيجيريه': 'offline', 'face_to_face_at_the_nigerian_school': 'offline',
  'präsenz_in_der_nigerianischen_schule': 'offline', 'وجاهيه_في_مقر_المدرسه_الإثيوبيه': 'offline',
  'حضوري_في_مقر_المدرسه_الإثيوبيه': 'offline', 'face_to_face_at_the_ethiopian_school': 'offline',
  'präsenz_in_der_äthiopischen_schule': 'offline', 'اتحش_من_جدول_الحصص': 'cancelled',
  'اتنتف_من_جدول_الحصص': 'cancelled', 'was_mowed_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_gerupft_worden': 'cancelled', 'was_plucked_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_gesichelt_worden': 'cancelled', 'تجمع_إعدادي_مجاني_بالكامل': 'exempted',
  'لقاء_إعدادي_مجاني_بالكامل': 'exempted', 'completely_free_preparatory_gathering': 'exempted',
  'wholly_free_preparatory_meeting': 'exempted', 'completely_free_preparatory_meeting': 'exempted',
  'wholly_free_preparatory_gathering': 'exempted', 'völlig_kostenlose_vorbereitungsveranstaltung': 'exempted',
  'gänzlich_kostenloses_vorbereitungstreffen': 'exempted', 'völlig_kostenloses_vorbereitungstreffen': 'exempted',
  'عوائد_بيع_روايات_أسطوريه': 'income', 'mythical_novels_sales_revenue': 'income',
  'mythenromane_verkaufserlöse': 'income', 'einnahmen_aus_verkauf_von_mythenromanen': 'income',
  'تكاليف_شراء_مبارد_معدنيه': 'expense', 'metal_files_purchase_costs': 'expense',
  'metallfeilen_anschaffungskosten': 'expense', 'كل_مائه_وواحد_وأربعين_شهر': 'every_141_months',
  'كل_مائه_وواحد_واربعين_شهر': 'every_141_months', 'every_one_hundred_forty_one_months': 'every_141_months',
  'alle_einhunderteinundvierzig_monate': 'every_141_months', 'كل_مائه_وأربعين_يوم': 'every_140_days',
  'كل_مائه_واربعين_يوم': 'every_140_days', 'every_one_hundred_forty_days': 'every_140_days',
  'alle_einhundertvierzig_tage': 'every_140_days', 'كل_سته_وسبعين_سنه_وست_شهور': 'every_918_months',
  'every_seventy_six_years_and_six_months': 'every_918_months', 'alle_sechsundsiebzig_jahre_und_sechs_monate': 'every_918_months',
};
// R149: قبضت مبلغ التجمع/اللقاء التوجيهي بالكامل
// re-billed (التأهيلي R148 + التنموي R147 already read —
// neighbours), لسه فلوس الحصة ما اتلهوجتليش/ما
// اتشوطتليش خالص owing (اتحمست/اتنشطت/اتنورت/glowed
// already read — swapped), دفع تمانين تمن الحصة بس
// partial, present from the moment the orientation
// gathering started (حضر بداية التجمع التوجيهي +
// guidance already read — neighbours), ما حضرش
// التجمع/اللقاء التوجيهي خالص absent (النهاردة form
// already read — neighbour), حصة لايف عبر تطبيق
// ويرباي/جوتو ويبينار online (bare عبر ويرباي already
// read — swapped), وجاهية في مقر المدرسة
// الكاميرونية/السنغالية offline (الغانية/الكينية R148
// already read — neighbours), اتجز/اتقصف من جدول
// الحصص cancelled (اتفسخ/اتبتر already read —
// swapped), تجمع/لقاء توجيهي مجاني بالكامل exempt
// (guidance free already read — neighbour), عوائد
// بيع روايات مغامرات/تكاليف شراء أزاميل معدنية
// finance categories, كل مائة وأربعين شهر/مائة
// وتسعة وتلاتين يوم/خمسة وسبعين سنة وست شهور
// frequencies.
const R149_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_التوجيهي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_التوجيهي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_التوجيهي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_التوجيهي_بالكامل': 'paid',
  'collected_the_orientation_gathering_amount_in_full': 'paid', 'received_the_orientation_gathering_amount_in_full': 'paid',
  'collected_the_orientation_meeting_amount_in_full': 'paid', 'received_the_orientation_meeting_amount_in_full': 'paid',
  'orientierungstreffenbeitrag_komplett_bekommen': 'paid', 'orientierungsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتلهوجتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتلهوجتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتشوطتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتشوطتليش_خالص': 'not_paid',
  'session_money_has_still_not_incandesced_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_incandesced_for_me_at_all': 'not_paid',
  'session_money_has_still_not_effulged_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_effulged_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgeglommen_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgeglommen_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgeblitzt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgeblitzt_worden': 'not_paid',
  'دفع_تمانين_تمن_الحصه_بس': 'partial', 'paid_an_eightieth_of_the_lesson_price': 'partial',
  'nur_ein_achtzigstel_des_stundenpreises_bezahlt': 'partial', 'present_from_the_moment_the_orientation_gathering_started': 'present',
  'present_from_the_moment_the_orientation_meeting_started': 'present', 'ab_dem_moment_des_orientierungstreffenbeginns_anwesend': 'present',
  'ab_dem_moment_des_orientierungsbegegnungsbeginns_anwesend': 'present', 'ما_حضرش_التجمع_التوجيهي_خالص': 'absent',
  'ما_حضرش_اللقاء_التوجيهي_خالص': 'absent', 'did_not_attend_the_orientation_gathering_at_all_today': 'absent',
  'did_not_attend_the_orientation_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_orientierungsveranstaltung': 'absent',
  'war_überhaupt_nicht_beim_heutigen_orientierungstreffen': 'absent', 'حصه_لايف_عبر_تطبيق_ويرباي': 'online',
  'درس_مباشر_عبر_تطبيق_ويرباي': 'online', 'درس_لايف_علي_تطبيق_ويرباي': 'online',
  'حصه_لايف_علي_تطبيق_ويرباي': 'online', 'حصه_لايف_عبر_تطبيق_جوتو_ويبينار': 'online',
  'درس_مباشر_عبر_تطبيق_جوتو_ويبينار': 'online', 'حصه_لايف_عبر_جوتو_ويبينار': 'online',
  'حصه_لايف_علي_جوتو_ويبينار': 'online', 'live_lesson_via_whereby_app': 'online',
  'online_lesson_via_the_whereby_app': 'online', 'live_lesson_via_gotowebinar_app': 'online',
  'online_lesson_via_goto_webinar_app': 'online', 'live_stunde_über_whereby_app': 'online',
  'online_stunde_über_die_whereby_app': 'online', 'live_stunde_über_gotowebinar_app': 'online',
  'online_stunde_über_die_gotowebinar_app': 'online', 'وجاهيه_في_مقر_المدرسه_الكاميرونيه': 'offline',
  'حضوري_في_مقر_المدرسه_الكاميرونيه': 'offline', 'face_to_face_at_the_cameroonian_school': 'offline',
  'präsenz_in_der_kamerunischen_schule': 'offline', 'وجاهيه_في_مقر_المدرسه_السنغاليه': 'offline',
  'حضوري_في_مقر_المدرسه_السنغاليه': 'offline', 'face_to_face_at_the_senegalese_school': 'offline',
  'präsenz_in_der_senegalesischen_schule': 'offline', 'اتجز_من_جدول_الحصص': 'cancelled',
  'اتقصف_من_جدول_الحصص': 'cancelled', 'was_sheared_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_geschoren_worden': 'cancelled', 'was_clipped_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_gemäht_worden': 'cancelled', 'تجمع_توجيهي_مجاني_بالكامل': 'exempted',
  'لقاء_توجيهي_مجاني_بالكامل': 'exempted', 'completely_free_orientation_gathering': 'exempted',
  'wholly_free_orientation_meeting': 'exempted', 'completely_free_orientation_meeting': 'exempted',
  'wholly_free_orientation_gathering': 'exempted', 'völlig_kostenlose_orientierungsveranstaltung': 'exempted',
  'gänzlich_kostenloses_orientierungstreffen': 'exempted', 'عوائد_بيع_روايات_مغامرات': 'income',
  'adventure_novels_sales_revenue': 'income', 'abenteuerromane_verkaufserlöse': 'income',
  'تكاليف_شراء_أزاميل_معدنيه': 'expense', 'metal_chisels_purchase_costs': 'expense',
  'metallmeißel_anschaffungskosten': 'expense', 'كل_مائه_وأربعين_شهر': 'every_140_months',
  'كل_مائه_واربعين_شهر': 'every_140_months', 'every_one_hundred_forty_months': 'every_140_months',
  'alle_einhundertvierzig_monate': 'every_140_months', 'كل_مائه_وتسعه_وتلاتين_يوم': 'every_139_days',
  'كل_مائه_وتسعه_وثلاثين_يوم': 'every_139_days', 'every_one_hundred_thirty_nine_days': 'every_139_days',
  'alle_einhundertneununddreißig_tage': 'every_139_days', 'كل_خمسه_وسبعين_سنه_وست_شهور': 'every_906_months',
  'every_seventy_five_years_and_six_months': 'every_906_months', 'alle_fünfundsiebzig_jahre_und_sechs_monate': 'every_906_months',
};
// R148: قبضت مبلغ التجمع/اللقاء التأهيلي بالكامل
// re-billed (التنموي R147 + التوعوي R146 already read —
// neighbours; probe-failed fresh, not held from R143
// ندوة تأهيلية), لسه فلوس الحصة ما اتحمستليش/ما
// اتنشطتليش خالص owing (اتسخنت/اتدفت R147 +
// اتولعت/اتوهجت/sparkled already read — swapped),
// دفع تسعة وسبعين تمن الحصة بس partial, حضر من لحظة
// بداية التجمع/اللقاء التأهيلي present, ما حضرش
// التجمع/اللقاء التأهيلي النهاردة خالص absent, حصة
// لايف عبر تطبيق رينج سنترال/رينج سنترال online
// (bare رينجسنترال already read — swapped), وجاهية في
// مقر المدرسة الغانية/الكينية offline (المكسيكية/
// السلفادورية R147 + الكوبية/الهندوراسية already read
// — neighbours), اتفسخ/اتبتر من جدول الحصص cancelled
// (اتشال/اتكنس already read — swapped), تجمع/لقاء
// تأهيلي مجاني بالكامل exempt, عوائد بيع روايات
// جريمة/تكاليف شراء فراجير معدنية finance categories
// (روايات بوليسية already read R143 — swapped), كل
// مائة وتسعة وتلاتين شهر/مائة وتمانية وتلاتين يوم/
// أربعة وسبعين سنة وست شهور frequencies.
const R148_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_التأهيلي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_التأهيلي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_التأهيلي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_التأهيلي_بالكامل': 'paid',
  'collected_the_qualifying_gathering_amount_in_full': 'paid', 'received_the_qualifying_gathering_amount_in_full': 'paid',
  'collected_the_qualifying_meeting_amount_in_full': 'paid', 'received_the_qualifying_meeting_amount_in_full': 'paid',
  'qualifizierungstreffenbeitrag_komplett_bekommen': 'paid', 'qualifizierungsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتحمستليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتحمستليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتنشطتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتنشطتليش_خالص': 'not_paid',
  'session_money_has_still_not_blazed_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_blazed_for_me_at_all': 'not_paid',
  'session_money_has_still_not_smoldered_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_smoldered_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgeleuchtet_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgeleuchtet_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgeglommen_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgeglommen_worden': 'not_paid',
  'دفع_تسعه_وسبعين_تمن_الحصه_بس': 'partial', 'paid_a_seventy_ninth_of_the_lesson_price': 'partial',
  'nur_ein_neunundsiebzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_من_لحظه_بدايه_التجمع_التأهيلي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_التأهيلي': 'present', 'حضر_بدايه_التجمع_التأهيلي': 'present',
  'حضر_بدايه_اللقاء_التأهيلي': 'present', 'present_from_the_moment_the_qualifying_gathering_started': 'present',
  'present_from_the_moment_the_qualifying_meeting_started': 'present', 'ab_dem_moment_des_qualifizierungsbegegnungsstarts_anwesend': 'present',
  'ab_dem_moment_des_qualifizierungstreffenbeginns_anwesend': 'present', 'ما_حضرش_التجمع_التأهيلي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_التأهيلي_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_التأهيلي_خالص': 'absent',
  'ما_حضرش_اللقاء_التأهيلي_خالص': 'absent', 'did_not_attend_the_qualifying_gathering_at_all_today': 'absent',
  'did_not_attend_the_qualifying_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_qualifizierungsbegegnung': 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_qualifizierungsveranstaltung': 'absent', 'حصه_لايف_عبر_تطبيق_رينج_سنترال': 'online',
  'درس_مباشر_عبر_تطبيق_رينج_سنترال': 'online', 'درس_لايف_علي_تطبيق_رينج_سنترال': 'online',
  'حصه_لايف_علي_تطبيق_رينج_سنترال': 'online', 'حصه_لايف_عبر_رينج_سنترال': 'online',
  'درس_مباشر_عبر_رينج_سنترال': 'online', 'درس_لايف_علي_رينج_سنترال': 'online',
  'حصه_لايف_علي_رينج_سنترال': 'online', 'live_lesson_via_ringcentral_app': 'online',
  'online_lesson_via_ringcentral_app': 'online', 'live_lesson_via_the_ringcentral_app': 'online',
  'online_lesson_via_the_ringcentral_app': 'online', 'live_stunde_über_ringcentral_app': 'online',
  'online_stunde_über_ringcentral_app': 'online', 'live_stunde_über_die_ringcentral_app': 'online',
  'online_stunde_über_die_ringcentral_app': 'online', 'وجاهيه_في_مقر_المدرسه_الغانيه': 'offline',
  'حضوري_في_مقر_المدرسه_الغانيه': 'offline', 'face_to_face_at_the_ghanaian_school': 'offline',
  'präsenz_in_der_ghanaischen_schule': 'offline', 'وجاهيه_في_مقر_المدرسه_الكينيه': 'offline',
  'حضوري_في_مقر_المدرسه_الكينيه': 'offline', 'face_to_face_at_the_kenyan_school': 'offline',
  'präsenz_in_der_kenianischen_schule': 'offline', 'اتفسخ_من_جدول_الحصص': 'cancelled',
  'اتبتر_من_جدول_الحصص': 'cancelled', 'was_severed_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_gefegt_worden': 'cancelled', 'was_axed_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_geworfen_worden': 'cancelled', 'تجمع_تأهيلي_مجاني_بالكامل': 'exempted',
  'لقاء_تأهيلي_مجاني_بالكامل': 'exempted', 'completely_free_qualifying_gathering': 'exempted',
  'wholly_free_qualifying_meeting': 'exempted', 'completely_free_qualifying_meeting': 'exempted',
  'wholly_free_qualifying_gathering': 'exempted', 'völlig_kostenloses_qualifizierungstreffen': 'exempted',
  'gänzlich_kostenlose_qualifizierungsbegegnung': 'exempted', 'عوائد_بيع_روايات_جريمه': 'income',
  'crime_novels_sales_revenue': 'income', 'einnahmen_aus_verkauf_von_verbrechensromanen': 'income',
  'تكاليف_شراء_فراجير_معدنيه': 'expense', 'metal_compasses_purchase_costs': 'expense',
  'metallzirkel_anschaffungskosten': 'expense', 'كل_مائه_وتسعه_وتلاتين_شهر': 'every_139_months',
  'كل_مائه_وتسعه_وثلاثين_شهر': 'every_139_months', 'every_one_hundred_thirty_nine_months': 'every_139_months',
  'alle_einhundertneununddreißig_monate': 'every_139_months', 'كل_مائه_وتمانيه_وتلاتين_يوم': 'every_138_days',
  'every_one_hundred_thirty_eight_days': 'every_138_days', 'alle_einhundertachtunddreißig_tage': 'every_138_days',
  'كل_أربعه_وسبعين_سنه_وست_شهور': 'every_894_months', 'every_seventy_four_years_and_six_months': 'every_894_months',
  'alle_vierundsiebzig_jahre_und_sechs_monate': 'every_894_months',
};
// R147: قبضت مبلغ التجمع/اللقاء التنموي بالكامل
// re-billed (التوعوي R146 + التطويري R129 already read —
// neighbours; developmental/Entwicklungs EN/DE already
// read — swapped to growth/Wachstum kin), لسه فلوس
// الحصة ما اتسخنتليش/ما اتدفتليش خالص owing (اشتعلت/
// اتحمرت R146 already read — swapped), دفع تمانية
// وسبعين تمن الحصة بس partial, حضر من لحظة بداية
// التجمع/اللقاء التنموي present, ما حضرش التجمع/
// اللقاء التنموي النهاردة خالص absent, حصة لايف عبر
// تطبيق بلوجينز/بلو جينز online (bare بلوجينز already
// read — swapped), وجاهية في مقر المدرسة المكسيكية/
// السلفادورية offline (الفنزويلية R142 already read —
// neighbour), اترفس/اتقلب من جدول الحصص cancelled,
// تجمع/لقاء تنموي مجاني بالكامل exempt, عوائد بيع
// روايات غموض/تكاليف شراء مناقل معدنية finance
// categories, كل مائة وتمانية وتلاتين شهر/مائة وسبعة
// وتلاتين يوم/تلاتة وسبعين سنة وست شهور frequencies.
const R147_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_التنموي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_التنموي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_التنموي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_التنموي_بالكامل': 'paid',
  'collected_the_growth_gathering_amount_in_full': 'paid', 'received_the_growth_gathering_amount_in_full': 'paid',
  'collected_the_growth_meeting_amount_in_full': 'paid', 'received_the_growth_meeting_amount_in_full': 'paid',
  'wachstumstreffenbeitrag_komplett_bekommen': 'paid', 'wachstumsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتسخنتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتسخنتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتدفتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتدفتليش_خالص': 'not_paid',
  'session_money_has_still_not_heated_up_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_heated_up_for_me_at_all': 'not_paid',
  'session_money_has_still_not_warmed_up_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_warmed_up_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgewärmt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgewärmt_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgeheizt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgeheizt_worden': 'not_paid',
  'دفع_تمانيه_وسبعين_تمن_الحصه_بس': 'partial', 'paid_a_seventy_eighth_of_the_lesson_price': 'partial',
  'nur_ein_achtundsiebzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_من_لحظه_بدايه_التجمع_التنموي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_التنموي': 'present', 'حضر_بدايه_التجمع_التنموي': 'present',
  'حضر_بدايه_اللقاء_التنموي': 'present', 'present_from_the_moment_the_growth_gathering_started': 'present',
  'present_from_the_moment_the_growth_meeting_started': 'present', 'ab_dem_moment_des_wachstumsbegegnungsstarts_anwesend': 'present',
  'ab_dem_moment_des_wachstumstreffenbeginns_anwesend': 'present', 'ما_حضرش_التجمع_التنموي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_التنموي_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_التنموي_خالص': 'absent',
  'ما_حضرش_اللقاء_التنموي_خالص': 'absent', 'did_not_attend_the_growth_gathering_at_all_today': 'absent',
  'did_not_attend_the_growth_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_wachstumsbegegnung': 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_wachstumsveranstaltung': 'absent', 'حصه_لايف_عبر_تطبيق_بلوجينز': 'online',
  'درس_مباشر_عبر_تطبيق_بلوجينز': 'online', 'درس_لايف_علي_تطبيق_بلوجينز': 'online',
  'حصه_لايف_علي_تطبيق_بلوجينز': 'online', 'حصه_لايف_عبر_بلو_جينز': 'online',
  'درس_مباشر_عبر_بلو_جينز': 'online', 'درس_لايف_علي_بلو_جينز': 'online',
  'حصه_لايف_علي_بلو_جينز': 'online', 'live_lesson_via_bluejeans_app': 'online',
  'online_lesson_via_bluejeans_app': 'online', 'live_lesson_via_the_bluejeans_app': 'online',
  'online_lesson_via_the_bluejeans_app': 'online', 'live_stunde_über_bluejeans_app': 'online',
  'online_stunde_über_bluejeans_app': 'online', 'live_stunde_über_die_bluejeans_app': 'online',
  'online_stunde_über_die_bluejeans_app': 'online', 'وجاهيه_في_مقر_المدرسه_المكسيكيه': 'offline',
  'حضوري_في_مقر_المدرسه_المكسيكيه': 'offline', 'face_to_face_at_the_mexican_school': 'offline',
  'präsenz_in_der_mexikanischen_schule': 'offline', 'وجاهيه_في_مقر_المدرسه_السلفادوريه': 'offline',
  'حضوري_في_مقر_المدرسه_السلفادوريه': 'offline', 'face_to_face_at_the_salvadoran_school': 'offline',
  'präsenz_in_der_salvadorianischen_schule': 'offline', 'اترفس_من_جدول_الحصص': 'cancelled',
  'اتقلب_من_جدول_الحصص': 'cancelled', 'was_flipped_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_hochgeschreckt_worden': 'cancelled', 'was_kicked_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_gescheucht_worden': 'cancelled', 'تجمع_تنموي_مجاني_بالكامل': 'exempted',
  'لقاء_تنموي_مجاني_بالكامل': 'exempted', 'completely_free_growth_gathering': 'exempted',
  'wholly_free_growth_meeting': 'exempted', 'completely_free_growth_meeting': 'exempted',
  'wholly_free_growth_gathering': 'exempted', 'völlig_kostenloses_wachstumstreffen': 'exempted',
  'gänzlich_kostenlose_wachstumsbegegnung': 'exempted', 'عوائد_بيع_روايات_غموض': 'income',
  'mystery_novels_sales_revenue': 'income', 'einnahmen_aus_verkauf_von_mysterienromanen': 'income',
  'تكاليف_شراء_مناقل_معدنيه': 'expense', 'metal_protractors_purchase_costs': 'expense',
  'metallwinkelmesser_anschaffungskosten': 'expense', 'كل_مائه_وتمانيه_وتلاتين_شهر': 'every_138_months',
  'كل_مائه_وتمانيه_وثلاثين_شهر': 'every_138_months', 'every_one_hundred_thirty_eight_months': 'every_138_months',
  'alle_einhundertachtunddreißig_monate': 'every_138_months', 'كل_مائه_وسبعه_وتلاتين_يوم': 'every_137_days',
  'every_one_hundred_thirty_seven_days': 'every_137_days', 'alle_einhundertsiebenunddreißig_tage': 'every_137_days',
  'كل_تلاته_وسبعين_سنه_وست_شهور': 'every_882_months', 'every_seventy_three_years_and_six_months': 'every_882_months',
  'alle_dreiundsiebzig_jahre_und_sechs_monate': 'every_882_months',
};
const R146_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_التوعوي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_التوعوي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_التوعوي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_التوعوي_بالكامل': 'paid',
  'collected_the_awareness_gathering_amount_in_full': 'paid', 'received_the_awareness_gathering_amount_in_full': 'paid',
  'collected_the_awareness_meeting_amount_in_full': 'paid', 'received_the_awareness_meeting_amount_in_full': 'paid',
  'aufklärungstreffenbeitrag_komplett_bekommen': 'paid', 'aufklärungsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اشتعلتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اشتعلتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتحمرتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتحمرتليش_خالص': 'not_paid',
  'session_money_has_still_not_kindled_up_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_kindled_up_for_me_at_all': 'not_paid',
  'session_money_has_still_not_ignited_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_ignited_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgeglüht_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgeglüht_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgeflackert_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgeflackert_worden': 'not_paid',
  'دفع_سبعه_وسبعين_تمن_الحصه_بس': 'partial', 'paid_a_seventy_seventh_of_the_lesson_price': 'partial',
  'nur_ein_siebenundsiebzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_من_لحظه_بدايه_التجمع_التوعوي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_التوعوي': 'present', 'حضر_بدايه_التجمع_التوعوي': 'present',
  'حضر_بدايه_اللقاء_التوعوي': 'present', 'present_from_the_moment_the_awareness_gathering_started': 'present',
  'present_from_the_moment_the_awareness_meeting_started': 'present', 'ab_dem_moment_des_aufklärungsbegegnungsstarts_anwesend': 'present',
  'ab_dem_moment_des_aufklärungstreffenbeginns_anwesend': 'present', 'ما_حضرش_التجمع_التوعوي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_التوعوي_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_التوعوي_خالص': 'absent',
  'ما_حضرش_اللقاء_التوعوي_خالص': 'absent', 'did_not_attend_the_awareness_gathering_at_all_today': 'absent',
  'did_not_attend_the_awareness_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_aufklärungsbegegnung': 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_aufklärungsveranstaltung': 'absent', 'حصه_لايف_عبر_جوتو_ميتينج': 'online',
  'درس_مباشر_عبر_جوتو_ميتينج': 'online', 'درس_لايف_علي_جوتو_ميتينج': 'online',
  'حصه_لايف_علي_جوتو_ميتينج': 'online', 'live_lesson_via_gotomeeting_app': 'online',
  'online_lesson_via_gotomeeting_app': 'online', 'live_stunde_über_gotomeeting_app': 'online',
  'online_stunde_über_gotomeeting_app': 'online', 'درس_لايف_عبر_تطبيق_جوتو_ميتينج': 'online',
  'حصه_لايف_عبر_تطبيق_جوتو_ميتينج': 'online', 'درس_مباشر_عبر_تطبيق_جوتو_ميتينج': 'online',
  'درس_لايف_علي_تطبيق_جوتو_ميتينج': 'online', 'live_lesson_via_the_gotomeeting_app': 'online',
  'online_lesson_via_the_gotomeeting_app': 'online', 'live_stunde_über_die_gotomeeting_app': 'online',
  'online_stunde_über_die_gotomeeting_app': 'online', 'وجاهيه_في_مقر_المدرسه_الباراغوانيه': 'offline',
  'حضوري_في_مقر_المدرسه_الباراغوانيه': 'offline', 'face_to_face_at_the_paraguayan_school': 'offline',
  'präsenz_in_der_paraguayischen_schule': 'offline', 'وجاهيه_في_مقر_المدرسه_الأوروغوانيه': 'offline',
  'حضوري_في_مقر_المدرسه_الأوروغوانيه': 'offline', 'face_to_face_at_the_uruguayan_school': 'offline',
  'präsenz_in_der_uruguayischen_schule': 'offline', 'اتهز_من_جدول_الحصص': 'cancelled',
  'اتهز_من_الجدول': 'cancelled', 'was_jiggled_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_geschüttelt_worden': 'cancelled', 'was_wobbled_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_gewackelt_worden': 'cancelled', 'تجمع_توعوي_مجاني_بالكامل': 'exempted',
  'لقاء_توعوي_مجاني_بالكامل': 'exempted', 'completely_free_awareness_gathering': 'exempted',
  'wholly_free_awareness_meeting': 'exempted', 'completely_free_awareness_meeting': 'exempted',
  'wholly_free_awareness_gathering': 'exempted', 'völlig_kostenloses_aufklärungstreffen': 'exempted',
  'gänzlich_kostenlose_aufklärungsbegegnung': 'exempted', 'عوائد_بيع_روايات_رعب': 'income',
  'horror_novels_sales_revenue': 'income', 'einnahmen_aus_verkauf_von_gruselromanen': 'income',
  'تكاليف_شراء_مساطر_معدنيه': 'expense', 'metal_rulers_purchase_costs': 'expense',
  'metalllineale_anschaffungskosten': 'expense', 
  'كل_مائه_وسبعه_وثلاثين_شهر': 'every_137_months', 'كل_مائه_وسبعه_وتلاتين_شهر': 'every_137_months',
  'every_one_hundred_thirty_seven_months': 'every_137_months', 'alle_einhundertsiebenunddreißig_monate': 'every_137_months',
  'كل_مائه_وسته_وتلاتين_يوم': 'every_136_days',
  'every_one_hundred_thirty_six_days': 'every_136_days', 'alle_einhundertsechsunddreißig_tage': 'every_136_days',
  'كل_اتنين_وسبعين_سنه_وست_شهور': 'every_870_months',
  'every_seventy_two_years_and_six_months': 'every_870_months', 'alle_zweiundsiebzig_jahre_und_sechs_monate': 'every_870_months',
};
// R145: قبضت مبلغ التجمع/اللقاء التثقيفي بالكامل
// re-billed (التحفيزي already read — neighbour),
// لسه فلوس الحصة ما اتقدتليش/ما اتجمرتليش خالص owing
// (اتأججت/اتسعرت R141 already read — swapped),
// دفع ستة وسبعين تمن الحصة بس partial, حضر من لحظة
// بداية التجمع/اللقاء التثقيفي present, ما حضرش التجمع/
// اللقاء التثقيفي النهاردة خالص absent, درس لايف عبر
// ويبكس/تطبيق ويبكس online, وجاهية في مقر المدرسة
// التشيلية/الأرجنتينية offline (الإكوادورية/البوليفية
// already read — neighbours), اتخبط من جدول الحصص
// cancelled, تجمع/لقاء تثقيفي مجاني بالكامل exempt,
// عوائد بيع روايات خيال علمي/تكاليف شراء مقصات معدنية
// finance categories, كل مائة وستة وتلاتين شهر/مائة
// وخمسة وتلاتين يوم/واحد وسبعين سنة وست شهور frequencies.
const R145_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_التثقيفي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_التثقيفي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_التثقيفي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_التثقيفي_بالكامل': 'paid',
  'collected_the_educational_gathering_amount_in_full': 'paid', 'received_the_educational_gathering_amount_in_full': 'paid',
  'collected_the_educational_meeting_amount_in_full': 'paid', 'received_the_educational_meeting_amount_in_full': 'paid',
  'bildungstreffenbeitrag_komplett_bekommen': 'paid', 'bildungsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتقدتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتقدتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتجمرتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتجمرتليش_خالص': 'not_paid',
  'session_money_has_still_not_glowed_ablaze_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_glowed_ablaze_for_me_at_all': 'not_paid',
  'session_money_has_still_not_flamed_up_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_flamed_up_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgeflammt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgeflammt_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgebrannt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgebrannt_worden': 'not_paid',
  'دفع_سته_وسبعين_تمن_الحصه_بس': 'partial', 'paid_a_seventy_sixth_of_the_lesson_price': 'partial',
  'nur_ein_sechsundsiebzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_من_لحظه_بدايه_التجمع_التثقيفي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_التثقيفي': 'present', 'حضر_بدايه_التجمع_التثقيفي': 'present',
  'حضر_بدايه_اللقاء_التثقيفي': 'present', 'present_from_the_moment_the_educational_gathering_started': 'present',
  'present_from_the_moment_the_educational_meeting_started': 'present', 'ab_dem_moment_des_bildungsbegegnungsstarts_anwesend': 'present',
  'ab_dem_moment_des_bildungstreffenbeginns_anwesend': 'present', 'ما_حضرش_التجمع_التثقيفي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_التثقيفي_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_التثقيفي_خالص': 'absent',
  'ما_حضرش_اللقاء_التثقيفي_خالص': 'absent', 'did_not_attend_the_educational_gathering_at_all_today': 'absent',
  'did_not_attend_the_educational_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_bildungsbegegnung': 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_bildungsveranstaltung': 'absent', 'درس_لايف_عبر_ويبكس': 'online',
  'حصه_لايف_عبر_ويبكس': 'online', 'درس_مباشر_عبر_ويبكس': 'online',
  'درس_لايف_علي_ويبكس': 'online', 'درس_لايف_عبر_تطبيق_ويبكس': 'online',
  'حصه_لايف_عبر_تطبيق_ويبكس': 'online', 'درس_مباشر_عبر_تطبيق_ويبكس': 'online',
  'درس_لايف_علي_تطبيق_ويبكس': 'online', 'live_lesson_via_webex_app': 'online',
  'online_lesson_via_webex_app': 'online', 'live_lesson_via_the_webex_app': 'online',
  'online_lesson_via_the_webex_app': 'online', 'live_stunde_über_webex_app': 'online',
  'online_stunde_über_webex_app': 'online', 'live_stunde_über_die_webex_app': 'online',
  'online_stunde_über_die_webex_app': 'online', 'وجاهيه_في_مقر_المدرسه_التشيليه': 'offline',
  'حضوري_في_مقر_المدرسه_التشيليه': 'offline', 'face_to_face_at_the_chilean_school': 'offline',
  'präsenz_in_der_chilenischen_schule': 'offline', 'وجاهيه_في_مقر_المدرسه_الأرجنتينيه': 'offline',
  'حضوري_في_مقر_المدرسه_الأرجنتينيه': 'offline', 'face_to_face_at_the_argentinian_school': 'offline',
  'präsenz_in_der_argentinischen_schule': 'offline', 'اتخبط_من_جدول_الحصص': 'cancelled',
  'اتخبط_من_الجدول': 'cancelled', 'was_rattled_off_the_schedule': 'cancelled',
  'was_thumped_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_geprallt_worden': 'cancelled',
  'aus_dem_stundenplan_gerüttelt_worden': 'cancelled', 'تجمع_تثقيفي_مجاني_بالكامل': 'exempted',
  'لقاء_تثقيفي_مجاني_بالكامل': 'exempted', 'completely_free_educational_gathering': 'exempted',
  'wholly_free_educational_meeting': 'exempted', 'completely_free_educational_meeting': 'exempted',
  'wholly_free_educational_gathering': 'exempted', 'völlig_kostenloses_bildungstreffen': 'exempted',
  'gänzlich_kostenlose_bildungsbegegnung': 'exempted', 'عوائد_بيع_روايات_خيال_علمي': 'income',
  'science_fiction_novels_sales_revenue': 'income', 'einnahmen_aus_verkauf_von_sciencefictionromanen': 'income',
  'تكاليف_شراء_مقصات_معدنيه': 'expense', 'metal_scissors_purchase_costs': 'expense',
  'metallscheren_anschaffungskosten': 'expense', 'كل_مائه_وسته_وتلاتين_شهر': 'every_136_months',
  'كل_مائه_وسته_وثلاثين_شهر': 'every_136_months', 'every_one_hundred_thirty_six_months': 'every_136_months',
  'alle_einhundertsechsunddreißig_monate': 'every_136_months', 'كل_مائه_وخمسه_وتلاتين_يوم': 'every_135_days',
  'كل_مائه_وخمسه_وثلاثين_يوم': 'every_135_days', 'every_one_hundred_thirty_five_days': 'every_135_days',
  'alle_einhundertfünfunddreißig_tage': 'every_135_days', 'كل_واحد_وسبعين_سنه_وست_شهور': 'every_858_months',
  'every_seventy_one_years_and_six_months': 'every_858_months', 'alle_einundsiebzig_jahre_und_sechs_monate': 'every_858_months',
};
// R144: قبضت مبلغ التجمع/اللقاء التحفيزي بالكامل
// re-billed (الإرشادي already read — neighbour),
// لسه فلوس الحصة ما اتولعتليش/ما اتشببتليش خالص owing,
// دفع خمسة وسبعين تمن الحصة بس partial, حضر من لحظة
// بداية التجمع/اللقاء التحفيزي present, ما حضرش التجمع/
// اللقاء التحفيزي النهاردة خالص absent, درس لايف عبر
// فيس_تايم/تطبيق فيس_تايم online, وجاهية في مقر المدرسة
// الإكوادورية/البوليفية offline (الكولومبية/البيروفية
// already read — neighbours), اتجفل من جدول الحصص
// cancelled, تجمع/لقاء تحفيزي مجاني بالكامل exempt,
// عوائد بيع روايات فانتازيا/تكاليف شراء برايات معدنية
// finance categories, كل مائة وخمسة وتلاتين شهر/مائة
// وأربعة وتلاتين يوم/سبعين سنة وست شهور frequencies.
const R144_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_التحفيزي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_التحفيزي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_التحفيزي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_التحفيزي_بالكامل': 'paid',
  'collected_the_motivational_gathering_amount_in_full': 'paid', 'received_the_motivational_gathering_amount_in_full': 'paid',
  'collected_the_motivational_meeting_amount_in_full': 'paid', 'received_the_motivational_meeting_amount_in_full': 'paid',
  'motivationstreffenbeitrag_komplett_bekommen': 'paid', 'motivationsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتولعتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتولعتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتشببتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتشببتليش_خالص': 'not_paid',
  'session_money_has_still_not_flared_ablaze_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_flared_ablaze_for_me_at_all': 'not_paid',
  'session_money_has_still_not_lit_up_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_lit_up_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorentlodert_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervorentlodert_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervoraufgelodert_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervoraufgelodert_worden': 'not_paid',
  'دفع_خمسه_وسبعين_تمن_الحصه_بس': 'partial', 'paid_a_seventy_fifth_of_the_lesson_price': 'partial',
  'nur_ein_fünfundsiebzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_من_لحظه_بدايه_التجمع_التحفيزي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_التحفيزي': 'present', 'حضر_بدايه_التجمع_التحفيزي': 'present',
  'حضر_بدايه_اللقاء_التحفيزي': 'present', 'present_from_the_moment_the_motivational_gathering_started': 'present',
  'present_from_the_moment_the_motivational_meeting_started': 'present', 'ab_dem_moment_des_motivationstreffenstarts_anwesend': 'present',
  'ab_dem_moment_des_motivationsbegegnungsstarts_anwesend': 'present', 'ما_حضرش_التجمع_التحفيزي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_التحفيزي_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_التحفيزي_خالص': 'absent',
  'ما_حضرش_اللقاء_التحفيزي_خالص': 'absent', 'did_not_attend_the_motivational_gathering_at_all_today': 'absent',
  'did_not_attend_the_motivational_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_dem_heutigen_motivationstreffen': 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_motivationsbegegnung': 'absent', 'درس_لايف_عبر_فيس_تايم': 'online',
  'حصه_لايف_عبر_فيس_تايم': 'online', 'درس_مباشر_عبر_فيس_تايم': 'online',
  'درس_لايف_علي_فيس_تايم': 'online', 'درس_لايف_عبر_تطبيق_فيس_تايم': 'online',
  'حصه_لايف_عبر_تطبيق_فيس_تايم': 'online', 'درس_مباشر_عبر_تطبيق_فيس_تايم': 'online',
  'درس_لايف_علي_تطبيق_فيس_تايم': 'online', 'live_lesson_via_facetime': 'online',
  'live_lesson_via_facetime_app': 'online', 'live_lesson_via_the_facetime_app': 'online',
  'online_lesson_via_facetime': 'online', 'online_lesson_via_facetime_app': 'online',
  'online_lesson_via_the_facetime_app': 'online', 'live_stunde_über_facetime': 'online',
  'live_stunde_über_facetime_app': 'online', 'live_stunde_über_die_facetime_app': 'online',
  'online_stunde_über_facetime': 'online', 'online_stunde_über_facetime_app': 'online',
  'online_stunde_über_die_facetime_app': 'online', 'وجاهيه_في_مقر_المدرسه_الإكوادوريه': 'offline',
  'حضوري_في_مقر_المدرسه_الإكوادوريه': 'offline', 'face_to_face_at_the_ecuadorian_school': 'offline',
  'präsenz_in_der_ecuadorianischen_schule': 'offline', 'وجاهيه_في_مقر_المدرسه_البوليفيه': 'offline',
  'حضوري_في_مقر_المدرسه_البوليفيه': 'offline', 'face_to_face_at_the_bolivian_school': 'offline',
  'präsenz_in_der_bolivianischen_schule': 'offline', 'اتجفل_من_جدول_الحصص': 'cancelled',
  'اتجفل_من_الجدول': 'cancelled', 'was_flinched_off_the_schedule': 'cancelled',
  'was_recoiled_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_aufgefahren_worden': 'cancelled',
  'aus_dem_stundenplan_zurückgewichen_worden': 'cancelled', 'تجمع_تحفيزي_مجاني_بالكامل': 'exempted',
  'لقاء_تحفيزي_مجاني_بالكامل': 'exempted', 'completely_free_motivational_gathering': 'exempted',
  'wholly_free_motivational_meeting': 'exempted', 'completely_free_motivational_meeting': 'exempted',
  'wholly_free_motivational_gathering': 'exempted', 'völlig_kostenloses_motivationstreffen': 'exempted',
  'gänzlich_kostenlose_motivationsbegegnung': 'exempted', 'عوائد_بيع_روايات_فانتازيا': 'income',
  'fantasy_novels_sales_revenue': 'income', 'einnahmen_aus_verkauf_fantastischer_romane': 'income',
  'تكاليف_شراء_برايات_معدنيه': 'expense', 'metal_pencil_sharpeners_purchase_costs': 'expense',
  'metallspitzer_anschaffungskosten': 'expense', 'كل_مائه_وخمسه_وتلاتين_شهر': 'every_135_months',
  'كل_مائه_وخمسه_وثلاثين_شهر': 'every_135_months', 'every_one_hundred_thirty_five_months': 'every_135_months',
  'alle_einhundertfünfunddreißig_monate': 'every_135_months', 'كل_مائه_وأربعه_وتلاتين_يوم': 'every_134_days',
  'كل_مائه_وأربعه_وثلاثين_يوم': 'every_134_days', 'every_one_hundred_thirty_four_days': 'every_134_days',
  'alle_einhundertvierunddreißig_tage': 'every_134_days', 'كل_سبعين_سنه_وست_شهور': 'every_846_months',
  'every_seventy_years_and_six_months': 'every_846_months', 'alle_siebzig_jahre_und_sechs_monate': 'every_846_months',
};
// R143: قبضت مبلغ التجمع/اللقاء الإرشادي بالكامل
// re-billed (التأسيسي already read — neighbour),
// لسه فلوس الحصة ما اتوقدتليش/ما اتضرمتليش خالص owing,
// دفع أربعة وسبعين تمن الحصة بس partial, حضر من لحظة
// بداية التجمع/اللقاء الإرشادي present, ما حضرش التجمع/
// اللقاء الإرشادي النهاردة خالص absent, درس لايف عبر
// فينتريلو/تطبيق فينتريلو online, وجاهية في مقر المدرسة
// الكولومبية/البيروفية offline (البرازيلية/الفنزويلية
// already read — neighbours), اتخض من جدول الحصص
// cancelled, تجمع/لقاء إرشادي مجاني بالكامل exempt,
// عوائد بيع روايات بوليسية/تكاليف شراء مساطر خشبية
// finance categories, كل مائة وأربعة وتلاتين شهر/مائة
// وتلاتة وتلاتين يوم/تسعة وستين سنة وست شهور frequencies.
const R143_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_الإرشادي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_الإرشادي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_الإرشادي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_الإرشادي_بالكامل': 'paid',
  'collected_the_advisory_gathering_amount_in_full': 'paid', 'received_the_advisory_gathering_amount_in_full': 'paid',
  'collected_the_advisory_meeting_amount_in_full': 'paid', 'received_the_advisory_meeting_amount_in_full': 'paid',
  'beratungstreffenbeitrag_komplett_bekommen': 'paid', 'beratungsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتوقدتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتوقدتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتضرمتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتضرمتليش_خالص': 'not_paid',
  'session_money_has_still_not_ignited_forth_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_ignited_forth_for_me_at_all': 'not_paid',
  'session_money_has_still_not_caught_fire_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_caught_fire_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorentflammt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervorentflammt_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorentbrannt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervorentbrannt_worden': 'not_paid',
  'دفع_أربعه_وسبعين_تمن_الحصه_بس': 'partial', 'paid_a_seventy_fourth_of_the_lesson_price': 'partial',
  'nur_ein_vierundsiebzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_من_لحظه_بدايه_التجمع_الإرشادي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_الإرشادي': 'present', 'حضر_بدايه_التجمع_الإرشادي': 'present',
  'حضر_بدايه_اللقاء_الإرشادي': 'present', 'present_from_the_moment_the_advisory_gathering_started': 'present',
  'present_from_the_moment_the_advisory_meeting_started': 'present', 'ab_dem_moment_des_beratungstreffenstarts_anwesend': 'present',
  'ab_dem_moment_des_beratungsbegegnungsstarts_anwesend': 'present', 'ما_حضرش_التجمع_الإرشادي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_الإرشادي_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_الإرشادي_خالص': 'absent',
  'ما_حضرش_اللقاء_الإرشادي_خالص': 'absent', 'did_not_attend_the_advisory_gathering_at_all_today': 'absent',
  'did_not_attend_the_advisory_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_dem_heutigen_beratungstreffen': 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_beratungsbegegnung': 'absent', 'درس_لايف_عبر_فينتريلو': 'online',
  'حصه_لايف_عبر_فينتريلو': 'online', 'درس_مباشر_عبر_فينتريلو': 'online',
  'درس_لايف_علي_فينتريلو': 'online', 'درس_لايف_عبر_تطبيق_فينتريلو': 'online',
  'حصه_لايف_عبر_تطبيق_فينتريلو': 'online', 'درس_مباشر_عبر_تطبيق_فينتريلو': 'online',
  'درس_لايف_علي_تطبيق_فينتريلو': 'online', 'live_lesson_via_ventrilo': 'online',
  'live_lesson_via_ventrilo_app': 'online', 'live_lesson_via_the_ventrilo_app': 'online',
  'online_lesson_via_ventrilo': 'online', 'online_lesson_via_ventrilo_app': 'online',
  'online_lesson_via_the_ventrilo_app': 'online', 'live_stunde_über_ventrilo': 'online',
  'live_stunde_über_ventrilo_app': 'online', 'live_stunde_über_die_ventrilo_app': 'online',
  'online_stunde_über_ventrilo': 'online', 'online_stunde_über_ventrilo_app': 'online',
  'online_stunde_über_die_ventrilo_app': 'online', 'وجاهيه_في_مقر_المدرسه_الكولومبيه': 'offline',
  'حضوري_في_مقر_المدرسه_الكولومبيه': 'offline', 'face_to_face_at_the_colombian_school': 'offline',
  'präsenz_in_der_kolumbianischen_schule': 'offline', 'وجاهيه_في_مقر_المدرسه_البيروفيه': 'offline',
  'حضوري_في_مقر_المدرسه_البيروفيه': 'offline', 'face_to_face_at_the_peruvian_school': 'offline',
  'präsenz_in_der_peruanischen_schule': 'offline', 'اتخض_من_جدول_الحصص': 'cancelled',
  'اتخض_من_الجدول': 'cancelled', 'was_jolted_off_the_schedule': 'cancelled',
  'was_spooked_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_zusammengezuckt_worden': 'cancelled',
  'aus_dem_stundenplan_zurückgeschreckt_worden': 'cancelled', 'تجمع_إرشادي_مجاني_بالكامل': 'exempted',
  'لقاء_إرشادي_مجاني_بالكامل': 'exempted', 'completely_free_advisory_gathering': 'exempted',
  'wholly_free_advisory_meeting': 'exempted', 'completely_free_advisory_meeting': 'exempted',
  'wholly_free_advisory_gathering': 'exempted', 'völlig_kostenloses_beratungstreffen': 'exempted',
  'gänzlich_kostenlose_beratungsbegegnung': 'exempted', 'عوائد_بيع_روايات_بوليسيه': 'income',
  'detective_novels_sales_revenue': 'income', 'einnahmen_aus_verkauf_kriminalistischer_romane': 'income',
  'تكاليف_شراء_مساطر_خشبيه': 'expense', 'wooden_school_rulers_purchase_costs': 'expense',
  'holzlineale_anschaffungskosten': 'expense', 'كل_مائه_وأربعه_وتلاتين_شهر': 'every_134_months',
  'كل_مائه_وأربعه_وثلاثين_شهر': 'every_134_months', 'every_one_hundred_thirty_four_months': 'every_134_months',
  'alle_einhundertvierunddreißig_monate': 'every_134_months', 'كل_مائه_وتلاته_وتلاتين_يوم': 'every_133_days',
  'كل_مائه_وثلاثه_وثلاثين_يوم': 'every_133_days', 'every_one_hundred_thirty_three_days': 'every_133_days',
  'alle_einhundertdreiunddreißig_tage': 'every_133_days', 'كل_تسعه_وستين_سنه_وست_شهور': 'every_834_months',
  'every_sixty_nine_years_and_six_months': 'every_834_months', 'alle_neunundsechzig_jahre_und_sechs_monate': 'every_834_months',
};
const R142_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_التأسيسي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_التأسيسي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_التأسيسي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_التأسيسي_بالكامل': 'paid',
  'collected_the_founding_gathering_amount_in_full': 'paid', 'received_the_founding_gathering_amount_in_full': 'paid',
  'collected_the_founding_meeting_amount_in_full': 'paid', 'received_the_founding_meeting_amount_in_full': 'paid',
  'gründungstreffenbeitrag_komplett_bekommen': 'paid', 'gründungsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتلهبتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتلهبتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتشعللتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتشعللتليش_خالص': 'not_paid',
  'session_money_has_still_not_blazed_up_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_blazed_up_for_me_at_all': 'not_paid',
  'session_money_has_still_not_flared_up_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_flared_up_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgezüngelt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgezüngelt_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgelodert_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgelodert_worden': 'not_paid',
  'دفع_تلاته_وسبعين_تمن_الحصه_بس': 'partial', 'paid_a_seventy_third_of_the_lesson_price': 'partial',
  'nur_ein_dreiundsiebzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_من_لحظه_بدايه_التجمع_التأسيسي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_التأسيسي': 'present', 'حضر_بدايه_التجمع_التأسيسي': 'present',
  'حضر_بدايه_اللقاء_التأسيسي': 'present', 'present_from_the_moment_the_founding_gathering_started': 'present',
  'present_from_the_moment_the_founding_meeting_started': 'present', 'ab_dem_moment_des_gründungstreffenstarts_anwesend': 'present',
  'ab_dem_moment_des_gründungsbegegnungsstarts_anwesend': 'present', 'ما_حضرش_التجمع_التأسيسي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_التأسيسي_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_التأسيسي_خالص': 'absent',
  'ما_حضرش_اللقاء_التأسيسي_خالص': 'absent', 'did_not_attend_the_founding_gathering_at_all_today': 'absent',
  'did_not_attend_the_founding_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_dem_heutigen_gründungstreffen': 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_gründungsbegegnung': 'absent', 'درس_لايف_عبر_مامبل': 'online',
  'حصه_لايف_عبر_مامبل': 'online', 'درس_مباشر_عبر_مامبل': 'online',
  'درس_لايف_علي_مامبل': 'online', 'درس_لايف_عبر_تطبيق_مامبل': 'online',
  'حصه_لايف_عبر_تطبيق_مامبل': 'online', 'درس_مباشر_عبر_تطبيق_مامبل': 'online',
  'درس_لايف_علي_تطبيق_مامبل': 'online', 'live_lesson_via_mumble': 'online',
  'live_lesson_via_mumble_app': 'online', 'live_lesson_via_the_mumble_app': 'online',
  'online_lesson_via_mumble': 'online', 'online_lesson_via_mumble_app': 'online',
  'online_lesson_via_the_mumble_app': 'online', 'live_stunde_über_mumble': 'online',
  'live_stunde_über_mumble_app': 'online', 'live_stunde_über_die_mumble_app': 'online',
  'online_stunde_über_mumble': 'online', 'online_stunde_über_mumble_app': 'online',
  'online_stunde_über_die_mumble_app': 'online', 'وجاهيه_في_مقر_المدرسه_البرازيليه': 'offline',
  'حضوري_في_مقر_المدرسه_البرازيليه': 'offline', 'face_to_face_at_the_brazilian_school': 'offline',
  'präsenz_in_der_brasilianischen_schule': 'offline', 'وجاهيه_في_مقر_المدرسه_الفنزويليه': 'offline',
  'حضوري_في_مقر_المدرسه_الفنزويليه': 'offline', 'face_to_face_at_the_venezuelan_school': 'offline',
  'präsenz_in_der_venezolanischen_schule': 'offline', 'اترعب_من_جدول_الحصص': 'cancelled',
  'اترعب_من_الجدول': 'cancelled', 'was_terrified_off_the_schedule': 'cancelled',
  'was_panicked_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_verängstigt_worden': 'cancelled',
  'aus_dem_stundenplan_in_panik_versetzt_worden': 'cancelled', 'تجمع_تأسيسي_مجاني_بالكامل': 'exempted',
  'لقاء_تأسيسي_مجاني_بالكامل': 'exempted', 'completely_free_founding_gathering': 'exempted',
  'wholly_free_founding_meeting': 'exempted', 'completely_free_founding_meeting': 'exempted',
  'wholly_free_founding_gathering': 'exempted', 'völlig_kostenloses_gründungstreffen': 'exempted',
  'gänzlich_kostenlose_gründungsbegegnung': 'exempted', 'عوائد_بيع_روايات_رومانسيه': 'income',
  'romantic_novels_sales_revenue': 'income', 'einnahmen_aus_verkauf_romantischer_romane': 'income',
  'عوائد_بيع_روايات_رومانسية': 'income', 
  'notebooks_purchase_costs': 'expense', 'ausgaben_für_notizbuchanschaffung': 'expense',
  'تكاليف_شراء_دفاتر_ملاحظات': 'expense', 'كل_مائه_وتلاته_وتلاتين_شهر': 'every_133_months',
  'كل_مائه_وثلاثه_وثلاثين_شهر': 'every_133_months', 'every_one_hundred_thirty_three_months': 'every_133_months',
  'alle_einhundertdreiunddreißig_monate': 'every_133_months', 'كل_مائه_واتنين_وتلاتين_يوم': 'every_132_days',
  'كل_مائه_واثنين_وثلاثين_يوم': 'every_132_days', 'every_one_hundred_thirty_two_days': 'every_132_days',
  'alle_einhundertzweiunddreißig_tage': 'every_132_days', 'كل_تمانيه_وستين_سنه_وست_شهور': 'every_822_months',
  'every_sixty_eight_years_and_six_months': 'every_822_months', 'alle_achtundsechzig_jahre_und_sechs_monate': 'every_822_months',
};
// R141: قبضت مبلغ التجمع/اللقاء التمكيني بالكامل
// re-billed (التطويري/التنظيمي already read — swapped),
// لسه فلوس الحصة ما اتأججتليش/ما اتسعرتليش خالص owing,
// دفع اتنين وسبعين تمن الحصة بس partial, حضر من لحظة
// بداية التجمع/اللقاء التمكيني present, ما حضرش التجمع/
// اللقاء التمكيني النهاردة خالص absent, درس لايف عبر تيم
// سبيك/تطبيق تيم سبيك online, وجاهية في مقر المدرسة
// الغيانية/السورينامية offline (الجامايكية/الباهامية
// already read — swapped), اتفزع من جدول الحصص
// cancelled, تجمع/لقاء تمكيني مجاني بالكامل exempt,
// عوائد بيع روايات تاريخية/تكاليف شراء أشرطة لاصقة
// finance categories, كل مائة واتنين وتلاتين شهر/مائة
// وواحد وتلاتين يوم/سبعة وستين سنة وست شهور frequencies.
const R141_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_التمكيني_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_التمكيني_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_التمكيني_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_التمكيني_بالكامل': 'paid',
  'collected_the_empowering_gathering_amount_in_full': 'paid', 'received_the_empowering_gathering_amount_in_full': 'paid',
  'collected_the_empowering_meeting_amount_in_full': 'paid', 'received_the_empowering_meeting_amount_in_full': 'paid',
  'ermächtigungstreffenbeitrag_komplett_bekommen': 'paid', 'ermächtigungsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتأججتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتأججتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتسعرتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتسعرتليش_خالص': 'not_paid',
  'session_money_has_still_not_kindled_forth_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_kindled_forth_for_me_at_all': 'not_paid',
  'session_money_has_still_not_flamed_forth_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_flamed_forth_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgebrannt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgebrannt_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgeschwelt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgeschwelt_worden': 'not_paid',
  'دفع_اتنين_وسبعين_تمن_الحصه_بس': 'partial', 'paid_a_seventy_second_of_the_lesson_price': 'partial',
  'nur_ein_zweiundsiebzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_من_لحظه_بدايه_التجمع_التمكيني': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_التمكيني': 'present', 'حضر_بدايه_التجمع_التمكيني': 'present',
  'حضر_بدايه_اللقاء_التمكيني': 'present', 'present_from_the_moment_the_empowering_gathering_started': 'present',
  'present_from_the_moment_the_empowering_meeting_started': 'present', 'ab_dem_moment_des_ermächtigungstreffenstarts_anwesend': 'present',
  'ab_dem_moment_des_ermächtigungsbegegnungsstarts_anwesend': 'present', 'ما_حضرش_التجمع_التمكيني_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_التمكيني_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_التمكيني_خالص': 'absent',
  'ما_حضرش_اللقاء_التمكيني_خالص': 'absent', 'did_not_attend_the_empowering_gathering_at_all_today': 'absent',
  'did_not_attend_the_empowering_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_dem_heutigen_ermächtigungstreffen': 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_ermächtigungsbegegnung': 'absent', 'درس_لايف_عبر_تيم_سبيك': 'online',
  'حصه_لايف_عبر_تيم_سبيك': 'online', 'درس_مباشر_عبر_تيم_سبيك': 'online',
  'درس_لايف_علي_تيم_سبيك': 'online', 'درس_لايف_عبر_تطبيق_تيم_سبيك': 'online',
  'حصه_لايف_عبر_تطبيق_تيم_سبيك': 'online', 'درس_مباشر_عبر_تطبيق_تيم_سبيك': 'online',
  'درس_لايف_علي_تطبيق_تيم_سبيك': 'online', 'live_lesson_via_teamspeak': 'online',
  'live_lesson_via_teamspeak_app': 'online', 'live_lesson_via_the_teamspeak_app': 'online',
  'online_lesson_via_teamspeak': 'online', 'online_lesson_via_teamspeak_app': 'online',
  'online_lesson_via_the_teamspeak_app': 'online', 'live_stunde_über_teamspeak': 'online',
  'live_stunde_über_teamspeak_app': 'online', 'live_stunde_über_die_teamspeak_app': 'online',
  'online_stunde_über_teamspeak': 'online', 'online_stunde_über_teamspeak_app': 'online',
  'online_stunde_über_die_teamspeak_app': 'online', 'وجاهيه_في_مقر_المدرسه_الغيانيه': 'offline',
  'حضوري_في_مقر_المدرسه_الغيانيه': 'offline', 'face_to_face_at_the_guyanese_school': 'offline',
  'präsenz_in_der_guyanischen_schule': 'offline', 'وجاهيه_في_مقر_المدرسه_السوريناميه': 'offline',
  'حضوري_في_مقر_المدرسه_السوريناميه': 'offline', 'face_to_face_at_the_surinamese_school': 'offline',
  'präsenz_in_der_surinamischen_schule': 'offline', 'اتفزع_من_جدول_الحصص': 'cancelled',
  'اتفزع_من_الجدول': 'cancelled', 'was_frightened_off_the_schedule': 'cancelled',
  'was_alarmed_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_erschreckt_worden': 'cancelled',
  'aus_dem_stundenplan_aufgescheucht_worden': 'cancelled', 'تجمع_تمكيني_مجاني_بالكامل': 'exempted',
  'لقاء_تمكيني_مجاني_بالكامل': 'exempted', 'completely_free_empowering_gathering': 'exempted',
  'wholly_free_empowering_meeting': 'exempted', 'completely_free_empowering_meeting': 'exempted',
  'wholly_free_empowering_gathering': 'exempted', 'völlig_kostenloses_ermächtigungstreffen': 'exempted',
  'gänzlich_kostenlose_ermächtigungsbegegnung': 'exempted', 'عوائد_بيع_روايات_تاريخيه': 'income',
  'historical_novels_sales_revenue': 'income', 'einnahmen_aus_verkauf_historischer_romane': 'income',
  'عوائد_بيع_روايات_تاريخية': 'income', 'تكاليف_شراء_أشرطه_لاصقه': 'expense',
  'adhesive_tapes_purchase_costs': 'expense', 'ausgaben_für_klebebandanschaffung': 'expense',
  'تكاليف_شراء_أشرطة_لاصقة': 'expense', 'كل_مائه_واتنين_وتلاتين_شهر': 'every_132_months',
  'كل_مائه_واثنين_وثلاثين_شهر': 'every_132_months', 'every_one_hundred_thirty_two_months': 'every_132_months',
  'alle_einhundertzweiunddreißig_monate': 'every_132_months', 'كل_مائه_وواحد_وتلاتين_يوم': 'every_131_days',
  'كل_مائه_وواحد_وثلاثين_يوم': 'every_131_days', 'every_one_hundred_thirty_one_days': 'every_131_days',
  'alle_einhunderteinunddreißig_tage': 'every_131_days', 'كل_سبعه_وستين_سنه_وست_شهور': 'every_810_months',
  'every_sixty_seven_years_and_six_months': 'every_810_months', 'alle_siebenundsechzig_jahre_und_sechs_monate': 'every_810_months',
};
// R140: قبضت مبلغ التجمع/اللقاء التنظيمي بالكامل
// re-billed, لسه فلوس الحصة ما اتشرقتليش/ما اتشعتليش
// خالص owing, دفع واحد وسبعين تمن الحصة بس partial,
// حضر من لحظة بداية التجمع/اللقاء التنظيمي present,
// ما حضرش التجمع/اللقاء التنظيمي النهاردة خالص absent,
// درس لايف عبر بالتوك/تطبيق بالتوك online, وجاهية في مقر
// المدرسة الدومينيكانية/الهايتية offline, اتنفر من
// جدول الحصص cancelled, تجمع/لقاء تنظيمي مجاني بالكامل
// exempt, عوائد بيع روايات مصورة/تكاليف شراء خراطيش
// الحبر finance categories, كل مائة وواحد وتلاتين
// شهر/مائة وتلاتين يوم/ستة وستين سنة وست شهور frequencies.
const R140_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_التنظيمي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_التنظيمي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_التنظيمي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_التنظيمي_بالكامل': 'paid',
  'collected_the_organizational_gathering_amount_in_full': 'paid', 'received_the_organizational_gathering_amount_in_full': 'paid',
  'collected_the_organizational_meeting_amount_in_full': 'paid', 'received_the_organizational_meeting_amount_in_full': 'paid',
  'organisationstreffenbeitrag_komplett_bekommen': 'paid', 'organisationsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتشرقتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتشرقتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتشعتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتشعتليش_خالص': 'not_paid',
  'session_money_has_still_not_dawned_forth_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_dawned_forth_for_me_at_all': 'not_paid',
  'session_money_has_still_not_fulgured_forth_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_fulgured_forth_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgewittert_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgewittert_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgewitterleuchtet_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgewitterleuchtet_worden': 'not_paid',
  'دفع_واحد_وسبعين_تمن_الحصه_بس': 'partial', 'paid_a_seventy_first_of_the_lesson_price': 'partial',
  'nur_ein_einundsiebzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_من_لحظه_بدايه_التجمع_التنظيمي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_التنظيمي': 'present', 'حضر_بدايه_التجمع_التنظيمي': 'present',
  'حضر_بدايه_اللقاء_التنظيمي': 'present', 'present_from_the_moment_the_organizational_gathering_started': 'present',
  'present_from_the_moment_the_organizational_meeting_started': 'present', 'ab_dem_moment_des_organisationstreffenstarts_anwesend': 'present',
  'ab_dem_moment_des_organisationsbegegnungsstarts_anwesend': 'present', 'ما_حضرش_التجمع_التنظيمي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_التنظيمي_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_التنظيمي_خالص': 'absent',
  'ما_حضرش_اللقاء_التنظيمي_خالص': 'absent', 'did_not_attend_the_organizational_gathering_at_all_today': 'absent',
  'did_not_attend_the_organizational_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_dem_heutigen_organisationstreffen': 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_organisationsbegegnung': 'absent', 'درس_لايف_عبر_بالتوك': 'online',
  'حصه_لايف_عبر_بالتوك': 'online', 'درس_مباشر_عبر_بالتوك': 'online',
  'درس_لايف_علي_بالتوك': 'online', 'live_lesson_via_paltalk': 'online',
  'online_lesson_via_paltalk_app': 'online', 'live_lesson_via_paltalk_app': 'online',
  'online_lesson_via_paltalk': 'online', 'live_stunde_über_paltalk': 'online',
  'online_stunde_über_paltalk_app': 'online', 'live_stunde_über_paltalk_app': 'online',
  'online_stunde_über_paltalk': 'online', 'درس_لايف_عبر_تطبيق_بالتوك': 'online',
  'حصه_لايف_عبر_تطبيق_بالتوك': 'online', 'درس_مباشر_عبر_تطبيق_بالتوك': 'online',
  'درس_لايف_علي_تطبيق_بالتوك': 'online', 'live_lesson_via_the_paltalk_app': 'online',
  'online_lesson_via_the_paltalk_app': 'online', 'live_stunde_über_die_paltalk_app': 'online',
  'online_stunde_über_die_paltalk_app': 'online', 'وجاهيه_في_مقر_المدرسه_الدومينيكانيه': 'offline',
  'حضوري_في_مقر_المدرسه_الدومينيكانيه': 'offline', 'face_to_face_at_the_dominican_republic_school': 'offline',
  'präsenz_in_der_schule_der_dominikanischen_republik': 'offline', 'وجاهيه_في_مقر_المدرسه_الهايتيه': 'offline',
  'حضوري_في_مقر_المدرسه_الهايتيه': 'offline', 'face_to_face_at_the_republic_of_haiti_school': 'offline',
  'präsenz_in_der_schule_haitis': 'offline', 'اتنفر_من_جدول_الحصص': 'cancelled',
  'اتنفر_من_الجدول': 'cancelled', 'was_startled_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_aufgeschreckt_worden': 'cancelled', 'was_scared_off_the_schedule': 'cancelled',
  'تجمع_تنظيمي_مجاني_بالكامل': 'exempted', 'لقاء_تنظيمي_مجاني_بالكامل': 'exempted',
  'completely_free_organizational_gathering': 'exempted', 'wholly_free_organizational_meeting': 'exempted',
  'completely_free_organizational_meeting': 'exempted', 'wholly_free_organizational_gathering': 'exempted',
  'völlig_kostenloses_organisationstreffen': 'exempted', 'gänzlich_kostenlose_organisationsbegegnung': 'exempted',
  'عوائد_بيع_روايات_مصورة': 'income', 'illustrated_novel_sales_revenue': 'income',
  'einnahmen_aus_verkauf_von_bilderromanen': 'income', 'عوائد_بيع_روايات_مصوره': 'income',
  'تكاليف_شراء_خراطيش_الحبر': 'expense', 'ink_cartridges_purchase_costs': 'expense',
  'ausgaben_für_tintenpatronenanschaffung': 'expense', 'كل_مائه_وواحد_وتلاتين_شهر': 'every_131_months',
  'every_one_hundred_thirty_one_months': 'every_131_months', 'alle_einhunderteinunddreißig_monate': 'every_131_months',
  'كل_مائه_وتلاتين_يوم': 'every_130_days', 'every_one_hundred_thirty_days': 'every_130_days',
  'alle_einhundertdreißig_tage': 'every_130_days', 'كل_سته_وستين_سنه_وست_شهور': 'every_798_months',
  'every_sixty_six_years_and_six_months': 'every_798_months', 'alle_sechsundsechzig_jahre_und_sechs_monate': 'every_798_months',
  'كل_مائه_وواحد_وثلاثين_شهر': 'every_131_months', 'كل_مائة_وواحد_وثلاثين_شهر': 'every_131_months',
  'كل_مائة_وتلاتين_يوم': 'every_130_days', 'كل_ستة_وستين_سنة_وست_شهور': 'every_798_months',
};
// R139: قبضت مبلغ التجمع/اللقاء التنسيقي بالكامل
// re-billed, لسه فلوس الحصة ما اتبلجتليش/ما اتبزغتليش
// خالص owing, دفع سبعين تمن الحصة بس partial,
// حضر من لحظة بداية التجمع/اللقاء التنسيقي present,
// ما حضرش التجمع/اللقاء التنسيقي النهاردة خالص absent,
// درس لايف عبر هاجو/تطبيق هاجو online, وجاهية في مقر
// المدرسة الكوستاريكية/البنمية offline, اتقشط/اتستبعد من
// جدول الحصص cancelled, تجمع/لقاء تنسيقي مجاني بالكامل
// exempt, عوائد بيع روايات الأطفال/تكاليف شراء أظرف
// الورق finance categories, كل مائة وتلاتين
// شهر/مائة وتسعة وعشرين يوم/خمسة وستين سنة وست شهور frequencies.
const R139_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_التنسيقي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_التنسيقي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_التنسيقي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_التنسيقي_بالكامل': 'paid',
  'collected_the_coordinative_gathering_amount_in_full': 'paid', 'received_the_coordinative_gathering_amount_in_full': 'paid',
  'collected_the_coordinative_meeting_amount_in_full': 'paid', 'received_the_coordinative_meeting_amount_in_full': 'paid',
  'koordinationstreffenbeitrag_komplett_bekommen': 'paid', 'koordinationsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتبلجتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتبلجتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتبزغتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتبزغتليش_خالص': 'not_paid',
  'session_money_has_still_not_refulged_forth_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_refulged_forth_for_me_at_all': 'not_paid',
  'session_money_has_still_not_flared_forth_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_flared_forth_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgedämmert_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgedämmert_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgegraut_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgegraut_worden': 'not_paid',
  'دفع_سبعين_تمن_الحصه_بس': 'partial', 'paid_a_seventieth_of_the_lesson_price': 'partial',
  'nur_ein_siebzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_من_لحظه_بدايه_التجمع_التنسيقي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_التنسيقي': 'present', 'حضر_بدايه_التجمع_التنسيقي': 'present',
  'حضر_بدايه_اللقاء_التنسيقي': 'present', 'present_from_the_moment_the_coordinative_gathering_started': 'present',
  'present_from_the_moment_the_coordinative_meeting_started': 'present', 'ab_dem_moment_des_koordinationstreffenstarts_anwesend': 'present',
  'ab_dem_moment_des_koordinationsbegegnungsstarts_anwesend': 'present', 'ما_حضرش_التجمع_التنسيقي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_التنسيقي_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_التنسيقي_خالص': 'absent',
  'ما_حضرش_اللقاء_التنسيقي_خالص': 'absent', 'did_not_attend_the_coordinative_gathering_at_all_today': 'absent',
  'did_not_attend_the_coordinative_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_dem_heutigen_koordinationstreffen': 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_koordinationsbegegnung': 'absent', 'درس_لايف_عبر_هاجو': 'online',
  'حصه_لايف_عبر_هاجو': 'online', 'درس_مباشر_عبر_هاجو': 'online',
  'درس_لايف_علي_هاجو': 'online', 'live_lesson_via_hago': 'online',
  'online_lesson_via_hago_app': 'online', 'live_lesson_via_hago_app': 'online',
  'online_lesson_via_hago': 'online', 'live_stunde_über_hago': 'online',
  'online_stunde_über_hago_app': 'online', 'live_stunde_über_hago_app': 'online',
  'online_stunde_über_hago': 'online', 'درس_لايف_عبر_تطبيق_هاجو': 'online',
  'حصه_لايف_عبر_تطبيق_هاجو': 'online', 'درس_مباشر_عبر_تطبيق_هاجو': 'online',
  'درس_لايف_علي_تطبيق_هاجو': 'online', 'live_lesson_via_the_hago_app': 'online',
  'online_lesson_via_the_hago_app': 'online', 'live_stunde_über_die_hago_app': 'online',
  'online_stunde_über_die_hago_app': 'online', 'وجاهيه_في_مقر_المدرسه_الكوستاريكيه': 'offline',
  'حضوري_في_مقر_المدرسه_الكوستاريكيه': 'offline', 'face_to_face_at_the_costa_rican_school': 'offline',
  'präsenz_in_der_costaricanischen_schule': 'offline', 'وجاهيه_في_مقر_المدرسه_البنميه': 'offline',
  'حضوري_في_مقر_المدرسه_البنميه': 'offline', 'face_to_face_at_the_panamanian_school': 'offline',
  'präsenz_in_der_panamaischen_schule': 'offline', 'اتقشط_من_جدول_الحصص': 'cancelled',
  'اتقشط_من_الجدول': 'cancelled', 'was_bumped_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_gestoßen_worden': 'cancelled', 'was_knocked_off_the_schedule': 'cancelled',
  'اتستبعد_من_جدول_الحصص': 'cancelled', 'اتستبعد_من_الجدول': 'cancelled',
  'تجمع_تنسيقي_مجاني_بالكامل': 'exempted', 'لقاء_تنسيقي_مجاني_بالكامل': 'exempted',
  'completely_free_coordinative_gathering': 'exempted', 'wholly_free_coordinative_meeting': 'exempted',
  'completely_free_coordinative_meeting': 'exempted', 'wholly_free_coordinative_gathering': 'exempted',
  'völlig_kostenloses_koordinationstreffen': 'exempted', 'gänzlich_kostenlose_koordinationsbegegnung': 'exempted',
  'عوائد_بيع_روايات_الأطفال': 'income', 'children_novel_sales_revenue': 'income',
  'einnahmen_aus_verkauf_von_kinderromanen': 'income', 'einnahmen_aus_verkauf_von_kinder_romanen': 'income',
  'تكاليف_شراء_أظرف_الورق': 'expense', 'paper_clips_purchase_costs': 'expense',
  'ausgaben_für_büroklammernanschaffung': 'expense', 'كل_مائه_وتلاتين_شهر': 'every_130_months',
  'every_one_hundred_thirty_months': 'every_130_months', 'alle_einhundertdreißig_monate': 'every_130_months',
  'كل_مائه_وتسعه_وعشرين_يوم': 'every_129_days', 'every_one_hundred_twenty_nine_days': 'every_129_days',
  'alle_einhundertneunundzwanzig_tage': 'every_129_days', 'كل_خمسه_وستين_سنه_وست_شهور': 'every_786_months',
  'every_sixty_five_years_and_six_months': 'every_786_months', 'alle_fünfundsechzig_jahre_und_sechs_monate': 'every_786_months',
  'عوائد_بيع_روايات_الاطفال': 'income', 'تكاليف_شراء_اظرف_الورق': 'expense',
  'كل_مائه_وثلاثين_شهر': 'every_130_months', 'كل_مائة_وثلاثين_شهر': 'every_130_months',
};
// R138: قبضت مبلغ التجمع/اللقاء التكاملي بالكامل
// re-billed, لسه فلوس الحصة ما اتبهرجتليش/ما اترصعتليش
// خالص owing, دفع تسعة وستين تمن الحصة بس partial,
// حضر من لحظة بداية التجمع/اللقاء التكاملي present,
// ما حضرش التجمع/اللقاء التكاملي النهاردة خالص absent,
// درس لايف عبر يوبو/تطبيق يوبو online, وجاهية في مقر
// المدرسة الغواتيمالية/النيكاراغوية offline, اتزحزح/اتزال من
// جدول الحصص cancelled, تجمع/لقاء تكاملي مجاني بالكامل
// exempt, عوائد بيع روايات الشلال/تكاليف شراء مظاريف
// الورق finance categories, كل مائة وتسعة وعشرين
// شهر/مائة وتمانية وعشرين يوم/أربعة وستين سنة وست شهور frequencies.
const R138_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_التكاملي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_التكاملي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_التكاملي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_التكاملي_بالكامل': 'paid',
  'collected_the_integrative_gathering_amount_in_full': 'paid', 'received_the_integrative_gathering_amount_in_full': 'paid',
  'collected_the_integrative_meeting_amount_in_full': 'paid', 'received_the_integrative_meeting_amount_in_full': 'paid',
  'integrationstreffenbeitrag_komplett_bekommen': 'paid', 'integrationsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتبهرجتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتبهرجتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اترصعتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اترصعتليش_خالص': 'not_paid',
  'session_money_has_still_not_phosphoresced_forth_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_phosphoresced_forth_for_me_at_all': 'not_paid',
  'session_money_has_still_not_lambently_shone_forth_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_lambently_shone_forth_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgeschillert_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgeschillert_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgephosphoresziert_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgephosphoresziert_worden': 'not_paid',
  'دفع_تسعه_وستين_تمن_الحصه_بس': 'partial', 'paid_a_sixty_ninth_of_the_lesson_price': 'partial',
  'nur_ein_neunundsechzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_من_لحظه_بدايه_التجمع_التكاملي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_التكاملي': 'present', 'حضر_بدايه_التجمع_التكاملي': 'present',
  'حضر_بدايه_اللقاء_التكاملي': 'present', 'present_from_the_moment_the_integrative_gathering_started': 'present',
  'present_from_the_moment_the_integrative_meeting_started': 'present', 'ab_dem_moment_des_integrationstreffenstarts_anwesend': 'present',
  'ab_dem_moment_des_integrationsbegegnungsstarts_anwesend': 'present', 'ما_حضرش_التجمع_التكاملي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_التكاملي_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_التكاملي_خالص': 'absent',
  'ما_حضرش_اللقاء_التكاملي_خالص': 'absent', 'did_not_attend_the_integrative_gathering_at_all_today': 'absent',
  'did_not_attend_the_integrative_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_dem_heutigen_integrationstreffen': 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_integrationsbegegnung': 'absent', 'درس_لايف_عبر_يوبو': 'online',
  'حصه_لايف_عبر_يوبو': 'online', 'درس_مباشر_عبر_يوبو': 'online',
  'درس_لايف_علي_يوبو': 'online', 'live_lesson_via_yubo': 'online',
  'online_lesson_via_yubo_app': 'online', 'live_lesson_via_yubo_app': 'online',
  'online_lesson_via_yubo': 'online', 'live_stunde_über_yubo': 'online',
  'online_stunde_über_yubo_app': 'online', 'live_stunde_über_yubo_app': 'online',
  'online_stunde_über_yubo': 'online', 'درس_لايف_عبر_تطبيق_يوبو': 'online',
  'حصه_لايف_عبر_تطبيق_يوبو': 'online', 'درس_مباشر_عبر_تطبيق_يوبو': 'online',
  'درس_لايف_علي_تطبيق_يوبو': 'online', 'live_lesson_via_the_yubo_app': 'online',
  'online_lesson_via_the_yubo_app': 'online', 'live_stunde_über_die_yubo_app': 'online',
  'online_stunde_über_die_yubo_app': 'online', 'وجاهيه_في_مقر_المدرسه_الغواتيماليه': 'offline',
  'حضوري_في_مقر_المدرسه_الغواتيماليه': 'offline', 'face_to_face_at_the_guatemalan_school': 'offline',
  'präsenz_in_der_guatemaltekischen_schule': 'offline', 'وجاهيه_في_مقر_المدرسه_النيكاراغويه': 'offline',
  'حضوري_في_مقر_المدرسه_النيكاراغويه': 'offline', 'face_to_face_at_the_nicaraguan_school': 'offline',
  'präsenz_in_der_nicaraguanischen_schule': 'offline', 'اتزحزح_من_جدول_الحصص': 'cancelled',
  'اتزحزح_من_الجدول': 'cancelled', 'was_displaced_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_verdrängt_worden': 'cancelled', 'was_ousted_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_verstoßen_worden': 'cancelled', 'اتزال_من_جدول_الحصص': 'cancelled',
  'اتزال_من_الجدول': 'cancelled', 'تجمع_تكاملي_مجاني_بالكامل': 'exempted',
  'لقاء_تكاملي_مجاني_بالكامل': 'exempted', 'completely_free_integrative_gathering': 'exempted',
  'wholly_free_integrative_meeting': 'exempted', 'completely_free_integrative_meeting': 'exempted',
  'wholly_free_integrative_gathering': 'exempted', 'völlig_kostenloses_integrationstreffen': 'exempted',
  'gänzlich_kostenlose_integrationsbegegnung': 'exempted', 'عوائد_بيع_روايات_الشلال': 'income',
  'waterfall_novel_sales_revenue': 'income', 'einnahmen_aus_verkauf_von_wasserfallromanen': 'income',
  'einnahmen_aus_verkauf_von_wasserfall_romanen': 'income', 'تكاليف_شراء_مظاريف_الورق': 'expense',
  'paper_envelope_purchase_costs': 'expense', 'paper_envelopes_purchase_costs': 'expense',
  'ausgaben_für_briefumschlägeanschaffung': 'expense', 'كل_مائه_وتسعه_وعشرين_شهر': 'every_129_months',
  'every_one_hundred_twenty_nine_months': 'every_129_months', 'alle_einhundertneunundzwanzig_monate': 'every_129_months',
  'كل_مائه_وتمانيه_وعشرين_يوم': 'every_128_days', 'every_one_hundred_twenty_eight_days': 'every_128_days',
  'alle_einhundertachtundzwanzig_tage': 'every_128_days', 'كل_أربعه_وستين_سنه_وست_شهور': 'every_774_months',
  'كل_اربعه_وستين_سنه_وست_شهور': 'every_774_months', 'every_sixty_four_years_and_six_months': 'every_774_months',
  'alle_vierundsechzig_jahre_und_sechs_monate': 'every_774_months',
};
// R137: قبضت مبلغ التجمع/اللقاء التواصلي بالكامل
// re-billed, لسه فلوس الحصة ما اتلعلعتليش/ما اتبرقشتليش
// خالص owing, دفع تمانية وستين تمن الحصة بس partial,
// حضر من لحظة بداية التجمع/اللقاء التواصلي present,
// ما حضرش التجمع/اللقاء التواصلي النهاردة خالص absent,
// درس لايف عبر نيمو/تطبيق نيمو online, وجاهية في مقر
// المدرسة البليزية/الهندوراسية offline, اتجمد/اتعطل من
// جدول الحصص cancelled, تجمع/لقاء تواصلي مجاني بالكامل
// exempt, عوائد بيع روايات المنارة/تكاليف شراء دبابيس
// الورق finance categories, كل مائة وتمانية وعشرين
// شهر/مائة وسبعة وعشرين يوم/تلاتة وستين سنة وست شهور frequencies.
const R137_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_التواصلي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_التواصلي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_التواصلي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_التواصلي_بالكامل': 'paid',
  'collected_the_communicative_gathering_amount_in_full': 'paid', 'received_the_communicative_gathering_amount_in_full': 'paid',
  'collected_the_communicative_meeting_amount_in_full': 'paid', 'received_the_communicative_meeting_amount_in_full': 'paid',
  'kommunikationstreffenbeitrag_komplett_bekommen': 'paid', 'kommunikationsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتلعلعتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتلعلعتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتبرقشتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتبرقشتليش_خالص': 'not_paid',
  'session_money_has_still_not_fulgurated_forth_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_fulgurated_forth_for_me_at_all': 'not_paid',
  'session_money_has_still_not_resplended_forth_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_resplended_forth_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgeprangt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgeprangt_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgeflickert_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgeflickert_worden': 'not_paid',
  'دفع_تمانيه_وستين_تمن_الحصه_بس': 'partial', 'paid_a_sixty_eighth_of_the_lesson_price': 'partial',
  'nur_ein_achtundsechzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_من_لحظه_بدايه_التجمع_التواصلي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_التواصلي': 'present', 'حضر_بدايه_التجمع_التواصلي': 'present',
  'حضر_بدايه_اللقاء_التواصلي': 'present', 'present_from_the_moment_the_communicative_gathering_started': 'present',
  'present_from_the_moment_the_communicative_meeting_started': 'present', 'ab_dem_moment_des_kommunikationstreffenstarts_anwesend': 'present',
  'ab_dem_moment_des_kommunikationsbegegnungsstarts_anwesend': 'present', 'ما_حضرش_التجمع_التواصلي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_التواصلي_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_التواصلي_خالص': 'absent',
  'ما_حضرش_اللقاء_التواصلي_خالص': 'absent', 'did_not_attend_the_communicative_gathering_at_all_today': 'absent',
  'did_not_attend_the_communicative_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_dem_heutigen_kommunikationstreffen': 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_kommunikationsbegegnung': 'absent', 'درس_لايف_عبر_نيمو': 'online',
  'حصه_لايف_عبر_نيمو': 'online', 'درس_مباشر_عبر_نيمو': 'online',
  'درس_لايف_علي_نيمو': 'online', 'live_lesson_via_nimo': 'online',
  'online_lesson_via_nimo_app': 'online', 'live_lesson_via_nimo_app': 'online',
  'online_lesson_via_nimo': 'online', 'live_stunde_über_nimo': 'online',
  'online_stunde_über_nimo_app': 'online', 'live_stunde_über_nimo_app': 'online',
  'online_stunde_über_nimo': 'online', 'درس_لايف_عبر_تطبيق_نيمو': 'online',
  'حصه_لايف_عبر_تطبيق_نيمو': 'online', 'درس_مباشر_عبر_تطبيق_نيمو': 'online',
  'درس_لايف_علي_تطبيق_نيمو': 'online', 'live_lesson_via_the_nimo_app': 'online',
  'online_lesson_via_the_nimo_app': 'online', 'live_stunde_über_die_nimo_app': 'online',
  'online_stunde_über_die_nimo_app': 'online', 'وجاهيه_في_مقر_المدرسه_البليزيه': 'offline',
  'حضوري_في_مقر_المدرسه_البليزيه': 'offline', 'face_to_face_at_the_belizean_school': 'offline',
  'präsenz_in_der_belizischen_schule': 'offline', 'وجاهيه_في_مقر_المدرسه_الهندوراسيه': 'offline',
  'حضوري_في_مقر_المدرسه_الهندوراسيه': 'offline', 'face_to_face_at_the_honduran_school': 'offline',
  'präsenz_in_der_honduranischen_schule': 'offline', 'اتجمد_من_جدول_الحصص': 'cancelled',
  'اتجمد_من_الجدول': 'cancelled', 'was_frozen_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_eingefroren_worden': 'cancelled', 'was_suspended_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_ausgesetzt_worden': 'cancelled', 'اتعطل_من_جدول_الحصص': 'cancelled',
  'اتعطل_من_الجدول': 'cancelled', 'تجمع_تواصلي_مجاني_بالكامل': 'exempted',
  'لقاء_تواصلي_مجاني_بالكامل': 'exempted', 'completely_free_communicative_gathering': 'exempted',
  'wholly_free_communicative_meeting': 'exempted', 'completely_free_communicative_meeting': 'exempted',
  'wholly_free_communicative_gathering': 'exempted', 'völlig_kostenloses_kommunikationstreffen': 'exempted',
  'gänzlich_kostenlose_kommunikationsbegegnung': 'exempted', 'عوائد_بيع_روايات_المناره': 'income',
  'lighthouse_novel_sales_revenue': 'income', 'einnahmen_aus_verkauf_von_leuchtturmromanen': 'income',
  'einnahmen_aus_verkauf_von_leuchtturm_romanen': 'income', 'تكاليف_شراء_دبابيس_الورق': 'expense',
  'paper_pin_purchase_costs': 'expense', 'paper_pins_purchase_costs': 'expense',
  'ausgaben_für_heftzweckenanschaffung': 'expense', 'ausgaben_für_reißzweckenanschaffung': 'expense',
  'كل_مائه_وتمانيه_وعشرين_شهر': 'every_128_months', 'every_one_hundred_twenty_eight_months': 'every_128_months',
  'alle_einhundertachtundzwanzig_monate': 'every_128_months', 'كل_مائه_وسبعه_وعشرين_يوم': 'every_127_days',
  'every_one_hundred_twenty_seven_days': 'every_127_days', 'alle_einhundertsiebenundzwanzig_tage': 'every_127_days',
  'كل_تلاته_وستين_سنه_وست_شهور': 'every_762_months', 'كل_ثلاثه_وستين_سنه_وست_شهور': 'every_762_months',
  'every_sixty_three_years_and_six_months': 'every_762_months', 'alle_dreiundsechzig_jahre_und_sechs_monate': 'every_762_months',
};
// R136: قبضت مبلغ التجمع/اللقاء الترابطي بالكامل
// re-billed, لسه فلوس الحصة ما اتبهجتليش/ما اتسرجتليش
// خالص owing, دفع سبعة وستين تمن الحصة بس partial,
// حضر من لحظة بداية التجمع/اللقاء الترابطي present,
// ما حضرش التجمع/اللقاء الترابطي النهاردة خالص absent,
// درس لايف عبر يوناو/هاكونا/تطبيق لايكي online, وجاهية
// في مقر المدرسة الكيتية/النيفيسية offline, اتوارى/اتخبى
// من جدول الحصص cancelled, تجمع/لقاء ترابطي مجاني
// بالكامل exempt, عوائد بيع روايات الميناء/تكاليف شراء
// صمغ الأقلام finance categories, كل مائة وسبعة وعشرين
// شهر/مائة وستة وعشرين يوم/اتنين وستين سنة وست شهور frequencies.
const R136_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_الترابطي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_الترابطي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_الترابطي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_الترابطي_بالكامل': 'paid',
  'collected_the_connective_gathering_amount_in_full': 'paid', 'received_the_connective_gathering_amount_in_full': 'paid',
  'collected_the_connective_meeting_amount_in_full': 'paid', 'received_the_connective_meeting_amount_in_full': 'paid',
  'verbindungstreffenbeitrag_komplett_bekommen': 'paid', 'verbindungsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتبهجتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتبهجتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتسرجتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتسرجتليش_خالص': 'not_paid',
  'session_money_has_still_not_coruscated_forth_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_coruscated_forth_for_me_at_all': 'not_paid',
  'session_money_has_still_not_effulged_forth_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_effulged_forth_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgegleißt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgegleißt_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgeschienen_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgeschienen_worden': 'not_paid',
  'دفع_سبعه_وستين_تمن_الحصه_بس': 'partial', 'paid_a_sixty_seventh_of_the_lesson_price': 'partial',
  'nur_ein_siebenundsechzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_من_لحظه_بدايه_التجمع_الترابطي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_الترابطي': 'present', 'حضر_بدايه_التجمع_الترابطي': 'present',
  'حضر_بدايه_اللقاء_الترابطي': 'present', 'present_from_the_moment_the_connective_gathering_started': 'present',
  'present_from_the_moment_the_connective_meeting_started': 'present', 'ab_dem_moment_des_verbindungstreffenstarts_anwesend': 'present',
  'ab_dem_moment_des_verbindungsbegegnungsstarts_anwesend': 'present', 'ما_حضرش_التجمع_الترابطي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_الترابطي_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_الترابطي_خالص': 'absent',
  'ما_حضرش_اللقاء_الترابطي_خالص': 'absent', 'did_not_attend_the_connective_gathering_at_all_today': 'absent',
  'did_not_attend_the_connective_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_dem_heutigen_verbindungstreffen': 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_verbindungsbegegnung': 'absent', 'درس_لايف_عبر_يوناو': 'online',
  'حصه_لايف_عبر_يوناو': 'online', 'درس_مباشر_عبر_يوناو': 'online',
  'درس_لايف_علي_يوناو': 'online', 'live_lesson_via_younow': 'online',
  'online_lesson_via_younow_app': 'online', 'live_lesson_via_younow_app': 'online',
  'online_lesson_via_younow': 'online', 'live_stunde_über_younow': 'online',
  'online_stunde_über_younow_app': 'online', 'live_stunde_über_younow_app': 'online',
  'online_stunde_über_younow': 'online', 'درس_لايف_عبر_هاكونا': 'online',
  'حصه_لايف_عبر_هاكونا': 'online', 'درس_مباشر_عبر_هاكونا': 'online',
  'درس_لايف_علي_هاكونا': 'online', 'live_lesson_via_hakuna': 'online',
  'online_lesson_via_hakuna_app': 'online', 'live_lesson_via_hakuna_app': 'online',
  'online_lesson_via_hakuna': 'online', 'live_stunde_über_hakuna': 'online',
  'online_stunde_über_hakuna_app': 'online', 'live_stunde_über_hakuna_app': 'online',
  'online_stunde_über_hakuna': 'online', 'درس_لايف_عبر_تطبيق_لايكي': 'online',
  'حصه_لايف_عبر_تطبيق_لايكي': 'online', 'درس_مباشر_عبر_تطبيق_لايكي': 'online',
  'درس_لايف_علي_تطبيق_لايكي': 'online', 'live_lesson_via_likee_app': 'online',
  'online_lesson_via_the_likee_app': 'online', 'live_lesson_via_the_likee_app': 'online',
  'online_lesson_via_likee_app': 'online', 'live_stunde_über_likee_app': 'online',
  'online_stunde_über_die_likee_app': 'online', 'live_stunde_über_die_likee_app': 'online',
  'online_stunde_über_likee_app': 'online', 'وجاهيه_في_مقر_المدرسه_الكيتيه': 'offline',
  'حضوري_في_مقر_المدرسه_الكيتيه': 'offline', 'face_to_face_at_the_kittitian_school': 'offline',
  'präsenz_in_der_kittitianischen_schule': 'offline', 'وجاهيه_في_مقر_المدرسه_النيفيسيه': 'offline',
  'حضوري_في_مقر_المدرسه_النيفيسيه': 'offline', 'face_to_face_at_the_nevisian_school': 'offline',
  'präsenz_in_der_nevisianischen_schule': 'offline', 'اتواري_من_جدول_الحصص': 'cancelled',
  'اتواري_من_الجدول': 'cancelled', 'was_hidden_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_versteckt_worden': 'cancelled', 'was_concealed_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_verborgen_worden': 'cancelled', 'اتخبي_من_جدول_الحصص': 'cancelled',
  'اتخبي_من_الجدول': 'cancelled', 'تجمع_ترابطي_مجاني_بالكامل': 'exempted',
  'لقاء_ترابطي_مجاني_بالكامل': 'exempted', 'completely_free_connective_gathering': 'exempted',
  'wholly_free_connective_meeting': 'exempted', 'completely_free_connective_meeting': 'exempted',
  'wholly_free_connective_gathering': 'exempted', 'völlig_kostenloses_verbindungstreffen': 'exempted',
  'gänzlich_kostenlose_verbindungsbegegnung': 'exempted', 'عوائد_بيع_روايات_الميناء': 'income',
  'harbour_novel_sales_revenue': 'income', 'harbor_novel_sales_revenue': 'income',
  'einnahmen_aus_verkauf_von_hafenromanen': 'income', 'einnahmen_aus_verkauf_von_hafen_romanen': 'income',
  'تكاليف_شراء_صمغ_الأقلام': 'expense', 'تكاليف_شراء_أصماغ_الأقلام': 'expense',
  'pencil_glue_purchase_costs': 'expense', 'pencil_glues_purchase_costs': 'expense',
  'ausgaben_für_kleberanschaffung': 'expense', 'ausgaben_für_leimanschaffung': 'expense',
  'كل_مائه_وسبعه_وعشرين_شهر': 'every_127_months', 'every_one_hundred_twenty_seven_months': 'every_127_months',
  'alle_einhundertsiebenundzwanzig_monate': 'every_127_months', 'كل_مائه_وسته_وعشرين_يوم': 'every_126_days',
  'every_one_hundred_twenty_six_days': 'every_126_days', 'alle_einhundertsechsundzwanzig_tage': 'every_126_days',
  'كل_اتنين_وستين_سنه_وست_شهور': 'every_750_months', 'كل_اثنين_وستين_سنه_وست_شهور': 'every_750_months',
  'every_sixty_two_years_and_six_months': 'every_750_months', 'alle_zweiundsechzig_jahre_und_sechs_monate': 'every_750_months',
};
// R135: قبضت مبلغ التجمع/اللقاء التبادلي بالكامل
// re-billed, لسه فلوس الحصة ما اتسطعتليش/ما اتضيأتليش
// خالص owing, دفع ستة وستين تمن الحصة بس partial,
// حضر من لحظة بداية التجمع/اللقاء التبادلي present,
// ما حضرش التجمع/اللقاء التبادلي النهاردة خالص absent,
// درس لايف عبر لايف مي online, وجاهية في مقر المدرسة
// الأنتيغوية/البربودية offline, اتفادى/اتنصل من جدول
// الحصص cancelled, تجمع/لقاء تبادلي مجاني بالكامل
// exempt, عوائد بيع روايات الشاطئ/تكاليف شراء
// أستيكة الأقلام finance categories, كل مائة وستة
// وعشرين شهر/مائة وخمسة وعشرين يوم/واحد وستين سنة وست شهور frequencies.
const R135_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_التبادلي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_التبادلي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_التبادلي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_التبادلي_بالكامل': 'paid',
  'collected_the_reciprocal_gathering_amount_in_full': 'paid', 'received_the_reciprocal_gathering_amount_in_full': 'paid',
  'collected_the_reciprocal_meeting_amount_in_full': 'paid', 'received_the_reciprocal_meeting_amount_in_full': 'paid',
  'austauschtreffenbeitrag_komplett_bekommen': 'paid', 'austauschbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصة_ما_اتسطعتليش_خالص': 'not_paid', 'لسه_فلوس_الحصه_ما_اتسطعتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتسطعتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتضيأتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصة_ما_اتضياتليش_خالص': 'not_paid', 'لسه_فلوس_الحصه_ما_اتضيأتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتضياتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتضيأتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتضياتليش_خالص': 'not_paid', 'session_money_has_still_not_flashed_forth_for_me_at_all': 'not_paid',
  'lesson_money_has_still_not_flashed_forth_for_me_at_all': 'not_paid', 'session_money_has_still_not_glittered_forth_for_me_at_all': 'not_paid',
  'lesson_money_has_still_not_glittered_forth_for_me_at_all': 'not_paid', 'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgeflimmert_worden': 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgeflimmert_worden': 'not_paid', 'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgewabert_worden': 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgewabert_worden': 'not_paid', 'دفع_ستة_وستين_تمن_الحصة_بس': 'partial',
  'دفع_سته_وستين_تمن_الحصه_بس': 'partial', 'paid_a_sixty_sixth_of_the_lesson_price': 'partial',
  'nur_ein_sechsundsechzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_من_لحظة_بداية_التجمع_التبادلي': 'present',
  'حضر_من_لحظه_بدايه_التجمع_التبادلي': 'present', 'حضر_من_لحظة_بداية_اللقاء_التبادلي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_التبادلي': 'present', 'حضر_بداية_التجمع_التبادلي': 'present',
  'حضر_بدايه_التجمع_التبادلي': 'present', 'حضر_بداية_اللقاء_التبادلي': 'present',
  'حضر_بدايه_اللقاء_التبادلي': 'present', 'present_from_the_moment_the_reciprocal_gathering_started': 'present',
  'present_from_the_moment_the_reciprocal_meeting_started': 'present', 'ab_dem_moment_des_austauschtreffenstarts_anwesend': 'present',
  'ab_dem_moment_des_austauschbegegnungsstarts_anwesend': 'present', 'ما_حضرش_التجمع_التبادلي_النهاردة_خالص': 'absent',
  'ما_حضرش_التجمع_التبادلي_النهارده_خالص': 'absent', 'ما_حضرش_اللقاء_التبادلي_النهاردة_خالص': 'absent',
  'ما_حضرش_اللقاء_التبادلي_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_التبادلي_خالص': 'absent',
  'ما_حضرش_اللقاء_التبادلي_خالص': 'absent', 'did_not_attend_the_reciprocal_gathering_at_all_today': 'absent',
  'did_not_attend_the_reciprocal_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_dem_heutigen_austauschtreffen': 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_austauschbegegnung': 'absent', 'درس_لايف_عبر_لايف_مي': 'online',
  'حصة_لايف_عبر_لايف_مي': 'online', 'حصه_لايف_عبر_لايف_مي': 'online',
  'درس_مباشر_عبر_لايف_مي': 'online', 'درس_لايف_على_لايف_مي': 'online',
  'درس_لايف_علي_لايف_مي': 'online', 'live_lesson_via_liveme': 'online',
  'online_lesson_via_liveme_app': 'online', 'live_lesson_via_liveme_app': 'online',
  'online_lesson_via_liveme': 'online', 'live_stunde_über_liveme': 'online',
  'online_stunde_über_liveme_app': 'online', 'live_stunde_über_liveme_app': 'online',
  'online_stunde_über_liveme': 'online', 'وجاهية_في_مقر_المدرسة_الأنتيغوية': 'offline',
  'وجاهيه_في_مقر_المدرسه_الأنتيغويه': 'offline', 'حضوري_في_مقر_المدرسة_الأنتيغوية': 'offline',
  'حضوري_في_مقر_المدرسه_الأنتيغويه': 'offline', 'face_to_face_at_the_antiguan_school': 'offline',
  'präsenz_in_der_antiguaischen_schule': 'offline', 'وجاهية_في_مقر_المدرسة_البربودية': 'offline',
  'وجاهيه_في_مقر_المدرسه_البربوديه': 'offline', 'حضوري_في_مقر_المدرسة_البربودية': 'offline',
  'حضوري_في_مقر_المدرسه_البربوديه': 'offline', 'face_to_face_at_the_barbudan_school': 'offline',
  'präsenz_in_der_barbudanischen_schule': 'offline', 'اتفادي_من_جدول_الحصص': 'cancelled',
  'اتفادي_من_الجدول': 'cancelled', 'اتفاديت_من_جدول_الحصص': 'cancelled',
  'اتفاديت_من_الجدول': 'cancelled', 'was_sidestepped_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_entwichen_worden': 'cancelled', 'اتنصل_من_جدول_الحصص': 'cancelled',
  'اتنصل_من_الجدول': 'cancelled', 'اتنصلت_من_جدول_الحصص': 'cancelled',
  'اتنصلت_من_الجدول': 'cancelled', 'was_circumvented_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_umfahren_worden': 'cancelled', 'تجمع_تبادلي_مجاني_بالكامل': 'exempted',
  'لقاء_تبادلي_مجاني_بالكامل': 'exempted', 'completely_free_reciprocal_gathering': 'exempted',
  'wholly_free_reciprocal_meeting': 'exempted', 'completely_free_reciprocal_meeting': 'exempted',
  'wholly_free_reciprocal_gathering': 'exempted', 'völlig_kostenloses_austauschtreffen': 'exempted',
  'gänzlich_kostenlose_austauschbegegnung': 'exempted', 'عوائد_بيع_روايات_الشاطئ': 'income',
  'beach_novel_sales_revenue': 'income', 'einnahmen_aus_verkauf_von_strandromanen': 'income',
  'einnahmen_aus_verkauf_von_strand_romanen': 'income', 'تكاليف_شراء_أستيكه_الأقلام': 'expense',
  'تكاليف_شراء_أستيكه_الاقلام': 'expense', 'pencil_eraser_purchase_costs': 'expense',
  'pencil_erasers_purchase_costs': 'expense', 'ausgaben_für_radiereranschaffung': 'expense',
  'كل_مائة_وستة_وعشرين_شهر': 'every_126_months', 'كل_مائه_وسته_وعشرين_شهر': 'every_126_months',
  'every_one_hundred_twenty_six_months': 'every_126_months', 'alle_einhundertsechsundzwanzig_monate': 'every_126_months',
  'كل_مائة_وخمسة_وعشرين_يوم': 'every_125_days',
  'كل_مائه_وخمسه_وعشرين_يوم': 'every_125_days',
  'every_one_hundred_twenty_five_days': 'every_125_days', 'alle_einhundertfünfundzwanzig_tage': 'every_125_days',
  'كل_واحد_وستين_سنة_وست_شهور': 'every_738_months', 'كل_واحد_وستين_سنه_وست_شهور': 'every_738_months',
  'every_sixty_one_years_and_six_months': 'every_738_months', 'alle_einundsechzig_jahre_und_sechs_monate': 'every_738_months',
  'تكاليف_شراء_أستيكات_الأقلام': 'expense', 'ausgaben_für_löscheranschaffung': 'expense',
};
// R134: قبضت مبلغ التجمع/اللقاء التكافلي بالكامل
// re-billed, لسه فلوس الحصة ما اتساطعتليش/ما اتضوأتليش
// خالص owing, دفع خمسة وستين تمن الحصة بس partial,
// حضر من لحظة بداية التجمع/اللقاء التكافلي present,
// ما حضرش التجمع/اللقاء التكافلي النهاردة خالص absent,
// درس لايف عبر كواي online, وجاهية في مقر المدرسة
// الغرينادية/السانت لوسية offline, اتزوغ/اتفر من جدول
// الحصص cancelled, تجمع/لقاء تكافلي مجاني بالكامل
// exempt, عوائد بيع روايات الوادي/تكاليف شراء
// مماحي الأقلام finance categories, كل مائة وخمسة
// وعشرين شهر/مائة وأربعة وعشرين يوم/ستين سنة وست شهور frequencies.
const R134_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_التكافلي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_التكافلي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_التكافلي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_التكافلي_بالكامل': 'paid',
  'collected_the_mutual_aid_gathering_amount_in_full': 'paid', 'received_the_mutual_aid_gathering_amount_in_full': 'paid',
  'collected_the_mutual_aid_meeting_amount_in_full': 'paid', 'received_the_mutual_aid_meeting_amount_in_full': 'paid',
  'takafultreffenbeitrag_komplett_bekommen': 'paid', 'takafulbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصة_ما_اتساطعتليش_خالص': 'not_paid', 'لسه_فلوس_الحصه_ما_اتساطعتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتساطعتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتضوأتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصة_ما_اتضواتليش_خالص': 'not_paid', 'لسه_فلوس_الحصه_ما_اتضوأتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتضواتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتضوأتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتضواتليش_خالص': 'not_paid', 'session_money_has_still_not_glistened_forth_for_me_at_all': 'not_paid',
  'lesson_money_has_still_not_glistened_forth_for_me_at_all': 'not_paid', 'session_money_has_still_not_scintillated_forth_for_me_at_all': 'not_paid',
  'lesson_money_has_still_not_scintillated_forth_for_me_at_all': 'not_paid', 'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgeglimmt_worden': 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgeglimmt_worden': 'not_paid', 'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgeglüht_worden': 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgeglüht_worden': 'not_paid', 'دفع_خمسة_وستين_تمن_الحصة_بس': 'partial',
  'دفع_خمسه_وستين_تمن_الحصه_بس': 'partial', 'paid_a_sixty_fifth_of_the_lesson_price': 'partial',
  'nur_ein_fünfundsechzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_من_لحظة_بداية_التجمع_التكافلي': 'present',
  'حضر_من_لحظه_بدايه_التجمع_التكافلي': 'present', 'حضر_من_لحظة_بداية_اللقاء_التكافلي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_التكافلي': 'present', 'حضر_بداية_التجمع_التكافلي': 'present',
  'حضر_بدايه_التجمع_التكافلي': 'present', 'حضر_بداية_اللقاء_التكافلي': 'present',
  'حضر_بدايه_اللقاء_التكافلي': 'present', 'present_from_the_moment_the_mutual_aid_gathering_started': 'present',
  'present_from_the_moment_the_mutual_aid_meeting_started': 'present', 'ab_dem_moment_des_takafultreffenstarts_anwesend': 'present',
  'ab_dem_moment_des_takafulbegegnungsstarts_anwesend': 'present', 'ما_حضرش_التجمع_التكافلي_النهاردة_خالص': 'absent',
  'ما_حضرش_التجمع_التكافلي_النهارده_خالص': 'absent', 'ما_حضرش_اللقاء_التكافلي_النهاردة_خالص': 'absent',
  'ما_حضرش_اللقاء_التكافلي_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_التكافلي_خالص': 'absent',
  'ما_حضرش_اللقاء_التكافلي_خالص': 'absent', 'did_not_attend_the_mutual_aid_gathering_at_all_today': 'absent',
  'did_not_attend_the_mutual_aid_meeting_at_all_today': 'absent', 'war_überhaupt_nicht_bei_dem_heutigen_takafultreffen': 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_takafulbegegnung': 'absent', 'درس_لايف_عبر_كواي': 'online',
  'حصة_لايف_عبر_كواي': 'online', 'حصه_لايف_عبر_كواي': 'online',
  'درس_مباشر_عبر_كواي': 'online', 'درس_لايف_على_كواي': 'online',
  'درس_لايف_علي_كواي': 'online', 'live_lesson_via_kwai': 'online',
  'online_lesson_via_kwai_app': 'online', 'live_lesson_via_kwai_app': 'online',
  'online_lesson_via_kwai': 'online', 'live_stunde_über_kwai': 'online',
  'online_stunde_über_kwai_app': 'online', 'live_stunde_über_kwai_app': 'online',
  'online_stunde_über_kwai': 'online', 'وجاهية_في_مقر_المدرسة_الغرينادية': 'offline',
  'وجاهيه_في_مقر_المدرسه_الغريناديه': 'offline', 'حضوري_في_مقر_المدرسة_الغرينادية': 'offline',
  'حضوري_في_مقر_المدرسه_الغريناديه': 'offline', 'face_to_face_at_the_grenadian_school': 'offline',
  'präsenz_in_der_grenadischen_schule': 'offline', 'وجاهية_في_مقر_المدرسة_السانت_لوسية': 'offline',
  'وجاهيه_في_مقر_المدرسه_السانت_لوسيه': 'offline', 'حضوري_في_مقر_المدرسة_السانت_لوسية': 'offline',
  'حضوري_في_مقر_المدرسه_السانت_لوسيه': 'offline', 'face_to_face_at_the_saint_lucian_school': 'offline',
  'präsenz_in_der_saint_lucianischen_schule': 'offline', 'اتزوغ_من_جدول_الحصص': 'cancelled',
  'اتزوغ_من_الجدول': 'cancelled', 'اتزوغت_من_جدول_الحصص': 'cancelled',
  'اتزوغت_من_الجدول': 'cancelled', 'was_dodged_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_umschifft_worden': 'cancelled', 'اتفر_من_جدول_الحصص': 'cancelled',
  'اتفر_من_الجدول': 'cancelled', 'اتفرت_من_جدول_الحصص': 'cancelled',
  'اتفرت_من_الجدول': 'cancelled', 'was_skirted_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_umkurvt_worden': 'cancelled', 'تجمع_تكافلي_مجاني_بالكامل': 'exempted',
  'لقاء_تكافلي_مجاني_بالكامل': 'exempted', 'completely_free_mutual_aid_gathering': 'exempted',
  'wholly_free_mutual_aid_meeting': 'exempted', 'completely_free_mutual_aid_meeting': 'exempted',
  'wholly_free_mutual_aid_gathering': 'exempted', 'völlig_kostenloses_takafultreffen': 'exempted',
  'gänzlich_kostenlose_takafulbegegnung': 'exempted', 'عوائد_بيع_روايات_الوادي': 'income',
  'valley_novel_sales_revenue': 'income', 'einnahmen_aus_verkauf_von_talromanen': 'income',
  'einnahmen_aus_verkauf_von_tal_romanen': 'income', 'تكاليف_شراء_مماحي_الأقلام': 'expense',
  'تكاليف_شراء_مماحي_الاقلام': 'expense', 'eraser_purchase_costs': 'expense',
  'erasers_purchase_costs': 'expense', 'ausgaben_für_radiergummianschaffung': 'expense',
  'كل_مائة_وخمسة_وعشرين_شهر': 'every_125_months', 'كل_مائه_وخمسه_وعشرين_شهر': 'every_125_months',
  'every_one_hundred_twenty_five_months': 'every_125_months', 'alle_einhundertfünfundzwanzig_monate': 'every_125_months',
  'كل_مائة_وأربعة_وعشرين_يوم': 'every_124_days', 'كل_مائة_واربعة_وعشرين_يوم': 'every_124_days',
  'كل_مائه_وأربعه_وعشرين_يوم': 'every_124_days', 'كل_مائه_واربعه_وعشرين_يوم': 'every_124_days',
  'every_one_hundred_twenty_four_days': 'every_124_days', 'alle_einhundertvierundzwanzig_tage': 'every_124_days',
  'كل_ستين_سنة_وست_شهور': 'every_726_months', 'كل_ستين_سنه_وست_شهور': 'every_726_months',
  'every_sixty_years_and_six_months': 'every_726_months', 'alle_sechzig_jahre_und_sechs_monate': 'every_726_months',
};
// R133: قبضت مبلغ التجمع/اللقاء التضامني بالكامل
// re-billed, لسه فلوس الحصة ما اتبهيتليش/ما اتزهتليش
// خالص owing, دفع أربعة وستين تمن الحصة بس partial,
// حضر من لحظة بداية التجمع/اللقاء التضامني present,
// ما حضرش التجمع/اللقاء التضامني النهاردة خالص absent,
// درس لايف عبر أزار online, وجاهية في مقر المدرسة
// الكوبية/البورتوريكية offline, اتهرب/اتملص من جدول
// الحصص cancelled, تجمع/لقاء تضامني مجاني بالكامل
// exempt, عوائد بيع روايات الغابة/تكاليف شراء
// برايات الأقلام finance categories, كل مائة وأربعة
// وعشرين شهر/مائة وثلاثة وعشرين يوم/تسعة وخمسين سنة وست شهور frequencies.
const R133_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_التضامني_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_التضامني_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_التضامني_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_التضامني_بالكامل': 'paid',
  'collected_the_solidarity_gathering_amount_in_full': 'paid', 'received_the_solidarity_gathering_amount_in_full': 'paid',
  'collected_the_solidarity_meeting_amount_in_full': 'paid', 'received_the_solidarity_meeting_amount_in_full': 'paid',
  'solidaritätstreffenbeitrag_komplett_bekommen': 'paid', 'solidaritätsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصة_ما_اتبهيتليش_خالص': 'not_paid', 'لسه_فلوس_الحصه_ما_اتبهيتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتبهيتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتزهتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتزهتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتزهتليش_خالص': 'not_paid',
  'session_money_has_still_not_beamed_forth_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_beamed_forth_for_me_at_all': 'not_paid',
  'session_money_has_still_not_blazed_forth_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_blazed_forth_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgeflackert_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgeflackert_worden': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgeflammt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgeflammt_worden': 'not_paid',
  'دفع_أربعة_وستين_تمن_الحصة_بس': 'partial', 'دفع_أربعه_وستين_تمن_الحصه_بس': 'partial',
  'دفع_اربعة_وستين_تمن_الحصة_بس': 'partial', 'دفع_اربعه_وستين_تمن_الحصه_بس': 'partial',
  'paid_a_sixty_fourth_of_the_lesson_price': 'partial', 'nur_ein_vierundsechzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظة_بداية_التجمع_التضامني': 'present', 'حضر_من_لحظه_بدايه_التجمع_التضامني': 'present',
  'حضر_بداية_التجمع_التضامني': 'present', 'حضر_بدايه_التجمع_التضامني': 'present',
  'حضر_من_لحظة_بداية_اللقاء_التضامني': 'present', 'حضر_من_لحظه_بدايه_اللقاء_التضامني': 'present',
  'حضر_بداية_اللقاء_التضامني': 'present', 'حضر_بدايه_اللقاء_التضامني': 'present',
  'present_from_the_moment_the_solidarity_gathering_started': 'present', 'present_from_the_moment_the_solidarity_meeting_started': 'present',
  'ab_dem_moment_des_solidaritätstreffenstarts_anwesend': 'present', 'ab_dem_moment_des_solidaritätsbegegnungsstarts_anwesend': 'present',
  'ما_حضرش_التجمع_التضامني_النهاردة_خالص': 'absent', 'ما_حضرش_التجمع_التضامني_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_التضامني_النهاردة_خالص': 'absent', 'ما_حضرش_اللقاء_التضامني_النهارده_خالص': 'absent',
  'ما_حضرش_التجمع_التضامني_خالص': 'absent', 'ما_حضرش_اللقاء_التضامني_خالص': 'absent',
  'did_not_attend_the_solidarity_gathering_at_all_today': 'absent', 'did_not_attend_the_solidarity_meeting_at_all_today': 'absent',
  'war_überhaupt_nicht_bei_dem_heutigen_solidaritätstreffen': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_solidaritätsbegegnung': 'absent',
  'درس_لايف_عبر_أزار': 'online', 'حصة_لايف_عبر_أزار': 'online',
  'حصه_لايف_عبر_أزار': 'online', 'درس_مباشر_عبر_أزار': 'online',
  'درس_لايف_على_أزار': 'online', 'درس_لايف_علي_أزار': 'online',
  'live_lesson_via_azar': 'online', 'online_lesson_via_azar_app': 'online',
  'live_lesson_via_azar_app': 'online', 'online_lesson_via_azar': 'online',
  'live_stunde_über_azar': 'online', 'online_stunde_über_azar_app': 'online',
  'live_stunde_über_azar_app': 'online', 'online_stunde_über_azar': 'online',
  'وجاهية_في_مقر_المدرسة_الكوبية': 'offline', 'وجاهيه_في_مقر_المدرسه_الكوبيه': 'offline',
  'حضوري_في_مقر_المدرسة_الكوبية': 'offline', 'حضوري_في_مقر_المدرسه_الكوبيه': 'offline',
  'face_to_face_at_the_cuban_school': 'offline', 'präsenz_in_der_kubanischen_schule': 'offline',
  'وجاهية_في_مقر_المدرسة_البورتوريكية': 'offline', 'وجاهيه_في_مقر_المدرسه_البورتوريكيه': 'offline',
  'حضوري_في_مقر_المدرسة_البورتوريكية': 'offline', 'حضوري_في_مقر_المدرسه_البورتوريكيه': 'offline',
  'face_to_face_at_the_puerto_rican_school': 'offline', 'präsenz_in_der_puertoricanischen_schule': 'offline',
  'اتهرب_من_جدول_الحصص': 'cancelled', 'اتهرب_من_الجدول': 'cancelled',
  'اتهربت_من_جدول_الحصص': 'cancelled', 'اتهربت_من_الجدول': 'cancelled',
  'was_evaded_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_umgangen_worden': 'cancelled',
  'اتملص_من_جدول_الحصص': 'cancelled', 'اتملص_من_الجدول': 'cancelled',
  'اتملصت_من_جدول_الحصص': 'cancelled', 'اتملصت_من_الجدول': 'cancelled',
  'was_eluded_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_ausgewichen_worden': 'cancelled',
  'تجمع_تضامني_مجاني_بالكامل': 'exempted', 'لقاء_تضامني_مجاني_بالكامل': 'exempted',
  'completely_free_solidarity_gathering': 'exempted', 'wholly_free_solidarity_meeting': 'exempted',
  'completely_free_solidarity_meeting': 'exempted', 'wholly_free_solidarity_gathering': 'exempted',
  'völlig_kostenloses_solidaritätstreffen': 'exempted', 'gänzlich_kostenlose_solidaritätsbegegnung': 'exempted',
  'عوائد_بيع_روايات_الغابة': 'income', 'عوائد_بيع_روايات_الغابه': 'income',
  'forest_novel_sales_revenue': 'income', 'einnahmen_aus_verkauf_von_waldromanen': 'income',
  'einnahmen_aus_verkauf_von_wald_romanen': 'income', 'تكاليف_شراء_برايات_الأقلام': 'expense',
  'تكاليف_شراء_برايات_اقلام': 'expense', 'pencil_sharpener_purchase_costs': 'expense',
  'pencil_sharpeners_purchase_costs': 'expense', 'ausgaben_für_bleistiftspitzeranschaffung': 'expense',
  'كل_مائة_وأربعة_وعشرين_شهر': 'every_124_months', 'كل_مائه_وأربعه_وعشرين_شهر': 'every_124_months',
  'كل_مائة_واربعة_وعشرين_شهر': 'every_124_months', 'كل_مائه_واربعه_وعشرين_شهر': 'every_124_months',
  'every_one_hundred_twenty_four_months': 'every_124_months', 'alle_einhundertvierundzwanzig_monate': 'every_124_months',
  'كل_مائة_وثلاثة_وعشرين_يوم': 'every_123_days', 'كل_مائه_وثلاثه_وعشرين_يوم': 'every_123_days',
  'كل_مائة_وتلاتة_وعشرين_يوم': 'every_123_days', 'كل_مائه_وتلاته_وعشرين_يوم': 'every_123_days',
  'every_one_hundred_twenty_three_days': 'every_123_days', 'alle_einhundertdreiundzwanzig_tage': 'every_123_days',
  'كل_تسعة_وخمسين_سنة_وست_شهور': 'every_714_months', 'كل_تسعه_وخمسين_سنه_وست_شهور': 'every_714_months',
  'every_fifty_nine_years_and_six_months': 'every_714_months', 'alle_neunundfünfzig_jahre_und_sechs_monate': 'every_714_months',
};
// R132: قبضت مبلغ التجمع/اللقاء التعاوني بالكامل
// re-billed, لسه فلوس الحصة ما اتزهاليش/ما اتضياليش
// خالص owing, دفع تلاتة وستين تمن الحصة بس partial,
// حضر من لحظة بداية التجمع/اللقاء التعاوني present,
// ما حضرش التجمع/اللقاء التعاوني النهاردة خالص absent,
// درس لايف عبر تانجو online, وجاهية في مقر المدرسة
// الدومينيكية/الهاييتية offline, اتتجنب/اتتحاشى من جدول
// الحصص cancelled, تجمع/لقاء تعاوني مجاني بالكامل
// exempt, عوائد بيع روايات النهر/تكاليف شراء
// أقلام الرصاص finance categories, كل مائة وثلاثة وعشرين
// شهر/مائة واثنين وعشرين يوم/ثمانية وخمسين سنة وست شهور frequencies.
const R132_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_التعاوني_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_التعاوني_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_التعاوني_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_التعاوني_بالكامل': 'paid',
  'collected_the_cooperative_gathering_amount_in_full': 'paid', 'received_the_cooperative_gathering_amount_in_full': 'paid',
  'collected_the_cooperative_meeting_amount_in_full': 'paid', 'received_the_cooperative_meeting_amount_in_full': 'paid',
  'kooperationstreffenbeitrag_komplett_bekommen': 'paid', 'kooperationsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتزهاليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتزهاليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتزهاليش_خالص': 'not_paid', 'لسه_فلوس_الحصه_ما_اتضياليش_خالص': 'not_paid',
  'لسه_فلوس_الحصة_ما_اتضياليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتضياليش_خالص': 'not_paid',
  'session_money_has_still_not_radiated_forth_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_radiated_forth_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgeglitzert_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgeglitzert_worden': 'not_paid',
  'دفع_تلاته_وستين_تمن_الحصه_بس': 'partial', 'دفع_تلاته_وستين_تمن_الحصة_بس': 'partial',
  'دفع_ثلاثه_وستين_تمن_الحصه_بس': 'partial', 'دفع_ثلاثه_وستين_تمن_الحصة_بس': 'partial',
  'paid_a_sixty_third_of_the_lesson_price': 'partial', 'nur_ein_dreiundsechzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_التجمع_التعاوني': 'present', 'حضر_من_لحظة_بداية_التجمع_التعاوني': 'present',
  'حضر_بدايه_التجمع_التعاوني': 'present', 'حضر_بداية_التجمع_التعاوني': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_التعاوني': 'present', 'حضر_من_لحظة_بداية_اللقاء_التعاوني': 'present',
  'حضر_بدايه_اللقاء_التعاوني': 'present', 'حضر_بداية_اللقاء_التعاوني': 'present',
  'present_from_the_moment_the_cooperative_gathering_started': 'present', 'present_from_the_moment_the_cooperative_meeting_started': 'present',
  'ab_dem_moment_des_kooperationstreffenstarts_anwesend': 'present', 'ab_dem_moment_des_kooperationsbegegnungsstarts_anwesend': 'present',
  'ما_حضرش_التجمع_التعاوني_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_التعاوني_النهاردة_خالص': 'absent',
  'ما_حضرش_اللقاء_التعاوني_النهارده_خالص': 'absent', 'ما_حضرش_اللقاء_التعاوني_النهاردة_خالص': 'absent',
  'ما_حضرش_التجمع_التعاوني_خالص': 'absent', 'ما_حضرش_اللقاء_التعاوني_خالص': 'absent',
  'did_not_attend_the_cooperative_gathering_at_all_today': 'absent', 'did_not_attend_the_cooperative_meeting_at_all_today': 'absent',
  'war_überhaupt_nicht_bei_dem_heutigen_kooperationstreffen': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_kooperationsbegegnung': 'absent',
  'درس_لايف_عبر_تانجو': 'online', 'حصه_لايف_عبر_تانجو': 'online',
  'حصة_لايف_عبر_تانجو': 'online', 'درس_مباشر_عبر_تانجو': 'online',
  'درس_لايف_علي_تانجو': 'online', 'درس_لايف_على_تانجو': 'online',
  'live_lesson_via_tango': 'online', 'online_lesson_via_tango_app': 'online',
  'live_lesson_via_tango_app': 'online', 'online_lesson_via_tango': 'online',
  'live_stunde_über_tango': 'online', 'online_stunde_über_tango_app': 'online',
  'live_stunde_über_tango_app': 'online', 'online_stunde_über_tango': 'online',
  'وجاهيه_في_مقر_المدرسه_الدومينيكيه': 'offline', 'وجاهية_في_مقر_المدرسة_الدومينيكية': 'offline',
  'حضوري_في_مقر_المدرسه_الدومينيكيه': 'offline', 'حضوري_في_مقر_المدرسة_الدومينيكية': 'offline',
  'face_to_face_at_the_dominican_school': 'offline', 'präsenz_in_der_dominikanischen_schule': 'offline',
  'وجاهيه_في_مقر_المدرسه_الهاييتيه': 'offline', 'وجاهية_في_مقر_المدرسة_الهاييتية': 'offline',
  'حضوري_في_مقر_المدرسه_الهاييتيه': 'offline', 'حضوري_في_مقر_المدرسة_الهاييتية': 'offline',
  'face_to_face_at_the_haitian_school': 'offline', 'präsenz_in_der_haitianischen_schule': 'offline',
  'اتتجنب_من_جدول_الحصص': 'cancelled', 'اتتجنب_من_الجدول': 'cancelled',
  'اتتجنبت_من_جدول_الحصص': 'cancelled', 'اتتجنبت_من_الجدول': 'cancelled',
  'was_shunned_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_gemieden_worden': 'cancelled',
  'اتتحاشي_من_جدول_الحصص': 'cancelled', 'اتتحاشى_من_جدول_الحصص': 'cancelled', 'اتتحاشي_من_الجدول': 'cancelled', 'اتتحاشى_من_الجدول': 'cancelled',
  'اتتحاشيت_من_جدول_الحصص': 'cancelled', 'اتتحاشيت_من_الجدول': 'cancelled',
  'was_avoided_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_vermieden_worden': 'cancelled',
  'تجمع_تعاوني_مجاني_بالكامل': 'exempted', 'لقاء_تعاوني_مجاني_بالكامل': 'exempted',
  'completely_free_cooperative_gathering': 'exempted', 'wholly_free_cooperative_meeting': 'exempted',
  'completely_free_cooperative_meeting': 'exempted', 'wholly_free_cooperative_gathering': 'exempted',
  'völlig_kostenloses_kooperationstreffen': 'exempted', 'gänzlich_kostenlose_kooperationsbegegnung': 'exempted',
  'عوائد_بيع_روايات_النهر': 'income', 'river_novel_sales_revenue': 'income',
  'einnahmen_aus_verkauf_von_flussromanen': 'income', 'einnahmen_aus_verkauf_von_fluss_romanen': 'income',
  'تكاليف_شراء_أقلام_الرصاص': 'expense', 'تكاليف_شراء_اقلام_الرصاص': 'expense',
  'pencil_purchase_costs': 'expense', 'pencils_purchase_costs': 'expense',
  'ausgaben_für_bleistiftanschaffung': 'expense', 'كل_مائه_وثلاثه_وعشرين_شهر': 'every_123_months',
  'كل_مائة_وثلاثه_وعشرين_شهر': 'every_123_months', 'كل_مائه_وتلاته_وعشرين_شهر': 'every_123_months',
  'كل_مائة_وتلاته_وعشرين_شهر': 'every_123_months', 'every_one_hundred_twenty_three_months': 'every_123_months',
  'alle_einhundertdreiundzwanzig_monate': 'every_123_months', 'كل_مائه_واثنين_وعشرين_يوم': 'every_122_days',
  'كل_مائة_واثنين_وعشرين_يوم': 'every_122_days', 'every_one_hundred_twenty_two_days': 'every_122_days',
  'alle_einhundertzweiundzwanzig_tage': 'every_122_days', 'كل_ثمانيه_وخمسين_سنه_وست_شهور': 'every_702_months',
  'كل_ثمانية_وخمسين_سنة_وست_شهور': 'every_702_months', 'every_fifty_eight_years_and_six_months': 'every_702_months',
  'alle_achtundfünfzig_jahre_und_sechs_monate': 'every_702_months', 'كل_مائه_وثلاثة_وعشرين_شهر': 'every_123_months',
  'كل_مائة_وثلاثة_وعشرين_شهر': 'every_123_months', 'كل_مائه_وتلاتة_وعشرين_شهر': 'every_123_months',
  'كل_مائة_وتلاتة_وعشرين_شهر': 'every_123_months', 'كل_مائه_واتنين_وعشرين_يوم': 'every_122_days',
  'كل_مائة_واتنين_وعشرين_يوم': 'every_122_days', 'كل_تمانيه_وخمسين_سنه_وست_شهور': 'every_702_months',
  'كل_تمانية_وخمسين_سنة_وست_شهور': 'every_702_months', 'تكاليف_شراء_أقلام_رصاص': 'expense',
};
// R131: قبضت مبلغ التجمع/اللقاء التشاركي بالكامل
// re-billed, لسه فلوس الحصة ما اتألقليش/ما اتبهاليش
// خالص owing, دفع اتنين وستين تمن الحصة بس partial,
// حضر من لحظة بداية التجمع/اللقاء التشاركي present,
// ما حضرش التجمع/اللقاء التشاركي النهاردة خالص absent,
// درس لايف عبر ميكو online, وجاهية في مقر المدرسة
// الجامايكية/الترينيدادية offline, اتنبذ/اتلفظ من جدول
// الحصص cancelled, تجمع/لقاء تشاركي مجاني بالكامل
// exempt, عوائد بيع روايات الجبل/تكاليف شراء
// مساطر الخشب finance categories, كل مائة واثنين وعشرين
// شهر/مائة وواحد وعشرين يوم/سبعة وخمسين سنة وست شهور frequencies.
const R131_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_التشاركي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_التشاركي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_التشاركي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_التشاركي_بالكامل': 'paid',
  'collected_the_participatory_gathering_amount_in_full': 'paid', 'received_the_participatory_gathering_amount_in_full': 'paid',
  'collected_the_participatory_meeting_amount_in_full': 'paid', 'received_the_participatory_meeting_amount_in_full': 'paid',
  'partizipationstreffenbeitrag_komplett_bekommen': 'paid', 'partizipationsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتألقليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتألقليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتألقليش_خالص': 'not_paid', 'لسه_فلوس_الحصه_ما_اتبهاليش_خالص': 'not_paid',
  'لسه_فلوس_الحصة_ما_اتبهاليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتبهاليش_خالص': 'not_paid',
  'session_money_has_still_not_shimmered_forth_for_me_at_all': 'not_paid', 'session_money_has_still_not_glowed_forth_for_me_at_all': 'not_paid',
  'lesson_money_has_still_not_shimmered_forth_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_glowed_forth_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgeleuchtet_worden': 'not_paid', 'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgefunkelt_worden': 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgeleuchtet_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgefunkelt_worden': 'not_paid',
  'دفع_اتنين_وستين_تمن_الحصه_بس': 'partial', 'دفع_اتنين_وستين_تمن_الحصة_بس': 'partial',
  'دفع_اثنين_وستين_تمن_الحصه_بس': 'partial', 'دفع_اثنين_وستين_تمن_الحصة_بس': 'partial',
  'paid_a_sixty_second_of_the_lesson_price': 'partial', 'nur_ein_zweiundsechzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_التجمع_التشاركي': 'present', 'حضر_من_لحظة_بداية_التجمع_التشاركي': 'present',
  'حضر_بدايه_التجمع_التشاركي': 'present', 'حضر_بداية_التجمع_التشاركي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_التشاركي': 'present', 'حضر_من_لحظة_بداية_اللقاء_التشاركي': 'present',
  'حضر_بدايه_اللقاء_التشاركي': 'present', 'حضر_بداية_اللقاء_التشاركي': 'present',
  'present_from_the_moment_the_participatory_gathering_started': 'present', 'present_from_the_moment_the_participatory_meeting_started': 'present',
  'ab_dem_moment_des_partizipationstreffenstarts_anwesend': 'present', 'ab_dem_moment_des_partizipationsbegegnungsstarts_anwesend': 'present',
  'ما_حضرش_التجمع_التشاركي_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_التشاركي_النهاردة_خالص': 'absent',
  'ما_حضرش_اللقاء_التشاركي_النهارده_خالص': 'absent', 'ما_حضرش_اللقاء_التشاركي_النهاردة_خالص': 'absent',
  'ما_حضرش_التجمع_التشاركي_خالص': 'absent', 'ما_حضرش_اللقاء_التشاركي_خالص': 'absent',
  'did_not_attend_the_participatory_gathering_at_all_today': 'absent', 'did_not_attend_the_participatory_meeting_at_all_today': 'absent',
  'war_überhaupt_nicht_bei_dem_heutigen_partizipationstreffen': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_partizipationsbegegnung': 'absent',
  'درس_لايف_عبر_ميكو': 'online', 'حصه_لايف_عبر_ميكو': 'online',
  'حصة_لايف_عبر_ميكو': 'online', 'درس_مباشر_عبر_ميكو': 'online',
  'درس_لايف_علي_ميكو': 'online', 'درس_لايف_على_ميكو': 'online',
  'live_lesson_via_mico': 'online', 'online_lesson_via_mico_app': 'online',
  'live_lesson_via_mico_app': 'online', 'online_lesson_via_mico': 'online',
  'live_stunde_über_mico': 'online', 'online_stunde_über_mico_app': 'online',
  'live_stunde_über_mico_app': 'online', 'online_stunde_über_mico': 'online',
  'وجاهيه_في_مقر_المدرسه_الجامايكيه': 'offline', 'وجاهية_في_مقر_المدرسة_الجامايكية': 'offline',
  'حضوري_في_مقر_المدرسه_الجامايكيه': 'offline', 'حضوري_في_مقر_المدرسة_الجامايكية': 'offline',
  'face_to_face_at_the_jamaican_school': 'offline', 'präsenz_in_der_jamaikanischen_schule': 'offline',
  'وجاهيه_في_مقر_المدرسه_الترينيداديه': 'offline', 'وجاهية_في_مقر_المدرسة_الترينيدادية': 'offline',
  'حضوري_في_مقر_المدرسه_الترينيداديه': 'offline', 'حضوري_في_مقر_المدرسة_الترينيدادية': 'offline',
  'face_to_face_at_the_trinidadian_school': 'offline', 'präsenz_in_der_trinidadischen_schule': 'offline',
  'اتنبذ_من_جدول_الحصص': 'cancelled', 'اتنبذ_من_الجدول': 'cancelled',
  'اتنبذت_من_جدول_الحصص': 'cancelled', 'اتنبذت_من_الجدول': 'cancelled',
  'was_cast_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_verbannt_worden': 'cancelled',
  'اتلفظ_من_جدول_الحصص': 'cancelled', 'اتلفظ_من_الجدول': 'cancelled',
  'اتلفظت_من_جدول_الحصص': 'cancelled', 'اتلفظت_من_الجدول': 'cancelled',
  'was_ostracized_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_ausgestoßen_worden': 'cancelled',
  'تجمع_تشاركي_مجاني_بالكامل': 'exempted', 'لقاء_تشاركي_مجاني_بالكامل': 'exempted',
  'completely_free_participatory_gathering': 'exempted', 'wholly_free_participatory_meeting': 'exempted',
  'completely_free_participatory_meeting': 'exempted', 'wholly_free_participatory_gathering': 'exempted',
  'völlig_kostenloses_partizipationstreffen': 'exempted', 'gänzlich_kostenlose_partizipationsbegegnung': 'exempted',
  'عوائد_بيع_روايات_الجبل': 'income', 'mountain_novel_sales_revenue': 'income',
  'einnahmen_aus_verkauf_von_bergromanen': 'income', 'einnahmen_aus_verkauf_von_berg_romanen': 'income',
  'تكاليف_شراء_مساطر_الخشب': 'expense', 'تكاليف_شراء_مساطر_خشب': 'expense', 'wooden_ruler_purchase_costs': 'expense',
  'wooden_rulers_purchase_costs': 'expense', 'ausgaben_für_holzlinealanschaffung': 'expense',
  'كل_مائه_واثنين_وعشرين_شهر': 'every_122_months', 'كل_مائة_واثنين_وعشرين_شهر': 'every_122_months',
  'كل_مائه_واتنين_وعشرين_شهر': 'every_122_months', 'كل_مائة_واتنين_وعشرين_شهر': 'every_122_months',
  'every_one_hundred_twenty_two_months': 'every_122_months', 'alle_einhundertzweiundzwanzig_monate': 'every_122_months',
  'كل_مائه_وواحد_وعشرين_يوم': 'every_121_days', 'كل_مائة_وواحد_وعشرين_يوم': 'every_121_days',
  'every_one_hundred_twenty_one_days': 'every_121_days', 'alle_einhunderteinundzwanzig_tage': 'every_121_days',
  'كل_سبعه_وخمسين_سنه_وست_شهور': 'every_690_months', 'كل_سبعة_وخمسين_سنة_وست_شهور': 'every_690_months',
  'every_fifty_seven_years_and_six_months': 'every_690_months', 'alle_siebenundfünfzig_jahre_und_sechs_monate': 'every_690_months',
};
// R130: قبضت مبلغ التجمع/اللقاء التفاعلي بالكامل
// re-billed, لسه فلوس الحصة ما اتلمعتليش/ما اتبرقتليش
// خالص owing, دفع واحد وستين تمن الحصة بس partial,
// حضر من لحظة بداية التجمع/اللقاء التفاعلي present,
// ما حضرش التجمع/اللقاء التفاعلي النهاردة خالص absent,
// درس لايف عبر وياك online, وجاهية في مقر المدرسة
// القبرصية/الباهامية offline, اتطرد/اتنطر من جدول
// الحصص cancelled, تجمع/لقاء تفاعلي مجاني بالكامل
// exempt, عوائد بيع روايات الصحراء/تكاليف شراء
// دفاتر الرسم finance categories, كل مائة وواحد وعشرين
// شهر/مائة وعشرين يوم/ستة وخمسين سنة وست شهور frequencies.
const R130_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_التفاعلي_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_التفاعلي_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_التفاعلي_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_التفاعلي_بالكامل': 'paid',
  'collected_the_interactive_gathering_amount_in_full': 'paid', 'received_the_interactive_gathering_amount_in_full': 'paid',
  'collected_the_interactive_meeting_amount_in_full': 'paid', 'received_the_interactive_meeting_amount_in_full': 'paid',
  'interaktionstreffenbeitrag_komplett_bekommen': 'paid', 'interaktionsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتلمعتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتلمعتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتلمعتليش_خالص': 'not_paid', 'لسه_فلوس_الحصه_ما_اتبرقتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصة_ما_اتبرقتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتبرقتليش_خالص': 'not_paid',
  'session_money_has_still_not_glinted_forth_for_me_at_all': 'not_paid', 'session_money_has_still_not_twinkled_forth_for_me_at_all': 'not_paid',
  'lesson_money_has_still_not_glinted_forth_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_twinkled_forth_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgeblitzt_worden': 'not_paid', 'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgeschimmert_worden': 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgeblitzt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgeschimmert_worden': 'not_paid',
  'دفع_واحد_وستين_تمن_الحصه_بس': 'partial', 'دفع_واحد_وستين_تمن_الحصة_بس': 'partial',
  'paid_a_sixty_first_of_the_lesson_price': 'partial', 'nur_ein_einundsechzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_التجمع_التفاعلي': 'present', 'حضر_من_لحظة_بداية_التجمع_التفاعلي': 'present',
  'حضر_بدايه_التجمع_التفاعلي': 'present', 'حضر_بداية_التجمع_التفاعلي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_التفاعلي': 'present', 'حضر_من_لحظة_بداية_اللقاء_التفاعلي': 'present',
  'حضر_بدايه_اللقاء_التفاعلي': 'present', 'حضر_بداية_اللقاء_التفاعلي': 'present',
  'present_from_the_moment_the_interactive_gathering_started': 'present', 'present_from_the_moment_the_interactive_meeting_started': 'present',
  'ab_dem_moment_des_interaktionstreffenstarts_anwesend': 'present', 'ab_dem_moment_des_interaktionsbegegnungsstarts_anwesend': 'present',
  'ما_حضرش_التجمع_التفاعلي_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_التفاعلي_النهاردة_خالص': 'absent',
  'ما_حضرش_اللقاء_التفاعلي_النهارده_خالص': 'absent', 'ما_حضرش_اللقاء_التفاعلي_النهاردة_خالص': 'absent',
  'did_not_attend_the_interactive_gathering_at_all_today': 'absent', 'did_not_attend_the_interactive_meeting_at_all_today': 'absent',
  'war_überhaupt_nicht_bei_dem_heutigen_interaktionstreffen': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_interaktionsbegegnung': 'absent',
  'درس_لايف_عبر_وياك': 'online', 'حصه_لايف_عبر_وياك': 'online',
  'حصة_لايف_عبر_وياك': 'online', 'درس_مباشر_عبر_وياك': 'online',
  'درس_لايف_علي_وياك': 'online', 'درس_لايف_على_وياك': 'online',
  'live_lesson_via_weyak': 'online', 'online_lesson_via_weyak_app': 'online',
  'live_lesson_via_weyak_app': 'online', 'online_lesson_via_weyak': 'online',
  'live_stunde_über_weyak': 'online', 'online_stunde_über_weyak_app': 'online',
  'live_stunde_über_weyak_app': 'online', 'online_stunde_über_weyak': 'online',
  'وجاهيه_في_مقر_المدرسه_القبرصيه': 'offline', 'وجاهية_في_مقر_المدرسة_القبرصية': 'offline',
  'حضوري_في_مقر_المدرسه_القبرصيه': 'offline', 'حضوري_في_مقر_المدرسة_القبرصية': 'offline',
  'face_to_face_at_the_cypriot_school': 'offline', 'präsenz_in_der_zyprischen_schule': 'offline',
  'وجاهيه_في_مقر_المدرسه_الباهاميه': 'offline', 'وجاهية_في_مقر_المدرسة_الباهامية': 'offline',
  'حضوري_في_مقر_المدرسه_الباهاميه': 'offline', 'حضوري_في_مقر_المدرسة_الباهامية': 'offline',
  'face_to_face_at_the_bahamian_school': 'offline', 'präsenz_in_der_bahamaischen_schule': 'offline',
  'اتطرد_من_جدول_الحصص': 'cancelled',
  'اتطرد_من_الجدول': 'cancelled',
  'اتطردت_من_جدول_الحصص': 'cancelled', 'اتطردت_من_الجدول': 'cancelled',
  'was_expelled_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_weggejagt_worden': 'cancelled',
  'اتنطر_من_جدول_الحصص': 'cancelled',
  'اتنطر_من_الجدول': 'cancelled',
  'اتنطرت_من_جدول_الحصص': 'cancelled', 'اتنطرت_من_الجدول': 'cancelled',
  'was_driven_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_weggetrieben_worden': 'cancelled',
  'تجمع_تفاعلي_مجاني_بالكامل': 'exempted', 'لقاء_تفاعلي_مجاني_بالكامل': 'exempted',
  'completely_free_interactive_gathering': 'exempted', 'wholly_free_interactive_meeting': 'exempted',
  'completely_free_interactive_meeting': 'exempted', 'wholly_free_interactive_gathering': 'exempted',
  'völlig_kostenloses_interaktionstreffen': 'exempted', 'gänzlich_kostenlose_interaktionsbegegnung': 'exempted',
  'عوائد_بيع_روايات_الصحراء': 'income', 'desert_novel_sales_revenue': 'income',
  'einnahmen_aus_verkauf_von_wüstenromanen': 'income', 'einnahmen_aus_verkauf_von_wüsten_romanen': 'income',
  'تكاليف_شراء_دفاتر_الرسم': 'expense', 'تكاليف_شراء_دفاتر_رسم': 'expense', 'drawing_notebook_purchase_costs': 'expense',
  'ausgaben_für_zeichenheftanschaffung': 'expense', 'كل_مائه_وواحد_وعشرين_شهر': 'every_121_months',
  'كل_مائة_وواحد_وعشرين_شهر': 'every_121_months', 'every_one_hundred_twenty_one_months': 'every_121_months',
  'alle_einhunderteinundzwanzig_monate': 'every_121_months', 'كل_مائه_وعشرين_يوم': 'every_120_days',
  'كل_مائة_وعشرين_يوم': 'every_120_days',
  'every_one_hundred_twenty_days': 'every_120_days',
  'alle_einhundertzwanzig_tage': 'every_120_days', 'كل_سته_وخمسين_سنه_وست_شهور': 'every_678_months',
  'كل_ستة_وخمسين_سنة_وست_شهور': 'every_678_months', 'every_fifty_six_years_and_six_months': 'every_678_months',
  'alle_sechsundfünfzig_jahre_und_sechs_monate': 'every_678_months',
  'ما_حضرش_التجمع_التفاعلي_خالص': 'absent', 'ما_حضرش_اللقاء_التفاعلي_خالص': 'absent',
  'sketchbook_purchase_costs': 'expense', 'ausgaben_für_skizzenbuchanschaffung': 'expense',
};
// R129: قبضت مبلغ التجمع/اللقاء التطويري بالكامل
// re-billed, لسه فلوس الحصة ما اتبهرجليش/ما اتزغللليش
// خالص owing, دفع ستين تمن الحصة بس partial,
// حضر من لحظة بداية التجمع/اللقاء التطويري present,
// ما حضرش التجمع/اللقاء التطويري النهاردة خالص absent,
// درس لايف عبر تويتش online, وجاهية في مقر المدرسة
// المالطية/البربادوسية offline, اتقصى/اتنفى من جدول
// الحصص cancelled, تجمع/لقاء تطويري مجاني بالكامل
// exempt, عوائد بيع روايات البحر/تكاليف شراء
// أظرف البريد finance categories, كل مائة وعشرين شهر/مائة
// وتسعة عشر يوم/خمسة وخمسين سنة وست شهور frequencies.
const R129_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_التطويري_بالكامل': 'paid', 'استلمت_مبلغ_التجمع_التطويري_بالكامل': 'paid',
  'قبضت_مبلغ_اللقاء_التطويري_بالكامل': 'paid', 'استلمت_مبلغ_اللقاء_التطويري_بالكامل': 'paid',
  'collected_the_developmental_gathering_amount_in_full': 'paid', 'received_the_developmental_gathering_amount_in_full': 'paid',
  'collected_the_developmental_meeting_amount_in_full': 'paid', 'received_the_developmental_meeting_amount_in_full': 'paid',
  'entwicklungstreffenbeitrag_komplett_bekommen': 'paid', 'entwicklungsbegegnungsbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتبهرجليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتبهرجليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتبهرجليش_خالص': 'not_paid', 'لسه_فلوس_الحصه_ما_اتزغللليش_خالص': 'not_paid',
  'لسه_فلوس_الحصة_ما_اتزغللليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتزغللليش_خالص': 'not_paid',
  'session_money_has_still_not_dazzled_forth_for_me_at_all': 'not_paid', 'session_money_has_still_not_sparkled_forth_for_me_at_all': 'not_paid',
  'lesson_money_has_still_not_dazzled_forth_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_sparkled_forth_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgeglänzt_worden': 'not_paid', 'sitzungsgeld_ist_bei_mir_noch_gar_nicht_hervorgestrahlt_worden': 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgeglänzt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_hervorgestrahlt_worden': 'not_paid',
  'دفع_ستين_تمن_الحصه_بس': 'partial', 'دفع_ستين_تمن_الحصة_بس': 'partial',
  'paid_a_sixtieth_of_the_lesson_price': 'partial', 'nur_ein_sechzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_التجمع_التطويري': 'present', 'حضر_من_لحظة_بداية_التجمع_التطويري': 'present',
  'حضر_بدايه_التجمع_التطويري': 'present', 'حضر_بداية_التجمع_التطويري': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_التطويري': 'present', 'حضر_من_لحظة_بداية_اللقاء_التطويري': 'present',
  'حضر_بدايه_اللقاء_التطويري': 'present', 'حضر_بداية_اللقاء_التطويري': 'present',
  'present_from_the_moment_the_developmental_gathering_started': 'present', 'present_from_the_moment_the_developmental_meeting_started': 'present',
  'ab_dem_moment_des_entwicklungstreffenstarts_anwesend': 'present', 'ab_dem_moment_des_entwicklungsbegegnungsstarts_anwesend': 'present',
  'ما_حضرش_التجمع_التطويري_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_التطويري_النهاردة_خالص': 'absent',
  'ما_حضرش_اللقاء_التطويري_النهارده_خالص': 'absent', 'ما_حضرش_اللقاء_التطويري_النهاردة_خالص': 'absent',
  'did_not_attend_the_developmental_gathering_at_all_today': 'absent', 'did_not_attend_the_developmental_meeting_at_all_today': 'absent',
  'war_überhaupt_nicht_bei_dem_heutigen_entwicklungstreffen': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_entwicklungsbegegnung': 'absent',
  'درس_لايف_عبر_تويتش': 'online', 'حصه_لايف_عبر_تويتش': 'online',
  'حصة_لايف_عبر_تويتش': 'online', 'درس_مباشر_عبر_تويتش': 'online',
  'درس_لايف_علي_تويتش': 'online', 'درس_لايف_على_تويتش': 'online',
  'live_lesson_via_twitch': 'online', 'online_lesson_via_twitch_app': 'online',
  'live_lesson_via_twitch_app': 'online', 'online_lesson_via_twitch': 'online',
  'live_stunde_über_twitch': 'online', 'online_stunde_über_twitch_app': 'online',
  'live_stunde_über_twitch_app': 'online', 'online_stunde_über_twitch': 'online',
  'وجاهيه_في_مقر_المدرسه_المالطيه': 'offline', 'وجاهية_في_مقر_المدرسة_المالطية': 'offline',
  'حضوري_في_مقر_المدرسه_المالطيه': 'offline', 'حضوري_في_مقر_المدرسة_المالطية': 'offline',
  'face_to_face_at_the_maltese_school': 'offline', 'präsenz_in_der_maltesischen_schule': 'offline',
  'وجاهيه_في_مقر_المدرسه_البربادوسيه': 'offline', 'وجاهية_في_مقر_المدرسة_البربادوسية': 'offline',
  'حضوري_في_مقر_المدرسه_البربادوسيه': 'offline', 'حضوري_في_مقر_المدرسة_البربادوسية': 'offline',
  'face_to_face_at_the_barbadian_school': 'offline', 'präsenz_in_der_barbadischen_schule': 'offline',
  'اتقصي_من_جدول_الحصص': 'cancelled', 'اتقصى_من_جدول_الحصص': 'cancelled',
  'اتقصي_من_الجدول': 'cancelled', 'اتقصى_من_الجدول': 'cancelled',
  'اتقصت_من_جدول_الحصص': 'cancelled', 'اتقصت_من_الجدول': 'cancelled',
  'was_exiled_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_wegverbannt_worden': 'cancelled',
  'اتنفي_من_جدول_الحصص': 'cancelled', 'اتنفى_من_جدول_الحصص': 'cancelled',
  'اتنفي_من_الجدول': 'cancelled', 'اتنفى_من_الجدول': 'cancelled',
  'اتنفت_من_جدول_الحصص': 'cancelled', 'اتنفت_من_الجدول': 'cancelled',
  'was_banished_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_wegverwiesen_worden': 'cancelled',
  'تجمع_تطويري_مجاني_بالكامل': 'exempted', 'لقاء_تطويري_مجاني_بالكامل': 'exempted',
  'completely_free_developmental_gathering': 'exempted', 'wholly_free_developmental_meeting': 'exempted',
  'completely_free_developmental_meeting': 'exempted', 'wholly_free_developmental_gathering': 'exempted',
  'völlig_kostenloses_entwicklungstreffen': 'exempted', 'gänzlich_kostenlose_entwicklungsbegegnung': 'exempted',
  'عوائد_بيع_روايات_البحر': 'income', 'sea_novel_sales_revenue': 'income',
  'einnahmen_aus_verkauf_von_seeromanen': 'income', 'einnahmen_aus_verkauf_von_see_romanen': 'income',
  'تكاليف_شراء_أظرف_البريد': 'expense', 'تكاليف_شراء_اظرف_البريد': 'expense', 'postal_envelope_purchase_costs': 'expense',
  'ausgaben_für_briefumschlaganschaffung': 'expense', 'كل_مائه_وعشرين_شهر': 'every_120_months',
  'كل_مائة_وعشرين_شهر': 'every_120_months', 'every_one_hundred_twenty_months': 'every_120_months',
  'alle_einhundertzwanzig_monate': 'every_120_months', 'كل_مائه_وتسعه_عشر_يوم': 'every_119_days',
  'كل_مائة_وتسعة_عشر_يوم': 'every_119_days', 'كل_مائه_وتسع_عشر_يوم': 'every_119_days',
  'كل_مائة_وتسع_عشر_يوم': 'every_119_days', 'كل_مائه_وتسعتاشر_يوم': 'every_119_days',
  'كل_مائة_وتسعتاشر_يوم': 'every_119_days', 'every_one_hundred_nineteen_days': 'every_119_days',
  'alle_einhundertneunzehn_tage': 'every_119_days', 'كل_خمسه_وخمسين_سنه_وست_شهور': 'every_666_months',
  'كل_خمسة_وخمسين_سنة_وست_شهور': 'every_666_months', 'every_fifty_five_years_and_six_months': 'every_666_months',
  'alle_fünfundfünfzig_jahre_und_sechs_monate': 'every_666_months',
};
// R128: قبضت مبلغ الملتقى/المنتدى التدريبي بالكامل
// re-billed, لسه فلوس الحصة ما اتشعلليش/ما اتضوالليش
// خالص owing, دفع تسعة وخمسين تمن الحصة بس partial,
// حضر من لحظة بداية الملتقى/المنتدى التدريبي present,
// ما حضرش الملتقى/المنتدى التدريبي النهاردة خالص absent,
// درس لايف عبر تروفو online, وجاهية في مقر المدرسة
// الفيجية/الساموية offline, اتركن/اتهمش من جدول
// الحصص cancelled, ملتقى/منتدى تدريبي مجاني بالكامل
// exempt, عوائد بيع روايات الغموض/تكاليف شراء
// مشابك الورق finance categories, كل مائة وتسعة عشر شهر/مائة
// وثمانية عشر يوم/أربعة وخمسين سنة وست شهور frequencies.
const R128_TOK: Record<string, string> = {
  'قبضت_مبلغ_الملتقي_التدريبي_بالكامل': 'paid', 'قبضت_مبلغ_الملتقى_التدريبي_بالكامل': 'paid',
  'قبضت_مبلغ_المنتدي_التدريبي_بالكامل': 'paid', 'قبضت_مبلغ_المنتدى_التدريبي_بالكامل': 'paid',
  'استلمت_مبلغ_الملتقي_التدريبي_بالكامل': 'paid', 'استلمت_مبلغ_الملتقى_التدريبي_بالكامل': 'paid',
  'استلمت_مبلغ_المنتدي_التدريبي_بالكامل': 'paid', 'استلمت_مبلغ_المنتدى_التدريبي_بالكامل': 'paid',
  'collected_the_training_forum_amount_in_full': 'paid', 'received_the_training_forum_amount_in_full': 'paid',
  'collected_the_training_meeting_amount_in_full': 'paid', 'received_the_training_meeting_amount_in_full': 'paid',
  'trainingsforumbeitrag_komplett_bekommen': 'paid', 'trainingstreffenbeitrag_komplett_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتشعلليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتشعلليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتشعلليش_خالص': 'not_paid', 'لسه_فلوس_الحصه_ما_اتضوالليش_خالص': 'not_paid',
  'لسه_فلوس_الحصة_ما_اتضوالليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتضوالليش_خالص': 'not_paid',
  'session_money_has_still_not_shone_forth_for_me_at_all': 'not_paid', 'session_money_has_still_not_gleamed_forth_for_me_at_all': 'not_paid',
  'lesson_money_has_still_not_shone_forth_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_gleamed_forth_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_aufgestrahlt_worden': 'not_paid', 'sitzungsgeld_ist_bei_mir_noch_gar_nicht_aufgeflammt_worden': 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_aufgestrahlt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_aufgeflammt_worden': 'not_paid',
  'دفع_تسعه_وخمسين_تمن_الحصه_بس': 'partial', 'دفع_تسعة_وخمسين_تمن_الحصة_بس': 'partial',
  'paid_a_fifty_ninth_of_the_lesson_price': 'partial', 'nur_ein_neunundfünfzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_الملتقي_التدريبي': 'present', 'حضر_من_لحظة_بداية_الملتقى_التدريبي': 'present',
  'حضر_بدايه_الملتقي_التدريبي': 'present', 'حضر_بداية_الملتقى_التدريبي': 'present',
  'حضر_من_لحظه_بدايه_المنتدي_التدريبي': 'present', 'حضر_من_لحظة_بداية_المنتدى_التدريبي': 'present',
  'حضر_بدايه_المنتدي_التدريبي': 'present', 'حضر_بداية_المنتدى_التدريبي': 'present',
  'present_from_the_moment_the_training_forum_started': 'present', 'present_from_the_moment_the_training_meeting_started': 'present',
  'ab_dem_moment_des_trainingsforumstarts_anwesend': 'present', 'ab_dem_moment_des_trainingstreffenstarts_anwesend': 'present',
  'ما_حضرش_الملتقي_التدريبي_النهارده_خالص': 'absent', 'ما_حضرش_الملتقى_التدريبي_النهاردة_خالص': 'absent',
  'ما_حضرش_المنتدي_التدريبي_النهارده_خالص': 'absent', 'ما_حضرش_المنتدى_التدريبي_النهاردة_خالص': 'absent',
  'did_not_attend_the_training_forum_at_all_today': 'absent', 'did_not_attend_the_training_meeting_at_all_today': 'absent',
  'war_überhaupt_nicht_bei_dem_heutigen_trainingsforum': 'absent', 'war_überhaupt_nicht_bei_dem_heutigen_trainingstreffen': 'absent',
  'درس_لايف_عبر_تروفو': 'online', 'حصه_لايف_عبر_تروفو': 'online',
  'حصة_لايف_عبر_تروفو': 'online', 'درس_مباشر_عبر_تروفو': 'online',
  'درس_لايف_علي_تروفو': 'online', 'درس_لايف_على_تروفو': 'online',
  'live_lesson_via_trovo': 'online', 'online_lesson_via_trovo_app': 'online',
  'live_lesson_via_trovo_app': 'online', 'online_lesson_via_trovo': 'online',
  'live_stunde_über_trovo': 'online', 'online_stunde_über_trovo_app': 'online',
  'live_stunde_über_trovo_app': 'online', 'online_stunde_über_trovo': 'online',
  'وجاهيه_في_مقر_المدرسه_الفيجيه': 'offline', 'وجاهية_في_مقر_المدرسة_الفيجية': 'offline',
  'حضوري_في_مقر_المدرسه_الفيجيه': 'offline', 'حضوري_في_مقر_المدرسة_الفيجية': 'offline',
  'face_to_face_at_the_fijian_school': 'offline', 'präsenz_in_der_fidschianischen_schule': 'offline',
  'وجاهيه_في_مقر_المدرسه_السامويه': 'offline', 'وجاهية_في_مقر_المدرسة_الساموية': 'offline',
  'حضوري_في_مقر_المدرسه_السامويه': 'offline', 'حضوري_في_مقر_المدرسة_الساموية': 'offline',
  'face_to_face_at_the_samoan_school': 'offline', 'präsenz_in_der_samoanischen_schule': 'offline',
  'اتركن_من_جدول_الحصص': 'cancelled', 'اتركن_من_الجدول': 'cancelled',
  'اتركنت_من_جدول_الحصص': 'cancelled', 'اتركنت_من_الجدول': 'cancelled',
  'was_sidelined_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_weggeräumt_worden': 'cancelled',
  'اتهمش_من_جدول_الحصص': 'cancelled', 'اتهمش_من_الجدول': 'cancelled',
  'اتهمشت_من_جدول_الحصص': 'cancelled', 'اتهمشت_من_الجدول': 'cancelled',
  'was_shelved_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_weggelegt_worden': 'cancelled',
  'ملتقي_تدريبي_مجاني_بالكامل': 'exempted', 'ملتقى_تدريبي_مجاني_بالكامل': 'exempted',
  'منتدي_تدريبي_مجاني_بالكامل': 'exempted', 'منتدى_تدريبي_مجاني_بالكامل': 'exempted',
  'completely_free_training_gathering': 'exempted', 'wholly_free_training_forum': 'exempted',
  'completely_free_training_forum': 'exempted', 'wholly_free_training_gathering': 'exempted',
  'völlig_kostenloses_trainingstreffen': 'exempted', 'gänzlich_kostenloses_trainingsforum': 'exempted',
  'عوائد_بيع_روايات_الغموض': 'income', 'mystery_novel_sales_revenue': 'income',
  'einnahmen_aus_verkauf_von_detektivromanen': 'income', 'einnahmen_aus_verkauf_von_detektiv_romanen': 'income',
  'تكاليف_شراء_مشابك_الورق': 'expense', 'paper_clip_purchase_costs': 'expense',
  'ausgaben_für_büroklammeranschaffung': 'expense', 'كل_مائه_وتسعه_عشر_شهر': 'every_119_months',
  'كل_مائة_وتسعة_عشر_شهر': 'every_119_months', 'كل_مائه_وتسع_عشر_شهر': 'every_119_months',
  'كل_مائة_وتسع_عشر_شهر': 'every_119_months', 'كل_مائه_وتسعتاشر_شهر': 'every_119_months',
  'كل_مائة_وتسعتاشر_شهر': 'every_119_months', 'every_one_hundred_nineteen_months': 'every_119_months',
  'alle_einhundertneunzehn_monate': 'every_119_months', 'كل_مائه_وثمانيه_عشر_يوم': 'every_118_days',
  'كل_مائة_وثمانية_عشر_يوم': 'every_118_days', 'كل_مائه_وثماني_عشر_يوم': 'every_118_days',
  'كل_مائة_وثماني_عشر_يوم': 'every_118_days', 'كل_مائه_وتمنتاشر_يوم': 'every_118_days',
  'كل_مائة_وتمنتاشر_يوم': 'every_118_days', 'every_one_hundred_eighteen_days': 'every_118_days',
  'alle_einhundertachtzehn_tage': 'every_118_days', 'كل_أربعه_وخمسين_سنه_وست_شهور': 'every_654_months',
  'كل_أربعة_وخمسين_سنة_وست_شهور': 'every_654_months', 'كل_اربعه_وخمسين_سنه_وست_شهور': 'every_654_months',
  'كل_اربعة_وخمسين_سنة_وست_شهور': 'every_654_months', 'every_fifty_four_years_and_six_months': 'every_654_months',
  'alle_vierundfünfzig_jahre_und_sechs_monate': 'every_654_months',
};
// R127: قبضت مبلغ الندوة/المحاضرة التأهيلية كاملا
// re-billed, لسه فلوس الحصة ما اتلألأليش/ما اتومضليش
// خالص owing, دفع تمانية وخمسين تمن الحصة بس partial,
// حضر من لحظة بداية الندوة/المحاضرة التأهيلية present,
// ما حضرش الندوة/المحاضرة التأهيلية النهاردة خالص absent,
// درس لايف عبر فيميو online, وجاهية في مقر المدرسة
// الأفغانية/التيمورية offline, اتزق/اتدفش من جدول
// الحصص cancelled, ندوة/محاضرة تأهيلية مجانية تماما
// exempt, عوائد بيع روايات الإثارة/تكاليف شراء
// الدانتيل finance categories, كل مائة وثمانية عشر شهر/مائة
// وسبعة عشر يوم/ثلاثة وخمسين سنة وست شهور frequencies.
const R127_TOK: Record<string, string> = {
  'قبضت_مبلغ_الندوه_التأهيليه_كاملا': 'paid', 'قبضت_مبلغ_الندوة_التأهيلية_كاملا': 'paid',
  'قبضت_مبلغ_المحاضره_التأهيليه_كاملا': 'paid', 'قبضت_مبلغ_المحاضرة_التأهيلية_كاملا': 'paid',
  'استلمت_مبلغ_الندوه_التأهيليه_كاملا': 'paid', 'استلمت_مبلغ_الندوة_التأهيلية_كاملا': 'paid',
  'استلمت_مبلغ_المحاضره_التأهيليه_كاملا': 'paid', 'استلمت_مبلغ_المحاضرة_التأهيلية_كاملا': 'paid',
  'collected_the_preparatory_seminar_amount_fully': 'paid', 'collected_the_preparatory_seminar_amount_completely': 'paid',
  'collected_the_preparatory_lecture_amount_fully': 'paid', 'collected_the_preparatory_lecture_amount_completely': 'paid',
  'received_the_preparatory_seminar_amount_fully': 'paid', 'received_the_preparatory_seminar_amount_completely': 'paid',
  'received_the_preparatory_lecture_amount_fully': 'paid', 'received_the_preparatory_lecture_amount_completely': 'paid',
  'vorbereitungsseminarbeitrag_vollständig_bekommen': 'paid', 'vorbereitungsvorlesungsbeitrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتلألأليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتلألأليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتومضليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتومضليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتلألأليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتومضليش_خالص': 'not_paid',
  'session_money_has_still_not_scintillated_for_me_at_all': 'not_paid', 'session_money_has_still_not_coruscated_for_me_at_all': 'not_paid',
  'lesson_money_has_still_not_scintillated_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_coruscated_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_aufgeglommen_worden': 'not_paid', 'sitzungsgeld_ist_bei_mir_noch_gar_nicht_aufgeleuchtet_worden': 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_aufgeglommen_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_aufgeleuchtet_worden': 'not_paid',
  'دفع_تمانيه_وخمسين_تمن_الحصه_بس': 'partial', 'دفع_تمانية_وخمسين_تمن_الحصة_بس': 'partial',
  'دفع_ثمانيه_وخمسين_تمن_الحصه_بس': 'partial', 'دفع_ثمانية_وخمسين_تمن_الحصة_بس': 'partial',
  'paid_a_fifty_eighth_of_the_lesson_price': 'partial', 'nur_ein_achtundfünfzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_الندوه_التأهيليه': 'present', 'حضر_من_لحظة_بداية_الندوة_التأهيلية': 'present',
  'حضر_بدايه_الندوه_التأهيليه': 'present', 'حضر_بداية_الندوة_التأهيلية': 'present',
  'حضر_من_لحظه_بدايه_المحاضره_التأهيليه': 'present', 'حضر_من_لحظة_بداية_المحاضرة_التأهيلية': 'present',
  'حضر_بدايه_المحاضره_التأهيليه': 'present', 'حضر_بداية_المحاضرة_التأهيلية': 'present',
  'present_from_the_moment_the_preparatory_seminar_started': 'present', 'present_from_the_moment_the_preparatory_lecture_started': 'present',
  'ab_dem_moment_des_vorbereitungsseminarstarts_anwesend': 'present', 'ab_dem_moment_des_vorbereitungsvorlesungsstarts_anwesend': 'present',
  'ما_حضرش_الندوه_التأهيليه_النهارده_خالص': 'absent', 'ما_حضرش_الندوة_التأهيلية_النهاردة_خالص': 'absent',
  'ما_حضرش_المحاضره_التأهيليه_النهارده_خالص': 'absent', 'ما_حضرش_المحاضرة_التأهيلية_النهاردة_خالص': 'absent',
  'did_not_attend_the_preparatory_seminar_at_all_today': 'absent', 'did_not_attend_the_preparatory_lecture_at_all_today': 'absent',
  'war_überhaupt_nicht_bei_dem_heutigen_vorbereitungsseminar': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_vorbereitungsvorlesung': 'absent',
  'درس_لايف_عبر_فيميو': 'online', 'حصه_لايف_عبر_فيميو': 'online',
  'حصة_لايف_عبر_فيميو': 'online', 'درس_مباشر_عبر_فيميو': 'online',
  'درس_لايف_علي_فيميو': 'online', 'درس_لايف_على_فيميو': 'online',
  'live_lesson_via_vimeo': 'online', 'online_lesson_via_vimeo_app': 'online',
  'live_lesson_via_vimeo_app': 'online', 'online_lesson_via_vimeo': 'online',
  'live_stunde_über_vimeo': 'online', 'online_stunde_über_vimeo_app': 'online',
  'live_stunde_über_vimeo_app': 'online', 'online_stunde_über_vimeo': 'online',
  'وجاهيه_في_مقر_المدرسه_الأفغانيه': 'offline', 'وجاهية_في_مقر_المدرسة_الأفغانية': 'offline',
  'حضوري_في_مقر_المدرسه_الأفغانيه': 'offline', 'حضوري_في_مقر_المدرسة_الأفغانية': 'offline',
  'face_to_face_at_the_afghan_school': 'offline', 'präsenz_in_der_afghanischen_schule': 'offline',
  'وجاهيه_في_مقر_المدرسه_التيموريه': 'offline', 'وجاهية_في_مقر_المدرسة_التيمورية': 'offline',
  'حضوري_في_مقر_المدرسه_التيموريه': 'offline', 'حضوري_في_مقر_المدرسة_التيمورية': 'offline',
  'face_to_face_at_the_timorese_school': 'offline', 'präsenz_in_der_timoresischen_schule': 'offline',
  'اتزق_من_جدول_الحصص': 'cancelled', 'اتزق_من_الجدول': 'cancelled',
  'اتزقت_من_جدول_الحصص': 'cancelled', 'اتزقت_من_الجدول': 'cancelled',
  'was_shoved_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_weggeschubst_worden': 'cancelled',
  'اتدفش_من_جدول_الحصص': 'cancelled', 'اتدفش_من_الجدول': 'cancelled',
  'اتدفشت_من_جدول_الحصص': 'cancelled', 'اتدفشت_من_الجدول': 'cancelled',
  'was_nudged_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_weggestoßen_worden': 'cancelled',
  'ندوه_تأهيليه_مجانيه_تماما': 'exempted', 'ندوة_تأهيلية_مجانية_تماما': 'exempted',
  'محاضره_تأهيليه_مجانيه_تماما': 'exempted', 'محاضرة_تأهيلية_مجانية_تماما': 'exempted',
  'completely_free_preparatory_seminar': 'exempted', 'wholly_free_preparatory_lecture': 'exempted',
  'completely_free_preparatory_lecture': 'exempted', 'wholly_free_preparatory_seminar': 'exempted',
  'völlig_kostenloses_vorbereitungsseminar': 'exempted', 'gänzlich_kostenlose_vorbereitungsvorlesung': 'exempted',
  'عوائد_بيع_روايات_الإثاره': 'income', 'عوائد_بيع_روايات_الإثارة': 'income',
  'thriller_novel_sales_revenue': 'income', 'einnahmen_aus_verkauf_von_thrillerromanen': 'income',
  'einnahmen_aus_verkauf_von_thriller_romanen': 'income', 'تكاليف_شراء_الدانتيل': 'expense',
  'lace_purchase_costs': 'expense', 'ausgaben_für_spitzenanschaffung': 'expense',
  'كل_مائه_وثمانيه_عشر_شهر': 'every_118_months', 'كل_مائة_وثمانية_عشر_شهر': 'every_118_months',
  'كل_مائه_وثماني_عشر_شهر': 'every_118_months', 'كل_مائة_وثماني_عشر_شهر': 'every_118_months',
  'كل_مائه_وتمنتاشر_شهر': 'every_118_months', 'كل_مائة_وتمنتاشر_شهر': 'every_118_months',
  'every_one_hundred_eighteen_months': 'every_118_months', 'alle_einhundertachtzehn_monate': 'every_118_months',
  'كل_مائه_وسبعه_عشر_يوم': 'every_117_days', 'كل_مائة_وسبعة_عشر_يوم': 'every_117_days',
  'كل_مائه_وسبع_عشر_يوم': 'every_117_days', 'كل_مائة_وسبع_عشر_يوم': 'every_117_days',
  'كل_مائه_وسبعتاشر_يوم': 'every_117_days', 'كل_مائة_وسبعتاشر_يوم': 'every_117_days',
  'every_one_hundred_seventeen_days': 'every_117_days', 'alle_einhundertsiebzehn_tage': 'every_117_days',
  'كل_ثلاثه_وخمسين_سنه_وست_شهور': 'every_642_months', 'كل_ثلاثة_وخمسين_سنة_وست_شهور': 'every_642_months',
  'كل_تلاته_وخمسين_سنه_وست_شهور': 'every_642_months', 'كل_تلاتة_وخمسين_سنة_وست_شهور': 'every_642_months',
  'every_fifty_three_years_and_six_months': 'every_642_months', 'alle_dreiundfünfzig_jahre_und_sechs_monate': 'every_642_months',
};
// R126: قبضت مبلغ المؤتمر/الملتقى التربوي كاملا
// re-billed, لسه فلوس الحصة ما اتبهرليش/ما اتقزحليش
// خالص owing, دفع سبعة وخمسين تمن الحصة بس partial,
// حضر من لحظة بداية المؤتمر/الملتقى التربوي present,
// ما حضرش المؤتمر/الملتقى التربوي النهاردة خالص absent,
// درس لايف عبر أوديسي online, وجاهية في مقر المدرسة
// البنغلاديشية/الباكستانية offline, اتجرجر/اتسحل من جدول
// الحصص cancelled, مؤتمر/ملتقى تربوي مجاني تماما
// exempt, عوائد بيع روايات الخيال العلمي/تكاليف شراء
// الكباسين finance categories, كل مائة وسبعة عشر شهر/مائة
// وستة عشر يوم/اثنين وخمسين سنة وست شهور frequencies.
const R126_TOK: Record<string, string> = {
  'قبضت_مبلغ_المؤتمر_التربوي_كاملا': 'paid', 'استلمت_مبلغ_المؤتمر_التربوي_كاملا': 'paid',
  'قبضت_مبلغ_الملتقى_التربوي_كاملا': 'paid', 'استلمت_مبلغ_الملتقى_التربوي_كاملا': 'paid',
  'قبضت_مبلغ_الملتقي_التربوي_كاملا': 'paid', 'استلمت_مبلغ_الملتقي_التربوي_كاملا': 'paid',
  'collected_the_educational_conference_amount_fully': 'paid', 'collected_the_educational_conference_amount_completely': 'paid',
  'collected_the_educational_forum_amount_fully': 'paid', 'collected_the_educational_forum_amount_completely': 'paid',
  'received_the_educational_conference_amount_fully': 'paid', 'received_the_educational_conference_amount_completely': 'paid',
  'received_the_educational_forum_amount_fully': 'paid', 'received_the_educational_forum_amount_completely': 'paid',
  'bildungskonferenzbeitrag_vollständig_bekommen': 'paid', 'bildungstreffenbeitrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصة_ما_اتبهرليش_خالص': 'not_paid', 'لسه_فلوس_الحصه_ما_اتبهرليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتقزحليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتقزحليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتبهرليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتقزحليش_خالص': 'not_paid',
  'session_money_has_still_not_dazzled_for_me_at_all': 'not_paid', 'session_money_has_still_not_iridesced_for_me_at_all': 'not_paid',
  'lesson_money_has_still_not_dazzled_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_iridesced_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_aufgeblendet_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_aufgeschillert_worden': 'not_paid',
  'دفع_سبعه_وخمسين_تمن_الحصه_بس': 'partial', 'دفع_سبعة_وخمسين_تمن_الحصة_بس': 'partial',
  'paid_a_fifty_seventh_of_the_lesson_price': 'partial', 'nur_ein_siebenundfünfzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_المؤتمر_التربوي': 'present', 'حضر_من_لحظة_بداية_المؤتمر_التربوي': 'present',
  'حضر_من_لحظه_بدايه_الملتقي_التربوي': 'present', 'حضر_من_لحظة_بداية_الملتقى_التربوي': 'present',
  'حضر_بدايه_المؤتمر_التربوي': 'present', 'حضر_بداية_المؤتمر_التربوي': 'present',
  'حضر_بدايه_الملتقي_التربوي': 'present', 'حضر_بداية_الملتقى_التربوي': 'present',
  'present_from_the_moment_the_educational_conference_started': 'present', 'present_from_the_moment_the_educational_forum_started': 'present',
  'ab_dem_moment_des_bildungskonferenzstarts_anwesend': 'present', 'ab_dem_moment_des_bildungstreffenstarts_anwesend': 'present',
  'ما_حضرش_المؤتمر_التربوي_النهاردة_خالص': 'absent', 'ما_حضرش_المؤتمر_التربوي_النهارده_خالص': 'absent',
  'ما_حضرش_الملتقي_التربوي_النهارده_خالص': 'absent', 'ما_حضرش_الملتقى_التربوي_النهاردة_خالص': 'absent',
  'did_not_attend_the_educational_conference_at_all_today': 'absent', 'did_not_attend_the_educational_forum_at_all_today': 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_bildungskonferenz': 'absent', 'war_überhaupt_nicht_bei_dem_heutigen_bildungstreffen': 'absent',
  'درس_لايف_عبر_أوديسي': 'online', 'حصة_لايف_عبر_أوديسي': 'online',
  'حصه_لايف_عبر_أوديسي': 'online', 'درس_مباشر_عبر_أوديسي': 'online',
  'درس_لايف_علي_أوديسي': 'online', 'درس_لايف_على_أوديسي': 'online',
  'live_lesson_via_odysee': 'online', 'online_lesson_via_odysee_app': 'online',
  'live_lesson_via_odysee_app': 'online', 'online_lesson_via_odysee': 'online',
  'live_stunde_über_odysee': 'online', 'online_stunde_über_odysee_app': 'online',
  'live_stunde_über_odysee_app': 'online', 'online_stunde_über_odysee': 'online',
  'وجاهيه_في_مقر_المدرسه_البنغلاديشيه': 'offline', 'وجاهية_في_مقر_المدرسة_البنغلاديشية': 'offline',
  'حضوري_في_مقر_المدرسه_البنغلاديشيه': 'offline', 'حضوري_في_مقر_المدرسة_البنغلاديشية': 'offline',
  'face_to_face_at_the_bangladeshi_school': 'offline', 'präsenz_in_der_bangladeschischen_schule': 'offline',
  'وجاهيه_في_مقر_المدرسه_الباكستانيه': 'offline', 'وجاهية_في_مقر_المدرسة_الباكستانية': 'offline',
  'حضوري_في_مقر_المدرسه_الباكستانيه': 'offline', 'حضوري_في_مقر_المدرسة_الباكستانية': 'offline',
  'face_to_face_at_the_pakistani_school': 'offline', 'präsenz_in_der_pakistanischen_schule': 'offline',
  'اتجرجر_من_جدول_الحصص': 'cancelled', 'اتجرجر_من_الجدول': 'cancelled',
  'was_dragged_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_weggezerrt_worden': 'cancelled',
  'اتجرجرت_من_جدول_الحصص': 'cancelled', 'اتجرجرت_من_الجدول': 'cancelled',
  'اتسحل_من_جدول_الحصص': 'cancelled', 'اتسحل_من_الجدول': 'cancelled',
  'was_hauled_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_weggeschleift_worden': 'cancelled',
  'اتسحلت_من_جدول_الحصص': 'cancelled', 'اتسحلت_من_الجدول': 'cancelled',
  'مؤتمر_تربوي_مجاني_تماما': 'exempted', 'ملتقى_تربوي_مجاني_تماما': 'exempted',
  'ملتقي_تربوي_مجاني_تماما': 'exempted',
  'completely_free_educational_conference': 'exempted', 'wholly_free_educational_forum': 'exempted',
  'completely_free_educational_forum': 'exempted', 'wholly_free_educational_conference': 'exempted',
  'völlig_kostenlose_bildungskonferenz': 'exempted', 'gänzlich_kostenloses_bildungstreffen': 'exempted',
  'عوائد_بيع_روايات_الخيال_العلمي': 'income',
  'science_fiction_novel_sales_revenue': 'income', 'einnahmen_aus_verkauf_von_science_fiction_romanen': 'income',
  'einnahmen_aus_verkauf_von_science-fiction-romanen': 'income',
  'تكاليف_شراء_الكباسين': 'expense', 'snap_fastener_purchase_costs': 'expense',
  'ausgaben_für_druckknopfanschaffung': 'expense',
  'كل_مائه_وسبعه_عشر_شهر': 'every_117_months', 'كل_مائة_وسبعة_عشر_شهر': 'every_117_months',
  'كل_مائه_وسبع_عشر_شهر': 'every_117_months', 'كل_مائة_وسبع_عشر_شهر': 'every_117_months',
  'كل_مائه_وسبعتاشر_شهر': 'every_117_months', 'every_one_hundred_seventeen_months': 'every_117_months',
  'alle_einhundertsiebzehn_monate': 'every_117_months', 'كل_مائه_وسته_عشر_يوم': 'every_116_days',
  'كل_مائة_وستة_عشر_يوم': 'every_116_days', 'كل_مائة_وست_عشر_يوم': 'every_116_days',
  'كل_مائه_وست_عشر_يوم': 'every_116_days', 'كل_مائه_وستاشر_يوم': 'every_116_days',
  'every_one_hundred_sixteen_days': 'every_116_days', 'alle_einhundertsechzehn_tage': 'every_116_days',
  'كل_اثنين_وخمسين_سنه_وست_شهور': 'every_630_months', 'كل_اثنين_وخمسين_سنة_وست_شهور': 'every_630_months',
  'كل_اتنين_وخمسين_سنه_وست_شهور': 'every_630_months', 'كل_اتنين_وخمسين_سنة_وست_شهور': 'every_630_months',
  'every_fifty_two_years_and_six_months': 'every_630_months',
  'alle_zweiundfünfzig_jahre_und_sechs_monate': 'every_630_months',
};
// R125: قبضت مبلغ التجمع/اللقاء التوجيهي كاملا
// re-billed, لسه فلوس الحصة ما اتبرقليش/ما اتشعشعليش
// خالص owing, دفع ستة وخمسين تمن الحصة بس partial,
// حضر من لحظة بداية التجمع/اللقاء التوجيهي present,
// ما حضرش التجمع/اللقاء التوجيهي النهاردة خالص absent,
// درس لايف عبر بيتشوت online, وجاهية في مقر المدرسة
// الموريشيوسية/السيشيلية offline, اتطوح/اتخطف من جدول
// الحصص cancelled, تجمع/لقاء توجيهي مجاني تماما
// exempt, عوائد بيع الروايات الرعبية/تكاليف شراء
// البطانات finance categories, كل مائة وستة عشر شهر/مائة
// وخمسة عشر يوم/واحد وخمسين سنة وست شهور frequencies.
const R125_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_التوجيهي_كاملا': 'paid', 'استلمت_مبلغ_التجمع_التوجيهي_كاملا': 'paid',
  'قبضت_مبلغ_اللقاء_التوجيهي_كاملا': 'paid', 'استلمت_مبلغ_اللقاء_التوجيهي_كاملا': 'paid',
  'collected_the_guidance_assembly_amount_fully': 'paid', 'collected_the_guidance_assembly_amount_completely': 'paid',
  'collected_the_guidance_meeting_amount_fully': 'paid', 'collected_the_guidance_meeting_amount_completely': 'paid',
  'received_the_guidance_assembly_amount_fully': 'paid', 'received_the_guidance_assembly_amount_completely': 'paid',
  'received_the_guidance_meeting_amount_fully': 'paid', 'received_the_guidance_meeting_amount_completely': 'paid',
  'orientierungsversammlungbeitrag_vollständig_bekommen': 'paid', 'orientierungsbegegnungsbeitrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصة_ما_اتبرقليش_خالص': 'not_paid', 'لسه_فلوس_الحصه_ما_اتبرقليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتشعشعليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتشعشعليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتبرقليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتشعشعليش_خالص': 'not_paid',
  'session_money_has_still_not_twinkled_for_me_at_all': 'not_paid', 'session_money_has_still_not_glinted_for_me_at_all': 'not_paid',
  'lesson_money_has_still_not_twinkled_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_glinted_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_aufgeschimmert_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_aufgeglänzt_worden': 'not_paid',
  'دفع_سته_وخمسين_تمن_الحصه_بس': 'partial', 'دفع_ستة_وخمسين_تمن_الحصة_بس': 'partial',
  'paid_a_fifty_sixth_of_the_lesson_price': 'partial', 'nur_ein_sechsundfünfzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_التجمع_التوجيهي': 'present', 'حضر_من_لحظة_بداية_التجمع_التوجيهي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_التوجيهي': 'present', 'حضر_من_لحظة_بداية_اللقاء_التوجيهي': 'present',
  'حضر_بدايه_التجمع_التوجيهي': 'present', 'حضر_بداية_التجمع_التوجيهي': 'present',
  'حضر_بدايه_اللقاء_التوجيهي': 'present', 'حضر_بداية_اللقاء_التوجيهي': 'present',
  'present_from_the_moment_the_guidance_assembly_started': 'present', 'present_from_the_moment_the_guidance_meeting_started': 'present',
  'ab_dem_moment_des_orientierungsversammlungsstarts_anwesend': 'present', 'ab_dem_moment_des_orientierungsbegegnungsstarts_anwesend': 'present',
  'ما_حضرش_التجمع_التوجيهي_النهاردة_خالص': 'absent', 'ما_حضرش_التجمع_التوجيهي_النهارده_خالص': 'absent',
  'ما_حضرش_اللقاء_التوجيهي_النهارده_خالص': 'absent', 'ما_حضرش_اللقاء_التوجيهي_النهاردة_خالص': 'absent',
  'did_not_attend_the_guidance_assembly_at_all_today': 'absent', 'did_not_attend_the_guidance_meeting_at_all_today': 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_orientierungsversammlung': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_orientierungsbegegnung': 'absent',
  'درس_لايف_عبر_بيتشوت': 'online', 'حصة_لايف_عبر_بيتشوت': 'online',
  'حصه_لايف_عبر_بيتشوت': 'online', 'درس_مباشر_عبر_بيتشوت': 'online',
  'درس_لايف_علي_بيتشوت': 'online', 'درس_لايف_على_بيتشوت': 'online',
  'live_lesson_via_bitchute': 'online', 'online_lesson_via_bitchute_app': 'online',
  'live_lesson_via_bitchute_app': 'online', 'online_lesson_via_bitchute': 'online',
  'live_stunde_über_bitchute': 'online', 'online_stunde_über_bitchute_app': 'online',
  'live_stunde_über_bitchute_app': 'online', 'online_stunde_über_bitchute': 'online',
  'وجاهيه_في_مقر_المدرسه_الموريشيوسيه': 'offline', 'وجاهية_في_مقر_المدرسة_الموريشيوسية': 'offline',
  'حضوري_في_مقر_المدرسه_الموريشيوسيه': 'offline', 'حضوري_في_مقر_المدرسة_الموريشيوسية': 'offline',
  'face_to_face_at_the_mauritian_school': 'offline', 'präsenz_in_der_mauritischen_schule': 'offline',
  'وجاهيه_في_مقر_المدرسه_السيشيليه': 'offline', 'وجاهية_في_مقر_المدرسة_السيشيلية': 'offline',
  'حضوري_في_مقر_المدرسه_السيشيليه': 'offline', 'حضوري_في_مقر_المدرسة_السيشيلية': 'offline',
  'face_to_face_at_the_seychellois_school': 'offline', 'präsenz_in_der_seychellischen_schule': 'offline',
  'اتطوح_من_جدول_الحصص': 'cancelled', 'اتطوح_من_الجدول': 'cancelled',
  'was_swung_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_weggeschossen_worden': 'cancelled',
  'اتطوحت_من_جدول_الحصص': 'cancelled', 'اتطوحت_من_الجدول': 'cancelled',
  'اتخطف_من_جدول_الحصص': 'cancelled', 'اتخطف_من_الجدول': 'cancelled',
  'was_grabbed_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_weggepfeffert_worden': 'cancelled',
  'اتخطفت_من_جدول_الحصص': 'cancelled', 'اتخطفت_من_الجدول': 'cancelled',
  'تجمع_توجيهي_مجاني_تماما': 'exempted', 'لقاء_توجيهي_مجاني_تماما': 'exempted',
  'completely_free_guidance_assembly': 'exempted', 'wholly_free_guidance_meeting': 'exempted',
  'completely_free_guidance_meeting': 'exempted', 'wholly_free_guidance_assembly': 'exempted',
  'völlig_kostenlose_orientierungsversammlung': 'exempted', 'gänzlich_kostenlose_orientierungsbegegnung': 'exempted',
  'عوائد_بيع_الروايات_الرعبية': 'income', 'عوائد_بيع_الروايات_الرعبيه': 'income',
  'horror_novel_sales_revenue': 'income', 'einnahmen_aus_verkauf_von_horrorromanen': 'income',
  'تكاليف_شراء_البطانات': 'expense', 'lining_purchase_costs': 'expense',
  'ausgaben_für_futterstoffanschaffung': 'expense',
  'كل_مائه_وسته_عشر_شهر': 'every_116_months', 'كل_مائة_وستة_عشر_شهر': 'every_116_months',
  'كل_مائه_وست_عشر_شهر': 'every_116_months', 'كل_مائة_وست_عشر_شهر': 'every_116_months',
  'كل_مائه_وستاشر_شهر': 'every_116_months', 'every_one_hundred_sixteen_months': 'every_116_months',
  'alle_einhundertsechzehn_monate': 'every_116_months', 'كل_مائه_وخمسه_عشر_يوم': 'every_115_days',
  'كل_مائة_وخمسة_عشر_يوم': 'every_115_days', 'كل_مائة_وخمس_عشر_يوم': 'every_115_days',
  'كل_مائه_وخمس_عشر_يوم': 'every_115_days', 'كل_مائه_وخمستاشر_يوم': 'every_115_days',
  'every_one_hundred_fifteen_days': 'every_115_days', 'alle_einhundertfünfzehn_tage': 'every_115_days',
  'كل_واحد_وخمسين_سنه_وست_شهور': 'every_618_months', 'كل_واحد_وخمسين_سنة_وست_شهور': 'every_618_months',
  'every_fifty_one_years_and_six_months': 'every_618_months',
  'alle_einundfünfzig_jahre_und_sechs_monate': 'every_618_months',
};
// R124: قبضت مبلغ الملتقى/المنتدى الإرشادي كاملا
// re-billed, لسه فلوس الحصة ما اتنورليش/ما اتضويليش
// خالص owing, دفع خمسة وخمسين تمن الحصة بس partial,
// حضر من لحظة بداية الملتقى/المنتدى الإرشادي present,
// ما حضرش الملتقى/المنتدى الإرشادي النهاردة خالص absent,
// درس لايف عبر رامبل online, وجاهية في مقر المدرسة
// التايلاندية/السنغافورية offline, اتحدف/اترمى من جدول
// الحصص cancelled, ملتقى/منتدى إرشادي مجاني تماما
// exempt, عوائد بيع الروايات المغامراتية/تكاليف شراء
// السوست finance categories, كل مائة وخمسة عشر شهر/مائة
// وأربعة عشر يوم/خمسين سنة وست شهور frequencies.
const R124_TOK: Record<string, string> = {
  'قبضت_مبلغ_الملتقى_الإرشادي_كاملا': 'paid', 'قبضت_مبلغ_الملتقي_الإرشادي_كاملا': 'paid',
  'استلمت_مبلغ_الملتقي_الإرشادي_كاملا': 'paid', 'استلمت_مبلغ_الملتقى_الإرشادي_كاملا': 'paid',
  'قبضت_مبلغ_المنتدى_الإرشادي_كاملا': 'paid', 'قبضت_مبلغ_المنتدي_الإرشادي_كاملا': 'paid',
  'استلمت_مبلغ_المنتدي_الإرشادي_كاملا': 'paid', 'استلمت_مبلغ_المنتدى_الإرشادي_كاملا': 'paid',
  'collected_the_guidance_gathering_amount_fully': 'paid', 'collected_the_guidance_gathering_amount_completely': 'paid',
  'collected_the_guidance_forum_amount_fully': 'paid', 'collected_the_guidance_forum_amount_completely': 'paid',
  'received_the_guidance_gathering_amount_fully': 'paid', 'received_the_guidance_gathering_amount_completely': 'paid',
  'received_the_guidance_forum_amount_fully': 'paid', 'received_the_guidance_forum_amount_completely': 'paid',
  'orientierungstreffenbeitrag_vollständig_bekommen': 'paid', 'orientierungsforumbeitrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصة_ما_اتنورليش_خالص': 'not_paid', 'لسه_فلوس_الحصه_ما_اتنورليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتضويليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتضويليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتنورليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتضويليش_خالص': 'not_paid',
  'session_money_has_still_not_glistened_for_me_at_all': 'not_paid', 'session_money_has_still_not_glimmered_for_me_at_all': 'not_paid',
  'lesson_money_has_still_not_glistened_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_glimmered_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_aufgeflackert_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_aufgeblinkt_worden': 'not_paid',
  'دفع_خمسه_وخمسين_تمن_الحصه_بس': 'partial', 'دفع_خمسة_وخمسين_تمن_الحصة_بس': 'partial',
  'paid_a_fifty_fifth_of_the_lesson_price': 'partial', 'nur_ein_fünfundfünfzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_الملتقي_الإرشادي': 'present', 'حضر_من_لحظة_بداية_الملتقى_الإرشادي': 'present',
  'حضر_من_لحظه_بدايه_المنتدي_الإرشادي': 'present', 'حضر_من_لحظة_بداية_المنتدى_الإرشادي': 'present',
  'حضر_بدايه_الملتقي_الإرشادي': 'present', 'حضر_بداية_الملتقى_الإرشادي': 'present',
  'حضر_بدايه_المنتدي_الإرشادي': 'present', 'حضر_بداية_المنتدى_الإرشادي': 'present',
  'present_from_the_moment_the_guidance_gathering_started': 'present', 'present_from_the_moment_the_guidance_forum_started': 'present',
  'ab_dem_moment_des_orientierungstreffenstarts_anwesend': 'present', 'ab_dem_moment_des_orientierungsforumstarts_anwesend': 'present',
  'ما_حضرش_الملتقى_الإرشادي_النهاردة_خالص': 'absent', 'ما_حضرش_الملتقي_الإرشادي_النهارده_خالص': 'absent',
  'ما_حضرش_المنتدي_الإرشادي_النهارده_خالص': 'absent', 'ما_حضرش_المنتدى_الإرشادي_النهاردة_خالص': 'absent',
  'did_not_attend_the_guidance_gathering_at_all_today': 'absent', 'did_not_attend_the_guidance_forum_at_all_today': 'absent',
  'war_überhaupt_nicht_bei_dem_heutigen_orientierungstreffen': 'absent', 'war_überhaupt_nicht_bei_dem_heutigen_orientierungsforum': 'absent',
  'درس_لايف_عبر_رامبل': 'online', 'حصة_لايف_عبر_رامبل': 'online',
  'حصه_لايف_عبر_رامبل': 'online', 'درس_مباشر_عبر_رامبل': 'online',
  'درس_لايف_علي_رامبل': 'online', 'درس_لايف_على_رامبل': 'online',
  'live_lesson_via_rumble': 'online', 'online_lesson_via_rumble_app': 'online',
  'live_lesson_via_rumble_app': 'online', 'online_lesson_via_rumble': 'online',
  'live_stunde_über_rumble': 'online', 'online_stunde_über_rumble_app': 'online',
  'live_stunde_über_rumble_app': 'online', 'online_stunde_über_rumble': 'online',
  'وجاهيه_في_مقر_المدرسه_التايلانديه': 'offline', 'وجاهية_في_مقر_المدرسة_التايلاندية': 'offline',
  'حضوري_في_مقر_المدرسه_التايلانديه': 'offline', 'حضوري_في_مقر_المدرسة_التايلاندية': 'offline',
  'face_to_face_at_the_thai_school': 'offline', 'präsenz_in_der_thailändischen_schule': 'offline',
  'وجاهيه_في_مقر_المدرسه_السنغافوريه': 'offline', 'وجاهية_في_مقر_المدرسة_السنغافورية': 'offline',
  'حضوري_في_مقر_المدرسه_السنغافوريه': 'offline', 'حضوري_في_مقر_المدرسة_السنغافورية': 'offline',
  'face_to_face_at_the_singaporean_school': 'offline', 'präsenz_in_der_singapurischen_schule': 'offline',
  'اتحدف_من_جدول_الحصص': 'cancelled', 'اتحدف_من_الجدول': 'cancelled',
  'was_tossed_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_weggefeuert_worden': 'cancelled',
  'اتحدفت_من_جدول_الحصص': 'cancelled', 'اتحدفت_من_الجدول': 'cancelled',
  'اترمي_من_جدول_الحصص': 'cancelled', 'اترمى_من_جدول_الحصص': 'cancelled',
  'اترمي_من_الجدول': 'cancelled', 'اترمى_من_الجدول': 'cancelled',
  'was_thrown_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_wegkatapultiert_worden': 'cancelled',
  'اترمت_من_جدول_الحصص': 'cancelled', 'اترمت_من_الجدول': 'cancelled',
  'ملتقي_إرشادي_مجاني_تماما': 'exempted', 'ملتقى_إرشادي_مجاني_تماما': 'exempted',
  'منتدي_إرشادي_مجاني_تماما': 'exempted', 'منتدى_إرشادي_مجاني_تماما': 'exempted',
  'completely_free_guidance_gathering': 'exempted', 'wholly_free_guidance_forum': 'exempted',
  'completely_free_guidance_forum': 'exempted', 'wholly_free_guidance_gathering': 'exempted',
  'völlig_kostenloses_orientierungstreffen': 'exempted', 'gänzlich_kostenloses_orientierungsforum': 'exempted',
  'عوائد_بيع_الروايات_المغامراتية': 'income', 'عوائد_بيع_الروايات_المغامراتيه': 'income',
  'adventure_novel_sales_revenue': 'income', 'einnahmen_aus_verkauf_von_abenteuerromanen': 'income',
  'تكاليف_شراء_السوست': 'expense', 'zipper_purchase_costs': 'expense',
  'ausgaben_für_reißverschlussanschaffung': 'expense',
  'كل_مائه_وخمسه_عشر_شهر': 'every_115_months', 'كل_مائة_وخمسة_عشر_شهر': 'every_115_months',
  'كل_مائه_وخمس_عشر_شهر': 'every_115_months', 'كل_مائة_وخمس_عشر_شهر': 'every_115_months',
  'كل_مائه_وخمستاشر_شهر': 'every_115_months', 'every_one_hundred_fifteen_months': 'every_115_months',
  'alle_einhundertfünfzehn_monate': 'every_115_months', 'كل_مائه_وأربعه_عشر_يوم': 'every_114_days',
  'كل_مائة_وأربعة_عشر_يوم': 'every_114_days', 'كل_مائة_وأربع_عشر_يوم': 'every_114_days',
  'كل_مائه_وأربع_عشر_يوم': 'every_114_days', 'كل_مائه_واربعتاشر_يوم': 'every_114_days',
  'every_one_hundred_fourteen_days': 'every_114_days', 'alle_einhundertvierzehn_tage': 'every_114_days',
  'كل_خمسين_سنه_وست_شهور': 'every_606_months', 'كل_خمسين_سنة_وست_شهور': 'every_606_months',
  'every_fifty_years_and_six_months': 'every_606_months',
  'alle_fünfzig_jahre_und_sechs_monate': 'every_606_months',
};
// R123: قبضت مبلغ الندوة/المحاضرة الإرشادية كاملا
// re-billed, لسه فلوس الحصة ما اتوهجليش/ما اتلمعليش
// خالص owing, دفع أربعة وخمسين تمن الحصة بس partial,
// حضر من لحظة بداية الندوة/المحاضرة الإرشادية present,
// ما حضرش الندوة/المحاضرة الإرشادية النهاردة خالص absent,
// درس لايف عبر لوم online, وجاهية في مقر المدرسة
// الإندونيسية/الماليزية offline, اتشقلب/اتنطط من جدول
// الحصص cancelled, جلسة/محاضرة إرشادية مجانية تماما
// exempt, عوائد بيع الروايات الكوميدية/تكاليف شراء
// الأقمشة finance categories, كل مائة وأربعة عشر شهر/مائة
// وثلاثة عشر يوم/تسعة وأربعين سنة وست شهور frequencies.
const R123_TOK: Record<string, string> = {
  'قبضت_مبلغ_الندوه_الإرشاديه_كاملا': 'paid', 'قبضت_مبلغ_الندوة_الإرشادية_كاملا': 'paid',
  'استلمت_مبلغ_الندوة_الإرشادية_كاملا': 'paid', 'استلمت_مبلغ_الندوه_الإرشاديه_كاملا': 'paid',
  'قبضت_مبلغ_المحاضرة_الإرشادية_كاملا': 'paid', 'قبضت_مبلغ_المحاضره_الإرشاديه_كاملا': 'paid',
  'استلمت_مبلغ_المحاضره_الإرشاديه_كاملا': 'paid', 'استلمت_مبلغ_المحاضرة_الإرشادية_كاملا': 'paid',
  'collected_the_guidance_symposium_amount_fully': 'paid', 'collected_the_guidance_symposium_amount_completely': 'paid',
  'collected_the_guidance_lecture_amount_fully': 'paid', 'collected_the_guidance_lecture_amount_completely': 'paid',
  'received_the_guidance_symposium_amount_fully': 'paid', 'received_the_guidance_symposium_amount_completely': 'paid',
  'received_the_guidance_lecture_amount_fully': 'paid', 'received_the_guidance_lecture_amount_completely': 'paid',
  'orientierungssymposiumbeitrag_vollständig_bekommen': 'paid', 'orientierender_vorlesungsbeitrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصة_ما_اتوهجليش_خالص': 'not_paid', 'لسه_فلوس_الحصه_ما_اتوهجليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتلمعليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتلمعليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتوهجليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتلمعليش_خالص': 'not_paid',
  'session_money_has_still_not_gleamed_for_me_at_all': 'not_paid', 'session_money_has_still_not_shimmered_for_me_at_all': 'not_paid',
  'lesson_money_has_still_not_gleamed_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_shimmered_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_aufgeblitzt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_aufgeglimmt_worden': 'not_paid',
  'دفع_أربعه_وخمسين_تمن_الحصه_بس': 'partial', 'دفع_أربعة_وخمسين_تمن_الحصة_بس': 'partial',
  'paid_a_fifty_fourth_of_the_lesson_price': 'partial', 'nur_ein_vierundfünfzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_الندوه_الإرشاديه': 'present', 'حضر_من_لحظة_بداية_الندوة_الإرشادية': 'present',
  'حضر_من_لحظه_بدايه_المحاضره_الإرشاديه': 'present', 'حضر_من_لحظة_بداية_المحاضرة_الإرشادية': 'present',
  'حضر_بدايه_الندوه_الإرشاديه': 'present', 'حضر_بداية_الندوة_الإرشادية': 'present',
  'حضر_بدايه_المحاضره_الإرشاديه': 'present', 'حضر_بداية_المحاضرة_الإرشادية': 'present',
  'present_from_the_moment_the_guidance_symposium_started': 'present', 'present_from_the_moment_the_guidance_lecture_started': 'present',
  'ab_dem_moment_des_orientierungssymposiumstarts_anwesend': 'present', 'ab_dem_moment_des_orientierenden_vorlesungsstarts_anwesend': 'present',
  'ما_حضرش_الندوة_الإرشادية_النهاردة_خالص': 'absent', 'ما_حضرش_الندوه_الإرشاديه_النهارده_خالص': 'absent',
  'ما_حضرش_المحاضره_الإرشاديه_النهارده_خالص': 'absent', 'ما_حضرش_المحاضرة_الإرشادية_النهاردة_خالص': 'absent',
  'did_not_attend_the_guidance_symposium_at_all_today': 'absent', 'did_not_attend_the_guidance_lecture_at_all_today': 'absent',
  'war_überhaupt_nicht_bei_dem_heutigen_orientierungssymposium': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_orientierenden_vorlesung': 'absent',
  'درس_لايف_عبر_لوم': 'online', 'حصة_لايف_عبر_لوم': 'online',
  'حصه_لايف_عبر_لوم': 'online', 'درس_مباشر_عبر_لوم': 'online',
  'درس_لايف_علي_لوم': 'online', 'درس_لايف_على_لوم': 'online',
  'live_lesson_via_loom': 'online', 'online_lesson_via_loom_app': 'online',
  'live_lesson_via_loom_app': 'online', 'online_lesson_via_loom': 'online',
  'live_stunde_über_loom': 'online', 'online_stunde_über_loom_app': 'online',
  'live_stunde_über_loom_app': 'online', 'online_stunde_über_loom': 'online',
  'وجاهيه_في_مقر_المدرسه_الإندونيسيه': 'offline', 'وجاهية_في_مقر_المدرسة_الإندونيسية': 'offline',
  'حضوري_في_مقر_المدرسه_الإندونيسيه': 'offline', 'حضوري_في_مقر_المدرسة_الإندونيسية': 'offline',
  'face_to_face_at_the_indonesian_school': 'offline', 'präsenz_in_der_indonesischen_schule': 'offline',
  'وجاهيه_في_مقر_المدرسه_الماليزيه': 'offline', 'وجاهية_في_مقر_المدرسة_الماليزية': 'offline',
  'حضوري_في_مقر_المدرسه_الماليزيه': 'offline', 'حضوري_في_مقر_المدرسة_الماليزية': 'offline',
  'face_to_face_at_the_malaysian_school': 'offline', 'präsenz_in_der_malaysischen_schule': 'offline',
  'اتشقلب_من_جدول_الحصص': 'cancelled', 'اتشقلب_من_الجدول': 'cancelled',
  'was_somersaulted_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_wegpurzelt_worden': 'cancelled',
  'اتشقلبت_من_جدول_الحصص': 'cancelled', 'اتشقلبت_من_الجدول': 'cancelled',
  'اتنطط_من_جدول_الحصص': 'cancelled', 'اتنطط_من_الجدول': 'cancelled',
  'was_bounced_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_weggehüpft_worden': 'cancelled',
  'اتنططت_من_جدول_الحصص': 'cancelled', 'اتنططت_من_الجدول': 'cancelled',
  'جلسة_إرشادية_مجانية_تماما': 'exempted', 'جلسه_إرشاديه_مجانيه_تماما': 'exempted',
  'محاضرة_إرشادية_مجانية_تماما': 'exempted', 'محاضره_إرشاديه_مجانيه_تماما': 'exempted',
  'completely_free_guidance_session': 'exempted', 'wholly_free_guidance_lecture': 'exempted',
  'completely_free_guidance_lecture': 'exempted', 'wholly_free_guidance_session': 'exempted',
  'völlig_kostenlose_orientierungssitzung': 'exempted', 'gänzlich_kostenlose_orientierende_vorlesung': 'exempted',
  'عوائد_بيع_الروايات_الكوميدية': 'income', 'عوائد_بيع_الروايات_الكوميديه': 'income',
  'comedy_novel_sales_revenue': 'income', 'einnahmen_aus_verkauf_von_komödienromanen': 'income',
  'تكاليف_شراء_الأقمشه': 'expense', 'تكاليف_شراء_الأقمشة': 'expense',
  'fabric_purchase_costs': 'expense', 'ausgaben_für_stoffanschaffung': 'expense',
  'كل_مائه_وأربعه_عشر_شهر': 'every_114_months', 'كل_مائة_وأربعة_عشر_شهر': 'every_114_months',
  'كل_مائه_وأربع_عشر_شهر': 'every_114_months', 'كل_مائة_وأربع_عشر_شهر': 'every_114_months',
  'كل_مائه_واربعتاشر_شهر': 'every_114_months', 'every_one_hundred_fourteen_months': 'every_114_months',
  'alle_einhundertvierzehn_monate': 'every_114_months', 'كل_مائه_وثلاثه_عشر_يوم': 'every_113_days',
  'كل_مائة_وثلاثة_عشر_يوم': 'every_113_days', 'كل_مائة_وثلاث_عشر_يوم': 'every_113_days',
  'كل_مائه_وثلاث_عشر_يوم': 'every_113_days', 'كل_مائه_وتلتاشر_يوم': 'every_113_days',
  'every_one_hundred_thirteen_days': 'every_113_days', 'alle_einhundertdreizehn_tage': 'every_113_days',
  'كل_تسعه_وأربعين_سنه_وست_شهور': 'every_594_months', 'كل_تسعة_وأربعين_سنة_وست_شهور': 'every_594_months',
  'كل_تسعه_واربعين_سنه_وست_شهور': 'every_594_months', 'every_forty_nine_years_and_six_months': 'every_594_months',
  'alle_neunundvierzig_jahre_und_sechs_monate': 'every_594_months',
};
// R122: قبضت مبلغ التجمع/اللقاء الوعظي كاملا
// re-billed, لسه فلوس الحصة ما اتسطعليش/ما اتشعليش
// خالص owing, دفع تلاتة وخمسين تمن الحصة بس partial,
// حضر من لحظة بداية التجمع/اللقاء الوعظي present,
// ما حضرش التجمع/اللقاء الوعظي النهاردة خالص absent,
// درس لايف عبر واوزا online, وجاهية في مقر المدرسة
// الفيتنامية/الفلبينية offline, اتزحلق/اتدحرج من جدول
// الحصص cancelled, تجمع/لقاء وعظي مجاني تماما
// exempt, عوائد بيع الروايات الدرامية/تكاليف شراء
// الإبر finance categories, كل مائة وثلاثة عشر شهر/مائة
// واثني عشر يوم/ثمانية وأربعين سنة وست شهور frequencies.
const R122_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_الوعظي_كاملا': 'paid', 'استلمت_مبلغ_التجمع_الوعظي_كاملا': 'paid',
  'قبضت_مبلغ_اللقاء_الوعظي_كاملا': 'paid', 'استلمت_مبلغ_اللقاء_الوعظي_كاملا': 'paid',
  'collected_the_homiletic_assembly_amount_fully': 'paid', 'collected_the_homiletic_assembly_amount_completely': 'paid',
  'collected_the_homiletic_meeting_amount_fully': 'paid', 'collected_the_homiletic_meeting_amount_completely': 'paid',
  'received_the_homiletic_assembly_amount_fully': 'paid', 'received_the_homiletic_assembly_amount_completely': 'paid',
  'received_the_homiletic_meeting_amount_fully': 'paid', 'received_the_homiletic_meeting_amount_completely': 'paid',
  'homiletikversammlungbeitrag_vollständig_bekommen': 'paid', 'homiletischer_begegnungsbeitrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتسطعليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتسطعليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتشعليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتشعليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتسطعليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتشعليش_خالص': 'not_paid',
  'session_money_has_still_not_shone_for_me_at_all': 'not_paid', 'session_money_has_still_not_beamed_for_me_at_all': 'not_paid',
  'lesson_money_has_still_not_shone_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_beamed_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_aufgeglänzt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_aufgeglüht_worden': 'not_paid',
  'دفع_تلاته_وخمسين_تمن_الحصه_بس': 'partial', 'دفع_تلاتة_وخمسين_تمن_الحصة_بس': 'partial',
  'paid_a_fifty_third_of_the_lesson_price': 'partial', 'nur_ein_dreiundfünfzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_التجمع_الوعظي': 'present', 'حضر_من_لحظة_بداية_التجمع_الوعظي': 'present',
  'حضر_من_لحظه_بدايه_اللقاء_الوعظي': 'present', 'حضر_من_لحظة_بداية_اللقاء_الوعظي': 'present',
  'حضر_بدايه_التجمع_الوعظي': 'present', 'حضر_بدايه_اللقاء_الوعظي': 'present',
  'present_from_the_moment_the_homiletic_assembly_started': 'present', 'present_from_the_moment_the_homiletic_meeting_started': 'present',
  'ab_dem_moment_des_homiletischen_versammlungsstarts_anwesend': 'present', 'ab_dem_moment_des_homiletischen_begegnungsstarts_anwesend': 'present',
  'ما_حضرش_التجمع_الوعظي_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_الوعظي_النهاردة_خالص': 'absent',
  'ما_حضرش_اللقاء_الوعظي_النهارده_خالص': 'absent', 'ما_حضرش_اللقاء_الوعظي_النهاردة_خالص': 'absent',
  'did_not_attend_the_homiletic_assembly_at_all_today': 'absent', 'did_not_attend_the_homiletic_meeting_at_all_today': 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_homiletischen_versammlung': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_homiletischen_begegnung': 'absent',
  'درس_لايف_عبر_واوزا': 'online', 'حصه_لايف_عبر_واوزا': 'online',
  'حصة_لايف_عبر_واوزا': 'online', 'درس_مباشر_عبر_واوزا': 'online',
  'درس_لايف_علي_واوزا': 'online', 'درس_لايف_على_واوزا': 'online',
  'live_lesson_via_wowza': 'online', 'online_lesson_via_wowza_app': 'online',
  'live_lesson_via_wowza_app': 'online', 'online_lesson_via_wowza': 'online',
  'live_stunde_über_wowza': 'online', 'online_stunde_über_wowza_app': 'online',
  'live_stunde_über_wowza_app': 'online', 'online_stunde_über_wowza': 'online',
  'وجاهيه_في_مقر_المدرسه_الفيتناميه': 'offline', 'وجاهية_في_مقر_المدرسة_الفيتنامية': 'offline',
  'حضوري_في_مقر_المدرسه_الفيتناميه': 'offline', 'حضوري_في_مقر_المدرسة_الفيتنامية': 'offline',
  'face_to_face_at_the_vietnamese_school': 'offline', 'präsenz_in_der_vietnamesischen_schule': 'offline',
  'وجاهيه_في_مقر_المدرسه_الفلبينيه': 'offline', 'وجاهية_في_مقر_المدرسة_الفلبينية': 'offline',
  'حضوري_في_مقر_المدرسه_الفلبينيه': 'offline', 'حضوري_في_مقر_المدرسة_الفلبينية': 'offline',
  'face_to_face_at_the_filipino_school': 'offline', 'präsenz_in_der_filipinischen_schule': 'offline',
  'اتزحلق_من_جدول_الحصص': 'cancelled', 'اتزحلق_من_الجدول': 'cancelled',
  'was_slid_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_weggerutscht_worden': 'cancelled',
  'اتزحلقت_من_جدول_الحصص': 'cancelled', 'اتزحلقت_من_الجدول': 'cancelled',
  'اتدحرج_من_جدول_الحصص': 'cancelled', 'اتدحرج_من_الجدول': 'cancelled',
  'was_rolled_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_weggerollt_worden': 'cancelled',
  'اتدحرجت_من_جدول_الحصص': 'cancelled', 'اتدحرجت_من_الجدول': 'cancelled',
  'تجمع_وعظي_مجاني_تماما': 'exempted', 'لقاء_وعظي_مجاني_تماما': 'exempted',
  'completely_free_homiletic_assembly': 'exempted', 'wholly_free_homiletic_meeting': 'exempted',
  'completely_free_homiletic_meeting': 'exempted', 'wholly_free_homiletic_assembly': 'exempted',
  'völlig_kostenlose_homiletikversammlung': 'exempted', 'gänzlich_kostenlose_homiletische_begegnung': 'exempted',
  'عوائد_بيع_الروايات_الدراميه': 'income', 'عوائد_بيع_الروايات_الدرامية': 'income',
  'drama_novel_sales_revenue': 'income', 'einnahmen_aus_verkauf_von_dramaromanen': 'income',
  'تكاليف_شراء_الإبر': 'expense', 'تكاليف_شراء_الابر': 'expense',
  'needle_purchase_costs': 'expense', 'ausgaben_für_nadelanschaffung': 'expense',
  'كل_مائه_وثلاثه_عشر_شهر': 'every_113_months', 'كل_مائة_وثلاثة_عشر_شهر': 'every_113_months',
  'كل_مائة_وثلاث_عشر_شهر': 'every_113_months', 'كل_مائه_وتلتاشر_شهر': 'every_113_months',
  'every_one_hundred_thirteen_months': 'every_113_months', 'alle_einhundertdreizehn_monate': 'every_113_months',
  'كل_مائه_واثني_عشر_يوم': 'every_112_days', 'كل_مائة_واثني_عشر_يوم': 'every_112_days',
  'كل_مائة_واثنا_عشر_يوم': 'every_112_days', 'كل_مائه_واتناشر_يوم': 'every_112_days',
  'every_one_hundred_twelve_days': 'every_112_days', 'alle_einhundertzwölf_tage': 'every_112_days',
  'كل_ثمانيه_وأربعين_سنه_وست_شهور': 'every_582_months', 'كل_ثمانية_وأربعين_سنة_وست_شهور': 'every_582_months',
  'كل_ثمانيه_واربعين_سنه_وست_شهور': 'every_582_months', 'every_forty_eight_years_and_six_months': 'every_582_months',
  'alle_achtundvierzig_jahre_und_sechs_monate': 'every_582_months',
};
// R121: قبضت مبلغ الحلقة/المجلس الوعظي كاملا
// re-billed, لسه فلوس الحصة ما اتشعشعتليش/ما اتومضتليش
// خالص owing, دفع اتنين وخمسين تمن الحصة بس partial,
// حضر من لحظة بداية المنتدى/الحلقة الوعظية present,
// ما حضرش المنتدى/الحلقة الوعظية النهاردة خالص absent,
// درس لايف عبر كالتورا online, وجاهية في مقر المدرسة
// اللاوسية/الميانمارية offline, اتنطر/اتقذف من جدول
// الحصص cancelled, حلقة/مجلس وعظي مجاني تماما
// exempt, عوائد بيع الروايات الفانتازية/تكاليف شراء
// الدبابيس finance categories, كل مائة واثني عشر شهر/مائة
// وأحد عشر يوم/سبعة وأربعين سنة وست شهور frequencies.
const R121_TOK: Record<string, string> = {
  'قبضت_مبلغ_الحلقه_الوعظيه_كاملا': 'paid', 'قبضت_مبلغ_الحلقة_الوعظية_كاملا': 'paid',
  'قبضت_مبلغ_المجلس_الوعظي_كاملا': 'paid', 'استلمت_مبلغ_الحلقه_الوعظيه_كاملا': 'paid',
  'استلمت_مبلغ_الحلقة_الوعظية_كاملا': 'paid', 'استلمت_مبلغ_المجلس_الوعظي_كاملا': 'paid',
  'collected_the_homiletic_circle_amount_fully': 'paid', 'collected_the_homiletic_circle_amount_completely': 'paid',
  'collected_the_homiletic_council_amount_fully': 'paid', 'collected_the_homiletic_council_amount_completely': 'paid',
  'received_the_homiletic_circle_amount_fully': 'paid', 'received_the_homiletic_circle_amount_completely': 'paid',
  'received_the_homiletic_council_amount_fully': 'paid', 'received_the_homiletic_council_amount_completely': 'paid',
  'homiletikkreisbeitrag_vollständig_bekommen': 'paid', 'homiletischer_ratsbeitrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتشعشعتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتشعشعتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتومضتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتومضتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتشعشعتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتومضتليش_خالص': 'not_paid',
  'session_money_has_still_not_radiated_for_me_at_all': 'not_paid', 'session_money_has_still_not_flickered_for_me_at_all': 'not_paid',
  'lesson_money_has_still_not_radiated_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_flickered_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_aufgeflimmert_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_aufgeflackert_worden': 'not_paid',
  'دفع_اتنين_وخمسين_تمن_الحصه_بس': 'partial', 'دفع_اتنين_وخمسين_تمن_الحصة_بس': 'partial',
  'paid_a_fifty_second_of_the_lesson_price': 'partial', 'nur_ein_zweiundfünfzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_المنتدي_الوعظي': 'present', 'حضر_من_لحظة_بداية_المنتدى_الوعظي': 'present',
  'حضر_من_لحظه_بدايه_الحلقه_الوعظيه': 'present', 'حضر_من_لحظة_بداية_الحلقة_الوعظية': 'present',
  'حضر_بدايه_المنتدي_الوعظي': 'present', 'حضر_بدايه_الحلقه_الوعظيه': 'present',
  'present_from_the_moment_the_homiletic_forum_started': 'present', 'present_from_the_moment_the_homiletic_circle_started': 'present',
  'ab_dem_moment_des_homiletischen_forumsstarts_anwesend': 'present', 'ab_dem_moment_des_homiletikkreisstarts_anwesend': 'present',
  'ما_حضرش_المنتدي_الوعظي_النهارده_خالص': 'absent', 'ما_حضرش_المنتدى_الوعظي_النهاردة_خالص': 'absent',
  'ما_حضرش_الحلقه_الوعظيه_النهارده_خالص': 'absent', 'ما_حضرش_الحلقة_الوعظية_النهاردة_خالص': 'absent',
  'did_not_attend_the_homiletic_forum_at_all_today': 'absent', 'did_not_attend_the_homiletic_circle_at_all_today': 'absent',
  'war_überhaupt_nicht_bei_dem_heutigen_homiletischen_forum': 'absent', 'war_überhaupt_nicht_bei_dem_heutigen_homiletikkreis': 'absent',
  'درس_لايف_عبر_كالتورا': 'online', 'حصه_لايف_عبر_كالتورا': 'online',
  'حصة_لايف_عبر_كالتورا': 'online', 'درس_مباشر_عبر_كالتورا': 'online',
  'درس_لايف_علي_كالتورا': 'online', 'درس_لايف_على_كالتورا': 'online',
  'live_lesson_via_kaltura': 'online', 'online_lesson_via_kaltura_app': 'online',
  'live_lesson_via_kaltura_app': 'online', 'online_lesson_via_kaltura': 'online',
  'live_stunde_über_kaltura': 'online', 'online_stunde_über_kaltura_app': 'online',
  'live_stunde_über_kaltura_app': 'online', 'online_stunde_über_kaltura': 'online',
  'وجاهيه_في_مقر_المدرسه_اللاوسيه': 'offline', 'وجاهية_في_مقر_المدرسة_اللاوسية': 'offline',
  'حضوري_في_مقر_المدرسه_اللاوسيه': 'offline', 'حضوري_في_مقر_المدرسة_اللاوسية': 'offline',
  'face_to_face_at_the_laotian_school': 'offline', 'präsenz_in_der_laotischen_schule': 'offline',
  'وجاهيه_في_مقر_المدرسه_الميانماريه': 'offline', 'وجاهية_في_مقر_المدرسة_الميانمارية': 'offline',
  'حضوري_في_مقر_المدرسه_الميانماريه': 'offline', 'حضوري_في_مقر_المدرسة_الميانمارية': 'offline',
  'face_to_face_at_the_myanmar_school': 'offline', 'präsenz_in_der_myanmarischen_schule': 'offline',
  'اتنطر_من_جدول_الحصص': 'cancelled', 'اتنطر_من_الجدول': 'cancelled',
  'was_flung_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_weggeschleudert_worden': 'cancelled',
  'اتنطرت_من_جدول_الحصص': 'cancelled', 'اتنطرت_من_الجدول': 'cancelled',
  'اتقذف_من_جدول_الحصص': 'cancelled', 'اتقذف_من_الجدول': 'cancelled',
  'was_hurled_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_weggeworfen_worden': 'cancelled',
  'اتقذفت_من_جدول_الحصص': 'cancelled', 'اتقذفت_من_الجدول': 'cancelled',
  'حلقه_وعظيه_مجانيه_تماما': 'exempted', 'حلقة_وعظية_مجانية_تماما': 'exempted',
  'مجلس_وعظي_مجاني_تماما': 'exempted', 'completely_free_homiletic_circle': 'exempted',
  'wholly_free_homiletic_council': 'exempted', 'completely_free_homiletic_council': 'exempted',
  'wholly_free_homiletic_circle': 'exempted', 'völlig_kostenloser_homiletikkreis': 'exempted',
  'gänzlich_kostenloser_homiletischer_rat': 'exempted', 'عوائد_بيع_الروايات_الفانتازيه': 'income',
  'عوائد_بيع_الروايات_الفانتازية': 'income', 'fantasy_novel_sales_revenue': 'income',
  'einnahmen_aus_verkauf_von_fantasyromanen': 'income', 'تكاليف_شراء_الدبابيس': 'expense',
  'pin_purchase_costs': 'expense', 'ausgaben_für_stecknadelanschaffung': 'expense',
  'كل_مائه_واثني_عشر_شهر': 'every_112_months', 'كل_مائة_واثني_عشر_شهر': 'every_112_months',
  'كل_مائة_واثنا_عشر_شهر': 'every_112_months', 'كل_مائه_واتناشر_شهر': 'every_112_months',
  'every_one_hundred_twelve_months': 'every_112_months', 'alle_einhundertzwölf_monate': 'every_112_months',
  'كل_مائه_وأحد_عشر_يوم': 'every_111_days', 'كل_مائة_وأحد_عشر_يوم': 'every_111_days',
  'كل_مائة_واحد_عشر_يوم': 'every_111_days', 'كل_مائه_وحداشر_يوم': 'every_111_days',
  'every_one_hundred_eleven_days': 'every_111_days', 'alle_einhundertelf_tage': 'every_111_days',
  'كل_سبعه_وأربعين_سنه_وست_شهور': 'every_570_months', 'كل_سبعة_وأربعين_سنة_وست_شهور': 'every_570_months',
  'كل_سبعه_واربعين_سنه_وست_شهور': 'every_570_months', 'every_forty_seven_years_and_six_months': 'every_570_months',
  'alle_siebenundvierzig_jahre_und_sechs_monate': 'every_570_months',
};
// R120: قبضت مبلغ الملتقى/المنتدى الوعظي كاملا
// re-billed, لسه فلوس الحصة ما اتلألأتليش/ما اتبرقتليش
// خالص owing, دفع واحد وخمسين تمن الحصة بس partial,
// حضر من لحظة بداية المؤتمر/الملتقى الوعظي present,
// ما حضرش المؤتمر/الملتقى الوعظي النهاردة خالص absent,
// درس لايف عبر برايت كوف online, وجاهية في مقر المدرسة
// البروناوية/الكمبودية offline, اتشفط/اتنفض من جدول
// الحصص cancelled, ملتقى/منتدى وعظي مجاني تماما
// exempt, عوائد بيع الروايات الرومانسية/تكاليف شراء
// المقصات finance categories, كل مائة وأحد عشر شهر/مائة
// وعشرة يوم/ستة وأربعين سنة وست شهور frequencies.
const R120_TOK: Record<string, string> = {
  'قبضت_مبلغ_الملتقى_الوعظي_كاملا': 'paid', 'قبضت_مبلغ_الملتقي_الوعظي_كاملا': 'paid',
  'قبضت_مبلغ_المنتدى_الوعظي_كاملا': 'paid', 'قبضت_مبلغ_المنتدي_الوعظي_كاملا': 'paid',
  'استلمت_مبلغ_الملتقى_الوعظي_كاملا': 'paid', 'استلمت_مبلغ_الملتقي_الوعظي_كاملا': 'paid',
  'استلمت_مبلغ_المنتدى_الوعظي_كاملا': 'paid', 'استلمت_مبلغ_المنتدي_الوعظي_كاملا': 'paid',
  'collected_the_homiletic_gathering_amount_fully': 'paid', 'collected_the_homiletic_gathering_amount_completely': 'paid',
  'collected_the_homiletic_forum_amount_fully': 'paid', 'collected_the_homiletic_forum_amount_completely': 'paid',
  'received_the_homiletic_gathering_amount_fully': 'paid', 'received_the_homiletic_gathering_amount_completely': 'paid',
  'received_the_homiletic_forum_amount_fully': 'paid', 'received_the_homiletic_forum_amount_completely': 'paid',
  'homiletiktreffenbeitrag_vollständig_bekommen': 'paid', 'homiletischer_forumsbeitrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتلألأتليش_خالص': 'not_paid', 'لسه_فلوس_الحصه_ما_اتلالاتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتبرقتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتلألأتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصة_ما_اتلالاتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتبرقتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتلألأتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتلالاتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتبرقتليش_خالص': 'not_paid', 'session_money_has_still_not_glittered_for_me_at_all': 'not_paid',
  'session_money_has_still_not_flashed_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_glittered_for_me_at_all': 'not_paid',
  'lesson_money_has_still_not_flashed_for_me_at_all': 'not_paid', 'sitzungsgeld_ist_bei_mir_noch_gar_nicht_aufgeglitzert_worden': 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_aufgefunkelt_worden': 'not_paid', 'دفع_واحد_وخمسين_تمن_الحصه_بس': 'partial',
  'دفع_واحد_وخمسين_تمن_الحصة_بس': 'partial', 'paid_a_fifty_first_of_the_lesson_price': 'partial',
  'nur_ein_einundfünfzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_من_لحظه_بدايه_المؤتمر_الوعظي': 'present',
  'حضر_من_لحظة_بداية_المؤتمر_الوعظي': 'present', 'حضر_من_لحظه_بدايه_الملتقي_الوعظي': 'present',
  'حضر_من_لحظة_بداية_الملتقى_الوعظي': 'present', 'حضر_بدايه_الندوه_الوعظيه': 'present',
  'حضر_بداية_الندوة_الوعظية': 'present', 'حضر_بدايه_المؤتمر_الوعظي': 'present',
  'حضر_بدايه_الملتقي_الوعظي': 'present', 'present_from_the_moment_the_homiletic_conference_started': 'present',
  'present_from_the_moment_the_homiletic_gathering_started': 'present', 'ab_dem_moment_des_homiletischen_konferenzstarts_anwesend': 'present',
  'ab_dem_moment_des_homiletiktreffenstarts_anwesend': 'present', 'ما_حضرش_المؤتمر_الوعظي_النهارده_خالص': 'absent',
  'ما_حضرش_المؤتمر_الوعظي_النهاردة_خالص': 'absent', 'ما_حضرش_الملتقي_الوعظي_النهارده_خالص': 'absent',
  'ما_حضرش_الملتقى_الوعظي_النهاردة_خالص': 'absent', 'did_not_attend_the_homiletic_conference_at_all_today': 'absent',
  'did_not_attend_the_homiletic_gathering_at_all_today': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_homiletischen_konferenz': 'absent',
  'war_überhaupt_nicht_bei_dem_heutigen_homiletiktreffen': 'absent', 'درس_لايف_عبر_برايت_كوف': 'online',
  'حصه_لايف_عبر_برايت_كوف': 'online', 'حصة_لايف_عبر_برايت_كوف': 'online',
  'درس_مباشر_عبر_برايت_كوف': 'online', 'درس_لايف_علي_برايت_كوف': 'online',
  'درس_لايف_على_برايت_كوف': 'online', 'live_lesson_via_brightcove': 'online',
  'online_lesson_via_brightcove_app': 'online', 'live_lesson_via_brightcove_app': 'online',
  'online_lesson_via_brightcove': 'online', 'live_stunde_über_brightcove': 'online',
  'online_stunde_über_brightcove_app': 'online', 'live_stunde_über_brightcove_app': 'online',
  'online_stunde_über_brightcove': 'online', 'وجاهيه_في_مقر_المدرسه_البروناويه': 'offline',
  'وجاهية_في_مقر_المدرسة_البروناوية': 'offline', 'حضوري_في_مقر_المدرسه_البروناويه': 'offline',
  'حضوري_في_مقر_المدرسة_البروناوية': 'offline', 'face_to_face_at_the_bruneian_school': 'offline',
  'präsenz_in_der_bruneiischen_schule': 'offline', 'وجاهيه_في_مقر_المدرسه_الكمبوديه': 'offline',
  'وجاهية_في_مقر_المدرسة_الكمبودية': 'offline', 'حضوري_في_مقر_المدرسه_الكمبوديه': 'offline',
  'حضوري_في_مقر_المدرسة_الكمبودية': 'offline', 'face_to_face_at_the_cambodian_school': 'offline',
  'präsenz_in_der_kambodschanischen_schule': 'offline', 'اتشفط_من_جدول_الحصص': 'cancelled',
  'اتشفط_من_الجدول': 'cancelled', 'was_vacuumed_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_abgesaugt_worden': 'cancelled', 'اتشفطت_من_جدول_الحصص': 'cancelled',
  'اتشفطت_من_الجدول': 'cancelled', 'اتنفض_من_جدول_الحصص': 'cancelled',
  'اتنفض_من_الجدول': 'cancelled', 'was_shaken_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_abgeschüttelt_worden': 'cancelled', 'اتنفضت_من_جدول_الحصص': 'cancelled',
  'اتنفضت_من_الجدول': 'cancelled', 'ملتقي_وعظي_مجاني_تماما': 'exempted',
  'ملتقى_وعظي_مجاني_تماما': 'exempted', 'منتدي_وعظي_مجاني_تماما': 'exempted',
  'منتدى_وعظي_مجاني_تماما': 'exempted', 'completely_free_homiletic_gathering': 'exempted',
  'wholly_free_homiletic_forum': 'exempted', 'completely_free_homiletic_forum': 'exempted',
  'wholly_free_homiletic_gathering': 'exempted', 'völlig_kostenloses_homiletiktreffen': 'exempted',
  'gänzlich_kostenloses_homiletisches_forum': 'exempted', 'عوائد_بيع_الروايات_الرومانسيه': 'income',
  'عوائد_بيع_الروايات_الرومانسية': 'income', 'romance_novel_sales_revenue': 'income',
  'einnahmen_aus_verkauf_von_liebesromanen': 'income', 'تكاليف_شراء_المقصات': 'expense',
  'scissors_purchase_costs': 'expense', 'ausgaben_für_scherenanschaffung': 'expense',
  'كل_مائه_وأحد_عشر_شهر': 'every_111_months', 'كل_مائة_وأحد_عشر_شهر': 'every_111_months',
  'كل_مائة_واحد_عشر_شهر': 'every_111_months', 'كل_مائه_وحداشر_شهر': 'every_111_months',
  'every_one_hundred_eleven_months': 'every_111_months', 'alle_einhundertelf_monate': 'every_111_months',
  'كل_مائه_وعشره_يوم': 'every_110_days', 'كل_مائة_وعشرة_يوم': 'every_110_days',
  'every_one_hundred_ten_days': 'every_110_days', 'alle_einhundertzehn_tage': 'every_110_days',
  'كل_سته_وأربعين_سنه_وست_شهور': 'every_558_months', 'كل_ستة_وأربعين_سنة_وست_شهور': 'every_558_months',
  'كل_سته_واربعين_سنه_وست_شهور': 'every_558_months', 'every_forty_six_years_and_six_months': 'every_558_months',
  'alle_sechsundvierzig_jahre_und_sechs_monate': 'every_558_months',
};
// R119: قبضت مبلغ الندوة/المؤتمر الوعظي كاملا
// re-billed, لسه فلوس الحصة ما اتوهجتليش/ما اتألقتليش
// خالص owing, دفع خمسين تمن الحصة بس partial,
// حضر من لحظة بداية الخطبة/الندوة الوعظية present,
// ما حضرش الخطبة/الندوة الوعظية النهاردة خالص absent,
// درس لايف عبر داكاست online, وجاهية في مقر المدرسة
// البوتانية/المالديفية offline, اتكنس/اتجرف من جدول
// الحصص cancelled, ندوة وعظية/مؤتمر وعظي مجاني تماما
// exempt, عوائد بيع الروايات التاريخية/تكاليف شراء
// المشابك finance categories, كل مائة وعشرة شهر/مائة
// وتسعة يوم/خمسة وأربعين سنة وست شهور frequencies.
const R119_TOK: Record<string, string> = {
  'قبضت_مبلغ_الندوه_الوعظيه_كاملا': 'paid', 'قبضت_مبلغ_الندوة_الوعظية_كاملا': 'paid',
  'استلمت_مبلغ_الندوه_الوعظيه_كاملا': 'paid', 'استلمت_مبلغ_الندوة_الوعظية_كاملا': 'paid',
  'قبضت_مبلغ_المؤتمر_الوعظي_كاملا': 'paid', 'استلمت_مبلغ_المؤتمر_الوعظي_كاملا': 'paid',
  'collected_the_homiletic_symposium_amount_fully': 'paid', 'received_the_homiletic_symposium_amount_completely': 'paid',
  'collected_the_homiletic_conference_amount_fully': 'paid', 'received_the_homiletic_conference_amount_completely': 'paid',
  'collected_the_homiletic_symposium_amount_completely': 'paid', 'received_the_homiletic_symposium_amount_fully': 'paid',
  'collected_the_homiletic_conference_amount_completely': 'paid', 'received_the_homiletic_conference_amount_fully': 'paid',
  'homiletiksymposiumsbeitrag_vollständig_bekommen': 'paid', 'homiletischer_konferenzbeitrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتوهجتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتوهجتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتوهجتليش_خالص': 'not_paid', 'لسه_فلوس_الحصه_ما_اتألقتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصة_ما_اتألقتليش_خالص': 'not_paid', 'لسه_فلوس_الحصه_ما_اتالقتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتألقتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتالقتليش_خالص': 'not_paid',
  'session_money_has_still_not_glowed_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_sparkled_for_me_at_all': 'not_paid',
  'session_money_has_still_not_sparkled_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_glowed_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_aufgeleuchtet_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_aufgeblitzt_worden': 'not_paid',
  'دفع_خمسين_تمن_الحصه_بس': 'partial', 'دفع_خمسين_تمن_الحصة_بس': 'partial',
  'paid_a_fiftieth_of_the_lesson_price': 'partial', 'nur_ein_fünfzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_الخطبه_الوعظيه': 'present', 'حضر_من_لحظة_بداية_الخطبة_الوعظية': 'present',
  'حضر_من_لحظه_بدايه_الندوه_الوعظيه': 'present', 'حضر_من_لحظة_بداية_الندوة_الوعظية': 'present',
  'present_from_the_moment_the_homiletic_sermon_started': 'present', 'present_from_the_moment_the_homiletic_symposium_started': 'present',
  'ab_dem_moment_des_homiletikpredigtstarts_anwesend': 'present', 'ab_dem_moment_des_homiletischen_symposiumsstarts_anwesend': 'present',
  'ما_حضرش_الخطبه_الوعظيه_النهارده_خالص': 'absent', 'ما_حضرش_الخطبة_الوعظية_النهاردة_خالص': 'absent',
  'ما_حضرش_الندوه_الوعظيه_النهارده_خالص': 'absent', 'ما_حضرش_الندوة_الوعظية_النهاردة_خالص': 'absent',
  'did_not_attend_the_homiletic_sermon_at_all_today': 'absent', 'did_not_attend_the_homiletic_symposium_at_all_today': 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_homiletikpredigt': 'absent', 'war_überhaupt_nicht_bei_dem_heutigen_homiletischen_symposium': 'absent',
  'درس_لايف_عبر_داكاست': 'online', 'حصه_لايف_عبر_داكاست': 'online',
  'حصة_لايف_عبر_داكاست': 'online', 'درس_مباشر_عبر_داكاست': 'online',
  'درس_لايف_علي_داكاست': 'online', 'درس_لايف_على_داكاست': 'online',
  'live_lesson_via_dacast': 'online', 'online_lesson_via_dacast_app': 'online',
  'live_lesson_via_dacast_app': 'online', 'online_lesson_via_dacast': 'online',
  'live_stunde_über_dacast': 'online', 'online_stunde_über_dacast_app': 'online',
  'live_stunde_über_dacast_app': 'online', 'online_stunde_über_dacast': 'online',
  'وجاهيه_في_مقر_المدرسه_البوتانيه': 'offline', 'وجاهية_في_مقر_المدرسة_البوتانية': 'offline',
  'حضوري_في_مقر_المدرسه_البوتانيه': 'offline', 'حضوري_في_مقر_المدرسة_البوتانية': 'offline',
  'face_to_face_at_the_bhutanese_school': 'offline', 'präsenz_in_der_bhutanischen_schule': 'offline',
  'وجاهيه_في_مقر_المدرسه_المالديفيه': 'offline', 'وجاهية_في_مقر_المدرسة_المالديفية': 'offline',
  'حضوري_في_مقر_المدرسه_المالديفيه': 'offline', 'حضوري_في_مقر_المدرسة_المالديفية': 'offline',
  'face_to_face_at_the_maldivian_school': 'offline', 'präsenz_in_der_maledivischen_schule': 'offline',
  'اتكنس_من_جدول_الحصص': 'cancelled', 'اتكنس_من_الجدول': 'cancelled',
  'was_swept_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_weggefegt_worden': 'cancelled',
  'اتجرف_من_جدول_الحصص': 'cancelled', 'اتجرف_من_الجدول': 'cancelled',
  'was_washed_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_weggespült_worden': 'cancelled',
  'اتكنست_من_جدول_الحصص': 'cancelled', 'اتكنست_من_الجدول': 'cancelled',
  'اتجرفت_من_جدول_الحصص': 'cancelled', 'اتجرفت_من_الجدول': 'cancelled',
  'ندوه_وعظيه_مجانيه_تماما': 'exempted', 'ندوة_وعظية_مجانية_تماما': 'exempted',
  'مؤتمر_وعظي_مجاني_تماما': 'exempted', 'completely_free_homiletic_symposium': 'exempted',
  'wholly_free_homiletic_conference': 'exempted', 'completely_free_homiletic_conference': 'exempted',
  'wholly_free_homiletic_symposium': 'exempted', 'völlig_kostenlose_homiletiktagung': 'exempted',
  'gänzlich_kostenloser_homiletischer_kongress': 'exempted', 'عوائد_بيع_الروايات_التاريخيه': 'income',
  'عوائد_بيع_الروايات_التاريخية': 'income', 'historical_novel_sales_revenue': 'income',
  'einnahmen_aus_verkauf_von_historischen_romanen': 'income', 'تكاليف_شراء_المشابك': 'expense',
  'paperclip_purchase_costs': 'expense', 'ausgaben_für_klammeranschaffung': 'expense',
  'كل_مائه_وعشره_شهر': 'every_110_months', 'كل_مائة_وعشرة_شهر': 'every_110_months',
  'every_one_hundred_ten_months': 'every_110_months', 'alle_einhundertzehn_monate': 'every_110_months',
  'كل_مائه_وتسعه_يوم': 'every_109_days', 'كل_مائة_وتسعة_يوم': 'every_109_days',
  'every_one_hundred_nine_days': 'every_109_days', 'alle_einhundertneun_tage': 'every_109_days',
  'كل_خمسه_وأربعين_سنه_وست_شهور': 'every_546_months', 'كل_خمسة_وأربعين_سنة_وست_شهور': 'every_546_months',
  'كل_خمسه_واربعين_سنه_وست_شهور': 'every_546_months', 'every_forty_five_years_and_six_months': 'every_546_months',
  'alle_fünfundvierzig_jahre_und_sechs_monate': 'every_546_months',
};
// R118: قبضت مبلغ الخطبة/الكلمة الوعظية كاملا
// re-billed, لسه فلوس الحصة ما اتنورتليش/ما اتضوتليش
// خالص owing, دفع تسعة وأربعين تمن الحصة بس partial,
// حضر من لحظة بداية الدرس الوعظي/المحاضرة الوعظية
// present, ما حضرش الدرس الوعظي/المحاضرة الوعظية
// النهاردة خالص absent, درس لايف عبر مير كات online,
// وجاهية في مقر المدرسة النبالية/السريلانكية offline,
// اتمحى/اتطير من جدول الحصص cancelled, خطبة/كلمة
// وعظية مجانية تماما exempt (درس وعظي مجاني تماما
// already read — neighbour), عوائد بيع الروايات
// البوليسية/تكاليف شراء الشرائط finance categories,
// كل مائة وتسعة شهر/مائة وثمانية يوم/أربعة وأربعين
// سنة وست شهور frequencies.
const R118_TOK: Record<string, string> = {
  'قبضت_مبلغ_الخطبه_الوعظيه_كاملا': 'paid', 'قبضت_مبلغ_الخطبة_الوعظية_كاملا': 'paid',
  'استلمت_مبلغ_الخطبه_الوعظيه_كاملا': 'paid', 'استلمت_مبلغ_الخطبة_الوعظية_كاملا': 'paid',
  'قبضت_مبلغ_الكلمه_الوعظيه_كاملا': 'paid', 'قبضت_مبلغ_الكلمة_الوعظية_كاملا': 'paid',
  'استلمت_مبلغ_الكلمه_الوعظيه_كاملا': 'paid', 'استلمت_مبلغ_الكلمة_الوعظية_كاملا': 'paid',
  'collected_the_homiletic_sermon_amount_fully': 'paid', 'received_the_homiletic_sermon_amount_completely': 'paid',
  'collected_the_homiletic_address_amount_fully': 'paid', 'received_the_homiletic_address_amount_completely': 'paid',
  'collected_the_homiletic_sermon_amount_completely': 'paid', 'received_the_homiletic_sermon_amount_fully': 'paid',
  'collected_the_homiletic_address_amount_completely': 'paid', 'received_the_homiletic_address_amount_fully': 'paid',
  'homiletikpredigtbeitrag_vollständig_bekommen': 'paid', 'homiletischer_ansprachenbeitrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتنورتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتنورتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتنورتليش_خالص': 'not_paid', 'لسه_فلوس_الحصه_ما_اتضوتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصة_ما_اتضوتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتضوتليش_خالص': 'not_paid',
  'session_money_has_still_not_been_lit_up_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_been_illuminated_for_me_at_all': 'not_paid',
  'session_money_has_still_not_been_illuminated_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_been_lit_up_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_erhellt_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_beleuchtet_worden': 'not_paid',
  'دفع_تسعه_وأربعين_تمن_الحصه_بس': 'partial', 'دفع_تسعة_وأربعين_تمن_الحصة_بس': 'partial',
  'دفع_تسعه_واربعين_تمن_الحصه_بس': 'partial', 'paid_a_forty_ninth_of_the_lesson_price': 'partial',
  'nur_ein_neunundvierzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_من_لحظه_بدايه_الدرس_الوعظي': 'present',
  'حضر_من_لحظة_بداية_الدرس_الوعظي': 'present', 'حضر_من_لحظه_بدايه_المحاضره_الوعظيه': 'present',
  'حضر_من_لحظة_بداية_المحاضرة_الوعظية': 'present', 'present_from_the_moment_the_homiletic_lesson_started': 'present',
  'present_from_the_moment_the_homiletic_lecture_started': 'present', 'ab_dem_moment_des_homiletikstundenstarts_anwesend': 'present',
  'ab_dem_moment_des_homiletischen_vorlesungsstarts_anwesend': 'present', 'ما_حضرش_الدرس_الوعظي_النهارده_خالص': 'absent',
  'ما_حضرش_الدرس_الوعظي_النهاردة_خالص': 'absent', 'ما_حضرش_المحاضره_الوعظيه_النهارده_خالص': 'absent',
  'ما_حضرش_المحاضرة_الوعظية_النهاردة_خالص': 'absent', 'did_not_attend_the_homiletic_lesson_at_all_today': 'absent',
  'did_not_attend_the_homiletic_lecture_at_all_today': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_homiletikstunde': 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_homiletischen_vorlesung': 'absent', 'درس_لايف_عبر_مير_كات': 'online',
  'حصه_لايف_عبر_مير_كات': 'online', 'حصة_لايف_عبر_مير_كات': 'online',
  'درس_مباشر_عبر_مير_كات': 'online', 'درس_لايف_علي_مير_كات': 'online',
  'درس_لايف_على_مير_كات': 'online', 'live_lesson_via_meerkat': 'online',
  'online_lesson_via_meerkat_app': 'online', 'live_lesson_via_meerkat_app': 'online',
  'online_lesson_via_meerkat': 'online', 'live_stunde_über_meerkat': 'online',
  'online_stunde_über_meerkat_app': 'online', 'live_stunde_über_meerkat_app': 'online',
  'online_stunde_über_meerkat': 'online', 'وجاهيه_في_مقر_المدرسه_النباليه': 'offline',
  'وجاهية_في_مقر_المدرسة_النبالية': 'offline', 'حضوري_في_مقر_المدرسه_النباليه': 'offline',
  'حضوري_في_مقر_المدرسة_النبالية': 'offline', 'face_to_face_at_the_nepalese_school': 'offline',
  'präsenz_in_der_nepalesischen_schule': 'offline', 'وجاهيه_في_مقر_المدرسه_السريلانكيه': 'offline',
  'وجاهية_في_مقر_المدرسة_السريلانكية': 'offline', 'حضوري_في_مقر_المدرسه_السريلانكيه': 'offline',
  'حضوري_في_مقر_المدرسة_السريلانكية': 'offline', 'face_to_face_at_the_sri_lankan_school': 'offline',
  'präsenz_in_der_sri_lankischen_schule': 'offline', 'اتمحي_من_جدول_الحصص': 'cancelled',
  'اتمحى_من_جدول_الحصص': 'cancelled', 'اتمحي_من_الجدول': 'cancelled',
  'was_erased_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_ausradiert_worden': 'cancelled',
  'اتطير_من_جدول_الحصص': 'cancelled', 'اتطير_من_الجدول': 'cancelled',
  'was_blown_off_the_schedule': 'cancelled', 'aus_dem_stundenplan_weggeblasen_worden': 'cancelled',
  'اتمحت_من_جدول_الحصص': 'cancelled', 'اتمحت_من_الجدول': 'cancelled',
  'اتطيرت_من_جدول_الحصص': 'cancelled', 'اتطيرت_من_الجدول': 'cancelled',
  'خطبه_وعظيه_مجانيه_تماما': 'exempted', 'خطبة_وعظية_مجانية_تماما': 'exempted',
  'كلمه_وعظيه_مجانيه_تماما': 'exempted', 'كلمة_وعظية_مجانية_تماما': 'exempted',
  'completely_free_homiletic_sermon': 'exempted', 'wholly_free_homiletic_address': 'exempted',
  'completely_free_homiletic_address': 'exempted', 'wholly_free_homiletic_sermon': 'exempted',
  'völlig_kostenlose_homiletikpredigt': 'exempted', 'gänzlich_kostenlose_homiletische_ansprache': 'exempted',
  'عوائد_بيع_الروايات_البوليسيه': 'income', 'عوائد_بيع_الروايات_البوليسية': 'income',
  'detective_novel_sales_revenue': 'income', 'einnahmen_aus_verkauf_von_kriminalromanen': 'income',
  'تكاليف_شراء_الشرائط': 'expense', 'ribbon_purchase_costs': 'expense',
  'ausgaben_für_bandanschaffung': 'expense', 'كل_مائه_وتسعه_شهر': 'every_109_months',
  'كل_مائة_وتسعة_شهر': 'every_109_months', 'كل_مائه_وتسعة_شهر': 'every_109_months',
  'كل_مائة_وتسعه_شهر': 'every_109_months', 'every_one_hundred_nine_months': 'every_109_months',
  'alle_einhundertneun_monate': 'every_109_months', 'كل_مائه_وثمانيه_يوم': 'every_108_days',
  'كل_مائة_وثمانية_يوم': 'every_108_days', 'كل_مائه_وثمانية_يوم': 'every_108_days',
  'كل_مائة_وثمانيه_يوم': 'every_108_days', 'every_one_hundred_eight_days': 'every_108_days',
  'alle_einhundertacht_tage': 'every_108_days', 'كل_أربعه_وأربعين_سنه_وست_شهور': 'every_534_months',
  'كل_أربعة_وأربعين_سنة_وست_شهور': 'every_534_months', 'كل_اربعه_واربعين_سنه_وست_شهور': 'every_534_months',
  'كل_أربعه_واربعين_سنه_وست_شهور': 'every_534_months',
  'every_forty_four_years_and_six_months': 'every_534_months', 'alle_vierundvierzig_jahre_und_sechs_monate': 'every_534_months',
};
// R117: قبضت مبلغ الدرس الوعظي/المحاضرة الوعظية كاملا
// re-billed, لسه فلوس الحصة ما اتجلتليش/ما اتصفتليش
// خالص owing, دفع تمانية وأربعين تمن الحصة بس partial,
// حضر من لحظة بداية الكلمة/الموعظة التدريبية present,
// ما حضرش الكلمة/الموعظة التدريبية النهاردة خالص absent,
// درس لايف عبر رستريم online, وجاهية في مقر المدرسة
// المنغولية/التبتية offline, اتقتلع/اتنتش من جدول
// الحصص cancelled, موعظة/درس وعظي/محاضرة وعظية مجانية
// تماما exempt, عوائد بيع الروايات المصورة/تكاليف شراء
// الخيوط finance categories, كل مائة وثمانية شهر/مائة
// وسبعة يوم/تلاتة وأربعين سنة وست شهور frequencies.
const R117_TOK: Record<string, string> = {
  'قبضت_مبلغ_الدرس_الوعظي_كاملا': 'paid', 'استلمت_مبلغ_الدرس_الوعظي_كاملا': 'paid',
  'قبضت_مبلغ_المحاضره_الوعظيه_كاملا': 'paid', 'قبضت_مبلغ_المحاضرة_الوعظية_كاملا': 'paid',
  'استلمت_مبلغ_المحاضره_الوعظيه_كاملا': 'paid', 'استلمت_مبلغ_المحاضرة_الوعظية_كاملا': 'paid',
  'collected_the_homiletic_lesson_amount_fully': 'paid', 'received_the_homiletic_lesson_amount_completely': 'paid',
  'collected_the_homiletic_lecture_amount_fully': 'paid', 'received_the_homiletic_lecture_amount_completely': 'paid',
  'collected_the_homiletic_lesson_amount_completely': 'paid', 'received_the_homiletic_lesson_amount_fully': 'paid',
  'collected_the_homiletic_lecture_amount_completely': 'paid', 'received_the_homiletic_lecture_amount_fully': 'paid',
  'homiletikstundenbeitrag_vollständig_bekommen': 'paid', 'homiletischer_vorlesungsbeitrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتجلتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتجلتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتجلتليش_خالص': 'not_paid', 'لسه_فلوس_الحصه_ما_اتصفتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصة_ما_اتصفتليش_خالص': 'not_paid', 'لسه_فلوس_الدرس_ما_اتصفتليش_خالص': 'not_paid',
  'session_money_has_still_not_been_burnished_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_been_clarified_for_me_at_all': 'not_paid',
  'session_money_has_still_not_been_clarified_for_me_at_all': 'not_paid', 'lesson_money_has_still_not_been_burnished_for_me_at_all': 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_blank_poliert_worden': 'not_paid', 'stundengeld_ist_bei_mir_noch_gar_nicht_geklärt_worden': 'not_paid',
  'دفع_تمانيه_وأربعين_تمن_الحصه_بس': 'partial', 'دفع_تمانية_وأربعين_تمن_الحصة_بس': 'partial',
  'دفع_تمانيه_واربعين_تمن_الحصه_بس': 'partial', 'paid_a_forty_eighth_of_the_lesson_price': 'partial',
  'nur_ein_achtundvierzigstel_des_stundenpreises_bezahlt': 'partial', 'حضر_من_لحظه_بدايه_الكلمه_التدريبيه': 'present',
  'حضر_من_لحظة_بداية_الكلمة_التدريبية': 'present', 'حضر_من_لحظه_بدايه_الموعظه_التدريبيه': 'present',
  'حضر_من_لحظة_بداية_الموعظة_التدريبية': 'present', 'present_from_the_moment_the_training_address_started': 'present',
  'present_from_the_moment_the_training_exhortation_started': 'present', 'ab_dem_moment_des_trainingsansprachenstarts_anwesend': 'present',
  'ab_dem_moment_des_trainingsermahnungsstarts_anwesend': 'present', 'ما_حضرش_الكلمه_التدريبيه_النهارده_خالص': 'absent',
  'ما_حضرش_الكلمة_التدريبية_النهاردة_خالص': 'absent', 'ما_حضرش_الموعظه_التدريبيه_النهارده_خالص': 'absent',
  'ما_حضرش_الموعظة_التدريبية_النهاردة_خالص': 'absent', 'did_not_attend_the_training_address_at_all_today': 'absent',
  'did_not_attend_the_training_exhortation_at_all_today': 'absent', 'war_überhaupt_nicht_bei_der_heutigen_trainingsansprache': 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_trainingsermahnung': 'absent', 'درس_لايف_عبر_رستريم': 'online',
  'حصه_لايف_عبر_رستريم': 'online', 'حصة_لايف_عبر_رستريم': 'online',
  'درس_مباشر_عبر_رستريم': 'online', 'درس_لايف_علي_رستريم': 'online',
  'درس_لايف_على_رستريم': 'online', 'live_lesson_via_restream': 'online',
  'online_lesson_via_restream_app': 'online', 'live_lesson_via_restream_app': 'online',
  'online_lesson_via_restream': 'online', 'live_stunde_über_restream': 'online',
  'online_stunde_über_restream_app': 'online', 'live_stunde_über_restream_app': 'online',
  'online_stunde_über_restream': 'online', 'وجاهيه_في_مقر_المدرسه_المنغوليه': 'offline',
  'وجاهية_في_مقر_المدرسة_المنغولية': 'offline', 'حضوري_في_مقر_المدرسه_المنغوليه': 'offline',
  'حضوري_في_مقر_المدرسة_المنغولية': 'offline', 'face_to_face_at_the_mongolian_school': 'offline',
  'präsenz_in_der_mongolischen_schule': 'offline', 'وجاهيه_في_مقر_المدرسه_التبتيه': 'offline',
  'وجاهية_في_مقر_المدرسة_التبتية': 'offline', 'حضوري_في_مقر_المدرسه_التبتيه': 'offline',
  'حضوري_في_مقر_المدرسة_التبتية': 'offline', 'face_to_face_at_the_tibetan_school': 'offline',
  'präsenz_in_der_tibetischen_schule': 'offline', 'اتقتلع_من_جدول_الحصص': 'cancelled',
  'اتقتلع_من_الجدول': 'cancelled', 'was_uprooted_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_entwurzelt_worden': 'cancelled', 'اتنتش_من_جدول_الحصص': 'cancelled',
  'اتنتش_من_الجدول': 'cancelled', 'was_snatched_off_the_schedule': 'cancelled',
  'aus_dem_stundenplan_weggerissen_worden': 'cancelled', 'اتقتلعت_من_جدول_الحصص': 'cancelled',
  'اتقتلعت_من_الجدول': 'cancelled', 'اتنتشت_من_جدول_الحصص': 'cancelled',
  'اتنتشت_من_الجدول': 'cancelled', 'موعظه_مجانيه_تماما': 'exempted',
  'موعظة_مجانية_تماما': 'exempted', 'درس_وعظي_مجاني_تماما': 'exempted',
  'محاضره_وعظيه_مجانيه_تماما': 'exempted', 'محاضرة_وعظية_مجانية_تماما': 'exempted',
  'completely_free_homiletic_lesson': 'exempted', 'wholly_free_homiletic_lecture': 'exempted',
  'completely_free_homiletic_lecture': 'exempted', 'wholly_free_homiletic_lesson': 'exempted',
  'völlig_kostenlose_homiletikstunde': 'exempted', 'gänzlich_kostenlose_homiletische_vorlesung': 'exempted',
  'عوائد_بيع_الروايات_المصوره': 'income', 'عوائد_بيع_الروايات_المصورة': 'income',
  'graphic_novel_sales_revenue': 'income', 'einnahmen_aus_verkauf_von_bildromanen': 'income',
  'تكاليف_شراء_الخيوط': 'expense', 'thread_purchase_costs': 'expense',
  'ausgaben_für_fadenanschaffung': 'expense', 'كل_مائه_وثمانيه_شهر': 'every_108_months',
  'كل_مائة_وثمانية_شهر': 'every_108_months', 'كل_مائه_وثمانية_شهر': 'every_108_months',
  'كل_مائة_وثمانيه_شهر': 'every_108_months', 'every_one_hundred_eight_months': 'every_108_months',
  'alle_einhundertacht_monate': 'every_108_months', 'كل_مائه_وسبعه_يوم': 'every_107_days',
  'كل_مائة_وسبعة_يوم': 'every_107_days', 'كل_مائه_وسبعة_يوم': 'every_107_days',
  'كل_مائة_وسبعه_يوم': 'every_107_days', 'every_one_hundred_seven_days': 'every_107_days',
  'alle_einhundertsieben_tage': 'every_107_days', 'كل_تلاته_وأربعين_سنه_وست_شهور': 'every_522_months',
  'كل_تلاتة_وأربعين_سنة_وست_شهور': 'every_522_months', 'كل_تلاته_واربعين_سنه_وست_شهور': 'every_522_months',
  'كل_ثلاثه_وأربعين_سنه_وست_شهور': 'every_522_months', 'كل_ثلاثة_وأربعين_سنة_وست_شهور': 'every_522_months',
  'every_forty_three_years_and_six_months': 'every_522_months', 'alle_dreiundvierzig_jahre_und_sechs_monate': 'every_522_months',
};
// R116: قبضت مبلغ الكلمة/الموعظة التدريبية كاملا
// re-billed (Trainingspredigtbeitrag already read —
// swapped), لسه فلوس الحصة ما اتصقلتليش/ما اتلمعتليش
// خالص owing, دفع سبعة وأربعين تمن الحصة بس partial,
// حضر من لحظة بداية الخطبة التدريبية present, ما حضرش
// الخطبة التدريبية النهاردة خالص absent, درس لايف عبر
// ستريم يارد online, وجاهية في مقر المدرسة القرغيزية/
// التركمانية offline, اتنزع/اتخلع من جدول الحصص
// cancelled, كلمة/موعظة تدريبية مجانية تماما exempt,
// عوائد بيع القصص الصوتية/تكاليف شراء الأزرار finance
// categories, كل مائة وسبعة شهر/مائة وستة يوم/اتنين
// وأربعين سنة وست شهور frequencies.
const R116_TOK: Record<string, string> = {
  'قبضت_مبلغ_الكلمه_التدريبيه_كاملا': 'paid', 'قبضت_مبلغ_الكلمة_التدريبية_كاملا': 'paid',
  'استلمت_مبلغ_الكلمه_التدريبيه_كاملا': 'paid', 'استلمت_مبلغ_الكلمة_التدريبية_كاملا': 'paid',
  'قبضت_مبلغ_الموعظه_التدريبيه_كاملا': 'paid', 'قبضت_مبلغ_الموعظة_التدريبية_كاملا': 'paid',
  'استلمت_مبلغ_الموعظه_التدريبيه_كاملا': 'paid', 'استلمت_مبلغ_الموعظة_التدريبية_كاملا': 'paid',
  collected_the_training_address_amount_fully: 'paid',
  received_the_training_address_amount_completely: 'paid',
  collected_the_training_exhortation_amount_fully: 'paid',
  received_the_training_exhortation_amount_completely: 'paid',
  'trainingsansprachebeitrag_vollständig_bekommen': 'paid',
  'trainingsermahnungbeitrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتصقلتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتصقلتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتصقلتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتلمعتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتلمعتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتلمعتليش_خالص': 'not_paid',
  session_money_has_still_not_been_polished_for_me_at_all: 'not_paid',
  lesson_money_has_still_not_been_shined_for_me_at_all: 'not_paid',
  sitzungsgeld_ist_bei_mir_noch_gar_nicht_poliert_worden: 'not_paid',
  stundengeld_ist_bei_mir_noch_gar_nicht_blank_gerieben_worden: 'not_paid',
  'دفع_سبعه_وأربعين_تمن_الحصه_بس': 'partial', 'دفع_سبعة_وأربعين_تمن_الحصة_بس': 'partial',
  'دفع_سبعه_واربعين_تمن_الحصه_بس': 'partial',
  paid_a_forty_seventh_of_the_lesson_price: 'partial',
  'nur_ein_siebenundvierzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_الخطبه_التدريبيه': 'present', 'حضر_من_لحظة_بداية_الخطبة_التدريبية': 'present',
  present_from_the_moment_the_training_sermon_started: 'present',
  ab_dem_moment_des_trainingspredigtstarts_anwesend: 'present',
  'ما_حضرش_الخطبه_التدريبيه_النهارده_خالص': 'absent', 'ما_حضرش_الخطبة_التدريبية_النهاردة_خالص': 'absent',
  did_not_attend_the_training_sermon_at_all_today: 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_trainingspredigt': 'absent',
  'درس_لايف_عبر_ستريم_يارد': 'online',
  'حصه_لايف_عبر_ستريم_يارد': 'online', 'حصة_لايف_عبر_ستريم_يارد': 'online',
  'درس_مباشر_عبر_ستريم_يارد': 'online',
  'درس_لايف_علي_ستريم_يارد': 'online', 'درس_لايف_على_ستريم_يارد': 'online',
  live_lesson_via_streamyard: 'online',
  online_lesson_via_streamyard_app: 'online',
  'live_stunde_über_streamyard': 'online',
  'online_stunde_über_streamyard_app': 'online',
  'وجاهيه_في_مقر_المدرسه_القرغيزيه': 'offline', 'وجاهية_في_مقر_المدرسة_القرغيزية': 'offline',
  'حضوري_في_مقر_المدرسه_القرغيزيه': 'offline', 'حضوري_في_مقر_المدرسة_القرغيزية': 'offline',
  face_to_face_at_the_kyrgyz_school: 'offline',
  'präsenz_in_der_kirgisischen_schule': 'offline',
  'وجاهيه_في_مقر_المدرسه_التركمانيه': 'offline', 'وجاهية_في_مقر_المدرسة_التركمانية': 'offline',
  'حضوري_في_مقر_المدرسه_التركمانيه': 'offline', 'حضوري_في_مقر_المدرسة_التركمانية': 'offline',
  face_to_face_at_the_turkmen_school: 'offline',
  'präsenz_in_der_turkmenischen_schule': 'offline',
  'اتنزع_من_جدول_الحصص': 'cancelled',
  'اتنزع_من_الجدول': 'cancelled',
  was_ripped_off_the_schedule: 'cancelled',
  aus_dem_stundenplan_herausgerissen_worden: 'cancelled',
  'اتخلع_من_جدول_الحصص': 'cancelled',
  'اتخلع_من_الجدول': 'cancelled',
  was_pried_off_the_schedule: 'cancelled',
  aus_dem_stundenplan_herausgehebelt_worden: 'cancelled',
  'اتنزعت_من_جدول_الحصص': 'cancelled',
  'اتنزعت_من_الجدول': 'cancelled',
  'اتخلعت_من_جدول_الحصص': 'cancelled',
  'اتخلعت_من_الجدول': 'cancelled',
  'كلمه_تدريبيه_مجانيه_تماما': 'exempted', 'كلمة_تدريبية_مجانية_تماما': 'exempted',
  'موعظه_تدريبيه_مجانيه_تماما': 'exempted', 'موعظة_تدريبية_مجانية_تماما': 'exempted',
  completely_free_training_address: 'exempted',
  wholly_free_training_exhortation: 'exempted',
  'völlig_kostenlose_trainingsansprache': 'exempted',
  'gänzlich_kostenlose_trainingsermahnung': 'exempted',
  'عوائد_بيع_القصص_الصوتيه': 'income', 'عوائد_بيع_القصص_الصوتية': 'income',
  audio_story_sales_revenue: 'income',
  'einnahmen_aus_verkauf_von_hörgeschichten': 'income',
  'تكاليف_شراء_الأزرار': 'expense',
  button_purchase_costs: 'expense',
  'ausgaben_für_knopfanschaffung': 'expense',
  'كل_مائه_وسبعه_شهر': 'every_107_months', 'كل_مائة_وسبعة_شهر': 'every_107_months',
  'كل_مائه_وسبعة_شهر': 'every_107_months', 'كل_مائة_وسبعه_شهر': 'every_107_months',
  every_one_hundred_seven_months: 'every_107_months',
  alle_einhundertsieben_monate: 'every_107_months',
  'كل_مائه_وسته_يوم': 'every_106_days', 'كل_مائة_وستة_يوم': 'every_106_days',
  'كل_مائه_وستة_يوم': 'every_106_days', 'كل_مائة_وسته_يوم': 'every_106_days',
  every_one_hundred_six_days: 'every_106_days',
  alle_einhundertsechs_tage: 'every_106_days',
  'كل_اتنين_وأربعين_سنه_وست_شهور': 'every_510_months', 'كل_اتنين_وأربعين_سنة_وست_شهور': 'every_510_months',
  'كل_اثنين_وأربعين_سنه_وست_شهور': 'every_510_months', 'كل_اثنين_وأربعين_سنة_وست_شهور': 'every_510_months',
  'كل_اتنين_واربعين_سنه_وست_شهور': 'every_510_months',
  every_forty_two_years_and_six_months: 'every_510_months',
  alle_zweiundvierzig_jahre_und_sechs_monate: 'every_510_months',
};
// R115: قبضت مبلغ الخطبة التدريبية كاملا re-billed
// (محاضرة ar/en already read — swapped, German both
// fresh), لسه فلوس الحصة ما اتحفرتليش/ما اتنقشتليش
// خالص owing, دفع ستة وأربعين تمن الحصة بس partial,
// حضر من لحظة بداية الندوة التدريبية present, ما حضرش
// الندوة التدريبية النهاردة خالص absent, درس لايف عبر
// ترو لايف online, وجاهية في مقر المدرسة الأوزبكية/
// الطاجيكية offline, اتنزل/اتفصل من جدول الحصص
// cancelled (اتشطب/اتمسح already read — swapped),
// محاضرة/خطبة تدريبية مجانية تماما exempt, عوائد بيع
// الأناشيد/تكاليف شراء الخرز finance categories (تكاليف
// المسامير/البراغي already read — swapped), كل مائة وستة
// شهر/مائة وخمسة يوم/واحد وأربعين سنة وست شهور
// frequencies.
const R115_TOK: Record<string, string> = {
  'قبضت_مبلغ_الخطبه_التدريبيه_كاملا': 'paid', 'قبضت_مبلغ_الخطبة_التدريبية_كاملا': 'paid',
  'استلمت_مبلغ_الخطبه_التدريبيه_كاملا': 'paid', 'استلمت_مبلغ_الخطبة_التدريبية_كاملا': 'paid',
  collected_the_training_sermon_amount_fully: 'paid',
  received_the_training_sermon_amount_completely: 'paid',
  'trainingsvorlesungsbeitrag_vollständig_bekommen': 'paid',
  'trainingspredigtbeitrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتحفرتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتحفرتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتحفرتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتنقشتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتنقشتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتنقشتليش_خالص': 'not_paid',
  session_money_has_still_not_been_carved_for_me_at_all: 'not_paid',
  lesson_money_has_still_not_been_engraved_for_me_at_all: 'not_paid',
  sitzungsgeld_ist_bei_mir_noch_gar_nicht_geschnitzt_worden: 'not_paid',
  stundengeld_ist_bei_mir_noch_gar_nicht_graviert_worden: 'not_paid',
  'دفع_سته_وأربعين_تمن_الحصه_بس': 'partial', 'دفع_ستة_وأربعين_تمن_الحصة_بس': 'partial',
  'دفع_سته_واربعين_تمن_الحصه_بس': 'partial',
  paid_a_forty_sixth_of_the_lesson_price: 'partial',
  'nur_ein_sechsundvierzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_الندوه_التدريبيه': 'present', 'حضر_من_لحظة_بداية_الندوة_التدريبية': 'present',
  present_from_the_moment_the_training_symposium_started: 'present',
  ab_dem_moment_des_trainingsymposiumsstarts_anwesend: 'present',
  'ما_حضرش_الندوه_التدريبيه_النهارده_خالص': 'absent', 'ما_حضرش_الندوة_التدريبية_النهاردة_خالص': 'absent',
  did_not_attend_the_training_symposium_at_all_today: 'absent',
  'war_überhaupt_nicht_beim_heutigen_trainingsymposium': 'absent',
  'درس_لايف_عبر_ترو_لايف': 'online',
  'حصه_لايف_عبر_ترو_لايف': 'online', 'حصة_لايف_عبر_ترو_لايف': 'online',
  'درس_مباشر_عبر_ترو_لايف': 'online',
  'درس_لايف_علي_ترو_لايف': 'online', 'درس_لايف_على_ترو_لايف': 'online',
  live_lesson_via_trovo_live: 'online',
  online_lesson_via_trovo_live_app: 'online',
  'live_stunde_über_trovo_live': 'online',
  'online_stunde_über_trovo_live_app': 'online',
  'وجاهيه_في_مقر_المدرسه_الأوزبكيه': 'offline', 'وجاهية_في_مقر_المدرسة_الأوزبكية': 'offline',
  'حضوري_في_مقر_المدرسه_الأوزبكيه': 'offline', 'حضوري_في_مقر_المدرسة_الأوزبكية': 'offline',
  face_to_face_at_the_uzbek_school: 'offline',
  'präsenz_in_der_usbekischen_schule': 'offline',
  'وجاهيه_في_مقر_المدرسه_الطاجيكيه': 'offline', 'وجاهية_في_مقر_المدرسة_الطاجيكية': 'offline',
  'حضوري_في_مقر_المدرسه_الطاجيكيه': 'offline', 'حضوري_في_مقر_المدرسة_الطاجيكية': 'offline',
  face_to_face_at_the_tajik_school: 'offline',
  'präsenz_in_der_tadschikischen_schule': 'offline',
  'اتنزل_من_جدول_الحصص': 'cancelled',
  'اتنزل_من_الجدول': 'cancelled',
  was_taken_down_off_the_schedule: 'cancelled',
  aus_dem_stundenplan_heruntergenommen_worden: 'cancelled',
  'اتفصل_من_جدول_الحصص': 'cancelled',
  'اتفصل_من_الجدول': 'cancelled',
  was_detached_off_the_schedule: 'cancelled',
  aus_dem_stundenplan_abgetrennt_worden: 'cancelled',
  'اتنزلت_من_جدول_الحصص': 'cancelled',
  'اتنزلت_من_الجدول': 'cancelled',
  'اتفصلت_من_جدول_الحصص': 'cancelled',
  'اتفصلت_من_الجدول': 'cancelled',
  'محاضره_تدريبيه_مجانيه_تماما': 'exempted', 'محاضرة_تدريبية_مجانية_تماما': 'exempted',
  'خطبه_تدريبيه_مجانيه_تماما': 'exempted', 'خطبة_تدريبية_مجانية_تماما': 'exempted',
  completely_free_training_lecture: 'exempted',
  wholly_free_training_sermon: 'exempted',
  'völlig_kostenlose_trainingsvorlesung': 'exempted',
  'gänzlich_kostenlose_trainingspredigt': 'exempted',
  'عوائد_بيع_الأناشيد': 'income',
  anthem_sales_revenue: 'income',
  einnahmen_aus_verkauf_von_hymnen: 'income',
  'تكاليف_شراء_الخرز': 'expense',
  bead_purchase_costs: 'expense',
  'ausgaben_für_perlenanschaffung': 'expense',
  'كل_مائه_وسته_شهر': 'every_106_months', 'كل_مائة_وستة_شهر': 'every_106_months',
  'كل_مائه_وستة_شهر': 'every_106_months', 'كل_مائة_وسته_شهر': 'every_106_months',
  every_one_hundred_six_months: 'every_106_months',
  alle_einhundertsechs_monate: 'every_106_months',
  'كل_مائه_وخمسه_يوم': 'every_105_days', 'كل_مائة_وخمسة_يوم': 'every_105_days',
  'كل_مائه_وخمسة_يوم': 'every_105_days', 'كل_مائة_وخمسه_يوم': 'every_105_days',
  every_one_hundred_five_days: 'every_105_days',
  'alle_einhundertfünf_tage': 'every_105_days',
  'كل_واحد_وأربعين_سنه_وست_شهور': 'every_498_months', 'كل_واحد_وأربعين_سنة_وست_شهور': 'every_498_months',
  'كل_واحد_واربعين_سنه_وست_شهور': 'every_498_months',
  every_forty_one_years_and_six_months: 'every_498_months',
  alle_einundvierzig_jahre_und_sechs_monate: 'every_498_months',
};
// R114: قبضت مبلغ الندوة/الجلسة التدريبية كاملا re-billed
// (ملتقى/ورشة/مؤتمر already read — swapped), لسه فلوس
// الحصة ما اتعاينتليش/ما اتنقبتليش خالص owing, دفع خمسة
// وأربعين تمن الحصة بس partial, حضر من لحظة بداية الحلقة
// التدريبية present, ما حضرش الحلقة التدريبية النهاردة
// خالص absent, درس لايف عبر فيميو لايف online, وجاهية في
// مقر المدرسة الأذربيجانية/الكازاخية offline, اتراجع/اتحول
// من جدول الحصص cancelled (اتأخرت/withdrawn already read
// — swapped), ندوة/لقاء تدريبي مجاني تماما exempt (ملتقى
// already read — swapped), عوائد بيع الأغاني/تكاليف شراء
// الخوابير finance categories, كل مائة وخمسة شهر/مائة
// وأربعة يوم/أربعين سنة وست شهور frequencies.
const R114_TOK: Record<string, string> = {
  'قبضت_مبلغ_الندوه_التدريبيه_كاملا': 'paid', 'قبضت_مبلغ_الندوة_التدريبية_كاملا': 'paid',
  'استلمت_مبلغ_الندوه_التدريبيه_كاملا': 'paid', 'استلمت_مبلغ_الندوة_التدريبية_كاملا': 'paid',
  'قبضت_مبلغ_الجلسه_التدريبيه_كاملا': 'paid', 'قبضت_مبلغ_الجلسة_التدريبية_كاملا': 'paid',
  'استلمت_مبلغ_الجلسه_التدريبيه_كاملا': 'paid', 'استلمت_مبلغ_الجلسة_التدريبية_كاملا': 'paid',
  collected_the_training_symposium_amount_fully: 'paid',
  received_the_training_symposium_amount_completely: 'paid',
  collected_the_training_seminar_amount_fully: 'paid',
  received_the_training_seminar_amount_completely: 'paid',
  'trainingsymposiumsbeitrag_vollständig_bekommen': 'paid',
  'trainingseminarbeitrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتعاينتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتعاينتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتعاينتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتنقبتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتنقبتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتنقبتليش_خالص': 'not_paid',
  session_money_has_still_not_been_sampled_for_me_at_all: 'not_paid',
  lesson_money_has_still_not_been_prospected_for_me_at_all: 'not_paid',
  sitzungsgeld_ist_bei_mir_noch_gar_nicht_bemustert_worden: 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_geschürft_worden': 'not_paid',
  'دفع_خمسه_وأربعين_تمن_الحصه_بس': 'partial', 'دفع_خمسة_وأربعين_تمن_الحصة_بس': 'partial',
  'دفع_خمسه_واربعين_تمن_الحصه_بس': 'partial',
  paid_a_forty_fifth_of_the_lesson_price: 'partial',
  'nur_ein_fünfundvierzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_الحلقه_التدريبيه': 'present', 'حضر_من_لحظة_بداية_الحلقة_التدريبية': 'present',
  present_from_the_moment_the_training_circle_started: 'present',
  ab_dem_moment_des_trainingskreisstarts_anwesend: 'present',
  'ما_حضرش_الحلقه_التدريبيه_النهارده_خالص': 'absent', 'ما_حضرش_الحلقة_التدريبية_النهاردة_خالص': 'absent',
  did_not_attend_the_training_circle_at_all_today: 'absent',
  'war_überhaupt_nicht_beim_heutigen_trainingskreis': 'absent',
  'درس_لايف_عبر_فيميو_لايف': 'online',
  'حصه_لايف_عبر_فيميو_لايف': 'online', 'حصة_لايف_عبر_فيميو_لايف': 'online',
  'درس_مباشر_عبر_فيميو_لايف': 'online',
  'درس_لايف_علي_فيميو_لايف': 'online', 'درس_لايف_على_فيميو_لايف': 'online',
  live_lesson_via_vimeo_live: 'online',
  online_lesson_via_vimeo_live_app: 'online',
  'live_stunde_über_vimeo_live': 'online',
  'online_stunde_über_vimeo_live_app': 'online',
  'وجاهيه_في_مقر_المدرسه_الأذربيجانيه': 'offline', 'وجاهية_في_مقر_المدرسة_الأذربيجانية': 'offline',
  'حضوري_في_مقر_المدرسه_الأذربيجانيه': 'offline', 'حضوري_في_مقر_المدرسة_الأذربيجانية': 'offline',
  face_to_face_at_the_azerbaijani_school: 'offline',
  'präsenz_in_der_aserbaidschanischen_schule': 'offline',
  'وجاهيه_في_مقر_المدرسه_الكازاخيه': 'offline', 'وجاهية_في_مقر_المدرسة_الكازاخية': 'offline',
  'حضوري_في_مقر_المدرسه_الكازاخيه': 'offline', 'حضوري_في_مقر_المدرسة_الكازاخية': 'offline',
  face_to_face_at_the_kazakh_school: 'offline',
  'präsenz_in_der_kasachischen_schule': 'offline',
  'اتراجع_من_جدول_الحصص': 'cancelled',
  'اتراجع_من_الجدول': 'cancelled',
  was_pulled_back_off_the_schedule: 'cancelled',
  'aus_dem_stundenplan_zurückgenommen_worden': 'cancelled',
  'اتحول_من_جدول_الحصص': 'cancelled',
  'اتحول_من_الجدول': 'cancelled',
  was_transferred_off_the_schedule: 'cancelled',
  'aus_dem_stundenplan_übertragen_worden': 'cancelled',
  'اتراجعت_من_جدول_الحصص': 'cancelled',
  'اتراجعت_من_الجدول': 'cancelled',
  'اتحولت_من_جدول_الحصص': 'cancelled',
  'اتحولت_من_الجدول': 'cancelled',
  'ندوه_تدريبيه_مجانيه_تماما': 'exempted', 'ندوة_تدريبية_مجانية_تماما': 'exempted',
  'لقاء_تدريبي_مجاني_تماما': 'exempted',
  completely_free_training_symposium: 'exempted',
  wholly_free_training_meeting: 'exempted',
  'völlig_kostenloses_trainingssymposium': 'exempted',
  'gänzlich_kostenloses_trainingstreffen': 'exempted',
  'عوائد_بيع_الأغاني': 'income',
  song_sales_revenue: 'income',
  einnahmen_aus_verkauf_von_liedern: 'income',
  'تكاليف_شراء_الخوابير': 'expense',
  dowel_purchase_costs: 'expense',
  'ausgaben_für_dübelanschaffung': 'expense',
  'كل_مائه_وخمسه_شهر': 'every_105_months', 'كل_مائة_وخمسة_شهر': 'every_105_months',
  'كل_مائه_وخمسة_شهر': 'every_105_months', 'كل_مائة_وخمسه_شهر': 'every_105_months',
  every_one_hundred_five_months: 'every_105_months',
  'alle_einhundertfünf_monate': 'every_105_months',
  'كل_مائه_وأربعه_يوم': 'every_104_days', 'كل_مائة_وأربعة_يوم': 'every_104_days',
  'كل_مائه_وأربعة_يوم': 'every_104_days', 'كل_مائة_واربعه_يوم': 'every_104_days',
  every_one_hundred_four_days: 'every_104_days',
  alle_einhundertvier_tage: 'every_104_days',
  'كل_أربعين_سنه_وست_شهور': 'every_486_months', 'كل_أربعين_سنة_وست_شهور': 'every_486_months',
  'كل_اربعين_سنه_وست_شهور': 'every_486_months',
  every_forty_years_and_six_months: 'every_486_months',
  alle_vierzig_jahre_und_sechs_monate: 'every_486_months',
};
// R113: قبضت مبلغ التجمع/اللقاء التدريبي كاملا re-billed,
// لسه فلوس الحصة ما اتفحصتليش/ما اتفتشتليش خالص owing,
// دفع أربعة وأربعين تمن الحصة بس partial, حضر من لحظة
// بداية القمة التدريبية present, ما حضرش القمة
// التدريبية النهاردة خالص absent, درس لايف عبر روبوسو
// online, وجاهية في مقر المدرسة الجورجية/الأرمينية
// offline, اتقدم/اتسبق من جدول الحصص cancelled, حلقة
// تدريبية مجانية تماما exempt (قمة/منتدى تدريبي مجاني
// already read — swapped), عوائد بيع البودكاست/تكاليف
// شراء الصواميل finance categories, كل مائة وأربعة
// شهر/مائة وتلاتة يوم/تسعة وتلاتين سنة وست شهور
// frequencies.
const R113_TOK: Record<string, string> = {
  'قبضت_مبلغ_التجمع_التدريبي_كاملا': 'paid',
  'استلمت_مبلغ_التجمع_التدريبي_كاملا': 'paid',
  'قبضت_مبلغ_اللقاء_التدريبي_كاملا': 'paid',
  'استلمت_مبلغ_اللقاء_التدريبي_كاملا': 'paid',
  collected_the_training_gathering_amount_fully: 'paid',
  received_the_training_gathering_amount_completely: 'paid',
  collected_the_training_meeting_amount_fully: 'paid',
  received_the_training_meeting_amount_completely: 'paid',
  'trainingsversammlungsbeitrag_vollständig_bekommen': 'paid',
  'trainingstreffenbeitrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتفحصتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتفحصتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتفحصتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتفتشتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتفتشتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتفتشتليش_خالص': 'not_paid',
  session_money_has_still_not_been_examined_for_me_at_all: 'not_paid',
  lesson_money_has_still_not_been_inspected_for_me_at_all: 'not_paid',
  sitzungsgeld_ist_bei_mir_noch_gar_nicht_untersucht_worden: 'not_paid',
  stundengeld_ist_bei_mir_noch_gar_nicht_inspiziert_worden: 'not_paid',
  'دفع_أربعه_وأربعين_تمن_الحصه_بس': 'partial', 'دفع_أربعة_وأربعين_تمن_الحصة_بس': 'partial',
  'دفع_اربعه_واربعين_تمن_الحصه_بس': 'partial',
  paid_a_forty_fourth_of_the_lesson_price: 'partial',
  nur_ein_vierundvierzigstel_des_stundenpreises_bezahlt: 'partial',
  'حضر_من_لحظه_بدايه_القمه_التدريبيه': 'present', 'حضر_من_لحظة_بداية_القمة_التدريبية': 'present',
  present_from_the_moment_the_training_summit_started: 'present',
  ab_dem_moment_des_trainingsgipfelstarts_anwesend: 'present',
  'ما_حضرش_القمه_التدريبيه_النهارده_خالص': 'absent', 'ما_حضرش_القمة_التدريبية_النهاردة_خالص': 'absent',
  did_not_attend_the_training_summit_at_all_today: 'absent',
  'war_überhaupt_nicht_beim_heutigen_trainingsgipfel': 'absent',
  'درس_لايف_عبر_روبوسو': 'online',
  'حصه_لايف_عبر_روبوسو': 'online', 'حصة_لايف_عبر_روبوسو': 'online',
  'درس_مباشر_عبر_روبوسو': 'online',
  'درس_لايف_علي_روبوسو': 'online', 'درس_لايف_على_روبوسو': 'online',
  live_lesson_via_roposo: 'online',
  online_lesson_via_roposo_app: 'online',
  'live_stunde_über_roposo': 'online',
  'online_stunde_über_roposo_app': 'online',
  'وجاهيه_في_مقر_المدرسه_الجورجيه': 'offline', 'وجاهية_في_مقر_المدرسة_الجورجية': 'offline',
  'حضوري_في_مقر_المدرسه_الجورجيه': 'offline', 'حضوري_في_مقر_المدرسة_الجورجية': 'offline',
  face_to_face_at_the_georgian_school: 'offline',
  'präsenz_in_der_georgischen_schule': 'offline',
  'وجاهيه_في_مقر_المدرسه_الأرمينيه': 'offline', 'وجاهية_في_مقر_المدرسة_الأرمينية': 'offline',
  'حضوري_في_مقر_المدرسه_الأرمينيه': 'offline', 'حضوري_في_مقر_المدرسة_الأرمينية': 'offline',
  face_to_face_at_the_armenian_school: 'offline',
  'präsenz_in_der_armenischen_schule': 'offline',
  'اتقدم_من_جدول_الحصص': 'cancelled',
  'اتقدم_من_الجدول': 'cancelled',
  was_advanced_off_the_schedule: 'cancelled',
  aus_dem_stundenplan_vorgezogen_worden: 'cancelled',
  'اتسبق_من_جدول_الحصص': 'cancelled',
  'اتسبق_من_الجدول': 'cancelled',
  was_moved_earlier_off_the_schedule: 'cancelled',
  aus_dem_stundenplan_vorverlegt_worden: 'cancelled',
  'اتقدمت_من_جدول_الحصص': 'cancelled',
  'اتقدمت_من_الجدول': 'cancelled',
  'اتسبقت_من_جدول_الحصص': 'cancelled',
  'اتسبقت_من_الجدول': 'cancelled',
  'حلقه_تدريبيه_مجانيه_تماما': 'exempted', 'حلقة_تدريبية_مجانية_تماما': 'exempted',
  'مجلس_تدريبي_مجاني_تماما': 'exempted',
  completely_free_training_circle: 'exempted',
  wholly_free_training_council: 'exempted',
  'völlig_kostenloser_trainingskreis': 'exempted',
  'gänzlich_kostenloser_trainingsrat': 'exempted',
  'عوائد_بيع_البودكاست': 'income',
  podcast_sales_revenue: 'income',
  einnahmen_aus_verkauf_von_podcasts: 'income',
  'تكاليف_شراء_الصواميل': 'expense',
  nut_purchase_costs: 'expense',
  'ausgaben_für_mutternanschaffung': 'expense',
  'كل_مائه_وأربعه_شهر': 'every_104_months', 'كل_مائة_وأربعة_شهر': 'every_104_months',
  'كل_مائه_وأربعة_شهر': 'every_104_months', 'كل_مائة_واربعه_شهر': 'every_104_months',
  every_one_hundred_four_months: 'every_104_months',
  alle_einhundertvier_monate: 'every_104_months',
  'كل_مائه_وتلاته_يوم': 'every_103_days', 'كل_مائة_وتلاتة_يوم': 'every_103_days',
  'كل_مائه_وثلاثه_يوم': 'every_103_days', 'كل_مائة_وثلاثة_يوم': 'every_103_days',
  every_one_hundred_three_days: 'every_103_days',
  alle_einhundertdrei_tage: 'every_103_days',
  'كل_تسعه_وتلاتين_سنه_وست_شهور': 'every_474_months', 'كل_تسعة_وتلاتين_سنة_وست_شهور': 'every_474_months',
  'كل_تسعه_وثلاثين_سنه_وست_شهور': 'every_474_months', 'كل_تسعة_وثلاثين_سنة_وست_شهور': 'every_474_months',
  every_thirty_nine_years_and_six_months: 'every_474_months',
  'alle_neununddreißig_jahre_und_sechs_monate': 'every_474_months',
};
// R112: قبضت مبلغ الحلقة/المجلس التدريبي كاملا re-billed,
// لسه فلوس الحصة ما اتراجعتليش/ما اتدققتليش خالص owing,
// دفع تلاتة وأربعين تمن الحصة بس partial, حضر من لحظة
// بداية المؤتمر التدريبي present, ما حضرش المؤتمر
// التدريبي النهاردة خالص absent, درس لايف عبر تشينجاري
// online, وجاهية في مقر المدرسة المقدونية/الألبانية
// offline, اتأجل/اتأخر من جدول الحصص cancelled, قمة
// تدريبية مجانية تماما exempt (مؤتمر/ملتقى تدريبي
// مجاني already read — swapped), عوائد بيع الكتب
// الصوتية/تكاليف شراء البراغي finance categories, كل
// مائة وتلاتة شهر/مائة واتنين يوم/تمانية وتلاتين سنة
// وست شهور frequencies.
const R112_TOK: Record<string, string> = {
  'قبضت_مبلغ_الحلقه_التدريبيه_كاملا': 'paid', 'قبضت_مبلغ_الحلقة_التدريبية_كاملا': 'paid',
  'استلمت_مبلغ_الحلقه_التدريبيه_كاملا': 'paid', 'استلمت_مبلغ_الحلقة_التدريبية_كاملا': 'paid',
  'قبضت_مبلغ_المجلس_التدريبي_كاملا': 'paid',
  'استلمت_مبلغ_المجلس_التدريبي_كاملا': 'paid',
  collected_the_training_circle_amount_fully: 'paid',
  received_the_training_circle_amount_completely: 'paid',
  collected_the_training_council_amount_fully: 'paid',
  received_the_training_council_amount_completely: 'paid',
  'trainingskreisbeitrag_vollständig_bekommen': 'paid',
  'trainingsratsbeitrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتراجعتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتراجعتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتراجعتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتدققتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتدققتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتدققتليش_خالص': 'not_paid',
  session_money_has_still_not_been_reviewed_for_me_at_all: 'not_paid',
  lesson_money_has_still_not_been_audited_for_me_at_all: 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_geprüft_worden': 'not_paid',
  stundengeld_ist_bei_mir_noch_gar_nicht_kontrolliert_worden: 'not_paid',
  'دفع_تلاته_وأربعين_تمن_الحصه_بس': 'partial', 'دفع_تلاتة_وأربعين_تمن_الحصة_بس': 'partial',
  'دفع_تلاته_واربعين_تمن_الحصه_بس': 'partial',
  paid_a_forty_third_of_the_lesson_price: 'partial',
  nur_ein_dreiundvierzigstel_des_stundenpreises_bezahlt: 'partial',
  'حضر_من_لحظه_بدايه_المؤتمر_التدريبي': 'present', 'حضر_من_لحظة_بداية_المؤتمر_التدريبي': 'present',
  present_from_the_moment_the_training_conference_started: 'present',
  ab_dem_moment_des_trainingskonferenzstarts_anwesend: 'present',
  'ما_حضرش_المؤتمر_التدريبي_النهارده_خالص': 'absent', 'ما_حضرش_المؤتمر_التدريبي_النهاردة_خالص': 'absent',
  did_not_attend_the_training_conference_at_all_today: 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_trainingskonferenz': 'absent',
  'درس_لايف_عبر_تشينجاري': 'online',
  'حصه_لايف_عبر_تشينجاري': 'online', 'حصة_لايف_عبر_تشينجاري': 'online',
  'درس_مباشر_عبر_تشينجاري': 'online',
  'درس_لايف_علي_تشينجاري': 'online', 'درس_لايف_على_تشينجاري': 'online',
  live_lesson_via_chingari: 'online',
  online_lesson_via_chingari_app: 'online',
  'live_stunde_über_chingari': 'online',
  'online_stunde_über_chingari_app': 'online',
  'وجاهيه_في_مقر_المدرسه_المقدونيه': 'offline', 'وجاهية_في_مقر_المدرسة_المقدونية': 'offline',
  'حضوري_في_مقر_المدرسه_المقدونيه': 'offline', 'حضوري_في_مقر_المدرسة_المقدونية': 'offline',
  face_to_face_at_the_macedonian_school: 'offline',
  'präsenz_in_der_mazedonischen_schule': 'offline',
  'وجاهيه_في_مقر_المدرسه_الألبانيه': 'offline', 'وجاهية_في_مقر_المدرسة_الألبانية': 'offline',
  'حضوري_في_مقر_المدرسه_الألبانيه': 'offline', 'حضوري_في_مقر_المدرسة_الألبانية': 'offline',
  face_to_face_at_the_albanian_school: 'offline',
  'präsenz_in_der_albanischen_schule': 'offline',
  'اتأجل_من_جدول_الحصص': 'cancelled',
  'اتأجل_من_الجدول': 'cancelled',
  was_postponed_off_the_schedule: 'cancelled',
  aus_dem_stundenplan_vertagt_worden: 'cancelled',
  'اتأخر_من_جدول_الحصص': 'cancelled',
  'اتأخر_من_الجدول': 'cancelled',
  was_delayed_off_the_schedule: 'cancelled',
  'aus_dem_stundenplan_verzögert_worden': 'cancelled',
  'اتأجلت_من_جدول_الحصص': 'cancelled',
  'اتأجلت_من_الجدول': 'cancelled',
  'اتأخرت_من_جدول_الحصص': 'cancelled',
  'اتأخرت_من_الجدول': 'cancelled',
  'قمه_تدريبيه_مجانيه_تماما': 'exempted', 'قمة_تدريبية_مجانية_تماما': 'exempted',
  'منتدي_تدريبي_مجاني_تماما': 'exempted', 'منتدى_تدريبي_مجاني_تماما': 'exempted',
  completely_free_training_summit: 'exempted',
  wholly_free_training_summit: 'exempted',
  'völlig_kostenloser_trainingsgipfel': 'exempted',
  'gänzlich_kostenloser_trainingsgipfel': 'exempted',
  'عوائد_بيع_الكتب_الصوتيه': 'income', 'عوائد_بيع_الكتب_الصوتية': 'income',
  audiobook_sales_revenue: 'income',
  'einnahmen_aus_verkauf_von_hörbüchern': 'income',
  'تكاليف_شراء_البراغي': 'expense',
  screw_purchase_costs: 'expense',
  'ausgaben_für_schraubenanschaffung': 'expense',
  'كل_مائه_وتلاته_شهر': 'every_103_months', 'كل_مائة_وتلاتة_شهر': 'every_103_months',
  'كل_مائه_وثلاثه_شهر': 'every_103_months', 'كل_مائة_وثلاثة_شهر': 'every_103_months',
  every_one_hundred_three_months: 'every_103_months',
  alle_einhundertdrei_monate: 'every_103_months',
  'كل_مائه_واتنين_يوم': 'every_102_days', 'كل_مائة_واتنين_يوم': 'every_102_days',
  'كل_مائه_واثنين_يوم': 'every_102_days', 'كل_مائة_واثنين_يوم': 'every_102_days',
  every_one_hundred_two_days: 'every_102_days',
  alle_einhundertzwei_tage: 'every_102_days',
  'كل_تمانيه_وتلاتين_سنه_وست_شهور': 'every_462_months', 'كل_تمانية_وتلاتين_سنة_وست_شهور': 'every_462_months',
  'كل_ثمانيه_وثلاثين_سنه_وست_شهور': 'every_462_months', 'كل_ثمانية_وثلاثين_سنة_وست_شهور': 'every_462_months',
  every_thirty_eight_years_and_six_months: 'every_462_months',
  'alle_achtunddreißig_jahre_und_sechs_monate': 'every_462_months',
};
// R111: قبضت مبلغ القمة/المنتدى التدريبي كاملا re-billed,
// لسه فلوس الحصة ما اتظبطتليش/ما اتعدلتليش خالص owing,
// دفع اتنين وأربعين تمن الحصة بس partial, حضر من لحظة
// بداية الدورة التدريبية present, ما حضرش الدورة
// التدريبية النهاردة خالص absent, درس لايف عبر شيرشات
// online, وجاهية في مقر المدرسة البوسنية/المونتينيغرية
// offline, اتعوض/اتعوضت من جدول الحصص cancelled, مؤتمر
// تدريبي مجاني تماما exempt (دورة تدريبية مجانية
// already read — swapped), عوائد بيع المسرحيات الصوتية/
// تكاليف شراء المسامير finance categories, كل مائة
// واتنين شهر/مائة وواحد يوم/سبعة وتلاتين سنة وست شهور
// frequencies.
const R111_TOK: Record<string, string> = {
  'قبضت_مبلغ_القمه_التدريبيه_كاملا': 'paid', 'قبضت_مبلغ_القمة_التدريبية_كاملا': 'paid',
  'استلمت_مبلغ_القمه_التدريبيه_كاملا': 'paid', 'استلمت_مبلغ_القمة_التدريبية_كاملا': 'paid',
  'قبضت_مبلغ_المنتدي_التدريبي_كاملا': 'paid', 'قبضت_مبلغ_المنتدى_التدريبي_كاملا': 'paid',
  'استلمت_مبلغ_المنتدي_التدريبي_كاملا': 'paid', 'استلمت_مبلغ_المنتدى_التدريبي_كاملا': 'paid',
  collected_the_training_summit_amount_fully: 'paid',
  received_the_training_summit_amount_completely: 'paid',
  collected_the_training_convention_amount_fully: 'paid',
  received_the_training_convention_amount_completely: 'paid',
  'trainingsgipfelbetrag_vollständig_bekommen': 'paid',
  'trainingskonventionsbeitrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتظبطتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتظبطتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتظبطتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتعدلتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتعدلتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتعدلتليش_خالص': 'not_paid',
  session_money_has_still_not_been_adjusted_for_me_at_all: 'not_paid',
  lesson_money_has_still_not_been_arranged_for_me_at_all: 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_angepasst_worden': 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_eingerichtet_worden': 'not_paid',
  'دفع_اتنين_وأربعين_تمن_الحصه_بس': 'partial', 'دفع_اتنين_وأربعين_تمن_الحصة_بس': 'partial',
  'دفع_اتنين_واربعين_تمن_الحصه_بس': 'partial', 'دفع_اتنين_واربعين_تمن_الحصة_بس': 'partial',
  paid_a_forty_second_of_the_lesson_price: 'partial',
  'nur_ein_zweiundvierzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_الدوره_التدريبيه': 'present', 'حضر_من_لحظة_بداية_الدورة_التدريبية': 'present',
  present_from_the_moment_the_training_course_started: 'present',
  ab_dem_moment_des_trainingskursstarts_anwesend: 'present',
  'ما_حضرش_الدوره_التدريبيه_النهارده_خالص': 'absent', 'ما_حضرش_الدورة_التدريبية_النهاردة_خالص': 'absent',
  did_not_attend_the_training_course_at_all_today: 'absent',
  'war_überhaupt_nicht_beim_heutigen_trainingskurs': 'absent',
  'درس_لايف_عبر_شيرشات': 'online', 'حصه_لايف_عبر_شيرشات': 'online',
  'حصة_لايف_عبر_شيرشات': 'online', 'درس_مباشر_عبر_شيرشات': 'online',
  'درس_لايف_علي_شيرشات': 'online', 'درس_لايف_على_شيرشات': 'online',
  live_lesson_via_sharechat: 'online',
  online_lesson_via_sharechat_app: 'online',
  'live_stunde_über_sharechat': 'online',
  'online_stunde_über_sharechat_app': 'online',
  'وجاهيه_في_مقر_المدرسه_البوسنيه': 'offline', 'وجاهية_في_مقر_المدرسة_البوسنية': 'offline',
  'حضوري_في_مقر_المدرسه_البوسنيه': 'offline', 'حضوري_في_مقر_المدرسة_البوسنية': 'offline',
  face_to_face_at_the_bosnian_school: 'offline',
  'präsenz_in_der_bosnischen_schule': 'offline',
  'وجاهيه_في_مقر_المدرسه_المونتينيغريه': 'offline', 'وجاهية_في_مقر_المدرسة_المونتينيغرية': 'offline',
  'حضوري_في_مقر_المدرسه_المونتينيغريه': 'offline', 'حضوري_في_مقر_المدرسة_المونتينيغرية': 'offline',
  face_to_face_at_the_montenegrin_school: 'offline',
  'präsenz_in_der_montenegrinischen_schule': 'offline',
  'اتعوض_من_جدول_الحصص': 'cancelled',
  'اتعوض_من_الجدول': 'cancelled',
  was_compensated_off_the_schedule: 'cancelled',
  'aus_dem_stundenplan_kompensiert_worden': 'cancelled',
  'اتعوضت_من_جدول_الحصص': 'cancelled',
  'اتعوضت_من_الجدول': 'cancelled',
  was_made_up_off_the_schedule: 'cancelled',
  'aus_dem_stundenplan_nachgeholt_worden': 'cancelled',
  'مؤتمر_تدريبي_مجاني_تماما': 'exempted',
  'ملتقي_تدريبي_مجاني_تماما': 'exempted', 'ملتقى_تدريبي_مجاني_تماما': 'exempted',
  completely_free_training_conference: 'exempted', wholly_free_training_conference: 'exempted',
  'völlig_kostenlose_trainingskonferenz': 'exempted',
  'gänzlich_kostenlose_trainingskonferenz': 'exempted',
  'عوائد_بيع_المسرحيات_الصوتيه': 'income', 'عوائد_بيع_المسرحيات_الصوتية': 'income',
  audio_play_sales_revenue: 'income',
  'einnahmen_aus_verkauf_von_hörtheaterstücken': 'income',
  'تكاليف_شراء_المسامير': 'expense',
  nail_purchase_costs: 'expense',
  'ausgaben_für_nagelanschaffung': 'expense',
  'كل_مائه_واتنين_شهر': 'every_102_months', 'كل_مائة_واتنين_شهر': 'every_102_months',
  'كل_مائه_واثنين_شهر': 'every_102_months', 'كل_مائة_واثنين_شهر': 'every_102_months',
  every_one_hundred_two_months: 'every_102_months',
  'alle_einhundertzwei_monate': 'every_102_months',
  'كل_مائه_وواحد_يوم': 'every_101_days', 'كل_مائة_وواحد_يوم': 'every_101_days',
  every_one_hundred_one_days: 'every_101_days',
  'alle_einhunderteins_tage': 'every_101_days',
  'كل_سبعه_وتلاتين_سنه_وست_شهور': 'every_450_months', 'كل_سبعة_وتلاتين_سنة_وست_شهور': 'every_450_months',
  'كل_سبعه_وثلاثين_سنه_وست_شهور': 'every_450_months', 'كل_سبعة_وثلاثين_سنة_وست_شهور': 'every_450_months',
  every_thirty_seven_years_and_six_months: 'every_450_months',
  'alle_siebenunddreißig_jahre_und_sechs_monate': 'every_450_months',
};
// R110: قبضت مبلغ المؤتمر/الملتقى التدريبي كاملا re-billed,
// لسه فلوس الحصة ما اتهيأتليش/ما اتجهزتليش خالص owing,
// دفع واحد وأربعين تمن الحصة بس partial, حضر من لحظة
// بداية الورشة التدريبية present, ما حضرش الورشة
// التدريبية النهاردة خالص absent, درس لايف عبر موج
// online, وجاهية في مقر المدرسة الكرواتية/الصربية
// offline, اتبدل/اتغير من جدول الحصص cancelled, دورة
// تدريبية مجانية تماما exempt (ورشة تدريبية مجانية
// already read — swapped), عوائد بيع الروايات الصوتية/
// تكاليف شراء المطارق finance categories, كل مائة وواحد
// شهر/مائة يوم/ستة وتلاتين سنة وست شهور frequencies.
const R110_TOK: Record<string, string> = {
  'قبضت_مبلغ_المؤتمر_التدريبي_كاملا': 'paid',
  'استلمت_مبلغ_المؤتمر_التدريبي_كاملا': 'paid',
  'قبضت_مبلغ_الملتقي_التدريبي_كاملا': 'paid', 'قبضت_مبلغ_الملتقى_التدريبي_كاملا': 'paid',
  'استلمت_مبلغ_الملتقي_التدريبي_كاملا': 'paid', 'استلمت_مبلغ_الملتقى_التدريبي_كاملا': 'paid',
  collected_the_training_conference_amount_fully: 'paid',
  received_the_training_conference_amount_completely: 'paid',
  collected_the_training_forum_amount_fully: 'paid',
  received_the_training_forum_amount_completely: 'paid',
  'trainingskonferenzbetrag_vollständig_bekommen': 'paid',
  'trainingsforumbeitrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتهيأتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتهيأتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتهيأتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتجهزتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتجهزتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتجهزتليش_خالص': 'not_paid',
  session_money_has_still_not_been_prepared_for_me_at_all: 'not_paid',
  lesson_money_has_still_not_been_readied_for_me_at_all: 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_vorbereitet_worden': 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_bereitgestellt_worden': 'not_paid',
  'دفع_واحد_وأربعين_تمن_الحصه_بس': 'partial', 'دفع_واحد_وأربعين_تمن_الحصة_بس': 'partial',
  'دفع_واحد_واربعين_تمن_الحصه_بس': 'partial', 'دفع_واحد_واربعين_تمن_الحصة_بس': 'partial',
  paid_a_forty_first_of_the_lesson_price: 'partial',
  'nur_ein_einundvierzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_الورشه_التدريبيه': 'present', 'حضر_من_لحظة_بداية_الورشة_التدريبية': 'present',
  present_from_the_moment_the_training_workshop_started: 'present',
  ab_dem_moment_des_trainingsworkshopstarts_anwesend: 'present',
  'ما_حضرش_الورشه_التدريبيه_النهارده_خالص': 'absent', 'ما_حضرش_الورشة_التدريبية_النهاردة_خالص': 'absent',
  did_not_attend_the_training_workshop_at_all_today: 'absent',
  'war_überhaupt_nicht_beim_heutigen_trainingsworkshop': 'absent',
  'درس_لايف_عبر_موج': 'online', 'حصه_لايف_عبر_موج': 'online',
  'حصة_لايف_عبر_موج': 'online', 'درس_مباشر_عبر_موج': 'online',
  'درس_لايف_علي_موج': 'online', 'درس_لايف_على_موج': 'online',
  live_lesson_via_moj: 'online',
  online_lesson_via_moj_app: 'online',
  'live_stunde_über_moj': 'online',
  'online_stunde_über_moj_app': 'online',
  'وجاهيه_في_مقر_المدرسه_الكرواتيه': 'offline', 'وجاهية_في_مقر_المدرسة_الكرواتية': 'offline',
  'حضوري_في_مقر_المدرسه_الكرواتيه': 'offline', 'حضوري_في_مقر_المدرسة_الكرواتية': 'offline',
  face_to_face_at_the_croatian_school: 'offline',
  'präsenz_in_der_kroatischen_schule': 'offline',
  'وجاهيه_في_مقر_المدرسه_الصربيه': 'offline', 'وجاهية_في_مقر_المدرسة_الصربية': 'offline',
  'حضوري_في_مقر_المدرسه_الصربيه': 'offline', 'حضوري_في_مقر_المدرسة_الصربية': 'offline',
  face_to_face_at_the_serbian_school: 'offline',
  'präsenz_in_der_serbischen_schule': 'offline',
  'اتبدل_من_جدول_الحصص': 'cancelled',
  'اتبدل_من_الجدول': 'cancelled',
  was_swapped_off_the_schedule: 'cancelled',
  'aus_dem_stundenplan_ausgetauscht_worden': 'cancelled',
  'اتغير_من_جدول_الحصص': 'cancelled',
  'اتغير_من_الجدول': 'cancelled',
  was_changed_off_the_schedule: 'cancelled',
  'aus_dem_stundenplan_geändert_worden': 'cancelled',
  'دوره_تدريبيه_مجانيه_تماما': 'exempted', 'دورة_تدريبية_مجانية_تماما': 'exempted',
  completely_free_training_course: 'exempted', wholly_free_training_course: 'exempted',
  'völlig_kostenloser_trainingskurs': 'exempted',
  'gänzlich_kostenloser_trainingskurs': 'exempted',
  'عوائد_بيع_الروايات_الصوتيه': 'income', 'عوائد_بيع_الروايات_الصوتية': 'income',
  audio_novel_sales_revenue: 'income',
  'einnahmen_aus_verkauf_von_hörromanen': 'income',
  'تكاليف_شراء_المطارق': 'expense',
  hammer_purchase_costs: 'expense',
  'ausgaben_für_hammeranschaffung': 'expense',
  'كل_مائه_وواحد_شهر': 'every_101_months', 'كل_مائة_وواحد_شهر': 'every_101_months',
  every_one_hundred_one_months: 'every_101_months',
  'alle_einhunderteins_monate': 'every_101_months',
  'كل_مائه_يوم': 'every_100_days', 'كل_مائة_يوم': 'every_100_days',
  every_one_hundred_days: 'every_100_days',
  'alle_einhundert_tage': 'every_100_days',
  'كل_سته_وتلاتين_سنه_وست_شهور': 'every_438_months', 'كل_ستة_وتلاتين_سنة_وست_شهور': 'every_438_months',
  'كل_سته_وثلاثين_سنه_وست_شهور': 'every_438_months', 'كل_ستة_وثلاثين_سنة_وست_شهور': 'every_438_months',
  every_thirty_six_years_and_six_months: 'every_438_months',
  'alle_sechsunddreißig_jahre_und_sechs_monate': 'every_438_months',
};
// R109: قبضت مبلغ الورشة/الدورة التدريبية كاملا re-billed,
// لسه فلوس الحصة ما اترتبتليش/ما اتنظمتليش خالص owing,
// دفع أربعين تمن الحصة بس partial, حضر من لحظة بداية
// الجلسة التدريبية present, ما حضرش الجلسة التدريبية
// النهاردة خالص absent, درس لايف عبر سناك فيديو online,
// وجاهية في مقر المدرسة الليتوانية/السلوفينية offline,
// اتنقل/اترحل من جدول الحصص cancelled, ورشة تدريبية
// مجانية تماما exempt (محاضرة مجانية already read —
// swapped), دخل بيع القصائد الصوتية/مصاريف شراء
// المناشير finance categories, كل مائة شهر/تسعة وتسعين
// يوم/خمسة وتلاتين سنة وست شهور frequencies.
const R109_TOK: Record<string, string> = {
  'قبضت_مبلغ_الورشه_التدريبيه_كاملا': 'paid', 'قبضت_مبلغ_الورشة_التدريبية_كاملا': 'paid',
  'استلمت_مبلغ_الورشه_التدريبيه_كاملا': 'paid', 'استلمت_مبلغ_الورشة_التدريبية_كاملا': 'paid',
  'قبضت_مبلغ_الدوره_التدريبيه_كاملا': 'paid', 'قبضت_مبلغ_الدورة_التدريبية_كاملا': 'paid',
  'استلمت_مبلغ_الدوره_التدريبيه_كاملا': 'paid', 'استلمت_مبلغ_الدورة_التدريبية_كاملا': 'paid',
  collected_the_training_workshop_amount_fully: 'paid',
  received_the_training_workshop_amount_completely: 'paid',
  collected_the_training_course_amount_fully: 'paid',
  received_the_training_course_amount_completely: 'paid',
  'trainingsworkshopbetrag_vollständig_bekommen': 'paid',
  'trainingskursbetrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اترتبتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اترتبتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اترتبتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتنظمتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتنظمتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتنظمتليش_خالص': 'not_paid',
  session_money_has_still_not_been_arranged_for_me_at_all: 'not_paid',
  lesson_money_has_still_not_been_organized_for_me_at_all: 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_geordnet_worden': 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_organisiert_worden': 'not_paid',
  'دفع_أربعين_تمن_الحصه_بس': 'partial', 'دفع_أربعين_تمن_الحصة_بس': 'partial',
  'دفع_اربعين_تمن_الحصه_بس': 'partial', 'دفع_اربعين_تمن_الحصة_بس': 'partial',
  paid_a_fortieth_of_the_lesson_price: 'partial',
  'nur_ein_vierzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_الجلسه_التدريبيه': 'present', 'حضر_من_لحظة_بداية_الجلسة_التدريبية': 'present',
  present_from_the_moment_the_training_session_started: 'present',
  ab_dem_moment_des_trainingssitzungsstarts_anwesend: 'present',
  'ما_حضرش_الجلسه_التدريبيه_النهارده_خالص': 'absent', 'ما_حضرش_الجلسة_التدريبية_النهاردة_خالص': 'absent',
  did_not_attend_the_training_session_at_all_today: 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_trainingssitzung': 'absent',
  'درس_لايف_عبر_سناك_فيديو': 'online', 'حصه_لايف_عبر_سناك_فيديو': 'online',
  'حصة_لايف_عبر_سناك_فيديو': 'online', 'درس_مباشر_عبر_سناك_فيديو': 'online',
  'درس_لايف_علي_سناك_فيديو': 'online', 'درس_لايف_على_سناك_فيديو': 'online',
  live_lesson_via_snackvideo: 'online',
  online_lesson_via_snack_video: 'online',
  'live_stunde_über_snackvideo': 'online',
  'online_stunde_über_snack_video': 'online',
  'وجاهيه_في_مقر_المدرسه_الليتوانيه': 'offline', 'وجاهية_في_مقر_المدرسة_الليتوانية': 'offline',
  'حضوري_في_مقر_المدرسه_الليتوانيه': 'offline', 'حضوري_في_مقر_المدرسة_الليتوانية': 'offline',
  face_to_face_at_the_lithuanian_school: 'offline',
  'präsenz_in_der_litauischen_schule': 'offline',
  'وجاهيه_في_مقر_المدرسه_السلوفينيه': 'offline', 'وجاهية_في_مقر_المدرسة_السلوفينية': 'offline',
  'حضوري_في_مقر_المدرسه_السلوفينيه': 'offline', 'حضوري_في_مقر_المدرسة_السلوفينية': 'offline',
  face_to_face_at_the_slovenian_school: 'offline',
  'präsenz_in_der_slowenischen_schule': 'offline',
  'اتنقل_من_جدول_الحصص': 'cancelled',
  'اتنقل_من_الجدول': 'cancelled',
  was_moved_off_the_schedule: 'cancelled',
  'aus_dem_stundenplan_verlegt_worden': 'cancelled',
  'اترحل_من_جدول_الحصص': 'cancelled',
  'اترحل_من_الجدول': 'cancelled',
  was_relocated_off_the_schedule: 'cancelled',
  'aus_dem_stundenplan_verlagert_worden': 'cancelled',
  'ورشه_تدريبيه_مجانيه_تماما': 'exempted', 'ورشة_تدريبية_مجانية_تماما': 'exempted',
  completely_free_training_workshop: 'exempted', wholly_free_training_workshop: 'exempted',
  'völlig_kostenloser_trainingsworkshop': 'exempted',
  'gänzlich_kostenloser_trainingsworkshop': 'exempted',
  'دخل_بيع_القصائد_الصوتيه': 'income', 'دخل_بيع_القصائد_الصوتية': 'income',
  'دخل_بيع_القصايد_الصوتيه': 'income', 'دخل_بيع_القصايد_الصوتية': 'income',
  audio_poem_sales_income: 'income',
  'einnahmen_aus_verkauf_von_hörgedichten': 'income',
  'مصاريف_شراء_المناشير': 'expense',
  saws_purchase_expenses: 'expense',
  'ausgaben_für_sägenkauf': 'expense',
  'كل_مائه_شهر': 'every_100_months', 'كل_مائة_شهر': 'every_100_months',
  every_one_hundred_months: 'every_100_months',
  'alle_einhundert_monate': 'every_100_months',
  'كل_تسعه_وتسعين_يوم': 'every_99_days', 'كل_تسعة_وتسعين_يوم': 'every_99_days',
  every_ninety_nine_days: 'every_99_days',
  'alle_neunundneunzig_tage': 'every_99_days',
  'كل_خمسه_وتلاتين_سنه_وست_شهور': 'every_426_months', 'كل_خمسة_وتلاتين_سنة_وست_شهور': 'every_426_months',
  'كل_خمسه_وثلاثين_سنه_وست_شهور': 'every_426_months', 'كل_خمسة_وثلاثين_سنة_وست_شهور': 'every_426_months',
  every_thirty_five_years_and_six_months: 'every_426_months',
  'alle_fünfunddreißig_jahre_und_sechs_monate': 'every_426_months',
};
const R108_TOK: Record<string, string> = {
  'قبضت_مبلغ_الحصه_التدريبيه_كاملا': 'paid', 'قبضت_مبلغ_الحصة_التدريبية_كاملا': 'paid',
  'استلمت_مبلغ_الحصه_التدريبيه_كاملا': 'paid', 'استلمت_مبلغ_الحصة_التدريبية_كاملا': 'paid',
  'قبضت_مبلغ_المحاضره_التدريبيه_كاملا': 'paid', 'قبضت_مبلغ_المحاضرة_التدريبية_كاملا': 'paid',
  'استلمت_مبلغ_المحاضره_التدريبيه_كاملا': 'paid', 'استلمت_مبلغ_المحاضرة_التدريبية_كاملا': 'paid',
  collected_the_training_session_amount_fully: 'paid',
  received_the_training_session_amount_completely: 'paid',
  collected_the_training_lecture_amount_fully: 'paid',
  received_the_training_lecture_amount_completely: 'paid',
  'trainingsstundenbetrag_vollständig_bekommen': 'paid',
  'trainingsvortragsbetrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتفهرستليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتفهرستليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتفهرستليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتبوبتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتبوبتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتبوبتليش_خالص': 'not_paid',
  session_money_has_still_not_been_indexed_for_me_at_all: 'not_paid',
  lesson_money_has_still_not_been_sectioned_for_me_at_all: 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_indexiert_worden': 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_gegliedert_worden': 'not_paid',
  'دفع_تسعه_وتلاتين_تمن_الحصه_بس': 'partial', 'دفع_تسعة_وتلاتين_تمن_الحصة_بس': 'partial',
  'دفع_تسعه_وثلاثين_تمن_الحصه_بس': 'partial', 'دفع_تسعة_وثلاثين_تمن_الحصة_بس': 'partial',
  paid_a_thirty_ninth_of_the_lesson_price: 'partial',
  'nur_ein_neununddreißigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_المجلس': 'present', 'حضر_من_لحظة_بداية_المجلس': 'present',
  present_from_the_moment_the_council_started: 'present',
  ab_dem_moment_des_ratsstarts_anwesend: 'present',
  'ما_حضرش_المجلس_النهارده_خالص': 'absent', 'ما_حضرش_المجلس_النهاردة_خالص': 'absent',
  did_not_attend_the_council_at_all_today: 'absent',
  'war_überhaupt_nicht_beim_heutigen_rat': 'absent',
  'درس_لايف_عبر_لايكي': 'online', 'حصه_لايف_عبر_لايكي': 'online',
  'حصة_لايف_عبر_لايكي': 'online', 'درس_مباشر_عبر_لايكي': 'online',
  'درس_لايف_علي_لايكي': 'online', 'درس_لايف_على_لايكي': 'online',
  live_lesson_via_likee: 'online',
  online_lesson_via_likee: 'online',
  'live_stunde_über_likee': 'online',
  'online_stunde_über_likee': 'online',
  'وجاهيه_في_مقر_المدرسه_الإستونيه': 'offline', 'وجاهية_في_مقر_المدرسة_الإستونية': 'offline',
  'حضوري_في_مقر_المدرسه_الإستونيه': 'offline', 'حضوري_في_مقر_المدرسة_الإستونية': 'offline',
  face_to_face_at_the_estonian_school: 'offline',
  'präsenz_in_der_estnischen_schule': 'offline',
  'وجاهيه_في_مقر_المدرسه_اللاتفيه': 'offline', 'وجاهية_في_مقر_المدرسة_اللاتفية': 'offline',
  'حضوري_في_مقر_المدرسه_اللاتفيه': 'offline', 'حضوري_في_مقر_المدرسة_اللاتفية': 'offline',
  face_to_face_at_the_latvian_school: 'offline',
  'präsenz_in_der_lettischen_schule': 'offline',
  'اتزاح_من_جدول_الحصص': 'cancelled',
  'اتزاح_من_الجدول': 'cancelled',
  was_shifted_off_the_schedule: 'cancelled',
  'aus_dem_stundenplan_verschoben_worden': 'cancelled',
  'اتدفع_من_جدول_الحصص': 'cancelled',
  'اتدفع_من_الجدول': 'cancelled',
  was_pushed_off_the_schedule: 'cancelled',
  'aus_dem_stundenplan_gedrängt_worden': 'cancelled',
  'جلسه_مجانيه_تماما': 'exempted', 'جلسة_مجانية_تماما': 'exempted',
  completely_free_session: 'exempted', wholly_free_session: 'exempted',
  'völlig_kostenlose_sitzung': 'exempted',
  'gänzlich_kostenlose_sitzung': 'exempted',
  'دخل_بيع_الأناشيد_الصوتيه': 'income', 'دخل_بيع_الأناشيد_الصوتية': 'income',
  'دخل_بيع_الاناشيد_الصوتيه': 'income', 'دخل_بيع_الاناشيد_الصوتية': 'income',
  audio_anthem_sales_income: 'income',
  'einnahmen_aus_verkauf_von_hörgesängen': 'income',
  'مصاريف_شراء_المبارد': 'expense',
  files_purchase_expenses: 'expense',
  'ausgaben_für_feilenkauf': 'expense',
  'كل_تسعه_وتسعين_شهر': 'every_99_months', 'كل_تسعة_وتسعين_شهر': 'every_99_months',
  every_ninety_nine_months: 'every_99_months',
  'alle_neunundneunzig_monate': 'every_99_months',
  'كل_تمانيه_وتسعين_يوم': 'every_98_days', 'كل_تمانية_وتسعين_يوم': 'every_98_days',
  'كل_ثمانيه_وتسعين_يوم': 'every_98_days', 'كل_ثمانية_وتسعين_يوم': 'every_98_days',
  every_ninety_eight_days: 'every_98_days',
  'alle_achtundneunzig_tage': 'every_98_days',
  'كل_أربعه_وتلاتين_سنه_وست_شهور': 'every_414_months', 'كل_أربعة_وتلاتين_سنة_وست_شهور': 'every_414_months',
  'كل_اربعه_وثلاثين_سنه_وست_شهور': 'every_414_months', 'كل_اربعة_وثلاثين_سنة_وست_شهور': 'every_414_months',
  every_thirty_four_years_and_six_months: 'every_414_months',
  'alle_vierunddreißig_jahre_und_sechs_monate': 'every_414_months',
};
// R107: قبضت مبلغ الحلقة/الدورة كاملا re-billed, لسه فلوس
// الحصة ما اتأرشفتليش/ما اتصنفتليش خالص owing, دفع تمانية
// وتلاتين تمن الحصة بس partial, حضر من لحظة بداية الحلقة
// present, ما حضرش الحلقة النهاردة خالص absent,
// درس لايف عبر بيجو online, وجاهية في مقر المدرسة
// الفنلندية/الآيسلندية offline, اتنحى/اتبعد من جدول الحصص
// cancelled, مجلس مجاني تماما exempt, دخل بيع
// الحكايات الصوتية/مصاريف شراء الشواكيش finance
// categories, كل تمانية وتسعين شهر/سبعة وتسعين
// يوم/تلاتة وتلاتين سنة وست شهور frequencies.
const R107_TOK: Record<string, string> = {
  'قبضت_مبلغ_الحلقه_كاملا': 'paid', 'قبضت_مبلغ_الحلقة_كاملا': 'paid',
  'استلمت_مبلغ_الحلقه_كاملا': 'paid', 'استلمت_مبلغ_الحلقة_كاملا': 'paid',
  'قبضت_مبلغ_الدوره_كاملا': 'paid', 'قبضت_مبلغ_الدورة_كاملا': 'paid',
  'استلمت_مبلغ_الدوره_كاملا': 'paid', 'استلمت_مبلغ_الدورة_كاملا': 'paid',
  collected_the_circle_amount_fully: 'paid',
  received_the_circle_amount_completely: 'paid',
  collected_the_course_amount_fully: 'paid',
  received_the_course_amount_completely: 'paid',
  'kreisbetrag_vollständig_bekommen': 'paid',
  'kursbetrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتأرشفتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتأرشفتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتأرشفتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتصنفتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتصنفتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتصنفتليش_خالص': 'not_paid',
  session_money_has_still_not_been_archived_for_me_at_all: 'not_paid',
  lesson_money_has_still_not_been_classified_for_me_at_all: 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_archiviert_worden': 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_klassifiziert_worden': 'not_paid',
  'دفع_تمانيه_وتلاتين_تمن_الحصه_بس': 'partial', 'دفع_تمانية_وتلاتين_تمن_الحصة_بس': 'partial',
  'دفع_ثمانيه_وثلاثين_تمن_الحصه_بس': 'partial', 'دفع_ثمانية_وثلاثين_تمن_الحصة_بس': 'partial',
  paid_a_thirty_eighth_of_the_lesson_price: 'partial',
  'nur_ein_achtunddreißigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_الحلقه': 'present', 'حضر_من_لحظة_بداية_الحلقة': 'present',
  present_from_the_moment_the_circle_started: 'present',
  ab_dem_moment_des_kreisstarts_anwesend: 'present',
  'ما_حضرش_الحلقه_النهارده_خالص': 'absent', 'ما_حضرش_الحلقة_النهاردة_خالص': 'absent',
  did_not_attend_the_circle_at_all_today: 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_runde': 'absent',
  'درس_لايف_عبر_بيجو': 'online', 'حصه_لايف_عبر_بيجو': 'online',
  'حصة_لايف_عبر_بيجو': 'online', 'درس_مباشر_عبر_بيجو': 'online',
  'درس_لايف_علي_بيجو': 'online', 'درس_لايف_على_بيجو': 'online',
  live_lesson_via_bigo: 'online',
  online_lesson_via_bigo: 'online',
  'live_stunde_über_bigo': 'online',
  'online_stunde_über_bigo': 'online',
  'وجاهيه_في_مقر_المدرسه_الفنلنديه': 'offline', 'وجاهية_في_مقر_المدرسة_الفنلندية': 'offline',
  'حضوري_في_مقر_المدرسه_الفنلنديه': 'offline', 'حضوري_في_مقر_المدرسة_الفنلندية': 'offline',
  face_to_face_at_the_finnish_school: 'offline',
  'präsenz_in_der_finnischen_schule': 'offline',
  'وجاهيه_في_مقر_المدرسه_الآيسلنديه': 'offline', 'وجاهية_في_مقر_المدرسة_الآيسلندية': 'offline',
  'حضوري_في_مقر_المدرسه_الآيسلنديه': 'offline', 'حضوري_في_مقر_المدرسة_الآيسلندية': 'offline',
  face_to_face_at_the_icelandic_school: 'offline',
  'präsenz_in_der_isländischen_schule': 'offline',
  'اتنحي_من_جدول_الحصص': 'cancelled', 'اتنحى_من_جدول_الحصص': 'cancelled',
  'اتنحي_من_الجدول': 'cancelled', 'اتنحى_من_الجدول': 'cancelled',
  was_stepped_aside_off_the_schedule: 'cancelled',
  'aus_dem_stundenplan_zurückgetreten_worden': 'cancelled',
  'اتبعد_من_جدول_الحصص': 'cancelled',
  'اتبعد_من_الجدول': 'cancelled',
  was_distanced_off_the_schedule: 'cancelled',
  'aus_dem_stundenplan_entfernt_worden': 'cancelled',
  'مجلس_مجاني_تماما': 'exempted',
  completely_free_council: 'exempted', wholly_free_council: 'exempted',
  'völlig_kostenloser_rat': 'exempted',
  'gänzlich_kostenloser_rat': 'exempted',
  'دخل_بيع_الحكايات_الصوتيه': 'income', 'دخل_بيع_الحكايات_الصوتية': 'income',
  audio_tale_sales_income: 'income',
  'einnahmen_aus_verkauf_von_hörmärchen': 'income',
  'مصاريف_شراء_الشواكيش': 'expense',
  hammers_purchase_expenses: 'expense',
  'ausgaben_für_hammerkauf': 'expense',
  'كل_تمانيه_وتسعين_شهر': 'every_98_months', 'كل_تمانية_وتسعين_شهر': 'every_98_months',
  'كل_ثمانيه_وتسعين_شهر': 'every_98_months', 'كل_ثمانية_وتسعين_شهر': 'every_98_months',
  every_ninety_eight_months: 'every_98_months',
  'alle_achtundneunzig_monate': 'every_98_months',
  'كل_سبعه_وتسعين_يوم': 'every_97_days', 'كل_سبعة_وتسعين_يوم': 'every_97_days',
  every_ninety_seven_days: 'every_97_days',
  'alle_siebenundneunzig_tage': 'every_97_days',
  'كل_تلاته_وتلاتين_سنه_وست_شهور': 'every_402_months', 'كل_تلاتة_وتلاتين_سنة_وست_شهور': 'every_402_months',
  'كل_ثلاثه_وثلاثين_سنه_وست_شهور': 'every_402_months', 'كل_ثلاثة_وثلاثين_سنة_وست_شهور': 'every_402_months',
  every_thirty_three_years_and_six_months: 'every_402_months',
  'alle_dreiunddreißig_jahre_und_sechs_monate': 'every_402_months',
};
// R106: قبضت مبلغ الملتقى/المنتدى كاملا re-billed, لسه فلوس
// الحصة ما اترصدتليش/ما اتوثقتليش خالص owing, دفع سبعة
// وتلاتين تمن الحصة بس partial, حضر من لحظة بداية التجمع
// present, ما حضرش التجمع النهاردة خالص absent,
// درس لايف عبر كيك online, وجاهية في مقر المدرسة
// النرويجية/الدنماركية offline, اتعزل من جدول الحصص
// cancelled, تجمع مجاني تماما exempt, دخل بيع
// الألغاز الصوتية/مصاريف شراء المقصات finance
// categories, كل سبعة وتسعين شهر/ستة وتسعين
// يوم/اتنين وتلاتين سنة وست شهور frequencies.
const R106_TOK: Record<string, string> = {
  'قبضت_مبلغ_الملتقي_كاملا': 'paid', 'قبضت_مبلغ_الملتقى_كاملا': 'paid',
  'استلمت_مبلغ_الملتقي_كاملا': 'paid', 'استلمت_مبلغ_الملتقى_كاملا': 'paid',
  'قبضت_مبلغ_المنتدي_كاملا': 'paid', 'قبضت_مبلغ_المنتدى_كاملا': 'paid',
  'استلمت_مبلغ_المنتدي_كاملا': 'paid', 'استلمت_مبلغ_المنتدى_كاملا': 'paid',
  collected_the_forum_amount_fully: 'paid',
  received_the_forum_amount_fully: 'paid',
  received_the_forum_amount_completely: 'paid',
  'forumsbetrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اترصدتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اترصدتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اترصدتليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_اتوثقتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتوثقتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتوثقتليش_خالص': 'not_paid',
  session_money_has_still_not_been_documented_for_me_at_all: 'not_paid',
  lesson_money_has_still_not_been_documented_for_me_at_all: 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_erfasst_worden': 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_dokumentiert_worden': 'not_paid',
  'دفع_سبعه_وتلاتين_تمن_الحصه_بس': 'partial', 'دفع_سبعة_وتلاتين_تمن_الحصة_بس': 'partial',
  'دفع_سبعه_وثلاثين_تمن_الحصه_بس': 'partial', 'دفع_سبعة_وثلاثين_تمن_الحصة_بس': 'partial',
  paid_a_thirty_seventh_of_the_lesson_price: 'partial',
  'nur_ein_siebenunddreißigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_التجمع': 'present', 'حضر_من_لحظة_بداية_التجمع': 'present',
  present_from_the_moment_the_assembly_started: 'present',
  ab_dem_moment_des_versammlungsstarts_anwesend: 'present',
  'ما_حضرش_التجمع_النهارده_خالص': 'absent', 'ما_حضرش_التجمع_النهاردة_خالص': 'absent',
  did_not_attend_the_assembly_at_all_today: 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_versammlung': 'absent',
  'درس_لايف_عبر_كيك': 'online', 'حصه_لايف_عبر_كيك': 'online',
  'حصة_لايف_عبر_كيك': 'online', 'درس_مباشر_عبر_كيك': 'online',
  'درس_لايف_علي_كيك': 'online', 'درس_لايف_على_كيك': 'online',
  live_lesson_via_kick: 'online',
  online_lesson_via_kick: 'online',
  'live_stunde_über_kick': 'online',
  'online_stunde_über_kick': 'online',
  'وجاهيه_في_مقر_المدرسه_النرويجيه': 'offline', 'وجاهية_في_مقر_المدرسة_النرويجية': 'offline',
  'حضوري_في_مقر_المدرسه_النرويجيه': 'offline', 'حضوري_في_مقر_المدرسة_النرويجية': 'offline',
  face_to_face_at_the_norwegian_school: 'offline',
  'präsenz_in_der_norwegischen_schule': 'offline',
  'وجاهيه_في_مقر_المدرسه_الدنماركيه': 'offline', 'وجاهية_في_مقر_المدرسة_الدنماركية': 'offline',
  'حضوري_في_مقر_المدرسه_الدنماركيه': 'offline', 'حضوري_في_مقر_المدرسة_الدنماركية': 'offline',
  face_to_face_at_the_danish_school: 'offline',
  'präsenz_in_der_dänischen_schule': 'offline',
  'اتعزل_من_جدول_الحصص': 'cancelled',
  'اتعزل_من_الجدول': 'cancelled',
  was_isolated_off_the_schedule: 'cancelled',
  'aus_dem_stundenplan_abgesondert_worden': 'cancelled',
  'تجمع_مجاني_تماما': 'exempted',
  completely_free_assembly: 'exempted', wholly_free_assembly: 'exempted',
  'völlig_kostenlose_versammlung': 'exempted',
  'gänzlich_kostenlose_versammlung': 'exempted',
  'دخل_بيع_الألغاز_الصوتيه': 'income', 'دخل_بيع_الألغاز_الصوتية': 'income',
  'دخل_بيع_الالغاز_الصوتيه': 'income', 'دخل_بيع_الالغاز_الصوتية': 'income',
  audio_puzzle_sales_income: 'income',
  'einnahmen_aus_verkauf_von_hörpuzzles': 'income',
  'مصاريف_شراء_المقصات': 'expense',
  scissors_purchase_expenses: 'expense',
  'ausgaben_für_scherenkauf': 'expense',
  'كل_سبعه_وتسعين_شهر': 'every_97_months', 'كل_سبعة_وتسعين_شهر': 'every_97_months',
  every_ninety_seven_months: 'every_97_months',
  'alle_siebenundneunzig_monate': 'every_97_months',
  'كل_سته_وتسعين_يوم': 'every_96_days', 'كل_ستة_وتسعين_يوم': 'every_96_days',
  every_ninety_six_days: 'every_96_days',
  'alle_sechsundneunzig_tage': 'every_96_days',
  'كل_اتنين_وتلاتين_سنه_وست_شهور': 'every_390_months', 'كل_اتنين_وتلاتين_سنة_وست_شهور': 'every_390_months',
  'كل_اثنين_وثلاثين_سنه_وست_شهور': 'every_390_months', 'كل_اثنين_وثلاثين_سنة_وست_شهور': 'every_390_months',
  every_thirty_two_years_and_six_months: 'every_390_months',
  'alle_zweiunddreißig_jahre_und_sechs_monate': 'every_390_months',
};
// R105: قبضت مبلغ المؤتمر كاملا re-billed, لسه فلوس
// الحصة ما اتحسبتليش خالص owing, دفع ستة وتلاتين
// تمن الحصة بس partial, حضر من لحظة بداية اللقاء
// present, ما حضرش اللقاء النهاردة خالص absent,
// درس لايف عبر بيريسكوب online, وجاهية في مقر
// المدرسة السويدية offline, اتسحب من جدول الحصص
// cancelled, لقاء مجاني تماما exempt, دخل بيع
// الاختبارات الصوتية/مصاريف شراء المثاقب finance
// categories, كل ستة وتسعين شهر/خمسة وتسعين
// يوم/واحد وتلاتين سنة وست شهور frequencies.
const R105_TOK: Record<string, string> = {
  'قبضت_مبلغ_المؤتمر_كاملا': 'paid',
  'استلمت_مبلغ_المؤتمر_كاملا': 'paid',
  collected_the_conference_amount_fully: 'paid',
  received_the_conference_amount_fully: 'paid',
  received_the_conference_amount_completely: 'paid',
  'konferenzbetrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتحسبتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتحسبتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتحسبتليش_خالص': 'not_paid',
  session_money_has_still_not_been_counted_for_me_at_all: 'not_paid',
  lesson_money_has_still_not_been_counted_for_me_at_all: 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_gezählt_worden': 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_gezählt_worden': 'not_paid',
  'دفع_سته_وتلاتين_تمن_الحصه_بس': 'partial', 'دفع_ستة_وتلاتين_تمن_الحصة_بس': 'partial',
  'دفع_سته_وثلاثين_تمن_الحصه_بس': 'partial', 'دفع_ستة_وثلاثين_تمن_الحصة_بس': 'partial',
  paid_a_thirty_sixth_of_the_lesson_price: 'partial',
  'nur_ein_sechsunddreißigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_اللقاء': 'present', 'حضر_من_لحظة_بداية_اللقاء': 'present',
  present_from_the_moment_the_rendezvous_started: 'present',
  ab_dem_moment_des_treffensstarts_anwesend: 'present',
  'ما_حضرش_اللقاء_النهارده_خالص': 'absent', 'ما_حضرش_اللقاء_النهاردة_خالص': 'absent',
  did_not_attend_the_rendezvous_at_all_today: 'absent',
  'war_überhaupt_nicht_bei_der_heutigen_zusammenkunft': 'absent',
  'درس_لايف_عبر_بيريسكوب': 'online', 'حصه_لايف_عبر_بيريسكوب': 'online',
  'حصة_لايف_عبر_بيريسكوب': 'online', 'درس_مباشر_عبر_بيريسكوب': 'online',
  'درس_لايف_علي_بيريسكوب': 'online', 'درس_لايف_على_بيريسكوب': 'online',
  live_lesson_via_periscope: 'online',
  online_lesson_via_periscope: 'online',
  'live_stunde_über_periscope': 'online',
  'online_stunde_über_periscope': 'online',
  'وجاهيه_في_مقر_المدرسه_السويديه': 'offline', 'وجاهية_في_مقر_المدرسة_السويدية': 'offline',
  'حضوري_في_مقر_المدرسه_السويديه': 'offline', 'حضوري_في_مقر_المدرسة_السويدية': 'offline',
  face_to_face_at_the_swedish_school: 'offline',
  'präsenz_in_der_schwedischen_schule': 'offline',
  'اتسحب_من_جدول_الحصص': 'cancelled',
  'اتسحب_من_الجدول': 'cancelled',
  was_withdrawn_off_the_schedule: 'cancelled',
  'aus_dem_stundenplan_herausgezogen_worden': 'cancelled',
  'لقاء_مجاني_تماما': 'exempted',
  completely_free_gathering: 'exempted', wholly_free_gathering: 'exempted',
  'völlig_kostenloses_treffen': 'exempted',
  'gänzlich_kostenloses_treffen': 'exempted',
  'دخل_بيع_الاختبارات_الصوتيه': 'income', 'دخل_بيع_الاختبارات_الصوتية': 'income',
  audio_test_sales_income: 'income',
  'einnahmen_aus_verkauf_von_hörtests': 'income',
  'مصاريف_شراء_المثاقب': 'expense',
  drill_purchase_expenses: 'expense',
  'ausgaben_für_bohrerkauf': 'expense',
  'كل_سته_وتسعين_شهر': 'every_96_months', 'كل_ستة_وتسعين_شهر': 'every_96_months',
  every_ninety_six_months: 'every_96_months',
  'alle_sechsundneunzig_monate': 'every_96_months',
  'كل_خمسه_وتسعين_يوم': 'every_95_days', 'كل_خمسة_وتسعين_يوم': 'every_95_days',
  every_ninety_five_days: 'every_95_days',
  'alle_fünfundneunzig_tage': 'every_95_days',
  'كل_واحد_وتلاتين_سنه_وست_شهور': 'every_378_months', 'كل_واحد_وتلاتين_سنة_وست_شهور': 'every_378_months',
  'كل_واحد_وثلاثين_سنه_وست_شهور': 'every_378_months', 'كل_واحد_وثلاثين_سنة_وست_شهور': 'every_378_months',
  every_thirty_one_years_and_six_months: 'every_378_months',
  'alle_einunddreißig_jahre_und_sechs_monate': 'every_378_months',
};
// R104: قبضت مبلغ القمة كاملا re-billed, لسه فلوس
// الحصة ما اتقيدتليش خالص owing, دفع خمسة وتلاتين
// تمن الحصة بس partial, حضر من لحظة بداية الاجتماع
// present, ما حضرش الاجتماع النهاردة خالص absent,
// درس لايف عبر ويرباي online, وجاهية في مقر
// المدرسة النمساوية offline, اتوقف من جدول الحصص
// cancelled, اجتماع مجاني تماما exempt, دخل بيع
// المسرحيات الصوتية/مصاريف شراء الأزاميل finance
// categories, كل خمسة وتسعين شهر/أربعة وتسعين
// يوم/تلاتين سنة وست شهور frequencies.
const R104_TOK: Record<string, string> = {
  'قبضت_مبلغ_القمه_كاملا': 'paid', 'قبضت_مبلغ_القمة_كاملا': 'paid',
  'استلمت_مبلغ_القمه_كاملا': 'paid', 'استلمت_مبلغ_القمة_كاملا': 'paid',
  collected_the_summit_amount_fully: 'paid',
  received_the_summit_amount_fully: 'paid',
  received_the_summit_amount_completely: 'paid',
  'gipfelbetrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتقيدتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتقيدتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتقيدتليش_خالص': 'not_paid',
  session_money_has_still_not_been_booked_for_me_at_all: 'not_paid',
  lesson_money_has_still_not_been_booked_for_me_at_all: 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_gebucht_worden': 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_gebucht_worden': 'not_paid',
  'دفع_خمسه_وتلاتين_تمن_الحصه_بس': 'partial', 'دفع_خمسة_وتلاتين_تمن_الحصة_بس': 'partial',
  'دفع_خمسه_وثلاثين_تمن_الحصه_بس': 'partial', 'دفع_خمسة_وثلاثين_تمن_الحصة_بس': 'partial',
  paid_a_thirty_fifth_of_the_lesson_price: 'partial',
  'nur_ein_fünfunddreißigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_الاجتماع': 'present', 'حضر_من_لحظة_بداية_الاجتماع': 'present',
  present_from_the_moment_the_meeting_started: 'present',
  ab_dem_moment_des_besprechungsstarts_anwesend: 'present',
  'ما_حضرش_الاجتماع_النهارده_خالص': 'absent', 'ما_حضرش_الاجتماع_النهاردة_خالص': 'absent',
  did_not_attend_the_meeting_at_all_today: 'absent',
  'war_überhaupt_nicht_in_der_heutigen_besprechung': 'absent',
  'درس_لايف_عبر_ويرباي': 'online', 'حصه_لايف_عبر_ويرباي': 'online',
  'حصة_لايف_عبر_ويرباي': 'online', 'درس_مباشر_عبر_ويرباي': 'online',
  'درس_لايف_علي_ويرباي': 'online', 'درس_لايف_على_ويرباي': 'online',
  live_lesson_via_whereby: 'online',
  online_lesson_via_whereby: 'online',
  'live_stunde_über_whereby': 'online',
  'online_stunde_über_whereby': 'online',
  'وجاهيه_في_مقر_المدرسه_النمساويه': 'offline', 'وجاهية_في_مقر_المدرسة_النمساوية': 'offline',
  'حضوري_في_مقر_المدرسه_النمساويه': 'offline', 'حضوري_في_مقر_المدرسة_النمساوية': 'offline',
  face_to_face_at_the_austrian_school: 'offline',
  'präsenz_in_der_österreichischen_schule': 'offline',
  'اتوقف_من_جدول_الحصص': 'cancelled',
  'اتوقف_من_الجدول': 'cancelled',
  was_stopped_off_the_schedule: 'cancelled',
  'aus_dem_stundenplan_gestoppt_worden': 'cancelled',
  'اجتماع_مجاني_تماما': 'exempted',
  completely_free_meeting: 'exempted', wholly_free_meeting: 'exempted',
  'völlig_kostenlose_besprechung': 'exempted',
  'gänzlich_kostenlose_besprechung': 'exempted',
  'دخل_بيع_المسرحيات_الصوتيه': 'income', 'دخل_بيع_المسرحيات_الصوتية': 'income',
  audio_play_sales_income: 'income',
  'einnahmen_aus_verkauf_von_hörspielen': 'income',
  'مصاريف_شراء_الأزاميل': 'expense', 'مصاريف_شراء_الازاميل': 'expense',
  chisel_purchase_expenses: 'expense',
  'ausgaben_für_meißelkauf': 'expense',
  'كل_خمسه_وتسعين_شهر': 'every_95_months', 'كل_خمسة_وتسعين_شهر': 'every_95_months',
  every_ninety_five_months: 'every_95_months',
  'alle_fünfundneunzig_monate': 'every_95_months',
  'كل_أربعه_وتسعين_يوم': 'every_94_days', 'كل_أربعة_وتسعين_يوم': 'every_94_days',
  'كل_اربعه_وتسعين_يوم': 'every_94_days', 'كل_اربعة_وتسعين_يوم': 'every_94_days',
  every_ninety_four_days: 'every_94_days',
  'alle_vierundneunzig_tage': 'every_94_days',
  'كل_تلاتين_سنه_وست_شهور': 'every_366_months', 'كل_تلاتين_سنة_وست_شهور': 'every_366_months',
  'كل_ثلاثين_سنه_وست_شهور': 'every_366_months', 'كل_ثلاثين_سنة_وست_شهور': 'every_366_months',
  every_thirty_years_and_six_months: 'every_366_months',
  'alle_dreißig_jahre_und_sechs_monate': 'every_366_months',
};
// R103: قبضت مبلغ الورشة كاملا re-billed, لسه فلوس
// الحصة ما اتسجلتليش خالص owing, دفع أربعة وتلاتين
// تمن الحصة بس partial, حضر من لحظة بداية القمة
// present, ما حضرش القمة النهاردة خالص absent,
// درس لايف عبر سلاك online, وجاهية في مقر
// المدرسة الأسترالية offline, اتكنسل من جدول الحصص
// cancelled, قمة مجانية تماما exempt, دخل بيع
// الروايات الصوتية/مصاريف شراء الكماشات finance
// categories, كل أربعة وتسعين شهر/تلاتة وتسعين
// يوم/تسعة وعشرين سنة وست شهور frequencies.
const R103_TOK: Record<string, string> = {
  'قبضت_مبلغ_الورشه_كاملا': 'paid', 'قبضت_مبلغ_الورشة_كاملا': 'paid',
  'استلمت_مبلغ_الورشه_كاملا': 'paid', 'استلمت_مبلغ_الورشة_كاملا': 'paid',
  collected_the_workshop_amount_fully: 'paid',
  received_the_workshop_amount_fully: 'paid',
  received_the_workshop_amount_completely: 'paid',
  'workshopbetrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_اتسجلتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتسجلتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتسجلتليش_خالص': 'not_paid',
  session_money_has_still_not_been_recorded_for_me_at_all: 'not_paid',
  lesson_money_has_still_not_been_recorded_for_me_at_all: 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_verbucht_worden': 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_verbucht_worden': 'not_paid',
  'دفع_أربعه_وتلاتين_تمن_الحصه_بس': 'partial', 'دفع_أربعة_وتلاتين_تمن_الحصة_بس': 'partial',
  'دفع_اربعه_وتلاتين_تمن_الحصه_بس': 'partial', 'دفع_اربعة_وتلاتين_تمن_الحصة_بس': 'partial',
  'دفع_أربعه_وثلاثين_تمن_الحصه_بس': 'partial', 'دفع_أربعة_وثلاثين_تمن_الحصة_بس': 'partial',
  paid_a_thirty_fourth_of_the_lesson_price: 'partial',
  'nur_ein_vierunddreißigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_القمه': 'present', 'حضر_من_لحظة_بداية_القمة': 'present',
  present_from_the_moment_the_summit_started: 'present',
  ab_dem_moment_des_gipfelstarts_anwesend: 'present',
  'ما_حضرش_القمه_النهارده_خالص': 'absent', 'ما_حضرش_القمة_النهاردة_خالص': 'absent',
  did_not_attend_the_summit_at_all_today: 'absent',
  'war_überhaupt_nicht_im_heutigen_gipfel': 'absent',
  'درس_لايف_عبر_سلاك': 'online', 'حصه_لايف_عبر_سلاك': 'online',
  'حصة_لايف_عبر_سلاك': 'online', 'درس_مباشر_عبر_سلاك': 'online',
  'درس_لايف_علي_سلاك': 'online', 'درس_لايف_على_سلاك': 'online',
  live_lesson_via_slack: 'online',
  online_lesson_via_slack: 'online',
  'live_stunde_über_slack': 'online',
  'online_stunde_über_slack': 'online',
  'وجاهيه_في_مقر_المدرسه_الأستراليه': 'offline', 'وجاهية_في_مقر_المدرسة_الأسترالية': 'offline',
  'حضوري_في_مقر_المدرسه_الأستراليه': 'offline', 'حضوري_في_مقر_المدرسة_الأسترالية': 'offline',
  face_to_face_at_the_australian_school: 'offline',
  'präsenz_in_der_australischen_schule': 'offline',
  'اتكنسل_من_جدول_الحصص': 'cancelled',
  'اتكنسل_من_الجدول': 'cancelled',
  was_cancelled_off_the_schedule: 'cancelled',
  'aus_dem_stundenplan_gecancelt_worden': 'cancelled',
  'قمه_مجانيه_تماما': 'exempted', 'قمة_مجانية_تماما': 'exempted',
  completely_free_summit: 'exempted', wholly_free_summit: 'exempted',
  'völlig_kostenloser_gipfel': 'exempted',
  'gänzlich_kostenloser_gipfel': 'exempted',
  'دخل_بيع_الروايات_الصوتيه': 'income', 'دخل_بيع_الروايات_الصوتية': 'income',
  audio_novel_sales_income: 'income',
  'einnahmen_aus_verkauf_von_audioromanen': 'income',
  'مصاريف_شراء_الكماشات': 'expense',
  pliers_purchase_expenses: 'expense',
  'ausgaben_für_zangenkauf': 'expense',
  'كل_أربعه_وتسعين_شهر': 'every_94_months', 'كل_أربعة_وتسعين_شهر': 'every_94_months',
  'كل_اربعه_وتسعين_شهر': 'every_94_months', 'كل_اربعة_وتسعين_شهر': 'every_94_months',
  every_ninety_four_months: 'every_94_months',
  'alle_vierundneunzig_monate': 'every_94_months',
  'كل_تلاته_وتسعين_يوم': 'every_93_days', 'كل_تلاتة_وتسعين_يوم': 'every_93_days',
  'كل_ثلاثه_وتسعين_يوم': 'every_93_days', 'كل_ثلاثة_وتسعين_يوم': 'every_93_days',
  every_ninety_three_days: 'every_93_days',
  'alle_dreiundneunzig_tage': 'every_93_days',
  'كل_تسعه_وعشرين_سنه_وست_شهور': 'every_354_months', 'كل_تسعة_وعشرين_سنة_وست_شهور': 'every_354_months',
  every_twenty_nine_years_and_six_months: 'every_354_months',
  alle_neunundzwanzig_jahre_und_sechs_monate: 'every_354_months',
};
// R102: قبضت مبلغ الندوة كاملا re-billed, لسه فلوس
// الحصة ما بانتليش خالص owing, دفع تلاتة وتلاتين
// تمن الحصة بس partial, حضر من لحظة بداية المنتدى
// present, ما حضرش المنتدى النهاردة خالص absent,
// درس لايف عبر بيج بلو باتن online, وجاهية في مقر
// المدرسة السويسرية offline, اترفع من جدول الحصص
// cancelled, منتدى مجاني تماما exempt, دخل بيع
// القصص الصوتية/مصاريف شراء المفكات finance
// categories, كل تلاتة وتسعين شهر/اتنين وتسعين
// يوم/تمانية وعشرين سنة وست شهور frequencies.
const R102_TOK: Record<string, string> = {
  'قبضت_مبلغ_الندوه_كاملا': 'paid', 'قبضت_مبلغ_الندوة_كاملا': 'paid',
  'استلمت_مبلغ_الندوه_كاملا': 'paid', 'استلمت_مبلغ_الندوة_كاملا': 'paid',
  collected_the_symposium_amount_fully: 'paid',
  received_the_symposium_amount_fully: 'paid',
  received_the_symposium_amount_completely: 'paid',
  'symposiumsbetrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_بانتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_بانتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_بانتليش_خالص': 'not_paid',
  session_money_has_still_not_appeared_for_me_at_all: 'not_paid',
  lesson_money_has_still_not_appeared_for_me_at_all: 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_erschienen': 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_erschienen': 'not_paid',
  'دفع_تلاته_وتلاتين_تمن_الحصه_بس': 'partial', 'دفع_تلاتة_وتلاتين_تمن_الحصة_بس': 'partial',
  'دفع_ثلاثه_وثلاثين_تمن_الحصه_بس': 'partial', 'دفع_ثلاثة_وثلاثين_تمن_الحصة_بس': 'partial',
  paid_a_thirty_third_of_the_lesson_price: 'partial',
  'nur_ein_dreiunddreißigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_المنتدي': 'present', 'حضر_من_لحظة_بداية_المنتدى': 'present',
  present_from_the_moment_the_forum_started: 'present',
  ab_dem_moment_des_forumstarts_anwesend: 'present',
  'ما_حضرش_المنتدي_النهارده_خالص': 'absent', 'ما_حضرش_المنتدى_النهاردة_خالص': 'absent',
  did_not_attend_the_forum_at_all_today: 'absent',
  'war_überhaupt_nicht_im_heutigen_forum': 'absent',
  'درس_لايف_عبر_بيج_بلو_باتن': 'online', 'حصه_لايف_عبر_بيج_بلو_باتن': 'online',
  'حصة_لايف_عبر_بيج_بلو_باتن': 'online', 'درس_مباشر_عبر_بيج_بلو_باتن': 'online',
  'درس_لايف_علي_بيج_بلو_باتن': 'online', 'درس_لايف_على_بيج_بلو_باتن': 'online',
  live_lesson_via_bigbluebutton: 'online',
  online_lesson_via_bigbluebutton: 'online',
  'live_stunde_über_bigbluebutton': 'online',
  'online_stunde_über_bigbluebutton': 'online',
  'وجاهيه_في_مقر_المدرسه_السويسريه': 'offline', 'وجاهية_في_مقر_المدرسة_السويسرية': 'offline',
  'حضوري_في_مقر_المدرسه_السويسريه': 'offline', 'حضوري_في_مقر_المدرسة_السويسرية': 'offline',
  face_to_face_at_the_swiss_school: 'offline',
  'präsenz_in_der_schweizer_schule': 'offline',
  'اترفع_من_جدول_الحصص': 'cancelled',
  'اترفع_من_الجدول': 'cancelled',
  was_lifted_off_the_schedule: 'cancelled',
  'aus_dem_stundenplan_herausgenommen_worden': 'cancelled',
  'منتدي_مجاني_تماما': 'exempted', 'منتدى_مجاني_تماما': 'exempted',
  completely_free_forum: 'exempted', wholly_free_forum: 'exempted',
  'völlig_kostenloses_forum': 'exempted',
  'gänzlich_kostenloses_forum': 'exempted',
  'دخل_بيع_القصص_الصوتيه': 'income', 'دخل_بيع_القصص_الصوتية': 'income',
  audio_story_sales_income: 'income',
  'einnahmen_aus_verkauf_von_audiogeschichten': 'income',
  'مصاريف_شراء_المفكات': 'expense',
  screwdriver_purchase_expenses: 'expense',
  'ausgaben_für_schraubendreherkauf': 'expense',
  'كل_تلاته_وتسعين_شهر': 'every_93_months', 'كل_تلاتة_وتسعين_شهر': 'every_93_months',
  'كل_ثلاثه_وتسعين_شهر': 'every_93_months', 'كل_ثلاثة_وتسعين_شهر': 'every_93_months',
  every_ninety_three_months: 'every_93_months',
  'alle_dreiundneunzig_monate': 'every_93_months',
  'كل_اتنين_وتسعين_يوم': 'every_92_days', 'كل_اثنين_وتسعين_يوم': 'every_92_days',
  every_ninety_two_days: 'every_92_days',
  'alle_zweiundneunzig_tage': 'every_92_days',
  'كل_تمانيه_وعشرين_سنه_وست_شهور': 'every_342_months', 'كل_تمانية_وعشرين_سنة_وست_شهور': 'every_342_months',
  'كل_ثمانيه_وعشرين_سنه_وست_شهور': 'every_342_months', 'كل_ثمانية_وعشرين_سنة_وست_شهور': 'every_342_months',
  every_twenty_eight_years_and_six_months: 'every_342_months',
  alle_achtundzwanzig_jahre_und_sechs_monate: 'every_342_months',
};
// R101: قبضت مبلغ المحاضرة كاملا re-billed, لسه فلوس
// الحصة ما ظهرتليش خالص owing, دفع اتنين وتلاتين
// تمن الحصة بس partial, حضر من لحظة بداية الملتقى
// present, ما حضرش الملتقى النهاردة خالص absent,
// درس لايف عبر جيتسي online, وجاهية في مقر
// المدرسة البلجيكية offline, انسحب من جدول الحصص
// cancelled, نشاط مجاني تماما exempt, دخل بيع
// الألعاب الصوتية/مصاريف شراء المطارق finance
// categories, كل اتنين وتسعين شهر/واحد وتسعين
// يوم/سبعة وعشرين سنة وست شهور frequencies.
const R101_TOK: Record<string, string> = {
  'قبضت_مبلغ_المحاضره_كاملا': 'paid', 'قبضت_مبلغ_المحاضرة_كاملا': 'paid',
  'استلمت_مبلغ_المحاضره_كاملا': 'paid', 'استلمت_مبلغ_المحاضرة_كاملا': 'paid',
  collected_the_seminar_amount_fully: 'paid',
  received_the_seminar_amount_fully: 'paid',
  received_the_seminar_amount_completely: 'paid',
  'seminarbetrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_ظهرتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_ظهرتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_ظهرتليش_خالص': 'not_paid',
  session_money_has_still_not_shown_up_for_me_at_all: 'not_paid',
  lesson_money_has_still_not_shown_up_for_me_at_all: 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_aufgetaucht': 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_aufgetaucht': 'not_paid',
  'دفع_اتنين_وتلاتين_تمن_الحصه_بس': 'partial', 'دفع_اتنين_وتلاتين_تمن_الحصة_بس': 'partial',
  'دفع_اثنين_وثلاثين_تمن_الحصه_بس': 'partial', 'دفع_اثنين_وثلاثين_تمن_الحصة_بس': 'partial',
  paid_a_thirty_second_of_the_lesson_price: 'partial',
  'nur_ein_zweiunddreißigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_الملتقي': 'present', 'حضر_من_لحظة_بداية_الملتقى': 'present',
  present_from_the_moment_the_gathering_started: 'present',
  ab_dem_moment_des_treffenstarts_anwesend: 'present',
  'ما_حضرش_الملتقي_النهارده_خالص': 'absent', 'ما_حضرش_الملتقى_النهاردة_خالص': 'absent',
  did_not_attend_the_gathering_at_all_today: 'absent',
  'war_überhaupt_nicht_im_heutigen_treffen': 'absent',
  'درس_لايف_عبر_جيتسي': 'online', 'حصه_لايف_عبر_جيتسي': 'online',
  'حصة_لايف_عبر_جيتسي': 'online', 'درس_مباشر_عبر_جيتسي': 'online',
  'درس_لايف_علي_جيتسي': 'online', 'درس_لايف_على_جيتسي': 'online',
  live_lesson_via_jitsi: 'online',
  online_lesson_via_jitsi: 'online',
  'live_stunde_über_jitsi': 'online',
  'online_stunde_über_jitsi': 'online',
  'وجاهيه_في_مقر_المدرسه_البلجيكيه': 'offline', 'وجاهية_في_مقر_المدرسة_البلجيكية': 'offline',
  'حضوري_في_مقر_المدرسه_البلجيكيه': 'offline', 'حضوري_في_مقر_المدرسة_البلجيكية': 'offline',
  face_to_face_at_the_belgian_school: 'offline',
  'präsenz_in_der_belgischen_schule': 'offline',
  'انسحب_من_جدول_الحصص': 'cancelled',
  'انسحب_من_الجدول': 'cancelled',
  was_withdrawn_from_the_schedule: 'cancelled',
  'aus_dem_stundenplan_zurückgezogen_worden': 'cancelled',
  'نشاط_مجاني_تماما': 'exempted',
  completely_free_activity: 'exempted', wholly_free_activity: 'exempted',
  'völlig_kostenlose_aktivität': 'exempted',
  'gänzlich_kostenlose_aktivität': 'exempted',
  'دخل_بيع_الألعاب_الصوتيه': 'income', 'دخل_بيع_الألعاب_الصوتية': 'income',
  audio_game_sales_income: 'income',
  'einnahmen_aus_verkauf_von_audiospielen': 'income',
  'مصاريف_شراء_المطارق': 'expense',
  hammer_purchase_expenses: 'expense',
  'ausgaben_für_hammerkauf': 'expense',
  'كل_اتنين_وتسعين_شهر': 'every_92_months', 'كل_اثنين_وتسعين_شهر': 'every_92_months',
  every_ninety_two_months: 'every_92_months',
  'alle_zweiundneunzig_monate': 'every_92_months',
  'كل_واحد_وتسعين_يوم': 'every_91_days',
  every_ninety_one_days: 'every_91_days',
  'alle_einundneunzig_tage': 'every_91_days',
  'كل_سبعه_وعشرين_سنه_وست_شهور': 'every_330_months', 'كل_سبعة_وعشرين_سنة_وست_شهور': 'every_330_months',
  every_twenty_seven_years_and_six_months: 'every_330_months',
  alle_siebenundzwanzig_jahre_und_sechs_monate: 'every_330_months',
};
// R100: قبضت مبلغ الجلسة كاملا re-billed, لسه فلوس
// الحصة ما نزلتليش خالص owing, دفع واحد وتلاتين
// تمن الحصة بس partial, حضر من لحظة بداية المؤتمر
// present, ما حضرش المؤتمر النهاردة خالص absent,
// درس لايف عبر هوبين online, وجاهية في مقر
// المدرسة الهولندية offline, انشطب من جدول الحصص
// cancelled, دورة مجانية تماما exempt, دخل بيع
// الإملاءات الصوتية/مصاريف شراء المناشير finance
// categories, كل واحد وتسعين شهر/تسعين يوم/ستة
// وعشرين سنة وست شهور frequencies.
const R100_TOK: Record<string, string> = {
  'قبضت_مبلغ_الجلسه_كاملا': 'paid', 'قبضت_مبلغ_الجلسة_كاملا': 'paid',
  'استلمت_مبلغ_الجلسه_كاملا': 'paid', 'استلمت_مبلغ_الجلسة_كاملا': 'paid',
  collected_the_lecture_amount_fully: 'paid',
  received_the_lecture_amount_fully: 'paid',
  received_the_lecture_amount_completely: 'paid',
  'vortragsbetrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_نزلتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_نزلتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_نزلتليش_خالص': 'not_paid',
  session_money_has_still_not_landed_with_me_at_all: 'not_paid',
  lesson_money_has_still_not_landed_with_me_at_all: 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_gelandet': 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_gelandet': 'not_paid',
  'دفع_واحد_وتلاتين_تمن_الحصه_بس': 'partial', 'دفع_واحد_وتلاتين_تمن_الحصة_بس': 'partial',
  'دفع_واحد_وثلاثين_تمن_الحصه_بس': 'partial', 'دفع_واحد_وثلاثين_تمن_الحصة_بس': 'partial',
  paid_a_thirty_first_of_the_lesson_price: 'partial',
  'nur_ein_einunddreißigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_المؤتمر': 'present', 'حضر_من_لحظة_بداية_المؤتمر': 'present',
  present_from_the_moment_the_conference_started: 'present',
  ab_dem_moment_des_konferenzstarts_anwesend: 'present',
  'ما_حضرش_المؤتمر_النهارده_خالص': 'absent', 'ما_حضرش_المؤتمر_النهاردة_خالص': 'absent',
  did_not_attend_the_conference_at_all_today: 'absent',
  'war_überhaupt_nicht_in_der_heutigen_konferenz': 'absent',
  'درس_لايف_عبر_هوبين': 'online', 'حصه_لايف_عبر_هوبين': 'online',
  'حصة_لايف_عبر_هوبين': 'online', 'درس_مباشر_عبر_هوبين': 'online',
  'درس_لايف_علي_هوبين': 'online', 'درس_لايف_على_هوبين': 'online',
  live_lesson_via_hopin: 'online',
  online_lesson_via_hopin: 'online',
  'live_stunde_über_hopin': 'online',
  'online_stunde_über_hopin': 'online',
  'وجاهيه_في_مقر_المدرسه_الهولنديه': 'offline', 'وجاهية_في_مقر_المدرسة_الهولندية': 'offline',
  'حضوري_في_مقر_المدرسه_الهولنديه': 'offline', 'حضوري_في_مقر_المدرسة_الهولندية': 'offline',
  face_to_face_at_the_dutch_school: 'offline',
  'präsenz_in_der_niederländischen_schule': 'offline',
  'انشطب_من_جدول_الحصص': 'cancelled',
  'انشطب_من_الجدول': 'cancelled',
  struck_off_the_schedule: 'cancelled',
  'aus_dem_stundenplan_herausgestrichen_worden': 'cancelled',
  'دوره_مجانيه_تماما': 'exempted', 'دورة_مجانية_تماما': 'exempted',
  'völlig_kostenloser_kurs': 'exempted',
  'دخل_بيع_الإملاءات_الصوتيه': 'income', 'دخل_بيع_الإملاءات_الصوتية': 'income',
  audio_dictation_sales_income: 'income',
  'einnahmen_aus_verkauf_von_audiodiktaten': 'income',
  'مصاريف_شراء_المناشير': 'expense',
  saw_purchase_expenses: 'expense',
  'ausgaben_für_sägekauf': 'expense',
  'كل_واحد_وتسعين_شهر': 'every_91_months',
  every_ninety_one_months: 'every_91_months',
  'alle_einundneunzig_monate': 'every_91_months',
  'كل_تسعين_يوم': 'every_90_days',
  every_ninety_days: 'every_90_days',
  'alle_neunzig_tage': 'every_90_days',
  'كل_سته_وعشرين_سنه_وست_شهور': 'every_318_months', 'كل_ستة_وعشرين_سنة_وست_شهور': 'every_318_months',
  every_twenty_six_years_and_six_months: 'every_318_months',
  alle_sechsundzwanzig_jahre_und_sechs_monate: 'every_318_months',
};
const R99_TOK: Record<string, string> = {
  'قبضت_مبلغ_الدرس_كاملا': 'paid',
  'استلمت_مبلغ_الدرس_كاملا': 'paid',
  collected_the_lesson_amount_fully: 'paid',
  received_the_session_amount_fully: 'paid',
  received_the_session_amount_completely: 'paid',
  'sitzungsbetrag_vollständig_bekommen': 'paid',
  'لسه_فلوس_الحصه_ما_جاتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_جاتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_جاتليش_خالص': 'not_paid',
  session_money_has_still_not_come_to_me_at_all: 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_eingetroffen': 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_eingetroffen': 'not_paid',
  'دفع_تلاتين_تمن_الحصه_بس': 'partial', 'دفع_تلاتين_تمن_الحصة_بس': 'partial',
  'دفع_ثلاثين_تمن_الحصه_بس': 'partial', 'دفع_ثلاثين_تمن_الحصة_بس': 'partial',
  paid_a_thirtieth_of_the_lesson_price: 'partial',
  'nur_ein_dreißigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_الورشه': 'present', 'حضر_من_لحظة_بداية_الورشة': 'present',
  present_from_the_moment_the_workshop_started: 'present',
  ab_dem_moment_des_workshopstarts_anwesend: 'present',
  'ما_حضرش_الورشه_النهارده_خالص': 'absent', 'ما_حضرش_الورشة_النهاردة_خالص': 'absent',
  did_not_attend_the_workshop_at_all_today: 'absent',
  'war_überhaupt_nicht_im_heutigen_workshop': 'absent',
  'درس_لايف_عبر_لايف_ستورم': 'online', 'حصه_لايف_عبر_لايف_ستورم': 'online',
  'حصة_لايف_عبر_لايف_ستورم': 'online', 'درس_مباشر_عبر_لايف_ستورم': 'online',
  'درس_لايف_علي_لايف_ستورم': 'online', 'درس_لايف_على_لايف_ستورم': 'online',
  live_lesson_via_livestorm: 'online',
  online_lesson_via_livestorm: 'online',
  'live_stunde_über_livestorm': 'online',
  'online_stunde_über_livestorm': 'online',
  'وجاهيه_في_مقر_المدرسه_الصينيه': 'offline', 'وجاهية_في_مقر_المدرسة_الصينية': 'offline',
  'حضوري_في_مقر_المدرسه_الصينيه': 'offline', 'حضوري_في_مقر_المدرسة_الصينية': 'offline',
  face_to_face_at_the_chinese_school: 'offline',
  'präsenz_in_der_chinesischen_schule': 'offline',
  'انمسح_من_جدول_الحصص': 'cancelled',
  'انمسح_من_الجدول': 'cancelled',
  was_wiped_off_the_schedule: 'cancelled',
  'aus_dem_stundenplan_gewischt_worden': 'cancelled',
  'حلقه_مجانيه_تماما': 'exempted', 'حلقة_مجانية_تماما': 'exempted',
  completely_free_circle: 'exempted', wholly_free_circle: 'exempted',
  'völlig_kostenloser_kreis': 'exempted',
  'gänzlich_kostenloser_kreis': 'exempted',
  'دخل_بيع_التلخيصات_الصوتيه': 'income', 'دخل_بيع_التلخيصات_الصوتية': 'income',
  audio_summary_sales_income: 'income',
  'einnahmen_aus_verkauf_von_audiozusammenfassungen': 'income',
  'مصاريف_شراء_المثلثات': 'expense',
  set_square_purchase_expenses: 'expense',
  'ausgaben_für_geodreieckkauf': 'expense',
  'كل_تسعين_شهر': 'every_90_months',
  every_ninety_months: 'every_90_months',
  'alle_neunzig_monate': 'every_90_months',
  'كل_تسعه_وتمانين_يوم': 'every_89_days', 'كل_تسعة_وتمانين_يوم': 'every_89_days',
  'كل_تسعه_وثمانين_يوم': 'every_89_days', 'كل_تسعة_وثمانين_يوم': 'every_89_days',
  every_eighty_nine_days: 'every_89_days',
  'alle_neunundachtzig_tage': 'every_89_days',
  'كل_خمسه_وعشرين_سنه_وست_شهور': 'every_306_months', 'كل_خمسة_وعشرين_سنة_وست_شهور': 'every_306_months',
  every_twenty_five_years_and_six_months: 'every_306_months',
  alle_fünfundzwanzig_jahre_und_sechs_monate: 'every_306_months',
};
const R98_TOK: Record<string, string> = {
  'استلمت_مبلغ_الدرس_بالكامل': 'paid',
  'قبضت_مبلغ_الدرس_بالكامل': 'paid',
  received_the_lesson_amount_fully: 'paid',
  received_the_lesson_amount_completely: 'paid',
  'stundenbetrag_vollständig_bekommen': 'paid',
  'stundenbetrag_vollständig_eingezogen': 'paid',
  'لسه_فلوس_الحصه_ما_وصلتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_وصلتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_وصلتليش_خالص': 'not_paid',
  session_money_has_still_not_reached_me_at_all: 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_angekommen': 'not_paid',
  'دفع_تسعه_وعشرين_تمن_الحصه_بس': 'partial', 'دفع_تسعة_وعشرين_تمن_الحصة_بس': 'partial',
  paid_a_twenty_ninth_of_the_lesson_price: 'partial',
  'nur_ein_neunundzwanzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_الندوه': 'present', 'حضر_من_لحظة_بداية_الندوة': 'present',
  present_from_the_moment_the_seminar_started: 'present',
  ab_dem_moment_des_seminarstarts_anwesend: 'present',
  'ما_حضرش_الندوه_النهارده_خالص': 'absent', 'ما_حضرش_الندوة_النهاردة_خالص': 'absent',
  did_not_attend_the_seminar_at_all_today: 'absent',
  'war_überhaupt_nicht_im_heutigen_seminar': 'absent',
  'درس_لايف_عبر_تشايم': 'online', 'حصه_لايف_عبر_تشايم': 'online',
  'حصة_لايف_عبر_تشايم': 'online', 'درس_مباشر_عبر_تشايم': 'online',
  'درس_لايف_علي_تشايم': 'online', 'درس_لايف_على_تشايم': 'online',
  live_lesson_via_chime: 'online',
  online_lesson_via_chime: 'online',
  'live_stunde_über_chime': 'online',
  'online_stunde_über_chime': 'online',
  'وجاهيه_في_مقر_المدرسه_الكوريه': 'offline', 'وجاهية_في_مقر_المدرسة_الكورية': 'offline',
  'حضوري_في_مقر_المدرسه_الكوريه': 'offline', 'حضوري_في_مقر_المدرسة_الكورية': 'offline',
  face_to_face_at_the_korean_school: 'offline',
  'präsenz_in_der_koreanischen_schule': 'offline',
  'انلغي_من_جدول_الحصص': 'cancelled', 'انلغى_من_جدول_الحصص': 'cancelled',
  'انلغي_من_الجدول': 'cancelled', 'انلغى_من_الجدول': 'cancelled',
  was_called_off_the_schedule: 'cancelled',
  'aus_dem_stundenplan_abgesagt_worden': 'cancelled',
  'ملتقي_مجاني_تماما': 'exempted', 'ملتقى_مجاني_تماما': 'exempted',
  completely_free_conference: 'exempted', wholly_free_conference: 'exempted',
  'völlig_kostenlose_konferenz': 'exempted',
  'gänzlich_kostenlose_konferenz': 'exempted',
  'دخل_بيع_المناقشات_الصوتيه': 'income', 'دخل_بيع_المناقشات_الصوتية': 'income',
  audio_discussion_sales_income: 'income',
  'einnahmen_aus_verkauf_von_audiodiskussionen': 'income',
  'مصاريف_شراء_المناقل': 'expense',
  protractor_purchase_expenses: 'expense',
  'ausgaben_für_winkelmesserkauf': 'expense',
  'كل_تسعه_وتمانين_شهر': 'every_89_months', 'كل_تسعة_وتمانين_شهر': 'every_89_months',
  'كل_تسعه_وثمانين_شهر': 'every_89_months', 'كل_تسعة_وثمانين_شهر': 'every_89_months',
  every_eighty_nine_months: 'every_89_months',
  'alle_neunundachtzig_monate': 'every_89_months',
  'كل_تمانيه_وتمانين_يوم': 'every_88_days', 'كل_تمانية_وتمانين_يوم': 'every_88_days',
  'كل_ثمانيه_وثمانين_يوم': 'every_88_days', 'كل_ثمانية_وثمانين_يوم': 'every_88_days',
  every_eighty_eight_days: 'every_88_days',
  'alle_achtundachtzig_tage': 'every_88_days',
  'كل_أربعه_وعشرين_سنه_وست_شهور': 'every_294_months', 'كل_أربعة_وعشرين_سنة_وست_شهور': 'every_294_months',
  every_twenty_four_years_and_six_months: 'every_294_months',
  alle_vierundzwanzig_jahre_und_sechs_monate: 'every_294_months',
};
const R97_TOK: Record<string, string> = {
  'قبضت_مبلغ_الحصه_بالكامل': 'paid', 'قبضت_مبلغ_الحصة_بالكامل': 'paid',
  collected_the_session_amount_fully: 'paid',
  collected_the_session_amount_in_full: 'paid',
  'sitzungsbetrag_vollständig_kassiert': 'paid',
  'sitzungsbetrag_vollständig_eingezogen': 'paid',
  'لسه_فلوس_الحصه_ما_اتبعتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتبعتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتبعتليش_خالص': 'not_paid',
  session_money_has_still_not_been_sent_to_me_at_all: 'not_paid',
  lesson_money_has_still_not_been_sent_to_me_at_all: 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_gesendet_worden': 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_gesendet_worden': 'not_paid',
  'دفع_تمانيه_وعشرين_تمن_الحصه_بس': 'partial', 'دفع_تمانية_وعشرين_تمن_الحصة_بس': 'partial',
  paid_a_twenty_eighth_of_the_lesson_price: 'partial',
  'nur_ein_achtundzwanzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_المحاضره': 'present', 'حضر_من_لحظة_بداية_المحاضرة': 'present',
  present_from_the_moment_the_lecture_started: 'present',
  ab_dem_moment_des_vorlesungsstarts_anwesend: 'present',
  'ما_حضرش_المحاضره_النهارده_خالص': 'absent', 'ما_حضرش_المحاضرة_النهاردة_خالص': 'absent',
  did_not_attend_the_lecture_at_all_today: 'absent',
  'war_überhaupt_nicht_in_der_heutigen_vorlesung': 'absent',
  'درس_لايف_عبر_جوتو': 'online', 'حصه_لايف_عبر_جوتو': 'online',
  'حصة_لايف_عبر_جوتو': 'online', 'درس_مباشر_عبر_جوتو': 'online',
  'درس_لايف_علي_جوتو': 'online', 'درس_لايف_على_جوتو': 'online',
  live_lesson_via_goto: 'online',
  online_lesson_via_goto: 'online',
  'live_stunde_über_goto': 'online',
  'online_stunde_über_goto': 'online',
  'وجاهيه_في_مقر_المدرسه_اليابانيه': 'offline', 'وجاهية_في_مقر_المدرسة_اليابانية': 'offline',
  'حضوري_في_مقر_المدرسه_اليابانيه': 'offline', 'حضوري_في_مقر_المدرسة_اليابانية': 'offline',
  face_to_face_at_the_japanese_school: 'offline',
  'präsenz_in_der_japanischen_schule': 'offline',
  'انشال_من_جدول_الحصص': 'cancelled',
  'انشال_من_الجدول': 'cancelled',
  was_taken_off_the_schedule: 'cancelled',
  'aus_dem_stundenplan_gestrichen_worden': 'cancelled',
  'معسكر_مجاني_تماما': 'exempted',
  completely_free_camp: 'exempted', wholly_free_camp: 'exempted',
  'völlig_kostenloses_camp': 'exempted',
  'gänzlich_kostenloses_camp': 'exempted',
  'دخل_بيع_الحوارات_الصوتيه': 'income', 'دخل_بيع_الحوارات_الصوتية': 'income',
  audio_dialogue_sales_income: 'income',
  'einnahmen_aus_verkauf_von_audiodialogen': 'income',
  'مصاريف_شراء_البراجل': 'expense',
  compass_purchase_expenses: 'expense',
  'ausgaben_für_zirkelkauf': 'expense',
  'كل_تمانيه_وتمانين_شهر': 'every_88_months', 'كل_تمانية_وتمانين_شهر': 'every_88_months',
  'كل_ثمانيه_وثمانين_شهر': 'every_88_months', 'كل_ثمانية_وثمانين_شهر': 'every_88_months',
  every_eighty_eight_months: 'every_88_months',
  'alle_achtundachtzig_monate': 'every_88_months',
  'كل_سبعه_وتمانين_يوم': 'every_87_days', 'كل_سبعة_وتمانين_يوم': 'every_87_days',
  'كل_سبعه_وثمانين_يوم': 'every_87_days', 'كل_سبعة_وثمانين_يوم': 'every_87_days',
  every_eighty_seven_days: 'every_87_days',
  'alle_siebenundachtzig_tage': 'every_87_days',
  'كل_تلاته_وعشرين_سنه_وست_شهور': 'every_282_months', 'كل_تلاتة_وعشرين_سنة_وست_شهور': 'every_282_months',
  every_twenty_three_years_and_six_months: 'every_282_months',
  alle_dreiundzwanzig_jahre_und_sechs_monate: 'every_282_months',
};
// R96: استلمت فلوس الحصة بالكامل re-billed, لسه فلوس
// الحصة ما اتحولتليش خالص owing, دفع سبعة وعشرين تمن
// الحصة بس partial, حضر من لحظة بداية الجلسة
// present, ما حضرش الجلسة النهاردة خالص absent, درس
// لايف عبر فونيج online, وجاهية في مقر المدرسة
// الإسبانية offline, انحذف من جدول الحصص
// cancelled, محاضرة مجانية تماما exempt, دخل بيع
// المحادثات الصوتية/مصاريف شراء المقالم finance
// categories, كل سبعة وتمانين شهر/ستة وتمانين
// يوم/اتنين وعشرين سنة وست شهور frequencies.
const R96_TOK: Record<string, string> = {
  'استلمت_فلوس_الحصه_بالكامل': 'paid', 'استلمت_فلوس_الحصة_بالكامل': 'paid',
  'قبضت_فلوس_الحصه_بالكامل': 'paid', 'قبضت_فلوس_الحصة_بالكامل': 'paid',
  collected_the_session_money_fully: 'paid',
  collected_the_session_money_in_full: 'paid',
  'sitzungsgeld_vollständig_kassiert': 'paid',
  'sitzungsgeld_vollständig_eingezogen': 'paid',
  'لسه_فلوس_الحصه_ما_اتحولتليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_اتحولتليش_خالص': 'not_paid',
  'لسه_فلوس_الدرس_ما_اتحولتليش_خالص': 'not_paid',
  session_money_has_still_not_been_transferred_to_me_at_all: 'not_paid',
  lesson_money_has_still_not_been_transferred_to_me_at_all: 'not_paid',
  'sitzungsgeld_ist_bei_mir_noch_gar_nicht_überwiesen_worden': 'not_paid',
  'stundengeld_ist_bei_mir_noch_gar_nicht_überwiesen_worden': 'not_paid',
  'دفع_سبعه_وعشرين_تمن_الحصه_بس': 'partial', 'دفع_سبعة_وعشرين_تمن_الحصة_بس': 'partial',
  paid_a_twenty_seventh_of_the_lesson_price: 'partial',
  'nur_ein_siebenundzwanzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_الجلسه': 'present', 'حضر_من_لحظة_بداية_الجلسة': 'present',
  present_from_the_moment_the_session_started: 'present',
  ab_dem_moment_des_sitzungsstarts_anwesend: 'present',
  'ما_حضرش_الجلسه_النهارده_خالص': 'absent', 'ما_حضرش_الجلسة_النهاردة_خالص': 'absent',
  did_not_attend_the_session_at_all_today: 'absent',
  'war_überhaupt_nicht_in_der_heutigen_sitzung': 'absent',
  'درس_لايف_عبر_فونيج': 'online', 'حصه_لايف_عبر_فونيج': 'online',
  'حصة_لايف_عبر_فونيج': 'online', 'درس_مباشر_عبر_فونيج': 'online',
  'درس_لايف_علي_فونيج': 'online', 'درس_لايف_على_فونيج': 'online',
  live_lesson_via_vonage: 'online',
  online_lesson_via_vonage: 'online',
  'live_stunde_über_vonage': 'online',
  'online_stunde_über_vonage': 'online',
  'وجاهيه_في_مقر_المدرسه_الإسبانيه': 'offline', 'وجاهية_في_مقر_المدرسة_الإسبانية': 'offline',
  'حضوري_في_مقر_المدرسه_الإسبانيه': 'offline', 'حضوري_في_مقر_المدرسة_الإسبانية': 'offline',
  face_to_face_at_the_spanish_school: 'offline',
  'präsenz_in_der_spanischen_schule': 'offline',
  'انحذف_من_جدول_الحصص': 'cancelled',
  'انحذف_من_الجدول': 'cancelled',
  was_erased_from_the_schedule: 'cancelled',
  'aus_dem_stundenplan_gelöscht_worden': 'cancelled',
  'محاضره_مجانيه_تماما': 'exempted', 'محاضرة_مجانية_تماما': 'exempted',
  completely_free_lecture: 'exempted', wholly_free_lecture: 'exempted',
  'völlig_kostenlose_vorlesung': 'exempted',
  'gänzlich_kostenlose_vorlesung': 'exempted',
  'دخل_بيع_المحادثات_الصوتيه': 'income', 'دخل_بيع_المحادثات_الصوتية': 'income',
  audio_conversation_sales_income: 'income',
  'einnahmen_aus_verkauf_von_audiogesprächen': 'income',
  'مصاريف_شراء_المقالم': 'expense',
  pencil_case_purchase_expenses: 'expense',
  'ausgaben_für_federmäppchenkauf': 'expense',
  'كل_سبعه_وتمانين_شهر': 'every_87_months', 'كل_سبعة_وتمانين_شهر': 'every_87_months',
  'كل_سبعه_وثمانين_شهر': 'every_87_months', 'كل_سبعة_وثمانين_شهر': 'every_87_months',
  every_eighty_seven_months: 'every_87_months',
  'alle_siebenundachtzig_monate': 'every_87_months',
  'كل_سته_وتمانين_يوم': 'every_86_days', 'كل_ستة_وتمانين_يوم': 'every_86_days',
  'كل_سته_وثمانين_يوم': 'every_86_days', 'كل_ستة_وثمانين_يوم': 'every_86_days',
  every_eighty_six_days: 'every_86_days',
  'alle_sechsundachtzig_tage': 'every_86_days',
  'كل_اتنين_وعشرين_سنه_وست_شهور': 'every_270_months', 'كل_اتنين_وعشرين_سنة_وست_شهور': 'every_270_months',
  every_twenty_two_years_and_six_months: 'every_270_months',
  alle_zweiundzwanzig_jahre_und_sechs_monate: 'every_270_months',
};
// R95: قبضت فلوس الدرس بالكامل re-billed, لسه فلوس
// الدرس ما وصلنيش خالص owing, دفع ستة وعشرين تمن
// الحصة بس partial, حضر من لحظة بداية الدرس
// present, ما حضرش الدرس النهاردة خالص absent, درس
// لايف عبر دايالباد online, وجاهية في مقر المدرسة
// الألمانية offline, اتلغى من جدول الحصص
// cancelled, ندوة مجانية تماما exempt, دخل بيع
// التدريبات الصوتية/مصاريف شراء المحايات finance
// categories, كل ستة وتمانين شهر/خمسة وتمانين
// يوم/واحد وعشرين سنة وست شهور frequencies.
const R95_TOK: Record<string, string> = {
  'قبضت_فلوس_الدرس_بالكامل': 'paid',
  'استلمت_فلوس_الدرس_بالكامل': 'paid',
  collected_the_lesson_money_fully: 'paid',
  'stundengeld_vollständig_kassiert': 'paid',
  'stundengeld_vollständig_eingezogen': 'paid',
  'لسه_فلوس_الدرس_ما_وصلنيش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_وصلنيش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_وصلنيش_خالص': 'not_paid',
  lesson_money_has_still_not_reached_me_at_all: 'not_paid',
  stundengeld_ist_bei_mir_noch_gar_nicht_angekommen: 'not_paid',
  'دفع_سته_وعشرين_تمن_الحصه_بس': 'partial', 'دفع_ستة_وعشرين_تمن_الحصة_بس': 'partial',
  paid_a_twenty_sixth_of_the_lesson_price: 'partial',
  'nur_ein_sechsundzwanzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_الدرس': 'present', 'حضر_من_لحظة_بداية_الدرس': 'present',
  present_from_the_moment_the_lesson_started: 'present',
  ab_dem_moment_des_stundenstarts_anwesend: 'present',
  'ما_حضرش_الدرس_النهارده_خالص': 'absent', 'ما_حضرش_الدرس_النهاردة_خالص': 'absent',
  did_not_attend_the_lesson_at_all_today: 'absent',
  'war_überhaupt_nicht_in_der_heutigen_stunde': 'absent',
  'درس_لايف_عبر_دايالباد': 'online', 'حصه_لايف_عبر_دايالباد': 'online',
  'حصة_لايف_عبر_دايالباد': 'online', 'درس_مباشر_عبر_دايالباد': 'online',
  'درس_لايف_علي_دايالباد': 'online', 'درس_لايف_على_دايالباد': 'online',
  live_lesson_via_dialpad: 'online',
  online_lesson_via_dialpad: 'online',
  'live_stunde_über_dialpad': 'online',
  'online_stunde_über_dialpad': 'online',
  'وجاهيه_في_مقر_المدرسه_الألمانيه': 'offline', 'وجاهية_في_مقر_المدرسة_الألمانية': 'offline',
  'حضوري_في_مقر_المدرسه_الألمانيه': 'offline', 'حضوري_في_مقر_المدرسة_الألمانية': 'offline',
  face_to_face_at_the_german_school: 'offline',
  'präsenz_in_der_deutschen_schule': 'offline',
  'اتلغي_من_جدول_الحصص': 'cancelled', 'اتلغى_من_جدول_الحصص': 'cancelled',
  'اتلغي_من_الجدول': 'cancelled', 'اتلغى_من_الجدول': 'cancelled',
  was_struck_off_the_schedule: 'cancelled',
  aus_dem_stundenplan_entfernt_worden: 'cancelled',
  'ندوه_مجانيه_تماما': 'exempted', 'ندوة_مجانية_تماما': 'exempted',
  completely_free_seminar: 'exempted', wholly_free_seminar: 'exempted',
  'völlig_kostenloses_seminar': 'exempted',
  'gänzlich_kostenloses_seminar': 'exempted',
  'دخل_بيع_التدريبات_الصوتيه': 'income', 'دخل_بيع_التدريبات_الصوتية': 'income',
  audio_drill_sales_income: 'income',
  'einnahmen_aus_verkauf_von_audioübungen': 'income',
  'مصاريف_شراء_المحايات': 'expense',
  eraser_purchase_expenses: 'expense',
  'ausgaben_für_radiergummikauf': 'expense',
  'كل_سته_وتمانين_شهر': 'every_86_months', 'كل_ستة_وتمانين_شهر': 'every_86_months',
  'كل_سته_وثمانين_شهر': 'every_86_months', 'كل_ستة_وثمانين_شهر': 'every_86_months',
  every_eighty_six_months: 'every_86_months',
  'alle_sechsundachtzig_monate': 'every_86_months',
  'كل_خمسه_وتمانين_يوم': 'every_85_days', 'كل_خمسة_وتمانين_يوم': 'every_85_days',
  'كل_خمسه_وثمانين_يوم': 'every_85_days', 'كل_خمسة_وثمانين_يوم': 'every_85_days',
  every_eighty_five_days: 'every_85_days',
  'alle_fünfundachtzig_tage': 'every_85_days',
  'كل_واحد_وعشرين_سنه_وست_شهور': 'every_258_months', 'كل_واحد_وعشرين_سنة_وست_شهور': 'every_258_months',
  every_twenty_one_years_and_six_months: 'every_258_months',
  alle_einundzwanzig_jahre_und_sechs_monate: 'every_258_months',
};
// R94: استلمت فلوس الدرس كاملة re-billed, لسه فلوس
// الدرس ما جاليش خالص owing, دفع خمسة وعشرين تمن
// الحصة بس partial, حضر من لحظة بداية الحصة
// present, ما حضرش الحصة النهاردة خالص absent, درس
// لايف عبر رينجسنترال online, وجاهية في مقر
// المدرسة الإيطالية offline, اتشطب من جدول الحصص
// cancelled, ورشة مجانية تماما exempt, دخل بيع
// المراجعات الصوتية/مصاريف شراء البرايات finance
// categories, كل خمسة وتمانين شهر/أربعة وتمانين
// يوم/عشرين سنة وست شهور frequencies.
const R94_TOK: Record<string, string> = {
  'استلمت_فلوس_الدرس_كامله': 'paid', 'استلمت_فلوس_الدرس_كاملة': 'paid',
  'قبضت_فلوس_الدرس_كامله': 'paid', 'قبضت_فلوس_الدرس_كاملة': 'paid',
  collected_the_lesson_money_completely: 'paid',
  'stundengeld_vollständig_erhalten': 'paid',
  stundengeld_komplett_erhalten: 'paid',
  'لسه_فلوس_الدرس_ما_جاليش_خالص': 'not_paid',
  'لسه_فلوس_الحصه_ما_جاليش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_جاليش_خالص': 'not_paid',
  lesson_money_has_still_not_come_to_me_at_all: 'not_paid',
  stundengeld_ist_bei_mir_immer_noch_gar_nicht_eingetroffen: 'not_paid',
  'دفع_خمسه_وعشرين_تمن_الحصه_بس': 'partial', 'دفع_خمسة_وعشرين_تمن_الحصة_بس': 'partial',
  paid_a_twenty_fifth_of_the_lesson_price: 'partial',
  'nur_ein_fünfundzwanzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_لحظه_بدايه_الحصه': 'present', 'حضر_من_لحظة_بداية_الحصة': 'present',
  present_from_the_moment_the_lesson_began: 'present',
  ab_dem_moment_des_stundenbeginns_anwesend: 'present',
  'ما_حضرش_الحصه_النهارده_خالص': 'absent', 'ما_حضرش_الحصة_النهاردة_خالص': 'absent',
  did_not_attend_the_lesson_today_at_all: 'absent',
  'war_heute_überhaupt_nicht_in_der_stunde': 'absent',
  'درس_لايف_عبر_رينجسنترال': 'online', 'حصه_لايف_عبر_رينجسنترال': 'online',
  'حصة_لايف_عبر_رينجسنترال': 'online', 'درس_مباشر_عبر_رينجسنترال': 'online',
  'درس_لايف_علي_رينجسنترال': 'online', 'درس_لايف_على_رينجسنترال': 'online',
  live_lesson_via_ringcentral: 'online',
  online_lesson_via_ringcentral: 'online',
  'live_stunde_über_ringcentral': 'online',
  'online_stunde_über_ringcentral': 'online',
  'وجاهيه_في_مقر_المدرسه_الإيطاليه': 'offline', 'وجاهية_في_مقر_المدرسة_الإيطالية': 'offline',
  'حضوري_في_مقر_المدرسه_الإيطاليه': 'offline', 'حضوري_في_مقر_المدرسة_الإيطالية': 'offline',
  face_to_face_at_the_italian_school: 'offline',
  'präsenz_in_der_italienischen_schule': 'offline',
  'اتشطب_من_جدول_الحصص': 'cancelled', 'اتشطب_من_الجدول': 'cancelled',
  was_struck_off_the_lesson_timetable: 'cancelled',
  aus_dem_stundenplan_durchgestrichen: 'cancelled',
  'ورشه_مجانيه_تماما': 'exempted', 'ورشة_مجانية_تماما': 'exempted',
  completely_free_workshop: 'exempted', wholly_free_workshop: 'exempted',
  'völlig_kostenloser_workshop': 'exempted',
  'gänzlich_kostenloser_workshop': 'exempted',
  'دخل_بيع_المراجعات_الصوتيه': 'income', 'دخل_بيع_المراجعات_الصوتية': 'income',
  audio_revision_sales_income: 'income',
  einnahmen_aus_verkauf_von_audiowiederholungen: 'income',
  'مصاريف_شراء_البرايات': 'expense',
  sharpener_purchase_expenses: 'expense',
  'ausgaben_für_anspitzerkauf': 'expense',
  'كل_خمسه_وتمانين_شهر': 'every_85_months', 'كل_خمسة_وتمانين_شهر': 'every_85_months',
  'كل_خمسه_وثمانين_شهر': 'every_85_months', 'كل_خمسة_وثمانين_شهر': 'every_85_months',
  every_eighty_five_months: 'every_85_months',
  'alle_fünfundachtzig_monate': 'every_85_months',
  'كل_أربعه_وتمانين_يوم': 'every_84_days', 'كل_أربعة_وتمانين_يوم': 'every_84_days',
  'كل_اربعه_وثمانين_يوم': 'every_84_days', 'كل_اربعة_وثمانين_يوم': 'every_84_days',
  every_eighty_four_days: 'every_84_days',
  alle_vierundachtzig_tage: 'every_84_days',
  'كل_عشرين_سنه_وست_شهور': 'every_246_months', 'كل_عشرين_سنة_وست_شهور': 'every_246_months',
  every_twenty_years_and_six_months: 'every_246_months',
  alle_zwanzig_jahre_und_sechs_monate: 'every_246_months',
};
// R93: قبضت مبلغ الحصة كاملة re-billed, لسه مبلغ
// الحصة ما وصلنيش خالص owing kin (AR already read
// R91 — ما جاليش/EN come/DE eingetroffen fresh),
// دفع أربعة وعشرين تمن الحصة بس partial, حضر من
// أول دقيقة في الحصة present kin (already read —
// DE von Anfang fresh), ما جاش الحصة النهاردة
// خالص absent, درس لايف عبر زوهو online, وجاهية
// في مقر المدرسة الفرنسية offline, اتمسح من جدول
// الحصص cancelled, تدريب مجاني تماما exempt kin
// (AR already read R89 — EN completely/DE völlig
// fresh), دخل بيع الشروحات الصوتية/مصاريف شراء
// المساطر finance categories, كل أربعة وتمانين
// شهر/تلاتة وتمانين يوم/تسعتاشر سنة وست شهور
// frequencies.
const R93_TOK: Record<string, string> = {
  'قبضت_مبلغ_الحصه_كامله': 'paid', 'قبضت_مبلغ_الحصة_كاملة': 'paid',
  collected_the_lesson_amount_completely: 'paid',
  collected_the_full_lesson_amount: 'paid',
  'stundenbetrag_gänzlich_kassiert': 'paid',
  'لسه_مبلغ_الحصه_ما_جاليش_خالص': 'not_paid', 'لسه_مبلغ_الحصة_ما_جاليش_خالص': 'not_paid',
  lesson_amount_has_still_not_come_to_me_at_all: 'not_paid',
  stundenbetrag_ist_bei_mir_immer_noch_gar_nicht_eingetroffen: 'not_paid',
  'دفع_أربعه_وعشرين_تمن_الحصه_بس': 'partial', 'دفع_أربعة_وعشرين_تمن_الحصة_بس': 'partial',
  'دفع_اربعه_وعشرين_تمن_الحصه_بس': 'partial', 'دفع_اربعة_وعشرين_تمن_الحصة_بس': 'partial',
  paid_a_twenty_fourth_of_the_lesson_price: 'partial',
  'nur_ein_vierundzwanzigstel_des_stundenpreises_bezahlt': 'partial',
  von_anfang_der_stunde_an_anwesend: 'present',
  'ما_جاش_الحصه_النهارده_خالص': 'absent', 'ما_جاش_الحصة_النهاردة_خالص': 'absent',
  never_came_to_the_lesson_today_at_all: 'absent',
  'kam_heute_überhaupt_nicht_zur_stunde': 'absent',
  'درس_لايف_عبر_زوهو': 'online', 'حصه_لايف_عبر_زوهو': 'online',
  'حصة_لايف_عبر_زوهو': 'online', 'درس_مباشر_عبر_زوهو': 'online',
  'درس_لايف_علي_زوهو': 'online', 'درس_لايف_على_زوهو': 'online',
  live_lesson_via_zoho: 'online',
  online_lesson_via_zoho: 'online',
  'live_stunde_über_zoho': 'online',
  'online_stunde_über_zoho': 'online',
  'وجاهيه_في_مقر_المدرسه_الفرنسيه': 'offline', 'وجاهية_في_مقر_المدرسة_الفرنسية': 'offline',
  'حضوري_في_مقر_المدرسه_الفرنسيه': 'offline', 'حضوري_في_مقر_المدرسة_الفرنسية': 'offline',
  face_to_face_at_the_french_school: 'offline',
  'präsenz_in_der_französischen_schule': 'offline',
  'اتمسح_من_جدول_الحصص': 'cancelled',
  was_erased_from_the_lesson_timetable: 'cancelled',
  aus_dem_stundenplan_ausradiert: 'cancelled',
  'تدريب_مجاني_تماما': 'exempted',
  completely_free_training: 'exempted',
  'völlig_kostenloses_training': 'exempted',
  'دخل_بيع_الشروحات_الصوتيه': 'income', 'دخل_بيع_الشروحات_الصوتية': 'income',
  audio_explanation_sales_income: 'income',
  'einnahmen_aus_verkauf_von_audioerklärungen': 'income',
  'مصاريف_شراء_المساطر': 'expense',
  ruler_purchase_expenses: 'expense',
  'ausgaben_für_linealkauf': 'expense',
  'كل_أربعه_وتمانين_شهر': 'every_84_months', 'كل_أربعة_وتمانين_شهر': 'every_84_months',
  'كل_اربعه_وثمانين_شهر': 'every_84_months', 'كل_اربعة_وثمانين_شهر': 'every_84_months',
  every_eighty_four_months: 'every_84_months',
  alle_vierundachtzig_monate: 'every_84_months',
  'كل_تلاته_وتمانين_يوم': 'every_83_days', 'كل_تلاتة_وتمانين_يوم': 'every_83_days',
  'كل_ثلاثه_وثمانين_يوم': 'every_83_days', 'كل_ثلاثة_وثمانين_يوم': 'every_83_days',
  every_eighty_three_days: 'every_83_days',
  alle_dreiundachtzig_tage: 'every_83_days',
  'كل_تسعتاشر_سنه_وست_شهور': 'every_234_months', 'كل_تسعتاشر_سنة_وست_شهور': 'every_234_months',
  every_nineteen_years_and_six_months: 'every_234_months',
  alle_neunzehn_jahre_und_sechs_monate: 'every_234_months',
};
const R92_TOK: Record<string, string> = {
  'استلمت_مبلغ_الحصه_كامله': 'paid', 'استلمت_مبلغ_الحصة_كاملة': 'paid',
  received_the_lesson_amount_in_full: 'paid',
  stundenbetrag_komplett_erhalten: 'paid',
  'لسه_مبلغ_الحصه_ما_وصلنيش_أبدا': 'not_paid', 'لسه_مبلغ_الحصة_ما_وصلنيش_أبدا': 'not_paid',
  lesson_amount_has_still_never_reached_me_at_all: 'not_paid',
  stundenbetrag_ist_bei_mir_immer_noch_nie_angekommen: 'not_paid',
  'دفع_تلاته_وعشرين_تمن_الحصه_بس': 'partial', 'دفع_تلاتة_وعشرين_تمن_الحصة_بس': 'partial',
  'دفع_ثلاثه_وعشرين_تمن_الحصه_بس': 'partial', 'دفع_ثلاثة_وعشرين_تمن_الحصة_بس': 'partial',
  paid_a_twenty_third_of_the_lesson_price: 'partial',
  'nur_ein_dreiundzwanzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_أول_ثانيه_في_الحصه': 'present', 'حضر_من_أول_ثانية_في_الحصة': 'present',
  present_from_the_first_second_of_the_lesson: 'present',
  ab_der_ersten_sekunde_der_stunde_anwesend: 'present',
  'ما_طلعش_في_الحصه_النهارده_خالص': 'absent', 'ما_طلعش_في_الحصة_النهاردة_خالص': 'absent',
  never_turned_up_in_the_lesson_today_at_all: 'absent',
  'tauchte_heute_überhaupt_nicht_in_der_stunde_auf': 'absent',
  'erschien_heute_überhaupt_nicht_im_unterricht': 'absent',
  'درس_لايف_عبر_جوتوميتينج': 'online', 'حصه_لايف_عبر_جوتوميتينج': 'online',
  'حصة_لايف_عبر_جوتوميتينج': 'online', 'درس_مباشر_عبر_جوتوميتينج': 'online',
  'درس_لايف_علي_جوتوميتينج': 'online', 'درس_لايف_على_جوتوميتينج': 'online',
  'درس_لايف_عبر_جوتو_ميتينج': 'online',
  live_lesson_via_gotomeeting: 'online',
  online_lesson_via_gotomeeting: 'online',
  'live_stunde_über_gotomeeting': 'online',
  'online_stunde_über_gotomeeting': 'online',
  'وجاهيه_في_مقر_المدرسه_الكنديه': 'offline', 'وجاهية_في_مقر_المدرسة_الكندية': 'offline',
  'حضوري_في_مقر_المدرسه_الكنديه': 'offline', 'حضوري_في_مقر_المدرسة_الكندية': 'offline',
  face_to_face_at_the_canadian_school: 'offline',
  'präsenz_in_der_kanadischen_schule': 'offline',
  'اتحذف_من_جدول_الحصص': 'cancelled', 'اتحذف_من_الجدول': 'cancelled',
  was_removed_from_the_lesson_timetable: 'cancelled',
  was_deleted_from_the_timetable: 'cancelled',
  aus_dem_stundenplan_entfernt: 'cancelled',
  'aus_dem_stundenplan_gelöscht': 'cancelled',
  'منحه_مجانيه_تماما': 'exempted', 'منحة_مجانية_تماما': 'exempted',
  completely_free_grant: 'exempted', wholly_free_grant: 'exempted',
  'gänzlich_kostenloses_stipendium': 'exempted',
  'völlig_kostenloses_stipendium': 'exempted',
  'دخل_بيع_الدروس_الصوتيه': 'income', 'دخل_بيع_الدروس_الصوتية': 'income',
  audio_lesson_sales_income: 'income',
  einnahmen_aus_verkauf_von_audiostunden: 'income',
  'مصاريف_شراء_الأقلام_الحبر': 'expense',
  ink_pen_purchase_expenses: 'expense',
  'ausgaben_für_tintenstiftkauf': 'expense',
  'ausgaben_für_füllerkauf': 'expense',
  'كل_تلاته_وتمانين_شهر': 'every_83_months', 'كل_تلاتة_وتمانين_شهر': 'every_83_months',
  'كل_ثلاثه_وثمانين_شهر': 'every_83_months', 'كل_ثلاثة_وثمانين_شهر': 'every_83_months',
  every_eighty_three_months: 'every_83_months',
  alle_dreiundachtzig_monate: 'every_83_months',
  'كل_اتنين_وتمانين_يوم': 'every_82_days', 'كل_اتنين_وثمانين_يوم': 'every_82_days',
  every_eighty_two_days: 'every_82_days',
  alle_zweiundachtzig_tage: 'every_82_days',
  'كل_تمنتاشر_سنه_وست_شهور': 'every_222_months', 'كل_تمنتاشر_سنة_وست_شهور': 'every_222_months',
  'كل_ثمانتاشر_سنه_وست_شهور': 'every_222_months', 'كل_ثمانتاشر_سنة_وست_شهور': 'every_222_months',
  every_eighteen_years_and_six_months: 'every_222_months',
  alle_achtzehn_jahre_und_sechs_monate: 'every_222_months',
};
// R91: قبضت مبلغ الحصة كامل re-billed, لسه مبلغ
// الحصة ما وصلنيش خالص owing (لسه تمن الحصة ما
// وصلنيش أبدا already read R89 — neighbour), دفع
// اتنين وعشرين تمن الحصة بس partial, حضر من أول
// دقيقة في الحصة present (حضر من أول لحظة R89 kin),
// ما بانش في الحصة النهاردة خالص absent, درس لايف
// عبر بلوجينز online, وجاهية في مقر المدرسة
// الأمريكية offline, اتشال من الجدول cancelled
// (already read — DE herausgenommen fresh), برنامج
// مجاني تماما exempt, دخل بيع المحاضرات الصوتية/
// مصاريف شراء الطباشير finance categories, كل اتنين
// وتمانين شهر/واحد وتمانين يوم/سبعتاشر سنة وست
// شهور frequencies.
const R91_TOK: Record<string, string> = {
  'قبضت_مبلغ_الحصه_كامل': 'paid', 'قبضت_مبلغ_الحصة_كامل': 'paid',
  collected_the_lesson_amount_in_full: 'paid',
  stundenbetrag_komplett_kassiert: 'paid',
  'لسه_مبلغ_الحصه_ما_وصلنيش_خالص': 'not_paid', 'لسه_مبلغ_الحصة_ما_وصلنيش_خالص': 'not_paid',
  lesson_amount_has_still_not_reached_me_at_all: 'not_paid',
  stundenbetrag_ist_bei_mir_noch_gar_nicht_angekommen: 'not_paid',
  stundenbetrag_ist_bei_mir_noch_nie_angekommen: 'not_paid',
  'دفع_اتنين_وعشرين_تمن_الحصه_بس': 'partial', 'دفع_اتنين_وعشرين_تمن_الحصة_بس': 'partial',
  paid_a_twenty_second_of_the_lesson_price: 'partial',
  'nur_ein_zweiundzwanzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_أول_دقيقه_في_الحصه': 'present', 'حضر_من_أول_دقيقة_في_الحصة': 'present',
  present_from_the_first_minute_of_the_lesson: 'present',
  ab_der_ersten_minute_der_stunde_anwesend: 'present',
  'ما_بانش_في_الحصه_النهارده_خالص': 'absent', 'ما_بانش_في_الحصة_النهاردة_خالص': 'absent',
  never_showed_up_in_the_lesson_today_at_all: 'absent',
  'tauchte_heute_überhaupt_nicht_im_unterricht_auf': 'absent',
  'درس_لايف_عبر_بلوجينز': 'online', 'حصه_لايف_عبر_بلوجينز': 'online',
  'حصة_لايف_عبر_بلوجينز': 'online', 'درس_مباشر_عبر_بلوجينز': 'online',
  'درس_لايف_علي_بلوجينز': 'online', 'درس_لايف_على_بلوجينز': 'online',
  live_lesson_via_bluejeans: 'online',
  online_lesson_via_bluejeans: 'online',
  'live_stunde_über_bluejeans': 'online',
  'online_stunde_über_bluejeans': 'online',
  'وجاهيه_في_مقر_المدرسه_الأمريكيه': 'offline', 'وجاهية_في_مقر_المدرسة_الأمريكية': 'offline',
  'حضوري_في_مقر_المدرسه_الأمريكيه': 'offline', 'حضوري_في_مقر_المدرسة_الأمريكية': 'offline',
  face_to_face_at_the_american_school: 'offline',
  'präsenz_in_der_amerikanischen_schule': 'offline',
  'اتشال_من_الجدول': 'cancelled', 'اتشال_من_جدول_الحصص': 'cancelled',
  was_taken_off_the_timetable: 'cancelled',
  aus_dem_stundenplan_herausgenommen: 'cancelled',
  'برنامج_مجاني_تماما': 'exempted',
  wholly_free_program: 'exempted', wholly_free_programme: 'exempted',
  'gänzlich_kostenloses_programm': 'exempted',
  'دخل_بيع_المحاضرات_الصوتيه': 'income', 'دخل_بيع_المحاضرات_الصوتية': 'income',
  audio_lecture_sales_income: 'income',
  einnahmen_aus_verkauf_von_audiovorlesungen: 'income',
  'مصاريف_شراء_الطباشير': 'expense',
  chalk_purchase_expenses: 'expense',
  'ausgaben_für_kreidekauf': 'expense',
  'كل_اتنين_وتمانين_شهر': 'every_82_months', 'كل_اتنين_وثمانين_شهر': 'every_82_months',
  every_eighty_two_months: 'every_82_months',
  alle_zweiundachtzig_monate: 'every_82_months',
  'كل_واحد_وتمانين_يوم': 'every_81_days', 'كل_واحد_وثمانين_يوم': 'every_81_days',
  every_eighty_one_days: 'every_81_days',
  alle_einundachtzig_tage: 'every_81_days',
  'كل_سبعتاشر_سنه_وست_شهور': 'every_210_months', 'كل_سبعتاشر_سنة_وست_شهور': 'every_210_months',
  every_seventeen_years_and_six_months: 'every_210_months',
  alle_siebzehn_jahre_und_sechs_monate: 'every_210_months',
};
// R90: استلمت مبلغ الحصة كامل re-billed, لسه فلوس
// الحصة ما وصلتنيش أبدا owing, دفع واحد وعشرين تمن
// الحصة بس partial, حضر من أول ثانية في الحصة
// present, درس لايف عبر ويبيكس online, وجاهية في
// مقر المدرسة البريطانية offline, اتمسح من الجدول
// cancelled, كورس مجاني تماما exempt, دخل بيع
// الحصص المسجلة/مصاريف شراء الحبر finance
// categories, كل واحد وتمانين شهر/ستاشر سنة وست
// شهور frequencies.
const R90_TOK: Record<string, string> = {
  'استلمت_مبلغ_الحصه_كامل': 'paid', 'استلمت_مبلغ_الحصة_كامل': 'paid',
  'لسه_فلوس_الحصه_ما_وصلتنيش_أبدا': 'not_paid', 'لسه_فلوس_الحصة_ما_وصلتنيش_أبدا': 'not_paid',
  lesson_money_has_still_never_reached_me: 'not_paid',
  'stundengeld_ist_bei_mir_noch_nie_angekommen': 'not_paid',
  'دفع_واحد_وعشرين_تمن_الحصه_بس': 'partial', 'دفع_واحد_وعشرين_تمن_الحصة_بس': 'partial',
  paid_a_twenty_first_of_the_lesson_price: 'partial',
  'nur_ein_einundzwanzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_أول_ثانيه_في_الحصه': 'present', 'حضر_من_أول_ثانية_في_الحصة': 'present',
  present_from_the_first_second_of_the_lesson: 'present',
  ab_der_ersten_sekunde_im_unterricht_anwesend: 'present',
  'درس_لايف_عبر_ويبيكس': 'online', 'حصه_لايف_عبر_ويبيكس': 'online',
  'حصة_لايف_عبر_ويبيكس': 'online',
  'درس_لايف_علي_ويبيكس': 'online', 'درس_لايف_على_ويبيكس': 'online',
  online_lesson_via_webex: 'online',
  'online_stunde_über_webex': 'online',
  'وجاهيه_في_مقر_المدرسه_البريطانيه': 'offline', 'وجاهية_في_مقر_المدرسة_البريطانية': 'offline',
  'حضوري_في_مقر_المدرسه_البريطانيه': 'offline', 'حضوري_في_مقر_المدرسة_البريطانية': 'offline',
  face_to_face_at_the_british_school: 'offline',
  'präsenz_in_der_britischen_schule': 'offline',
  'اتمسح_من_الجدول': 'cancelled',
  'كورس_مجاني_تماما': 'exempted',
  wholly_free_course: 'exempted',
  'gänzlich_kostenloser_kurs': 'exempted',
  'دخل_بيع_الحصص_المسجله': 'income', 'دخل_بيع_الحصص_المسجلة': 'income',
  recorded_lesson_sales_income: 'income',
  'einnahmen_aus_verkauf_aufgezeichneter_stunden': 'income',
  'مصاريف_شراء_الحبر': 'expense',
  ink_purchase_expenses: 'expense',
  'ausgaben_für_tintenkauf': 'expense',
  'كل_واحد_وتمانين_شهر': 'every_81_months', 'كل_واحد_وثمانين_شهر': 'every_81_months',
  every_eighty_one_months: 'every_81_months',
  alle_einundachtzig_monate: 'every_81_months',
  'كل_ستاشر_سنه_وست_شهور': 'every_198_months', 'كل_ستاشر_سنة_وست_شهور': 'every_198_months',
  every_sixteen_years_and_six_months: 'every_198_months',
  alle_sechzehn_jahre_und_sechs_monate: 'every_198_months',
};
// R89: قبضت فلوس الحصة كاملة re-billed, لسه تمن
// الحصة ما وصلنيش أبدا owing, دفع عشرين تمن الحصة
// بس partial, حضر من أول لحظة في الحصة present, ما
// جاش درس النهاردة خالص absent, درس لايف عبر
// مايكروسوفت تيمز online, وجاهية في مقر المدرسة
// الدولية offline, اتشطب من الجدول الزمني cancelled,
// تدريب مجاني تماما exempt, دخل بيع الملخصات
// الصوتية/مصاريف شراء الورق finance categories, كل
// تمانين شهر/تسعة وسبعين يوم/خمستاشر سنة وست شهور
// frequencies.
const R89_TOK: Record<string, string> = {
  'قبضت_فلوس_الحصه_كامله': 'paid', 'قبضت_فلوس_الحصة_كاملة': 'paid',
  collected_the_lesson_money_in_full: 'paid',
  'unterrichtsgeld_vollständig_kassiert': 'paid',
  'لسه_تمن_الحصه_ما_وصلنيش_أبدا': 'not_paid', 'لسه_تمن_الحصة_ما_وصلنيش_أبدا': 'not_paid',
  lesson_price_has_still_never_reached_me: 'not_paid',
  'stundenpreis_ist_bei_mir_noch_nie_angekommen': 'not_paid',
  'دفع_عشرين_تمن_الحصه_بس': 'partial', 'دفع_عشرين_تمن_الحصة_بس': 'partial',
  paid_a_twentieth_of_the_lesson_price: 'partial',
  'nur_ein_zwanzigstel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_أول_لحظه_في_الحصه': 'present', 'حضر_من_أول_لحظة_في_الحصة': 'present',
  present_from_the_first_moment_of_the_lesson: 'present',
  ab_dem_ersten_moment_im_unterricht_anwesend: 'present',
  'ما_جاش_درس_النهارده_خالص': 'absent', 'ما_جاش_درس_النهاردة_خالص': 'absent',
  never_came_to_todays_lesson_at_all: 'absent',
  'kam_heute_überhaupt_nicht_zum_unterricht': 'absent',
  'درس_لايف_عبر_مايكروسوفت_تيمز': 'online', 'حصه_لايف_عبر_مايكروسوفت_تيمز': 'online',
  'حصة_لايف_عبر_مايكروسوفت_تيمز': 'online', 'درس_مباشر_عبر_مايكروسوفت_تيمز': 'online',
  'درس_لايف_علي_مايكروسوفت_تيمز': 'online', 'درس_لايف_على_مايكروسوفت_تيمز': 'online',
  live_lesson_via_microsoft_teams: 'online',
  online_lesson_via_microsoft_teams: 'online',
  'live_stunde_über_microsoft_teams': 'online',
  'online_stunde_über_microsoft_teams': 'online',
  'وجاهيه_في_مقر_المدرسه_الدوليه': 'offline', 'وجاهية_في_مقر_المدرسة_الدولية': 'offline',
  'حضوري_في_مقر_المدرسه_الدوليه': 'offline', 'حضوري_في_مقر_المدرسة_الدولية': 'offline',
  face_to_face_at_the_international_school: 'offline',
  'präsenz_in_der_internationalen_schule': 'offline',
  'اتشطب_من_الجدول_الزمني': 'cancelled',
  was_struck_off_the_timetable: 'cancelled',
  'aus_dem_stundenplan_gestrichen': 'cancelled',
  'تدريب_مجاني_تماما': 'exempted',
  wholly_free_training: 'exempted',
  'gänzlich_kostenloses_training': 'exempted',
  'دخل_بيع_الملخصات_الصوتيه': 'income', 'دخل_بيع_الملخصات_الصوتية': 'income',
  audio_summary_sales_income: 'income',
  'einnahmen_aus_audiozusammenfassungsverkauf': 'income',
  'مصاريف_شراء_الورق': 'expense',
  paper_purchase_expenses: 'expense',
  'ausgaben_für_papierkauf': 'expense',
  'كل_تمانين_شهر': 'every_80_months', 'كل_ثمانين_شهر': 'every_80_months',
  every_eighty_months: 'every_80_months',
  alle_achtzig_monate: 'every_80_months',
  'كل_تسعه_وسبعين_يوم': 'every_79_days', 'كل_تسعة_وسبعين_يوم': 'every_79_days',
  every_seventy_nine_days: 'every_79_days',
  'alle_neunundsiebzig_tage': 'every_79_days',
  'كل_خمستاشر_سنه_وست_شهور': 'every_186_months', 'كل_خمستاشر_سنة_وست_شهور': 'every_186_months',
  every_fifteen_years_and_six_months: 'every_186_months',
  alle_fünfzehn_jahre_und_sechs_monate: 'every_186_months',
};
// R88: استلمت فلوس الحصة كاملة re-billed, لسه مبلغ
// الحصة ما وصلنيش أبدا owing, دفع تسعتاشر تمن الحصة
// بس partial, حضر من أول دقيقة في الدرس present, ما
// طلعش في درس النهاردة خالص absent, درس لايف عبر
// جوجل ميت online, وجاهية في مقر المدرسة الأهلية
// offline, اتحذف من الجدول الزمني cancelled, تعليم
// مجاني تماما exempt, دخل بيع المراجعات/مصاريف شراء
// الدفاتر finance categories, كل تسعة وسبعين شهر/
// تمانية وسبعين يوم/أربعتاشر سنة وست شهور frequencies.
const R88_TOK: Record<string, string> = {
  'استلمت_فلوس_الحصه_كامله': 'paid', 'استلمت_فلوس_الحصة_كاملة': 'paid',
  received_the_lesson_money_in_full: 'paid',
  'unterrichtsgeld_vollständig_erhalten': 'paid',
  'لسه_مبلغ_الحصه_ما_وصلنيش_أبدا': 'not_paid', 'لسه_مبلغ_الحصة_ما_وصلنيش_أبدا': 'not_paid',
  lesson_amount_has_still_never_reached_me: 'not_paid',
  'unterrichtsbetrag_ist_bei_mir_noch_nie_angekommen': 'not_paid',
  'دفع_تسعتاشر_تمن_الحصه_بس': 'partial', 'دفع_تسعتاشر_تمن_الحصة_بس': 'partial',
  paid_a_nineteenth_of_the_lesson_price: 'partial',
  'nur_ein_neunzehntel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_أول_دقيقه_في_الدرس': 'present', 'حضر_من_أول_دقيقة_في_الدرس': 'present',
  present_from_minute_one_of_the_lesson: 'present',
  ab_der_ersten_minute_im_unterricht_anwesend: 'present',
  'ما_طلعش_في_درس_النهارده_خالص': 'absent', 'ما_طلعش_في_درس_النهاردة_خالص': 'absent',
  never_came_up_in_todays_lesson_at_all: 'absent',
  'blieb_dem_unterricht_heute_völlig_fern': 'absent',
  'درس_لايف_عبر_جوجل_ميت': 'online', 'حصه_لايف_عبر_جوجل_ميت': 'online',
  'حصة_لايف_عبر_جوجل_ميت': 'online', 'درس_مباشر_عبر_جوجل_ميت': 'online',
  'درس_لايف_علي_جوجل_ميت': 'online', 'درس_لايف_على_جوجل_ميت': 'online',
  live_lesson_via_google_meet: 'online',
  online_lesson_via_google_meet: 'online',
  'live_stunde_über_google_meet': 'online',
  'online_stunde_über_google_meet': 'online',
  'وجاهيه_في_مقر_المدرسه_الأهليه': 'offline', 'وجاهية_في_مقر_المدرسة_الأهلية': 'offline',
  'حضوري_في_مقر_المدرسه_الأهليه': 'offline', 'حضوري_في_مقر_المدرسة_الأهلية': 'offline',
  face_to_face_at_the_private_community_school: 'offline',
  'präsenz_in_der_privaten_gemeinschaftsschule': 'offline',
  'اتحذف_من_الجدول_الزمني': 'cancelled',
  was_deleted_off_the_timetable: 'cancelled',
  'aus_dem_stundenplan_herausgelöscht': 'cancelled',
  'تعليم_مجاني_تماما': 'exempted',
  wholly_free_schooling: 'exempted',
  'gänzlich_kostenlose_bildung': 'exempted',
  'دخل_بيع_المراجعات': 'income',
  revision_sales_income: 'income', review_sales_income: 'income',
  'einnahmen_aus_wiederholungsverkauf': 'income',
  'مصاريف_شراء_الدفاتر': 'expense',
  notebook_purchase_expenses: 'expense',
  'ausgaben_für_heftkauf': 'expense',
  'كل_تسعه_وسبعين_شهر': 'every_79_months', 'كل_تسعة_وسبعين_شهر': 'every_79_months',
  every_seventy_nine_months: 'every_79_months',
  alle_neunundsiebzig_monate: 'every_79_months',
  'كل_تمانيه_وسبعين_يوم': 'every_78_days', 'كل_تمانية_وسبعين_يوم': 'every_78_days',
  every_seventy_eight_days: 'every_78_days',
  'alle_achtundsiebzig_tage': 'every_78_days',
  'كل_أربعتاشر_سنه_وست_شهور': 'every_174_months', 'كل_أربعتاشر_سنة_وست_شهور': 'every_174_months',
  every_fourteen_years_and_six_months: 'every_174_months',
  alle_vierzehn_jahre_und_sechs_monate: 'every_174_months',
};
// R87: وصلتني فلوس الحصة كلها re-billed, لسه فلوس
// الحصة ما وصلتنيش خالص owing, دفع تمنتاشر تمن الحصة
// بس partial, حضر من أول ثانية في الدرس present, ما
// بانش في درس النهاردة خالص absent, درس لايف عبر زوم
// ميتينج online, وجاهية في مقر المعهد الخاص offline,
// اتلغى من الجدول الزمني cancelled, منحة مجانية تماما
// exempt, دخل بيع التدريبات/مصاريف شراء الألوان finance
// categories, كل تمانية وسبعين شهر/سبعة وسبعين يوم/
// تلتاشر سنة وست شهور frequencies.
const R87_TOK: Record<string, string> = {
  'وصلتني_فلوس_الحصه_كلها': 'paid', 'وصلتني_فلوس_الحصة_كلها': 'paid',
  all_the_lesson_money_reached_me: 'paid',
  'das_ganze_unterrichtsgeld_ist_bei_mir_angekommen': 'paid',
  'لسه_فلوس_الحصه_ما_وصلتنيش_خالص': 'not_paid', 'لسه_فلوس_الحصة_ما_وصلتنيش_خالص': 'not_paid',
  lesson_money_still_has_not_reached_me_at_all: 'not_paid',
  'unterrichtsgeld_ist_bei_mir_noch_gar_nicht_angekommen': 'not_paid',
  'دفع_تمنتاشر_تمن_الحصه_بس': 'partial', 'دفع_تمنتاشر_تمن_الحصة_بس': 'partial',
  paid_an_eighteenth_of_the_lesson_price: 'partial',
  'nur_ein_achtzehntel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_أول_ثانيه_في_الدرس': 'present', 'حضر_من_أول_ثانية_في_الدرس': 'present',
  was_present_from_the_first_second_of_the_lesson: 'present',
  war_ab_der_ersten_sekunde_des_unterrichts_anwesend: 'present',
  'ما_بانش_في_درس_النهارده_خالص': 'absent', 'ما_بانش_في_درس_النهاردة_خالص': 'absent',
  never_turned_up_in_todays_lesson_at_all: 'absent',
  'tauchte_heute_im_unterricht_überhaupt_nicht_auf': 'absent',
  'درس_لايف_عبر_زوم_ميتينج': 'online', 'حصه_لايف_عبر_زوم_ميتينج': 'online',
  'حصة_لايف_عبر_زوم_ميتينج': 'online', 'درس_مباشر_عبر_زوم_ميتينج': 'online',
  'درس_لايف_علي_زوم_ميتينج': 'online', 'درس_لايف_على_زوم_ميتينج': 'online',
  live_lesson_via_zoom_meeting: 'online',
  online_lesson_via_zoom_meeting: 'online',
  'live_stunde_über_zoom_meeting': 'online',
  'online_stunde_über_zoom_meeting': 'online',
  'وجاهيه_في_مقر_المعهد_الخاص': 'offline', 'وجاهية_في_مقر_المعهد_الخاص': 'offline',
  'حضوري_في_مقر_المعهد_الخاص': 'offline',
  face_to_face_at_the_private_institute: 'offline',
  'präsenz_im_privaten_institut': 'offline',
  'اتلغي_من_الجدول_الزمني': 'cancelled', 'اتلغى_من_الجدول_الزمني': 'cancelled',
  was_struck_off_the_timetable: 'cancelled',
  'aus_dem_stundenplan_gestrichen': 'cancelled',
  'منحه_مجانيه_تماما': 'exempted', 'منحة_مجانية_تماما': 'exempted',
  totally_free_scholarship: 'exempted',
  'völlig_kostenloses_stipendium': 'exempted',
  'دخل_بيع_التدريبات': 'income',
  exercise_sales_income: 'income', training_sales_income: 'income',
  'einnahmen_aus_übungsverkauf': 'income',
  'مصاريف_شراء_الألوان': 'expense',
  colour_purchase_expenses: 'expense', color_purchase_expenses: 'expense',
  'ausgaben_für_farbenkauf': 'expense',
  'كل_تمانيه_وسبعين_شهر': 'every_78_months', 'كل_تمانية_وسبعين_شهر': 'every_78_months',
  every_seventy_eight_months: 'every_78_months',
  alle_achtundsiebzig_monate: 'every_78_months',
  'كل_سبعه_وسبعين_يوم': 'every_77_days', 'كل_سبعة_وسبعين_يوم': 'every_77_days',
  every_seventy_seven_days: 'every_77_days',
  'alle_siebenundsiebzig_tage': 'every_77_days',
  'كل_تلتاشر_سنه_وست_شهور': 'every_162_months', 'كل_تلتاشر_سنة_وست_شهور': 'every_162_months',
  every_thirteen_years_and_six_months: 'every_162_months',
  alle_dreizehn_jahre_und_sechs_monate: 'every_162_months',
};
const R86_TOK: Record<string, string> = {
  'قبضت_فلوس_الحصه_كلها': 'paid', 'قبضت_فلوس_الحصة_كلها': 'paid',
  collected_all_the_lesson_money: 'paid',
  'das_ganze_unterrichtsgeld_einkassiert': 'paid',
  'فلوس_الحصه_وصلتني_كلها': 'paid', 'فلوس_الحصة_وصلتني_كلها': 'paid',
  lesson_money_reached_me_in_full: 'paid',
  'unterrichtsgeld_ist_bei_mir_vollständig_angekommen': 'paid',
  'لسه_تمن_الحصه_ما_وصلنيش_خالص': 'not_paid', 'لسه_تمن_الحصة_ما_وصلنيش_خالص': 'not_paid',
  lesson_price_still_has_not_reached_me_at_all: 'not_paid',
  'stundenpreis_ist_bei_mir_noch_gar_nicht_angekommen': 'not_paid',
  'دفع_سبعتاشر_تمن_الحصه_بس': 'partial', 'دفع_سبعتاشر_تمن_الحصة_بس': 'partial',
  paid_a_seventeenth_of_the_lesson_price: 'partial',
  'nur_ein_siebzehntel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_أول_لحظه_في_الدرس': 'present', 'حضر_من_أول_لحظة_في_الدرس': 'present',
  was_present_from_the_first_moment_of_the_lesson: 'present',
  war_ab_dem_ersten_moment_des_unterrichts_anwesend: 'present',
  'ما_ظهرش_في_درس_النهارده_خالص': 'absent', 'ما_ظهرش_في_درس_النهاردة_خالص': 'absent',
  never_showed_up_in_todays_lesson_at_all: 'absent',
  'kam_heute_überhaupt_nicht_zum_unterricht': 'absent',
  'درس_لايف_عبر_ديسكورد': 'online',
  live_lesson_via_discord: 'online',
  'live_stunde_über_discord': 'online',
  'وجاهيه_في_مقر_الأكاديميه_الخاصه': 'offline', 'وجاهية_في_مقر_الأكاديمية_الخاصة': 'offline',
  face_to_face_at_the_private_academy: 'offline',
  'präsenz_in_der_privaten_akademie': 'offline',
  'اتمسح_من_الجدول_الزمني': 'cancelled',
  was_erased_from_the_timetable: 'cancelled',
  'aus_dem_stundenplan_gelöscht': 'cancelled',
  'دراسه_مجانيه_تماما': 'exempted', 'دراسة_مجانية_تماما': 'exempted',
  totally_free_studying: 'exempted',
  'völlig_kostenloses_lernen': 'exempted',
  'دخل_بيع_الاختبارات': 'income',
  test_sales_income: 'income',
  einnahmen_aus_testverkauf: 'income',
  'مصاريف_شراء_الكراسات': 'expense',
  notebook_purchase_expenses: 'expense',
  'ausgaben_für_heftekauf': 'expense',
  'كل_سبعه_وسبعين_شهر': 'every_77_months', 'كل_سبعة_وسبعين_شهر': 'every_77_months',
  every_seventy_seven_months: 'every_77_months',
  'alle_siebenundsiebzig_monate': 'every_77_months',
  'كل_سته_وسبعين_يوم': 'every_76_days', 'كل_ستة_وسبعين_يوم': 'every_76_days',
  every_seventy_six_days: 'every_76_days',
  'alle_sechsundsiebzig_tage': 'every_76_days',
  'كل_اتناشر_سنه_وست_شهور': 'every_150_months', 'كل_اتناشر_سنة_وست_شهور': 'every_150_months',
  every_twelve_years_and_six_months: 'every_150_months',
  'alle_zwölf_jahre_und_sechs_monate': 'every_150_months',
};
// R85: استلمت فلوس الحصة كلها/مبلغ الحصة وصلني كامل
// re-billed, لسه مبلغ الحصة ما وصلش خالص owing, دفع
// ستاشر تمن الحصة بس partial, حضر من أول دقيقة في
// الدرس present, never appeared in todays lesson at all
// absent, درس لايف عبر سكايب online, حضوري في مقر
// المدرسة الخاصة offline, اتحذف من الجدول الزمني
// cancelled, تعليم مجاني تماما exempt, دخل بيع
// الأسئلة/مصاريف شراء الأقلام finance categories, كل
// ستة وسبعين شهر/خمسة وسبعين يوم/حداشر سنة وست شهور
// frequencies.
const R85_TOK: Record<string, string> = {
  'استلمت_فلوس_الحصه_كلها': 'paid', 'استلمت_فلوس_الحصة_كلها': 'paid',
  received_all_the_lesson_money: 'paid',
  'gesamtes_unterrichtsgeld_erhalten': 'paid',
  'مبلغ_الحصه_وصلني_كامل': 'paid', 'مبلغ_الحصة_وصلني_كامل': 'paid',
  lesson_amount_reached_me_in_full: 'paid',
  'unterrichtsbetrag_ist_bei_mir_vollständig_angekommen': 'paid',
  'لسه_مبلغ_الحصه_ما_وصلش_خالص': 'not_paid', 'لسه_مبلغ_الحصة_ما_وصلش_خالص': 'not_paid',
  lesson_amount_still_has_not_reached_me_at_all: 'not_paid',
  'unterrichtsbetrag_ist_bei_mir_noch_gar_nicht_angekommen': 'not_paid',
  'دفع_ستاشر_تمن_الحصه_بس': 'partial', 'دفع_ستاشر_تمن_الحصة_بس': 'partial',
  paid_a_sixteenth_of_the_lesson_price: 'partial',
  'nur_ein_sechzehntel_des_stundenpreises_bezahlt': 'partial',
  'حضر_من_أول_دقيقه_في_الدرس': 'present', 'حضر_من_أول_دقيقة_في_الدرس': 'present',
  was_present_from_the_first_minute_of_the_lesson: 'present',
  war_ab_der_ersten_minute_des_unterrichts_anwesend: 'present',
  never_appeared_in_todays_lesson_at_all: 'absent',
  tauchte_heute_im_unterricht_gar_nicht_auf: 'absent',
  'درس_لايف_عبر_سكايب': 'online',
  live_lesson_via_skype: 'online',
  'live_stunde_über_skype': 'online',
  'حضوري_في_مقر_المدرسه_الخاصه': 'offline', 'حضوري_في_مقر_المدرسة_الخاصة': 'offline',
  face_to_face_at_the_private_school: 'offline',
  'präsenz_in_der_privaten_schule': 'offline',
  'اتحذف_من_الجدول_الزمني': 'cancelled',
  removed_from_the_timetable_entirely: 'cancelled',
  aus_dem_stundenplan_entfernt: 'cancelled',
  'تعليم_مجاني_تماما': 'exempted',
  totally_free_schooling: 'exempted',
  'völlig_kostenlose_bildung': 'exempted',
  'دخل_بيع_الأسئله': 'income', 'دخل_بيع_الأسئلة': 'income',
  question_sales_income: 'income',
  einnahmen_aus_fragenverkauf: 'income',
  'مصاريف_شراء_الأقلام': 'expense',
  pen_purchase_expenses: 'expense',
  'ausgaben_für_stiftekauf': 'expense',
  'كل_سته_وسبعين_شهر': 'every_76_months', 'كل_ستة_وسبعين_شهر': 'every_76_months',
  every_seventy_six_months: 'every_76_months',
  'alle_sechsundsiebzig_monate': 'every_76_months',
  'كل_خمسه_وسبعين_يوم': 'every_75_days', 'كل_خمسة_وسبعين_يوم': 'every_75_days',
  every_seventy_five_days: 'every_75_days',
  'alle_fünfundsiebzig_tage': 'every_75_days',
  'كل_حداشر_سنه_وست_شهور': 'every_138_months', 'كل_حداشر_سنة_وست_شهور': 'every_138_months',
  every_eleven_years_and_six_months: 'every_138_months',
  alle_elf_jahre_und_sechs_monate: 'every_138_months',
};
// R84: قبضت مبلغ الحصة كله/تمن الحصة وصل كامل re-billed,
// لسه تمن الحصة ما وصلش خالص owing, دفع خمستاشر تمن
// الحصة بس partial, كان موجود من أول الدرس present,
// تغيب عن درس النهاردة خالص absent, حصة لايف عبر سيجنال
// online, وجاهية في مقر المركز الخاص offline, اتشطبت من
// الجدول cancelled, منحة دراسية مجانية exempt, دخل بيع
// الملخصات/مصاريف شراء اللوازم finance categories, كل
// خمسة وسبعين شهر/أربعة وسبعين يوم/عشر سنين وست شهور
// frequencies.
const R84_TOK: Record<string, string> = {
  'قبضت_مبلغ_الحصه_كله': 'paid', 'قبضت_مبلغ_الحصة_كله': 'paid',
  collected_the_whole_lesson_fee: 'paid',
  'gesamte_unterrichtsgebühr_einkassiert': 'paid',
  'تمن_الحصه_وصل_كامل': 'paid', 'تمن_الحصة_وصل_كامل': 'paid',
  lesson_fee_arrived_in_full: 'paid',
  'unterrichtsgebühr_ist_vollständig_angekommen': 'paid',
  'لسه_تمن_الحصه_ما_وصلش_خالص': 'not_paid', 'لسه_تمن_الحصة_ما_وصلش_خالص': 'not_paid',
  lesson_fee_has_still_not_arrived_at_all: 'not_paid',
  'unterrichtsgebühr_noch_gar_nicht_angekommen': 'not_paid',
  'دفع_خمستاشر_تمن_الحصه_بس': 'partial', 'دفع_خمستاشر_تمن_الحصة_بس': 'partial',
  paid_a_fifteenth_of_the_lesson_price: 'partial',
  'nur_ein_fünfzehntel_des_stundenpreises_bezahlt': 'partial',
  'كان_موجود_من_أول_الدرس': 'present',
  was_there_from_the_start_of_the_lesson: 'present',
  war_von_anfang_des_unterrichts_an_da: 'present',
  'تغيب_عن_درس_النهارده_خالص': 'absent',
  'تغيب_عن_درس_النهاردة_خالص': 'absent',
  was_missing_from_todays_lesson_entirely: 'absent',
  hat_heute_komplett_im_unterricht_gefehlt: 'absent',
  'حصه_لايف_عبر_سيجنال': 'online', 'حصة_لايف_عبر_سيجنال': 'online',
  live_lesson_via_signal: 'online',
  'live_stunde_über_signal': 'online',
  'وجاهيه_في_مقر_المركز_الخاص': 'offline', 'وجاهية_في_مقر_المركز_الخاص': 'offline',
  in_person_at_the_private_centre_premises: 'offline',
  'präsenz_im_privaten_zentrum': 'offline',
  'اتشطبت_من_الجدول': 'cancelled',
  was_crossed_off_the_schedule: 'cancelled',
  aus_dem_stundenplan_herausgestrichen: 'cancelled',
  'منحه_دراسيه_مجانيه': 'exempted', 'منحة_دراسية_مجانية': 'exempted',
  free_study_scholarship: 'exempted',
  kostenloses_stipendium: 'exempted',
  'دخل_بيع_الملخصات': 'income',
  summary_sales_income: 'income',
  einnahmen_aus_zusammenfassungen: 'income',
  'مصاريف_شراء_اللوازم': 'expense',
  supplies_purchase_expenses: 'expense',
  'ausgaben_für_materialkauf': 'expense',
  'كل_خمسه_وسبعين_شهر': 'every_75_months', 'كل_خمسة_وسبعين_شهر': 'every_75_months',
  every_seventy_five_months: 'every_75_months',
  'alle_fünfundsiebzig_monate': 'every_75_months',
  'كل_أربعه_وسبعين_يوم': 'every_74_days', 'كل_أربعة_وسبعين_يوم': 'every_74_days',
  every_seventy_four_days: 'every_74_days',
  alle_vierundsiebzig_tage: 'every_74_days',
  'كل_عشر_سنين_وست_شهور': 'every_126_months',
  every_ten_years_and_six_months: 'every_126_months',
  alle_zehn_jahre_und_sechs_monate: 'every_126_months',
};
// R83: استلمت مبلغ الحصة كاملا/فلوس الدرس وصلت كلها re-billed,
// لسه فلوس الدرس ما وصلتش owing, دفع أربعتاشر تمن الحصة بس
// partial, حضر الدرس من بدايته present, اختفى من درس
// النهاردة خالص absent, درس لايف عبر واتساب online, حضوري
// في مقر الأكاديمية الخاصة offline, اتشال من الجدول الزمني
// cancelled, برنامج مجاني بالكامل exempt, دخل بيع
// المحاضرات المسجلة/مصاريف طباعة الشهادات finance
// categories, كل أربعة وسبعين شهر/تلاتة وسبعين يوم/تسع
// سنين وست شهور frequencies.
const R83_TOK: Record<string, string> = {
  'استلمت_مبلغ_الحصه_كاملا': 'paid', 'استلمت_مبلغ_الحصة_كاملا': 'paid',
  received_the_full_lesson_amount: 'paid',
  'unterrichtsbetrag_vollständig_erhalten': 'paid',
  'فلوس_الدرس_وصلت_كلها': 'paid',
  all_the_lesson_money_has_arrived: 'paid',
  das_ganze_unterrichtsgeld_ist_angekommen: 'paid',
  'لسه_فلوس_الدرس_ما_وصلتش': 'not_paid',
  the_lesson_money_still_has_not_arrived: 'not_paid',
  unterrichtsgeld_noch_nicht_angekommen: 'not_paid',
  'دفع_أربعتاشر_تمن_الحصه_بس': 'partial', 'دفع_أربعتاشر_تمن_الحصة_بس': 'partial',
  paid_a_fourteenth_of_the_lesson_price: 'partial',
  nur_ein_vierzehntel_des_stundenpreises_bezahlt: 'partial',
  'حضر_الدرس_من_بدايته': 'present',
  attended_the_lesson_from_its_beginning: 'present',
  war_von_beginn_des_unterrichts_an_dabei: 'present',
  'اختفي_من_درس_النهارده_خالص': 'absent',
  'اختفى_من_درس_النهاردة_خالص': 'absent',
  vanished_from_todays_lesson_entirely: 'absent',
  ist_heute_komplett_aus_dem_unterricht_verschwunden: 'absent',
  'درس_لايف_عبر_واتساب': 'online',
  live_lesson_via_whatsapp: 'online',
  'live_stunde_über_whatsapp': 'online',
  'حضوري_في_مقر_الأكاديميه_الخاصه': 'offline', 'حضوري_في_مقر_الأكاديمية_الخاصة': 'offline',
  in_person_at_the_private_academy_premises: 'offline',
  'präsenz_in_der_privatakademie': 'offline',
  'اتشال_من_الجدول_الزمني': 'cancelled',
  was_struck_off_the_timetable: 'cancelled',
  aus_dem_zeitplan_herausgenommen: 'cancelled',
  'برنامج_مجاني_بالكامل': 'exempted',
  completely_free_program: 'exempted',
  komplett_kostenloses_programm: 'exempted',
  'دخل_بيع_المحاضرات_المسجله': 'income', 'دخل_بيع_المحاضرات_المسجلة': 'income',
  recorded_lecture_sales_income: 'income',
  einnahmen_aus_aufgezeichneten_vorlesungen: 'income',
  'مصاريف_طباعه_الشهادات': 'expense', 'مصاريف_طباعة_الشهادات': 'expense',
  certificate_printing_expenses: 'expense',
  'ausgaben_für_zertifikatsdruck': 'expense',
  'كل_أربعه_وسبعين_شهر': 'every_74_months', 'كل_أربعة_وسبعين_شهر': 'every_74_months',
  every_seventy_four_months: 'every_74_months',
  alle_vierundsiebzig_monate: 'every_74_months',
  'كل_تلاته_وسبعين_يوم': 'every_73_days', 'كل_تلاتة_وسبعين_يوم': 'every_73_days',
  every_seventy_three_days: 'every_73_days',
  alle_dreiundsiebzig_tage: 'every_73_days',
  'كل_تسع_سنين_وست_شهور': 'every_114_months',
  every_nine_years_and_six_months: 'every_114_months',
  alle_neun_jahre_und_sechs_monate: 'every_114_months',
};
// R82: قبضت مبلغ الدرس كله/تمن الدرس وصلني كامل re-billed,
// لسه تمن الدرس ما وصلنيش owing, دفع تلاتاشر تمن الحصة بس
// partial, كان متابع الدرس من أوله present, غاب عن درس
// النهاردة خالص absent, حصة لايف عبر تيليجرام online,
// وجاهية في مقر المدرسة الخاصة offline, اتحذفت من الجدول
// الزمني cancelled, كورس مجاني بالكامل exempt, دخل بيع
// الدورات المسجلة/مصاريف إعلانات ممولة finance categories,
// كل تلاتة وسبعين شهر/اتنين وسبعين يوم/تمان سنين وست شهور
// frequencies.
const R82_TOK: Record<string, string> = {
  'قبضت_مبلغ_الدرس_كله': 'paid',
  received_the_whole_lesson_amount: 'paid',
  gesamten_unterrichtsbetrag_einkassiert: 'paid',
  'تمن_الدرس_وصلني_كامل': 'paid',
  lesson_price_came_to_me_in_full: 'paid',
  'unterrichtspreis_ist_vollständig_angekommen': 'paid',
  'لسه_تمن_الدرس_ما_وصلنيش': 'not_paid',
  lesson_price_has_still_not_come_to_me: 'not_paid',
  'unterrichtspreis_noch_nicht_bei_mir_angekommen': 'not_paid',
  'دفع_تلاتاشر_تمن_الحصه_بس': 'partial', 'دفع_تلاتاشر_تمن_الحصة_بس': 'partial',
  paid_a_thirteenth_of_the_lesson_price: 'partial',
  nur_ein_dreizehntel_des_stundenpreises_bezahlt: 'partial',
  'كان_متابع_الدرس_من_أوله': 'present',
  followed_the_lesson_from_the_very_beginning: 'present',
  hat_den_unterricht_von_anfang_an_verfolgt: 'present',
  'غاب_عن_درس_النهارده_خالص': 'absent',
  'غاب_عن_درس_النهاردة_خالص': 'absent',
  was_absent_from_todays_lesson_entirely: 'absent',
  'war_heute_überhaupt_nicht_im_unterricht': 'absent',
  'حصه_لايف_عبر_تيليجرام': 'online', 'حصة_لايف_عبر_تيليجرام': 'online',
  live_lesson_via_telegram: 'online',
  'live_stunde_über_telegram': 'online',
  'وجاهيه_في_مقر_المدرسه_الخاصه': 'offline', 'وجاهية_في_مقر_المدرسة_الخاصة': 'offline',
  in_person_at_the_private_school_premises: 'offline',
  'präsenz_in_der_privatschule': 'offline',
  'اتحذفت_من_الجدول_الزمني': 'cancelled',
  was_deleted_from_the_timetable: 'cancelled',
  'aus_dem_zeitplan_gelöscht': 'cancelled',
  'كورس_مجاني_بالكامل': 'exempted',
  completely_free_course: 'exempted',
  komplett_kostenloser_kurs: 'exempted',
  'دخل_بيع_الدورات_المسجله': 'income', 'دخل_بيع_الدورات_المسجلة': 'income',
  recorded_course_sales_revenue: 'income',
  einnahmen_aus_aufgezeichneten_kursen: 'income',
  'مصاريف_إعلانات_مموله': 'expense', 'مصاريف_إعلانات_ممولة': 'expense',
  sponsored_advertising_expenses: 'expense',
  'ausgaben_für_gesponserte_werbung': 'expense',
  'كل_تلاته_وسبعين_شهر': 'every_73_months', 'كل_تلاتة_وسبعين_شهر': 'every_73_months',
  every_seventy_three_months: 'every_73_months',
  alle_dreiundsiebzig_monate: 'every_73_months',
  'كل_اتنين_وسبعين_يوم': 'every_72_days',
  every_seventy_two_days: 'every_72_days',
  alle_zweiundsiebzig_tage: 'every_72_days',
  'كل_تمان_سنين_وست_شهور': 'every_102_months',
  every_eight_years_and_six_months: 'every_102_months',
  alle_acht_jahre_und_sechs_monate: 'every_102_months',
};
// R81: استلمت مبلغ الدرس كله/تمن الحصة وصلني كامل re-billed,
// لسه مبلغ الحصة ما وصلنيش owing, دفع اتناشر تمن الحصة بس
// partial, حضر الدرس من أوله present, اختفى من درس النهاردة
// تماما absent, درس أونلاين عبر ديسكورد online, حضوري في مقر
// المعهد التعليمي offline, اتشالت من الجدول الزمني cancelled,
// دراسة مجانية بالكامل exempt, دخل بيع الكتب الإلكترونية/
// مصاريف استضافة الموقع finance categories, كل اتنين وسبعين
// شهر/واحد وسبعين يوم/سبع سنين وست شهور frequencies.
const R81_TOK: Record<string, string> = {
  'استلمت_مبلغ_الدرس_كله': 'paid',
  'تمن_الحصه_وصلني_كامل': 'paid', 'تمن_الحصة_وصلني_كامل': 'paid',
  received_the_entire_lesson_amount: 'paid',
  the_lesson_price_reached_me_in_full: 'paid',
  gesamten_unterrichtsbetrag_erhalten: 'paid',
  'unterrichtspreis_ist_vollständig_bei_mir_eingetroffen': 'paid',
  'لسه_مبلغ_الحصه_ما_وصلنيش': 'not_paid', 'لسه_مبلغ_الحصة_ما_وصلنيش': 'not_paid',
  lesson_amount_still_has_not_reached_me: 'not_paid',
  unterrichtsbetrag_noch_nicht_bei_mir_eingetroffen: 'not_paid',
  'دفع_اتناشر_تمن_الحصه_بس': 'partial', 'دفع_اتناشر_تمن_الحصة_بس': 'partial',
  paid_a_twelfth_of_the_lesson_price: 'partial',
  'nur_ein_zwölftel_des_stundenpreises_bezahlt': 'partial',
  'حضر_الدرس_من_أوله': 'present',
  attended_the_lesson_from_the_start: 'present',
  war_von_anfang_des_unterrichts_an_dabei: 'present',
  'اختفي_من_درس_النهارده_تماما': 'absent',
  'اختفى_من_درس_النهاردة_تماما': 'absent',
  completely_disappeared_from_todays_lesson: 'absent',
  ist_heute_aus_dem_unterricht_komplett_verschwunden: 'absent',
  'درس_أونلاين_عبر_ديسكورد': 'online',
  online_lesson_via_discord: 'online',
  'online_stunde_über_discord': 'online',
  'حضوري_في_مقر_المعهد_التعليمي': 'offline',
  in_person_at_the_institute_premises: 'offline',
  'präsenz_im_institut': 'offline',
  'اتشالت_من_الجدول_الزمني': 'cancelled',
  was_removed_from_the_timetable: 'cancelled',
  aus_dem_zeitplan_gestrichen: 'cancelled',
  'دراسه_مجانيه_بالكامل': 'exempted', 'دراسة_مجانية_بالكامل': 'exempted',
  completely_free_studies: 'exempted',
  komplett_kostenloses_studium: 'exempted',
  'دخل_بيع_الكتب_الإلكترونيه': 'income', 'دخل_بيع_الكتب_الإلكترونية': 'income',
  ebook_sales_income: 'income',
  'einnahmen_aus_e_book_verkäufen': 'income',
  'مصاريف_استضافه_الموقع': 'expense', 'مصاريف_استضافة_الموقع': 'expense',
  website_hosting_expenses: 'expense',
  'ausgaben_für_website_hosting': 'expense',
  'كل_اتنين_وسبعين_شهر': 'every_72_months',
  every_seventy_two_months: 'every_72_months',
  alle_zweiundsiebzig_monate: 'every_72_months',
  'كل_واحد_وسبعين_يوم': 'every_71_days',
  every_seventy_one_days: 'every_71_days',
  alle_einundsiebzig_tage: 'every_71_days',
  'كل_سبع_سنين_وست_شهور': 'every_90_months',
  every_seven_years_and_six_months: 'every_90_months',
  alle_sieben_jahre_und_sechs_monate: 'every_90_months',
};
// R80: قبضت تمن الدرس كله/مبلغ الحصة وصل كامل re-billed,
// لسه تمن الحصة ما وصلنيش owing, دفع حداشر تمن الحصة بس partial,
// كان موجود من بداية الدرس present, ما بانش في درس النهاردة
// خالص absent, حصة أونلاين عبر سلاك online, وجاهية في مقر
// الأكاديمية offline, اتلغت من الجدول الزمني cancelled, تعليم
// مجاني بالكامل exempt, دخل رعاية القناة/مصاريف تسويق الكورسات
// finance categories, كل واحد وسبعين شهر/سبعين يوم/ست سنين وست
// شهور frequencies.
const R80_TOK: Record<string, string> = {
  'قبضت_تمن_الدرس_كله': 'paid',
  'مبلغ_الحصه_وصل_كامل': 'paid', 'مبلغ_الحصة_وصل_كامل': 'paid',
  received_the_full_lesson_fee: 'paid',
  the_lesson_fee_arrived_in_full: 'paid',
  'gesamte_unterrichtsgebühr_erhalten': 'paid',
  'unterrichtsbetrag_ist_vollständig_eingetroffen': 'paid',
  'لسه_تمن_الحصه_ما_وصلنيش': 'not_paid', 'لسه_تمن_الحصة_ما_وصلنيش': 'not_paid',
  lesson_price_still_has_not_reached_me: 'not_paid',
  the_lesson_fee_has_not_reached_me_yet: 'not_paid',
  stundenpreis_ist_noch_nicht_bei_mir_angekommen: 'not_paid',
  'دفع_حداشر_تمن_الحصه_بس': 'partial', 'دفع_حداشر_تمن_الحصة_بس': 'partial',
  paid_an_eleventh_of_the_lesson_price: 'partial',
  nur_ein_elftel_des_stundenpreises_bezahlt: 'partial',
  'كان_موجود_من_بدايه_الدرس': 'present', 'كان_موجود_من_بداية_الدرس': 'present',
  present_from_the_lesson_start: 'present',
  war_von_unterrichtsbeginn_an_anwesend: 'present',
  'ما_بانش_في_درس_النهارده_خالص': 'absent',
  'ما_بانش_في_درس_النهاردة_خالص': 'absent',
  did_not_show_up_in_todays_lesson_at_all: 'absent',
  ist_heute_im_unterricht_gar_nicht_erschienen: 'absent',
  'حصه_أونلاين_عبر_سلاك': 'online', 'حصة_أونلاين_عبر_سلاك': 'online',
  online_lesson_via_slack: 'online',
  'online_stunde_über_slack': 'online',
  'وجاهيه_في_مقر_الأكاديميه': 'offline', 'وجاهية_في_مقر_الأكاديمية': 'offline',
  face_to_face_at_the_academy_premises: 'offline',
  'präsenz_in_der_akademie': 'offline',
  'اتلغت_من_الجدول_الزمني': 'cancelled',
  was_cancelled_from_the_timetable: 'cancelled',
  aus_dem_zeitplan_entfernt: 'cancelled',
  'تعليم_مجاني_بالكامل': 'exempted',
  completely_free_education: 'exempted',
  komplett_kostenloser_unterricht: 'exempted',
  'دخل_رعايه_القناه': 'income', 'دخل_رعاية_القناة': 'income',
  channel_sponsorship_income: 'income',
  einnahmen_aus_kanal_sponsoring: 'income',
  'مصاريف_تسويق_الكورسات': 'expense',
  course_marketing_expenses: 'expense',
  'ausgaben_für_kursmarketing': 'expense',
  'كل_واحد_وسبعين_شهر': 'every_71_months',
  every_seventy_one_months: 'every_71_months',
  alle_einundsiebzig_monate: 'every_71_months',
  'كل_سبعين_يوم': 'every_70_days',
  every_seventy_days: 'every_70_days',
  alle_siebzig_tage: 'every_70_days',
  'كل_ست_سنين_وست_شهور': 'every_78_months',
  every_six_years_and_six_months: 'every_78_months',
  alle_sechs_jahre_und_sechs_monate: 'every_78_months',
};
// R79: استلمت تمن الحصة كله/مبلغ الدرس وصل بالكامل re-billed,
// لسه مبلغ الدرس ما وصلش owing, دفع عشر تمن الحصة بس partial,
// حضر من بداية الحصة present, غاب عن درس النهاردة تماما absent,
// درس لايف عبر جوجل كلاس روم online, حضوري في مقر المركز
// التعليمي offline, اتحذف من الجدول cancelled, منحة كاملة
// مجانا exempt, دخل إعلانات القناة/مصاريف اشتراكات البرامج
// finance categories, كل سبعين شهر/تسعة وستين يوم/خمس سنين وست
// شهور frequencies.
const R79_TOK: Record<string, string> = {
  'استلمت_تمن_الحصه_كله': 'paid', 'استلمت_تمن_الحصة_كله': 'paid',
  'مبلغ_الدرس_وصل_بالكامل': 'paid',
  received_the_whole_lesson_price: 'paid',
  the_lesson_amount_arrived_in_full: 'paid',
  gesamten_stundenpreis_erhalten: 'paid',
  'stundenbetrag_ist_vollständig_angekommen': 'paid',
  'لسه_مبلغ_الدرس_ما_وصلش': 'not_paid',
  lesson_amount_still_has_not_arrived: 'not_paid',
  stundenbetrag_noch_nicht_angekommen: 'not_paid',
  'دفع_عشر_تمن_الحصه_بس': 'partial', 'دفع_عشر_تمن_الحصة_بس': 'partial',
  paid_a_tenth_of_the_lesson_price: 'partial',
  nur_ein_zehntel_des_stundenpreises_bezahlt: 'partial',
  'حضر_من_بدايه_الحصه': 'present', 'حضر_من_بداية_الحصة': 'present',
  attended_from_the_beginning_of_the_lesson: 'present',
  war_von_stundenbeginn_an_dabei: 'present',
  'غاب_عن_درس_النهارده_تماما': 'absent',
  'غاب_عن_درس_النهاردة_تماما': 'absent',
  was_completely_absent_from_todays_lesson: 'absent',
  fehlte_heute_im_unterricht_komplett: 'absent',
  'درس_لايف_عبر_جوجل_كلاس_روم': 'online',
  live_lesson_via_google_classroom: 'online',
  'live_stunde_über_google_classroom': 'online',
  'حضوري_في_مقر_المركز_التعليمي': 'offline',
  in_person_at_the_learning_center_premises: 'offline',
  'präsenz_im_lernzentrum': 'offline',
  'اتحذف_من_الجدول': 'cancelled',
  was_deleted_from_the_schedule: 'cancelled',
  'wurde_aus_dem_plan_gelöscht': 'cancelled',
  'منحه_كامله_مجانا': 'exempted', 'منحة_كاملة_مجانا': 'exempted',
  full_free_scholarship: 'exempted',
  volles_kostenloses_stipendium: 'exempted',
  'دخل_إعلانات_القناه': 'income', 'دخل_إعلانات_القناة': 'income',
  channel_advertising_income: 'income',
  einnahmen_aus_kanalwerbung: 'income',
  'مصاريف_اشتراكات_البرامج': 'expense',
  software_subscription_expenses: 'expense',
  'ausgaben_für_softwareabos': 'expense',
  'كل_سبعين_شهر': 'every_70_months',
  every_seventy_months: 'every_70_months',
  alle_siebzig_monate: 'every_70_months',
  'كل_تسعه_وستين_يوم': 'every_69_days', 'كل_تسعة_وستين_يوم': 'every_69_days',
  every_sixty_nine_days: 'every_69_days',
  alle_neunundsechzig_tage: 'every_69_days',
  'كل_خمس_سنين_وست_شهور': 'every_66_months',
  every_five_years_and_six_months: 'every_66_months',
  'alle_fünf_jahre_und_sechs_monate': 'every_66_months',
};
// R78: قبضت مبلغ الحصة كاملا/تمن الدرس وصل كله re-billed,
// لسه تمن الدرس ما وصلش owing, دفع تسع تمن الحصة بس partial,
// حاضر من أول الحصة present, ما حضرش حصة النهاردة خالص absent,
// درس مباشر عبر ويبيكس online, وجاهي في مقر المدرسة offline,
// اتشال من الجدول cancelled, منحة مجانية بالكامل exempt,
// دخل بيع الكورسات المسجلة/مصاريف صيانة الأجهزة finance
// categories, كل تسعة وستين شهر/تمانية وستين يوم/أربع سنين وست
// شهور frequencies.
const R78_TOK: Record<string, string> = {
  'قبضت_مبلغ_الحصه_كاملا': 'paid', 'قبضت_مبلغ_الحصة_كاملا': 'paid',
  'تمن_الدرس_وصل_كله': 'paid',
  received_the_lesson_fee_in_full: 'paid',
  the_lesson_price_arrived_in_full: 'paid',
  'stundenbetrag_vollständig_kassiert': 'paid',
  stundenpreis_komplett_angekommen: 'paid',
  'لسه_تمن_الدرس_ما_وصلش': 'not_paid',
  the_lesson_price_has_not_arrived_yet: 'not_paid',
  stundenpreis_noch_nicht_angekommen: 'not_paid',
  'دفع_تسع_تمن_الحصه_بس': 'partial', 'دفع_تسع_تمن_الحصة_بس': 'partial',
  paid_a_ninth_of_the_lesson_price: 'partial',
  nur_ein_neuntel_des_stundenpreises_bezahlt: 'partial',
  'حاضر_من_أول_الحصه': 'present', 'حاضر_من_أول_الحصة': 'present',
  was_present_from_the_start_of_the_lesson: 'present',
  war_ab_stundenbeginn_anwesend: 'present',
  'ما_حضرش_حصه_النهارده_خالص': 'absent',
  'ما_حضرش_حصة_النهاردة_خالص': 'absent',
  'hat_die_heutige_stunde_überhaupt_nicht_besucht': 'absent',
  'درس_مباشر_عبر_ويبيكس': 'online',
  live_lesson_via_webex: 'online',
  'live_stunde_über_webex': 'online',
  'وجاهي_في_مقر_المدرسه': 'offline', 'وجاهي_في_مقر_المدرسة': 'offline',
  in_person_at_the_school_premises: 'offline',
  'präsenz_in_der_schule': 'offline',
  'اتشال_من_الجدول': 'cancelled',
  was_removed_from_the_schedule: 'cancelled',
  wurde_aus_dem_plan_entfernt: 'cancelled',
  'منحه_مجانيه_بالكامل': 'exempted', 'منحة_مجانية_بالكامل': 'exempted',
  fully_free_scholarship: 'exempted',
  'vollständig_kostenloses_stipendium': 'exempted',
  'دخل_بيع_الكورسات_المسجله': 'income',
  'دخل_بيع_الكورسات_المسجلة': 'income',
  recorded_course_sales_income: 'income',
  'مصاريف_صيانه_الأجهزه': 'expense', 'مصاريف_صيانة_الأجهزة': 'expense',
  device_maintenance_expenses: 'expense',
  'كل_تسعه_وستين_شهر': 'every_69_months', 'كل_تسعة_وستين_شهر': 'every_69_months',
  every_sixty_nine_months: 'every_69_months',
  alle_neunundsechzig_monate: 'every_69_months',
  'كل_تمانيه_وستين_يوم': 'every_68_days', 'كل_تمانية_وستين_يوم': 'every_68_days',
  every_sixty_eight_days: 'every_68_days',
  alle_achtundsechzig_tage: 'every_68_days',
  'كل_أربع_سنين_وست_شهور': 'every_54_months',
  every_four_years_and_six_months: 'every_54_months',
  alle_vier_jahre_und_sechs_monate: 'every_54_months',
};
// R77: استلمت مبلغ الحصة بالكامل/فلوس الحصة وصلت كلها re-billed,
// لسه مبلغ الحصة ما وصلش owing, دفع تمن تمن الحصة بس partial,
// حضر الحصة من بدايتها present, غاب عن حصة النهاردة تماما absent,
// حصة لايف على مايكروسوفت تيمز online, حضورية في مقر المعهد
// offline, اتلغت من الجدول cancelled, هدية مجانية تماما exempt,
// دخل بيع المذكرات/مصاريف إيجار القاعة finance categories, كل
// تمانية وستين شهر/سبعة وستين يوم/تلات سنين وست شهور frequencies.
const R77_TOK: Record<string, string> = {
  'استلمت_مبلغ_الحصه_بالكامل': 'paid', 'استلمت_مبلغ_الحصة_بالكامل': 'paid',
  'فلوس_الحصه_وصلت_كلها': 'paid', 'فلوس_الحصة_وصلت_كلها': 'paid',
  received_the_lesson_amount_in_full: 'paid',
  all_the_lesson_money_arrived: 'paid',
  stundenbetrag_komplett_erhalten: 'paid',
  'لسه_مبلغ_الحصه_ما_وصلش': 'not_paid', 'لسه_مبلغ_الحصة_ما_وصلش': 'not_paid',
  the_lesson_amount_has_not_arrived_yet: 'not_paid',
  der_stundenbetrag_ist_noch_nicht_angekommen: 'not_paid',
  'دفع_تمن_تمن_الحصه_بس': 'partial', 'دفع_تمن_تمن_الحصة_بس': 'partial',
  paid_an_eighth_of_the_lesson_price: 'partial',
  nur_ein_achtel_des_stundenpreises_bezahlt: 'partial',
  'حضر_الحصه_من_بدايتها': 'present', 'حضر_الحصة_من_بدايتها': 'present',
  attended_the_lesson_from_its_start: 'present',
  war_von_anfang_der_stunde_anwesend: 'present',
  'غاب_عن_حصه_النهارده_تماما': 'absent',
  'غاب_عن_حصة_النهاردة_تماما': 'absent',
  was_absent_from_todays_lesson_completely: 'absent',
  fehlte_heute_komplett_in_der_stunde: 'absent',
  'حصه_لايف_علي_مايكروسوفت_تيمز': 'online',
  'حصة_لايف_على_مايكروسوفت_تيمز': 'online',
  live_lesson_via_microsoft_teams: 'online',
  'live_stunde_über_microsoft_teams': 'online',
  'حضوريه_في_مقر_المعهد': 'offline', 'حضورية_في_مقر_المعهد': 'offline',
  in_person_at_the_institute_premises: 'offline',
  'präsenz_im_institut': 'offline',
  'اتلغت_من_الجدول': 'cancelled',
  was_cancelled_from_the_schedule: 'cancelled',
  wurde_aus_dem_stundenplan_gestrichen: 'cancelled',
  'هديه_مجانيه_تماما': 'exempted', 'هدية_مجانية_تماما': 'exempted',
  completely_free_gift: 'exempted',
  komplett_kostenloses_geschenk: 'exempted',
  'دخل_بيع_المذكرات': 'income',
  handout_sales_income: 'income',
  'مصاريف_إيجار_القاعه': 'expense', 'مصاريف_إيجار_القاعة': 'expense',
  hall_rental_expenses: 'expense',
  'كل_تمانيه_وستين_شهر': 'every_68_months', 'كل_تمانية_وستين_شهر': 'every_68_months',
  every_sixty_eight_months: 'every_68_months',
  alle_achtundsechzig_monate: 'every_68_months',
  'كل_سبعه_وستين_يوم': 'every_67_days', 'كل_سبعة_وستين_يوم': 'every_67_days',
  every_sixty_seven_days: 'every_67_days',
  alle_siebenundsechzig_tage: 'every_67_days',
  'كل_تلات_سنين_وست_شهور': 'every_42_months',
  every_three_years_and_six_months: 'every_42_months',
  alle_drei_jahre_und_sechs_monate: 'every_42_months',
};
// R76: وصلني مبلغ الحصة كله re-billed, لسه فلوس الحصة ما وصلتنيش owing,
// دفع سبع تمن الحصة بس partial, كان متابع الحصة من الأول present,
// اختفى من حصة النهاردة تماما absent, حصة مباشرة عبر زوم لايف online,
// وجاهية في مقر المركز offline, اتشالت من الجدول الزمني cancelled,
// مجانا بدون مقابل exempt, دخل تصوير المحاضرات/مصاريف شراء الكتب
// الخارجية finance categories, كل سبعة وستين شهر/خمسة وستين يوم/
// ستة وستين يوم وشهر/سنتين وست شهور frequencies.
const R76_TOK: Record<string, string> = {
  'وصلني_مبلغ_الحصه_كله': 'paid', 'وصلني_مبلغ_الحصة_كله': 'paid',
  'تمن_الحصه_وصلني_كامل': 'paid', 'تمن_الحصة_وصلني_كامل': 'paid',
  lesson_amount_received_in_full: 'paid',
  'stundenbetrag_vollständig_eingegangen': 'paid',
  'لسه_فلوس_الحصه_ما_وصلتنيش': 'not_paid',
  'لسه_فلوس_الحصة_ما_وصلتنيش': 'not_paid',
  lesson_money_has_not_reached_me_yet: 'not_paid',
  stundengeld_noch_nicht_bei_mir_eingegangen: 'not_paid',
  'دفع_سبع_تمن_الحصه_بس': 'partial', 'دفع_سبع_تمن_الحصة_بس': 'partial',
  paid_a_seventh_of_the_lesson_price: 'partial',
  'nur_ein_siebtel_des_stundenpreises_bezahlt': 'partial',
  'كان_متابع_الحصه_من_الأول': 'present',
  'كان_متابع_الحصة_من_الأول': 'present',
  was_following_the_lesson_from_the_start: 'present',
  hat_die_stunde_von_anfang_an_verfolgt: 'present',
  'اختفي_من_حصه_النهارده_تماما': 'absent',
  'اختفى_من_حصة_النهاردة_تماما': 'absent',
  disappeared_from_todays_lesson_completely: 'absent',
  ist_aus_der_heutigen_stunde_komplett_verschwunden: 'absent',
  'حصه_مباشره_عبر_زوم_لايف': 'online', 'حصة_مباشرة_عبر_زوم_لايف': 'online',
  live_lesson_via_zoom_live: 'online',
  live_stunde_über_zoom_live: 'online',
  'وجاهيه_في_مقر_المركز': 'offline', 'وجاهية_في_مقر_المركز': 'offline',
  in_person_at_the_centre_premises: 'offline',
  'präsenz_im_zentrum': 'offline',
  'اتشالت_من_الجدول_الزمني': 'cancelled',
  was_taken_off_the_timetable: 'cancelled',
  wurde_aus_dem_stundenplan_entfernt: 'cancelled',
  'مجانا_بدون_مقابل': 'exempted',
  free_of_charge_with_no_payment: 'exempted',
  kostenlos_ohne_bezahlung: 'exempted',
  'دخل_تصوير_المحاضرات': 'income',
  lecture_filming_income: 'income',
  'مصاريف_شراء_الكتب_الخارجيه': 'expense',
  'مصاريف_شراء_الكتب_الخارجية': 'expense',
  external_book_purchase_expenses: 'expense',
  'كل_سبعه_وستين_شهر': 'every_67_months', 'كل_سبعة_وستين_شهر': 'every_67_months',
  every_sixty_seven_months: 'every_67_months',
  'alle_siebenundsechzig_monate': 'every_67_months',
  'كل_خمسه_وستين_يوم': 'every_65_days', 'كل_خمسة_وستين_يوم': 'every_65_days',
  every_sixty_five_days: 'every_65_days',
  'alle_fünfundsechzig_tage': 'every_65_days',
  'كل_سته_وستين_يوم': 'every_66_days', 'كل_ستة_وستين_يوم': 'every_66_days',
  every_sixty_six_days: 'every_66_days',
  'alle_sechsundsechzig_tage': 'every_66_days',
  'كل_سته_وستين_شهر': 'every_66_months', 'كل_ستة_وستين_شهر': 'every_66_months',
  every_sixty_six_months: 'every_66_months',
  'alle_sechsundsechzig_monate': 'every_66_months',
  'كل_سنتين_وست_شهور': 'every_30_months',
  every_two_years_and_six_months: 'every_30_months',
  alle_zwei_jahre_und_sechs_monate: 'every_30_months',
};
// R75: قبضت تمن الحصة بالكامل re-billed, تمن الحصة لسه ما وصلش owing,
// دفع سدس تمن الحصة بس partial, كان موجود من أول دقيقة في الحصة present,
// ما بانش في حصة النهاردة خالص absent, حصة لايف عبر جوجل ميت online,
// حصة حضورية في فصل المدرسة offline, حصة النهاردة اتحذفت من الجدول
// cancelled, حصة هدية من غير تمن exempt, دخل مراجعات ليلة الامتحان/
// مصاريف طباعة المذكرات finance categories, كل تلاتة وستين شهر/أربعة
// وستين يوم frequencies.
const R75_TOK: Record<string, string> = {
  'قبضت_تمن_الحصه_بالكامل': 'paid', 'قبضت_تمن_الحصة_بالكامل': 'paid',
  lesson_price_received_in_full: 'paid',
  'stundenpreis_vollständig_eingegangen': 'paid',
  'تمن_الحصه_لسه_ما_وصلش': 'not_paid', 'تمن_الحصة_لسه_ما_وصلش': 'not_paid',
  lesson_price_has_not_arrived_yet: 'not_paid',
  'stundenpreis_noch_nicht_eingegangen': 'not_paid',
  'دفع_سدس_تمن_الحصه_بس': 'partial', 'دفع_سدس_تمن_الحصة_بس': 'partial',
  paid_a_sixth_of_the_lesson_price: 'partial',
  'nur_ein_sechstel_des_stundenpreises_bezahlt': 'partial',
  'كان_موجود_من_أول_دقيقه_في_الحصه': 'present',
  'كان_موجود_من_أول_دقيقة_في_الحصة': 'present',
  was_there_from_the_first_minute_of_the_lesson: 'present',
  war_ab_der_ersten_minute_der_stunde_da: 'present',
  'ما_بانش_في_حصه_النهارده_خالص': 'absent',
  'ما_بانش_في_حصة_النهاردة_خالص': 'absent',
  did_not_appear_in_todays_lesson_at_all: 'absent',
  ist_in_der_heutigen_stunde_gar_nicht_aufgetaucht: 'absent',
  'حصه_لايف_عبر_جوجل_ميت': 'online', 'حصة_لايف_عبر_جوجل_ميت': 'online',
  live_lesson_over_google_meet: 'online',
  online_stunde_per_google_meet: 'online',
  'حصه_حضوريه_في_فصل_المدرسه': 'offline',
  'حصة_حضورية_في_فصل_المدرسة': 'offline',
  in_person_lesson_in_the_school_classroom: 'offline',
  'präsenzstunde_im_klassenzimmer_der_schule': 'offline',
  'حصه_النهارده_اتحذفت_من_الجدول': 'cancelled',
  'حصة_النهاردة_اتحذفت_من_الجدول': 'cancelled',
  todays_lesson_was_removed_from_the_schedule: 'cancelled',
  die_heutige_stunde_wurde_aus_dem_plan_gestrichen: 'cancelled',
  'حصه_هديه_من_غير_تمن': 'exempted', 'حصة_هدية_من_غير_تمن': 'exempted',
  gift_lesson_with_no_price: 'exempted',
  geschenkstunde_ohne_preis: 'exempted',
  'دخل_مراجعات_ليله_الامتحان': 'income', 'دخل_مراجعات_ليلة_الامتحان': 'income',
  exam_eve_revision_income: 'income',
  'مصاريف_طباعه_المذكرات': 'expense', 'مصاريف_طباعة_المذكرات': 'expense',
  booklet_printing_expenses: 'expense',
  'كل_تلاته_وستين_شهر': 'every_63_months', 'كل_تلاتة_وستين_شهر': 'every_63_months',
  every_sixty_three_months: 'every_63_months',
  'alle_dreiundsechzig_monate': 'every_63_months',
  'كل_أربعه_وستين_يوم': 'every_64_days', 'كل_أربعة_وستين_يوم': 'every_64_days',
  every_sixty_four_days: 'every_64_days',
  'alle_vierundsechzig_tage': 'every_64_days',
};
// R74: قبضت أجرة الحصة كاملة re-billed, أجرة الحصة لسه ما اتدفعتش owing,
// دفع خمس أجرة الحصة بس partial, كان حاضر طول وقت الحصة present,
// ما حضرش حصة النهاردة أبدا absent, حصة عن بعد عبر مايكروسوفت تيمز
// online, حصة حضورية في قاعة المدرسة offline, حصة النهاردة اتلغت نهائيا
// cancelled, حصة من غير أي مقابل خالص exempt, دخل حصص ليلة الامتحان/
// مصاريف وسائل الشرح finance categories, كل اتنين/تلاتة وستين frequencies.
const R74_TOK: Record<string, string> = {
  'قبضت_أجره_الحصه_كامله': 'paid', 'قبضت_أجرة_الحصة_كاملة': 'paid',
  lesson_charge_collected_in_full: 'paid',
  'stundenbetrag_vollständig_erhalten': 'paid',
  'أجره_الحصه_لسه_ما_اتدفعتش': 'not_paid', 'أجرة_الحصة_لسه_ما_اتدفعتش': 'not_paid',
  lesson_charge_still_unpaid: 'not_paid',
  'stundenbetrag_noch_nicht_bezahlt': 'not_paid',
  'دفع_خمس_أجره_الحصه_بس': 'partial', 'دفع_خمس_أجرة_الحصة_بس': 'partial',
  paid_a_fifth_of_the_lesson_charge: 'partial',
  'nur_ein_fünftel_des_stundenbetrags_bezahlt': 'partial',
  'كان_حاضر_طول_وقت_الحصه': 'present', 'كان_حاضر_طول_وقت_الحصة': 'present',
  present_for_the_whole_lesson_time: 'present',
  'während_der_gesamten_stunde_anwesend': 'present',
  'ما_حضرش_حصه_النهارده_أبدا': 'absent', 'ما_حضرش_حصة_النهاردة_أبدا': 'absent',
  never_showed_up_for_todays_lesson: 'absent',
  ist_zur_heutigen_stunde_nicht_erschienen: 'absent',
  'حصه_عن_بعد_عبر_مايكروسوفت_تيمز': 'online', 'حصة_عن_بعد_عبر_مايكروسوفت_تيمز': 'online',
  remote_lesson_over_microsoft_teams: 'online',
  'fernstunde_über_microsoft_teams': 'online',
  'حصه_حضوريه_في_قاعه_المدرسه': 'offline', 'حصة_حضورية_في_قاعة_المدرسة': 'offline',
  in_person_lesson_in_the_school_hall: 'offline',
  'präsenzstunde_in_der_schulhalle': 'offline',
  'حصه_النهارده_اتلغت_نهائيا': 'cancelled', 'حصة_النهاردة_اتلغت_نهائيا': 'cancelled',
  todays_lesson_is_cancelled_for_good: 'cancelled',
  'die_heutige_stunde_ist_endgültig_abgesagt': 'cancelled',
  'حصه_من_غير_أي_مقابل_خالص': 'exempted', 'حصة_من_غير_أي_مقابل_خالص': 'exempted',
  'حصه_من_غير_اي_مقابل_خالص': 'exempted',
  lesson_with_no_charge_whatsoever: 'exempted',
  'stunde_ganz_ohne_gebühr': 'exempted',
  'دخل_حصص_ليله_الامتحان': 'income', 'دخل_حصص_ليلة_الامتحان': 'income',
  exam_eve_lesson_income: 'income',
  'مصاريف_وسائل_الشرح': 'expense',
  teaching_media_expenses: 'expense',
  'كل_اتنين_وستين_يوم': 'every_62_days',
  every_sixty_two_days: 'every_62_days',
  'alle_zweiundsechzig_tage': 'every_62_days',
  'كل_اتنين_وستين_شهر': 'every_62_months',
  every_sixty_two_months: 'every_62_months',
  'alle_zweiundsechzig_monate': 'every_62_months',
  'كل_تلاته_وستين_يوم': 'every_63_days', 'كل_تلاتة_وستين_يوم': 'every_63_days',
  every_sixty_three_days: 'every_63_days',
  'alle_dreiundsechzig_tage': 'every_63_days',
};
// R73: خلاص قبضت حساب الحصة re-billed, حساب الحصة لسه ما اتسددش owing,
// دفع تلت حساب الحصة بس partial, كان حاضر من أول الحصة present,
// ما حضرش درس النهاردة خالص absent, حصة مباشرة على مايكروسوفت تيمز
// online, حصة حضورية في مقر المدرسة offline, حصة النهاردة ملغية رسميا
// cancelled, حصة من غير أي رسوم exempt, دخل حصص الامتحانات/مصاريف
// أدوات الشرح finance categories, كل ستين/واحد وستين frequencies.
const R73_TOK: Record<string, string> = {
  'خلاص_قبضت_حساب_الحصه': 'paid', 'خلاص_قبضت_حساب_الحصة': 'paid',
  lesson_bill_settled_completely: 'paid',
  'stundenrechnung_vollständig_beglichen': 'paid',
  'حساب_الحصه_لسه_ما_اتسددش': 'not_paid', 'حساب_الحصة_لسه_ما_اتسددش': 'not_paid',
  lesson_bill_still_not_settled: 'not_paid',
  'stundenrechnung_noch_nicht_beglichen': 'not_paid',
  'دفع_تلت_حساب_الحصه_بس': 'partial', 'دفع_تلت_حساب_الحصة_بس': 'partial',
  paid_a_third_of_the_lesson_bill: 'partial',
  'nur_ein_drittel_der_stundenrechnung_bezahlt': 'partial',
  'كان_حاضر_من_أول_الحصه': 'present', 'كان_حاضر_من_أول_الحصة': 'present',
  present_from_the_start_of_the_lesson: 'present',
  von_anfang_der_stunde_anwesend: 'present',
  'ما_حضرش_درس_النهارده_خالص': 'absent', 'ما_حضرش_درس_النهاردة_خالص': 'absent',
  did_not_attend_todays_lesson_at_all: 'absent',
  war_bei_der_heutigen_stunde_nicht_dabei: 'absent',
  'حصه_مباشره_علي_مايكروسوفت_تيمز': 'online', 'حصة_مباشرة_على_مايكروسوفت_تيمز': 'online',
  live_lesson_on_microsoft_teams: 'online',
  'live_stunde_über_microsoft_teams': 'online',
  'حصه_حضوريه_في_مقر_المدرسه': 'offline', 'حصة_حضورية_في_مقر_المدرسة': 'offline',
  in_person_lesson_at_the_school: 'offline',
  'präsenzstunde_in_der_schule': 'offline',
  'حصه_النهارده_ملغيه_رسميا': 'cancelled', 'حصة_النهاردة_ملغية_رسميا': 'cancelled',
  todays_lesson_is_officially_cancelled: 'cancelled',
  die_heutige_stunde_ist_offiziell_abgesagt: 'cancelled',
  'حصه_من_غير_أي_رسوم': 'exempted', 'حصة_من_غير_أي_رسوم': 'exempted',
  'حصه_من_غير_اي_رسوم': 'exempted',
  lesson_without_any_fees_at_all: 'exempted',
  'stunde_ohne_jegliche_gebühren': 'exempted',
  'دخل_حصص_الامتحانات': 'income',
  exam_lesson_income: 'income',
  'مصاريف_أدوات_الشرح': 'expense',
  teaching_aids_expenses: 'expense',
  'كل_ستين_يوم': 'every_60_days',
  every_sixty_days: 'every_60_days',
  'alle_sechzig_tage': 'every_60_days',
  'كل_ستين_شهر': 'every_60_months',
  every_sixty_months: 'every_60_months',
  'alle_sechzig_monate': 'every_60_months',
  'كل_واحد_وستين_يوم': 'every_61_days',
  every_sixty_one_days: 'every_61_days',
  'alle_einundsechzig_tage': 'every_61_days',
};
// R72: قبضت تمن الحصة كاملا re-billed, تمن الحصة لسه ما اتدفعش owing,
// دفع ربع تمن الحصة بس partial, كان موجود طول الحصة present,
// غاب عن حصة النهاردة absent, حصة مباشرة عبر الإنترنت online, حصة
// حضورية بمقر السنتر offline, اتلغت حصة النهاردة رسميا cancelled, حصة
// من غير مقابل مادي exempt, دخل حصص المراجعة/مصاريف خامات التدريس
// finance categories, كل تمانية/تسعة وخمسين frequencies.
const R72_TOK: Record<string, string> = {
  'قبضت_تمن_الحصه_كاملا': 'paid', 'قبضت_تمن_الحصة_كاملا': 'paid',
  lesson_fee_collected_in_full: 'paid',
  'unterrichtsgebühr_vollständig_erhalten': 'paid',
  'تمن_الحصه_لسه_ما_اتدفعش': 'not_paid', 'تمن_الحصة_لسه_ما_اتدفعش': 'not_paid',
  lesson_fee_still_unpaid_today: 'not_paid',
  'stundengebühr_noch_offen': 'not_paid',
  'دفع_ربع_تمن_الحصه_بس': 'partial', 'دفع_ربع_تمن_الحصة_بس': 'partial',
  paid_a_quarter_of_the_lesson_fee: 'partial',
  'nur_ein_viertel_der_stundengebühr_bezahlt': 'partial',
  'كان_موجود_طول_الحصه': 'present', 'كان_موجود_طول_الحصة': 'present',
  stayed_for_the_entire_lesson: 'present',
  war_die_ganze_unterrichtsstunde_anwesend: 'present',
  'غاب_عن_حصه_النهارده': 'absent', 'غاب_عن_حصة_النهاردة': 'absent',
  missed_todays_lesson_completely: 'absent',
  war_heute_im_unterricht_abwesend: 'absent',
  'حصه_مباشره_عبر_الإنترنت': 'online', 'حصة_مباشرة_عبر_الإنترنت': 'online',
  live_lesson_over_the_internet: 'online',
  'online_stunde_über_das_internet': 'online',
  'حصه_حضوريه_بمقر_السنتر': 'offline', 'حصة_حضورية_بمقر_السنتر': 'offline',
  face_to_face_lesson_in_the_classroom: 'offline',
  'präsenzunterricht_im_klassenzimmer': 'offline',
  'اتلغت_حصه_النهارده_رسميا': 'cancelled', 'اتلغت_حصة_النهاردة_رسميا': 'cancelled',
  todays_lesson_was_officially_cancelled: 'cancelled',
  die_heutige_stunde_wurde_offiziell_abgesagt: 'cancelled',
  'حصه_من_غير_مقابل_مادي': 'exempted', 'حصة_من_غير_مقابل_مادي': 'exempted',
  lesson_with_no_payment_required: 'exempted',
  unterricht_ohne_jede_bezahlung: 'exempted',
  'دخل_حصص_المراجعه': 'income', 'دخل_حصص_المراجعة': 'income',
  revision_lesson_income: 'income',
  'مصاريف_خامات_التدريس': 'expense',
  teaching_supplies_expenses: 'expense',
  'كل_تمانيه_وخمسين_يوم': 'every_58_days', 'كل_تمانية_وخمسين_يوم': 'every_58_days',
  every_fifty_eight_days: 'every_58_days',
  'alle_achtundfünfzig_tage': 'every_58_days',
  'كل_تمانيه_وخمسين_شهر': 'every_58_months', 'كل_تمانية_وخمسين_شهر': 'every_58_months',
  every_fifty_eight_months: 'every_58_months',
  'alle_achtundfünfzig_monate': 'every_58_months',
  'كل_تسعه_وخمسين_يوم': 'every_59_days', 'كل_تسعة_وخمسين_يوم': 'every_59_days',
  every_fifty_nine_days: 'every_59_days',
  'alle_neunundfünfzig_tage': 'every_59_days',
};
// R71: وصلني تمن الحصة بالكامل re-billed, لسه مستني تمن الحصة owing,
// دفع نص تمن الحصة بس partial, حضر من بداية الحصة لنهايتها present,
// ما جاش حصة النهاردة خالص absent, حصة عن بعد على زوم online, حصة
// حضورية داخل الفصل offline, لغينا حصة النهاردة خلاص cancelled, حصة
// هدية من غير حساب exempt, دخل دروس المجموعات/مصاريف التنقل اليومي
// finance categories, كل ستة/سبعة وخمسين frequencies.
const R71_TOK: Record<string, string> = {
  'وصلني_تمن_الحصه_بالكامل': 'paid', 'وصلني_تمن_الحصة_بالكامل': 'paid',
  full_lesson_payment_received_today: 'paid',
  'stundengebühr_vollständig_eingegangen': 'paid',
  'لسه_مستني_تمن_الحصه': 'not_paid', 'لسه_مستني_تمن_الحصة': 'not_paid',
  still_waiting_for_the_lesson_payment: 'not_paid',
  'warte_noch_auf_die_stundengebühr': 'not_paid',
  'دفع_نص_تمن_الحصه_بس': 'partial', 'دفع_نص_تمن_الحصة_بس': 'partial',
  paid_half_of_the_course_fee_only: 'partial',
  'nur_die_hälfte_der_stundengebühr_bezahlt': 'partial',
  'حضر_من_بدايه_الحصه_لنهايتها': 'present', 'حضر_من_بداية_الحصة_لنهايتها': 'present',
  attended_the_entire_session_today: 'present',
  'war_während_der_gesamten_stunde_da': 'present',
  'ما_جاش_حصه_النهارده_خالص': 'absent', 'ما_جاش_حصة_النهاردة_خالص': 'absent',
  skipped_todays_class_entirely: 'absent',
  hat_die_heutige_stunde_verpasst: 'absent',
  'حصه_عن_بعد_علي_زوم': 'online', 'حصة_عن_بعد_على_زوم': 'online',
  remote_lesson_via_zoom: 'online',
  fernstunde_per_zoom: 'online',
  'حصه_حضوريه_داخل_الفصل': 'offline', 'حصة_حضورية_داخل_الفصل': 'offline',
  in_person_lesson_at_the_center: 'offline',
  unterricht_im_klassenzimmer_vor_ort: 'offline',
  'لغينا_حصه_النهارده_خلاص': 'cancelled', 'لغينا_حصة_النهاردة_خلاص': 'cancelled',
  we_called_off_todays_class: 'cancelled',
  die_heutige_stunde_ist_abgesagt_worden: 'cancelled',
  'حصه_هديه_من_غير_حساب': 'exempted', 'حصة_هدية_من_غير_حساب': 'exempted',
  lesson_offered_at_zero_cost: 'exempted',
  stunde_zum_nulltarif: 'exempted',
  'دخل_دروس_المجموعات': 'income',
  group_lesson_income: 'income',
  'مصاريف_التنقل_اليومي': 'expense',
  transport_expenses: 'expense',
  'كل_سته_وخمسين_يوم': 'every_56_days', 'كل_ستة_وخمسين_يوم': 'every_56_days',
  every_fifty_six_days: 'every_56_days',
  'alle_sechsundfünfzig_tage': 'every_56_days',
  'كل_سته_وخمسين_شهر': 'every_56_months', 'كل_ستة_وخمسين_شهر': 'every_56_months',
  every_fifty_six_months: 'every_56_months',
  'alle_sechsundfünfzig_monate': 'every_56_months',
  'كل_سبعه_وخمسين_يوم': 'every_57_days', 'كل_سبعة_وخمسين_يوم': 'every_57_days',
  every_fifty_seven_days: 'every_57_days',
  'alle_siebenundfünfzig_tage': 'every_57_days',
};
// R70: استلمت تمن الحصة كامل re-billed, لسه تمن الحصة ما وصلش owing,
// دفع جزء من تمن الحصة partial, حضر الحصة من أولها present,
// ما حضرش حصة النهاردة absent, حصة لايف على جوجل ميت online, حصة
// حضورية في قاعة المحاضرات offline, حصة النهاردة اتشالت من الجدول
// cancelled, حصة مجانية تماما exempt, دخل الحصص الفردية/مصاريف
// الطباعة والتصوير finance categories, كل أربعة/خمسة وخمسين frequencies.
const R70_TOK: Record<string, string> = {
  'استلمت_تمن_الحصه_كامل': 'paid', 'استلمت_تمن_الحصة_كامل': 'paid',
  course_fee_paid_in_full: 'paid',
  'kursgebühr_komplett_erhalten': 'paid',
  'لسه_تمن_الحصه_ما_وصلش': 'not_paid', 'لسه_تمن_الحصة_ما_وصلش': 'not_paid',
  lesson_payment_has_not_arrived_yet: 'not_paid',
  stundenbetrag_noch_nicht_eingegangen: 'not_paid',
  'دفع_جزء_من_تمن_الحصه': 'partial', 'دفع_جزء_من_تمن_الحصة': 'partial',
  paid_part_of_the_lesson_fee: 'partial',
  'teil_der_stundengebühr_bezahlt': 'partial',
  'حضر_الحصه_من_أولها': 'present', 'حضر_الحصة_من_أولها': 'present',
  attended_class_from_start_to_finish: 'present',
  war_die_ganze_stunde_anwesend: 'present',
  'ما_حضرش_حصه_النهارده': 'absent', 'ما_حضرش_حصة_النهاردة': 'absent',
  was_absent_from_todays_lesson: 'absent',
  fehlte_in_der_heutigen_stunde: 'absent',
  'حصه_لايف_علي_جوجل_ميت': 'online', 'حصة_لايف_على_جوجل_ميت': 'online',
  live_class_on_google_meet: 'online',
  'live_stunde_über_google_meet': 'online',
  'حصه_حضوريه_في_قاعه_المحاضرات': 'offline', 'حصة_حضورية_في_قاعة_المحاضرات': 'offline',
  face_to_face_lesson_at_the_centre: 'offline',
  'präsenzstunde_im_zentrum': 'offline',
  'حصه_النهارده_اتشالت_من_الجدول': 'cancelled', 'حصة_النهاردة_اتشالت_من_الجدول': 'cancelled',
  todays_lesson_has_been_called_off: 'cancelled',
  die_heutige_stunde_wurde_gestrichen: 'cancelled',
  'حصه_مجانيه_تماما': 'exempted', 'حصة_مجانية_تماما': 'exempted',
  lesson_completely_free_of_charge: 'exempted',
  'stunde_völlig_kostenlos': 'exempted',
  'دخل_الحصص_الفرديه': 'income', 'دخل_الحصص_الفردية': 'income',
  private_lesson_revenue: 'income',
  'مصاريف_الطباعه_والتصوير': 'expense', 'مصاريف_الطباعة_والتصوير': 'expense',
  printing_and_photocopying_expenses: 'expense',
  'كل_أربعه_وخمسين_يوم': 'every_54_days', 'كل_أربعة_وخمسين_يوم': 'every_54_days',
  every_fifty_four_days: 'every_54_days',
  'alle_vierundfünfzig_tage': 'every_54_days',
  'كل_أربعه_وخمسين_شهر': 'every_54_months', 'كل_أربعة_وخمسين_شهر': 'every_54_months',
  every_fifty_four_months: 'every_54_months',
  'alle_vierundfünfzig_monate': 'every_54_months',
  'كل_خمسه_وخمسين_يوم': 'every_55_days', 'كل_خمسة_وخمسين_يوم': 'every_55_days',
  every_fifty_five_days: 'every_55_days',
  'alle_fünfundfünfzig_tage': 'every_55_days',
};
// R69: قبضت فلوس الدرس خلاص re-billed, لسه مستني تحويل الحصة owing,
// دفعت دفعة أولى بس partial, حضرت والتزمت بالحصة present,
// غاب عن درس النهاردة absent, درس مباشر عبر زوم online, حصة في
// قاعة الدرس offline, ألغينا حصة بكرة cancelled, حصة هدية من غير
// مقابل exempt, دخل الحصص الجماعية/stationery expenses finance
// categories, كل اتنين/تلاتة وخمسين frequencies.
const R69_TOK: Record<string, string> = {
  'قبضت_فلوس_الدرس_خلاص': 'paid',
  lesson_fee_received_in_full: 'paid',
  'kursgebühr_erhalten': 'paid',
  'لسه_مستني_تحويل_الحصه': 'not_paid', 'لسه_مستني_تحويل_الحصة': 'not_paid',
  payment_for_the_lesson_is_still_pending: 'not_paid',
  'zahlung_für_die_stunde_steht_noch_aus': 'not_paid',
  'دفعت_دفعه_أولي_بس': 'partial', 'دفعت_دفعة_أولى_بس': 'partial',
  paid_a_first_installment_only: 'partial',
  nur_eine_anzahlung_bezahlt: 'partial',
  'حضرت_والتزمت_بالحصه': 'present', 'حضرت_والتزمت_بالحصة': 'present',
  attended_the_lesson_on_time: 'present',
  'war_pünktlich_im_unterricht': 'present',
  'غاب_عن_درس_النهارده': 'absent', 'غاب_عن_درس_النهاردة': 'absent',
  missed_todays_class_entirely: 'absent',
  hat_die_stunde_heute_verpasst: 'absent',
  'درس_مباشر_عبر_زوم': 'online',
  live_lesson_over_zoom: 'online',
  'live_unterricht_über_zoom': 'online',
  'حصه_في_قاعه_الدرس': 'offline', 'حصة_في_قاعة_الدرس': 'offline',
  lesson_in_the_classroom: 'offline',
  unterricht_im_klassenzimmer: 'offline',
  'ألغينا_حصه_بكره': 'cancelled', 'ألغينا_حصة_بكرة': 'cancelled',
  tomorrows_lesson_is_cancelled: 'cancelled',
  die_stunde_morgen_ist_abgesagt: 'cancelled',
  'حصه_هديه_من_غير_مقابل': 'exempted', 'حصة_هدية_من_غير_مقابل': 'exempted',
  gift_lesson_at_no_charge: 'exempted',
  geschenkstunde_ohne_kosten: 'exempted',
  'دخل_الحصص_الجماعيه': 'income', 'دخل_الحصص_الجماعية': 'income',
  group_lesson_revenue: 'income',
  stationery_expenses: 'expense',
  'مصاريف_الورق_والحبر': 'expense',
  'كل_اتنين_وخمسين_يوم': 'every_52_days',
  every_fifty_two_days: 'every_52_days',
  'alle_zweiundfünfzig_tage': 'every_52_days',
  'كل_اتنين_وخمسين_شهر': 'every_52_months',
  every_fifty_two_months: 'every_52_months',
  'alle_zweiundfünfzig_monate': 'every_52_months',
  'كل_تلاته_وخمسين_يوم': 'every_53_days', 'كل_تلاتة_وخمسين_يوم': 'every_53_days',
  every_fifty_three_days: 'every_53_days',
  'alle_dreiundfünfzig_tage': 'every_53_days',
};
// R68: استلمت فلوس الحصة كاش re-billed, لسه مدفعش تمن الحصة owing,
// دفع نص المبلغ بس partial, حضرت من أول دقيقة لآخر دقيقة present,
// غابت عن حصة النهاردة absent, حصة أونلاين على النت online, درس
// حضوري في المدرسة offline, حصة النهاردة اتلغت خلاص cancelled,
// الحصة دي من غير فلوس exempt, دخل الدروس الأونلاين/internet
// expenses finance categories, كل خمسين شهر/واحد وخمسين frequencies.
const R68_TOK: Record<string, string> = {
  'استلمت_فلوس_الحصه_كاش': 'paid', 'استلمت_فلوس_الحصة_كاش': 'paid',
  the_lesson_payment_has_arrived: 'paid',
  'zahlung_für_die_stunde_eingegangen': 'paid',
  'لسه_مدفعش_تمن_الحصه': 'not_paid', 'لسه_مدفعش_تمن_الحصة': 'not_paid',
  lesson_fee_remains_unpaid: 'not_paid',
  'stundengebühr_ist_noch_offen': 'not_paid',
  'دفع_نص_المبلغ_بس': 'partial',
  half_the_lesson_fee_was_paid: 'partial',
  'die_hälfte_der_gebühr_bezahlt': 'partial',
  'حضرت_من_أول_دقيقه_لآخر_دقيقه': 'present', 'حضرت_من_أول_دقيقة_لآخر_دقيقة': 'present',
  present_for_the_whole_session: 'present',
  die_ganze_zeit_anwesend_gewesen: 'present',
  'غابت_عن_حصه_النهارده': 'absent', 'غابت_عن_حصة_النهاردة': 'absent',
  absent_from_todays_lesson: 'absent',
  war_heute_nicht_da: 'absent',
  'حصه_أونلاين_علي_النت': 'online', 'حصة_أونلاين_على_النت': 'online',
  lesson_held_online_via_video: 'online',
  'online_unterricht_über_zoom': 'online',
  'درس_حضوري_في_المدرسه': 'offline', 'درس_حضوري_في_المدرسة': 'offline',
  lesson_at_the_school_building: 'offline',
  unterricht_vor_ort_in_der_schule: 'offline',
  'حصه_النهارده_اتلغت_خلاص': 'cancelled', 'حصة_النهاردة_اتلغت_خلاص': 'cancelled',
  lesson_cancelled_for_today: 'cancelled',
  stunde_heute_abgesagt: 'cancelled',
  'الحصه_دي_من_غير_فلوس': 'exempted', 'الحصة_دي_من_غير_فلوس': 'exempted',
  free_trial_lesson: 'exempted',
  'probestunde_ohne_gebühr': 'exempted',
  'دخل_الدروس_الأونلاين': 'income',
  online_lesson_income: 'income',
  course_subscription_revenue: 'income',
  internet_expenses: 'expense',
  'مصاريف_الكتب_المدرسيه': 'expense', 'مصاريف_الكتب_المدرسية': 'expense',
  'كل_خمسين_شهر': 'every_50_months',
  every_fifty_months: 'every_50_months',
  'alle_fünfzig_monate': 'every_50_months',
  'كل_واحد_وخمسين_يوم': 'every_51_days',
  every_fifty_one_days: 'every_51_days',
  'alle_einundfünfzig_tage': 'every_51_days',
  'كل_واحد_وخمسين_شهر': 'every_51_months',
  every_fifty_one_months: 'every_51_months',
  'alle_einundfünfzig_monate': 'every_51_months',
};
// R67: تم سداد مبلغ الدرس بالكامل/وصل تحويل الحصة re-billed, الفلوس
// لسه ما وصلتش لحسابي owing, دفعت جزء من فلوس الحصة partial, حضرت
// الحصة كاملة present, did not show up absent, درس عبر مكالمة فيديو
// online, حصة وجها لوجه في السنتر offline, today lesson was called
// off cancelled, حصة مجانية للطالبة exempt, دخل الحصص الخاصة/مصاريف
// الكهربا finance categories, كل تمانية/تسعة وأربعين/ألفين frequencies.
const R67_TOK: Record<string, string> = {
  'تم_سداد_مبلغ_الدرس_بالكامل': 'paid',
  'وصل_تحويل_الحصه': 'paid', 'وصل_تحويل_الحصة': 'paid',
  lesson_fee_fully_settled: 'paid',
  'kursgebühr_vollständig_bezahlt': 'paid',
  'الفلوس_لسه_ما_وصلتش_لحسابي': 'not_paid',
  fee_still_not_paid: 'not_paid',
  'gebühr_noch_nicht_bezahlt': 'not_paid',
  'دفعت_جزء_من_فلوس_الحصه': 'partial', 'دفعت_جزء_من_فلوس_الحصة': 'partial',
  part_of_the_fee_paid: 'partial',
  'einen_teil_der_gebühr_bezahlt': 'partial',
  'حضرت_الحصه_كامله': 'present', 'حضرت_الحصة_كاملة': 'present',
  attended_from_start_to_finish: 'present',
  die_ganze_stunde_anwesend: 'present',
  did_not_show_up_for_the_lesson: 'absent',
  heute_nicht_zum_unterricht_gekommen: 'absent',
  'درس_عبر_مكالمه_فيديو': 'online', 'درس_عبر_مكالمة_فيديو': 'online',
  remote_lesson_over_the_internet: 'online',
  unterricht_per_videokonferenz: 'online',
  'حصه_وجها_لوجه_في_السنتر': 'offline', 'حصة_وجها_لوجه_في_السنتر': 'offline',
  face_to_face_lesson_at_the_center: 'offline',
  'präsenzunterricht_im_zentrum': 'offline',
  today_lesson_was_called_off: 'cancelled',
  'die_heutige_stunde_fällt_aus': 'cancelled',
  'حصه_مجانيه_للطالبه': 'exempted', 'حصة_مجانية_للطالبة': 'exempted',
  complimentary_lesson_no_fee: 'exempted',
  kostenfreie_probestunde: 'exempted',
  'دخل_الحصص_الخاصه': 'income', 'دخل_الحصص_الخاصة': 'income',
  private_tutoring_revenue: 'income',
  'إيرادات_الاشتراكات_الشهريه': 'income', 'إيرادات_الاشتراكات_الشهرية': 'income',
  'مصاريف_الكهربا': 'expense',
  'مصاريف_الطباعه': 'expense', 'مصاريف_الطباعة': 'expense',
  'كل_تمانيه_وأربعين_يوم': 'every_48_days', 'كل_تمانية_وأربعين_يوم': 'every_48_days',
  every_forty_eight_days: 'every_48_days',
  alle_achtundvierzig_tage: 'every_48_days',
  'كل_تمانيه_وأربعين_شهر': 'every_48_months', 'كل_تمانية_وأربعين_شهر': 'every_48_months',
  every_forty_eight_months: 'every_48_months',
  alle_achtundvierzig_monate: 'every_48_months',
  'كل_تسعه_وأربعين_يوم': 'every_49_days', 'كل_تسعة_وأربعين_يوم': 'every_49_days',
  every_forty_nine_days: 'every_49_days',
  alle_neunundvierzig_tage: 'every_49_days',
  'كل_ألفين_يوم': 'every_2000_days',
  every_two_thousand_days: 'every_2000_days',
  alle_zweitausend_tage: 'every_2000_days',
  'كل_ألفين_شهر': 'every_2000_months',
  every_two_thousand_months: 'every_2000_months',
  alle_zweitausend_monate: 'every_2000_months',
};
// R66: الفلوس وصلت كاملة/تم استلام مبلغ الحصة re-billed, المبلغ لسه
// ما اتدفعش owing, دفعت جزء صغير من المبلغ partial, حضرت الدرس من
// أوله لآخره present, غابت عن الحصة كلها absent, حصة مباشرة على
// الإنترنت online, حصة في مقر المدرسة offline, تم إلغاء حصة اليوم
// cancelled, درس مجاني تماما exempt, إيرادات الكورسات المسجلة/
// مصاريف الإنترنت finance categories, كل أربعة وأربعين/ألف frequencies.
const R66_TOK: Record<string, string> = {
  'الفلوس_وصلت_كامله': 'paid', 'الفلوس_وصلت_كاملة': 'paid',
  'تم_استلام_مبلغ_الحصه': 'paid', 'تم_استلام_مبلغ_الحصة': 'paid',
  'zahlung_vollständig_eingegangen': 'paid',
  'المبلغ_لسه_ما_اتدفعش': 'not_paid',
  'الفلوس_لسه_ما_جاتش': 'not_paid',
  'دفعت_جزء_صغير_من_المبلغ': 'partial', partial_amount_paid: 'partial',
  'حضرت_الدرس_من_أوله_لآخره': 'present',
  was_present_for_the_whole_lesson: 'present',
  'غابت_عن_الحصه_كلها': 'absent', 'غابت_عن_الحصة_كلها': 'absent',
  absent_for_the_entire_lesson: 'absent',
  'حصه_مباشره_علي_الإنترنت': 'online', 'حصة_مباشرة_على_الإنترنت': 'online',
  lesson_via_video_call: 'online', online_unterrichtsstunde: 'online',
  'حصه_في_مقر_المدرسه': 'offline', 'حصة_في_مقر_المدرسة': 'offline',
  in_person_lesson_at_school: 'offline',
  'تم_إلغاء_حصه_اليوم': 'cancelled', 'تم_إلغاء_حصة_اليوم': 'cancelled',
  die_stunde_wurde_abgesagt: 'cancelled',
  'درس_مجاني_تماما': 'exempted', free_lesson_for_the_student: 'exempted',
  'إيرادات_الكورسات_المسجله': 'income', 'إيرادات_الكورسات_المسجلة': 'income',
  online_course_revenue: 'income',
  'مبيعات_المذكرات_الدراسيه': 'income', 'مبيعات_المذكرات_الدراسية': 'income',
  'مصاريف_الإنترنت': 'expense', internet_costs: 'expense',
  'مصاريف_الأدوات_المكتبيه': 'expense', 'مصاريف_الأدوات_المكتبية': 'expense',
  'كل_أربعه_وأربعين_يوم': 'every_44_days', 'كل_أربعة_وأربعين_يوم': 'every_44_days',
  every_forty_four_days: 'every_44_days',
  alle_vierundvierzig_tage: 'every_44_days',
  'كل_أربعه_وأربعين_شهر': 'every_44_months', 'كل_أربعة_وأربعين_شهر': 'every_44_months',
  every_forty_four_months: 'every_44_months',
  alle_vierundvierzig_monate: 'every_44_months',
  'كل_سته_وأربعين_يوم': 'every_46_days', 'كل_ستة_وأربعين_يوم': 'every_46_days',
  every_forty_six_days: 'every_46_days',
  alle_sechsundvierzig_tage: 'every_46_days',
  'كل_سبعه_وأربعين_يوم': 'every_47_days', 'كل_سبعة_وأربعين_يوم': 'every_47_days',
  every_forty_seven_days: 'every_47_days',
  alle_siebenundvierzig_tage: 'every_47_days',
  'كل_ألف_يوم': 'every_1000_days',
  every_one_thousand_days: 'every_1000_days',
  alle_tausend_tage: 'every_1000_days',
  'كل_ألف_شهر': 'every_1000_months',
  every_one_thousand_months: 'every_1000_months',
  alle_tausend_monate: 'every_1000_months',
};
const R65_TOK: Record<string, string> = {
  'استلمت_فلوس_الحصه_كامله': 'paid', 'استلمت_فلوس_الحصة_كاملة': 'paid',
  'وصلني_المبلغ_علي_المحفظه': 'paid', 'وصلني_المبلغ_على_المحفظة': 'paid',
  'betrag_vollständig_erhalten': 'paid',
  'لسه_ما_دفعتش_حاجه': 'not_paid', 'لسه_ما_دفعتش_حاجة': 'not_paid',
  'لسه_المبلغ_ما_اتدفعش': 'not_paid',
  'دفعت_نص_المبلغ': 'partial', half_the_amount_paid: 'partial',
  'حضرت_الحصه_كلها_من_الأول_للآخر': 'present',
  'حضرت_الحصة_كلها_من_الأول_للآخر': 'present',
  attended_the_entire_lesson: 'present',
  'ما_جاتش_الحصه_خالص': 'absent', 'ما_جاتش_الحصة_خالص': 'absent',
  missed_the_whole_lesson: 'absent',
  'حصه_لايف_علي_زوم': 'online', 'حصة_لايف_على_زوم': 'online',
  live_on_zoom_lesson: 'online', per_videoanruf: 'online',
  'حصه_في_السنتر': 'offline', 'حصة_في_السنتر': 'offline',
  lesson_at_the_center: 'offline',
  der_unterricht_ist_ausgefallen: 'cancelled',
  'الحصه_اتلغت_من_الجدول': 'cancelled', 'الحصة_اتلغت_من_الجدول': 'cancelled',
  completely_free_lesson: 'exempted',
  kostenlose_unterrichtsstunde: 'exempted',
  'دخل_حصص_التقويه': 'income', 'دخل_حصص_التقوية': 'income',
  tutoring_income: 'income',
  'مبيعات_الكتب_المدرسيه': 'income', 'مبيعات_الكتب_المدرسية': 'income',
  'مصاريف_المواصلات': 'expense', transportation_costs: 'expense',
  'مصاريف_صيانه_العربيه': 'expense', 'مصاريف_صيانة_العربية': 'expense',
  'كل_واحد_وأربعين_يوم': 'every_41_days',
  every_forty_one_days: 'every_41_days',
  alle_einundvierzig_tage: 'every_41_days',
  'كل_واحد_وأربعين_شهر': 'every_41_months',
  every_forty_one_months: 'every_41_months',
  alle_einundvierzig_monate: 'every_41_months',
  'كل_اتنين_وأربعين_يوم': 'every_42_days',
  every_forty_two_days: 'every_42_days',
  alle_zweiundvierzig_tage: 'every_42_days',
  'كل_تلاته_وأربعين_يوم': 'every_43_days', 'كل_تلاتة_وأربعين_يوم': 'every_43_days',
  every_forty_three_days: 'every_43_days',
  alle_dreiundvierzig_tage: 'every_43_days',
  'كل_تسعميه_يوم': 'every_900_days', 'كل_تسعمية_يوم': 'every_900_days',
  every_nine_hundred_days: 'every_900_days',
  alle_neunhundert_tage: 'every_900_days',
  'كل_تسعميه_شهر': 'every_900_months', 'كل_تسعمية_شهر': 'every_900_months',
  every_nine_hundred_months: 'every_900_months',
  alle_neunhundert_monate: 'every_900_months',
};
// R64: قبضت الحساب كامل/التحويل وصل حسابي re-billed, لسه عليها حساب
// مفتوح owing, سددت جزء من الحساب partial, حضرت الحصة من أولها
// present, ما جاتش درس النهاردة absent, حصة بث مباشر أونلاين online,
// حصة حضورية في المدرسة offline, der Unterricht wurde abgesagt
// cancelled, حصة بلا مقابل مادي exempt, دخل الكورسات الأونلاين/
// مصاريف التصوير finance categories, كل سبعة وتلاتين/تمنمية frequencies.
const R64_TOK: Record<string, string> = {
  'قبضت_الحساب_كامل': 'paid', 'التحويل_وصل_حسابي': 'paid',
  money_hit_my_account: 'paid',
  'لسه_عليها_حساب_مفتوح': 'not_paid', amount_remains_unpaid: 'not_paid',
  'سددت_جزء_من_الحساب': 'partial', paid_the_first_installment: 'partial',
  'حضرت_الحصه_من_أولها': 'present', 'حضرت_الحصة_من_أولها': 'present',
  was_present_for_the_whole_class: 'present',
  'ما_جاتش_درس_النهارده': 'absent', 'ما_جاتش_درس_النهاردة': 'absent',
  'غابت_عن_الحصه_اليوم': 'absent', 'غابت_عن_الحصة_اليوم': 'absent',
  was_absent_from_class: 'absent',
  'حصه_بث_مباشر_أونلاين': 'online', 'حصة_بث_مباشر_أونلاين': 'online',
  virtual_live_lesson: 'online', per_online_meeting: 'online',
  'حصه_حضوريه_في_المدرسه': 'offline', 'حصة_حضورية_في_المدرسة': 'offline',
  in_person_at_school: 'offline',
  der_unterricht_wurde_abgesagt: 'cancelled',
  'الحصه_اتشالت_من_الجدول': 'cancelled', 'الحصة_اتشالت_من_الجدول': 'cancelled',
  'حصه_بلا_مقابل_مادي': 'exempted', 'حصة_بلا_مقابل_مادي': 'exempted',
  free_session_no_charge: 'exempted',
  'دخل_الكورسات_الأونلاين': 'income', online_course_income: 'income',
  'مبيعات_المذكرات_الورقيه': 'income', 'مبيعات_المذكرات_الورقية': 'income',
  'مصاريف_التصوير': 'expense', printing_and_copying: 'expense',
  'فاتوره_الإنترنت': 'expense', 'فاتورة_الإنترنت': 'expense',
  'كل_سبعه_وتلاتين_يوم': 'every_37_days', 'كل_سبعة_وتلاتين_يوم': 'every_37_days',
  every_thirty_seven_days: 'every_37_days',
  'alle_siebenunddreißig_tage': 'every_37_days', alle_siebenunddreissig_tage: 'every_37_days',
  'كل_سبعه_وتلاتين_شهر': 'every_37_months', 'كل_سبعة_وتلاتين_شهر': 'every_37_months',
  every_thirty_seven_months: 'every_37_months',
  'alle_siebenunddreißig_monate': 'every_37_months', alle_siebenunddreissig_monate: 'every_37_months',
  'كل_تمانيه_وتلاتين_يوم': 'every_38_days', 'كل_تمانية_وتلاتين_يوم': 'every_38_days',
  every_thirty_eight_days: 'every_38_days',
  'alle_achtunddreißig_tage': 'every_38_days', alle_achtunddreissig_tage: 'every_38_days',
  'كل_تسعه_وتلاتين_يوم': 'every_39_days', 'كل_تسعة_وتلاتين_يوم': 'every_39_days',
  every_thirty_nine_days: 'every_39_days',
  'alle_neununddreißig_tage': 'every_39_days', alle_neununddreissig_tage: 'every_39_days',
  'كل_تمنميه_يوم': 'every_800_days', 'كل_تمنمية_يوم': 'every_800_days',
  every_eight_hundred_days: 'every_800_days', alle_achthundert_tage: 'every_800_days',
  'كل_تمنميه_شهر': 'every_800_months', 'كل_تمنمية_شهر': 'every_800_months',
  every_eight_hundred_months: 'every_800_months', alle_achthundert_monate: 'every_800_months',
};
const R63_TOK: Record<string, string> = {
  'الفلوس_دخلت_جيبي': 'paid', 'وصلني_التحويل_كامل': 'paid',
  payment_landed_in_my_account: 'paid',
  'لسه_الحساب_ما_اتسددش': 'not_paid', balance_is_still_unpaid: 'not_paid',
  'دفعت_أول_قسط': 'partial', erste_rate_bezahlt: 'partial',
  'حضرت_الدرس_كامل': 'present', attended_class_in_full: 'present',
  'ما_حضرتش_درس_النهارده': 'absent', 'ما_حضرتش_درس_النهاردة': 'absent',
  'لم_تحضر_الحصه_اليوم': 'absent', 'لم_تحضر_الحصة_اليوم': 'absent',
  did_not_show_up_for_class: 'absent',
  'حصه_عبر_الإنترنت_مباشره': 'online', 'حصة_عبر_الإنترنت_مباشرة': 'online',
  online_live_session: 'online', per_zoom_meeting: 'online',
  'حصه_وجها_لوجه_في_المركز': 'offline', 'حصة_وجها_لوجه_في_المركز': 'offline',
  on_site_lesson: 'offline',
  der_termin_wurde_gestrichen: 'cancelled',
  'حصه_من_غير_فلوس_خالص': 'exempted', 'حصة_من_غير_فلوس_خالص': 'exempted',
  kostenlose_stunde: 'exempted',
  'دخل_الدروس_الخصوصيه': 'income', 'دخل_الدروس_الخصوصية': 'income',
  private_lesson_income: 'income', 'مبيعات_الملازم': 'income',
  'مصاريف_التسويق': 'expense', marketing_expenses: 'expense',
  utility_bills: 'expense',
  'كل_أربعه_وتلاتين_يوم': 'every_34_days', 'كل_أربعة_وتلاتين_يوم': 'every_34_days',
  every_thirty_four_days: 'every_34_days',
  'alle_vierunddreißig_tage': 'every_34_days', alle_vierunddreissig_tage: 'every_34_days',
  'كل_أربعه_وتلاتين_شهر': 'every_34_months', 'كل_أربعة_وتلاتين_شهر': 'every_34_months',
  every_thirty_four_months: 'every_34_months',
  'alle_vierunddreißig_monate': 'every_34_months', alle_vierunddreissig_monate: 'every_34_months',
  'كل_خمسه_وتلاتين_يوم': 'every_35_days', 'كل_خمسة_وتلاتين_يوم': 'every_35_days',
  every_thirty_five_days: 'every_35_days',
  'alle_fünfunddreißig_tage': 'every_35_days', alle_fuenfunddreissig_tage: 'every_35_days',
  'كل_سته_وتلاتين_يوم': 'every_36_days', 'كل_ستة_وتلاتين_يوم': 'every_36_days',
  every_thirty_six_days: 'every_36_days',
  'alle_sechsunddreißig_tage': 'every_36_days', alle_sechsunddreissig_tage: 'every_36_days',
  'كل_سبعميه_يوم': 'every_700_days', 'كل_سبعمية_يوم': 'every_700_days',
  every_seven_hundred_days: 'every_700_days', alle_siebenhundert_tage: 'every_700_days',
  'كل_سبعميه_شهر': 'every_700_months', 'كل_سبعمية_شهر': 'every_700_months',
  every_seven_hundred_months: 'every_700_months', alle_siebenhundert_monate: 'every_700_months',
};
const R62_TOK: Record<string, string> = {
  'تم_تحويل_المبلغ_بالكامل': 'paid', 'الفلوس_بقت_عندي': 'paid',
  betrag_ist_eingegangen: 'paid',
  'لسه_المبلغ_ما_وصلش': 'not_paid', outstanding_balance_remains: 'not_paid',
  'دفعت_دفعه_أولي': 'partial', 'دفعت_دفعة_أولى': 'partial',
  anzahlung_geleistet: 'partial',
  'حضرت_من_أول_الحصه_لآخرها': 'present', 'حضرت_من_أول_الحصة_لآخرها': 'present',
  was_in_class_today: 'present',
  'ما_جاتش_الحصه_النهارده': 'absent', 'ما_جاتش_الحصة_النهاردة': 'absent',
  'غابت_عن_درس_النهارده': 'absent', 'غابت_عن_درس_النهاردة': 'absent',
  she_was_absent_today: 'absent',
  'حصه_لايف_أونلاين': 'online', 'حصة_لايف_أونلاين': 'online',
  live_online_class: 'online', per_livestream: 'online',
  in_person_class_session: 'offline',
  'حصه_حضور_شخصي': 'offline', 'حصة_حضور_شخصي': 'offline',
  der_unterricht_fällt_heute_aus: 'cancelled',
  'حصه_مجانا_من_غير_مقابل': 'exempted', 'حصة_مجانا_من_غير_مقابل': 'exempted',
  'مبيعات_الكورسات': 'income', course_sales: 'income',
  'أرباح_القناه': 'income', 'أرباح_القناة': 'income', channel_revenue: 'income',
  'مصاريف_الضيافه': 'expense', 'مصاريف_الضيافة': 'expense',
  hospitality_costs: 'expense', 'مصاريف_الإعلانات': 'expense',
  'مصاريف_الصيانه_الدوريه': 'expense', 'مصاريف_الصيانة_الدورية': 'expense',
  'كل_اتنين_وتلاتين_يوم': 'every_32_days', every_thirty_two_days: 'every_32_days',
  'alle_zweiunddreißig_tage': 'every_32_days', alle_zweiunddreissig_tage: 'every_32_days',
  'كل_اتنين_وتلاتين_شهر': 'every_32_months', every_thirty_two_months: 'every_32_months',
  'alle_zweiunddreißig_monate': 'every_32_months', alle_zweiunddreissig_monate: 'every_32_months',
  'كل_تلاته_وتلاتين_يوم': 'every_33_days', 'كل_تلاتة_وتلاتين_يوم': 'every_33_days',
  every_thirty_three_days: 'every_33_days',
  'alle_dreiunddreißig_tage': 'every_33_days', alle_dreiunddreissig_tage: 'every_33_days',
  'كل_خمسه_وأربعين_يوم': 'every_45_days', 'كل_خمسة_وأربعين_يوم': 'every_45_days',
  every_forty_five_days: 'every_45_days',
  'alle_fünfundvierzig_tage': 'every_45_days', alle_fuenfundvierzig_tage: 'every_45_days',
  'كل_ستميه_يوم': 'every_600_days', 'كل_ستمية_يوم': 'every_600_days',
  every_six_hundred_days: 'every_600_days', alle_sechshundert_tage: 'every_600_days',
  'كل_ستميه_شهر': 'every_600_months', 'كل_ستمية_شهر': 'every_600_months',
  every_six_hundred_months: 'every_600_months', alle_sechshundert_monate: 'every_600_months',
};
const R61_TOK: Record<string, string> = {
  'استلمت_المبلغ_كامل': 'paid', 'المبلغ_اتحول_خلاص': 'paid',
  'المبلغ_وصل_كامل': 'paid',
  amount_not_yet_paid: 'not_paid', 'في_فلوس_لسه_عليهم': 'not_paid',
  'دفعت_مبلغ_علي_الحساب': 'partial', 'دفعت_مبلغ_على_الحساب': 'partial',
  part_payment_made: 'partial',
  present_throughout: 'present', 'كانت_معانا_في_الحصه': 'present',
  'كانت_معانا_في_الحصة': 'present',
  'غابت_النهارده_عن_الحصه': 'absent', 'غابت_النهاردة_عن_الحصة': 'absent',
  she_missed_the_lesson: 'absent',
  'حصه_عن_بعد_بالفيديو': 'online', 'حصة_عن_بعد_بالفيديو': 'online',
  remote_video_lesson: 'online', per_videokonferenz: 'online',
  'حصه_في_الفصل': 'offline', 'حصة_في_الفصل': 'offline',
  stunde_findet_nicht_statt: 'cancelled',
  'حصه_بدون_رسوم': 'exempted', 'حصة_بدون_رسوم': 'exempted',
  'مبيعات_المذكرات': 'income', worksheet_sales: 'income',
  sponsorship_income: 'income', 'رعايه_القناه': 'income',
  'رعاية_القناة': 'income',
  cleaning_costs: 'expense', 'مصاريف_النضافه': 'expense',
  'مصاريف_النضافة': 'expense', software_subscription: 'expense',
  'اشتراك_البرامج': 'expense',
  'كل_سبعه_وعشرين_يوم': 'every_27_days', 'كل_سبعة_وعشرين_يوم': 'every_27_days',
  every_twenty_seven_days: 'every_27_days', alle_siebenundzwanzig_tage: 'every_27_days',
  'كل_سبعه_وعشرين_شهر': 'every_27_months', 'كل_سبعة_وعشرين_شهر': 'every_27_months',
  every_twenty_seven_months: 'every_27_months', alle_siebenundzwanzig_monate: 'every_27_months',
  'كل_تلاتين_يوم': 'every_30_days', every_thirty_days: 'every_30_days',
  alle_dreissig_tage: 'every_30_days', 'alle_dreißig_tage': 'every_30_days',
  'كل_واحد_وتلاتين_يوم': 'every_31_days', every_thirty_one_days: 'every_31_days',
  alle_einunddreissig_tage: 'every_31_days', 'alle_einunddreißig_tage': 'every_31_days',
  'كل_أربعميه_يوم': 'every_400_days', 'كل_أربعمية_يوم': 'every_400_days',
  every_four_hundred_days: 'every_400_days', alle_vierhundert_tage: 'every_400_days',
  'كل_أربعميه_شهر': 'every_400_months', 'كل_أربعمية_شهر': 'every_400_months',
  every_four_hundred_months: 'every_400_months', alle_vierhundert_monate: 'every_400_months',
  'كل_خمسميه_يوم': 'every_500_days', 'كل_خمسمية_يوم': 'every_500_days',
  every_five_hundred_days: 'every_500_days', alle_fuenfhundert_tage: 'every_500_days',
  'alle_fünfhundert_tage': 'every_500_days',
};
const R60_TOK: Record<string, string> = {
  'تم_استلام_الفلوس': 'paid', alles_beglichen: 'paid',
  'المبلغ_ما_اتحولش': 'not_paid', balance_remaining: 'not_paid',
  'في_مبلغ_باقي_عليهم': 'not_paid',
  'حولت_جزء_من_المبلغ': 'partial', paid_part_of_it: 'partial',
  'كانت_موجوده_طول_الحصه': 'present', 'كانت_موجودة_طول_الحصة': 'present',
  stayed_for_the_lesson: 'present', she_was_there: 'present',
  'غيبت_عن_الحصه': 'absent', 'غيبت_عن_الحصة': 'absent',
  'حصه_مكالمه_فيديو': 'online', 'حصة_مكالمة_فيديو': 'online',
  video_call_lesson: 'online', per_videocall: 'online',
  'حصه_حضوريه_في_السنتر': 'offline', 'حصة_حضورية_في_السنتر': 'offline',
  face_to_face_at_school: 'offline',
  'اتلغت_الحصه_النهارده': 'cancelled', 'اتلغت_الحصة_النهاردة': 'cancelled',
  session_was_called_off: 'cancelled',
  complimentary_lesson: 'exempted',
  'مجانيه_من_عندي': 'exempted', 'مجانية_من_عندي': 'exempted',
  'مبيعات_الكتب': 'income', youtube_income: 'income',
  'عائد_الإعلانات': 'income', ad_revenue: 'income',
  werbeeinnahmen: 'income', 'دخل_اليوتيوب': 'income',
  'إيراد_الإعلانات': 'income',
  'أجره_القاعه': 'expense', 'أجرة_القاعة': 'expense',
  hall_rental: 'expense', saalmiete: 'expense',
  office_supplies: 'expense', 'تأمين_صحي': 'expense',
  health_insurance: 'expense', 'مصاريف_التأمين': 'expense',
  insurance_premium: 'expense',
  'كل_اتنين_وعشرين_يوم': 'every_22_days', every_twenty_two_days: 'every_22_days',
  alle_zweiundzwanzig_tage: 'every_22_days',
  'كل_اتنين_وعشرين_شهر': 'every_22_months', every_twenty_two_months: 'every_22_months',
  alle_zweiundzwanzig_monate: 'every_22_months',
  'كل_تلاته_وعشرين_يوم': 'every_23_days', 'كل_تلاتة_وعشرين_يوم': 'every_23_days',
  every_twenty_three_days: 'every_23_days', alle_dreiundzwanzig_tage: 'every_23_days',
  'كل_أربعه_وعشرين_يوم': 'every_24_days', 'كل_أربعة_وعشرين_يوم': 'every_24_days',
  every_twenty_four_days: 'every_24_days', alle_vierundzwanzig_tage: 'every_24_days',
  'كل_أربعه_وعشرين_شهر': 'every_24_months', 'كل_أربعة_وعشرين_شهر': 'every_24_months',
  every_twenty_four_months: 'every_24_months', alle_vierundzwanzig_monate: 'every_24_months',
  'كل_سته_وعشرين_يوم': 'every_26_days', 'كل_ستة_وعشرين_يوم': 'every_26_days',
  every_twenty_six_days: 'every_26_days', alle_sechsundzwanzig_tage: 'every_26_days',
  'كل_تمانيه_وعشرين_يوم': 'every_28_days', 'كل_تمانية_وعشرين_يوم': 'every_28_days',
  every_twenty_eight_days: 'every_28_days', alle_achtundzwanzig_tage: 'every_28_days',
  'كل_تسعه_وعشرين_يوم': 'every_29_days', 'كل_تسعة_وعشرين_يوم': 'every_29_days',
  every_twenty_nine_days: 'every_29_days', alle_neunundzwanzig_tage: 'every_29_days',
  'كل_تلتميه_يوم': 'every_300_days', 'كل_تلتمية_يوم': 'every_300_days',
  every_three_hundred_days: 'every_300_days', alle_dreihundert_tage: 'every_300_days',
  'كل_تلتميه_شهر': 'every_300_months', 'كل_تلتمية_شهر': 'every_300_months',
  every_three_hundred_months: 'every_300_months', alle_dreihundert_monate: 'every_300_months',
};
const R59_TOK: Record<string, string> = {
  'الفلوس_وصلت_خلاص': 'paid', payment_received_in_full: 'paid',
  'خالص_الحساب': 'paid', 'المديونيه_اتسددت': 'paid',
  'المديونية_اتسددت': 'paid', paid_in_full_already: 'paid',
  'المبلغ_لسه_مستحق': 'not_paid', payment_still_due: 'not_paid',
  noch_nicht_bezahlt: 'not_paid', 'عليها_مبلغ_متبقي': 'not_paid',
  'لسه_الحساب_ما_اتدفعش': 'not_paid',
  partially_settled: 'partial', 'سددت_نصف_المبلغ': 'partial',
  'die_hälfte_bezahlt': 'partial',
  attended_the_whole_lesson: 'present',
  'موجوده_من_أول_الحصه': 'present', 'موجودة_من_أول_الحصة': 'present',
  'حصه_علي_جوجل_ميت': 'online', 'حصة_على_جوجل_ميت': 'online',
  per_google_meet: 'online',
  'حصه_في_المقر': 'offline', 'حصة_في_المقر': 'offline',
  in_person_at_the_center: 'offline', vor_ort_im_zentrum: 'offline',
  'الحصه_اتلغت_خلاص': 'cancelled', 'الحصة_اتلغت_خلاص': 'cancelled',
  termin_wurde_abgesagt: 'cancelled',
  'هديه_مني': 'exempted', 'هدية_مني': 'exempted',
  'حصه_هديه': 'exempted', 'حصة_هدية': 'exempted',
  additional_income: 'income', 'عوائد_الاستثمار': 'income',
  investment_returns: 'income', 'kapitalerträge': 'income',
  'أرباح_الأسهم': 'income', dividend_income: 'income',
  'إيجار_السنتر': 'expense', miete_zahlen: 'expense',
  'اشتراك_الإنترنت': 'expense', 'مصاريف_طباعه': 'expense',
  'مصاريف_طباعة': 'expense', printing_costs: 'expense',
  'تكاليف_الإعلان': 'expense', advertising_costs: 'expense',
  werbekosten: 'expense', 'صيانه_الأجهزه': 'expense',
  'صيانة_الأجهزة': 'expense', equipment_maintenance: 'expense',
  'كل_واحد_وعشرين_يوم': 'every_21_days', every_twenty_one_days: 'every_21_days',
  alle_einundzwanzig_tage: 'every_21_days',
  'كل_واحد_وعشرين_شهر': 'every_21_months', every_twenty_one_months: 'every_21_months',
  alle_einundzwanzig_monate: 'every_21_months',
  'كل_خمسه_وعشرين_يوم': 'every_25_days', 'كل_خمسة_وعشرين_يوم': 'every_25_days',
  every_twenty_five_days: 'every_25_days', alle_fünfundzwanzig_tage: 'every_25_days',
  'كل_ميه_يوم': 'every_100_days', 'كل_مية_يوم': 'every_100_days',
  every_hundred_days: 'every_100_days', alle_hundert_tage: 'every_100_days',
  'كل_ميه_شهر': 'every_100_months', 'كل_مية_شهر': 'every_100_months',
  every_hundred_months: 'every_100_months', alle_hundert_monate: 'every_100_months',
  'كل_ميتين_يوم': 'every_200_days', every_two_hundred_days: 'every_200_days',
  alle_zweihundert_tage: 'every_200_days',
};
const R58_TOK: Record<string, string> = {
  'تم_سداد_المبلغ': 'paid', 'المبلغ_وصلني': 'paid',
  'اتسددت_الفاتوره': 'paid', 'اتسددت_الفاتورة': 'paid',
  'خلاص_دفعت_كل_حاجه': 'paid', 'خلاص_دفعت_كل_حاجة': 'paid',
  'الفلوس_دخلت_الحساب': 'paid', settled_the_bill: 'paid',
  'دفعت_المبلغ_كله': 'paid', 'الحساب_اتقفل': 'paid',
  'لسه_عليها_فلوس': 'not_paid', amount_still_outstanding: 'not_paid',
  'الحساب_لسه_مفتوح': 'not_paid', 'لم_يتم_السداد_بعد': 'not_paid',
  'دفعت_خمسه_في_الميه': 'partial', 'دفعت_خمسة_في_المية': 'partial',
  five_percent_paid: 'partial', 'fünf_prozent_bezahlt': 'partial',
  'دفعت_مبلغ_صغير': 'partial', 'جزء_بسيط_اتدفع': 'partial',
  paid_a_little: 'partial', ein_bisschen_bezahlt: 'partial',
  'دفعت_حاجه_بسيطه': 'partial', 'دفعت_حاجة_بسيطة': 'partial',
  'حاضره_من_البدايه': 'present', 'حاضرة_من_البداية': 'present',
  was_in_class: 'present',
  microsoft_teams_lesson: 'online', per_teams: 'online',
  'حصه_زووم': 'online', 'حصة_زووم': 'online',
  'حصه_وش_لوش': 'offline', 'حصة_وش_لوش': 'offline',
  'اتلغت_من_عندهم': 'cancelled', session_cancelled_by_them: 'cancelled',
  'الحصه_مش_هتتم': 'cancelled', 'الحصة_مش_هتتم': 'cancelled',
  termin_abgesagt: 'cancelled',
  'حصه_مجانيه_بالكامل': 'exempted', 'حصة_مجانية_بالكامل': 'exempted',
  free_of_charge_lesson: 'exempted',
  'حصه_علي_حسابي': 'exempted', 'حصة_على_حسابي': 'exempted',
  'مرتب_المدرسه': 'income', 'مرتب_المدرسة': 'income',
  school_salary: 'income', 'إيرادات_الكورسات': 'income',
  course_revenue: 'income', 'kurserlöse': 'income',
  'مصاريف_مواصلات': 'expense', transport_costs: 'expense',
  'فاتوره_الكهرباء': 'expense', 'فاتورة_الكهرباء': 'expense',
  food_expenses: 'expense',
  'كل_تسعتاشر_يوم': 'every_19_days', every_nineteen_days: 'every_19_days',
  alle_neunzehn_tage: 'every_19_days',
  'كل_تسعتاشر_شهر': 'every_19_months', every_nineteen_months: 'every_19_months',
  alle_neunzehn_monate: 'every_19_months',
  'كل_عشرين_يوم': 'every_20_days', every_twenty_days: 'every_20_days',
  alle_zwanzig_tage: 'every_20_days',
  'كل_عشرين_شهر': 'every_20_months', every_twenty_months: 'every_20_months',
  alle_zwanzig_monate: 'every_20_months',
  'كل_تمانين_يوم': 'every_80_days', every_eighty_days: 'every_80_days',
  alle_achtzig_tage: 'every_80_days',
  'كل_تسعين_يوم': 'every_90_days', every_ninety_days: 'every_90_days',
  alle_neunzig_tage: 'every_90_days',
};
const AR38: Record<string, string> = { 'تم_استلام_الكاش': 'paid', 'money_is_in': 'paid', 'transfer_arrived': 'paid', 'geld_überwiesen': 'paid', 'قبضت_الفلوس': 'paid', 'bill_still_open': 'not_paid', 'ما_دفعوش_لسه': 'not_paid', 'payment_overdue': 'not_paid', 'دفعت_عشره_في_الميه': 'partial', 'دفعت_عشرة_في_المية': 'partial', 'ten_percent_paid': 'partial', 'zehn_prozent_bezahlt': 'partial', 'دفعت_حته_صغيره': 'partial', 'دفعت_حتة_صغيرة': 'partial', 'جزء_صغير_اتدفع': 'partial', 'كانت_حاضره_في_الحصه': 'present', 'كانت_حاضرة_في_الحصة': 'present', 'attended_the_session': 'present', 'حضرت_من_أول_الحصه': 'present', 'حضرت_من_اول_الحصه': 'present', 'ما_حضرتش_السيشن': 'absent', 'حصه_ويبكس': 'online', 'حصة_ويبكس': 'online', 'webex_lesson': 'online', 'per_webex': 'online', 'facebook_live_lesson': 'online', 'حصه_في_المدرسه': 'offline', 'حصة_في_المدرسة': 'offline', 'in_der_schule': 'offline', 'at_school_lesson': 'offline', 'الحصه_اتلغت_من_عندي': 'cancelled', 'الحصة_اتلغت_من_عندي': 'cancelled', 'lesson_got_cancelled': 'cancelled', 'stunde_wurde_abgesagt': 'cancelled', 'الدرس_اتكنسل': 'cancelled', 'الحصه_دي_هديه': 'exempted', 'الحصة_دي_هدية': 'exempted', 'بدون_مقابل_مادي': 'exempted', 'ohne_bezahlung': 'exempted', 'دروس_خصوصيه': 'income', 'دروس_خصوصية': 'income', 'private_lessons_income': 'income', 'nachhilfeeinnahmen': 'income', 'مصاريف_سفر': 'expense', 'travel_expenses': 'expense', 'reisekosten': 'expense', 'مصاريف_علاج': 'expense', 'كل_سبعتاشر_يوم': 'every_17_days', 'every_seventeen_days': 'every_17_days', 'alle_siebzehn_tage': 'every_17_days', 'كل_سبعتاشر_شهر': 'every_17_months', 'every_seventeen_months': 'every_17_months', 'alle_siebzehn_monate': 'every_17_months', 'كل_تمنتاشر_يوم': 'every_18_days', 'every_eighteen_days': 'every_18_days', 'alle_achtzehn_tage': 'every_18_days', 'كل_سبعين_يوم': 'every_70_days', 'every_seventy_days': 'every_70_days', 'alle_siebzig_tage': 'every_70_days', /* R57 lessons */ 'money_arrived': 'paid', 'payment_went_through': 'paid', 'تمت_عملية_الدفع': 'paid', 'تمت_عمليه_الدفع': 'paid', 'transfer_completed': 'paid', 'التحويل_تم': 'paid', 'استلمت_كاش': 'paid', 'geld_ist_da': 'paid', 'الفلوس_جت': 'paid', 'payment_still_outstanding': 'not_paid', 'لسه_ما_دفعوش': 'not_paid', 'awaiting_transfer': 'not_paid', 'invoice_unpaid': 'not_paid', 'الفاتورة_غير_مدفوعة': 'not_paid', 'الفاتوره_غير_مدفوعه': 'not_paid', 'no_payment_yet': 'not_paid', 'لسه_مفيش_دفع': 'not_paid', 'paid_a_fifth': 'partial', 'دفعت_الخمس': 'partial', 'twenty_percent_paid': 'partial', 'zwanzig_prozent_bezahlt': 'partial', 'دفعت_حتة_منها': 'partial', 'دفعت_حته_منها': 'partial', 'دفع_جزئي_من_المبلغ': 'partial', 'was_in_the_session': 'present', 'كانت_في_السيشن': 'present', 'حضرت_السيشن': 'present', 'joined_the_session': 'present', 'war_in_der_stunde': 'present', 'دخلت_الحصة': 'present', 'دخلت_الحصه': 'present', 'ما_ظهرتش': 'absent', 'غابت_عن_السيشن': 'absent', 'ما_دخلتش_الحصة': 'absent', 'ما_دخلتش_الحصه': 'absent', 'signal_lesson': 'online', 'حصة_سيجنال': 'online', 'حصه_سيجنال': 'online', 'per_signal': 'online', 'حصة_سكايب': 'online', 'حصه_سكايب': 'online', 'per_skype': 'online', 'حصة_أونلاين_على_زووم': 'online', 'حصه_أونلاين_علي_زووم': 'online', 'حصه_اونلاين_علي_زووم': 'online', 'حصة_في_السنتر': 'offline', 'حصه_في_السنتر': 'offline', 'vor_ort_stunde': 'offline', 'حضوري_في_السنتر': 'offline', 'im_zentrum': 'offline', 'حصة_في_المركز': 'offline', 'حصه_في_المركز': 'offline', 'الدرس_اتلغى_النهاردة': 'cancelled', 'الدرس_اتلغي_النهارده': 'cancelled', 'session_was_cancelled': 'cancelled', 'اتكنسلت_الحصة': 'cancelled', 'اتكنسلت_الحصه': 'cancelled', 'unterricht_fällt_aus': 'cancelled', 'no_charge_for_this_lesson': 'exempted', 'الحصة_دي_من_غير_حساب': 'exempted', 'الحصه_دي_من_غير_حساب': 'exempted', 'without_payment': 'exempted', 'بدون_دفع': 'exempted', 'gratis_stunde': 'exempted', 'كل_أربعتاشر_يوم': 'every_14_days', 'كل_اربعتاشر_يوم': 'every_14_days', 'every_fourteen_days': 'every_14_days', 'alle_vierzehn_tage': 'every_14_days', 'كل_أربعتاشر_شهر': 'every_14_months', 'كل_اربعتاشر_شهر': 'every_14_months', 'every_fourteen_months': 'every_14_months', 'alle_vierzehn_monate': 'every_14_months', 'كل_ستاشر_يوم': 'every_16_days', 'every_sixteen_days': 'every_16_days', 'alle_sechzehn_tage': 'every_16_days', 'كل_ستين_يوم': 'every_60_days', 'every_sixty_days': 'every_60_days', 'alle_sechzig_tage': 'every_60_days', 'بيع_مذكرات': 'income', 'notes_sales': 'income', 'skriptverkauf': 'income', 'side_income': 'income', 'دخل_جانبي': 'income', 'صيانة_لابتوب': 'expense', 'صيانه_لابتوب': 'expense', 'laptop_repair': 'expense', 'laptopreparatur': 'expense', 'مصاريف_أكل': 'expense', 'مصاريف_اكل': 'expense', /* R56 lessons */ 'amount_received_in_full': 'paid', 'تم_استلام_المبلغ_كاملا': 'paid', 'received_the_money': 'paid', 'وصلني_المبلغ': 'paid', 'payment_confirmed': 'paid', 'تم_تأكيد_الدفع': 'paid', 'zahlung_bestätigt': 'paid', 'payment_not_yet_received': 'not_paid', 'لسه_الفلوس_ما_وصلتش': 'not_paid', 'still_waiting_for_payment': 'not_paid', 'مستني_الدفع': 'not_paid', 'amount_still_pending': 'not_paid', 'المبلغ_لسه_معلق': 'not_paid', 'paid_a_third': 'partial', 'دفعت_التلت': 'partial', 'paid_one_third': 'partial', 'fifty_percent_paid': 'partial', 'fünfzig_prozent_bezahlt': 'partial', 'دفعت_شوية_منها': 'partial', 'دفعت_شويه_منها': 'partial', 'paid_a_little_of_it': 'partial', 'showed_up_for_class': 'present', 'حضرت_الحصة_كلها': 'present', 'حضرت_الحصه_كلها': 'present', 'كانت_موجودة_في_الحصة': 'present', 'كانت_موجوده_في_الحصه': 'present', 'attended_fully': 'present', 'غابت_عن_الحصة': 'absent', 'غابت_عن_الحصه': 'absent', 'war_abwesend': 'absent', 'ما_جتش_الحصة': 'absent', 'ما_جتش_الحصه': 'absent', 'skipped_the_lesson': 'absent', 'telegram_lesson': 'online', 'حصة_تيليجرام': 'online', 'حصه_تيليجرام': 'online', 'per_telegram': 'online', 'teams_lesson': 'online', 'حصة_تيمز': 'online', 'حصه_تيمز': 'online', 'google_meet_lesson': 'online', 'حصة_وجها_لوجه': 'offline', 'حصه_وجها_لوجه': 'offline', 'vor_ort_unterricht': 'offline', 'lesson_dropped': 'cancelled', 'اتلغت_حصة_النهاردة': 'cancelled', 'اتلغت_حصه_النهارده': 'cancelled', 'unterricht_abgesagt': 'cancelled', 'الحصة_اتكنسلت': 'cancelled', 'الحصه_اتكنسلت': 'cancelled', 'من_غير_مقابل': 'exempted', 'بدون_رسوم': 'exempted', 'مجانا_بالكامل': 'exempted', 'كل_تلاتاشر_يوم': 'every_13_days', 'every_thirteen_days': 'every_13_days', 'alle_dreizehn_tage': 'every_13_days', 'كل_تلاتاشر_شهر': 'every_13_months', 'every_thirteen_months': 'every_13_months', 'alle_dreizehn_monate': 'every_13_months', 'كل_خمستاشر_يوم': 'every_15_days', 'every_fifteen_days': 'every_15_days', 'alle_fünfzehn_tage': 'every_15_days', 'كل_خمسين_يوم': 'every_50_days', 'every_fifty_days': 'every_50_days', 'alle_fünfzig_tage': 'every_50_days', 'extra_income': 'income', 'بيع_كتب': 'income', 'book_sales': 'income', 'buchverkauf': 'income', 'household_expenses': 'expense', 'haushaltskosten': 'expense', 'تصليح_موبايل': 'expense', 'phone_repair': 'expense', 'handyreparatur': 'expense', /* R55 lessons */ 'zahlung_erledigt': 'paid', 'دفعته_خلاص': 'paid', 'paid_successfully': 'paid', 'erfolgreich_bezahlt': 'paid', 'betrag_eingezahlt': 'paid', 'cash_deposited': 'paid', 'أودعت_المبلغ': 'paid', 'اودعت_المبلغ': 'paid', 'balance_still_due': 'not_paid', 'عليها_مبلغ_لسه': 'not_paid', 'outstanding_balance': 'not_paid', 'لسه_ما_خلصش_الحساب': 'not_paid', 'rechnung_noch_offen': 'not_paid', 'المديونيه_لسه_قائمه': 'not_paid', 'المديونية_لسه_قائمة': 'not_paid', 'paid_two_thirds': 'partial', 'zwei_drittel_bezahlt': 'partial', 'دفعت_الربع': 'partial', 'quarter_paid': 'partial', 'ein_viertel_bezahlt': 'partial', 'دفعت_معظمها': 'partial', 'most_of_it_paid': 'partial', 'entered_the_lesson': 'present', 'war_im_unterricht': 'present', 'حضرت_الدرس': 'present', 'attended_the_class': 'present', 'am_unterricht_teilgenommen': 'present', 'nicht_teilgenommen': 'absent', 'ما_حضرتش_الدرس': 'absent', 'missed_the_lesson': 'absent', 'stunde_verpasst': 'absent', 'whatsapp_call_lesson': 'online', 'discord_lesson': 'online', 'حصه_ديسكورد': 'online', 'حصة_ديسكورد': 'online', 'meet_unterricht': 'online', 'حصه_واتساب': 'online', 'حصة_واتساب': 'online', 'per_whatsapp': 'online', 'الحصه_مش_هتتعمل': 'cancelled', 'الحصة_مش_هتتعمل': 'cancelled', 'lesson_will_not_take_place': 'cancelled', 'stunde_entfällt': 'cancelled', 'الدرس_مش_هيتعمل': 'cancelled', 'no_lesson_this_week': 'cancelled', 'مفيش_درس_الأسبوع_ده': 'cancelled', 'أول_حصه_مجانا': 'exempted', 'أول_حصة_مجانا': 'exempted', 'first_lesson_free': 'exempted', 'erste_stunde_gratis': 'exempted', 'حصه_تعارف_مجانيه': 'exempted', 'حصة_تعارف_مجانية': 'exempted', 'intro_lesson_free': 'exempted', 'كل_حداشر_يوم': 'every_11_days', 'every_eleven_days': 'every_11_days', 'alle_elf_tage': 'every_11_days', 'كل_حداشر_شهر': 'every_11_months', 'every_eleven_months': 'every_11_months', 'alle_elf_monate': 'every_11_months', 'كل_اتناشر_شهر': 'every_12_months', 'every_twelve_months': 'every_12_months', 'alle_zwölf_monate': 'every_12_months', 'كل_أربعين_يوم': 'every_40_days', 'كل_اربعين_يوم': 'every_40_days', 'every_forty_days': 'every_40_days', 'alle_vierzig_tage': 'every_40_days', 'هديه_ماليه': 'income', 'هدية_مالية': 'income', 'cash_gift': 'income', 'geldgeschenk': 'income', 'مكافأه_ماليه': 'income', 'مكافأة_مالية': 'income', 'اشتراك_جيم': 'expense', 'gym_membership': 'expense', 'مصاريف_عربيه': 'expense', 'مصاريف_عربية': 'expense', 'car_expenses': 'expense', 'autokosten': 'expense', /* R54 lessons */
  'مدفوع': 'paid', 'مدفوعة': 'paid', 'مدفوعه': 'paid', 'المدفوع': 'paid', 'تم_الدفع': 'paid', paid_off: 'paid',
  'مسددة': 'paid', 'مسدد': 'paid', 'مسدده': 'paid', 'المسددة': 'paid', 'المسدد': 'paid', 'خالصة': 'paid',
  'خالص': 'paid', 'خالصه': 'paid', 'سدد': 'paid', 'تم_السداد': 'paid', settled: 'paid', cleared: 'paid', paid_in_full: 'paid',
  'غير_مدفوع': 'not_paid', 'غير_مدفوعة': 'not_paid', 'غير_مدفوعه': 'not_paid', 'لم_يدفع': 'not_paid', unpaid: 'not_paid',
  'غير_مسددة': 'not_paid', 'غير_مسدد': 'not_paid', 'غير_مسدده': 'not_paid', 'مش_مسدد': 'not_paid', unsettled: 'not_paid',
  'معلق': 'pending', 'قيد_الانتظار': 'pending', 'جزئي': 'partial', 'جزئيا': 'partial', 'جزئياً': 'partial', 'جزئيه': 'partial', 'جزئية': 'partial',
  'معفي': 'exempted', 'معفى': 'exempted', 'معفية': 'exempted', 'معفاه': 'exempted', 'معفاة': 'exempted', 'المعفي': 'exempted', waived: 'exempted',
  'مجاناً': 'exempted', 'مجانا': 'exempted', 'مجاني': 'exempted', 'مجانية': 'exempted', 'مجانيه': 'exempted',
  'بدون_مقابل': 'exempted', 'بلا_مقابل': 'exempted', free: 'exempted', complimentary: 'exempted',
  'إعفاء': 'exemption', 'اعفاء': 'exemption', 'مقدم': 'advance_payment', 'دفع_مقدم': 'advance_payment',
  'مكتملة': 'completed', 'مكتمل': 'completed', 'مكتمله': 'completed', 'تمت': 'completed', 'انتهت': 'completed',
  'منتهية': 'completed', 'خلصت': 'completed', finished: 'completed', 'منجزة': 'completed', 'منجزه': 'completed', 'أنجزت': 'completed', 'انجزت': 'completed', 'دفعها': 'paid', 'دفعت': 'paid', 'مدفوعاً': 'paid', 'مدفوعا': 'paid', 'سددت': 'paid', 'سددها': 'paid', 'paid_up': 'paid', 'لم_يتم_الدفع': 'not_paid', 'بانتظار_الدفع': 'not_paid', 'مستحق': 'not_paid', 'مستحقة': 'not_paid', 'مستحقه': 'not_paid', 'آجل': 'not_paid', 'اجل': 'not_paid', 'بالآجل': 'not_paid', 'نصف_مدفوع': 'partial', 'مدفوع_جزئياً': 'partial', 'مدفوع_جزئيا': 'partial', 'دفع_جزئي': 'partial', 'half_paid': 'partial', 'partly_paid': 'partial', 'عربون': 'advance_payment', 'دفعة_مقدمة': 'advance_payment', 'دفعه_مقدمه': 'advance_payment', 'مقدماً': 'advance_payment', 'مقدما': 'advance_payment', 'deposit': 'advance_payment', 'حضر': 'present', 'حضرت': 'present', 'موجود': 'present', 'موجودة': 'present', 'موجوده': 'present', 'غاب': 'absent', 'غابت': 'absent', 'لم_يحضر': 'absent', 'لم_تحضر': 'absent', 'غير_حاضر': 'absent', 'مش_حاضر': 'absent', 'ما_حضرش': 'absent', 'محضرش': 'absent', 'no_show': 'absent', 'تأخر': 'late', 'تاخر': 'late', 'تأخرت': 'late', 'وصل_متأخر': 'late', 'حاضر_متأخر': 'late', 'اون_لاين': 'online', 'أون_لاين': 'online', 'إنترنت': 'online', 'انترنت': 'online', 'internet': 'online', 'بالزوم': 'online', 'google_meet': 'online', 'جوجل_ميت': 'online', 'وجهاً_لوجه': 'offline', 'بالحضور': 'offline', 'شخصياً': 'offline', 'شخصيا': 'offline', 'حضور_فعلي': 'offline', 'اكتملت': 'completed', 'اكتمل': 'completed', 'تمت_الحصة': 'completed', 'خلصت_الحصة': 'completed', 'done': 'completed', 'ended': 'completed', 'تم_الإلغاء': 'cancelled', 'تم_الالغاء': 'cancelled', 'ألغيت_الحصة': 'cancelled', 'الغيت_الحصة': 'cancelled', 'اتحذفت': 'deleted', 'انحذفت': 'deleted', 'حذفت': 'deleted', 'أرشفت': 'archived', 'ارشفت': 'archived', 'في_الأرشيف': 'archived', 'قادمة': 'scheduled', 'قادمه': 'scheduled', 'مقررة': 'scheduled', 'مقرره': 'scheduled', 'upcoming': 'scheduled', 'قيد_التحصيل': 'pending', 'بانتظار': 'pending', 'بدأت': 'in_progress', 'بدات': 'in_progress', 'شغالة': 'in_progress', 'شغاله': 'in_progress', 'started': 'in_progress', 'ongoing': 'in_progress', 'كل_حصة': 'per_lesson', 'بالجلسة': 'per_lesson', 'شهرياً': 'monthly', 'شهريا': 'monthly', 'أسبوعياً': 'weekly', 'اسبوعيا': 'weekly', 'سنوياً': 'yearly', 'يومياً': 'daily', 'تم_التحصيل': 'paid', 'محصلة': 'paid', 'محصل': 'paid', 'قبضت': 'paid', 'تم_القبض': 'paid', 'مدفوع_بالكامل': 'paid', 'دفع_بالكامل': 'paid', 'سدد_بالكامل': 'paid', 'تم_استلام_المبلغ': 'paid', 'المدفوعة': 'paid', 'fully_paid': 'paid', 'payment_received': 'paid', 'prepaid': 'paid', 'مدفوع_مقدماً': 'paid', 'مش_دافع': 'not_paid', 'ما_دفعش': 'not_paid', 'مادفعش': 'not_paid', 'لم_يسدد': 'not_paid', 'ما_سددش': 'not_paid', 'مديون': 'not_paid', 'مديونة': 'not_paid', 'عليه_فلوس': 'not_paid', 'مش_مدفوعة': 'not_paid', 'متأخر_في_الدفع': 'not_paid', 'outstanding': 'not_paid', 'overdue': 'not_paid', 'معفيه': 'exempted', 'إعفاء_كامل': 'exempted', 'اعفاء_كامل': 'exempted', 'خصم_كامل': 'exempted', 'free_of_charge': 'exempted', 'no_charge': 'exempted', 'بدون_فلوس': 'exempted', 'من_غير_فلوس': 'exempted', 'على_حسابي': 'exempted', 'دفع_جزء': 'partial', 'جزء_مدفوع': 'partial', 'دفعة_جزئية': 'partial', 'سدد_جزء': 'partial', 'نص_المبلغ': 'partial', 'part_paid': 'partial', 'partially': 'partial', 'دفعة_أولى': 'advance_payment', 'دفعة_اولى': 'advance_payment', 'قسط_مقدم': 'advance_payment', 'مقدم_الحجز': 'advance_payment', 'رصيد_مقدم': 'advance_payment', 'تحت_الحساب': 'advance_payment', 'advance': 'advance_payment', 'دخل_الحصة': 'present', 'دخلت': 'present', 'انضم': 'present', 'انضمت': 'present', 'حضر_الحصة': 'present', 'joined': 'present', 'attended': 'present', 'ماجاش': 'absent', 'ما_جاش': 'absent', 'مجاش': 'absent', 'ما_حضرتش': 'absent', 'تغيب': 'absent', 'تغيبت': 'absent', 'متغيب': 'absent', 'متغيبة': 'absent', 'فاتته_الحصة': 'absent', 'فاتتها_الحصة': 'absent', 'مريض': 'absent', 'مريضة': 'absent', 'عيان': 'absent', 'عيانة': 'absent', 'sick': 'absent', 'جه_متأخر': 'late', 'جت_متأخرة': 'late', 'دخل_متأخر': 'late', 'دخلت_متأخرة': 'late', 'arrived_late': 'late', 'على_الزوم': 'online', 'عن_طريق_الزوم': 'online', 'عبر_الإنترنت': 'online', 'teams': 'online', 'microsoft_teams': 'online', 'تيمز': 'online', 'skype': 'online', 'سكايب': 'online', 'مكالمة_صوتية': 'online', 'هاتفي': 'online', 'في_السنتر': 'offline', 'بالسنتر': 'offline', 'سنتر': 'offline', 'حضور_في_السنتر': 'offline', 'in_centre': 'offline', 'لغيت': 'cancelled', 'لغيتها': 'cancelled', 'ألغيتها': 'cancelled', 'اتكنسلت': 'cancelled', 'كنسلت': 'cancelled', 'ملغيه': 'cancelled', 'الملغية': 'cancelled', 'تم_إلغاؤها': 'cancelled', 'تم_الغاؤها': 'cancelled', 'اتلغت_الحصة': 'cancelled', 'خلصنا': 'completed', 'خلصنا_الحصة': 'completed', 'الحصة_خلصت': 'completed', 'منتهيه': 'completed', 'المنتهية': 'completed', 'taught': 'completed', 'محجوزة': 'scheduled', 'محددة': 'scheduled', 'مخططة': 'scheduled', 'booked': 'scheduled', 'planned': 'scheduled', 'بدأنا': 'in_progress', 'شغالين': 'in_progress', 'في_الحصة': 'in_progress', 'live': 'in_progress', 'إيرادات': 'income', 'مدخول': 'income', 'مقبوضات': 'income', 'إيداع': 'income', 'ايداع': 'income', 'راتب': 'income', 'مرتب': 'income', 'نفقات': 'expense', 'سحب': 'expense', 'withdrawal': 'expense', 'حوالة': 'transfer', 'تحويل_بنكي': 'transfer', 'ربع_سنوي': 'quarterly', 'نصف_سنوي': 'semiannual', 'half_yearly': 'semiannual', 'كل_أسبوعين': 'biweekly', 'كل_اسبوعين': 'biweekly', 'كل_شهرين': 'every_2_months', 'مرتين_شهريا': 'semimonthly', 'مرتين_في_الشهر': 'semimonthly', 'twice_monthly': 'semimonthly', 'المسدده': 'paid', 'الملغاه': 'cancelled', 'غائبه': 'absent', 'متأخره': 'late', 'مكالمه_فيديو': 'online', 'غائبه_بعذر': 'absent', 'تمت_الحصه': 'completed', 'خلصت_الحصه': 'completed', 'ألغيت_الحصه': 'cancelled', 'الغيت_الحصه': 'cancelled', 'كل_حصه': 'per_lesson', 'بالجلسه': 'per_lesson', 'باقه': 'package', 'محفظه': 'wallet', 'تسويه': 'adjustment', 'أسبوعيا': 'weekly', 'سنويا': 'yearly', 'يوميا': 'daily', 'محصله': 'paid', 'المدفوعه': 'paid', 'مدفوع_مقدما': 'paid', 'مديونه': 'not_paid', 'مش_مدفوعه': 'not_paid', 'علي_حسابي': 'exempted', 'دفعه_جزئيه': 'partial', 'دفعه_أولي': 'advance_payment', 'دفعه_اولي': 'advance_payment', 'دخل_الحصه': 'present', 'حضر_الحصه': 'present', 'متغيبه': 'absent', 'فاتته_الحصه': 'absent', 'فاتتها_الحصه': 'absent', 'مريضه': 'absent', 'عيانه': 'absent', 'جت_متأخره': 'late', 'دخلت_متأخره': 'late', 'علي_الزوم': 'online', 'مكالمه_صوتيه': 'online', 'الملغيه': 'cancelled', 'اتلغت_الحصه': 'cancelled', 'خلصنا_الحصه': 'completed', 'الحصه_خلصت': 'completed', 'المنتهيه': 'completed', 'محجوزه': 'scheduled', 'محدده': 'scheduled', 'مخططه': 'scheduled', 'في_الحصه': 'in_progress', 'حواله': 'transfer', 'وجها_لوجه': 'offline', 'bezahlt': 'paid', 'vorausbezahlt': 'paid', 'unbezahlt': 'not_paid', 'nicht_bezahlt': 'not_paid', 'offen': 'not_paid', 'fällig': 'not_paid', 'faellig': 'not_paid', 'befreit': 'exempted', 'kostenlos': 'exempted', 'gratis': 'exempted', 'teilzahlung': 'partial', 'teilweise_bezahlt': 'partial', 'anzahlung': 'advance_payment', 'abgesagt': 'cancelled', 'ausgefallen': 'cancelled', 'stattgefunden': 'completed', 'abgeschlossen': 'completed', 'geplant': 'scheduled', 'anwesend': 'present', 'abwesend': 'absent', 'krank': 'absent', 'entschuldigt': 'absent', 'verspätet': 'late', 'präsenz': 'offline', 'praesenz': 'offline', 'المكتمله': 'completed', 'الحاضر': 'present', 'الحاضره': 'present', 'الغائبه': 'absent', 'المتأخر': 'late', 'المعلق': 'pending', 'المؤرشف': 'archived', 'المحذوف': 'deleted', 'النشط': 'active', 'المجدوله': 'scheduled', 'الجاريه': 'in_progress', 'الجزئي': 'partial', 'مدفوعين': 'paid', 'مسددين': 'paid', 'حاضرين': 'present', 'غائبين': 'absent', 'مكتملين': 'completed', 'ملغيين': 'cancelled', 'معفيين': 'exempted', 'متأخرين': 'late', 'استلمت': 'paid', 'وصلني': 'paid', 'تم_الاستلام': 'paid', 'وصل_المبلغ': 'paid', 'دفع_كامل': 'paid', 'سداد_كامل': 'paid', 'تم_الدفع_بنجاح': 'paid', 'خدت_الفلوس': 'paid', 'لسه_ما_دفعش': 'not_paid', 'لسا_مدفعش': 'not_paid', 'باقي_عليه': 'not_paid', 'عليه_مبلغ': 'not_paid', 'دفع_النص': 'partial', 'دفعت_النص': 'partial', 'دفع_نصف_المبلغ': 'partial', 'مجامله': 'exempted', 'أرباح': 'income', 'ارباح': 'income', 'einnahmen': 'income', 'einnahme': 'income', 'مصاريف': 'expense', 'خساره': 'expense', 'ausgaben': 'expense', 'ausgabe': 'expense', 'überweisung': 'transfer', 'ueberweisung': 'transfer', 'bar': 'cash', 'كل_شهر': 'monthly', 'كل_أسبوع': 'weekly', 'كل_اسبوع': 'weekly', 'كل_يوم': 'daily', 'كل_سنه': 'yearly', 'نصف_شهري': 'semimonthly', 'fortnightly': 'biweekly', 'every_two_weeks': 'biweekly', 'täglich': 'daily', 'wöchentlich': 'weekly', 'monatlich': 'monthly', 'jährlich': 'yearly', 'vierteljährlich': 'quarterly', 'halbjährlich': 'semiannual', 'مؤجله': 'scheduled', 'مؤجل': 'scheduled', 'المؤجله': 'scheduled', 'اتأجلت': 'scheduled', 'تأجيل': 'scheduled', postponed: 'scheduled', rescheduled: 'scheduled', deferred: 'scheduled', verschoben: 'scheduled', verlegt: 'scheduled', held: 'completed', conducted: 'completed', delivered: 'completed', gehalten: 'completed', 'durchgeführt': 'completed', paid_in_cash: 'paid', cash_paid: 'paid', received: 'paid', collected: 'paid', settled_up: 'paid', erhalten: 'paid', eingegangen: 'paid', partially_paid: 'partial', comped: 'exempted', in_arrears: 'not_paid', balance_due: 'not_paid', amount_due: 'not_paid', 'überfällig': 'not_paid', ueberfaellig: 'not_paid', ausstehend: 'not_paid', payment_pending: 'pending', tardy: 'late', on_time: 'present', 'pünktlich': 'present', puenktlich: 'present', absentee: 'absent', unentschuldigt: 'absent', fehlend: 'absent', distance_learning: 'online', e_learning: 'online', webinar: 'online', on_campus: 'offline', at_center: 'offline', at_centre: 'offline', classroom: 'offline', 'في_الفصل': 'offline', 'بالمدرسه': 'offline', salary: 'income', bonus: 'income', 'مكافأه': 'income', 'استرداد': 'income', rent: 'expense', 'إيجار': 'expense', 'ايجار': 'expense', 'فواتير': 'expense', 'مواصلات': 'expense', every_month: 'monthly', every_week: 'weekly', every_day: 'daily', every_year: 'yearly', alle_zwei_wochen: 'biweekly', zweimal_monatlich: 'semimonthly', '14_tägig': 'biweekly', 'كل_يومين': 'every_2_days', 'مرتين_في_الأسبوع': 'twice_weekly', 'مرتين_في_الاسبوع': 'twice_weekly', 'مرتين_أسبوعيا': 'twice_weekly', 'مرتين_اسبوعيا': 'twice_weekly', twice_a_week: 'twice_weekly', cancelled_by_student: 'cancelled', cancelled_by_teacher: 'cancelled', cancelled_by_parent: 'cancelled', canceled_by_student: 'cancelled', canceled_by_teacher: 'cancelled', canceled_by_parent: 'cancelled', in_session: 'in_progress', left_early: 'present', 'مشي_بدري': 'present', 'حضر_نص_الحصه': 'present', partial_attendance: 'present', refunded: 'not_paid', void: 'not_paid', voided: 'not_paid', 'تم_الاسترداد': 'not_paid', charged: 'not_paid', invoiced: 'not_paid', billed: 'not_paid', to_be_paid: 'not_paid', yet_to_pay: 'not_paid', pay_later: 'not_paid', 'لسه_هيدفع': 'not_paid', 'هيدفع_بعدين': 'not_paid', waived_fee: 'exempted', fee_waived: 'exempted', on_hold: 'pending', paused: 'pending', frozen: 'pending', 'معلقه': 'pending', 'موقوفه': 'pending', 'مجمده': 'pending', every_2_weeks: 'biweekly', every_other_week: 'biweekly', alle_2_wochen: 'biweekly', every_fortnight: 'biweekly', every_other_month: 'every_2_months', semi_annual: 'semiannual', 'كل_نصف_سنه': 'semiannual', 'كل_ربع_سنه': 'quarterly', jeden_monat: 'monthly', jede_woche: 'weekly', jeden_tag: 'daily', jedes_jahr: 'yearly', '3_times_a_week': 'thrice_weekly', three_times_a_week: 'thrice_weekly', 'ثلاث_مرات_أسبوعيا': 'thrice_weekly', 'ثلاث_مرات_اسبوعيا': 'thrice_weekly', 'كل_٣_أيام': 'every_3_days', 'كل_3_أيام': 'every_3_days', 'كل_٣_ايام': 'every_3_days', 'كل_3_ايام': 'every_3_days', 'كل_ثلاثه_أيام': 'every_3_days', 'كل_ثلاثه_ايام': 'every_3_days', gift: 'income', 'هديه': 'income', commission: 'income', 'عموله': 'income', taxes: 'expense', 'ضرائب': 'expense', insurance: 'expense', 'تأمين': 'expense', subscription: 'expense', 'اشتراك': 'expense', utilities: 'expense', 'مرافق': 'expense', 'كهرباء': 'expense', food: 'expense', 'طعام': 'expense', health: 'expense', 'علاج': 'expense', shopping: 'expense', 'تسوق': 'expense', travel: 'expense', 'سفر': 'expense', fees: 'expense', 'رسوم': 'expense', penalty: 'expense', 'غرامه': 'expense', donation: 'expense', 'تبرع': 'expense', fully_settled: 'paid', all_paid: 'paid', payment_complete: 'paid', payment_completed: 'paid', balance_cleared: 'paid', zero_balance: 'paid', no_balance_due: 'paid', nothing_due: 'paid', 'تمت_التسويه': 'paid', 'اتسددت': 'paid', 'اتسدد': 'paid', 'خلص_اللي_عليه': 'paid', 'خلصت_اللي_عليها': 'paid', 'مفيش_عليه_حاجه': 'paid', 'مفيش_عليها_حاجه': 'paid', overpaid: 'paid', 'دفع_زياده': 'paid', 'دفعت_زياده': 'paid', awaiting_payment: 'not_paid', pending_payment: 'not_paid', due_now: 'not_paid', will_pay: 'not_paid', promised_to_pay: 'not_paid', 'وعد_يدفع': 'not_paid', 'وعدت_تدفع': 'not_paid', 'لسه_عليه': 'not_paid', 'لسه_عليها': 'not_paid', 'متبقي_عليه': 'not_paid', 'متبقي_عليها': 'not_paid', refunded_to_parent: 'not_paid', partly_settled: 'partial', 'دفع_جزء_من_المبلغ': 'partial', 'دفعت_جزء_من_المبلغ': 'partial', 'سدد_نصها': 'partial', 'سددت_نصها': 'partial', partially_refunded: 'partial', scholarship: 'exempted', 'منحه': 'exempted', 'منحه_كامله': 'exempted', on_the_house: 'exempted', 'ضيافه': 'exempted', courtesy: 'exempted', called_off: 'cancelled', no_lesson: 'cancelled', 'مفيش_حصه': 'cancelled', 'ما_فيش_حصه': 'cancelled', lesson_done: 'completed', wrapped_up: 'completed', 'تمت_الحصه_بنجاح': 'completed', to_be_held: 'scheduled', 'لسه_هتتاخد': 'scheduled', 'لسه_هيتاخد': 'scheduled', came_late: 'late', 'وصلت_متأخره': 'late', 'وصلت_متاخره': 'late', excused_absence: 'absent', 'غياب_مبرر': 'absent', 'من_البيت': 'online', in_the_classroom: 'offline', cashback: 'income', groceries: 'expense', transportation: 'expense', medical: 'expense', education: 'expense', clothing: 'expense', entertainment: 'expense', charity: 'expense', loan_repayment: 'expense', 'زكاه': 'expense', 'صدقه': 'expense', 'بقاله': 'expense', 'أدويه': 'expense', 'ادويه': 'expense', 'ملابس': 'expense', 'ترفيه': 'expense', 'قسط': 'expense', 'مصاريف_مدرسه': 'expense', twice_a_month: 'semimonthly', once_a_week: 'weekly', once_a_month: 'monthly', 'مره_في_الأسبوع': 'weekly', 'مره_في_الاسبوع': 'weekly', 'مره_في_الشهر': 'monthly', einmal_pro_woche: 'weekly', einmal_im_monat: 'monthly', zweimal_im_monat: 'semimonthly', every_quarter: 'quarterly', twice_a_year: 'semiannual', 'مرتين_في_السنه': 'semiannual', 'تم_الدفع_بالكامل': 'paid', beglichen: 'paid', ausgeglichen: 'paid', unpaid_balance: 'not_paid', still_owes: 'not_paid', 'لسه_مدفعش': 'not_paid', noch_offen: 'not_paid', paid_half: 'partial', 'دفع_النصف': 'partial', 'fällt_aus': 'cancelled', faellt_aus: 'cancelled', fertig: 'completed', 'الجايه': 'scheduled', bevorstehend: 'scheduled', arrived_on_time: 'present', 'حضر_في_معاده': 'present', via_zoom: 'online', per_zoom: 'online', 'علي_زووم': 'online', vor_ort: 'offline', alle_zwei_monate: 'every_2_months', semi_monthly: 'semimonthly', once_a_year: 'yearly', einmal_pro_jahr: 'yearly', '4_times_a_month': 'four_times_monthly', four_times_a_month: 'four_times_monthly', 'أربع_مرات_في_الشهر': 'four_times_monthly', 'اربع_مرات_في_الشهر': 'four_times_monthly', interest: 'income', 'فوائد': 'income', dividend: 'income', pension: 'income', 'معاش': 'income', mortgage: 'expense', 'بنزين': 'expense', fuel: 'expense', parking: 'expense', 'صيانه': 'expense', maintenance: 'expense', 'حضانه': 'expense', childcare: 'expense', 'فاتوره': 'expense', bill: 'expense', 'كهربا': 'expense', 'مياه': 'expense', 'غاز': 'expense', 'تم_تحويل_المبلغ': 'paid', 'حول_المبلغ': 'paid', 'المبلغ_وصل': 'paid', 'استلمت_المبلغ': 'paid', cash_received: 'paid', money_received: 'paid', transfer_received: 'paid', 'لم_يتم_السداد': 'not_paid', payment_outstanding: 'not_paid', balance_outstanding: 'not_paid', still_to_pay: 'not_paid', offener_betrag: 'not_paid', noch_zu_zahlen: 'not_paid', 'غير_مسدد_بعد': 'not_paid', 'دفع_جزء_وباقي_جزء': 'partial', partial_payment_made: 'partial', paid_part: 'partial', 'معفي_من_الدفع': 'exempted', 'لا_يوجد_مبلغ_مستحق': 'exempted', no_fee: 'exempted', fee_exempt: 'exempted', 'gebührenfrei': 'exempted', 'الحصه_اتلغت': 'cancelled', lesson_cancelled: 'cancelled', session_cancelled: 'cancelled', wurde_abgesagt: 'cancelled', findet_nicht_statt: 'cancelled', lesson_finished: 'completed', session_completed: 'completed', 'انتهت_الحصه': 'completed', 'الحصه_انتهت': 'completed', lesson_scheduled: 'scheduled', 'الحصه_الجايه': 'scheduled', steht_an: 'scheduled', was_present: 'present', 'كان_حاضر': 'present', 'حضرت_الحصه': 'present', 'تأخرت_عن_الحصه': 'late', late_arrival: 'late', 'kam_zu_spät': 'late', 'كان_غائب': 'absent', 'لم_يحضر_الحصه': 'absent', was_absent: 'absent', nicht_erschienen: 'absent', online_via_zoom: 'online', zoom_lesson: 'online', 'حصه_أونلاين': 'online', per_video: 'online', 'über_zoom': 'online', via_meet: 'online', 'حصه_حضوريه': 'offline', in_person_lesson: 'offline', offline_lesson: 'offline', im_klassenzimmer: 'offline', 'في_المدرسه': 'offline', every_other_day: 'every_2_days', alle_zwei_tage: 'every_2_days', every_two_months: 'every_2_months', '3_times_a_month': 'three_times_monthly', three_times_a_month: 'three_times_monthly', every_half_year: 'semiannual', semi_annually: 'semiannual', alle_zwei_jahre: 'every_2_years', 'كل_سنتين': 'every_2_years', once_every_two_years: 'every_2_years', alle_drei_wochen: 'every_3_weeks', dreimal_pro_woche: 'thrice_weekly', every_six_months: 'every_6_months', 'عائد': 'income', rental_income: 'income', salary_payment: 'income', 'مرتب_شهري': 'income', supermarket: 'expense', 'سوبر_ماركت': 'expense', restaurant: 'expense', 'مطعم': 'expense', coffee: 'expense', 'قهوه': 'expense', taxi: 'expense', 'تاكسي': 'expense', pharmacy: 'expense', 'صيدليه': 'expense', doctor: 'expense', 'دكتور': 'expense', hospital: 'expense', 'مستشفي': 'expense', internet_bill: 'expense', 'اشتراك_إنترنت': 'expense', mobile_recharge: 'expense', 'شحن_موبايل': 'expense', books: 'expense', 'كتب': 'expense', printing: 'expense', 'طباعه': 'expense', car_repair: 'expense', 'تصليح_العربيه': 'expense', rent_payment: 'expense', 'دفع_الإيجار': 'expense', 'هدايا': 'expense', gifts: 'expense', 'تم_دفع_المبلغ': 'paid', 'دفع_المبلغ_كامل': 'paid', paid_the_amount: 'paid', payment_done: 'paid', 'تم_تحويل_الفلوس': 'paid', 'وصل_التحويل': 'paid', 'überwiesen': 'paid', zahlung_erhalten: 'paid', 'المبلغ_لم_يصل': 'not_paid', 'لسه_ما_وصلش': 'not_paid', not_received_yet: 'not_paid', zahlung_ausstehend: 'not_paid', rechnung_offen: 'not_paid', 'دفع_جزء_من_الفلوس': 'partial', 'جزء_اتدفع': 'partial', half_payment: 'partial', teilbetrag_bezahlt: 'partial', 'من_غير_ما_يدفع': 'exempted', kostenfrei: 'exempted', 'ohne_gebühr': 'exempted', fee_free: 'exempted', 'تم_إلغاء_الحصه': 'cancelled', lesson_was_cancelled: 'cancelled', 'stunde_fällt_aus': 'cancelled', 'الحصه_تمت': 'completed', lesson_over: 'completed', stunde_beendet: 'completed', 'الحصه_القادمه': 'scheduled', upcoming_lesson: 'scheduled', 'nächste_stunde': 'scheduled', 'حضر_في_الوقت': 'present', was_there: 'present', war_da: 'present', 'جاء_متأخر': 'late', 'verspätet_gekommen': 'late', 'ما_حضرش_الحصه': 'absent', did_not_attend: 'absent', nicht_da: 'absent', fehlte: 'absent', 'عن_طريق_الإنترنت': 'online', via_internet: 'online', online_lesson: 'online', im_online_unterricht: 'online', face_to_face_lesson: 'offline', 'حضور_في_المدرسه': 'offline', every_ten_days: 'every_10_days', alle_zehn_tage: 'every_10_days', 'كل_عشره_أيام': 'every_10_days', 'كل_عشره_ايام': 'every_10_days', 'alle_fünf_wochen': 'every_5_weeks', once_every_three_months: 'every_3_months', 'كل_ثلاثه_شهور': 'every_3_months', four_times_a_week: 'four_times_weekly', 'أربع_مرات_أسبوعيا': 'four_times_weekly', 'اربع_مرات_اسبوعيا': 'four_times_weekly', viermal_pro_woche: 'four_times_weekly', every_eighteen_months: 'every_18_months', alle_sechs_monate: 'every_6_months', freelance_income: 'income', 'دخل_إضافي': 'income', 'بيع': 'income', sales: 'income', bus_fare: 'expense', haircut: 'expense', 'حلاقه': 'expense', gym: 'expense', 'جيم': 'expense', petrol: 'expense', school_fees: 'expense', 'مصاريف_المدرسه': 'expense', water_bill: 'expense', 'فاتوره_المياه': 'expense', electricity: 'expense', 'سدد_المبلغ_بالكامل': 'paid', 'خلص_الحساب': 'paid', 'حسابه_خالص': 'paid', paid_the_full_amount: 'paid', fully_paid_up: 'paid', alles_bezahlt: 'paid', betrag_beglichen: 'paid', 'الفلوس_وصلت': 'paid', 'استلمت_الفلوس': 'paid', 'سدد_اللي_عليه': 'paid', 'دفع_اللي_عليه_كله': 'paid', 'ما_عليهوش_حاجه': 'paid', 'رصيده_صفر': 'paid', 'تمت_المحاسبه': 'paid', 'لسه_عليه_فلوس': 'not_paid', 'لسه_مديون': 'not_paid', 'في_ذمته': 'not_paid', outstanding_amount: 'not_paid', betrag_offen: 'not_paid', 'لم_يسدد_بعد': 'not_paid', 'ما_دفعش_لسه': 'not_paid', 'الفلوس_ما_وصلتش': 'not_paid', 'التحويل_ما_وصلش': 'not_paid', waiting_for_payment: 'not_paid', 'في_انتظار_التحويل': 'not_paid', 'سدد_نصف_المبلغ': 'partial', paid_half_the_amount: 'partial', paid_partly: 'partial', 'جزء_من_المبلغ_اتدفع': 'partial', 'دفع_العربون': 'advance_payment', deposit_paid: 'advance_payment', anzahlung_geleistet: 'advance_payment', 'مجاني_تماما': 'exempted', completely_free: 'exempted', lesson_cancelled_today: 'cancelled', stunde_abgesagt: 'cancelled', 'اتأجلت_الحصه': 'scheduled', 'تأجيل_الحصه': 'scheduled', lesson_postponed: 'scheduled', 'الحصه_اتأجلت_لبكره': 'scheduled', stunde_vorbei: 'completed', 'حصه_مجدوله': 'scheduled', 'معاد_الحصه_الجايه': 'scheduled', lesson_booked: 'scheduled', terminiert: 'scheduled', gebucht: 'scheduled', 'حصه_محجوزه': 'scheduled', present_today: 'present', 'تأخر_عن_الحصه': 'late', 'zu_spät': 'late', 'غاب_عن_الحصه': 'absent', absent_today: 'absent', 'مش_موجود': 'absent', remote_lesson: 'online', virtuell: 'online', 'علي_زوم': 'online', semiannually: 'semiannual', twice_yearly: 'semiannual', annually: 'yearly', 'ثلاث_مرات_شهريا': 'three_times_monthly', 'ثلاث_مرات_في_الشهر': 'three_times_monthly', dreimal_im_monat: 'three_times_monthly', rent_income: 'income', 'إيجار_وارد': 'income', 'ايجار_وارد': 'income', refund_received: 'income', 'هديه_وارده': 'income', transport: 'expense', uber: 'expense', 'أوبر': 'expense', medicine: 'expense', 'دواء': 'expense', 'طبيب': 'expense', clothes: 'expense', shoes: 'expense', 'حذاء': 'expense', 'فاتوره_النت': 'expense', phone_bill: 'expense', 'فاتوره_الموبايل': 'expense', stationery: 'expense', 'أدوات_مكتبيه': 'expense', zakat: 'expense', 'سداد_قرض': 'expense', tuition: 'expense', 'مصروفات_دراسيه': 'expense', 'خلصت_حسابها': 'paid', 'حسابها_خلص': 'paid', 'خلص_حسابه': 'paid', paid_in_full_today: 'paid', rechnung_bezahlt: 'paid', 'تم_إرسال_المبلغ': 'paid', 'وصلني_التحويل': 'paid', 'سددت_حسابها': 'paid', 'لسه_ما_سددش': 'not_paid', 'لسه_ما_سددتش': 'not_paid', 'مبلغ_مستحق': 'not_paid', 'الدفع_لم_يصل': 'not_paid', 'دفع_نص': 'partial', 'سددت_نص': 'partial', paid_a_portion: 'partial', 'الحصه_فاتت': 'completed', 'حاضر_النهارده': 'present', 'حاضره_النهارده': 'present', nicht_anwesend: 'absent', online_class: 'online', 'وجه_لوجه': 'offline', 'أسبوع_وأسبوع_لا': 'biweekly', 'كل_أسبوعين_مره': 'biweekly', zweimal_wöchentlich: 'twice_weekly', '٣_مرات_أسبوعيا': 'thrice_weekly', dreimal_wöchentlich: 'thrice_weekly', 'كل_ست_شهور': 'semiannual', 'راتب_وارد': 'income', gehalt: 'income', 'prämie': 'income', 'فوايد_بنك': 'income', zinsen: 'income', lebensmittel: 'expense', electricity_bill: 'expense', 'فاتوره_الكهربا': 'expense', stromrechnung: 'expense', 'فاتوره_الميه': 'expense', wasserrechnung: 'expense', miete: 'expense', benzin: 'expense', doctor_visit: 'expense', arzt: 'expense', apotheke: 'expense', schulgeld: 'expense', tax: 'expense', 'ضرايب': 'expense', steuer: 'expense', versicherung: 'expense', spende: 'expense', repair: 'expense', 'تصليح': 'expense', reparatur: 'expense', friseur: 'expense', 'حولت_الفلوس': 'paid', 'دفعت_كله': 'paid', 'خلاص_دفعت': 'paid', bezahlt_worden: 'paid', geld_erhalten: 'paid', all_paid_up: 'paid', 'أنهت_الدفع': 'paid', 'انهت_الدفع': 'paid', 'لسه_مديونه': 'not_paid', 'عليها_فلوس': 'not_paid', 'المبلغ_لسه_ما_وصلش': 'not_paid', 'ما_وصلش_الدفع': 'not_paid', 'لسه_عليها_حساب': 'not_paid', 'لم_يتم_الدفع_بعد': 'not_paid', 'دفعت_شويه': 'partial', 'جزء_من_المبلغ': 'partial', paid_some: 'partial', 'كانت_موجوده_النهارده': 'present', anwesend_gewesen: 'present', 'ما_جاتش': 'absent', 'غابت_النهارده': 'absent', 'präsenzunterricht': 'offline', stunde_gehalten: 'completed', 'يوم_ويوم_لا': 'every_2_days', jeden_zweiten_tag: 'every_2_days', every_two_days: 'every_2_days', 'كل_تلات_أيام': 'every_3_days', 'كل_تلات_ايام': 'every_3_days', 'نص_سنوي': 'semiannual', provision: 'income', gewinn: 'income', mieteinnahme: 'income', verkauf: 'income', geschenk: 'income', fahrtkosten: 'expense', 'أكل': 'expense', essen: 'expense', kleidung: 'expense', 'موبايل': 'expense', handy: 'expense', 'bücher': 'expense', abo: 'expense', fitnessstudio: 'expense', 'zahlung_eingegangen': 'paid', 'betrag_erhalten': 'paid', 'paid_completely': 'paid', 'vollständig_bezahlt': 'paid', 'اتحصل_المبلغ': 'paid', 'حولت_المبلغ_كامل': 'paid', 'دفعت_الحساب_كله': 'paid', 'لسه_ما_دفعتش': 'not_paid', 'ما_سددتش': 'not_paid', 'لم_تسدد_بعد': 'not_paid', 'offene_rechnung': 'not_paid', 'owes_money': 'not_paid', 'الدفع_متأخر': 'not_paid', 'لسه_الحساب_مفتوح': 'not_paid', 'دفعت_جزء': 'partial', 'سددت_جزء': 'partial', 'partial_payment': 'partial', 'سداد_جزئي': 'partial', 'دفعت_شويه_من_الحساب': 'partial', 'جات_النهارده': 'present', 'كانت_حاضره': 'present', 'war_anwesend': 'present', 'attended_today': 'present', 'showed_up': 'present', 'غايبه_النهارده': 'absent', 'مش_موجوده_النهارده': 'absent', 'war_nicht_da': 'absent', 'failed_to_attend': 'absent', 'fernunterricht': 'online', 'online_unterricht': 'online', 'في_المركز': 'offline', 'stunde_stattgefunden': 'completed', 'unterricht_gehalten': 'completed', 'lesson_held': 'completed', 'الحصه_اتعملت': 'completed', 'تم_عقد_الحصه': 'completed', 'lesson_called_off': 'cancelled', 'كل_أربع_أيام': 'every_4_days', 'كل_اربع_ايام': 'every_4_days', 'alle_drei_tage': 'every_3_days', 'every_three_days': 'every_3_days', 'كل_خمس_أيام': 'every_5_days', 'كل_خمس_ايام': 'every_5_days', 'alle_fünf_tage': 'every_5_days', 'every_five_days': 'every_5_days', 'zweimal_pro_woche': 'twice_weekly', 'كل_تلات_شهور': 'quarterly', 'كل_نص_شهر': 'semimonthly', 'zuschuss': 'income', 'دعم': 'income', 'rückerstattung': 'income', 'dividende': 'income', 'أرباح_أسهم': 'income', 'nebeneinkommen': 'income', 'honorar': 'income', 'أتعاب': 'income', 'fahrkarte': 'expense', 'kaffee': 'expense', 'gasrechnung': 'expense', 'فاتوره_الغاز': 'expense', 'wartung': 'expense', 'büromaterial': 'expense', 'druckkosten': 'expense', 'werbung': 'expense', 'إعلانات': 'expense', 'تسويق': 'expense', 'marketing': 'expense', 'وقود': 'expense', 'reise': 'expense', 'فندق': 'expense', 'hotel': 'expense', 'betrag_überwiesen': 'paid', 'amount_received': 'paid', 'سددت_الحساب': 'paid', 'حسابها_اتسدد': 'paid', 'money_transferred': 'paid', 'الفلوس_اتحولت': 'paid', 'ausstehende_zahlung': 'not_paid', 'الفاتوره_مفتوحه': 'not_paid', 'لسه_الفاتوره_مفتوحه': 'not_paid', 'offener_posten': 'not_paid', 'balance_still_owed': 'not_paid', 'دفعت_نص_الحساب': 'partial', 'سددت_نصف_الحساب': 'partial', 'half_of_it_paid': 'partial', 'دفعت_ربع_المبلغ': 'partial', 'حضرت_النهارده': 'present', 'وصلت_الحصه': 'present', 'sie_war_da': 'present', 'she_attended': 'present', 'ما_جاتش_النهارده': 'absent', 'did_not_show_up': 'absent', 'هي_ما_جاتش': 'absent', 'zoom_unterricht': 'online', 'video_lesson': 'online', 'حصه_فيديو': 'online', 'عن_طريق_النت': 'online', 'الدرس_خلص': 'completed', 'stunde_ausgefallen': 'cancelled', 'free_lesson': 'exempted', 'حصه_مجانيه': 'exempted', 'معفيه_من_الدفع': 'exempted', 'كل_ست_أيام': 'every_6_days', 'كل_ست_ايام': 'every_6_days', 'alle_sechs_tage': 'every_6_days', 'every_six_days': 'every_6_days', 'كل_عشر_أيام': 'every_10_days', 'كل_عشر_ايام': 'every_10_days', 'كل_أربع_شهور': 'every_4_months', 'كل_اربع_شهور': 'every_4_months', 'alle_vier_monate': 'every_4_months', 'every_four_months': 'every_4_months', 'كل_خمس_شهور': 'every_5_months', 'alle_fünf_monate': 'every_5_months', 'every_five_months': 'every_5_months', 'راتب_شهري': 'income', 'gehaltseingang': 'income', 'دخل_شهري': 'income', 'schulmaterial': 'expense', 'أدوات_مدرسيه': 'expense', 'ضريبه': 'expense', 'رسوم_بنكيه': 'expense', 'bankgebühren': 'expense', 'medikamente': 'expense', 'إيجار_شقه': 'expense', 'geschenke': 'expense', 'مصاريف_بيت': 'expense', 'supermarkt': 'expense', 'versicherungsbeitrag': 'expense', 'اشتراك_شهري': 'expense' , payment_cleared: 'paid', 'تم_استلام_الدفع': 'paid', 'überweisung_erhalten': 'paid', cash_handed_over: 'paid', 'betrag_fällig': 'not_paid', 'المبلغ_مستحق': 'not_paid', 'لسه_عليهم_فلوس': 'not_paid', 'دفعت_تلت_المبلغ': 'partial', a_third_paid: 'partial', ein_drittel_bezahlt: 'partial', 'دفعت_معظم_المبلغ': 'partial', 'هي_موجوده': 'present', she_showed_up: 'present', 'حاضره_معانا': 'present', 'هي_غايبه': 'absent', she_was_away: 'absent', fehlte_heute: 'absent', 'حصه_جوجل_ميت': 'online', teams_unterricht: 'online', 'الدرس_اتعمل': 'completed', 'الدرس_اتلغي': 'cancelled', kostenlose_stunde: 'exempted', no_charge_lesson: 'exempted', 'كل_سبع_أيام': 'every_7_days', 'كل_سبع_ايام': 'every_7_days', every_seven_days: 'every_7_days', alle_sieben_tage: 'every_7_days', 'كل_تمن_أيام': 'every_8_days', 'كل_تمن_ايام': 'every_8_days', every_eight_days: 'every_8_days', alle_acht_tage: 'every_8_days', 'كل_سبع_شهور': 'every_7_months', every_seven_months: 'every_7_months', alle_sieben_monate: 'every_7_months', 'كل_تمن_شهور': 'every_8_months', every_eight_months: 'every_8_months', alle_acht_monate: 'every_8_months', bonus_payment: 'income', 'مكافأه_شهريه': 'income', 'كورسات': 'expense', weiterbildung: 'expense', 'أكل_وشرب': 'expense', geld_eingegangen: 'paid', rechnung_beglichen: 'paid', 'دفعت_كاش_النهارده': 'paid', paid_via_instapay: 'paid', 'حولت_انستاباي': 'paid', 'الرصيد_لسه_مفتوح': 'not_paid', 'في_ذمتها_مبلغ': 'not_paid', 'في_ذمته_مبلغ': 'not_paid', 'دفعت_جزء_بسيط': 'partial', small_part_paid: 'partial', einen_teil_bezahlt: 'partial', joined_the_lesson: 'present', 'ما_وصلتش': 'absent', did_not_show: 'absent', skype_lesson: 'online', 'حصه_فيس_تايم': 'online', 'مفيش_حصه_النهارده': 'cancelled', 'حصه_تجريبيه_مجانيه': 'exempted', trial_lesson_free: 'exempted', schnupperstunde_kostenlos: 'exempted', 'كل_تسع_أيام': 'every_9_days', 'كل_تسع_ايام': 'every_9_days', every_nine_days: 'every_9_days', alle_neun_tage: 'every_9_days', 'كل_تسع_شهور': 'every_9_months', every_nine_months: 'every_9_months', alle_neun_monate: 'every_9_months', 'كل_عشر_شهور': 'every_10_months', every_ten_months: 'every_10_months', alle_zehn_monate: 'every_10_months', 'فوايد': 'income', bank_interest: 'income', 'اشتراك_نت': 'expense', internet_subscription: 'expense', handyvertrag: 'expense', 'اشتراك_موبايل': 'expense' /* R53 paid/owing/att/platform/freq/finance-cat */ /* R52 paid/owing/att/platform/freq/finance-cat */ /* R51 paid/owing/att/platform/freq/finance-cat */ /* R50 paid/owing/att/platform/freq/finance-cat */ /* R49 paid/owing/att/platform/freq/finance-cat */ /* R48 paid/owing/att/platform/freq/finance-cat */ /* R47 settled/owing/postponed/att/platform/freq/finance-cat */ /* R46 paid-in-full/owing/att/platform/freq/finance-cat */ /* R45 transfer-received/owing/exempt/cancelled/att/platform/freq/finance-cat */ /* R44 beglichen/owes/fällt-aus/zoom/freq/finance-cat */ /* R43 settled/owing/scholarship/called-off/freq/finance-cat */ /* R42 cancelled-by/refund/on-hold/freq/finance-cat */ /* R41 postponed/held/en-de-pay/att/platform/finance/freq */ /* R40 german/definite/plural/received/finance/freq */ /* R39 folded keys */ /* R39 phrases/folding */ /* R38b verb forms */,
  'ملغاة': 'cancelled', 'ملغية': 'cancelled', 'ملغي': 'cancelled', 'ملغاه': 'cancelled', 'الملغاة': 'cancelled', 'اتلغت': 'cancelled',
  'إلغاء': 'cancelled', 'الغاء': 'cancelled', 'ألغيت': 'cancelled', 'الغيت': 'cancelled', canceled: 'cancelled',
  'مجدولة': 'scheduled', 'مجدول': 'scheduled', 'مجدوله': 'scheduled', 'قيد_التنفيذ': 'in_progress', 'جارية': 'in_progress', 'جاريه': 'in_progress', 'جاري': 'in_progress',
  'نشط': 'active', 'نشطة': 'active', 'نشطه': 'active', 'مؤرشف': 'archived', 'مؤرشفه': 'archived', 'مؤرشفة': 'archived',
  'محذوف': 'deleted', 'محذوفه': 'deleted', 'محذوفة': 'deleted',
  'دخل': 'income', 'إيراد': 'income', 'ايراد': 'income', 'مصروف': 'expense', 'مصروفات': 'expense', 'تحويل': 'transfer',
  'تسوية': 'adjustment', 'عائد_استثمار': 'investment_return', 'عوائد_استثمار': 'investment_return',
  'نقدي': 'cash', 'كاش': 'cash', 'بنك': 'bank', 'محفظة': 'wallet', 'استثمار': 'investment', 'ائتمان': 'credit', 'كريديت': 'credit',
  'شهري': 'monthly', 'أسبوعي': 'weekly', 'اسبوعي': 'weekly', 'سنوي': 'yearly', 'يومي': 'daily', annual: 'yearly',
};
const normTokenRaw = (v: unknown): string => {
  if (typeof v !== 'string') return '';
  const t = v.normalize('NFKC').trim().toLowerCase().replace(/[\u064B-\u0652\u0670\u0640\u200B-\u200F\uFEFF]/g, '').replace(/[\s-]+/g, '_').replace(/^[^a-z0-9\u00C0-\u024F\u0600-\u06FF]+/u, '').replace(/[^a-z0-9\u00C0-\u024F\u0600-\u06FF]+$/u, '').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
  return [R164_TOK, R163_TOK, R162_TOK, R161_TOK, R160_TOK, R159_TOK, R158_TOK, R157_TOK, R156_TOK, R155_TOK, R154_TOK, R153_TOK, R152_TOK, R151_TOK, R150_TOK, R149_TOK, R148_TOK, R147_TOK, R146_TOK, R145_TOK, R144_TOK, R143_TOK, R142_TOK, R141_TOK, R140_TOK, R139_TOK, R138_TOK, R137_TOK, R136_TOK, R135_TOK, R134_TOK, R133_TOK, R132_TOK, R131_TOK, R130_TOK, R129_TOK, R128_TOK, R127_TOK, R126_TOK, R125_TOK, R124_TOK, R123_TOK, R122_TOK, R121_TOK, R120_TOK, R119_TOK, R118_TOK, R117_TOK, R116_TOK, R115_TOK, R114_TOK, R113_TOK, R112_TOK, R111_TOK, R110_TOK, R109_TOK, R108_TOK, R107_TOK, R106_TOK, R105_TOK, R104_TOK, R103_TOK, R102_TOK, R101_TOK, R100_TOK, R99_TOK, R98_TOK, R97_TOK, R96_TOK, R95_TOK, R94_TOK, R93_TOK, R92_TOK, R91_TOK, R90_TOK, R89_TOK, R88_TOK, R87_TOK, R86_TOK, R85_TOK, R84_TOK, R83_TOK, R82_TOK, R81_TOK, R80_TOK, R79_TOK, R78_TOK, R77_TOK, R76_TOK, R75_TOK, R74_TOK, R73_TOK, R72_TOK, R71_TOK, R70_TOK, R69_TOK, R68_TOK, R67_TOK, R66_TOK, R65_TOK, R64_TOK, R63_TOK, R62_TOK, R61_TOK, R60_TOK, R59_TOK, R58_TOK, AR38].find((m) => m[t])?.[t] || t;
};
// Perf 2026-12-22: the synonym-stack lookup above scans ~107 dictionaries
// per call and this runs per lesson/payment row per render. Tokens repeat
// heavily (status/type/...), so cache by raw string; bounded, cleared whole.
const normTokenCache = new Map<string, string>();
const normToken = (v: unknown): string => {
  if (typeof v !== 'string') return '';
  const hit = normTokenCache.get(v);
  if (hit !== undefined) return hit;
  const out = normTokenRaw(v);
  if (normTokenCache.size >= 2048) normTokenCache.clear();
  normTokenCache.set(v, out);
  return out;
};

// Review23 round21: a boolean is not 1 EGP / one installment / a 1%
// rate. Stored money/count fields read through these strict readers
// (grouped/Arabic-digit strings still parse, like transaction amounts).
const moneyNum = (v: unknown): number => {
  const n = parseFinanceTransactionAmount(v);
  return Number.isFinite(n) ? n : 0;
};
const countNum = (v: unknown): number => { // R32 Arabic/grouped counts
  const n = parseFinanceTransactionAmount(v);
  return Number.isFinite(n) ? n : 0;
};
// isActive flag spellings from sync/import ('false'/0/no/off) are
// suspended exactly like boolean false; undefined stays active.
const isActiveFlag = (v: unknown): boolean =>
  !(v === false || v === 0
    || (typeof v === 'string' && ['false', 'no', 'off', 'n', '0'].includes(v.trim().toLowerCase())));
const boolishFlag = (v: unknown): boolean =>
  v === true || v === 1
  || (typeof v === 'string' && ['true', 'yes', 'on', 'y', '1', 'نعم'].includes(v.trim().toLowerCase()));

/**
 * R23R24: ONE deleted reading for finance/payment records. Live
 * sync rows bypass backup sanitize, so deleted:'false' (truthy)
 * zeroed signed amounts and suspended bills, while
 * isDeleted/deletedAt/status:'deleted' still moved money.
 * deleted:'false' is live; every tombstone spelling is absent.
 */
const stampFlag = (v: unknown): boolean =>
  (typeof v === 'number' && Number.isFinite(v) && v > 0)
  || (typeof v === 'string' && v.trim() !== ''
    && !['0', 'false', 'null', 'no', 'لا'].includes(v.trim().toLowerCase()));
export const isDeletedFinanceRecord = (x: any): boolean => !!x
  && (boolishFlag(x.deleted) || boolishFlag(x.isDeleted)
    || boolishFlag(x.archived) || boolishFlag(x.isArchived) // R32 archived = gone
    || stampFlag(x.deletedAt) || stampFlag(x.archivedAt)
    || ['deleted', 'archived', 'محذوف', 'مؤرشف'].includes(normToken(x.status)));

/**
 * S8-57/S8-134 (eighth review): THE signed effect of one transaction on
 * one account — the single sign rule every balance/display must share.
 * Credit accounts mirror money movements (their balance is debt owed);
 * `adjustment` is never mirrored (it corrects the balance in the
 * account's own units, so its own sign stands). 0 when the transaction
 * does not touch the account or is deleted.
 */
export const getSignedTransactionAmount = (
  tx: FinanceTransaction,
  accountId: string,
  accountType?: string
): number => {
  if (!tx || isDeletedFinanceRecord(tx)) return 0;
  // army12 #7: string amounts must add, never concatenate.
  // Review23 round3: an Infinity amount poisoned every balance.
  // Round14: a "1,000"/Arabic-digit stored amount read 0 and a
  // boolean booked 1 — the strict form parser is the reader too;
  // capitalised type/accountType read 0 / never mirrored.
  const amountRaw = parseFinanceTransactionAmount(tx.amount);
  const amount = Number.isFinite(amountRaw) ? amountRaw : 0;
  const mirror = normToken(accountType) === 'credit' ? -1 : 1;
  // R41: a finance 'refund' tx is money back in; kept local because
  // paymentType 'refund' (a payment record) must stay distinct.
  const txType = normToken(tx.type) === 'refund' ? 'income' : normToken(tx.type);
  if (txType === 'income' || txType === 'investment_return') {
    return tx.accountId === accountId ? mirror * amount : 0;
  }
  if (txType === 'expense') {
    return tx.accountId === accountId ? -mirror * amount : 0;
  }
  if (txType === 'adjustment') {
    return tx.accountId === accountId ? amount : 0;
  }
  if (txType === 'transfer') {
    let effect = 0;
    if (tx.accountId === accountId) effect -= mirror * amount;
    if (tx.toAccountId === accountId) effect += mirror * amount;
    return effect;
  }
  return 0;
};

/**
 * S8-62 (eighth review): contributions actually paid on/before a
 * historical day. Investment returns for a past day must be computed
 * on the capital that existed THAT day — the old base used today's
 * totalContributions for every historical day, crediting returns on
 * contributions not yet made.
 */
export const cumulativeContributionsAsOf = (
  contributions: { date: string; amount: number }[],
  asOfDateStr: string
): number => {
  // Review23 round3: variant contribution/as-of dates ("05.01.2027")
  // compared lexicographically and counted future capital early.
  const asOfIso = normalizeDateToISO(String(asOfDateStr || '')) || asOfDateStr;
  return (contributions || []).reduce(
    (sum, c) => {
      const iso = c?.date ? normalizeDateToISO(String(c.date)) : '';
      const amt = moneyNum(c?.amount);
      return iso && iso <= asOfIso && Number.isFinite(amt) ? sum + amt : sum;
    },
    0
  );
};

/**
 * Pure, deterministic calculation of an account's financial balance based on the ledger.
 * Single Source of Truth: FinanceTransactions
 *
 * G5 (sixth-pass 2026-12-07) — ONE convention, enforced here: a credit
 * account's `currentBalance` is the amount OWED, positive (spending grows
 * it, paying the bill shrinks it). Every display already assumed this
 * ("Used Balance", `creditLimit - currentBalance`, `totalDebt = Σ
 * currentBalance`, debt line only when `totalDebt > 0`), but the ledger
 * treated credit exactly like cash, so a 5000 EGP spend produced
 * `currentBalance = -5000`: available credit ABOVE the limit, net worth
 * INFLATED by the debt, and the debt line never rendered. So for
 * `type === 'credit'` the income/expense/transfer movements are mirrored
 * (expense adds to the debt, income/refund subtracts, a transfer TO the
 * card — paying the bill — subtracts, a transfer FROM the card adds).
 * `adjustment` is NOT mirrored: it is a direct correction of the balance
 * in the account's own units (a +2000 adjustment on a credit account means
 * "the debt is 2000 higher"). Cash/bank/wallet/investment accounts are
 * untouched. `initialBalance` is already in the account's own units (a
 * credit account opened owing 2000 carries `initialBalance: 2000`), so it
 * is never negated either.
 */
export const computeAccountBalance = (
  account: FinanceAccount,
  transactions: FinanceTransaction[]
): number => {
  if (!account) return 0;

  // Baseline initial balance (safeguard for migrated or newly created accounts)
  // Army12 #7: a restored string baseline ("1000") used to CONCATENATE
  // with every signed amount (1000 + 500 -> 1000500). Coerce here as
  // defence in depth, whatever path the record arrived by.
  const initial = account.initialBalance !== undefined && account.initialBalance !== null
    ? moneyNum(account.initialBalance)
    : moneyNum(account.openingBalance);

  let balance = initial;

  if (!Array.isArray(transactions)) {
    return Math.round(balance * 100) / 100;
  }

  // Iterate deterministically through all non-deleted transactions.
  // Credit mirroring lives in getSignedTransactionAmount (S8-57).
  // Review16 #1: a period key identifies ONE generated investment
  // contribution/return. Two devices generating the same period before
  // syncing must count once in the balance even if both records survive.
  const seenPeriodKeys = new Set<string>();
  // Review23 round6: duplicate transaction rows (same id, sync echo)
  // double-counted the balance — gains dedupe by id (round5), the
  // ledger did not. First live row wins.
  const seenTxIds = new Set<string>();
  for (const tx of transactions) {
    if (tx && !isDeletedFinanceRecord(tx) && tx.id) {
      const txId = String(tx.id).trim(); // R23R24 padded sync id is same row
      if (seenTxIds.has(txId)) continue;
      seenTxIds.add(txId);
    }
    if (tx && !isDeletedFinanceRecord(tx) && tx.investmentPeriodKey) {
      if (seenPeriodKeys.has(tx.investmentPeriodKey)) continue;
      seenPeriodKeys.add(tx.investmentPeriodKey);
    }
    balance += getSignedTransactionAmount(tx, account.id, account.type);
  }

  return Math.round(balance * 100) / 100;
};

/**
 * Recomputes and updates the cached currentBalance for all accounts deterministically.
 */
export const recalculateAllAccountBalances = (
  accounts: FinanceAccount[],
  transactions: FinanceTransaction[]
): FinanceAccount[] => {
  if (!accounts || !Array.isArray(accounts)) return [];
  const safeTxs = Array.isArray(transactions) ? transactions : [];

  return accounts.map(acc => {
    // Review20 money (army12): every recalculation also migrates a
    // stored full account/card number down to its last 4 digits.
    const safeAccount = sanitizeFinanceAccountNumbers(sanitizeFinanceAccountNumber({ ...acc }));
    // Baseline safeguard: preserve initialBalance if undefined.
    // M24 (2026-12-06): NEVER seed initialBalance from currentBalance.
    // currentBalance already includes every transaction, so stamping it as
    // the baseline and then adding all transactions on top in
    // computeAccountBalance doubles the balance once (and the corrupted
    // value persists). A legacy account with no recorded opening balance
    // starts from 0 — its balance is then exactly the sum of its
    // transactions, which are the single source of truth.
    if (safeAccount.initialBalance === undefined) {
      if (safeAccount.openingBalance !== undefined) {
        safeAccount.initialBalance = safeAccount.openingBalance;
      } else {
        safeAccount.initialBalance = 0;
      }
    }

    const derivedBalance = computeAccountBalance(safeAccount, safeTxs);
    return {
      ...safeAccount,
      currentBalance: derivedBalance,
    };
  });
};

/**
 * M22 (2026-12-06): resolve the account a payment/transaction belongs to.
 * An explicitly requested LIVE account wins. Otherwise the DEFAULT cash
 * account (acc_main_cash) wins — never the first account in the list, which
 * may be a bank or investment account. Only when the default is not a live
 * account either do we fall back to the first live one; with no live
 * accounts at all the id still names the default (created on first write).
 */
export const DEFAULT_FINANCE_ACCOUNT_ID = 'acc_main_cash';

export const resolveFinanceAccountId = (
  requestedId: string | undefined | null,
  accounts: FinanceAccount[],
  defaultId = DEFAULT_FINANCE_ACCOUNT_ID
): string => {
  // Review 15 #2: an account switched inactive ("يظهر في العمليات
  // المالية" off) must not receive new operations — neither as the
  // explicit choice nor as the default/first-live fallback. Its
  // balance still exists and lists/totals still show it; only new
  // money movement resolves elsewhere.
  const live = (accounts || []).filter(a => a && !isDeletedFinanceRecord(a) && isActiveFlag(a.isActive));
  if (requestedId && live.some(a => a.id === requestedId)) return requestedId;
  if (live.some(a => a.id === defaultId)) return defaultId;
  // Army12 #2: with the default gone (legacy/synced deletion — deleting
  // it is blocked now), the fallback used to be live[0], and accounts
  // are prepended on creation, so ALL future default money silently
  // rerouted to the NEWEST account, possibly investment/credit. Fall
  // back deterministically to the OLDEST live cash account, then the
  // oldest ordinary (non-credit, non-investment) account, then the
  // oldest live account of any type. With none live, the default id
  // stands and addFinanceTransaction resurrects/creates it visibly.
  const oldestFirst = live
    .map((a, index) => ({ a, index }))
    .sort((x, y) => String(x.a.createdAt || '').localeCompare(String(y.a.createdAt || '')) || y.index - x.index)
    .map(x => x.a);
  const fallback = oldestFirst.find(a => normToken(a.type) === 'cash')
    || oldestFirst.find(a => normToken(a.type) !== 'credit' && normToken(a.type) !== 'investment')
    || oldestFirst[0];
  return fallback?.id || defaultId;
};

/**
 * Army12 #2: the default cash account is the landing place for every
 * payment/bill/installment that resolves "to default" — deleting it
 * rerouted all of that money (or, with no live account left, posted
 * it into the deleted record where no total shows it). It can be
 * renamed/recoloured, never deleted. Pure.
 */
export const canDeleteFinanceAccount = (
  accountId: string | undefined | null,
  defaultId = DEFAULT_FINANCE_ACCOUNT_ID
): boolean => !!accountId && String(accountId).trim() !== String(defaultId).trim();

/**
 * Army12 #2: make sure the default account exists AND is live before
 * money posts to it. The old auto-create guard only checked presence,
 * so a deleted/inactive default record suppressed creation and the
 * transaction landed invisibly on the deleted account. A deleted or
 * suspended default is resurrected (its ledger balance becomes
 * visible again); a missing one is created from `defaultAccount`.
 * Same list back when the default is already live. Pure.
 */
export const ensureLiveDefaultFinanceAccount = (
  accounts: FinanceAccount[],
  defaultAccount: FinanceAccount
): FinanceAccount[] => {
  const list = accounts || [];
  const existing = list.find(a => a && a.id === defaultAccount.id);
  if (!existing) return [...list, { ...defaultAccount }];
  // Review23 round13: duplicate default rows (sync echo) both came
  // back live and double-counted the default balance in totals.
  // Exactly one live default: the first row, resurrected if needed;
  // later duplicates stay deleted.
  let seenDefault = false;
  let changed = false;
  const next = list.map(a => {
    if (!a || a.id !== defaultAccount.id) return a;
    if (seenDefault) {
      if ((a as any).deleted !== true || isActiveFlag(a.isActive)) changed = true;
      return { ...a, deleted: true, isActive: false };
    }
    seenDefault = true;
    // R23R24: a variant tombstone (isDeleted/deletedAt/status) is
    // still deleted — resurrecting must clear every spelling or
    // money posts into an account no total shows.
    if (!isDeletedFinanceRecord(a) && isActiveFlag(a.isActive)) return a;
    changed = true;
    return {
      ...a, deleted: false, isActive: true,
      isDeleted: false, deletedAt: undefined,
      archived: false, isArchived: false, archivedAt: undefined, // R32 clear every spelling
      ...(['deleted', 'archived', 'محذوف', 'مؤرشف'].includes(normToken((a as any).status)) ? { status: undefined } : {}),
    } as typeof a;
  });
  return changed ? next : list;
};

/**
 * Army12 #4 (+ #2): when an account's type/currency may no longer
 * change. Transactions lock it (Review16 #2 — changing them
 * reinterprets history); LIVE linked recurring bills / installments
 * lock it too — the scheduled future movements were priced in this
 * type/currency (bank->credit flips the sign rule for every future
 * bill payment; EGP->USD relabels a 5,000 EGP installment as $5,000).
 * The default cash account is always locked (its type/currency ARE
 * the default-money semantics). Pure.
 */
export interface FinanceAccountTypeCurrencyLock {
  locked: boolean;
  reason: 'default' | 'transactions' | 'linked-plans' | 'linked-groups' | null;
  recurringCount: number;
  installmentCount: number;
  groupCount: number;
}
export const financeAccountTypeCurrencyLock = (
  accountId: string | undefined | null,
  transactions: FinanceTransaction[] = [],
  recurring: FinanceRecurring[] = [],
  installments: FinanceInstallment[] = [],
  defaultId = DEFAULT_FINANCE_ACCOUNT_ID,
  // Cross-fix P3-2: groups routing their payments to this account
  // (Group.defaultFinanceAccountId) lock it too — flipping EGP->USD
  // or bank->credit before the first transaction reinterprets every
  // future payment those groups send here.
  groups: Array<{ defaultFinanceAccountId?: string; deleted?: boolean; status?: string }> = []
): FinanceAccountTypeCurrencyLock => {
  const groupCount = (groups || []).filter(
    g => g && !isDeletedFinanceRecord(g) && accountId && String(g.defaultFinanceAccountId || '').trim() === String(accountId).trim() // R32 gone/padded
  ).length;
  const recurringCount = (recurring || []).filter(
    r => r && !isDeletedFinanceRecord(r) && isActiveFlag(r.isActive) && r.accountId === accountId
  ).length;
  const installmentCount = (installments || []).filter(
    i => i && !isDeletedFinanceRecord(i) && normToken(i.status) !== 'completed' && i.accountId === accountId // round16
  ).length;
  if (accountId && accountId === defaultId) {
    return { locked: true, reason: 'default', recurringCount, installmentCount, groupCount };
  }
  const hasTransactions = (transactions || []).some(
    tx => tx && !isDeletedFinanceRecord(tx) && (tx.accountId === accountId || tx.toAccountId === accountId)
  );
  if (hasTransactions) return { locked: true, reason: 'transactions', recurringCount, installmentCount, groupCount };
  if (recurringCount + installmentCount > 0) {
    return { locked: true, reason: 'linked-plans', recurringCount, installmentCount, groupCount };
  }
  if (groupCount > 0) {
    return { locked: true, reason: 'linked-groups', recurringCount, installmentCount, groupCount };
  }
  return { locked: false, reason: null, recurringCount, installmentCount, groupCount };
};

/**
 * Army12 #7: coerce an account's numeric fields to real numbers. A
 * legacy/hand-edited backup could restore them as strings
 * (initialBalance "1000"), and every `+=` downstream then
 * concatenated instead of adding — balance, investment totals and
 * contribution amounts alike. Present-but-unusable values become
 * undefined (absent), never a string; currentBalance falls back to
 * 0. Same object back when nothing changes. Pure.
 */
const FINANCE_ACCOUNT_NUMERIC_FIELDS = [
  'initialBalance', 'openingBalance', 'initialCapital', 'totalContributions',
  'accumulatedReturns', 'creditLimit', 'annualInterestRate', 'annualRate',
  'recurringContributionAmount',
] as const;
export const sanitizeFinanceAccountNumbers = <T extends Record<string, any>>(account: T): T => {
  if (!account || typeof account !== 'object') return account;
  let changed = false;
  const next: Record<string, any> = { ...account };
  for (const field of FINANCE_ACCOUNT_NUMERIC_FIELDS) {
    const value = next[field];
    if (value === undefined || value === null) continue;
    // Review23 round13: Arabic-digit / comma-grouped string balances
    // ("١٠٠٠" / "1,000") Number()-parsed to NaN and were zeroed; a
    // boolean became 1. Human-number parse for strings only.
    const num = typeof value === 'number' ? value
      : typeof value === 'string' ? parseHumanNumber(value) : NaN;
    const clean = Number.isFinite(num) ? num : undefined;
    if (clean !== value) { next[field] = clean; changed = true; }
  }
  if (next.currentBalance !== undefined && typeof next.currentBalance !== 'number') {
    const num = typeof next.currentBalance === 'string'
      ? parseHumanNumber(next.currentBalance) : NaN;
    next.currentBalance = Number.isFinite(num) ? num : 0;
    changed = true;
  } else if (typeof next.currentBalance === 'number' && !Number.isFinite(next.currentBalance)) {
    next.currentBalance = 0;
    changed = true;
  }
  return changed ? (next as T) : account;
};

/**
 * Army12 #10: an investment period is due when its calendar DATE has
 * arrived — string comparison, never `new Date('YYYY-MM-DD') <= now`
 * (UTC midnight = 02:00 Cairo, so today's contribution/return did
 * not mint between 00:00 and 02:00). Pure.
 */
export const isInvestmentPeriodDue = (
  periodDateStr: string | undefined | null,
  todayStr: string
): boolean => {
  const iso = normalizeDateToISO(String(periodDateStr || ''));
  return !!iso && iso <= (normalizeDateToISO(String(todayStr || '')) || todayStr);
};

/**
 * Review20 money F1: where a NEW transaction books. A balance
 * adjustment is a correction OF the named account, not a new
 * operation — it must land on that account even when suspended
 * (rerouting it moved the default account while the modal showed the
 * suspended one adjusted, and desynced investment capital from the
 * ledger). Every other transaction keeps the live-account rule. A
 * deleted/unknown named account still resolves away. Pure.
 */
export const resolveFinanceTransactionAccountId = (
  tx: { accountId?: string; type?: string; note?: string; balanceAdjustment?: boolean },
  accounts: FinanceAccount[],
  defaultId = 'acc_main_cash'
): string => {
  if (tx?.accountId && isBalanceAdjustmentTransaction(tx)
    && (accounts || []).some(a => a && a.id === tx.accountId && !isDeletedFinanceRecord(a))) {
    return tx.accountId;
  }
  return resolveFinanceAccountId(tx?.accountId, accounts, defaultId);
};

/**
 * Review20 money F1: a group's default receiving account only counts
 * while it is LIVE. A suspended default used to be accepted by the
 * payment surfaces (their selects list live accounts only), so the
 * displayed account, the group-intended account and the booked
 * account could all differ silently. Falls back to the default cash
 * account, visibly (the select shows it). Pure.
 */
export const resolveGroupDefaultFinanceAccountId = (
  groupDefaultId: string | undefined | null,
  accounts: FinanceAccount[],
  defaultId = 'acc_main_cash'
): string => {
  const live = (accounts || []).filter(a => a && !isDeletedFinanceRecord(a) && isActiveFlag(a.isActive));
  if (groupDefaultId && live.some(a => a.id === groupDefaultId)) return groupDefaultId;
  return resolveFinanceAccountId(undefined, accounts, defaultId);
};

/**
 * Review20 money (army12): only the last 4 digits of an account/card
 * number may be stored or shown. The full number used to persist in
 * plaintext (local storage, sync, backups) although every display
 * masked it and auto-payment matching only ever needs the last 4.
 * Non-digit separators are stripped; fewer than 4 digits keeps what
 * was entered (it cannot be a full card number). Pure.
 */
export const accountNumberLast4 = (value: unknown): string | undefined => {
  // Review23 round13: Arabic-Indic digits are digits — \D stripped
  // them, so an Arabic-typed account number lost its last4 entirely.
  const digits = normalizeDigits(String(value ?? '')).replace(/\D/g, '');
  if (!digits) return undefined;
  return digits.length > 4 ? digits.slice(-4) : digits;
};

/** Army12: an account with its number reduced to last4 — same object
 * back when nothing changes, so migration writes only real changes. */
export const sanitizeFinanceAccountNumber = <T extends { accountNumber?: string }>(account: T): T => {
  if (!account || account.accountNumber === undefined) return account;
  const last4 = accountNumberLast4(account.accountNumber);
  if (last4 === account.accountNumber) return account;
  return { ...account, accountNumber: last4 };
};

/**
 * Review17 #17: whole CALENDAR days from today to a due date. Parsing
 * 'YYYY-MM-DD' with `new Date()` yields UTC midnight while "today" was
 * local midnight — east of UTC that made a due date exactly 7 days out
 * measure 7.x days, Math.ceil pushed it to 8, and the "next 7 days"
 * obligations window silently became 6. Both sides are normalized to
 * ISO calendar dates and compared in UTC, so the result is exact in
 * every timezone. Null when either date is unusable.
 */
export const calendarDayDiff = (
  dateStr: string | undefined | null,
  todayStr: string = formatLocalDate()
): number | null => {
  const dueIso = normalizeDateToISO(String(dateStr || ''));
  const todayIso = normalizeDateToISO(String(todayStr || ''));
  if (!dueIso || !todayIso) return null;
  const toUtc = (iso: string) => Date.UTC(
    Number(iso.substring(0, 4)), Number(iso.substring(5, 7)) - 1, Number(iso.substring(8, 10))
  );
  return Math.round((toUtc(dueIso) - toUtc(todayIso)) / 86400000);
};

/**
 * Review17 #21: the signed amount a transaction LIST should show.
 * An adjustment carries its own sign (a +500 correction raised the
 * balance) — lists that treated "not income" as negative showed it
 * red as '-500', and a -500 correction as '--500'. With an account
 * context this is exactly getSignedTransactionAmount; without one,
 * income/return read +, expense -, adjustment keeps its sign, and a
 * transfer stays unsigned (it moves money between own accounts).
 */
export const resolveTransactionDisplayAmount = (
  tx: FinanceTransaction,
  accountId?: string,
  accountType?: string
): number => {
  if (!tx) return 0;
  if (accountId) return getSignedTransactionAmount(tx, accountId, accountType);
  const amountRaw = parseFinanceTransactionAmount(tx.amount);
  const amount = Number.isFinite(amountRaw) ? amountRaw : 0;
  const txType = normToken(tx.type);
  if (txType === 'income' || txType === 'investment_return') return Math.abs(amount);
  if (txType === 'expense') return -Math.abs(amount);
  return amount;
};

/**
 * Review17 #18: can the transaction form save? An adjustment is a
 * signed correction with NO category — the old form demanded a
 * positive amount and a category, so editing a negative adjustment
 * could never save. Income/expense still need amount > 0 + category;
 * a transfer needs two different accounts and one currency.
 */

export const canSaveFinanceTransactionForm = (form: {
  type: string;
  amount: string;
  categoryId?: string;
  accountId?: string;
  toAccountId?: string;
  crossCurrency?: boolean;
}): boolean => {
  const amount = parseFinanceTransactionAmount(form.amount);
  if (!form.accountId || !Number.isFinite(amount)) return false;
  const formType = normToken(form.type);
  if (formType === 'adjustment') return amount !== 0;
  if (!(amount > 0)) return false;
  if (formType === 'transfer') {
    return Boolean(form.toAccountId) && form.toAccountId !== form.accountId && !form.crossCurrency;
  }
  return Boolean(form.categoryId);
};

/**
 * Review17 #19: the category a recurring form may keep for its type.
 * Switching a new recurring from expense to income kept the default
 * EXPENSE category id (the select no longer listed it, but state held
 * it), so every generated income carried an expense category. A
 * category of the wrong type resolves to the first live category of
 * the right type, or '' when none exists (save stays blocked).
 */
export const resolveRecurringCategoryId = (
  categories: FinanceCategory[],
  type: 'income' | 'expense',
  currentId?: string
): string => {
  // Review23 round15: capitalised category type hid it from the picker.
  const sameType = (categories || []).filter(c => c && !isDeletedFinanceRecord(c) && normToken(c.type) === normToken(type));
  // Team14 2026-12-21: a deactivated category must never be AUTO-picked
  // for a new/switched bill (the transaction picker already hides
  // inactive categories), but a bill already carrying it keeps it on
  // an unrelated edit instead of silently switching category.
  if (currentId && sameType.some(c => c.id === currentId)) return currentId;
  return sameType.find(c => isActiveFlag(c.isActive))?.id || '';
};

/**
 * Team14 2026-12-21: ONE active rule for recurring bills. `isActive`
 * is optional and legacy/synced bills may not carry it — summary,
 * dashboard and widget already read undefined as active
 * (`isActive !== false`), while due-check/pay/status read it as
 * inactive, so such a bill counted in the monthly total yet could
 * never be paid or notified. Undefined = active everywhere. Pure.
 */
export const isFinanceRecurringActive = (
  rec: { isActive?: boolean; deleted?: boolean } | null | undefined
): boolean => !!rec && !isDeletedFinanceRecord(rec) && isActiveFlag(rec.isActive); // R23R24

/** Team14: legacy bills may carry no type — every pay path already
 * defaults them to expense, so totals must too. Pure. */
export const financeRecurringType = (
  rec: { type?: string } | null | undefined
): 'income' | 'expense' => (normToken(rec?.type) === 'income' ? 'income' : 'expense');

/**
 * Team14: a bill whose next period falls after its endDate has
 * ENDED — it must not notify, count as upcoming/monthly, or be
 * payable for a period outside its range (auto-register already
 * honoured endDate; manual pay/due/dashboard did not). Pure.
 */
export const isFinanceRecurringEnded = (
  rec: { nextDueDate?: string; startDate?: string; endDate?: string } | null | undefined
): boolean => {
  if (!rec?.endDate) return false;
  const end = normalizeDateToISO(String(rec.endDate));
  const due = normalizeDateToISO(String(rec.nextDueDate || rec.startDate || ''));
  return !!end && !!due && due > end;
};

/**
 * Team14: category-tree guard. The manager offered orphan
 * subcategories as parents and let a parent with subcategories be
 * reparented — both create a third level that no list/picker renders
 * (one subcategory level only), so categories silently vanished.
 * Pure.
 */
export const financeCategoryParentBlockReason = (
  categories: FinanceCategory[],
  editingId: string | null | undefined,
  parentId: string | null | undefined,
  type: 'income' | 'expense' | 'transfer'
): 'self' | 'parent-missing' | 'parent-type-mismatch' | 'parent-is-subcategory' | 'has-subcategories' | null => {
  if (!parentId) return null;
  if (editingId && parentId === editingId) return 'self';
  const live = (categories || []).filter(c => c && !isDeletedFinanceRecord(c));
  const parent = live.find(c => c.id === parentId);
  if (!parent) return 'parent-missing';
  if (normToken(parent.type) !== normToken(type)) return 'parent-type-mismatch'; // round15
  if (parent.parentId) return 'parent-is-subcategory';
  if (editingId && live.some(c => c.parentId === editingId)) return 'has-subcategories';
  return null;
};

/** Team14: duplicate category name within same type+parent (trimmed,
 * case-insensitive) — duplicates made picker rows indistinguishable
 * and split category totals. Pure. */
export const isDuplicateFinanceCategoryName = (
  categories: FinanceCategory[],
  candidate: { name: string; type: string; parentId?: string; excludeId?: string }
): boolean => {
  // Review23 round15: capitalised type / double-spaced name let a
  // duplicate category through.
  const normName = (v: unknown) => String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');
  const name = normName(candidate?.name);
  if (!name) return false;
  return (categories || []).some(c => c && !isDeletedFinanceRecord(c)
    && c.id !== candidate.excludeId
    && normToken(c.type) === normToken(candidate.type)
    && (c.parentId || '') === (candidate.parentId || '')
    && normName(c.name) === name);
};

/**
 * Review17 #20: nextDueDate after editing a plan's first due date or
 * frequency. The edit used to save firstDueDate/frequency only, so an
 * overdue plan re-anchored to a future first date stayed overdue
 * forever (only paying moved it). The next due is the NEW first date
 * advanced one period per installment already paid; an unchanged
 * schedule (or a completed plan) keeps its stored nextDueDate.
 */
export const resolveInstallmentNextDueDateAfterEdit = (
  existing: Pick<FinanceInstallment, 'firstDueDate' | 'frequency' | 'nextDueDate' | 'paidInstallments' | 'status'>,
  firstDueDate: string,
  frequency: string,
  // Review21: the edit puts a completed plan back into debt
  // (remaining > 0 / count raised). Its stored nextDueDate is the
  // LAST PAID due date — keeping it made the reactivated plan
  // instantly overdue. Recompute as first due advanced one period
  // per installment already paid, like a schedule change.
  reactivated = false
): string => {
  if (!existing) return firstDueDate;
  if (normToken(existing.status) === 'completed' && !reactivated) return existing.nextDueDate || firstDueDate; // round16
  if (!reactivated && firstDueDate === existing.firstDueDate && frequency === existing.frequency) {
    return existing.nextDueDate || firstDueDate;
  }
  // Review23 round3: a variant firstDueDate lost its anchor day; a
  // corrupt paidInstallments (1e9) looped the edit save forever; an
  // unparseable first date must stay '' instead of re-anchoring on
  // today inside advanceDueDateByFrequency's empty-base fallback.
  const firstIso = normalizeDateToISO(String(firstDueDate || ''));
  if (!firstIso) return '';
  let next = firstIso;
  const anchorDay = parseInt(firstIso.substring(8, 10), 10) || undefined;
  const paidRaw = Math.floor(countNum(existing.paidInstallments));
  const paid = Math.min(12000, Math.max(0, Number.isFinite(paidRaw) ? paidRaw : 0));
  for (let i = 0; i < paid && next; i++) {
    next = advanceDueDateByFrequency(next, frequency, anchorDay);
  }
  return next;
};

/**
 * Review 2026-12-16 (#6): what deleting a finance account actually
 * costs, so the delete confirm can name it instead of a generic
 * "are you sure?". Deletion is a soft delete: the balance drops out of
 * every total (lists filter `deleted`), and any still-live recurring
 * bill / installment pointing at the account resolves to the DEFAULT
 * account at pay time (resolveFinanceAccountId) — silently, unless the
 * teacher was warned here. Counts only records that can still pay:
 * active recurring bills and uncompleted installments. Pure.
 */
export interface FinanceAccountDeletionImpact {
  balance: number;
  transactionCount: number;
  recurringCount: number;
  installmentCount: number;
  hasImpact: boolean;
}

export const getFinanceAccountDeletionImpact = (
  account: FinanceAccount,
  transactions: FinanceTransaction[] = [],
  recurring: FinanceRecurring[] = [],
  installments: FinanceInstallment[] = []
): FinanceAccountDeletionImpact => {
  const balance = moneyNum(account?.currentBalance);
  const transactionCount = (transactions || []).filter(
    tx => tx && !isDeletedFinanceRecord(tx) && (tx.accountId === account?.id || tx.toAccountId === account?.id)
  ).length;
  const recurringCount = (recurring || []).filter(
    r => r && !isDeletedFinanceRecord(r) && isActiveFlag(r.isActive) && r.accountId === account?.id
  ).length;
  const installmentCount = (installments || []).filter(
    i => i && !isDeletedFinanceRecord(i) && normToken(i.status) !== 'completed' && i.accountId === account?.id // round16
  ).length;
  return {
    balance,
    transactionCount,
    recurringCount,
    installmentCount,
    hasImpact: Math.abs(balance) > 0.004 || transactionCount > 0 || recurringCount > 0 || installmentCount > 0,
  };
};

/**
 * Review 2026-12-16 (#24): one installment's monthly-equivalent
 * commitment. Yearly plans used to contribute 0 to the monthly total.
 */
export const monthlyCommitmentForInstallment = (frequency: string, installmentAmount: number): number => {
  const amt = Math.max(0, moneyNum(installmentAmount));
  // Review23 round15: capitalised Weekly/Yearly/Daily read as monthly.
  const freq = normToken(frequency);
  if (freq === 'weekly') return amt * 4;
  if (freq === 'yearly') return Math.round((amt / 12) * 100) / 100;
  if (freq === 'daily') return amt * 30;
  // R39: quarterly/semiannual/biweekly/every-2-months/semimonthly
  // read as monthly (3x/6x/0.5x/2x/0.5x commitment).
  if (freq === 'quarterly') return Math.round((amt / 3) * 100) / 100;
  if (freq === 'semiannual') return Math.round((amt / 6) * 100) / 100;
  if (freq === 'biweekly' || freq === 'semimonthly') return amt * 2;
  if (freq === 'every_2_months') return Math.round((amt / 2) * 100) / 100;
  // R41: كل يومين / twice-weekly read as monthly (15x/8x off).
  if (freq === 'every_2_days') return amt * 15;
  if (freq === 'twice_weekly') return amt * 8;
  // R42: thrice-weekly / every-3-days read as monthly (12x/10x off).
  if (freq === 'thrice_weekly') return amt * 12;
  if (freq === 'four_times_monthly') return amt * 4; // R44
  if (freq === 'three_times_monthly') return amt * 3; // R45
  if (freq === 'four_times_weekly') return amt * 16; // R46
  if (freq === 'every_3_days') return amt * 10;
  if (freq === 'every_4_days') return Math.round(amt * 7.5 * 100) / 100; // R50
  if (freq === 'every_5_days') return amt * 6; // R50
  if (freq === 'every_6_days') return amt * 5; // R51
  if (freq === 'every_10_days') return amt * 3; // R51
  if (freq === 'every_4_months') return Math.round((amt / 4) * 100) / 100; // R51
  if (freq === 'every_5_months') return Math.round((amt / 5) * 100) / 100; // R51
  if (freq === 'every_7_days') return Math.round(amt * 30 / 7 * 100) / 100; // R52
  if (freq === 'every_8_days') return Math.round(amt * 30 / 8 * 100) / 100; // R52
  if (freq === 'every_7_months') return Math.round((amt / 7) * 100) / 100; // R52
  if (freq === 'every_8_months') return Math.round((amt / 8) * 100) / 100; // R52
  if (freq === 'every_9_days') return Math.round(amt * 30 / 9 * 100) / 100; // R53
  if (freq === 'every_9_months') return Math.round((amt / 9) * 100) / 100; // R53
  if (freq === 'every_10_months') return Math.round((amt / 10) * 100) / 100; // R53
  if (freq === 'every_11_days') return Math.round(amt * 30 / 11 * 100) / 100; // R54
  if (freq === 'every_40_days') return Math.round(amt * 30 / 40 * 100) / 100; // R54
  if (freq === 'every_11_months') return Math.round((amt / 11) * 100) / 100; // R54
  if (freq === 'every_12_months') return Math.round((amt / 12) * 100) / 100; // R54
  if (freq === 'every_13_days') return Math.round(amt * 30 / 13 * 100) / 100; // R55
  if (freq === 'every_15_days') return amt * 2; // R55
  if (freq === 'every_50_days') return Math.round(amt * 30 / 50 * 100) / 100; // R55
  if (freq === 'every_13_months') return Math.round((amt / 13) * 100) / 100; // R55
  if (freq === 'every_14_days') return Math.round(amt * 30 / 14 * 100) / 100; // R56
  if (freq === 'every_16_days') return Math.round(amt * 30 / 16 * 100) / 100; // R56
  if (freq === 'every_60_days') return Math.round(amt * 30 / 60 * 100) / 100; // R56
  if (freq === 'every_14_months') return Math.round((amt / 14) * 100) / 100; // R56
  if (freq === 'every_17_days') return Math.round(amt * 30 / 17 * 100) / 100; // R57
  if (freq === 'every_18_days') return Math.round(amt * 30 / 18 * 100) / 100; // R57
  if (freq === 'every_70_days') return Math.round(amt * 30 / 70 * 100) / 100; // R57
  if (freq === 'every_17_months') return Math.round((amt / 17) * 100) / 100; // R57
  if (freq === 'every_19_days') return Math.round(amt * 30 / 19 * 100) / 100; // R58
  if (freq === 'every_19_months') return Math.round((amt / 19) * 100) / 100; // R58
  if (freq === 'every_20_days') return Math.round(amt * 30 / 20 * 100) / 100; // R58
  if (freq === 'every_20_months') return Math.round((amt / 20) * 100) / 100; // R58
  if (freq === 'every_80_days') return Math.round(amt * 30 / 80 * 100) / 100; // R58
  if (freq === 'every_90_days') return Math.round(amt * 30 / 90 * 100) / 100; // R58
  if (freq === 'every_21_days') return Math.round(amt * 30 / 21 * 100) / 100; // R59
  if (freq === 'every_21_months') return Math.round((amt / 21) * 100) / 100; // R59
  if (freq === 'every_25_days') return Math.round(amt * 30 / 25 * 100) / 100; // R59
  if (freq === 'every_100_days') return Math.round(amt * 30 / 100 * 100) / 100; // R59
  if (freq === 'every_100_months') return Math.round((amt / 100) * 100) / 100; // R59
  if (freq === 'every_200_days') return Math.round(amt * 30 / 200 * 100) / 100; // R59
  if (freq === 'every_27_days') return Math.round(amt * 30 / 27 * 100) / 100; // R61
  if (freq === 'every_27_months') return Math.round((amt / 27) * 100) / 100; // R61
  if (freq === 'every_30_days') return amt; // R61
  if (freq === 'every_31_days') return Math.round(amt * 30 / 31 * 100) / 100; // R61
  if (freq === 'every_400_days') return Math.round(amt * 30 / 400 * 100) / 100; // R61
  if (freq === 'every_400_months') return Math.round((amt / 400) * 100) / 100; // R61
  if (freq === 'every_500_days') return Math.round(amt * 30 / 500 * 100) / 100; // R61
  // R43: generic every-N (every 4 weeks / alle 3 Monate / كل 3 شهور)
  // read as monthly, overstating a 6-month bill 6x.
  const generic43 = normalizeDigits(freq).match(/^(?:every|alle|كل)_(\d+)_(weeks?|months?|days?|years?|wochen|monate|tage|jahre|أسابيع|اسابيع|أسبوع|اسبوع|شهور|أشهر|اشهر|شهر|أيام|ايام|يوم|سنوات|سنين|سنه)$/);
  if (generic43) {
    const n43 = Math.max(1, Math.min(3660, Number(generic43[1])) /* R61: 366 cap truncated 400-day/month */);
    const unit43 = generic43[2];
    const perMonth = /^(weeks?|wochen|أسابيع|اسابيع|أسبوع|اسبوع)$/.test(unit43) ? 4 / n43
      : /^(days?|tage|أيام|ايام|يوم)$/.test(unit43) ? 30 / n43
      : /^(years?|jahre|سنوات|سنين|سنه)$/.test(unit43) ? 1 / (12 * n43) : 1 / n43;
    return Math.round(amt * perMonth * 100) / 100;
  }
  return amt; // monthly (and legacy unknown frequencies read as monthly)
};

/**
 * Review18 #2: a balance-adjustment transaction (BalanceAdjustmentModal)
 * folds its difference into an investment account's initialCapital, so
 * deleting/editing it must fold the difference back out — otherwise
 * returns keep compounding on money that no longer exists. Identified
 * by the marker the modal now stamps, or (legacy records) by the
 * modal's own note prefix in any UI language. A manual 'adjustment'
 * from the transaction form and the generated 'Recurring
 * Contribution' never folded into capital and are NOT matched. Pure.
 */
export const isBalanceAdjustmentTransaction = (
  tx: { type?: string; note?: string; balanceAdjustment?: boolean } | null | undefined
): boolean => {
  if (!tx || normToken(tx.type) !== 'adjustment') return false;
  if (tx.balanceAdjustment === true) return true;
  const note = String(tx.note || '');
  return note.startsWith('تسوية رصيد')
    || note.startsWith('Balance Adjustment')
    || note.startsWith('Kontenabstimmung');
};

/** Review18 #2: initialCapital after applying a signed capital delta
 * (adjustment created +diff, deleted -amount, edited new-old). Never
 * below zero — capital cannot be negative. Pure. */
export const investmentCapitalAfterDelta = (capital: number, delta: number): number => {
  const cap = moneyNum(capital);
  const del = moneyNum(delta);
  return Math.max(0, Math.round((cap + del) * 100) / 100);
};

/**
 * Review19 #1/#2: an investment account's capital base. `initialCapital`
 * is authoritative WHEN RECORDED — including 0. The old
 * `initialCapital || initialBalance` fell back to the opening balance
 * after a balance adjustment zeroed the capital, so an empty account
 * kept minting returns on the phantom old capital. Only a legacy
 * account with no initialCapital at all falls back. Pure.
 */
export const investmentCapitalBase = (
  account: { initialCapital?: number; initialBalance?: number } | null | undefined
): number => {
  if (!account) return 0;
  // Review23 round13: an Infinity capital minted returns on Infinity.
  const capitalRaw = parseFinanceTransactionAmount(account.initialCapital);
  if (account.initialCapital !== undefined && account.initialCapital !== null
    && Number.isFinite(capitalRaw)) {
    return Math.max(0, capitalRaw);
  }
  return Math.max(0, moneyNum(account.initialBalance));
};

/**
 * Review19 #1: saving the account-edit form for an investment account.
 * The form's capital field shows the CURRENT capital (initialCapital,
 * which balance adjustments fold into — e.g. 110000 after a +10000
 * adjustment on 100000). Only the DELTA against that current capital
 * moves initialBalance: an unchanged field (renaming the account)
 * changes nothing, and typing the current capital can never double it
 * (the adjustment transaction already carries the +10000 in the
 * ledger). Capital never goes below zero. Pure.
 */
export const resolveInvestmentCapitalEdit = (
  existing: { initialCapital?: number; initialBalance?: number },
  enteredCapital: number
): { initialCapital: number; initialBalance: number } => {
  const currentCapital = investmentCapitalBase(existing);
  // Review23 round13: a non-finite entered capital keeps the current
  // capital instead of writing Infinity into the account.
  const enteredRaw = parseFinanceTransactionAmount(enteredCapital);
  const nextCapital = Number.isFinite(enteredRaw)
    ? Math.max(0, Math.round(enteredRaw * 100) / 100)
    : currentCapital;
  const delta = Math.round((nextCapital - currentCapital) * 100) / 100;
  return {
    initialCapital: nextCapital,
    initialBalance: Math.round((moneyNum(existing?.initialBalance) + delta) * 100) / 100,
  };
};

/**
 * Review19 #36: default account for a NEW installment/recurring form.
 * Only a live (non-deleted, active) account may be preselected — the
 * old first-non-deleted pick could seed a suspended account that the
 * select did not even list, silently linking the plan to it (pay time
 * then resolved elsewhere). '' when no live account exists, so save
 * stays blocked instead of linking a phantom. Pure.
 */
export const defaultNewFinanceAccountId = (accounts: FinanceAccount[]): string => {
  const live = (accounts || []).filter(a => a && !isDeletedFinanceRecord(a) && isActiveFlag(a.isActive));
  if (live.length === 0) return '';
  return resolveFinanceAccountId(undefined, accounts);
};

/**
 * Review18 #3: fraction of a monthly/yearly return period the capital
 * actually existed. A yearly investment created 31 Dec used to mint a
 * FULL year's return on 1 Jan (12% of 100000 = 12000 for one day), and
 * a monthly one a full month for one day. The trigger date pays for
 * the period ENDING on it (monthly: the previous month, yearly: the
 * previous year); the fraction is elapsed days from the accrual start
 * (account creation) to the trigger, over the period's days, clamped
 * to [0,1]. Daily returns are already per-day (fraction 1). An
 * unknown/unparseable accrual start keeps the legacy full period —
 * no rate or date is invented. Pure.
 */
export const investmentReturnPeriodFraction = (
  frequency: string,
  triggerDateStr: string,
  accrualStartStr: string | undefined | null
): number => {
  // Review23 round15: capitalised Monthly minted a full-period return.
  const freq = normToken(frequency);
  if (freq !== 'monthly' && freq !== 'yearly') return 1;
  const triggerIso = normalizeDateToISO(String(triggerDateStr || ''));
  const startIso = normalizeDateToISO(String(accrualStartStr || ''));
  if (!triggerIso || !startIso) return 1;
  const toUtc = (iso: string) => Date.UTC(
    Number(iso.substring(0, 4)), Number(iso.substring(5, 7)) - 1, Number(iso.substring(8, 10))
  );
  const trigger = toUtc(triggerIso);
  const year = Number(triggerIso.substring(0, 4));
  const month = Number(triggerIso.substring(5, 7));
  const periodStart = freq === 'yearly'
    ? Date.UTC(year - 1, 0, 1)
    : Date.UTC(year, month - 2, 1);
  const periodDays = Math.round((trigger - periodStart) / 86400000);
  if (periodDays <= 0) return 1;
  const elapsedDays = Math.round((trigger - Math.max(periodStart, toUtc(startIso))) / 86400000);
  return Math.min(1, Math.max(0, elapsedDays / periodDays));
};

/**
 * Review18 #20: what still references a finance category, so deleting
 * it cannot orphan the references. The delete guard used to check
 * transactions only — a parent category used by a recurring bill and
 * owning a subcategory deleted cleanly: the subcategory vanished from
 * the manager (parents list only) and paying the bill later minted a
 * transaction linked to a deleted category. Any blocker means
 * deactivate instead of delete (same as the transaction rule). Pure.
 */
export const financeCategoryDeletionBlockers = (
  categoryId: string,
  refs: {
    transactions?: { categoryId?: string; deleted?: boolean }[];
    recurring?: { categoryId?: string; deleted?: boolean }[];
    installments?: { categoryId?: string; deleted?: boolean }[];
    categories?: { id: string; parentId?: string; deleted?: boolean }[];
  }
): string[] => {
  const blockers: string[] = [];
  if (!categoryId) return blockers;
  if ((refs.transactions || []).some(tx => tx && !isDeletedFinanceRecord(tx) && tx.categoryId === categoryId)) blockers.push('transactions');
  if ((refs.recurring || []).some(r => r && !isDeletedFinanceRecord(r) && r.categoryId === categoryId)) blockers.push('recurring');
  if ((refs.installments || []).some(i => i && !isDeletedFinanceRecord(i) && i.categoryId === categoryId)) blockers.push('installments');
  if ((refs.categories || []).some(c => c && !isDeletedFinanceRecord(c) && c.parentId === categoryId)) blockers.push('subcategories');
  return blockers;
};

/**
 * Review 2026-12-16 (#4): balances grouped by currency. Summing every
 * account and labelling the total EGP counted a 100 USD balance as
 * 100 EGP. No FX rate exists in the app and none may be invented —
 * each currency totals separately.
 */
export const sumAccountBalancesByCurrency = (
  accounts: FinanceAccount[],
  valueOf: (acc: FinanceAccount) => number
): { currency: string; total: number }[] => {
  const byCurrency = new Map<string, number>();
  for (const acc of accounts || []) {
    if (!acc || isDeletedFinanceRecord(acc)) continue;
    const currency = String(acc.currency || 'EGP').trim().toUpperCase() || 'EGP';
    const v = moneyNum(valueOf(acc));
    byCurrency.set(currency, Math.round(((byCurrency.get(currency) || 0) + v) * 100) / 100);
  }
  return [...byCurrency.entries()]
    .map(([currency, total]) => ({ currency, total }))
    .sort((a, b) => (a.currency === 'EGP' ? -1 : b.currency === 'EGP' ? 1 : a.currency.localeCompare(b.currency)));
};

/** #4: a transfer between different currencies has no honest 1:1 amount. */
const normalizeCurrencyCode = (currency?: string | null): string =>
  String(currency || 'EGP').trim().toUpperCase() || 'EGP';

export const isCrossCurrencyTransfer = (
  from: { currency?: string } | undefined | null,
  to: { currency?: string } | undefined | null
): boolean => !!from && !!to
  // Review23 round13: a whitespace currency normalized to '' and
  // read as cross-currency against EGP, blocking the transfer.
  && normalizeCurrencyCode(from.currency) !== normalizeCurrencyCode(to.currency);

/**
 * FIX165 (team04 P3): a transaction whose account no longer exists is
 * ghost money — it appears in no balance, so headline income/expense
 * sums must exclude it (R20P2-9 did this for today's income only;
 * the dashboard month/chart/category sums still counted orphans,
 * whose currency defaults to EGP). With no accounts known at all the
 * caller cannot judge, so nothing is excluded (today-income parity).
 */
export const isKnownAccountTransaction = (
  tx: { accountId?: string },
  accounts: FinanceAccount[] | undefined | null
): boolean => {
  if (!accounts || accounts.length === 0) return true;
  return Boolean(tx?.accountId) && accounts.some(a => a && String(a.id).trim() === String(tx.accountId).trim()); // R23R24
};

/** #4: currency of the account a transaction belongs to (EGP when unknown). */
export const transactionCurrency = (
  tx: { accountId?: string },
  accounts: FinanceAccount[]
): string => accountCurrencyOf(tx?.accountId, accounts);

/**
 * Review 15 #4: currency of the account a recurring bill / installment
 * / transaction is linked to (EGP when the account is unknown). A
 * deleted account keeps its currency for labelling historical rows.
 */
export const accountCurrencyOf = (
  accountId: string | undefined | null,
  accounts: FinanceAccount[]
): string => {
  const acc = (accounts || []).find(a => a && String(a.id).trim() === String(accountId || '').trim()); // R23R24
  return normalizeCurrencyCode(acc?.currency);
};

/**
 * Review 15 #4: amounts grouped by currency, EGP first. Headline
 * totals read the EGP entry only; other currencies list separately
 * with their own label — never folded in 1:1 (no invented FX rate).
 */
export const groupAmountsByCurrency = (
  entries: { currency: string; amount: number }[]
): { currency: string; total: number }[] => {
  const byCurrency = new Map<string, number>();
  for (const entry of entries || []) {
    if (!entry) continue;
    const currency = String(entry.currency || 'EGP').trim().toUpperCase() || 'EGP';
    const v = moneyNum(entry.amount);
    byCurrency.set(currency, Math.round(((byCurrency.get(currency) || 0) + v) * 100) / 100);
  }
  return [...byCurrency.entries()]
    .map(([currency, total]) => ({ currency, total }))
    .sort((a, b) => (a.currency === 'EGP' ? -1 : b.currency === 'EGP' ? 1 : a.currency.localeCompare(b.currency)));
};

/**
 * Review 15 #21: dated capital movements of an investment account —
 * deposits (income / transfer in / recurring contribution) add to the
 * return base, withdrawals (expense / transfer out) reduce it, each
 * from its own date. `investment_return` is excluded (reinvested
 * returns enter the base through accumulatedReturns, never twice) and
 * balance-adjustment corrections are excluded (that modal already
 * folds them into initialCapital). Pure.
 */
export const investmentCapitalEvents = (
  transactions: FinanceTransaction[],
  accountId: string
): { date: string; amount: number }[] => dedupeInvestmentPeriodTransactions(transactions || [])
  // Review20 money I2: period-key duplicates (same contribution minted
  // on two devices, both rows surviving sync) count ONCE here too —
  // the balance already deduped them, but the return base counted a
  // duplicated contribution twice and compounded on phantom capital.
  .filter(tx => tx && !isDeletedFinanceRecord(tx) && tx.date && (
    normToken(tx.type) === 'income' || normToken(tx.type) === 'expense' || normToken(tx.type) === 'transfer'
    || (normToken(tx.type) === 'adjustment' && tx.note === 'Recurring Contribution')
  ))
  .map(tx => ({
    // Review23 round3: a variant/zoned tx date kept its raw prefix,
    // so the return base weighted the capital from the wrong day.
    date: normalizeDateToISO(String(tx.date)),
    amount: getSignedTransactionAmount(tx, accountId),
  }))
  .filter(event => event.amount !== 0 && !!event.date);

/**
 * Review20 money F2: average-daily capital base for a monthly/yearly
 * return trigger. The old base was period-END capital × the full
 * period rate — a deposit two days before the trigger minted a whole
 * month/year of return, and a withdrawal on the last day erased it.
 * Capital is weighted by the days it was actually present in the
 * period ending on the trigger (monthly: previous month, yearly:
 * previous year): `capitalBase` (+ reinvested returns) counts from
 * `accrualStart` (account creation / re-eligibility, clamped to the
 * period), each dated capital event from its own date. The running
 * balance is floored at 0 per segment, never negative. Pure.
 */
export const investmentPeriodReturnBase = (args: {
  frequency: string;
  triggerDateStr: string;
  capitalBase: number;
  events: { date: string; amount: number }[];
  reinvestedReturns?: number;
  accrualStartStr?: string | null;
}): number => {
  const triggerIso = normalizeDateToISO(String(args.triggerDateStr || ''));
  const freq = normToken(args.frequency); // round15: capitalised Monthly used full base
  if (!triggerIso || (freq !== 'monthly' && freq !== 'yearly')) {
    return Math.max(0, moneyNum(args.capitalBase)
      + cumulativeContributionsAsOf(args.events || [], triggerIso || '9999-12-31')
      + moneyNum(args.reinvestedReturns));
  }
  const toUtc = (iso: string) => Date.UTC(
    Number(iso.substring(0, 4)), Number(iso.substring(5, 7)) - 1, Number(iso.substring(8, 10))
  );
  const trigger = toUtc(triggerIso);
  const year = Number(triggerIso.substring(0, 4));
  const month = Number(triggerIso.substring(5, 7));
  const periodStart = freq === 'yearly'
    ? Date.UTC(year - 1, 0, 1)
    : Date.UTC(year, month - 2, 1);
  const periodDays = Math.round((trigger - periodStart) / 86400000);
  if (periodDays <= 0) return 0;
  const accrualIso = normalizeDateToISO(String(args.accrualStartStr || ''));
  const capitalFrom = accrualIso ? Math.max(periodStart, toUtc(accrualIso)) : periodStart;
  // Segments: [fromMs, balanceDeltaAtFrom]. The opening capital joins
  // at capitalFrom; events before the period are already present at
  // periodStart (but not before the account started accruing).
  const deltas = new Map<number, number>();
  const addDelta = (ms: number, amount: number) => {
    if (ms >= trigger) return;
    deltas.set(ms, (deltas.get(ms) || 0) + amount);
  };
  addDelta(capitalFrom, moneyNum(args.capitalBase) + moneyNum(args.reinvestedReturns));
  for (const event of args.events || []) {
    const iso = normalizeDateToISO(String(event?.date || ''));
    if (!iso) continue;
    addDelta(Math.max(periodStart, capitalFrom, toUtc(iso)), moneyNum(event.amount));
  }
  const points = [...deltas.keys()].sort((a, b) => a - b);
  let balance = 0;
  let weighted = 0;
  for (let i = 0; i < points.length; i++) {
    balance += deltas.get(points[i]) || 0;
    const until = i + 1 < points.length ? points[i + 1] : trigger;
    const days = Math.round((until - points[i]) / 86400000);
    if (days > 0) weighted += Math.max(0, balance) * days;
  }
  return Math.round((weighted / periodDays) * 100) / 100;
};

/**
 * Review20 money I1: markers to stamp when an account BECOMES
 * eligible to mint. While suspended / at a 0% rate / not an
 * investment, neither marker advanced — on reactivation the loop
 * minted the whole ineligible gap retroactively at today's terms.
 * Becoming eligible resets accrual to today: returns accrue from
 * today (`investmentAccrualStartDate`, lastCompounded = today so the
 * gap is never scanned), and a stale contribution date moves to
 * today (due once, never the whole gap). An account that was
 * already eligible keeps its markers — active-but-unopened catch-up
 * still works. Pure.
 */
export interface InvestmentEligibilityTerms {
  type?: string;
  isActive?: boolean;
  annualInterestRate?: number;
  compoundingFrequency?: string;
  recurringContributionAmount?: number;
  nextContributionDate?: string;
}
export const resolveInvestmentEligibilityReset = (
  existing: InvestmentEligibilityTerms | null | undefined,
  next: InvestmentEligibilityTerms,
  todayStr: string
): { lastCompoundedDate?: string; investmentAccrualStartDate?: string; nextContributionDate?: string } => {
  const reset: { lastCompoundedDate?: string; investmentAccrualStartDate?: string; nextContributionDate?: string } = {};
  const wasReturnEligible = !!existing && normToken(existing.type) === 'investment'
    && isActiveFlag(existing.isActive) && moneyNum(existing.annualInterestRate) > 0;
  const isReturnEligible = normToken(next.type) === 'investment'
    && isActiveFlag(next.isActive) && moneyNum(next.annualInterestRate) > 0;
  // FIX165 (team29 P2): changing the compounding frequency while
  // eligible re-minted the already-compounded part of the period at
  // the new frequency (daily through 15 Jan -> monthly minted a full
  // January on 1 Feb). A frequency change resets accrual like
  // becoming eligible: the first new-frequency period time-weights
  // from the change date. An absent frequency reads as the modal's
  // 'daily' default, so legacy records saved unchanged keep catch-up.
  const frequencyChanged = wasReturnEligible && isReturnEligible
    && (normToken(existing?.compoundingFrequency) || 'daily') !== (normToken(next.compoundingFrequency) || 'daily');
  if (isReturnEligible && (!wasReturnEligible || frequencyChanged)) {
    // Review23 round4: variant todayStr written raw into both stamps
    // (the contribution branch below already normalized).
    const todayIso = normalizeDateToISO(String(todayStr || '')) || todayStr;
    reset.lastCompoundedDate = todayIso;
    reset.investmentAccrualStartDate = todayIso;
  }
  const wasContributionEligible = !!existing && normToken(existing.type) === 'investment'
    && isActiveFlag(existing.isActive) && moneyNum(existing.recurringContributionAmount) > 0;
  const isContributionEligible = normToken(next.type) === 'investment'
    && isActiveFlag(next.isActive) && moneyNum(next.recurringContributionAmount) > 0;
  if (isContributionEligible && !wasContributionEligible) {
    // Review23 round3: a variant wanted date compared raw against
    // ISO today and could reset the schedule into the past/future.
    const wanted = normalizeDateToISO(String(next.nextContributionDate || ''));
    const todayIso = normalizeDateToISO(String(todayStr || '')) || todayStr;
    reset.nextContributionDate = wanted && wanted > todayIso ? wanted : todayIso;
  }
  return reset;
};

/**
 * Review20 money F4: account-modal money fields that must never save
 * negative/zero. A −500 recurring contribution minted a −500
 * adjustment every period; a saved 0 silently killed the schedule
 * while its toggle showed on. Returns the first invalid field, or
 * null when the save may proceed. Pure.
 */
export const invalidFinanceAccountMoneyField = (form: {
  type: string;
  creditLimit?: number;
  annualInterestRate?: number;
  recurringContributionEnabled?: boolean;
  recurringContributionAmount?: number;
  /** Army12 #6 remainder: the capital field, passed only for
   * investment accounts (a negative cash/bank balance can be a real
   * overdraft; negative investment capital cannot — returns clamp
   * it to 0 while the balance stays negative and a later rename-save
   * rewrote capital to 0). */
  initialBalance?: number;
  /** Army12 #6 remainder: a cleared contribution date stored '' and
   * generation silently stopped forever while the modal redisplayed
   * today as if scheduled. */
  nextContributionDate?: string;
}): 'creditLimit' | 'annualInterestRate' | 'recurringContributionAmount'
  | 'initialBalance' | 'nextContributionDate' | null => {
  // Team14: Infinity (typed 1e999) passed every `< 0` check and was
  // silently sanitized to 0/undefined on save — block it by name.
  if (normToken(form.type) === 'credit' && form.creditLimit !== undefined
    && (!Number.isFinite(parseFinanceTransactionAmount(form.creditLimit)) || moneyNum(form.creditLimit) < 0)) return 'creditLimit';
  if (normToken(form.type) === 'investment' && form.annualInterestRate !== undefined
    && (!Number.isFinite(parseFinanceTransactionAmount(form.annualInterestRate)) || moneyNum(form.annualInterestRate) < 0)) return 'annualInterestRate';
  if (normToken(form.type) === 'investment' && form.initialBalance !== undefined
    && (!Number.isFinite(parseFinanceTransactionAmount(form.initialBalance)) || moneyNum(form.initialBalance) < 0)) return 'initialBalance';
  if (normToken(form.type) === 'investment' && form.recurringContributionEnabled
    && !(Number.isFinite(parseFinanceTransactionAmount(form.recurringContributionAmount)) && moneyNum(form.recurringContributionAmount) > 0)) return 'recurringContributionAmount';
  if (normToken(form.type) === 'investment' && form.recurringContributionEnabled
    && form.nextContributionDate !== undefined
    && !normalizeDateToISO(String(form.nextContributionDate || ''))) {
    return 'nextContributionDate';
  }
  return null;
};

/**
 * Review20 money I3: does a manual capital event dated `dateStr`
 * fall inside a period whose returns are already minted? Backdating
 * a deposit/withdrawal (or editing/deleting an old one) into a
 * compounded period never corrects the minted return rows — the
 * surfaces warn before saving instead of silently desyncing. Pure.
 */
export const investmentCapitalEventAffectsMintedReturns = (
  account: { type?: string; lastCompoundedDate?: string } | null | undefined,
  dateStr: string | undefined | null
): boolean => {
  if (!account || normToken(account.type) !== 'investment' || !account.lastCompoundedDate) return false;
  // Review23 round3: variant dates compared raw — a backdated event
  // inside a minted period slipped past the warning.
  const date = normalizeDateToISO(String(dateStr || ''));
  const last = normalizeDateToISO(String(account.lastCompoundedDate));
  return !!date && !!last && date <= last;
};

/**
 * Review 15 #3: an installment plan's status after its money terms
 * are edited. Remaining debt > 0 is never 'completed' (the debt hid
 * with no pay button); a remainder edited down to 0 completes it.
 */
export const installmentStatusForRemaining = (
  remainingAmount: number
): 'active' | 'completed' => moneyNum(remainingAmount) > 0 ? 'active' : 'completed';

export const calculateAccountPerformance = (
  accountId: string,
  transactions: FinanceTransaction[],
  accountType?: string
) => {
  const now = new Date();
  
  // Use Cairo timezone explicitly
  const cairoNow = new Date(now.toLocaleString('en-US', { timeZone: 'Africa/Cairo' }));
  const todayPrefix = `${cairoNow.getFullYear()}-${String(cairoNow.getMonth() + 1).padStart(2, '0')}-${String(cairoNow.getDate()).padStart(2, '0')}`;
  const monthPrefix = `${cairoNow.getFullYear()}-${String(cairoNow.getMonth() + 1).padStart(2, '0')}`;

  const accountTxs = dedupeInvestmentPeriodTransactions(transactions).filter(
    tx => !isDeletedFinanceRecord(tx) && (tx.accountId === accountId || tx.toAccountId === accountId)
  ); // R20-finance3

  let todayChange = 0;
  let monthChange = 0;

  for (const tx of accountTxs) {
    if (!tx.date) continue;
    
    // Review23 round3: variant/zoned tx dates never matched the ISO
    // prefixes — today's/month's change silently dropped them
    // (calculateTodaysIncome already normalized; this did not).
    const txIso = normalizeDateToISO(String(tx.date));
    const isToday = txIso === todayPrefix;
    const isThisMonth = txIso.startsWith(monthPrefix);
    
    // N9-F12: one sign rule — route the per-account effect through
    // getSignedTransactionAmount (G5 credit mirroring). A transfer TO a
    // credit account (paying the bill) reduces the owed balance; an
    // expense on the card grows it. The old inline signs ignored that.
    const effectiveAmount = getSignedTransactionAmount(tx, accountId, accountType);

    if (isToday) todayChange += effectiveAmount;
    if (isThisMonth) monthChange += effectiveAmount;
  }

  // Round to 2 decimal places to avoid floating point issues
  todayChange = Math.round(todayChange * 100) / 100;
  monthChange = Math.round(monthChange * 100) / 100;

  return { todayChange, monthChange };
};

/** R20-finance3: one investmentPeriodKey = ONE generated return.
 * Two devices minting the same period before sync both survive sync;
 * balance deduped but income sums counted it twice. Every income
 * surface should run transactions through this first (exported for
 * FinanceDashboard/FinanceAccounts). Deleted rows pass through so
 * callers' own deleted checks keep working; first live row wins. */
export const dedupeInvestmentPeriodTransactions = (transactions: FinanceTransaction[]): FinanceTransaction[] => {
  const seen = new Set<string>();
  // Review23 round6: same-id duplicate rows double-counted today's
  // income / account performance through this helper too.
  const seenIds = new Set<string>();
  return (transactions || []).filter(tx => {
    if (!tx || isDeletedFinanceRecord(tx)) return true;
    if (tx.id) {
      const txId = String(tx.id).trim(); // R23R24 padded sync id is same row
      if (seenIds.has(txId)) return false;
      seenIds.add(txId);
    }
    if (!tx.investmentPeriodKey) return true;
    if (seen.has(tx.investmentPeriodKey)) return false;
    seen.add(tx.investmentPeriodKey);
    return true;
  });
};

/** R20-finance2: per-collection history for a payment record. A
 * partial then top-up used to bucket the WHOLE amountPaid on the
 * first paidDate. History entries {date, amount} record each actual
 * collection; legacy records seed from their prior paid amount/date. */
export interface PaymentHistoryEntry {
  date: string;
  amount: number;
  /** Sandbox 2026-12-22: one cash receipt can land on several
   * records (FIFO debt settlement + advance credit + sub-lesson
   * remainder). Entries minted by that single collection share this
   * id so gains count ONE payment, not one per split record. */
  collectionId?: string;
}
const roundMoney2 = (v: number): number => Math.round(moneyNum(v) * 100) / 100;
/** R20P2-2: reconcile a collection history to the record's actual
 * collected total. History drifted from amountPaid after refunds /
 * reductions / legacy partials with no paidDate, so gains counted
 * more (or less) than was collected. Excess is trimmed from the
 * NEWEST entries first (a refund reverses the latest collection);
 * a shortfall is seeded on the fallback date (paid/due/created) so
 * the total always equals amountPaid. Pure. */
export const reconcilePaymentHistoryEntries = (
  entries: Array<{ date?: unknown; amount?: unknown }> | null | undefined,
  totalCollected: number,
  fallbackDate?: string | null
): PaymentHistoryEntry[] => {
  const total = Math.max(0, roundMoney2(totalCollected));
  if (total <= 0) return [];
  const clean: PaymentHistoryEntry[] = (Array.isArray(entries) ? entries : [])
    .filter((h: any) => h && typeof h.date === 'string' && h.date && moneyNum(h.amount) > 0)
    .map((h: any) => ({
      date: normalizeDateToISO(String(h.date)) || String(h.date).substring(0, 10),
      amount: roundMoney2(h.amount),
      ...(typeof h.collectionId === 'string' && h.collectionId.trim()
        ? { collectionId: h.collectionId.trim() } : {}),
    })) // Review23r2: zoned/DD.MM history dates
    .filter(h => h.amount > 0);
  let sum = roundMoney2(clean.reduce((acc, e) => acc + e.amount, 0));
  if (sum > total) {
    let excess = roundMoney2(sum - total);
    for (let i = clean.length - 1; i >= 0 && excess > 0; i--) {
      const cut = Math.min(clean[i].amount, excess);
      clean[i] = { ...clean[i], amount: roundMoney2(clean[i].amount - cut) };
      excess = roundMoney2(excess - cut);
    }
    const trimmed = clean.filter(e => e.amount > 0);
    clean.length = 0; clean.push(...trimmed);
    sum = roundMoney2(clean.reduce((acc, e) => acc + e.amount, 0));
  }
  if (sum < total) {
    const shortfall = roundMoney2(total - sum);
    const seedDate = (fallbackDate && (normalizeDateToISO(String(fallbackDate)) || String(fallbackDate).substring(0, 10))) || clean[0]?.date || '';
    if (seedDate) {
      const idx = clean.findIndex(e => e.date === seedDate);
      if (idx >= 0) clean[idx] = { ...clean[idx], amount: roundMoney2(clean[idx].amount + shortfall) };
      else clean.unshift({ date: seedDate, amount: shortfall });
    } else if (clean.length > 0) {
      clean[0] = { ...clean[0], amount: roundMoney2(clean[0].amount + shortfall) };
    }
  }
  return clean;
};
export const appendPaymentHistory = (
  record: PaymentRecord,
  prevPaid: number,
  delta: number,
  date: string,
  collectionId?: string
): PaymentHistoryEntry[] => {
  const fallbackRaw = String((record as any)?.paidDate || (record as any)?.dueDate || (record as any)?.createdAt || date || '');
  const fallback = normalizeDateToISO(fallbackRaw) || fallbackRaw.substring(0, 10);
  // Reconcile what was collected BEFORE this delta to prevPaid first:
  // a legacy partial without paidDate seeds on due/created date, and
  // a stale over-long history (unrecorded refund) is trimmed — the
  // delta then lands on a history that sums to prevPaid + delta.
  // Review23 round6: non-finite prevPaid/delta minted Infinity
  // history entries that poisoned gains.
  prevPaid = moneyNum(prevPaid);
  delta = moneyNum(delta);
  const history = reconcilePaymentHistoryEntries((record as any)?.paymentHistory, prevPaid, fallback);
  // Team7 2026-12-21: a dateless delta vanished from history, so
  // gains under-counted the collection. Seed it on the fallback date.
  if (delta > 0) {
    const seed = (date && (normalizeDateToISO(date) || date.substring(0, 10))) || fallback;
    if (seed) history.push({
      date: seed, amount: roundMoney2(delta),
      ...(collectionId ? { collectionId } : {}),
    });
    else return reconcilePaymentHistoryEntries(history, Math.max(0, roundMoney2(prevPaid + delta)), fallback);
  }
  if (delta < 0) return reconcilePaymentHistoryEntries(history, Math.max(0, roundMoney2(prevPaid + delta)), fallback);
  return history;
};

export const calculateTodaysIncome = (transactions: FinanceTransaction[], accounts?: FinanceAccount[]) => {
  const now = new Date();
  const cairoNow = new Date(now.toLocaleString('en-US', { timeZone: 'Africa/Cairo' }));
  const todayPrefix = `${cairoNow.getFullYear()}-${String(cairoNow.getMonth() + 1).padStart(2, '0')}-${String(cairoNow.getDate()).padStart(2, '0')}`;

  let todayIncome = 0;
  // R30: duplicate transaction rows (same padded id, sync echo)
  // double-counted today's income — the balance dedupes by id,
  // this headline did not.
  const seenTxIds = new Set<string>();
  for (const tx of dedupeInvestmentPeriodTransactions(transactions)) { // R20-finance3
    if (tx && !isDeletedFinanceRecord(tx) && String(tx.id ?? '').trim()) {
      const txId = String(tx.id).trim();
      if (seenTxIds.has(txId)) continue;
      seenTxIds.add(txId);
    }
    // R20P2-9: an orphan transaction (no account, or an account that
    // no longer exists) is ghost income — it appears in no balance,
    // so it must not inflate the headline either.
    if (!tx.accountId) continue;
    if (!isKnownAccountTransaction(tx, accounts)) continue;
    // #4: with accounts known, only EGP income counts toward the EGP
    // headline — a USD account's income is not pounds.
    if (accounts && transactionCurrency(tx, accounts) !== 'EGP') continue;
    // Team14: a zoned ISO date (2026-12-20T23:30:00Z = 21 Dec Cairo)
    // must bucket on its Cairo calendar day, not its UTC prefix.
    if (!isDeletedFinanceRecord(tx) && tx.date && normalizeDateToISO(String(tx.date)) === todayPrefix) {
      if (normToken(tx.type) === 'income' || normToken(tx.type) === 'investment_return') {
        // FIX165 (team04 P3): string amounts must add, never concatenate.
        const amt = parseFinanceTransactionAmount(tx.amount);
        todayIncome += Number.isFinite(amt) ? amt : 0;
      }
    }
  }

  return Math.round(todayIncome * 100) / 100;
};

/**
 * Fix #1: Determines whether an existing pending payment record belongs to the exact cycle being settled
 * (by overlapping non-virtual lessonIds or lessonDates), preventing unrelated cycles in the same group from being settled.
 */
export const shouldSettlePendingCycleRecord = (
  record: PaymentRecord,
  paidCycle: { studentId: string; groupId?: string; lessonIds?: string[]; lessonDates?: string[] }
): boolean => {
  // R30: padded student/lesson ids never settled the pending
  // record (debt stayed after payment); a deleted record settled.
  if (!record || isDeletedFinanceRecord(record)) return false;
  if (String(record.studentId ?? '').trim() !== String(paidCycle.studentId ?? '').trim()
    || !String(record.studentId ?? '').trim()) return false;
  const st = normToken(record.status); // round15: capitalised Pending never settled
  if (st !== 'not_yet' && st !== 'pending' && st !== 'unpaid') return false;

  const targetIds = new Set(
    (Array.isArray(paidCycle.lessonIds) ? paidCycle.lessonIds : [])
      .map(id => String(id ?? '').trim())
      .filter(id => id && !id.startsWith('virtual_'))
  );
  if (targetIds.size === 0) return false;

  const recordRealIds = [
    ...((Array.isArray(record.lessonIds) ? record.lessonIds : [])
      .map(id => String(id ?? '').trim())
      .filter(id => id && !id.startsWith('virtual_'))),
    ...(String(record.lessonId ?? '').trim()
      && !String(record.lessonId).trim().startsWith('virtual_')
      ? [String(record.lessonId).trim()] : [])
  ];
  if (recordRealIds.length === 0) return false;

  return recordRealIds.every(id => targetIds.has(id));
};

/**
 * F16 (fourth-pass 2026-12-07): remainder of an installment plan after
 * `paidCount` installments — original − down payment − paid × installment.
 * Used when the money terms of a plan are edited, so the stored
 * remainingAmount can never go stale. Pure.
 */
export const recomputeInstallmentRemainingAmount = (
  originalAmount: number,
  downPayment: number,
  paidInstallments: number,
  installmentAmount: number
): number => {
  // Team7 2026-12-21: negative down-payment/paid-count/installment
  // inflated the remainder above the original amount.
  const original = Math.max(0, moneyNum(originalAmount));
  const down = Math.min(original, Math.max(0, moneyNum(downPayment)));
  const paidCount = Math.max(0, countNum(paidInstallments));
  const per = Math.max(0, moneyNum(installmentAmount));
  return Math.max(0, Math.round((original - down - paidCount * per) * 100) / 100);
};

/**
 * The remainder every installment surface must read: the stored
 * remainingAmount when recorded (clamped/rounded — a stored negative
 * or sub-cent remainder kept a settled plan 'active' and payable for
 * 0), otherwise recomputed WITH the down payment. The inline
 * fallbacks in FinanceInstallments/Dashboard/View omitted the down
 * payment, so a legacy plan with no remainingAmount billed the down
 * payment a second time. Pure.
 */
export const resolveInstallmentRemainingAmount = (
  inst: Pick<FinanceInstallment, 'remainingAmount' | 'originalAmount' | 'downPayment' | 'paidInstallments' | 'installmentAmount'>
): number => {
  if (inst && inst.remainingAmount !== undefined && inst.remainingAmount !== null
    && (typeof inst.remainingAmount === 'number' || typeof inst.remainingAmount === 'string')) {
    const stored = Math.max(0, Math.round(moneyNum(inst.remainingAmount) * 100) / 100);
    // B1 2026-12-21: a stale/synced stored remainder above the plan
    // total (original - down) billed money that never existed.
    const original = Math.max(0, moneyNum(inst.originalAmount));
    if (original > 0) {
      const cap = Math.max(0, Math.round((original - Math.min(original, Math.max(0, moneyNum(inst.downPayment)))) * 100) / 100);
      return Math.min(stored, cap);
    }
    return stored;
  }
  return recomputeInstallmentRemainingAmount(
    inst?.originalAmount, inst?.downPayment, inst?.paidInstallments, inst?.installmentAmount
  );
};

/**
 * F16 (fourth-pass 2026-12-07): what one installment payment books. The
 * last installment settles the exact remainder — never more (2 × 600 on a
 * 1000 plan overpaid 200) and never less (3 × 333.33 left 0.01 stranded on
 * a completed plan). A mid-plan payment never exceeds the remainder
 * either. Pure.
 */
/** Review16 #1: deterministic identity of one generated investment
 * contribution/return period — same on every device, so the generated
 * transaction id and dedupe key collide instead of doubling. Pure. */
export const investmentPeriodKeyFor = (
  accountId: string,
  kind: 'contribution' | 'return',
  dateStr: string
  // Review23 round3: the same period day in variant format
  // ("21.12.2026" vs "2026-12-21") minted two different keys, so
  // dedupe missed and the period generated twice.
): string => `${accountId}:${kind}:${normalizeDateToISO(String(dateStr || '')) || String(dateStr || '').substring(0, 10)}`;

/** Review16 #1: the already-generated tx for a period, if any. Legacy
 * records carry no key, so fall back to account+type+note+date. Pure. */
export const findInvestmentPeriodTx = (
  transactions: FinanceTransaction[],
  accountId: string,
  kind: 'contribution' | 'return',
  dateStr: string
): FinanceTransaction | undefined => {
  const key = investmentPeriodKeyFor(accountId, kind, dateStr);
  const day = normalizeDateToISO(String(dateStr || '')) || String(dateStr || '').substring(0, 10);
  return (transactions || []).find(tx => tx && !isDeletedFinanceRecord(tx) && tx.accountId === accountId && (
    tx.investmentPeriodKey === key ||
    (!tx.investmentPeriodKey && normalizeDateToISO(String(tx.date || '')) === day && (
      kind === 'return'
        ? normToken(tx.type) === 'investment_return'
        : normToken(tx.type) === 'adjustment' && tx.note === 'Recurring Contribution'
    ))
  ));
};

/** Review16 #27: newest first by transaction date (createdAt breaks
 * same-day ties). Pure — returns a copy, never mutates state. */
export const sortTransactionsByDateDesc = <T extends { date?: string; createdAt?: string }>(
  transactions: T[]
): T[] => [...(transactions || [])].sort((a, b) => {
  // Review23 round3: variant/zoned dates sorted by raw prefix — a
  // December variant row sank below November ISO rows.
  const dayOf = (t?: { date?: string }) =>
    normalizeDateToISO(String(t?.date || '')) || String(t?.date || '').substring(0, 10);
  const byDate = dayOf(b).localeCompare(dayOf(a));
  if (byDate !== 0) return byDate;
  return String(b?.createdAt || '').localeCompare(String(a?.createdAt || ''));
});

/** Review16 #4: status after editing an installment's count/terms.
 * count == paid completes the plan (pay button was dead yet status
 * stayed active forever); count > paid (re)activates it. count < paid
 * is rejected by the modal before save. Pure. */
export const resolveInstallmentStatusAfterEdit = (
  paidInstallments: number,
  totalInstallments: number,
  remainingAmount: number
): 'active' | 'completed' => {
  // Team7 2026-12-21: remaining debt is never 'completed' — count
  // edited to 0 (or below paid) hid a live remainder with no pay
  // button, contradicting installmentStatusForRemaining.
  if (moneyNum(remainingAmount) > 0) return 'active';
  return countNum(totalInstallments) <= countNum(paidInstallments)
    ? 'completed'
    : 'active';
};

/** Review16 #26: a transaction save is valid only with a real calendar
 * date and LIVE account(s) — editing a tx whose account was deleted
 * (or clearing the date) used to save silently. Pure. */
export const isValidFinanceTransactionInput = (
  input: { type: string; accountId?: string; toAccountId?: string; date?: string },
  liveAccountIds: string[]
): boolean => {
  const date = String(input?.date || '').trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m) return false;
  const parsed = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (parsed.getFullYear() !== Number(m[1]) || parsed.getMonth() !== Number(m[2]) - 1 || parsed.getDate() !== Number(m[3])) return false;
  const live = new Set(liveAccountIds || []);
  if (!input.accountId || !live.has(input.accountId)) return false;
  // Review23 round13: the shared guard let a self-transfer through
  // (only the modal blocked it separately).
  if (normToken(input.type) === 'transfer' && (!input.toAccountId || !live.has(input.toAccountId)
    || input.toAccountId === input.accountId)) return false;
  return true;
};

export const installmentBookAmount = (
  installmentAmount: number,
  remainingAmount: number,
  isLast: boolean
): number => {
  const rem = Math.max(0, moneyNum(remainingAmount));
  const per = Math.max(0, moneyNum(installmentAmount));
  // Team14: a legacy plan with installmentAmount 0/negative and debt
  // left booked 0 per tap while paidInstallments kept rising and the
  // remainder never moved — settle the remainder instead.
  if (per <= 0) return Math.round(rem * 100) / 100;
  return Math.round((isLast ? rem : Math.min(per, rem)) * 100) / 100;
};

/**
 * Fix #2: Computes total students needing payment and total amount due without double-counting records
 * already represented in dueCycles and using amountDue/amountPaid so NaN never occurs.
 * F18: live open statuses for the standalone list ('not_paid' is legacy-only).
 */
// Review21: legacy 'unpaid' is open debt too (AppContext and
// shouldSettlePendingCycleRecord already treat it as open) — a
// standalone unpaid record was invisible in the banner total.
const OPEN_BANNER_STATUSES = new Set(['not_paid', 'unpaid', 'partial', 'due', 'overdue', 'pending', 'not_yet']);

export interface StudentDueCycleShare<T = { id: string; studentId?: string; existingPaymentRecordId?: string; amountDue?: number; lessonIds?: string[] }> {
  cycle: T;
  /** Fresh-lesson share of the cycle amount (P2-18 prorate). */
  amountDue: number;
  studentId?: string;
}
export interface StudentDueStandaloneShare {
  payment: PaymentRecord;
  /** Fresh-lesson share of the record's net remainder (P2-18). */
  amountDue: number;
}

/**
 * Sandbox 2026-12-22: ONE due computation for every surface. The
 * Finance overview totalled due cycles PLUS standalone open records
 * (this function), while the student-payments page totalled and
 * listed due cycles only — the overview showed 100 EGP due and the
 * student page showed no package due for the same student. Both
 * surfaces now consume these shares: the overview sums them, the
 * student page lists the standalone records as due rows at exactly
 * their share and sums the same shares.
 */
export const computeStudentDueShares = <T extends { id: string; studentId?: string; existingPaymentRecordId?: string; amountDue?: number; lessonIds?: string[] }>(
  dueCycles: T[],
  payments: PaymentRecord[],
  // Live Team A 2026-12-22: when the roster is known (even empty —
  // cleanup deleted the last student), a due whose student is gone
  // (purged/archived/deleted) is not debt. Standalone shares never
  // checked this, so open records resurrected as 100 due / 350 total
  // after cleanup. Undefined = roster unknown, legacy behaviour.
  students?: { id?: string }[]
): { cycleShares: StudentDueCycleShare<T>[]; standaloneShares: StudentDueStandaloneShare[] } => {
  const liveStudentIds = Array.isArray(students)
    ? new Set(students.filter(st => st && !isDeletedFinanceRecord(st))
      .map(st => String(st.id || '').trim()).filter(Boolean))
    : null;
  // Review23 round8: duplicate rows (same id, sync echo) counted
  // twice in the banner when they carried no lesson ids to prorate
  // by — gains (round5), the ledger (round6) and unpaid singles
  // already dedupe by id; the banner did not. First live row wins.
  const seenBannerCycleIds = new Set<string>();
  const safeCycles = (Array.isArray(dueCycles) ? dueCycles : []).filter(cycle => {
    if (!cycle?.id) return Boolean(cycle);
    if (seenBannerCycleIds.has(cycle.id)) return false;
    seenBannerCycleIds.add(cycle.id);
    return true;
  });
  const seenBannerPaymentIds = new Set<string>();
  const safePayments = (Array.isArray(payments) ? payments : []).filter(p => {
    if (!p || isDeletedFinanceRecord(p) || !p.id) return true;
    if (seenBannerPaymentIds.has(p.id)) return false;
    seenBannerPaymentIds.add(p.id);
    return true;
  });

  const coveredRecordIds = new Set<string>();
  for (const cycle of safeCycles) {
    if (cycle.id) coveredRecordIds.add(cycle.id);
    if (cycle.existingPaymentRecordId) coveredRecordIds.add(cycle.existingPaymentRecordId);
  }

  // Tenth review P1-4: lesson-coverage checks, mirroring
  // calculateDuePaymentCycles. A pending record whose lessons are
  // already covered by a due cycle, a paid/exempted record, or an
  // already-counted standalone record is a duplicate billing of the
  // same lessons — counting it double-counts the banner total.
  const realIdsOf = (p: PaymentRecord): string[] => [
    ...((p.lessonIds || []).filter(id => typeof id === 'string' && id && !id.startsWith('virtual_'))),
    ...(p.lessonId && !p.lessonId.startsWith('virtual_') ? [p.lessonId] : [])
  ];
  const coveredLessonsByStudent = new Map<string, Set<string>>();
  const coverLessons = (studentId: string | undefined, ids: string[]) => {
    if (!studentId || ids.length === 0) return;
    if (!coveredLessonsByStudent.has(studentId)) coveredLessonsByStudent.set(studentId, new Set());
    ids.forEach(id => coveredLessonsByStudent.get(studentId)!.add(id));
  };
  for (const p of safePayments) {
    if (!p || isDeletedFinanceRecord(p)) continue;
    if (normToken(p.status) === 'paid' || normToken(p.status) === 'exempted' || normToken(p.paymentType) === 'exemption') { // round16
      coverLessons(p.studentId, realIdsOf(p));
    }
  }
  // P2-18 (review 2026-12-15): prorate per-student lesson-ID overlap
  // sequentially — a cycle/record contributes only the share of its
  // amount for lessons not already counted for that student (paid
  // coverage first, then earlier cycles/records). Fully overlapping
  // contributes 0. No real lesson IDs = count in full.
  const proratedShare = (studentId: string | undefined, ids: string[], amount: number): number => {
    const unique = [...new Set(ids)];
    if (unique.length === 0 || !studentId) return amount;
    const covered = coveredLessonsByStudent.get(studentId);
    const fresh = covered ? unique.filter(id => !covered.has(id)) : unique;
    coverLessons(studentId, fresh);
    return Math.round((amount * fresh.length / unique.length) * 100) / 100;
  };
  const studentIdByRecordIdEarly = new Map<string, string>();
  for (const p of safePayments) {
    if (p?.id && p.studentId) studentIdByRecordIdEarly.set(p.id, p.studentId);
  }
  const cycleShares: StudentDueCycleShare<T>[] = [];
  for (const cycle of safeCycles) {
    const sid = cycle.studentId
      || (cycle.existingPaymentRecordId ? studentIdByRecordIdEarly.get(cycle.existingPaymentRecordId) : undefined)
      || studentIdByRecordIdEarly.get(cycle.id);
    if (liveStudentIds && (!sid || !liveStudentIds.has(String(sid).trim()))) continue;
    const share = proratedShare(
      sid,
      (cycle.lessonIds || []).filter(id => id && !id.startsWith('virtual_')),
      Math.max(0, moneyNum(cycle.amountDue))
    );
    cycleShares.push({ cycle, amountDue: share, studentId: sid });
  }

  // B1 2026-12-21: negative/non-finite paid or discount (corrupt or
  // synced rows) must never inflate debt above the gross amountDue.
  const bannerNet = (p: PaymentRecord): number => {
    const legacyRec = p as PaymentRecord & { amount?: number; paidAmount?: number };
    const due = Math.max(0, moneyNum(legacyRec.amountDue ?? legacyRec.amount));
    const paid = Math.max(0, moneyNum(legacyRec.amountPaid ?? legacyRec.paidAmount));
    const discount = Math.max(0, moneyNum(legacyRec.discountAmount));
    return Math.max(0, Math.round((due - paid - discount) * 100) / 100);
  };
  const standalonePendingList = safePayments.filter(p => {
    const st = normToken(p.status); // round16
    // F18 (fourth-pass 2026-12-07): the live open statuses are 'due',
    // 'overdue', 'pending' and 'not_yet' — 'not_paid' is a status nothing
    // writes. A record in one of those states that no due cycle covers
    // was invisible in the banner. ('not_paid' stays listed for legacy
    // rows.) Only records with a positive net remainder count — a 0-due
    // pending record (fee not set) owes nothing and must not inflate the
    // student count.
    if (isDeletedFinanceRecord(p) || !OPEN_BANNER_STATUSES.has(st) || coveredRecordIds.has(p.id)) return false;
    if (liveStudentIds && (!p.studentId || !liveStudentIds.has(String(p.studentId).trim()))) return false;
    if (normToken(p.paymentType) === 'advance_payment' || normToken(p.paymentType) === 'exemption') return false; // round16
    const realIds = realIdsOf(p);
    // Advance-remainder credit for a future cycle is not a debt yet.
    // Sandbox 2026-12-22: the orphan-remainder shape is advanceAmount
    // cash with NO lessons (the same shape FIFO and gains use) — a
    // remainder that later gains lessonDates labels must not flip
    // into overview debt while no due cycle lists it.
    if ((st === 'not_yet' || st === 'pending') && realIds.length === 0
      && (moneyNum((p as any).advanceAmount) > 0
        || ((p.lessonDates || []).length === 0 && moneyNum(p.amountPaid) > 0))) return false;
    const covered = p.studentId ? coveredLessonsByStudent.get(p.studentId) : undefined;
    if (realIds.length > 0 && covered && realIds.every(id => covered.has(id))) return false;
    return bannerNet(p) > 0;
  });

  // Duplicate/partially-overlapping pending records: each contributes
  // only its fresh-lesson share (P2-18); a share rounding to 0 does
  // not count the student either.
  const standaloneShares: StudentDueStandaloneShare[] = [];
  for (const p of standalonePendingList) {
    const computed = bannerNet(p);
    const share = proratedShare(p.studentId, realIdsOf(p), computed);
    if (share <= 0) continue;
    standaloneShares.push({ payment: p, amountDue: share });
  }

  return { cycleShares, standaloneShares };
};

export const calculateStudentDueBannerTotals = (
  dueCycles: { id: string; studentId?: string; existingPaymentRecordId?: string; amountDue?: number; lessonIds?: string[] }[],
  payments: PaymentRecord[],
  students?: { id?: string }[]
): { totalStudentsNeedingPayment: number; totalAmountDueFromStudents: number } => {
  const { cycleShares, standaloneShares } = computeStudentDueShares(dueCycles, payments, students);
  // Review 2026-12-14 (#28): the banner counts STUDENTS, not cycles.
  // One student with two due cycles (or a cycle plus a standalone
  // record) is one student needing payment. A cycle without a
  // studentId resolves through its backing payment record; only a
  // cycle/record with no student identity at all counts on its own.
  // Review19 #37: a cycle contributing 0 (unresolved historical
  // price, fully covered share) is a pricing problem, not a student
  // to collect from — it must not inflate the banner's student count
  // ("1 student to collect — 0 EGP").
  const studentKeys = new Set<string>();
  for (const { cycle, amountDue, studentId } of cycleShares) {
    if (amountDue <= 0) continue;
    studentKeys.add(studentId ? `student:${studentId}` : `cycle:${cycle.id}`);
  }
  for (const { payment: p } of standaloneShares) {
    studentKeys.add(p.studentId ? `student:${p.studentId}` : `payment:${p.id}`);
  }
  const total = cycleShares.reduce((sum, s) => sum + s.amountDue, 0)
    + standaloneShares.reduce((sum, s) => sum + s.amountDue, 0);
  return {
    totalStudentsNeedingPayment: studentKeys.size,
    totalAmountDueFromStudents: Math.round(total * 100) / 100,
  };
};

/**
 * Money unity 2026-12-22 (team 3/12): due-item count + total for the
 * home PaymentAlertsCard and the Finance student-payments badge.
 * Both totalled due cycles only (summarizeDueCyclesForBanner / a raw
 * cycle filter), so a standalone open record — the sandbox invoiced
 * 100, a partial or discounted remainder no due cycle covers — was
 * invisible there while the Finance overview and student page showed
 * it due. Count is due ITEMS (positive cycle shares + standalone
 * records); total is exactly the overview total, from the same
 * shares. A 0 share (unresolved price / fully covered) counts
 * neither, matching the banner's student count.
 */
export const summarizeStudentDueForBanner = (
  dueCycles: { id: string; studentId?: string; existingPaymentRecordId?: string; amountDue?: number; lessonIds?: string[] }[],
  payments: PaymentRecord[],
  students?: { id?: string }[]
): { count: number; total: number } => {
  const { cycleShares, standaloneShares } = computeStudentDueShares(dueCycles, payments, students);
  const count = cycleShares.filter(s => s.amountDue > 0).length + standaloneShares.length;
  const total = cycleShares.reduce((sum, s) => sum + s.amountDue, 0)
    + standaloneShares.reduce((sum, s) => sum + s.amountDue, 0);
  return { count, total: Math.round(total * 100) / 100 };
};

/**
 * Money unity 2026-12-22 (team 3/12): forecast input cycles built
 * from the same due shares — each due cycle at its prorated share
 * (paid coverage / overlap already removed) plus every standalone
 * open record as its own due item at its net share, bucketed by its
 * lesson dates (else its due date). The Finance forecast used to
 * raw-sum due cycles only: standalone dues never appeared as
 * expected income and overlapping cycles double-counted against the
 * overview total. needsPricingReview rides through on the cycle, so
 * the forecast still excludes unknown-price money. Pure/display.
 */
export const buildDueForecastCycles = <T extends { id: string; studentId?: string; existingPaymentRecordId?: string; amountDue?: number; lessonIds?: string[] }>(
  dueCycles: T[],
  payments: PaymentRecord[],
  students?: { id?: string; name?: string }[]
): (T | {
  id: string; studentId: string; studentName: string; groupId: string; groupName: string;
  cycleLength: number; amountDue: number; lessonDates: string[]; completedLessonDates: string[];
  lessonIds: string[]; status: 'due'; existingPaymentRecordId: string;
})[] => {
  const { cycleShares, standaloneShares } = computeStudentDueShares(dueCycles, payments, students);
  // Live Team A: live student name beats the record's stale snapshot.
  const liveNameById = new Map((students || [])
    .filter(st => st && st.id && st.name)
    .map(st => [String(st.id).trim(), st.name as string]));
  return [
    ...cycleShares.map(({ cycle, amountDue }) => ({ ...cycle, amountDue })),
    ...standaloneShares.map(({ payment: rec, amountDue }) => ({
      id: rec.id,
      studentId: rec.studentId || '',
      studentName: liveNameById.get(String(rec.studentId || '').trim()) || rec.studentName || '',
      groupId: rec.groupId || '',
      groupName: rec.groupName || '',
      cycleLength: Math.max(1, moneyNum(rec.bundleSize) || 1),
      amountDue,
      lessonDates: (rec.lessonDates && rec.lessonDates.length > 0)
        ? rec.lessonDates
        : (rec.dueDate ? [rec.dueDate] : []),
      completedLessonDates: rec.lessonDates || [],
      lessonIds: [...new Set([...(rec.lessonIds || []), ...(rec.lessonId ? [rec.lessonId] : [])]
        .filter(id => id && !id.startsWith('virtual_')))],
      status: 'due' as const,
      existingPaymentRecordId: rec.id,
    })),
  ];
};

/**
 * Fix #3: Applies a payment state updater to the full archive list as well as active RAM state,
 * ensuring quick toggles and pending cycle records are never lost on subsequent archive syncs.
 */
export const applyFullPaymentsUpdate = (
  fullPayments: PaymentRecord[],
  updater: (prev: PaymentRecord[]) => PaymentRecord[],
  filterActive: (all: PaymentRecord[]) => PaymentRecord[]
): { nextFull: PaymentRecord[]; nextActive: PaymentRecord[] } => {
  const nextFull = updater(fullPayments);
  const nextActive = filterActive(nextFull);
  return { nextFull, nextActive };
};

/**
 * Task 4: Splits a package payment across `count` lessons so that the per-lesson amounts
 * sum to `amountPaid` exactly (putting any rounding remainder on the last lesson).
 */
export const splitPaymentAcrossLessons = (amountPaid: number, count: number): number[] => {
  const round2 = (v: number) => Math.round(v * 100) / 100;
  // Review23 round3: an Infinity total split into Infinity/NaN
  // shares; a corrupt huge count built a billion-entry array.
  const safeTotal = round2(moneyNum(amountPaid));
  const countRaw = countNum(count);
  if (!Number.isFinite(countRaw) || countRaw <= 1) {
    return [safeTotal];
  }
  const n = Math.min(10000, Math.floor(countRaw));
  const isIntegerTotal = Number.isInteger(safeTotal);
  const baseShare = isIntegerTotal
    ? Math.floor(safeTotal / n)
    : Math.floor((safeTotal * 100) / n) / 100;
  const shares: number[] = [];
  let allocated = 0;
  for (let i = 0; i < n - 1; i++) {
    shares.push(baseShare);
    allocated = round2(allocated + baseShare);
  }
  shares.push(round2(safeTotal - allocated));
  return shares;
};

/**
 * Review19 #10: day/week/month student-payment gains. A PARTIAL
 * payment is money collected — the old paid-only filter showed 0 for
 * an 800-of-1600 payment today and dumped the whole 1600 into the
 * completion day. Any live record that actually collected money
 * (amountPaid > 0, status paid or partial) counts on its paidDate;
 * exemptions/refunds collected nothing and never count, and a
 * 0-paid record contributes 0. Pure.
 */
export const computeStudentPaymentGains = (
  payments: PaymentRecord[],
  todayStr: string = formatLocalDate()
): {
  dailyPayments: PaymentRecord[];
  weeklyPayments: PaymentRecord[];
  monthlyPayments: PaymentRecord[];
  dailyTotal: number;
  weeklyTotal: number;
  monthlyTotal: number;
} => {
  todayStr = normalizeDateToISO(todayStr) || todayStr;
  // Review23 round5: duplicate payment rows (same id, sync overlap)
  // double-counted daily/weekly/monthly gains — every other money
  // surface dedupes by id (deduplicatePaymentsList at ingress, the
  // banner by lesson ids). First row wins, like the lesson dedupe.
  const seenPaymentIds = new Set<string>();
  const collected = (payments || []).filter(p => {
    if (p && p.id) {
      const pid = String(p.id).trim(); // R23R24 padded sync id is same row
      if (seenPaymentIds.has(pid)) return false;
      seenPaymentIds.add(pid);
    }
    return p && !isDeletedFinanceRecord(p)
    // Review21: cash collected on a due/overdue/unpaid record is a
    // partial collection mislabelled by status — it counts like
    // 'partial'. pending/not_yet stay out (future-cycle credit) —
    // EXCEPT the orphan advance-remainder shape (Review23 round7):
    // pending, advanceAmount > 0, no lessons. That record IS cash
    // already received (the sub-lesson remainder of an advance, or
    // the whole excess when no price is recorded yet); excluding it
    // made gains total less than the cash taken that day, while the
    // sibling advance record from the same payment counted. A plain
    // pending debt record (lessons attached / no advanceAmount)
    // still stays out, so no debt duplicate double-counts.
    && (normToken(p.status) === 'paid' || normToken(p.status) === 'partial' || normToken(p.status) === 'due' // round16
      || normToken(p.status) === 'overdue' || normToken(p.status) === 'unpaid'
      || normToken(p.status) === 'not_paid'
      || (normToken(p.status) === 'pending' && moneyNum((p as any).advanceAmount) > 0
        && ![...(p.lessonIds || []), ...(p.lessonId ? [p.lessonId] : [])]
          .some(id => id && !String(id).startsWith('virtual_'))))
    && normToken(p.paymentType) !== 'exemption' && normToken(p.paymentType) !== 'refund' // round16
    // Review23 round4: Infinity amountPaid made daily/weekly/monthly
    // gains Infinity (round3 guarded the banner/balance surfaces).
    && moneyNum(p.amountPaid) > 0;
  });
  const dateOf = (p: PaymentRecord): string =>
    // Review23r2: substring(0,10) before normalize dropped the zone of a
    // zoned ISO paidDate — a Cairo-evening collection bucketed a day early.
    normalizeDateToISO(String(p.paidDate || p.dueDate || '')) || '';
  // R20-finance2: bucket each collection on ITS day when history
  // exists; legacy records keep the single-paidDate behaviour.
  const entriesOf = (p: PaymentRecord): PaymentHistoryEntry[] => {
    // R20P2-2: never trust the raw history sum — reconcile to
    // amountPaid so a drifted history cannot inflate/deflate gains.
    const h = (p as any).paymentHistory;
    const normalized = (Array.isArray(h) ? h : [])
      .filter((e: any) => e && moneyNum(e.amount) > 0 && normalizeDateToISO(String(e.date || '')))
      .map((e: any) => ({
        date: normalizeDateToISO(String(e.date)) as string,
        amount: moneyNum(e.amount),
        ...(typeof e.collectionId === 'string' && e.collectionId.trim()
          ? { collectionId: e.collectionId.trim() } : {}),
      }));
    const reconciled = reconcilePaymentHistoryEntries(normalized, moneyNum(p.amountPaid), dateOf(p));
    return reconciled.length > 0 ? reconciled : [{
      date: dateOf(p), amount: moneyNum(p.amountPaid),
      ...((p as any).collectionId ? { collectionId: String((p as any).collectionId) } : {}),
    }];
  };
  // Sandbox 2026-12-22: the counter read "2 payments" after ONE
  // advance payment, because that single cash receipt is split
  // across records (advance credit + sub-lesson remainder, and any
  // FIFO-settled debt). The list behind the counter is therefore
  // grouped by COLLECTION, not by record: history entries sharing a
  // collectionId are one payment; legacy splits (advance record
  // `pay_adv_…` + remainder `pay_adv_…_rem`, minted before the stamp
  // existed) group by that id pair. Totals below still sum every
  // entry, so grouping changes the count/list only, never the money.
  // A representative row carries the collection's window amount, so
  // the period list sums to the period total.
  const windowList = (pred: (e: PaymentHistoryEntry) => boolean): PaymentRecord[] => {
    const inWindow = collected
      .map(p => ({ p, entries: entriesOf(p).filter(pred) }))
      .filter(x => x.entries.length > 0);
    const windowIds = new Set(inWindow.map(x => String(x.p.id || '').trim()).filter(Boolean));
    const legacyBaseOf = (p: PaymentRecord): string | null => {
      const id = String(p.id || '').trim();
      if (!id) return null;
      const base = id.endsWith('_rem') ? id.slice(0, -4) : id;
      // Only an advance/remainder pair groups — a lone `_rem` record
      // (its advance sibling collected in another window) stays its
      // own payment in this window.
      return windowIds.has(base) && windowIds.has(`${base}_rem`) ? base : null;
    };
    const groups = new Map<string, { record: PaymentRecord; amount: number }>();
    for (const { p, entries } of inWindow) {
      const partitions = new Map<string, number>();
      for (const e of entries) {
        const legacyBase = e.collectionId ? null : legacyBaseOf(p);
        const key = e.collectionId
          ? `collection:${e.collectionId}`
          : legacyBase
            ? `collection:${legacyBase}`
            : `record:${String(p.id || '').trim() || p.studentId || 'unknown'}`;
        partitions.set(key, (partitions.get(key) || 0) + e.amount);
      }
      for (const [key, amount] of partitions) {
        const existing = groups.get(key);
        if (!existing) {
          groups.set(key, { record: p, amount });
        } else {
          existing.amount += amount;
          // The advance record names the collection best in the list.
          if (normToken(existing.record.paymentType) !== 'advance_payment'
            && normToken(p.paymentType) === 'advance_payment') {
            existing.record = p;
          }
        }
      }
    }
    return [...groups.values()].map(({ record, amount }) => ({
      ...record,
      amountPaid: Math.round(amount * 100) / 100,
    }));
  };
  const daily = windowList(e => e.date === todayStr);
  const weekly = windowList(e => {
    const diff = calendarDayDiff(e.date, todayStr);
    return diff !== null && diff <= 0 && diff >= -6;
  });
  const monthly = windowList(e => e.date.startsWith(todayStr.substring(0, 7)));
  const sumWindow = (pred: (e: PaymentHistoryEntry) => boolean): number =>
    Math.round(collected.reduce((sum, p) => sum + entriesOf(p).filter(pred).reduce((s, e) => s + e.amount, 0), 0) * 100) / 100;
  return {
    dailyPayments: daily,
    weeklyPayments: weekly,
    monthlyPayments: monthly,
    dailyTotal: sumWindow(e => e.date === todayStr),
    weeklyTotal: sumWindow(e => { const d = calendarDayDiff(e.date, todayStr); return d !== null && d <= 0 && d >= -6; }),
    monthlyTotal: sumWindow(e => e.date.startsWith(todayStr.substring(0, 7))),
  };
};

