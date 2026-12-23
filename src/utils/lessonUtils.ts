import { Group, GradeLevel, Lesson, LessonReport, PaymentRecord, Student, StudentSessionPerformance } from '../types';
import { formatLocalDate, normalizeDateToISO, parseHumanNumber } from './timeUtils';
import { isDateMatchingGroupRecurrence, lessonCarriesTeacherData, normalizeScheduleRecurrence } from './scheduleUtils';
// Cross-fix P2-1: ONE stale-tombstone predicate + schedule-stamp
// helper, defined in scheduleUtils (the projector's home) so
// generation and projection can never disagree again.
export { isReplaceableStaleAutoLesson, groupScheduleChangedAt, lessonCarriesTeacherData } from './scheduleUtils';

// Round12: a session number / package total recorded as a string
// ("3", legacy import/sync — paymentUtils already reads
// Number(l.sessionNumber), sweep protection Number(total)===1) is
// the same recorded count; typeof-number guards displayed it as
// session 1, duplicated numbers, and rewrote a 1/1 makeup to x/4.
// Booleans/objects are not counts. Returns floored >=1 value or 0.
const recordedCount = (v: unknown): number => {
  if (typeof v !== 'number' && typeof v !== 'string') return 0;
  // R30: Arabic-digit counts ('٤') read as 0 through Number().
  const n = Math.floor(parseHumanNumber(v));
  return Number.isFinite(n) && n >= 1 ? n : 0;
};

// Review23 round14: stored status/type values arrive capitalised or
// padded from sync/import ("Cancelled", " Paid ", "Offline").
// isPendingStatus/stripAbsent already normalise them; the cycle,
// duplicate, effective-paid and report surfaces below compared raw,
// so a cancelled lesson kept its session number, a paid stamp
// re-billed, and an offline lesson never auto-paid.
// R33: Arabic recorded tokens are the same state (مدفوع paid,
// معفي exempted, مكتملة completed, ملغاة cancelled — a مدفوع record
// re-billed and a ملغاة lesson kept owing), and space/hyphen
// spellings equal the underscored canonical (advance payment,
// custom bundle, per-lesson, not yet).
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
const AR_TOKEN33: Record<string, string> = { 'تم_استلام_الكاش': 'paid', 'money_is_in': 'paid', 'transfer_arrived': 'paid', 'geld_überwiesen': 'paid', 'قبضت_الفلوس': 'paid', 'bill_still_open': 'not_paid', 'ما_دفعوش_لسه': 'not_paid', 'payment_overdue': 'not_paid', 'دفعت_عشره_في_الميه': 'partial', 'دفعت_عشرة_في_المية': 'partial', 'ten_percent_paid': 'partial', 'zehn_prozent_bezahlt': 'partial', 'دفعت_حته_صغيره': 'partial', 'دفعت_حتة_صغيرة': 'partial', 'جزء_صغير_اتدفع': 'partial', 'كانت_حاضره_في_الحصه': 'present', 'كانت_حاضرة_في_الحصة': 'present', 'attended_the_session': 'present', 'حضرت_من_أول_الحصه': 'present', 'حضرت_من_اول_الحصه': 'present', 'ما_حضرتش_السيشن': 'absent', 'حصه_ويبكس': 'online', 'حصة_ويبكس': 'online', 'webex_lesson': 'online', 'per_webex': 'online', 'facebook_live_lesson': 'online', 'حصه_في_المدرسه': 'offline', 'حصة_في_المدرسة': 'offline', 'in_der_schule': 'offline', 'at_school_lesson': 'offline', 'الحصه_اتلغت_من_عندي': 'cancelled', 'الحصة_اتلغت_من_عندي': 'cancelled', 'lesson_got_cancelled': 'cancelled', 'stunde_wurde_abgesagt': 'cancelled', 'الدرس_اتكنسل': 'cancelled', 'الحصه_دي_هديه': 'exempted', 'الحصة_دي_هدية': 'exempted', 'بدون_مقابل_مادي': 'exempted', 'ohne_bezahlung': 'exempted', 'دروس_خصوصيه': 'income', 'دروس_خصوصية': 'income', 'private_lessons_income': 'income', 'nachhilfeeinnahmen': 'income', 'مصاريف_سفر': 'expense', 'travel_expenses': 'expense', 'reisekosten': 'expense', 'مصاريف_علاج': 'expense', 'كل_سبعتاشر_يوم': 'every_17_days', 'every_seventeen_days': 'every_17_days', 'alle_siebzehn_tage': 'every_17_days', 'كل_سبعتاشر_شهر': 'every_17_months', 'every_seventeen_months': 'every_17_months', 'alle_siebzehn_monate': 'every_17_months', 'كل_تمنتاشر_يوم': 'every_18_days', 'every_eighteen_days': 'every_18_days', 'alle_achtzehn_tage': 'every_18_days', 'كل_سبعين_يوم': 'every_70_days', 'every_seventy_days': 'every_70_days', 'alle_siebzig_tage': 'every_70_days', /* R57 lessons */ 'money_arrived': 'paid', 'payment_went_through': 'paid', 'تمت_عملية_الدفع': 'paid', 'تمت_عمليه_الدفع': 'paid', 'transfer_completed': 'paid', 'التحويل_تم': 'paid', 'استلمت_كاش': 'paid', 'geld_ist_da': 'paid', 'الفلوس_جت': 'paid', 'payment_still_outstanding': 'not_paid', 'لسه_ما_دفعوش': 'not_paid', 'awaiting_transfer': 'not_paid', 'invoice_unpaid': 'not_paid', 'الفاتورة_غير_مدفوعة': 'not_paid', 'الفاتوره_غير_مدفوعه': 'not_paid', 'no_payment_yet': 'not_paid', 'لسه_مفيش_دفع': 'not_paid', 'paid_a_fifth': 'partial', 'دفعت_الخمس': 'partial', 'twenty_percent_paid': 'partial', 'zwanzig_prozent_bezahlt': 'partial', 'دفعت_حتة_منها': 'partial', 'دفعت_حته_منها': 'partial', 'دفع_جزئي_من_المبلغ': 'partial', 'was_in_the_session': 'present', 'كانت_في_السيشن': 'present', 'حضرت_السيشن': 'present', 'joined_the_session': 'present', 'war_in_der_stunde': 'present', 'دخلت_الحصة': 'present', 'دخلت_الحصه': 'present', 'ما_ظهرتش': 'absent', 'غابت_عن_السيشن': 'absent', 'ما_دخلتش_الحصة': 'absent', 'ما_دخلتش_الحصه': 'absent', 'signal_lesson': 'online', 'حصة_سيجنال': 'online', 'حصه_سيجنال': 'online', 'per_signal': 'online', 'حصة_سكايب': 'online', 'حصه_سكايب': 'online', 'per_skype': 'online', 'حصة_أونلاين_على_زووم': 'online', 'حصه_أونلاين_علي_زووم': 'online', 'حصه_اونلاين_علي_زووم': 'online', 'حصة_في_السنتر': 'offline', 'حصه_في_السنتر': 'offline', 'vor_ort_stunde': 'offline', 'حضوري_في_السنتر': 'offline', 'im_zentrum': 'offline', 'حصة_في_المركز': 'offline', 'حصه_في_المركز': 'offline', 'الدرس_اتلغى_النهاردة': 'cancelled', 'الدرس_اتلغي_النهارده': 'cancelled', 'session_was_cancelled': 'cancelled', 'اتكنسلت_الحصة': 'cancelled', 'اتكنسلت_الحصه': 'cancelled', 'unterricht_fällt_aus': 'cancelled', 'no_charge_for_this_lesson': 'exempted', 'الحصة_دي_من_غير_حساب': 'exempted', 'الحصه_دي_من_غير_حساب': 'exempted', 'without_payment': 'exempted', 'بدون_دفع': 'exempted', 'gratis_stunde': 'exempted', 'كل_أربعتاشر_يوم': 'every_14_days', 'كل_اربعتاشر_يوم': 'every_14_days', 'every_fourteen_days': 'every_14_days', 'alle_vierzehn_tage': 'every_14_days', 'كل_أربعتاشر_شهر': 'every_14_months', 'كل_اربعتاشر_شهر': 'every_14_months', 'every_fourteen_months': 'every_14_months', 'alle_vierzehn_monate': 'every_14_months', 'كل_ستاشر_يوم': 'every_16_days', 'every_sixteen_days': 'every_16_days', 'alle_sechzehn_tage': 'every_16_days', 'كل_ستين_يوم': 'every_60_days', 'every_sixty_days': 'every_60_days', 'alle_sechzig_tage': 'every_60_days', 'بيع_مذكرات': 'income', 'notes_sales': 'income', 'skriptverkauf': 'income', 'side_income': 'income', 'دخل_جانبي': 'income', 'صيانة_لابتوب': 'expense', 'صيانه_لابتوب': 'expense', 'laptop_repair': 'expense', 'laptopreparatur': 'expense', 'مصاريف_أكل': 'expense', 'مصاريف_اكل': 'expense', /* R56 lessons */ 'amount_received_in_full': 'paid', 'تم_استلام_المبلغ_كاملا': 'paid', 'received_the_money': 'paid', 'وصلني_المبلغ': 'paid', 'payment_confirmed': 'paid', 'تم_تأكيد_الدفع': 'paid', 'zahlung_bestätigt': 'paid', 'payment_not_yet_received': 'not_paid', 'لسه_الفلوس_ما_وصلتش': 'not_paid', 'still_waiting_for_payment': 'not_paid', 'مستني_الدفع': 'not_paid', 'amount_still_pending': 'not_paid', 'المبلغ_لسه_معلق': 'not_paid', 'paid_a_third': 'partial', 'دفعت_التلت': 'partial', 'paid_one_third': 'partial', 'fifty_percent_paid': 'partial', 'fünfzig_prozent_bezahlt': 'partial', 'دفعت_شوية_منها': 'partial', 'دفعت_شويه_منها': 'partial', 'paid_a_little_of_it': 'partial', 'showed_up_for_class': 'present', 'حضرت_الحصة_كلها': 'present', 'حضرت_الحصه_كلها': 'present', 'كانت_موجودة_في_الحصة': 'present', 'كانت_موجوده_في_الحصه': 'present', 'attended_fully': 'present', 'غابت_عن_الحصة': 'absent', 'غابت_عن_الحصه': 'absent', 'war_abwesend': 'absent', 'ما_جتش_الحصة': 'absent', 'ما_جتش_الحصه': 'absent', 'skipped_the_lesson': 'absent', 'telegram_lesson': 'online', 'حصة_تيليجرام': 'online', 'حصه_تيليجرام': 'online', 'per_telegram': 'online', 'teams_lesson': 'online', 'حصة_تيمز': 'online', 'حصه_تيمز': 'online', 'google_meet_lesson': 'online', 'حصة_وجها_لوجه': 'offline', 'حصه_وجها_لوجه': 'offline', 'vor_ort_unterricht': 'offline', 'lesson_dropped': 'cancelled', 'اتلغت_حصة_النهاردة': 'cancelled', 'اتلغت_حصه_النهارده': 'cancelled', 'unterricht_abgesagt': 'cancelled', 'الحصة_اتكنسلت': 'cancelled', 'الحصه_اتكنسلت': 'cancelled', 'من_غير_مقابل': 'exempted', 'بدون_رسوم': 'exempted', 'مجانا_بالكامل': 'exempted', 'كل_تلاتاشر_يوم': 'every_13_days', 'every_thirteen_days': 'every_13_days', 'alle_dreizehn_tage': 'every_13_days', 'كل_تلاتاشر_شهر': 'every_13_months', 'every_thirteen_months': 'every_13_months', 'alle_dreizehn_monate': 'every_13_months', 'كل_خمستاشر_يوم': 'every_15_days', 'every_fifteen_days': 'every_15_days', 'alle_fünfzehn_tage': 'every_15_days', 'كل_خمسين_يوم': 'every_50_days', 'every_fifty_days': 'every_50_days', 'alle_fünfzig_tage': 'every_50_days', 'extra_income': 'income', 'بيع_كتب': 'income', 'book_sales': 'income', 'buchverkauf': 'income', 'household_expenses': 'expense', 'haushaltskosten': 'expense', 'تصليح_موبايل': 'expense', 'phone_repair': 'expense', 'handyreparatur': 'expense', /* R55 lessons */ 'zahlung_erledigt': 'paid', 'دفعته_خلاص': 'paid', 'paid_successfully': 'paid', 'erfolgreich_bezahlt': 'paid', 'betrag_eingezahlt': 'paid', 'cash_deposited': 'paid', 'أودعت_المبلغ': 'paid', 'اودعت_المبلغ': 'paid', 'balance_still_due': 'not_paid', 'عليها_مبلغ_لسه': 'not_paid', 'outstanding_balance': 'not_paid', 'لسه_ما_خلصش_الحساب': 'not_paid', 'rechnung_noch_offen': 'not_paid', 'المديونيه_لسه_قائمه': 'not_paid', 'المديونية_لسه_قائمة': 'not_paid', 'paid_two_thirds': 'partial', 'zwei_drittel_bezahlt': 'partial', 'دفعت_الربع': 'partial', 'quarter_paid': 'partial', 'ein_viertel_bezahlt': 'partial', 'دفعت_معظمها': 'partial', 'most_of_it_paid': 'partial', 'entered_the_lesson': 'present', 'war_im_unterricht': 'present', 'حضرت_الدرس': 'present', 'attended_the_class': 'present', 'am_unterricht_teilgenommen': 'present', 'nicht_teilgenommen': 'absent', 'ما_حضرتش_الدرس': 'absent', 'missed_the_lesson': 'absent', 'stunde_verpasst': 'absent', 'whatsapp_call_lesson': 'online', 'discord_lesson': 'online', 'حصه_ديسكورد': 'online', 'حصة_ديسكورد': 'online', 'meet_unterricht': 'online', 'حصه_واتساب': 'online', 'حصة_واتساب': 'online', 'per_whatsapp': 'online', 'الحصه_مش_هتتعمل': 'cancelled', 'الحصة_مش_هتتعمل': 'cancelled', 'lesson_will_not_take_place': 'cancelled', 'stunde_entfällt': 'cancelled', 'الدرس_مش_هيتعمل': 'cancelled', 'no_lesson_this_week': 'cancelled', 'مفيش_درس_الأسبوع_ده': 'cancelled', 'أول_حصه_مجانا': 'exempted', 'أول_حصة_مجانا': 'exempted', 'first_lesson_free': 'exempted', 'erste_stunde_gratis': 'exempted', 'حصه_تعارف_مجانيه': 'exempted', 'حصة_تعارف_مجانية': 'exempted', 'intro_lesson_free': 'exempted', 'كل_حداشر_يوم': 'every_11_days', 'every_eleven_days': 'every_11_days', 'alle_elf_tage': 'every_11_days', 'كل_حداشر_شهر': 'every_11_months', 'every_eleven_months': 'every_11_months', 'alle_elf_monate': 'every_11_months', 'كل_اتناشر_شهر': 'every_12_months', 'every_twelve_months': 'every_12_months', 'alle_zwölf_monate': 'every_12_months', 'كل_أربعين_يوم': 'every_40_days', 'كل_اربعين_يوم': 'every_40_days', 'every_forty_days': 'every_40_days', 'alle_vierzig_tage': 'every_40_days', 'هديه_ماليه': 'income', 'هدية_مالية': 'income', 'cash_gift': 'income', 'geldgeschenk': 'income', 'مكافأه_ماليه': 'income', 'مكافأة_مالية': 'income', 'اشتراك_جيم': 'expense', 'gym_membership': 'expense', 'مصاريف_عربيه': 'expense', 'مصاريف_عربية': 'expense', 'car_expenses': 'expense', 'autokosten': 'expense', /* R54 lessons */
  'مدفوع': 'paid', 'مدفوعة': 'paid', 'تم_الدفع': 'paid',
  'غير_مدفوع': 'not_paid', 'معفي': 'exempted', 'معفى': 'exempted', 'معفية': 'exempted',
  'إعفاء': 'exemption', 'اعفاء': 'exemption', 'مقدم': 'advance_payment', 'دفع_مقدم': 'advance_payment',
  'جزئي': 'partial', 'جزئيا': 'partial', 'معلق': 'pending', 'قيد_الانتظار': 'pending',
  'لم_يحن_بعد': 'not_yet', 'ليس_بعد': 'not_yet',
  'مكتملة': 'completed', 'مكتمل': 'completed', 'تمت': 'completed',
  'ملغاة': 'cancelled', 'ملغية': 'cancelled', 'ملغي': 'cancelled',
  'مجدولة': 'scheduled', 'مجدول': 'scheduled', 'قيد_التنفيذ': 'in_progress',
  'حاضر': 'present', 'حاضرة': 'present', 'غائب': 'absent', 'غائبة': 'absent',
  'متأخر': 'late', 'متأخرة': 'late', 'مؤرشف': 'archived', 'محذوف': 'deleted',
  'نشط': 'active', 'نشطة': 'active',
  // R36: حضوري offline never auto-paid; حضور/غياب attendance.
  'أونلاين': 'online', 'اونلاين': 'online', 'حضوري': 'offline',
  'حضور': 'present', 'غياب': 'absent', 'أسبوعي': 'weekly',
  'شهري': 'monthly', 'باقة': 'package', 'بالحصة': 'per_lesson', 'مدفوعه': 'paid', 'المدفوع': 'paid', 'paid_off': 'paid', 'معفاه': 'exempted', 'المعفي': 'exempted', 'waived': 'exempted', 'unpaid': 'not_paid', 'غير_مدفوعة': 'not_paid', 'غير_مدفوعه': 'not_paid', 'لم_يدفع': 'not_paid', 'جزئياً': 'partial', 'جزئيه': 'partial', 'ملغاه': 'cancelled', 'الملغاة': 'cancelled', 'اتلغت': 'cancelled', 'مكتمله': 'completed', 'انتهت': 'completed', 'منتهية': 'completed', 'خلصت': 'completed', 'finished': 'completed', 'غايب': 'absent', 'غايبة': 'absent', 'الغائب': 'absent', 'متاخر': 'late', 'متاخرة': 'late', 'حاضره': 'present', 'حضوريه': 'offline', 'وجها_لوجه': 'offline', 'in_person': 'offline', 'onsite': 'offline', 'face_to_face': 'offline', 'حضور_شخصي': 'offline', 'عن_بعد': 'online', 'remote': 'online', 'virtual': 'online', 'نعم': 'yes', 'لا': 'no', 'ايوه': 'yes', 'أيوه': 'yes', 'مجدوله': 'scheduled', 'جاريه': 'in_progress', 'نشطه': 'active', 'مؤرشفه': 'archived', 'محذوفه': 'deleted', 'جارية': 'in_progress', 'مسددة': 'paid', 'مسدد': 'paid', 'مسدده': 'paid', 'المسددة': 'paid', 'المسدد': 'paid', 'خالصة': 'paid', 'خالص': 'paid', 'خالصه': 'paid', 'سدد': 'paid', 'تم_السداد': 'paid', settled: 'paid', cleared: 'paid', paid_in_full: 'paid', 'غير_مسددة': 'not_paid', 'غير_مسدد': 'not_paid', 'غير_مسدده': 'not_paid', 'مش_مسدد': 'not_paid', unsettled: 'not_paid', 'مجاناً': 'exempted', 'مجانا': 'exempted', 'مجاني': 'exempted', 'مجانية': 'exempted', 'مجانيه': 'exempted', 'بدون_مقابل': 'exempted', 'بلا_مقابل': 'exempted', free: 'exempted', complimentary: 'exempted', 'معفاة': 'exempted', 'بعذر': 'absent', 'معذور': 'absent', 'معذورة': 'absent', 'معذوره': 'absent', 'غياب_بعذر': 'absent', 'غائب_بعذر': 'absent', 'غائبة_بعذر': 'absent', 'غايب_بعذر': 'absent', 'بدون_عذر': 'absent', 'غير_معذور': 'absent', excused: 'absent', unexcused: 'absent', 'اعتذر': 'absent', 'اعتذار': 'absent', 'مكالمة': 'online', 'مكالمه': 'online', 'فيديو': 'online', 'مكالمة_فيديو': 'online', 'زوم': 'online', zoom: 'online', video: 'online', video_call: 'online', 'حضورية': 'offline', 'جزئية': 'partial', 'مؤرشفة': 'archived', 'محذوفة': 'deleted', 'إلغاء': 'cancelled', 'الغاء': 'cancelled', 'ألغيت': 'cancelled', 'الغيت': 'cancelled', 'منجزة': 'completed', 'منجزه': 'completed', 'أنجزت': 'completed', 'انجزت': 'completed', 'دفعها': 'paid', 'دفعت': 'paid', 'مدفوعاً': 'paid', 'مدفوعا': 'paid', 'سددت': 'paid', 'سددها': 'paid', 'paid_up': 'paid', 'لم_يتم_الدفع': 'not_paid', 'بانتظار_الدفع': 'not_paid', 'مستحق': 'not_paid', 'مستحقة': 'not_paid', 'مستحقه': 'not_paid', 'آجل': 'not_paid', 'اجل': 'not_paid', 'بالآجل': 'not_paid', 'نصف_مدفوع': 'partial', 'مدفوع_جزئياً': 'partial', 'مدفوع_جزئيا': 'partial', 'دفع_جزئي': 'partial', 'half_paid': 'partial', 'partly_paid': 'partial', 'عربون': 'advance_payment', 'دفعة_مقدمة': 'advance_payment', 'دفعه_مقدمه': 'advance_payment', 'مقدماً': 'advance_payment', 'مقدما': 'advance_payment', 'deposit': 'advance_payment', 'حضر': 'present', 'حضرت': 'present', 'موجود': 'present', 'موجودة': 'present', 'موجوده': 'present', 'غاب': 'absent', 'غابت': 'absent', 'لم_يحضر': 'absent', 'لم_تحضر': 'absent', 'غير_حاضر': 'absent', 'مش_حاضر': 'absent', 'ما_حضرش': 'absent', 'محضرش': 'absent', 'no_show': 'absent', 'تأخر': 'late', 'تاخر': 'late', 'تأخرت': 'late', 'وصل_متأخر': 'late', 'حاضر_متأخر': 'late', 'اون_لاين': 'online', 'أون_لاين': 'online', 'إنترنت': 'online', 'انترنت': 'online', 'internet': 'online', 'بالزوم': 'online', 'google_meet': 'online', 'جوجل_ميت': 'online', 'وجهاً_لوجه': 'offline', 'بالحضور': 'offline', 'شخصياً': 'offline', 'شخصيا': 'offline', 'حضور_فعلي': 'offline', 'اكتملت': 'completed', 'اكتمل': 'completed', 'تمت_الحصة': 'completed', 'خلصت_الحصة': 'completed', 'done': 'completed', 'ended': 'completed', 'تم_الإلغاء': 'cancelled', 'تم_الالغاء': 'cancelled', 'ألغيت_الحصة': 'cancelled', 'الغيت_الحصة': 'cancelled', 'اتحذفت': 'deleted', 'انحذفت': 'deleted', 'حذفت': 'deleted', 'أرشفت': 'archived', 'ارشفت': 'archived', 'في_الأرشيف': 'archived', 'قادمة': 'scheduled', 'قادمه': 'scheduled', 'مقررة': 'scheduled', 'مقرره': 'scheduled', 'upcoming': 'scheduled', 'قيد_التحصيل': 'pending', 'بانتظار': 'pending', 'بدأت': 'in_progress', 'بدات': 'in_progress', 'شغالة': 'in_progress', 'شغاله': 'in_progress', 'started': 'in_progress', 'ongoing': 'in_progress', 'كل_حصة': 'per_lesson', 'بالجلسة': 'per_lesson', 'شهرياً': 'monthly', 'شهريا': 'monthly', 'أسبوعياً': 'weekly', 'اسبوعيا': 'weekly', 'سنوياً': 'yearly', 'يومياً': 'daily', 'تم_التحصيل': 'paid', 'محصلة': 'paid', 'محصل': 'paid', 'قبضت': 'paid', 'تم_القبض': 'paid', 'مدفوع_بالكامل': 'paid', 'دفع_بالكامل': 'paid', 'سدد_بالكامل': 'paid', 'تم_استلام_المبلغ': 'paid', 'المدفوعة': 'paid', 'fully_paid': 'paid', 'payment_received': 'paid', 'prepaid': 'paid', 'مدفوع_مقدماً': 'paid', 'مش_دافع': 'not_paid', 'ما_دفعش': 'not_paid', 'مادفعش': 'not_paid', 'لم_يسدد': 'not_paid', 'ما_سددش': 'not_paid', 'مديون': 'not_paid', 'مديونة': 'not_paid', 'عليه_فلوس': 'not_paid', 'مش_مدفوعة': 'not_paid', 'متأخر_في_الدفع': 'not_paid', 'outstanding': 'not_paid', 'overdue': 'not_paid', 'معفيه': 'exempted', 'إعفاء_كامل': 'exempted', 'اعفاء_كامل': 'exempted', 'خصم_كامل': 'exempted', 'free_of_charge': 'exempted', 'no_charge': 'exempted', 'بدون_فلوس': 'exempted', 'من_غير_فلوس': 'exempted', 'على_حسابي': 'exempted', 'دفع_جزء': 'partial', 'جزء_مدفوع': 'partial', 'دفعة_جزئية': 'partial', 'سدد_جزء': 'partial', 'نص_المبلغ': 'partial', 'part_paid': 'partial', 'partially': 'partial', 'دفعة_أولى': 'advance_payment', 'دفعة_اولى': 'advance_payment', 'قسط_مقدم': 'advance_payment', 'مقدم_الحجز': 'advance_payment', 'رصيد_مقدم': 'advance_payment', 'تحت_الحساب': 'advance_payment', 'advance': 'advance_payment', 'دخل_الحصة': 'present', 'دخلت': 'present', 'انضم': 'present', 'انضمت': 'present', 'حضر_الحصة': 'present', 'joined': 'present', 'attended': 'present', 'ماجاش': 'absent', 'ما_جاش': 'absent', 'مجاش': 'absent', 'ما_حضرتش': 'absent', 'تغيب': 'absent', 'تغيبت': 'absent', 'متغيب': 'absent', 'متغيبة': 'absent', 'فاتته_الحصة': 'absent', 'فاتتها_الحصة': 'absent', 'مريض': 'absent', 'مريضة': 'absent', 'عيان': 'absent', 'عيانة': 'absent', 'sick': 'absent', 'جه_متأخر': 'late', 'جت_متأخرة': 'late', 'دخل_متأخر': 'late', 'دخلت_متأخرة': 'late', 'arrived_late': 'late', 'على_الزوم': 'online', 'عن_طريق_الزوم': 'online', 'عبر_الإنترنت': 'online', 'teams': 'online', 'microsoft_teams': 'online', 'تيمز': 'online', 'skype': 'online', 'سكايب': 'online', 'مكالمة_صوتية': 'online', 'هاتفي': 'online', 'في_السنتر': 'offline', 'بالسنتر': 'offline', 'سنتر': 'offline', 'حضور_في_السنتر': 'offline', 'in_centre': 'offline', 'لغيت': 'cancelled', 'لغيتها': 'cancelled', 'ألغيتها': 'cancelled', 'اتكنسلت': 'cancelled', 'كنسلت': 'cancelled', 'ملغيه': 'cancelled', 'الملغية': 'cancelled', 'تم_إلغاؤها': 'cancelled', 'تم_الغاؤها': 'cancelled', 'اتلغت_الحصة': 'cancelled', 'خلصنا': 'completed', 'خلصنا_الحصة': 'completed', 'الحصة_خلصت': 'completed', 'منتهيه': 'completed', 'المنتهية': 'completed', 'taught': 'completed', 'محجوزة': 'scheduled', 'محددة': 'scheduled', 'مخططة': 'scheduled', 'booked': 'scheduled', 'planned': 'scheduled', 'بدأنا': 'in_progress', 'شغالين': 'in_progress', 'في_الحصة': 'in_progress', 'live': 'in_progress', 'جاري': 'in_progress', 'إيرادات': 'income', 'مدخول': 'income', 'مقبوضات': 'income', 'إيداع': 'income', 'ايداع': 'income', 'راتب': 'income', 'مرتب': 'income', 'نفقات': 'expense', 'سحب': 'expense', 'withdrawal': 'expense', 'حوالة': 'transfer', 'تحويل_بنكي': 'transfer', 'ربع_سنوي': 'quarterly', 'نصف_سنوي': 'semiannual', 'half_yearly': 'semiannual', 'كل_أسبوعين': 'biweekly', 'كل_اسبوعين': 'biweekly', 'كل_شهرين': 'every_2_months', 'مرتين_شهريا': 'semimonthly', 'مرتين_في_الشهر': 'semimonthly', 'twice_monthly': 'semimonthly', 'المسدده': 'paid', 'الملغاه': 'cancelled', 'غائبه': 'absent', 'متأخره': 'late', 'مكالمه_فيديو': 'online', 'غائبه_بعذر': 'absent', 'تمت_الحصه': 'completed', 'خلصت_الحصه': 'completed', 'ألغيت_الحصه': 'cancelled', 'الغيت_الحصه': 'cancelled', 'كل_حصه': 'per_lesson', 'بالجلسه': 'per_lesson', 'باقه': 'package', 'محفظه': 'wallet', 'تسويه': 'adjustment', 'أسبوعيا': 'weekly', 'سنويا': 'yearly', 'يوميا': 'daily', 'محصله': 'paid', 'المدفوعه': 'paid', 'مدفوع_مقدما': 'paid', 'مديونه': 'not_paid', 'مش_مدفوعه': 'not_paid', 'علي_حسابي': 'exempted', 'دفعه_جزئيه': 'partial', 'دفعه_أولي': 'advance_payment', 'دفعه_اولي': 'advance_payment', 'دخل_الحصه': 'present', 'حضر_الحصه': 'present', 'متغيبه': 'absent', 'فاتته_الحصه': 'absent', 'فاتتها_الحصه': 'absent', 'مريضه': 'absent', 'عيانه': 'absent', 'جت_متأخره': 'late', 'دخلت_متأخره': 'late', 'علي_الزوم': 'online', 'مكالمه_صوتيه': 'online', 'الملغيه': 'cancelled', 'اتلغت_الحصه': 'cancelled', 'خلصنا_الحصه': 'completed', 'الحصه_خلصت': 'completed', 'المنتهيه': 'completed', 'محجوزه': 'scheduled', 'محدده': 'scheduled', 'مخططه': 'scheduled', 'في_الحصه': 'in_progress', 'حواله': 'transfer', 'بالحصه': 'per_lesson', 'غايبه': 'absent', 'متاخره': 'late', 'bezahlt': 'paid', 'vorausbezahlt': 'paid', 'unbezahlt': 'not_paid', 'nicht_bezahlt': 'not_paid', 'offen': 'not_paid', 'fällig': 'not_paid', 'faellig': 'not_paid', 'befreit': 'exempted', 'kostenlos': 'exempted', 'gratis': 'exempted', 'teilzahlung': 'partial', 'teilweise_bezahlt': 'partial', 'anzahlung': 'advance_payment', 'abgesagt': 'cancelled', 'ausgefallen': 'cancelled', 'stattgefunden': 'completed', 'abgeschlossen': 'completed', 'geplant': 'scheduled', 'anwesend': 'present', 'abwesend': 'absent', 'krank': 'absent', 'entschuldigt': 'absent', 'verspätet': 'late', 'präsenz': 'offline', 'praesenz': 'offline', 'المكتمله': 'completed', 'الحاضر': 'present', 'الحاضره': 'present', 'الغائبه': 'absent', 'المتأخر': 'late', 'المعلق': 'pending', 'المؤرشف': 'archived', 'المحذوف': 'deleted', 'النشط': 'active', 'المجدوله': 'scheduled', 'الجاريه': 'in_progress', 'الجزئي': 'partial', 'مدفوعين': 'paid', 'مسددين': 'paid', 'حاضرين': 'present', 'غائبين': 'absent', 'مكتملين': 'completed', 'ملغيين': 'cancelled', 'معفيين': 'exempted', 'متأخرين': 'late', 'استلمت': 'paid', 'وصلني': 'paid', 'تم_الاستلام': 'paid', 'وصل_المبلغ': 'paid', 'دفع_كامل': 'paid', 'سداد_كامل': 'paid', 'تم_الدفع_بنجاح': 'paid', 'خدت_الفلوس': 'paid', 'لسه_ما_دفعش': 'not_paid', 'لسا_مدفعش': 'not_paid', 'باقي_عليه': 'not_paid', 'عليه_مبلغ': 'not_paid', 'دفع_النص': 'partial', 'دفعت_النص': 'partial', 'دفع_نصف_المبلغ': 'partial', 'مجامله': 'exempted', 'دخل': 'income', 'إيراد': 'income', 'ايراد': 'income', 'أرباح': 'income', 'ارباح': 'income', 'einnahmen': 'income', 'einnahme': 'income', 'مصروف': 'expense', 'مصروفات': 'expense', 'مصاريف': 'expense', 'خساره': 'expense', 'ausgaben': 'expense', 'ausgabe': 'expense', 'تحويل': 'transfer', 'überweisung': 'transfer', 'ueberweisung': 'transfer', 'نقدي': 'cash', 'كاش': 'cash', 'bar': 'cash', 'بنك': 'bank', 'سنوي': 'yearly', 'يومي': 'daily', 'كل_شهر': 'monthly', 'كل_أسبوع': 'weekly', 'كل_اسبوع': 'weekly', 'كل_يوم': 'daily', 'كل_سنه': 'yearly', 'نصف_شهري': 'semimonthly', 'fortnightly': 'biweekly', 'every_two_weeks': 'biweekly', 'täglich': 'daily', 'wöchentlich': 'weekly', 'monatlich': 'monthly', 'jährlich': 'yearly', 'vierteljährlich': 'quarterly', 'halbjährlich': 'semiannual', 'مؤجله': 'scheduled', 'مؤجل': 'scheduled', 'المؤجله': 'scheduled', 'اتأجلت': 'scheduled', 'تأجيل': 'scheduled', postponed: 'scheduled', rescheduled: 'scheduled', deferred: 'scheduled', verschoben: 'scheduled', verlegt: 'scheduled', held: 'completed', conducted: 'completed', delivered: 'completed', gehalten: 'completed', 'durchgeführt': 'completed', paid_in_cash: 'paid', cash_paid: 'paid', received: 'paid', collected: 'paid', settled_up: 'paid', erhalten: 'paid', eingegangen: 'paid', partially_paid: 'partial', comped: 'exempted', in_arrears: 'not_paid', balance_due: 'not_paid', amount_due: 'not_paid', 'überfällig': 'not_paid', ueberfaellig: 'not_paid', ausstehend: 'not_paid', payment_pending: 'pending', tardy: 'late', on_time: 'present', 'pünktlich': 'present', puenktlich: 'present', absentee: 'absent', unentschuldigt: 'absent', fehlend: 'absent', distance_learning: 'online', e_learning: 'online', webinar: 'online', on_campus: 'offline', at_center: 'offline', at_centre: 'offline', classroom: 'offline', 'في_الفصل': 'offline', 'بالمدرسه': 'offline', salary: 'income', bonus: 'income', 'مكافأه': 'income', 'استرداد': 'income', rent: 'expense', 'إيجار': 'expense', 'ايجار': 'expense', 'فواتير': 'expense', 'مواصلات': 'expense', every_month: 'monthly', every_week: 'weekly', every_day: 'daily', every_year: 'yearly', alle_zwei_wochen: 'biweekly', zweimal_monatlich: 'semimonthly', '14_tägig': 'biweekly', 'كل_يومين': 'every_2_days', 'مرتين_في_الأسبوع': 'twice_weekly', 'مرتين_في_الاسبوع': 'twice_weekly', 'مرتين_أسبوعيا': 'twice_weekly', 'مرتين_اسبوعيا': 'twice_weekly', twice_a_week: 'twice_weekly', cancelled_by_student: 'cancelled', cancelled_by_teacher: 'cancelled', cancelled_by_parent: 'cancelled', canceled_by_student: 'cancelled', canceled_by_teacher: 'cancelled', canceled_by_parent: 'cancelled', in_session: 'in_progress', left_early: 'present', 'مشي_بدري': 'present', 'حضر_نص_الحصه': 'present', partial_attendance: 'present', refunded: 'not_paid', void: 'not_paid', voided: 'not_paid', 'تم_الاسترداد': 'not_paid', charged: 'not_paid', invoiced: 'not_paid', billed: 'not_paid', to_be_paid: 'not_paid', yet_to_pay: 'not_paid', pay_later: 'not_paid', 'لسه_هيدفع': 'not_paid', 'هيدفع_بعدين': 'not_paid', waived_fee: 'exempted', fee_waived: 'exempted', on_hold: 'pending', paused: 'pending', frozen: 'pending', 'معلقه': 'pending', 'موقوفه': 'pending', 'مجمده': 'pending', every_2_weeks: 'biweekly', every_other_week: 'biweekly', alle_2_wochen: 'biweekly', every_fortnight: 'biweekly', every_other_month: 'every_2_months', semi_annual: 'semiannual', 'كل_نصف_سنه': 'semiannual', 'كل_ربع_سنه': 'quarterly', jeden_monat: 'monthly', jede_woche: 'weekly', jeden_tag: 'daily', jedes_jahr: 'yearly', '3_times_a_week': 'thrice_weekly', three_times_a_week: 'thrice_weekly', 'ثلاث_مرات_أسبوعيا': 'thrice_weekly', 'ثلاث_مرات_اسبوعيا': 'thrice_weekly', 'كل_٣_أيام': 'every_3_days', 'كل_3_أيام': 'every_3_days', 'كل_٣_ايام': 'every_3_days', 'كل_3_ايام': 'every_3_days', 'كل_ثلاثه_أيام': 'every_3_days', 'كل_ثلاثه_ايام': 'every_3_days', gift: 'income', 'هديه': 'income', commission: 'income', 'عموله': 'income', taxes: 'expense', 'ضرائب': 'expense', insurance: 'expense', 'تأمين': 'expense', subscription: 'expense', 'اشتراك': 'expense', utilities: 'expense', 'مرافق': 'expense', 'كهرباء': 'expense', food: 'expense', 'طعام': 'expense', health: 'expense', 'علاج': 'expense', shopping: 'expense', 'تسوق': 'expense', travel: 'expense', 'سفر': 'expense', fees: 'expense', 'رسوم': 'expense', penalty: 'expense', 'غرامه': 'expense', donation: 'expense', 'تبرع': 'expense', fully_settled: 'paid', all_paid: 'paid', payment_complete: 'paid', payment_completed: 'paid', balance_cleared: 'paid', zero_balance: 'paid', no_balance_due: 'paid', nothing_due: 'paid', 'تمت_التسويه': 'paid', 'اتسددت': 'paid', 'اتسدد': 'paid', 'خلص_اللي_عليه': 'paid', 'خلصت_اللي_عليها': 'paid', 'مفيش_عليه_حاجه': 'paid', 'مفيش_عليها_حاجه': 'paid', overpaid: 'paid', 'دفع_زياده': 'paid', 'دفعت_زياده': 'paid', awaiting_payment: 'not_paid', pending_payment: 'not_paid', due_now: 'not_paid', will_pay: 'not_paid', promised_to_pay: 'not_paid', 'وعد_يدفع': 'not_paid', 'وعدت_تدفع': 'not_paid', 'لسه_عليه': 'not_paid', 'لسه_عليها': 'not_paid', 'متبقي_عليه': 'not_paid', 'متبقي_عليها': 'not_paid', refunded_to_parent: 'not_paid', partly_settled: 'partial', 'دفع_جزء_من_المبلغ': 'partial', 'دفعت_جزء_من_المبلغ': 'partial', 'سدد_نصها': 'partial', 'سددت_نصها': 'partial', partially_refunded: 'partial', scholarship: 'exempted', 'منحه': 'exempted', 'منحه_كامله': 'exempted', on_the_house: 'exempted', 'ضيافه': 'exempted', courtesy: 'exempted', called_off: 'cancelled', no_lesson: 'cancelled', 'مفيش_حصه': 'cancelled', 'ما_فيش_حصه': 'cancelled', lesson_done: 'completed', wrapped_up: 'completed', 'تمت_الحصه_بنجاح': 'completed', to_be_held: 'scheduled', 'لسه_هتتاخد': 'scheduled', 'لسه_هيتاخد': 'scheduled', came_late: 'late', 'وصلت_متأخره': 'late', 'وصلت_متاخره': 'late', excused_absence: 'absent', 'غياب_مبرر': 'absent', 'من_البيت': 'online', in_the_classroom: 'offline', cashback: 'income', groceries: 'expense', transportation: 'expense', medical: 'expense', education: 'expense', clothing: 'expense', entertainment: 'expense', charity: 'expense', loan_repayment: 'expense', 'زكاه': 'expense', 'صدقه': 'expense', 'بقاله': 'expense', 'أدويه': 'expense', 'ادويه': 'expense', 'ملابس': 'expense', 'ترفيه': 'expense', 'قسط': 'expense', 'مصاريف_مدرسه': 'expense', twice_a_month: 'semimonthly', once_a_week: 'weekly', once_a_month: 'monthly', 'مره_في_الأسبوع': 'weekly', 'مره_في_الاسبوع': 'weekly', 'مره_في_الشهر': 'monthly', einmal_pro_woche: 'weekly', einmal_im_monat: 'monthly', zweimal_im_monat: 'semimonthly', every_quarter: 'quarterly', twice_a_year: 'semiannual', 'مرتين_في_السنه': 'semiannual', 'تم_الدفع_بالكامل': 'paid', beglichen: 'paid', ausgeglichen: 'paid', unpaid_balance: 'not_paid', still_owes: 'not_paid', 'لسه_مدفعش': 'not_paid', noch_offen: 'not_paid', paid_half: 'partial', 'دفع_النصف': 'partial', 'fällt_aus': 'cancelled', faellt_aus: 'cancelled', fertig: 'completed', 'الجايه': 'scheduled', bevorstehend: 'scheduled', arrived_on_time: 'present', 'حضر_في_معاده': 'present', via_zoom: 'online', per_zoom: 'online', 'علي_زووم': 'online', vor_ort: 'offline', alle_zwei_monate: 'every_2_months', semi_monthly: 'semimonthly', once_a_year: 'yearly', einmal_pro_jahr: 'yearly', '4_times_a_month': 'four_times_monthly', four_times_a_month: 'four_times_monthly', 'أربع_مرات_في_الشهر': 'four_times_monthly', 'اربع_مرات_في_الشهر': 'four_times_monthly', interest: 'income', 'فوائد': 'income', dividend: 'income', pension: 'income', 'معاش': 'income', mortgage: 'expense', 'بنزين': 'expense', fuel: 'expense', parking: 'expense', 'صيانه': 'expense', maintenance: 'expense', 'حضانه': 'expense', childcare: 'expense', 'فاتوره': 'expense', bill: 'expense', 'كهربا': 'expense', 'مياه': 'expense', 'غاز': 'expense', 'تم_تحويل_المبلغ': 'paid', 'حول_المبلغ': 'paid', 'المبلغ_وصل': 'paid', 'استلمت_المبلغ': 'paid', cash_received: 'paid', money_received: 'paid', transfer_received: 'paid', 'لم_يتم_السداد': 'not_paid', payment_outstanding: 'not_paid', balance_outstanding: 'not_paid', still_to_pay: 'not_paid', offener_betrag: 'not_paid', noch_zu_zahlen: 'not_paid', 'غير_مسدد_بعد': 'not_paid', 'دفع_جزء_وباقي_جزء': 'partial', partial_payment_made: 'partial', paid_part: 'partial', 'معفي_من_الدفع': 'exempted', 'لا_يوجد_مبلغ_مستحق': 'exempted', no_fee: 'exempted', fee_exempt: 'exempted', 'gebührenfrei': 'exempted', 'الحصه_اتلغت': 'cancelled', lesson_cancelled: 'cancelled', session_cancelled: 'cancelled', wurde_abgesagt: 'cancelled', findet_nicht_statt: 'cancelled', lesson_finished: 'completed', session_completed: 'completed', 'انتهت_الحصه': 'completed', 'الحصه_انتهت': 'completed', lesson_scheduled: 'scheduled', 'الحصه_الجايه': 'scheduled', steht_an: 'scheduled', was_present: 'present', 'كان_حاضر': 'present', 'حضرت_الحصه': 'present', 'تأخرت_عن_الحصه': 'late', late_arrival: 'late', 'kam_zu_spät': 'late', 'كان_غائب': 'absent', 'لم_يحضر_الحصه': 'absent', was_absent: 'absent', nicht_erschienen: 'absent', online_via_zoom: 'online', zoom_lesson: 'online', 'حصه_أونلاين': 'online', per_video: 'online', 'über_zoom': 'online', via_meet: 'online', 'حصه_حضوريه': 'offline', in_person_lesson: 'offline', offline_lesson: 'offline', im_klassenzimmer: 'offline', 'في_المدرسه': 'offline', every_other_day: 'every_2_days', alle_zwei_tage: 'every_2_days', every_two_months: 'every_2_months', '3_times_a_month': 'three_times_monthly', three_times_a_month: 'three_times_monthly', every_half_year: 'semiannual', semi_annually: 'semiannual', alle_zwei_jahre: 'every_2_years', 'كل_سنتين': 'every_2_years', once_every_two_years: 'every_2_years', alle_drei_wochen: 'every_3_weeks', dreimal_pro_woche: 'thrice_weekly', every_six_months: 'every_6_months', 'عائد': 'income', rental_income: 'income', salary_payment: 'income', 'مرتب_شهري': 'income', supermarket: 'expense', 'سوبر_ماركت': 'expense', restaurant: 'expense', 'مطعم': 'expense', coffee: 'expense', 'قهوه': 'expense', taxi: 'expense', 'تاكسي': 'expense', pharmacy: 'expense', 'صيدليه': 'expense', doctor: 'expense', 'دكتور': 'expense', hospital: 'expense', 'مستشفي': 'expense', internet_bill: 'expense', 'اشتراك_إنترنت': 'expense', mobile_recharge: 'expense', 'شحن_موبايل': 'expense', books: 'expense', 'كتب': 'expense', printing: 'expense', 'طباعه': 'expense', car_repair: 'expense', 'تصليح_العربيه': 'expense', rent_payment: 'expense', 'دفع_الإيجار': 'expense', 'هدايا': 'expense', gifts: 'expense', 'تم_دفع_المبلغ': 'paid', 'دفع_المبلغ_كامل': 'paid', paid_the_amount: 'paid', payment_done: 'paid', 'تم_تحويل_الفلوس': 'paid', 'وصل_التحويل': 'paid', 'überwiesen': 'paid', zahlung_erhalten: 'paid', 'المبلغ_لم_يصل': 'not_paid', 'لسه_ما_وصلش': 'not_paid', not_received_yet: 'not_paid', zahlung_ausstehend: 'not_paid', rechnung_offen: 'not_paid', 'دفع_جزء_من_الفلوس': 'partial', 'جزء_اتدفع': 'partial', half_payment: 'partial', teilbetrag_bezahlt: 'partial', 'من_غير_ما_يدفع': 'exempted', kostenfrei: 'exempted', 'ohne_gebühr': 'exempted', fee_free: 'exempted', 'تم_إلغاء_الحصه': 'cancelled', lesson_was_cancelled: 'cancelled', 'stunde_fällt_aus': 'cancelled', 'الحصه_تمت': 'completed', lesson_over: 'completed', stunde_beendet: 'completed', 'الحصه_القادمه': 'scheduled', upcoming_lesson: 'scheduled', 'nächste_stunde': 'scheduled', 'حضر_في_الوقت': 'present', was_there: 'present', war_da: 'present', 'جاء_متأخر': 'late', 'verspätet_gekommen': 'late', 'ما_حضرش_الحصه': 'absent', did_not_attend: 'absent', nicht_da: 'absent', fehlte: 'absent', 'عن_طريق_الإنترنت': 'online', via_internet: 'online', online_lesson: 'online', im_online_unterricht: 'online', face_to_face_lesson: 'offline', 'حضور_في_المدرسه': 'offline', every_ten_days: 'every_10_days', alle_zehn_tage: 'every_10_days', 'كل_عشره_أيام': 'every_10_days', 'كل_عشره_ايام': 'every_10_days', 'alle_fünf_wochen': 'every_5_weeks', once_every_three_months: 'every_3_months', 'كل_ثلاثه_شهور': 'every_3_months', four_times_a_week: 'four_times_weekly', 'أربع_مرات_أسبوعيا': 'four_times_weekly', 'اربع_مرات_اسبوعيا': 'four_times_weekly', viermal_pro_woche: 'four_times_weekly', every_eighteen_months: 'every_18_months', alle_sechs_monate: 'every_6_months', freelance_income: 'income', 'دخل_إضافي': 'income', 'بيع': 'income', sales: 'income', bus_fare: 'expense', haircut: 'expense', 'حلاقه': 'expense', gym: 'expense', 'جيم': 'expense', petrol: 'expense', school_fees: 'expense', 'مصاريف_المدرسه': 'expense', water_bill: 'expense', 'فاتوره_المياه': 'expense', electricity: 'expense', 'سدد_المبلغ_بالكامل': 'paid', 'خلص_الحساب': 'paid', 'حسابه_خالص': 'paid', paid_the_full_amount: 'paid', fully_paid_up: 'paid', alles_bezahlt: 'paid', betrag_beglichen: 'paid', 'الفلوس_وصلت': 'paid', 'استلمت_الفلوس': 'paid', 'سدد_اللي_عليه': 'paid', 'دفع_اللي_عليه_كله': 'paid', 'ما_عليهوش_حاجه': 'paid', 'رصيده_صفر': 'paid', 'تمت_المحاسبه': 'paid', 'لسه_عليه_فلوس': 'not_paid', 'لسه_مديون': 'not_paid', 'في_ذمته': 'not_paid', outstanding_amount: 'not_paid', betrag_offen: 'not_paid', 'لم_يسدد_بعد': 'not_paid', 'ما_دفعش_لسه': 'not_paid', 'الفلوس_ما_وصلتش': 'not_paid', 'التحويل_ما_وصلش': 'not_paid', waiting_for_payment: 'not_paid', 'في_انتظار_التحويل': 'not_paid', 'سدد_نصف_المبلغ': 'partial', paid_half_the_amount: 'partial', paid_partly: 'partial', 'جزء_من_المبلغ_اتدفع': 'partial', 'دفع_العربون': 'advance_payment', deposit_paid: 'advance_payment', anzahlung_geleistet: 'advance_payment', 'مجاني_تماما': 'exempted', completely_free: 'exempted', lesson_cancelled_today: 'cancelled', stunde_abgesagt: 'cancelled', 'اتأجلت_الحصه': 'scheduled', 'تأجيل_الحصه': 'scheduled', lesson_postponed: 'scheduled', 'الحصه_اتأجلت_لبكره': 'scheduled', stunde_vorbei: 'completed', 'حصه_مجدوله': 'scheduled', 'معاد_الحصه_الجايه': 'scheduled', lesson_booked: 'scheduled', terminiert: 'scheduled', gebucht: 'scheduled', 'حصه_محجوزه': 'scheduled', present_today: 'present', 'تأخر_عن_الحصه': 'late', 'zu_spät': 'late', 'غاب_عن_الحصه': 'absent', absent_today: 'absent', 'مش_موجود': 'absent', remote_lesson: 'online', virtuell: 'online', 'علي_زوم': 'online', semiannually: 'semiannual', twice_yearly: 'semiannual', annually: 'yearly', 'ثلاث_مرات_شهريا': 'three_times_monthly', 'ثلاث_مرات_في_الشهر': 'three_times_monthly', dreimal_im_monat: 'three_times_monthly', rent_income: 'income', 'إيجار_وارد': 'income', 'ايجار_وارد': 'income', refund_received: 'income', 'هديه_وارده': 'income', transport: 'expense', uber: 'expense', 'أوبر': 'expense', medicine: 'expense', 'دواء': 'expense', 'طبيب': 'expense', clothes: 'expense', shoes: 'expense', 'حذاء': 'expense', 'فاتوره_النت': 'expense', phone_bill: 'expense', 'فاتوره_الموبايل': 'expense', stationery: 'expense', 'أدوات_مكتبيه': 'expense', zakat: 'expense', 'سداد_قرض': 'expense', tuition: 'expense', 'مصروفات_دراسيه': 'expense', 'خلصت_حسابها': 'paid', 'حسابها_خلص': 'paid', 'خلص_حسابه': 'paid', paid_in_full_today: 'paid', rechnung_bezahlt: 'paid', 'تم_إرسال_المبلغ': 'paid', 'وصلني_التحويل': 'paid', 'سددت_حسابها': 'paid', 'لسه_ما_سددش': 'not_paid', 'لسه_ما_سددتش': 'not_paid', 'مبلغ_مستحق': 'not_paid', 'الدفع_لم_يصل': 'not_paid', 'دفع_نص': 'partial', 'سددت_نص': 'partial', paid_a_portion: 'partial', 'الحصه_فاتت': 'completed', 'حاضر_النهارده': 'present', 'حاضره_النهارده': 'present', nicht_anwesend: 'absent', online_class: 'online', 'وجه_لوجه': 'offline', 'أسبوع_وأسبوع_لا': 'biweekly', 'كل_أسبوعين_مره': 'biweekly', zweimal_wöchentlich: 'twice_weekly', '٣_مرات_أسبوعيا': 'thrice_weekly', dreimal_wöchentlich: 'thrice_weekly', 'كل_ست_شهور': 'semiannual', 'راتب_وارد': 'income', gehalt: 'income', 'prämie': 'income', 'فوايد_بنك': 'income', zinsen: 'income', lebensmittel: 'expense', electricity_bill: 'expense', 'فاتوره_الكهربا': 'expense', stromrechnung: 'expense', 'فاتوره_الميه': 'expense', wasserrechnung: 'expense', miete: 'expense', benzin: 'expense', doctor_visit: 'expense', arzt: 'expense', apotheke: 'expense', schulgeld: 'expense', tax: 'expense', 'ضرايب': 'expense', steuer: 'expense', versicherung: 'expense', spende: 'expense', repair: 'expense', 'تصليح': 'expense', reparatur: 'expense', friseur: 'expense', 'حولت_الفلوس': 'paid', 'دفعت_كله': 'paid', 'خلاص_دفعت': 'paid', bezahlt_worden: 'paid', geld_erhalten: 'paid', all_paid_up: 'paid', 'أنهت_الدفع': 'paid', 'انهت_الدفع': 'paid', 'لسه_مديونه': 'not_paid', 'عليها_فلوس': 'not_paid', 'المبلغ_لسه_ما_وصلش': 'not_paid', 'ما_وصلش_الدفع': 'not_paid', 'لسه_عليها_حساب': 'not_paid', 'لم_يتم_الدفع_بعد': 'not_paid', 'دفعت_شويه': 'partial', 'جزء_من_المبلغ': 'partial', paid_some: 'partial', 'كانت_موجوده_النهارده': 'present', anwesend_gewesen: 'present', 'ما_جاتش': 'absent', 'غابت_النهارده': 'absent', 'präsenzunterricht': 'offline', stunde_gehalten: 'completed', 'يوم_ويوم_لا': 'every_2_days', jeden_zweiten_tag: 'every_2_days', every_two_days: 'every_2_days', 'كل_تلات_أيام': 'every_3_days', 'كل_تلات_ايام': 'every_3_days', 'نص_سنوي': 'semiannual', provision: 'income', gewinn: 'income', mieteinnahme: 'income', verkauf: 'income', geschenk: 'income', fahrtkosten: 'expense', 'أكل': 'expense', essen: 'expense', kleidung: 'expense', 'موبايل': 'expense', handy: 'expense', 'bücher': 'expense', abo: 'expense', fitnessstudio: 'expense', 'zahlung_eingegangen': 'paid', 'betrag_erhalten': 'paid', 'paid_completely': 'paid', 'vollständig_bezahlt': 'paid', 'اتحصل_المبلغ': 'paid', 'حولت_المبلغ_كامل': 'paid', 'دفعت_الحساب_كله': 'paid', 'لسه_ما_دفعتش': 'not_paid', 'ما_سددتش': 'not_paid', 'لم_تسدد_بعد': 'not_paid', 'offene_rechnung': 'not_paid', 'owes_money': 'not_paid', 'الدفع_متأخر': 'not_paid', 'لسه_الحساب_مفتوح': 'not_paid', 'دفعت_جزء': 'partial', 'سددت_جزء': 'partial', 'partial_payment': 'partial', 'سداد_جزئي': 'partial', 'دفعت_شويه_من_الحساب': 'partial', 'جات_النهارده': 'present', 'كانت_حاضره': 'present', 'war_anwesend': 'present', 'attended_today': 'present', 'showed_up': 'present', 'غايبه_النهارده': 'absent', 'مش_موجوده_النهارده': 'absent', 'war_nicht_da': 'absent', 'failed_to_attend': 'absent', 'fernunterricht': 'online', 'online_unterricht': 'online', 'في_المركز': 'offline', 'stunde_stattgefunden': 'completed', 'unterricht_gehalten': 'completed', 'lesson_held': 'completed', 'الحصه_اتعملت': 'completed', 'تم_عقد_الحصه': 'completed', 'lesson_called_off': 'cancelled', 'كل_أربع_أيام': 'every_4_days', 'كل_اربع_ايام': 'every_4_days', 'alle_drei_tage': 'every_3_days', 'every_three_days': 'every_3_days', 'كل_خمس_أيام': 'every_5_days', 'كل_خمس_ايام': 'every_5_days', 'alle_fünf_tage': 'every_5_days', 'every_five_days': 'every_5_days', 'zweimal_pro_woche': 'twice_weekly', 'كل_تلات_شهور': 'quarterly', 'كل_نص_شهر': 'semimonthly', 'zuschuss': 'income', 'دعم': 'income', 'rückerstattung': 'income', 'dividende': 'income', 'أرباح_أسهم': 'income', 'nebeneinkommen': 'income', 'honorar': 'income', 'أتعاب': 'income', 'fahrkarte': 'expense', 'kaffee': 'expense', 'gasrechnung': 'expense', 'فاتوره_الغاز': 'expense', 'wartung': 'expense', 'büromaterial': 'expense', 'druckkosten': 'expense', 'werbung': 'expense', 'إعلانات': 'expense', 'تسويق': 'expense', 'marketing': 'expense', 'وقود': 'expense', 'reise': 'expense', 'فندق': 'expense', 'hotel': 'expense', 'betrag_überwiesen': 'paid', 'amount_received': 'paid', 'سددت_الحساب': 'paid', 'حسابها_اتسدد': 'paid', 'money_transferred': 'paid', 'الفلوس_اتحولت': 'paid', 'ausstehende_zahlung': 'not_paid', 'الفاتوره_مفتوحه': 'not_paid', 'لسه_الفاتوره_مفتوحه': 'not_paid', 'offener_posten': 'not_paid', 'balance_still_owed': 'not_paid', 'دفعت_نص_الحساب': 'partial', 'سددت_نصف_الحساب': 'partial', 'half_of_it_paid': 'partial', 'دفعت_ربع_المبلغ': 'partial', 'حضرت_النهارده': 'present', 'وصلت_الحصه': 'present', 'sie_war_da': 'present', 'she_attended': 'present', 'ما_جاتش_النهارده': 'absent', 'did_not_show_up': 'absent', 'هي_ما_جاتش': 'absent', 'zoom_unterricht': 'online', 'video_lesson': 'online', 'حصه_فيديو': 'online', 'عن_طريق_النت': 'online', 'الدرس_خلص': 'completed', 'stunde_ausgefallen': 'cancelled', 'free_lesson': 'exempted', 'حصه_مجانيه': 'exempted', 'معفيه_من_الدفع': 'exempted', 'كل_ست_أيام': 'every_6_days', 'كل_ست_ايام': 'every_6_days', 'alle_sechs_tage': 'every_6_days', 'every_six_days': 'every_6_days', 'كل_عشر_أيام': 'every_10_days', 'كل_عشر_ايام': 'every_10_days', 'كل_أربع_شهور': 'every_4_months', 'كل_اربع_شهور': 'every_4_months', 'alle_vier_monate': 'every_4_months', 'every_four_months': 'every_4_months', 'كل_خمس_شهور': 'every_5_months', 'alle_fünf_monate': 'every_5_months', 'every_five_months': 'every_5_months', 'راتب_شهري': 'income', 'gehaltseingang': 'income', 'دخل_شهري': 'income', 'schulmaterial': 'expense', 'أدوات_مدرسيه': 'expense', 'ضريبه': 'expense', 'رسوم_بنكيه': 'expense', 'bankgebühren': 'expense', 'medikamente': 'expense', 'إيجار_شقه': 'expense', 'geschenke': 'expense', 'مصاريف_بيت': 'expense', 'supermarkt': 'expense', 'versicherungsbeitrag': 'expense', 'اشتراك_شهري': 'expense' , payment_cleared: 'paid', 'تم_استلام_الدفع': 'paid', 'überweisung_erhalten': 'paid', cash_handed_over: 'paid', 'betrag_fällig': 'not_paid', 'المبلغ_مستحق': 'not_paid', 'لسه_عليهم_فلوس': 'not_paid', 'دفعت_تلت_المبلغ': 'partial', a_third_paid: 'partial', ein_drittel_bezahlt: 'partial', 'دفعت_معظم_المبلغ': 'partial', 'هي_موجوده': 'present', she_showed_up: 'present', 'حاضره_معانا': 'present', 'هي_غايبه': 'absent', she_was_away: 'absent', fehlte_heute: 'absent', 'حصه_جوجل_ميت': 'online', teams_unterricht: 'online', 'الدرس_اتعمل': 'completed', 'الدرس_اتلغي': 'cancelled', kostenlose_stunde: 'exempted', no_charge_lesson: 'exempted', 'كل_سبع_أيام': 'every_7_days', 'كل_سبع_ايام': 'every_7_days', every_seven_days: 'every_7_days', alle_sieben_tage: 'every_7_days', 'كل_تمن_أيام': 'every_8_days', 'كل_تمن_ايام': 'every_8_days', every_eight_days: 'every_8_days', alle_acht_tage: 'every_8_days', 'كل_سبع_شهور': 'every_7_months', every_seven_months: 'every_7_months', alle_sieben_monate: 'every_7_months', 'كل_تمن_شهور': 'every_8_months', every_eight_months: 'every_8_months', alle_acht_monate: 'every_8_months', bonus_payment: 'income', 'مكافأه_شهريه': 'income', 'كورسات': 'expense', weiterbildung: 'expense', 'أكل_وشرب': 'expense', geld_eingegangen: 'paid', rechnung_beglichen: 'paid', 'دفعت_كاش_النهارده': 'paid', paid_via_instapay: 'paid', 'حولت_انستاباي': 'paid', 'الرصيد_لسه_مفتوح': 'not_paid', 'في_ذمتها_مبلغ': 'not_paid', 'في_ذمته_مبلغ': 'not_paid', 'دفعت_جزء_بسيط': 'partial', small_part_paid: 'partial', einen_teil_bezahlt: 'partial', joined_the_lesson: 'present', 'ما_وصلتش': 'absent', did_not_show: 'absent', skype_lesson: 'online', 'حصه_فيس_تايم': 'online', 'مفيش_حصه_النهارده': 'cancelled', 'حصه_تجريبيه_مجانيه': 'exempted', trial_lesson_free: 'exempted', schnupperstunde_kostenlos: 'exempted', 'كل_تسع_أيام': 'every_9_days', 'كل_تسع_ايام': 'every_9_days', every_nine_days: 'every_9_days', alle_neun_tage: 'every_9_days', 'كل_تسع_شهور': 'every_9_months', every_nine_months: 'every_9_months', alle_neun_monate: 'every_9_months', 'كل_عشر_شهور': 'every_10_months', every_ten_months: 'every_10_months', alle_zehn_monate: 'every_10_months', 'فوايد': 'income', bank_interest: 'income', 'اشتراك_نت': 'expense', internet_subscription: 'expense', handyvertrag: 'expense', 'اشتراك_موبايل': 'expense' /* R53 paid/owing/att/platform/freq/finance-cat */ /* R52 paid/owing/att/platform/freq/finance-cat */ /* R51 paid/owing/att/platform/freq/finance-cat */ /* R50 paid/owing/att/platform/freq/finance-cat */ /* R49 paid/owing/att/platform/freq/finance-cat */ /* R48 paid/owing/att/platform/freq/finance-cat */ /* R47 settled/owing/postponed/att/platform/freq/finance-cat */ /* R46 paid-in-full/owing/att/platform/freq/finance-cat */ /* R45 transfer-received/owing/exempt/cancelled/att/platform/freq/finance-cat */ /* R44 beglichen/owes/fällt-aus/zoom/freq/finance-cat */ /* R43 settled/owing/scholarship/called-off/freq/finance-cat */ /* R42 cancelled-by/refund/on-hold/freq/finance-cat */ /* R41 postponed/held/en-de-pay/att/platform/finance/freq */ /* R40 german/definite/plural/received/finance/freq */ /* R39 folded keys */ /* R39 phrases/folding */ /* R38b verb forms */ }; // R38 settled/free/excused/online
const normTokenRaw = (v: unknown): string => {
  if (typeof v !== 'string') return '';
  const t = v.normalize('NFKC').trim().toLowerCase().replace(/[\u064B-\u0652\u0670\u0640\u200B-\u200F\uFEFF]/g, '').replace(/[\s-]+/g, '_').replace(/^[^a-z0-9\u00C0-\u024F\u0600-\u06FF]+/u, '').replace(/[^a-z0-9\u00C0-\u024F\u0600-\u06FF]+$/u, '').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
  return [R164_TOK, R163_TOK, R162_TOK, R161_TOK, R160_TOK, R159_TOK, R158_TOK, R157_TOK, R156_TOK, R155_TOK, R154_TOK, R153_TOK, R152_TOK, R151_TOK, R150_TOK, R149_TOK, R148_TOK, R147_TOK, R146_TOK, R145_TOK, R144_TOK, R143_TOK, R142_TOK, R141_TOK, R140_TOK, R139_TOK, R138_TOK, R137_TOK, R136_TOK, R135_TOK, R134_TOK, R133_TOK, R132_TOK, R131_TOK, R130_TOK, R129_TOK, R128_TOK, R127_TOK, R126_TOK, R125_TOK, R124_TOK, R123_TOK, R122_TOK, R121_TOK, R120_TOK, R119_TOK, R118_TOK, R117_TOK, R116_TOK, R115_TOK, R114_TOK, R113_TOK, R112_TOK, R111_TOK, R110_TOK, R109_TOK, R108_TOK, R107_TOK, R106_TOK, R105_TOK, R104_TOK, R103_TOK, R102_TOK, R101_TOK, R100_TOK, R99_TOK, R98_TOK, R97_TOK, R96_TOK, R95_TOK, R94_TOK, R93_TOK, R92_TOK, R91_TOK, R90_TOK, R89_TOK, R88_TOK, R87_TOK, R86_TOK, R85_TOK, R84_TOK, R83_TOK, R82_TOK, R81_TOK, R80_TOK, R79_TOK, R78_TOK, R77_TOK, R76_TOK, R75_TOK, R74_TOK, R73_TOK, R72_TOK, R71_TOK, R70_TOK, R69_TOK, R68_TOK, R67_TOK, R66_TOK, R65_TOK, R64_TOK, R63_TOK, R62_TOK, R61_TOK, R60_TOK, R59_TOK, R58_TOK, AR_TOKEN33].find((m) => m[t])?.[t] || t;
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

// R30: recorded-form readers for the dedupe / payment-collection /
// effective-paid / grades-nudge surfaces below — grouped/Arabic
// money read as 0 and boolean true as an invented 1 through
// Number(), deleted:'false' (truthy) made a live lesson vanish /
// never auto-pay, and padded/numeric ids duplicated rows.
const recordedMoney = (v: unknown): number => {
  const n = parseHumanNumber(v);
  return Number.isFinite(n) && n > 0 ? n : 0;
};
const flagTrue = (v: unknown): boolean =>
  v === true || v === 1
  || (typeof v === 'string' && ['true', 'yes', 'on', 'y', '1', 'نعم'].includes(v.trim().toLowerCase())); // R33 نعم
const goneStamp = (v: unknown): boolean =>
  (typeof v === 'number' && Number.isFinite(v) && v > 0)
  || (typeof v === 'string' && v.trim() !== ''
    && !['0', 'false', 'null', 'no', 'لا'].includes(v.trim().toLowerCase())); // R33 'no' stamp is no stamp
// R31: the ONE gone-row predicate for every lesson surface below —
// cycle numbering, overlap, scope, resequence, attendance, retain,
// slots and billable filters still read raw .deleted, so a live
// deleted:'false' lesson lost its number/conflict/attendance while
// isDeleted/deletedAt/archived-flag tombstones kept theirs.
export const isGoneLessonRow = (l: any): boolean => !!l && (
  flagTrue(l.deleted) || flagTrue(l.isDeleted)
  || flagTrue(l.archived) || flagTrue(l.isArchived)
  || ['deleted', 'archived', 'محذوف', 'مؤرشف'].includes(normToken(l.status))
  || goneStamp(l.deletedAt) || goneStamp(l.archivedAt));
// Same recorded forms for groups/students/payments (archived =
// does not exist; deleted:'false' is live).
export const isGoneEntityRow = (e: any): boolean => isGoneLessonRow(e);
// Recorded timestamp: ms number, numeric/Arabic-digit string,
// seconds-epoch, Firestore {seconds}, or ISO string. Small values
// (< 1e9) stay as-is (legacy/test stamps); booleans are no stamp.
export const recordedStamp = (v: unknown): number => {
  let n = NaN;
  if (typeof v === 'number') n = v;
  else if (typeof v === 'string' && v.trim()) {
    const parsed = parseHumanNumber(v);
    n = Number.isFinite(parsed) && /^[\d\s.,+\-٠-٩۰-۹]+$/.test(v.trim()) ? parsed : Date.parse(v);
  } else if (v && typeof v === 'object') {
    const sec = (v as any).seconds ?? (v as any)._seconds;
    if (typeof sec === 'number' || typeof sec === 'string') n = parseHumanNumber(sec);
    if (!Number.isFinite(n)) return 0;
    n = n >= 1e9 && n < 1e11 ? n * 1000 : Math.max(0, n);
  }
  if (!Number.isFinite(n) || n <= 0) return 0;
  const ms = n >= 1e9 && n < 1e11 ? n * 1000 : n;
  // R33: a far-future stamp (clock poison / year-2999 sync echo) won
  // every dedupe forever and propagated as survivor.updatedAt, so a
  // real correction could never land. Beyond a day of clock skew it
  // is untrusted — no stamp. Small legacy stamps stay as-is.
  return ms > Date.now() + 86400000 ? 0 : ms;
};
const trimId = (v: unknown): string => typeof v === 'string' ? v.trim()
  : (typeof v === 'number' && Number.isFinite(v) ? String(v) : '');
const entryForStudent = (map: any, studentId: string): any => {
  if (!map || typeof map !== 'object') return undefined;
  if (map[studentId] !== undefined) return map[studentId];
  const key = Object.keys(map).find((k) => k.trim() === trimId(studentId));
  return key ? map[key] : undefined;
};

export interface GroupCycleInfo {
  sessionCount: number;
  currentSessionNumber: number;
  completedInCycle: number;
  totalCompletedAllTime: number;
  isPerLesson: boolean;
  progressPercent: number;
  cycleNumber: number;
  label: string;
}

/**
 * A lesson title may be overwritten by a Grain suggestion ONLY when it is
 * empty or the auto-generated "{Group} Lektion" — a hand-written title is
 * never overwritten. Single source of truth for the guard, used by both
 * the draft-apply path (LessonControlModal) and the picker tap
 * (GrainTitlePicker) — the tap used to bypass it (2026-11-30 P1-1).
 */
export function isAutoGeneratedLessonTitle(
  title: string | undefined | null,
  groupName: string | undefined | null
): boolean {
  const current = (title || '').trim();
  if (!current) return true;
  if (!groupName) return false;
  return current === `${groupName.trim()} Lektion`;
}

/** Fresh per-student performance defaults (2026-11-30, teacher request:
 * "خليهم أوتوماتيك على 10 و أنا اقلل" — start high, he only lowers).
 * Every skill the teacher has not rated yet — no numeric score AND no
 * legacy qualitative value — starts at the LEVEL's band (aligned with the
 * feedback score bands: 9–10 excellent, 7–8 very_good, 5–6 good, 3–4
 * developing, 0–2 needs support — F-P2-13: scoreBand used to have no
 * very_good band, so these defaults read one band low in the
 * memorization/listening sentences; the bands were fixed to match, the
 * defaults themselves already sit at the top of each band), NOT a flat 10: a flat 10 published
 * "needs support" with 8×10/10 bars and top-band praise (2026-11-30
 * P1-6). Saved numerics are never touched, legacy-only skills keep
 * rendering as legacy×2, and a skill the teacher explicitly cleared (×)
 * stays unset: this helper runs exactly once, when a level is picked for
 * the first time — never on reopen, never on draft restore. */
const LEVEL_DEFAULT_SKILL_SCORE: Record<string, number> = {
  excellent: 10,
  very_good: 8,
  good: 6,
  developing: 4,
  needs_support: 2
};

const SKILL_SCORE_PAIRS: [string, string][] = [
  ['participation', 'participationScore'],
  ['understanding', 'understandingScore'],
  ['speaking', 'speakingScore'],
  ['reading', 'readingScore'],
  ['writing', 'writingScore'],
  ['focus', 'focusScore'],
  ['memorization', 'memorizationScore'],
  ['listening', 'listeningScore']
];

export function withDefaultSkillScores(
  perf: StudentSessionPerformance
): StudentSessionPerformance {
  const filled: StudentSessionPerformance = { ...perf };
  // Review23 round13: a capitalised level missed its band (flat 10),
  // a NaN score counted as rated, and an empty legacy value blocked
  // the default — the skill stayed unrated in the parent report.
  const defaultScore = LEVEL_DEFAULT_SKILL_SCORE[String(perf.level || '').trim().toLowerCase()] ?? 10;
  for (const [key, scoreKey] of SKILL_SCORE_PAIRS) {
    const score = (filled as any)[scoreKey];
    const legacy = (filled as any)[key];
    const hasScore = typeof score === 'number' && Number.isFinite(score);
    const hasLegacy = typeof legacy === 'string' && legacy.trim() !== '';
    if (!hasScore && !hasLegacy) {
      (filled as any)[scoreKey] = defaultScore;
    }
  }
  return filled;
}

/** Level CHANGE (2026-12-15, teacher request: "لما أغير التقييم الدرجات
 * تحت تتغير مش تفضل ثابتة"): every skill slider moves to the new
 * level's band — excellent 10, very_good 8, good 6, developing 4,
 * needs_support 2 — overwriting the previous band/manual values, and
 * legacy qualitative values are dropped so feedback + portal read the
 * same numbers the sliders show. The teacher then fine-tunes sliders
 * after picking the level; re-tapping the SAME level never calls this. */
export function withLevelSkillScores(
  perf: StudentSessionPerformance
): StudentSessionPerformance {
  const filled: StudentSessionPerformance = { ...perf };
  const score = LEVEL_DEFAULT_SKILL_SCORE[String(perf.level || '').trim().toLowerCase()] ?? 10;
  for (const [key, scoreKey] of SKILL_SCORE_PAIRS) {
    (filled as any)[scoreKey] = score;
    delete (filled as any)[key];
  }
  return filled;
}

/**
 * Single source of truth for group cycle session calculations across the application.
 */
export function isGroupPerLesson(group?: Partial<Group> | null): boolean {
  if (!group) return false;
  const gName = (group.name || '').trim().toLowerCase(); // round19
  const gNotes = ((group as any).notes || '').trim().toLowerCase();
  const pCycle = String(group.paymentCycle || '').trim().toLowerCase();
  const pModel = String(group.paymentModel || '').trim().toLowerCase();
  const pType = String((group as any).paymentType || (group as any).payment_type || '').trim().toLowerCase();
  const bType = String((group as any).billingType || (group as any).billingModel || '').trim().toLowerCase();
  const pPlan = String((group as any).paymentPlan || (group as any).payment_plan || '').trim().toLowerCase();
  // paymentCycle is the primary field the group form edits; paymentModel
  // is a derived mirror that can be stale/inherited ('package' left over
  // after switching to per-lesson). An explicit per-lesson paymentCycle
  // therefore wins over a contradictory package mirror (PP-R4) — the
  // package guard below only arbitrates heuristics (sessionCount<=1/name)
  // and legacy fields when paymentCycle itself is not explicit per-lesson.
  if (
    pCycle === 'حصة' ||
    pCycle.includes('per_lesson') ||
    pCycle.includes('per_session') ||
    pCycle.includes('بالحصة')
  ) return true;
  // Explicit package cycle wins over heuristics (sessionCount<=1/name):
  // a package group must not bill per lesson before cycle completes.
  const explicitPackage = [pCycle,pModel,pType,bType,pPlan].some(v =>
    ['monthly','package','bundle','cycle','4_lessons','8_lessons','12_lessons'].includes(v) || v.includes('package') || v.includes('bundle'));
  if (explicitPackage) return false;

  return Boolean(
    pCycle === 'per_lesson' ||
    pCycle === 'per_session' ||
    pCycle === 'حصة' ||
    pCycle === 'بالحصة' ||
    pCycle.includes('per_lesson') ||
    pCycle.includes('per_session') ||
    pCycle.includes('بالحصة') ||
    pModel === 'per_session' ||
    pModel === 'per_lesson' ||
    pType === 'per_lesson' ||
    pType === 'per_session' ||
    pType.includes('per_lesson') ||
    pType.includes('per_session') ||
    pType.includes('بالحصة') ||
    bType === 'per_lesson' ||
    bType === 'per_session' ||
    pPlan === 'per_lesson' ||
    pPlan === 'per_session' ||
    (group.sessionCount !== undefined && group.sessionCount <= 1) ||
    gName.includes('بالحصة') ||
    gName.includes('حصة بحصة') ||
    gName.includes('لكل حصة') ||
    gNotes.includes('بالحصة') ||
    gNotes.includes('حصة بحصة')
  );
}

/**
 * Default grade, derived from context — never a hardcoded grade.
 * Priority: the teacher profile's own defaultGrade (when the teacher set one)
 * → the most common grade among the teacher's groups (their real classes)
 * → the first group's grade → the first option of the grade list.
 */
export function resolveDefaultGrade(
  groups: Array<{ grade?: GradeLevel | string } | null | undefined>,
  profileDefaultGrade?: GradeLevel | string | null
): GradeLevel {
  // Review23 round13: a blank profile grade and archived/deleted
  // groups (classes that no longer exist) set the default grade
  // over the teacher's live classes.
  const profileGrade = typeof profileDefaultGrade === 'string'
    ? profileDefaultGrade.trim() : profileDefaultGrade;
  if (profileGrade) return profileGrade as GradeLevel;
  const counts = new Map<string, number>();
  let firstGrade: string | null = null;
  for (const g of groups || []) {
    if (!g || isGoneEntityRow(g)) continue; // R31 variant tombstone/archived
    const grade = typeof g.grade === 'string' ? g.grade.trim() : g.grade;
    if (!grade) continue;
    if (!firstGrade) firstGrade = grade;
    counts.set(grade, (counts.get(grade) || 0) + 1);
  }
  let bestGrade: string | null = null;
  let bestCount = 0;
  counts.forEach((count, grade) => {
    if (count > bestCount) {
      bestCount = count;
      bestGrade = grade;
    }
  });
  if (bestGrade) return bestGrade as GradeLevel;
  if (firstGrade) return firstGrade as GradeLevel;
  return 'A1';
}


export interface LessonCycleResolution {
  sessionNumber: number;
  totalCycleSessions: number;
  cycleIndex: number;
  sequenceIndex: number;
  isPerLesson: boolean;
  isExcluded: boolean;
}

export interface LessonCycleOptions {
  group?: Partial<Group> | null;
  student?: { id?: string; name?: string; groupId?: string; paymentPlan?: string; bundleSize?: number } | null;
  students?: Array<{ id: string; name: string; groupId?: string; paymentPlan?: string; bundleSize?: number }>;
  forceRecalculate?: boolean;
}

/**
 * Deterministic chronological comparator for lessons:
 * 1. Date (YYYY-MM-DD) + normalized time (HH:MM, fallback '00:00')
 * 2. createdAt timestamp (if present on both records)
 * 3. Lexical lesson ID tie-breaker
 */
export const compareLessonsChronologically = (
  a: Partial<Lesson>,
  b: Partial<Lesson>
): number => {
  // Fix165-L: stored dates may be DD.MM.YYYY / zoned ISO — normalize
  // before comparing (raw string order put 02.01 after 10.12 etc.).
  const dateA = normalizeDateToISO(String(a.date || '').trim()) || String(a.date || '').trim();
  const dateB = normalizeDateToISO(String(b.date || '').trim()) || String(b.date || '').trim();
  const timeA = `${dateA}T${normalizeTime(a.time) || '00:00'}`;
  const timeB = `${dateB}T${normalizeTime(b.time) || '00:00'}`;
  if (timeA !== timeB) {
    return timeA.localeCompare(timeB);
  }

  const createdA = recordedStamp((a as any).createdAt);
  const createdB = recordedStamp((b as any).createdAt);
  if (createdA > 0 && createdB > 0 && createdA !== createdB) {
    return createdA - createdB;
  }

  return trimId(a.id).localeCompare(trimId(b.id));
};

export const doesLessonMatchScope = (
  candidate: Partial<Lesson>,
  targetLesson: Partial<Lesson>,
  options?: LessonCycleOptions
): boolean => {
  const targetGroupId = trimId(targetLesson.groupId) || trimId(options?.group?.id);
  const targetGroupName = String(options?.group?.name || targetLesson.groupName || '').trim().toLowerCase();
  const targetStudentId = trimId(targetLesson.studentId) || trimId(options?.student?.id);
  const rawTargetStudentName = targetLesson.studentName || (targetLesson as any).quickStudentName || options?.student?.name;
  // Hang hunt 2026-12-23: normalizeName ran per candidate even
  // when a target group decides the match on ids alone (scope
  // builds filter the full history per group). Only the groupless
  // name scope below reads it — compute it there.
  let targetStudentName: string | undefined;

  if (targetGroupId) {
    if (trimId(candidate.groupId) === targetGroupId) return true;
    if (!trimId(candidate.groupId) && targetGroupName) {
      const cGroupName = String(candidate.groupName || '').trim().toLowerCase();
      if (cGroupName && cGroupName === targetGroupName) return true;
    }
    return false;
  }

  if (targetGroupName) {
    const cGroupName = String(candidate.groupName || '').trim().toLowerCase();
    if (cGroupName && cGroupName === targetGroupName) return true;
  }

  // Individual / private student scope (no group)
  if (targetStudentId) {
    if (!trimId(candidate.groupId) && trimId(candidate.studentId) === targetStudentId) {
      return true;
    }
    if (options?.students && trimId(candidate.groupId)) {
      const st = options.students.find(s => trimId(s.id) === targetStudentId);
      if (st?.groupId && trimId(st.groupId) === trimId(candidate.groupId)) {
        return true;
      }
    }
  }

  if (targetStudentName === undefined) {
    targetStudentName = rawTargetStudentName ? normalizeName(rawTargetStudentName) : '';
  }
  if (targetStudentName && !trimId(candidate.groupId)) {
    const cName = normalizeName(candidate.studentName || (candidate as any).quickStudentName);
    if (cName && (cName === targetStudentName || cName.includes(targetStudentName) || targetStudentName.includes(cName))) {
      return true;
    }
  }

  return false;
};


// Perf 2026-12-22: see resolveLessonCycleNumber. The cached value is
// only the scope membership + chronological order; session/cycle math
// (group session count, starting number, anchors, per-lesson pricing)
// is still computed fresh on every call.
interface LessonCycleScopeCacheEntry {
  scopeLessons: Lesson[];
  activeScopeLessons: Lesson[];
  chronologicalList: Lesson[];
  indexById: Map<string, number>;
}
const lessonCycleScopeCaches = new WeakMap<Lesson[], {
  length: number;
  scopes: Map<string, LessonCycleScopeCacheEntry>;
}>();
const getLessonCycleScopeCache = (
  allLessons: Lesson[],
  lesson: Partial<Lesson>,
  options?: LessonCycleOptions
): LessonCycleScopeCacheEntry | null => {
  if (!Array.isArray(allLessons) || allLessons.length < 256) return null;
  const targetGroupId = trimId(lesson.groupId) || trimId(options?.group?.id);
  const targetGroupName = String(options?.group?.name || lesson.groupName || '').trim().toLowerCase();
  // Hang hunt 2026-12-22: with a target group, doesLessonMatchScope
  // decides ONLY on groupId/groupName — student fields in the key
  // made every student in the same group rebuild (filter+sort) the
  // identical scope, so due-cycle bundle expansion paid one full
  // collection scan per student (71) instead of one per group (~35).
  const targetStudentId = targetGroupId ? '' : (trimId(lesson.studentId) || trimId(options?.student?.id));
  const rawTargetStudentName = targetGroupId ? '' : (lesson.studentName || (lesson as any).quickStudentName || options?.student?.name);
  const targetStudentName = rawTargetStudentName ? normalizeName(rawTargetStudentName) : '';
  // doesLessonMatchScope only consults options.students for the target
  // student's group when there is no target group id.
  const rosterStudentGroupId = !targetGroupId && targetStudentId && options?.students
    ? trimId(options.students.find(s => trimId(s.id) === targetStudentId)?.groupId)
    : '';
  const key = [targetGroupId, targetGroupName, targetStudentId, targetStudentName, rosterStudentGroupId].join('\u0000');
  let byCollection = lessonCycleScopeCaches.get(allLessons);
  if (!byCollection || byCollection.length !== allLessons.length) {
    byCollection = { length: allLessons.length, scopes: new Map() };
    lessonCycleScopeCaches.set(allLessons, byCollection);
  }
  const hit = byCollection.scopes.get(key);
  if (hit) return hit;
  const scopeLessons = allLessons.filter(l => l && doesLessonMatchScope(l, lesson, options));
  const activeScopeLessons = scopeLessons.filter(l => !isGoneLessonRow(l) && normToken(l.status) !== 'cancelled');
  const chronologicalList = [...activeScopeLessons].sort(compareLessonsChronologically);
  const indexById = new Map<string, number>();
  chronologicalList.forEach((l, idx) => {
    const id = trimId(l.id);
    if (id && !indexById.has(id)) indexById.set(id, idx);
  });
  const entry = { scopeLessons, activeScopeLessons, chronologicalList, indexById };
  if (byCollection.scopes.size >= 512) byCollection.scopes.clear();
  byCollection.scopes.set(key, entry);
  return entry;
};

/**
 * Single authoritative source of truth for resolving a lesson's sequential cycle number.
 * Strictly excludes cancelled (status === 'cancelled') and deleted (deleted === true) lessons,
 * orders active lessons deterministically by date/time/createdAt/id, and computes:
 *   sessionNumber = ((startingSessionNumber - 1 + sequenceIndex) % totalCycleSessions) + 1
 */
// Sandbox 2026-12-22: a quick lesson is a one-off single session,
// never part of a billing cycle — but the per-lesson check below
// only honoured totalSessionsInPackage===1 when NO group/student
// option was passed. Callers that resolve a quick lesson with its
// student (or a group) attached got the default 4-session cycle,
// so the lesson jumped to e.g. Session 4/4. The quick flag /
// quick_group sentinel wins over every option.
export const isQuickLessonRow = (lesson: Partial<Lesson> | null | undefined): boolean =>
  Boolean(lesson) && (flagTrue((lesson as any).isQuickLesson)
    || trimId((lesson as any).groupId) === 'quick_group');

/**
 * Team2 2026-12-22 live: a quick lesson survived student+group
 * deletion as a scheduled orphan. Quick lessons carry only a
 * student NAME and the quick_group sentinel, so the deleted-student
 * cleanup (studentId match + no groupId) and the group sweep
 * (groupId === group) both missed it. A future lesson belongs to a
 * deleted student when it is their 1:1/quick lesson by id, or a
 * name-only quick lesson in their name with no other live student
 * carrying that name. Real group lessons stay (they belong to the
 * group); history/completed stays.
 */
export const isFutureLessonOfDeletedStudent = (
  lesson: Partial<Lesson> | null | undefined,
  deletedStudentIds: ReadonlySet<string>,
  deletedStudentNames: ReadonlySet<string>,
  liveStudentNames: ReadonlySet<string>,
  todayStr: string,
): boolean => {
  if (!lesson || isGoneLessonRow(lesson)) return false;
  const status = normToken(lesson.status);
  if (status !== 'scheduled' && status !== 'in_progress' && status !== 'pending_action') return false;
  if ((normalizeDateToISO(lesson.date || '') || lesson.date || '') < todayStr) return false;
  const quick = isQuickLessonRow(lesson);
  if (trimId(lesson.studentId) && deletedStudentIds.has(trimId(lesson.studentId))) {
    return quick || !trimId(lesson.groupId);
  }
  if (!quick) return false;
  const name = String(lesson.studentName || '').trim().toLowerCase().replace(/\s+/g, ' ');
  return Boolean(name) && deletedStudentNames.has(name) && !liveStudentNames.has(name);
};

export const resolveLessonCycleNumber = (
  lesson: Partial<Lesson> | null | undefined,
  allLessons: Lesson[],
  options?: LessonCycleOptions
): LessonCycleResolution => {
  const isPerLesson = Boolean(
    isQuickLessonRow(lesson) ||
    isGroupPerLesson(options?.group) ||
    (!options?.group && options?.student && (normToken(options.student.paymentPlan) === 'per_lesson' /* round19 */ || recordedCount(options.student.bundleSize) === 1)) ||
    (!options?.group && !options?.student && recordedCount(lesson?.totalSessionsInPackage) === 1)
  );

  const totalCycleSessions = isPerLesson
    ? 1
    : recordedCount(options?.group?.sessionCount) > 1
      ? recordedCount(options?.group?.sessionCount)
      : recordedCount(options?.student?.bundleSize) > 1
        ? recordedCount(options?.student?.bundleSize)
        : recordedCount(lesson?.totalSessionsInPackage) > 1
          ? recordedCount(lesson?.totalSessionsInPackage)
          : 4;

  if (!lesson) {
    return {
      sessionNumber: 1,
      totalCycleSessions,
      cycleIndex: 0,
      sequenceIndex: 0,
      isPerLesson,
      isExcluded: false
    };
  }

  const isExcluded = Boolean(isGoneLessonRow(lesson) || normToken(lesson.status) === 'cancelled'); // R31

  if (isPerLesson) {
    return {
      sessionNumber: isExcluded ? 0 : 1,
      totalCycleSessions: 1,
      cycleIndex: 0,
      sequenceIndex: isExcluded ? -1 : 0,
      isPerLesson: true,
      isExcluded
    };
  }

  if (isExcluded) {
    return {
      sessionNumber: 0,
      totalCycleSessions,
      cycleIndex: -1,
      sequenceIndex: -1,
      isPerLesson: false,
      isExcluded: true
    };
  }

  const startingSessionNumber = Math.min(
    totalCycleSessions,
    Math.max(1, recordedCount(options?.group?.startingSessionNumber) || 1)
  );

  const safeAllLessons = Array.isArray(allLessons) ? allLessons : [];
  // Perf 2026-12-22: cycle resolution is called for many lessons in the
  // same large collection (due-cycle bundle expansion, reports, portal).
  // Filtering all lessons and sorting the same group/student scope for
  // every lesson made that quadratic. Cache the sorted active scope by
  // collection identity + length for large collections only; small/test
  // collections keep the direct path. App state replaces collections
  // immutably, and the length check catches push/splice mutation.
  const scopeCache = getLessonCycleScopeCache(safeAllLessons, lesson, options);
  const scopeLessons = scopeCache ? scopeCache.scopeLessons : safeAllLessons.filter(l => l && doesLessonMatchScope(l, lesson, options));

  // Fallback only when no lesson collection was supplied at all (e.g. isolated preview with empty array)
  if (scopeLessons.length === 0 && safeAllLessons.length === 0) {
    const fallbackNum = recordedCount(lesson.sessionNumber) >= 1
      ? (((recordedCount(lesson.sessionNumber) - 1) % totalCycleSessions) + 1)
      : startingSessionNumber;
    return {
      sessionNumber: fallbackNum,
      totalCycleSessions,
      cycleIndex: 0,
      sequenceIndex: 0,
      isPerLesson: false,
      isExcluded: false
    };
  }

  const activeScopeLessons = scopeCache
    ? scopeCache.activeScopeLessons
    : scopeLessons.filter(l => !isGoneLessonRow(l) && normToken(l.status) !== 'cancelled'); // R31

  // Ensure the target lesson is represented in the chronological list even if it's an unsaved draft/probe
  const targetId = trimId(lesson.id);
  const cachedSequenceIndex = scopeCache && targetId
    ? scopeCache.indexById.get(targetId)
    : undefined;
  const hasTargetInList = Boolean(
    targetId && (cachedSequenceIndex !== undefined
      || activeScopeLessons.some(l => trimId(l.id) === targetId))
  );
  const chronologicalList: Array<Partial<Lesson>> = scopeCache && hasTargetInList
    ? scopeCache.chronologicalList
    : hasTargetInList
      ? [...activeScopeLessons]
      : [...activeScopeLessons, lesson];

  if (!scopeCache || !hasTargetInList) {
    chronologicalList.sort(compareLessonsChronologically);
  }

  let sequenceIndex = cachedSequenceIndex ?? -1;
  if (sequenceIndex === -1 && targetId) {
    sequenceIndex = chronologicalList.findIndex(l => trimId(l.id) === targetId);
  }
  if (sequenceIndex === -1) {
    sequenceIndex = chronologicalList.findIndex(l => l === lesson);
  }
  if (sequenceIndex === -1) {
    sequenceIndex = 0;
  }

  const hasValidAnchor = Boolean(
    recordedCount(options?.group?.cycleAnchorSessionNumber) >= 1 &&
    (options?.group?.cycleAnchorLessonId || options?.group?.cycleAnchorDate)
  );

  let sessionNumber: number;
  let cycleIndex: number;

  if (hasValidAnchor && options?.group) {
    const anchorSessionNum = Math.min(
      totalCycleSessions,
      Math.max(1, recordedCount(options.group.cycleAnchorSessionNumber))
    );
    let anchorIndex = -1;
    if (options.group.cycleAnchorLessonId) {
      anchorIndex = chronologicalList.findIndex(l => l.id === options.group!.cycleAnchorLessonId);
    }
    if (anchorIndex === -1 && options.group.cycleAnchorDate) {
      const anchorProbe: Partial<Lesson> = {
        id: options.group.cycleAnchorLessonId || '',
        date: options.group.cycleAnchorDate,
        time: normalizeTime(options.group.cycleAnchorTime) || options.group.cycleAnchorTime || '00:00'
      };
      const firstAtOrAfter = chronologicalList.findIndex(
        l => compareLessonsChronologically(l, anchorProbe) >= 0
      );
      anchorIndex = firstAtOrAfter === -1 ? chronologicalList.length : firstAtOrAfter;
    }
    if (anchorIndex !== -1) {
      const delta = sequenceIndex - anchorIndex;
      sessionNumber = ((((anchorSessionNum - 1 + delta) % totalCycleSessions) + totalCycleSessions) % totalCycleSessions) + 1;
      // Tenth review P2: cycleIndex must share the anchor's origin.
      // Deriving it from startingSessionNumber put the last lesson of
      // one cycle and the first of the next in the SAME cycleIndex
      // whenever the anchor was not aligned with the start, so a paid
      // bundle expanded across the boundary. The offset keeps the
      // anchor lesson at its starting-based index when consistent.
      const anchorCycleOffset = Math.max(0, Math.floor(
        ((startingSessionNumber - 1) + anchorIndex - (anchorSessionNum - 1)) / totalCycleSessions
      ));
      cycleIndex = Math.floor((anchorSessionNum - 1 + delta) / totalCycleSessions) + anchorCycleOffset;
    } else {
      const absoluteOffset = (startingSessionNumber - 1) + sequenceIndex;
      sessionNumber = (absoluteOffset % totalCycleSessions) + 1;
      cycleIndex = Math.floor(absoluteOffset / totalCycleSessions);
    }
  } else {
    const absoluteOffset = (startingSessionNumber - 1) + sequenceIndex;
    sessionNumber = (absoluteOffset % totalCycleSessions) + 1;
    cycleIndex = Math.floor(absoluteOffset / totalCycleSessions);
  }

  return {
    sessionNumber,
    totalCycleSessions,
    cycleIndex,
    sequenceIndex,
    isPerLesson: false,
    isExcluded: false
  };
};

/**
 * Given a target lesson and a teacher-selected session number M (1..totalCycleSessions),
 * calculates the exact startingSessionNumber for the group so that the target lesson at
 * chronological sequenceIndex k resolves to M and all other lessons stay in continuous sequence.
 */
export const computeStartingSessionNumberForTargetLesson = (
  targetLesson: Partial<Lesson>,
  desiredSessionNumber: number,
  allLessons: Lesson[],
  options?: LessonCycleOptions
): number => {
  const resolution = resolveLessonCycleNumber(targetLesson, allLessons, options);
  if (resolution.isPerLesson || resolution.totalCycleSessions <= 1) return 1;
  const S = resolution.totalCycleSessions;
  const clampedDesired = Math.min(S, Math.max(1, desiredSessionNumber));
  const k = Math.max(0, resolution.sequenceIndex);
  return ((((clampedDesired - 1 - k) % S) + S) % S) + 1;
};

/**
 * Builds the stable cycle anchor fields + synchronized startingSessionNumber for a group
 * when the teacher explicitly sets a target lesson to a specific session number (1..S).
 * Anchoring to the lesson's ID + date/time makes numbering immune to 60-day RAM window
 * pruning and historical deletions/merges before the anchor.
 */
export const buildGroupCycleAnchorFields = (
  targetLesson: Partial<Lesson>,
  desiredSessionNumber: number,
  allLessons: Lesson[],
  options?: LessonCycleOptions
): Pick<
  Group,
  | 'startingSessionNumber'
  | 'cycleAnchorLessonId'
  | 'cycleAnchorDate'
  | 'cycleAnchorTime'
  | 'cycleAnchorSessionNumber'
> => {
  const resolution = resolveLessonCycleNumber(targetLesson, allLessons, options);
  if (resolution.isPerLesson || resolution.totalCycleSessions <= 1) {
    return {
      startingSessionNumber: 1,
      cycleAnchorLessonId: undefined,
      cycleAnchorDate: undefined,
      cycleAnchorTime: undefined,
      cycleAnchorSessionNumber: undefined
    };
  }
  const S = resolution.totalCycleSessions;
  const clampedDesired = Math.min(S, Math.max(1, Math.floor(desiredSessionNumber)));
  const startingSessionNumber = computeStartingSessionNumberForTargetLesson(
    targetLesson,
    clampedDesired,
    allLessons,
    options
  );
  return {
    startingSessionNumber,
    cycleAnchorLessonId: targetLesson.id || undefined,
    cycleAnchorDate: targetLesson.date || undefined,
    cycleAnchorTime: normalizeTime(targetLesson.time) || targetLesson.time || '00:00',
    cycleAnchorSessionNumber: clampedDesired
  };
};

/**
 * Guard for a bare `startingSessionNumber` change (one that arrives without
 * explicit cycle-anchor fields). `startingSessionNumber` is the cycle anchor
 * for the first lesson in the group's history, not the next lesson's number,
 * so accepting a bare change would silently renumber the whole group.
 *
 * When an upcoming scheduled lesson exists, anchor that lesson at the number
 * it already resolves to under the existing/prospective group settings. The
 * returned fields therefore preserve the upcoming number (and the continuous
 * sequence around it) instead of clearing the anchor. Returns null when
 * there is no upcoming lesson to preserve, leaving the caller's legacy path
 * available for deliberately setting a future group's start number.
 */
export const buildPreservedAnchorFieldsForBareStartingChange = (args: {
  group: Partial<Group>;
  lessons: Lesson[];
  todayStr: string;
  students?: LessonCycleOptions['students'];
}): ReturnType<typeof buildGroupCycleAnchorFields> | null => {
  const { group, lessons, todayStr, students } = args;
  if (!group?.id || isGroupPerLesson(group) || recordedCount(group.sessionCount) <= 1) { // round21: string count reads, boolean is no cycle
    return null;
  }

  const groupName = (group.name || '').trim().toLowerCase();
  const nearestUpcomingLesson = (lessons || [])
    .filter((lesson) => {
      if (!lesson || isGoneLessonRow(lesson) || normToken(lesson.status) !== 'scheduled') return false; // R31
      const belongsToGroup = trimId(lesson.groupId) === trimId(group.id) ||
        (!trimId(lesson.groupId) && Boolean(groupName) &&
          String(lesson.groupName || '').trim().toLowerCase() === groupName);
      if (!belongsToGroup) return false;
      const lessonDate = normalizeDateToISO(lesson.date) || lesson.date || '';
      return lessonDate >= (normalizeDateToISO(todayStr) || todayStr); // round21 variant today
    })
    .sort(compareLessonsChronologically)[0];

  if (!nearestUpcomingLesson) return null;

  const currentResolution = resolveLessonCycleNumber(
    nearestUpcomingLesson,
    lessons,
    { group, students },
  );
  if (currentResolution.isPerLesson || currentResolution.sessionNumber < 1) {
    return null;
  }

  return buildGroupCycleAnchorFields(
    nearestUpcomingLesson,
    currentResolution.sessionNumber,
    lessons,
    { group, students },
  );
};

export const getGroupCycleInfo = (
  group: Partial<Group> | null | undefined,
  lessons?: Lesson[],
  language: 'ar' | 'en' | 'de' = 'ar'
): GroupCycleInfo => {
  if (!group) {
    return {
      sessionCount: 4,
      currentSessionNumber: 1,
      completedInCycle: 0,
      totalCompletedAllTime: 0,
      isPerLesson: false,
      progressPercent: 0,
      cycleNumber: 1,
      label: language === 'ar' ? 'الحصة 1 من 4' : language === 'de' ? 'Sitzung 1 von 4' : 'Session 1 of 4'
    };
  }

  const isPerLesson = isGroupPerLesson(group);

  if (isPerLesson) {
    const label = language === 'ar' 
      ? 'محاسبة بالحصة' 
      : language === 'de' 
        ? 'Pro Sitzung' 
        : 'Per Session';
    const totalCompleted = (lessons || []).filter(l => l && trimId(l.groupId) === trimId(group.id) && !isGoneLessonRow(l) && normToken(l.status) === 'completed').length; // R31
    return {
      sessionCount: 1,
      currentSessionNumber: 1,
      completedInCycle: 0,
      totalCompletedAllTime: totalCompleted,
      isPerLesson: true,
      progressPercent: 100,
      cycleNumber: 1,
      label
    };
  }

  const sessionCount = recordedCount(group.sessionCount) > 1 ? recordedCount(group.sessionCount) : 4;
  const startingSessionNumber = Math.min(
    sessionCount,
    Math.max(1, recordedCount(group.startingSessionNumber) || 1)
  );

  const groupLessons = (lessons || [])
    .filter(l => l && (trimId(l.groupId) === trimId(group.id) || (!trimId(l.groupId) && group.name && typeof l.groupName === 'string' && l.groupName.trim().toLowerCase() === group.name.trim().toLowerCase())) && !isGoneLessonRow(l) && normToken(l.status) !== 'cancelled') // R31
    .sort(compareLessonsChronologically);

  const completedLessons = groupLessons.filter(l => normToken(l.status) === 'completed');
  const inProgressLesson = groupLessons.find(l => normToken(l.status) === 'in_progress');
  const upcomingScheduled = groupLessons.filter(l => normToken(l.status) === 'scheduled');

  // UNIFIED numbering (2026-12-11): the header shows the STORED number of the
  // relevant lesson, not a recomputation — so it can never disagree with the
  // lesson card / report / portal for the same lesson.
  // Review 2026-12-15 P3-38: the header must follow the cycle ANCHOR.
  // With no lessons in the window the anchor's session number is the
  // current one; the cycle number comes from the anchor-aware
  // resolution of the relevant lesson, not a completed-count formula
  // that ignores a manual re-anchor.
  let currentSessionNumber = recordedCount(group.cycleAnchorSessionNumber) >= 1
    ? Math.min(sessionCount, recordedCount(group.cycleAnchorSessionNumber))
    : startingSessionNumber;
  let cycleNumber = Math.floor(((startingSessionNumber - 1) + completedLessons.length) / sessionCount) + 1;
  const relevantLesson = inProgressLesson || upcomingScheduled[0]
    || (completedLessons.length > 0 ? completedLessons[completedLessons.length - 1] : undefined);
  if (inProgressLesson) {
    currentSessionNumber = getLessonSessionNumber(inProgressLesson, groupLessons, { group });
  } else if (upcomingScheduled.length > 0) {
    currentSessionNumber = getLessonSessionNumber(upcomingScheduled[0], groupLessons, { group });
  } else if (completedLessons.length > 0) {
    const lastCompleted = completedLessons[completedLessons.length - 1];
    const lastStored = getLessonSessionNumber(lastCompleted, groupLessons, { group });
    currentSessionNumber = (lastStored % sessionCount) + 1;
  }
  if (relevantLesson) {
    const res = resolveLessonCycleNumber(relevantLesson, groupLessons, { group });
    if (res.cycleIndex >= 0) {
      const wrapsToNextCycle = !inProgressLesson && upcomingScheduled.length === 0
        && completedLessons.length > 0 && currentSessionNumber === 1;
      cycleNumber = res.cycleIndex + 1 + (wrapsToNextCycle ? 1 : 0);
    }
  }

  const completedInCycle = currentSessionNumber - 1;
  const progressPercent = Math.min(100, Math.round((completedInCycle / sessionCount) * 100));

  const label = language === 'ar'
    ? `الحصة ${currentSessionNumber} من ${sessionCount}`
    : language === 'de'
      ? `Sitzung ${currentSessionNumber} von ${sessionCount}`
      : `Session ${currentSessionNumber} of ${sessionCount}`;

  return {
    sessionCount,
    currentSessionNumber,
    completedInCycle,
    totalCompletedAllTime: completedLessons.length,
    isPerLesson: false,
    progressPercent,
    cycleNumber,
    label
  };
};

export const isPendingStatus = (status: string) => {
  // Review23 round13: "Completed" / " cancelled " (sync/import
  // variants) counted as remaining forever. A missing status stays
  // pending (legacy rows carry none).
  const normalized = normToken(status); // R36 مكتملة/ملغاة/canceled not pending
  return normalized !== 'completed' && normalized !== 'cancelled' && normalized !== 'canceled';
};

/**
 * Calculates the exact sequential session number for any lesson using the single
 * authoritative chronological numbering engine (resolveLessonCycleNumber).
 * Cancelled and deleted lessons never consume a session number.
 */
export const calculateSequentialSessionNumber = (
  lesson: Partial<Lesson> | null | undefined,
  allLessons: Lesson[],
  options?: LessonCycleOptions
): number => {
  if (!lesson) return 1;
  const resolution = resolveLessonCycleNumber(lesson, allLessons, options);
  return resolution.sessionNumber >= 1 ? resolution.sessionNumber : 1;
};

/**
 * UNIFIED session number (2026-12-11): the STORED `lesson.sessionNumber` is the
 * single source of truth for what is shown everywhere (lesson card, report,
 * timeline, finance, portal). The chronological engine below is only a
 * fallback for lessons that genuinely have no stored number yet (new drafts,
 * projected lessons, legacy rows with sessionNumber 0/missing).
 *
 * Why stored-first: the engine recomputes from (anchor + chronological index
 * in the passed list), so the same lesson resolved to a different number
 * whenever the list changed — a cancelled/restored/rescheduled lesson before
 * it, a duplicate, a pruned history, or a list that lost the anchor lesson
 * (silent fallback to the starting-number formula). That is the drift Abdo
 * kept seeing ("1 shows as 4", "4 shows as 3", manual fix gone next week).
 * A stored number never moves on reschedule / delete / restore / sync —
 * it moves ONLY on a cancel (the tail compacts to fill the freed number,
 * Abdo 2026-12-11: "لو الحصة رقم 3 اتلغت ف إللي بعدها هتبقى 3 بردوا مش 4"),
 * on an un-cancel (the exact inverse: the tail shifts back up), or on an
 * explicit manual re-anchor.
 */
export const getLessonSessionNumber = (
  lesson: Partial<Lesson> | null | undefined,
  allLessons?: Lesson[],
  options?: LessonCycleOptions
): number => {
  if (!lesson) return 1;
  const resolution = allLessons
    ? resolveLessonCycleNumber(lesson, allLessons, options)
    : null;
  const totalCycleSessions = resolution?.totalCycleSessions
    ?? (recordedCount(options?.group?.sessionCount) > 1
      ? recordedCount(options?.group?.sessionCount)
      : (recordedCount(lesson.totalSessionsInPackage) > 1
        ? recordedCount(lesson.totalSessionsInPackage)
        : 4));
  if (resolution?.isPerLesson) return 1;
  const stored = recordedCount(lesson.sessionNumber);
  if (stored >= 1) {
    // Clamp into range (e.g. the bundle size changed after the number was stored).
    return (((stored - 1) % totalCycleSessions) + totalCycleSessions) % totalCycleSessions + 1;
  }
  if (resolution && resolution.sessionNumber >= 1) return resolution.sessionNumber;
  return 1;
};

/**
 * Assigns a session number to a lesson that has none yet (new auto-generated
 * or manually created lesson, legacy row). Rule: one more than the stored
 * number of the chronologically previous active lesson in the same scope
 * (wrapping 8 -> 1), so a new lesson always continues the sequence the
 * teacher already sees — it never renumbers anything that exists.
 *
 * Review 2026-12-14 (#12): the conflict check is scoped to the CURRENT
 * cycle window around the insertion point (the consecutive stored-number
 * chain before/after it), never to all history. The old global used-set
 * meant every number was "taken" in a mature group, so continuation was
 * always defeated and the chronological probe decided — duplicating a
 * number after a cancel-compaction or a manual re-anchor moved the
 * stored sequence away from the probe. Numbers legitimately repeat
 * every cycle; only a duplicate INSIDE the current cycle is a conflict.
 * Cancelled lessons are out of scope, so a cancelled lesson's freed
 * number is exactly what a replacement/following lesson takes
 * (Abdo 2026-12-11). Only when the candidate duplicates a number in
 * the current window (backfill between two numbered lessons) does the
 * smallest number unused in that window win; a full window means the
 * candidate starts the next cycle and is returned as-is.
 */
export const assignSessionNumberForNewLesson = (
  newLesson: Partial<Lesson>,
  allLessons: Lesson[],
  options?: LessonCycleOptions
): number => {
  const probe = resolveLessonCycleNumber(newLesson, allLessons, options);
  if (probe.isPerLesson) return 1;
  const totalCycleSessions = probe.totalCycleSessions;
  const safeAll = Array.isArray(allLessons) ? allLessons : [];
  const scope = safeAll
    .filter(l => l && !isGoneLessonRow(l) && normToken(l.status) !== 'cancelled' && doesLessonMatchScope(l, newLesson, options)) // R31
    .sort(compareLessonsChronologically);
  const storedNum = (l: Partial<Lesson>): number => {
    const n = recordedCount(l.sessionNumber);
    return n >= 1 ? (((n - 1) % totalCycleSessions) + totalCycleSessions) % totalCycleSessions + 1 : 0;
  };
  const successor = (n: number) => (n % totalCycleSessions) + 1;
  const predecessor = (n: number) => (((n - 2) % totalCycleSessions) + totalCycleSessions) % totalCycleSessions + 1;

  // Insertion point in the chronological scope list.
  let insertIdx = scope.findIndex(
    l => trimId(l.id) !== trimId(newLesson.id) && compareLessonsChronologically(l, newLesson as Lesson) >= 0
  );
  if (insertIdx === -1) insertIdx = scope.length;

  // Chronologically previous / next active lessons with a stored number.
  let prevIdx = -1;
  for (let i = insertIdx - 1; i >= 0; i--) {
    if (trimId(scope[i].id) === trimId(newLesson.id)) continue;
    if (storedNum(scope[i]) >= 1) { prevIdx = i; break; }
  }
  let nextIdx = -1;
  for (let i = insertIdx; i < scope.length; i++) {
    if (trimId(scope[i].id) === trimId(newLesson.id)) continue;
    if (storedNum(scope[i]) >= 1) { nextIdx = i; break; }
  }
  const prevStored = prevIdx >= 0 ? storedNum(scope[prevIdx]) : null;

  // Current-cycle window: walk the consecutive chain backwards from the
  // previous lesson and forwards from the next lesson. The chain breaks
  // at a gap (cancelled/pruned/re-anchored boundary), so earlier cycles
  // never pollute the conflict set.
  const windowUsed = new Set<number>();
  if (prevIdx >= 0) {
    let expected = prevStored!;
    for (let i = prevIdx; i >= 0; i--) {
      if (trimId(scope[i].id) === trimId(newLesson.id)) continue;
      const n = storedNum(scope[i]);
      if (n !== expected || windowUsed.has(n)) break;
      windowUsed.add(n);
      if (windowUsed.size >= totalCycleSessions) break;
      expected = predecessor(n);
    }
  }
  if (nextIdx >= 0) {
    let expected = storedNum(scope[nextIdx]);
    for (let i = nextIdx; i < scope.length; i++) {
      if (trimId(scope[i].id) === trimId(newLesson.id)) continue;
      const n = storedNum(scope[i]);
      if (n !== expected || windowUsed.has(n)) break;
      windowUsed.add(n);
      if (windowUsed.size >= totalCycleSessions) break;
      expected = successor(n);
    }
  }

  if (prevStored !== null) {
    const candidate = successor(prevStored);
    // Continuation wins unless it duplicates inside the current cycle
    // window; a full window means the candidate opens the next cycle.
    if (!windowUsed.has(candidate) || windowUsed.size >= totalCycleSessions) {
      return candidate;
    }
  } else if (probe.sessionNumber >= 1 && !windowUsed.has(probe.sessionNumber)) {
    return probe.sessionNumber;
  }
  for (let n = 1; n <= totalCycleSessions; n++) {
    if (!windowUsed.has(n)) return n;
  }
  if (prevStored !== null) return successor(prevStored);
  return probe.sessionNumber >= 1 ? probe.sessionNumber : 1;
};

/**
 * Re-calculates and synchronizes sessionNumber and totalSessionsInPackage across all
 * non-deleted, non-cancelled lessons of the same group (or private student) in chronological order.
 */
export const resequenceScheduledLessonsAfterChange = (
  allLessons: Lesson[],
  changedLesson: Partial<Lesson> | null | undefined,
  options?: {
    group?: Partial<Group> | null;
    student?: { id?: string; name?: string; groupId?: string; paymentPlan?: string; bundleSize?: number } | null;
    students?: Array<{ id: string; name: string; groupId?: string; paymentPlan?: string; bundleSize?: number }>;
    wrapMutation?: <T>(item: T) => T;
    // UNIFIED numbering (2026-12-11): ONLY the explicit manual correction
    // (setLessonSessionNumberAnchor) may re-derive numbers — it rewrites the
    // anchor lesson and every lesson after it from the new anchor, so the
    // tail follows the teacher's correction. Every automatic caller omits
    // this and gets the sticky behaviour. Never pass it from a cancel,
    // delete, restore, reschedule, move, sync or auto-generation path.
    rederiveFromAnchor?: boolean;
    // CANCEL COMPACTION (2026-12-11, Abdo's correction): the inverse of a
    // cancel. updateLesson passes this when a previously-cancelled lesson
    // is re-activated (previousStatus === 'cancelled' + new status): the
    // lesson takes its old number back and the tail shifts back UP by one,
    // so the sequence returns exactly to its pre-cancel state. A plain
    // restore of a soft-deleted lesson never passes this (delete never
    // shifted anything, so there is nothing to shift back).
    uncancelShiftUp?: boolean;
    // Team2 2026-12-22: a NEW lesson inserted mid-cycle (extra
    // revision lesson, makeup for a cancelled slot whose tail
    // already compacted) is the same shape as an un-cancel: it
    // takes the number its chronological neighbours imply and the
    // tail shifts up one. Without it assign gave the extra lesson
    // the smallest unused number (6/8 sitting third) or a duplicate
    // (3/4 twice in a full cycle). addLesson passes this for every
    // created lesson; the guard below shifts ONLY when the next
    // active lesson already holds the inserted number, so a
    // gap-fill (next = successor), an append, and an existing-lesson
    // duplicate return are all untouched.
    insertShiftUp?: boolean;
    // Team10 replacement 2026-12-21: the pivot was ALREADY cancelled
    // before this update (reschedule/re-cancel/group-move of a
    // cancelled lesson, or cancel+group-move seen from the NEW
    // group) — its number was freed at the original cancel, so
    // compaction must not run again from the new slot. Caller-known
    // fact only; resequence cannot distinguish it from a fresh
    // cancel by shape alone.
    suppressCancelCompaction?: boolean;
    // Review20 pass10 core #1: a group edit must not rewrite a manual
    // makeup's package size / session number (the sync map already
    // exempts manual lessons; resequence right after it undid that
    // for totalSessionsInPackage). Pass11 core #3: explicit manual
    // lessons (isAutoGenerated === false) are now preserved by
    // DEFAULT at every caller; this flag additionally preserves
    // legacy rows whose flag is undefined (updateGroup / generator).
    preserveNonAutoTotals?: boolean;
    // Pass12 core #2 + confirm-core P3: past lessons keep the
    // package total they were taught under (a cycle 4 -> 8 change
    // must not rewrite history to "x of 8"). Preservation is the
    // DEFAULT inside this helper (like Fix11's manual rule) — only
    // the boot caller passed todayStr, so every cancel/move/delete/
    // complete/restore/sync resequence rewrote past scheduled
    // lessons to the current cycle. Callers may still pass todayStr
    // to pin "today" (boot heal / tests); omitted = local today.
    // Completed lessons preserve their total at every caller.
    todayStr?: string;
  }
): Lesson[] => {
  if (!changedLesson || !Array.isArray(allLessons) || allLessons.length === 0) return allLessons;

  const grp = options?.group;
  const st = options?.student;
  const wrap = options?.wrapMutation || (<T>(item: T) => item);

  const scopeIndices: number[] = [];

  for (let idx = 0; idx < allLessons.length; idx++) {
    const l = allLessons[idx];
    if (!l || isGoneLessonRow(l) || normToken(l.status) === 'cancelled') continue; // R31
    if (doesLessonMatchScope(l, changedLesson, { group: grp, student: st, students: options?.students })) {
      scopeIndices.push(idx);
    }
  }

  if (scopeIndices.length === 0) return allLessons;

  scopeIndices.sort((idxA, idxB) => compareLessonsChronologically(allLessons[idxA], allLessons[idxB]));

  const sampleLesson = allLessons[scopeIndices[0]] || changedLesson;
  const isPerLesson = Boolean(
    isGroupPerLesson(grp) ||
    (!grp && st && (normToken(st.paymentPlan) === 'per_lesson' /* round19 */ || recordedCount(st.bundleSize) === 1)) ||
    (!grp && !st && recordedCount(sampleLesson?.totalSessionsInPackage) === 1)
  );

  const totalCycleSessions = isPerLesson
    ? 1
    : recordedCount(grp?.sessionCount) > 1
      ? recordedCount(grp?.sessionCount)
      : recordedCount(st?.bundleSize) > 1
        ? recordedCount(st?.bundleSize)
        : recordedCount(sampleLesson?.totalSessionsInPackage) > 1
          ? recordedCount(sampleLesson?.totalSessionsInPackage)
          : 4;

  // UNIFIED numbering (2026-12-11): STICKY resequence. A lesson that already
  // has a valid stored sessionNumber keeps it — deleting, restoring or
  // rescheduling a neighbouring lesson, a partial list, or a lost anchor
  // must never move it. Only lessons with NO stored number (newly created /
  // legacy rows) get one, continuing from the previous lesson's stored
  // number. The anchor/starting formula is only the fallback inside
  // assignSessionNumberForNewLesson, never a rewrite.
  // EXCEPTION 1 — rederiveFromAnchor (explicit manual correction only): the
  // anchor lesson and every lesson after it are re-derived from the new
  // anchor, so the tail follows the teacher's correction. Lessons BEFORE
  // the anchor are never touched (history stays as it was).
  // EXCEPTION 2 — CANCEL COMPACTION (Abdo 2026-12-11: "لو الحصة رقم 3
  // اتلغت ف إللي بعدها هتبقى 3 بردوا مش 4"): cancelling a lesson FREES its
  // number. A cycle is S DELIVERED sessions, so the whole tail after the
  // cancelled lesson shifts down by one — the next lesson takes the freed
  // number, the cycle boundary moves one lesson later, and every later
  // cycle shifts with it (exactly the engine's continuous-active-count
  // rule, TEST B/C/I). This is the ONE automatic rewrite: it is detected
  // from the changed lesson itself (status 'cancelled'), so the
  // cancelLesson / updateLesson paths need no flag. It is idempotent —
  // re-running it on an already compacted tail changes nothing.
  // EXCEPTION 3 — uncancelShiftUp (explicit flag from updateLesson only):
  // the exact inverse — the re-activated lesson takes its old number back
  // and the tail is re-derived with it counted, so the sequence returns
  // exactly to its pre-cancel state.
  //
  // How the tail is re-derived: walk the predecessor chain (stored numbers
  // must be consecutive predecessors) to find where this cycle starts and
  // how many ACTIVE lessons precede the pivot inside the cycle. Then every
  // active lesson after the pivot gets advance(cycleStart, activeCount-1),
  // where activeCount counts ACTIVE lessons from the cycle start. The
  // (cycleStart, activeBefore) pair is invariant to where the chain breaks
  // (pruned history, legacy gap): starting one lesson later moves the
  // start number one step ahead AND drops activeBefore by one, and the two
  // offsets cancel exactly — so the numbers come out right even on a
  // pruned list. A lesson with no stored number is skipped here (the main
  // loop fills it via the assign helper, which continues from the shifted
  // numbers). A manual anchor does NOT stop the shift: the anchor pin goes
  // stale when a cancel happens before it (noted in the record) — stopping
  // would duplicate a number instead.
  const rederive = Boolean(options?.rederiveFromAnchor);
  const advanceNum = (n: number, steps: number) => (((n - 1 + steps) % totalCycleSessions) + totalCycleSessions) % totalCycleSessions + 1;
  const clampNum = (n: number) => (((n - 1) % totalCycleSessions) + totalCycleSessions) % totalCycleSessions + 1;
  const validStoredNum = (l: Partial<Lesson> | null | undefined): number => {
    if (!l) return 0;
    const n = recordedCount(l.sessionNumber);
    return n >= 1 ? clampNum(n) : 0;
  };

  // shiftOverrides: allLessons index -> new sessionNumber, for the tail
  // lessons rewritten by a cancel compaction or an un-cancel shift-up.
  const shiftOverrides = new Map<number, number>();
  // Review22 P2: a one-off makeup (totalSessionsInPackage === 1, e.g.
  // 3/1) or a non-auto lesson on its OWN package size (total differs
  // from the group cycle) never consumed a cycle number — cancel
  // compaction must neither renumber it nor count it as active, and
  // un-cancel is the exact inverse. Counting it made the makeup take
  // the freed number and shifted the real tail one short.
  const isOutsideCycle = (l: Partial<Lesson> | null | undefined): boolean => {
    if (!l) return false;
    const total = recordedCount(l.totalSessionsInPackage);
    if (total === 1) return true;
    return l.isAutoGenerated === false && total > 1 && total !== totalCycleSessions;
  };
  if (!rederive && !isPerLesson && !isOutsideCycle(changedLesson as Partial<Lesson>)) {
    const isCancel = !options?.suppressCancelCompaction && !isGoneLessonRow(changedLesson) && normToken(changedLesson.status) === 'cancelled'; // R31
    const isInsert = Boolean(options?.insertShiftUp) && normToken(changedLesson.status) !== 'cancelled' && !isGoneLessonRow(changedLesson); // Team2
    const isUncancel = (Boolean(options?.uncancelShiftUp) || isInsert) && normToken(changedLesson.status) !== 'cancelled' && !isGoneLessonRow(changedLesson); // R31
    if (isCancel || isUncancel) {
      // Scope list WITH cancelled/deleted lessons (they still held
      // numbers in the cycle, so the backward chain below must see them).
      const scopeAllSorted: Lesson[] = allLessons
        .filter(l => l && doesLessonMatchScope(l, changedLesson, { group: grp, student: st, students: options?.students }))
        .sort(compareLessonsChronologically);
      const pivotId = (changedLesson as Partial<Lesson>).id;
      const storedPivotIdx = pivotId ? scopeAllSorted.findIndex(l => trimId(l.id) === trimId(pivotId)) : -1;
      // Team10 2026-12-21: cancel+move in one update — updateLesson
      // passes the pivot at its ORIGINAL slot while the stored row
      // already sits at the new date. Compaction must run from the
      // original position (the freed number is there), so a pivot
      // whose date/time differ from its stored row is positioned
      // virtually and the stored row itself is skipped everywhere.
      const storedPivot = storedPivotIdx >= 0 ? scopeAllSorted[storedPivotIdx] : undefined;
      const pivotMoved = Boolean(storedPivot && (
        (normalizeDateToISO(changedLesson.date || '') || changedLesson.date || '')
          !== (normalizeDateToISO(storedPivot.date || '') || storedPivot.date || '')
        || normalizeTime(changedLesson.time) !== normalizeTime(storedPivot.time)
      ));
      let pivotIdx = storedPivotIdx;
      if (pivotIdx === -1 || pivotMoved) {
        // Not in the list (e.g. a twin-prepended cancel) or virtual
        // original-slot pivot: it sits just BEFORE the first lesson
        // at-or-after its slot.
        const insertion = scopeAllSorted.findIndex(
          l => trimId(l.id) !== trimId(pivotId) && compareLessonsChronologically(l, changedLesson as Lesson) >= 0
        );
        pivotIdx = insertion === -1 ? scopeAllSorted.length - 1 : insertion - 1;
      }
      const predNum = (n: number) => (((n - 2) % totalCycleSessions) + totalCycleSessions) % totalCycleSessions + 1;
      const succNum = (n: number) => advanceNum(n, 1);
      // Immediate in-cycle neighbours (cancelled/outside-cycle rows
      // and the pivot's own stored row never decide the guard).
      const neighbour = (dir: -1 | 1): Lesson | undefined => {
        for (let j = pivotIdx + dir; j >= 0 && j < scopeAllSorted.length; j += dir) {
          const l = scopeAllSorted[j];
          if (!l || l.id === pivotId || normToken(l.status) === 'cancelled' || isOutsideCycle(l)) continue; // round19
          return l;
        }
        return undefined;
      };
      const prevRow = neighbour(-1);
      const nextRow = neighbour(1);
      const prevStored = validStoredNum(prevRow);
      const nextStored = validStoredNum(nextRow);
      const nextIsActiveStored = Boolean(nextRow && !isGoneLessonRow(nextRow) && nextStored >= 1); // R31
      let pivotNum = validStoredNum(changedLesson as Partial<Lesson>);
      // Team10: un-cancel+move reactivates the lesson at a NEW slot —
      // its old number belongs to the old position. When the tail has
      // not already compacted into that number (next !== pivot), the
      // pivot takes the number its new neighbours imply and the tail
      // shifts after it, instead of duplicating the old number.
      if (isUncancel && pivotNum >= 1
        && (!nextRow || (nextIsActiveStored && nextStored !== pivotNum))) {
        if (prevStored >= 1 && pivotNum !== succNum(prevStored)) pivotNum = succNum(prevStored);
        else if (!prevRow && pivotNum !== predNum(nextStored)) pivotNum = predNum(nextStored);
      }
      // Team2 insert: the inserted lesson's number comes from its
      // chronological neighbours, never from its stored assign
      // value (smallest-unused / duplicate — see insertShiftUp).
      if (isInsert && !options?.uncancelShiftUp) {
        if (prevStored >= 1) pivotNum = succNum(prevStored);
        else if (nextStored >= 1) pivotNum = predNum(nextStored);
      }
      // Legacy pivot with no stored number: derive it from its
      // neighbours so the freed/retaken number still shifts the tail
      // (previously compaction silently skipped and left a gap).
      if (pivotNum < 1) {
        pivotNum = prevStored >= 1 ? succNum(prevStored) : nextStored >= 1 ? predNum(nextStored) : 0;
      }
      // Team10 guard: a re-cancel / restore-of-cancelled / double
      // un-cancel, or a tail the teacher manually re-anchored after
      // the original transition, must not be re-derived — the old
      // code shifted it again and wiped the manual anchor. Evidence
      // the transition already happened (or the tail was re-anchored
      // around it): the next active lesson already holds the number
      // compaction would give it (cancel) / the successor an
      // un-cancel would restore, or the consecutive tail chain
      // already contains the pivot's number under another lesson.
      // A mere gap in stored numbers (pruned history, Fix11 shape:
      // 1, [2 cancelled], 4 in an 8-cycle) contains no such evidence
      // and still compacts. Inconclusive neighbours (deleted /
      // numberless next row) keep the previous behaviour.
      let tailChainContainsPivot = false;
      if (nextIsActiveStored && pivotNum >= 1) {
        let expected = nextStored;
        for (let j = pivotIdx + 1; j < scopeAllSorted.length; j++) {
          const l = scopeAllSorted[j];
          if (!l || l.id === pivotId || normToken(l.status) === 'cancelled' || isOutsideCycle(l)) continue; // round19
          const stored = validStoredNum(l);
          if (!stored || stored !== expected) break;
          if (stored === pivotNum) { tailChainContainsPivot = true; break; }
          expected = succNum(stored);
        }
      }
      // Team2 insert guard is strict: shift ONLY on a real duplicate
      // (next active lesson already holds the inserted number).
      // Gap-fill / append / existing-lesson returns never shift and
      // never rewrite the pivot's stored number.
      const shiftApplies = (isInsert && !options?.uncancelShiftUp)
        ? (nextIsActiveStored && nextStored === pivotNum)
        : !nextIsActiveStored || (isCancel
          ? nextStored !== pivotNum && (nextStored === succNum(pivotNum) || !tailChainContainsPivot)
          : nextStored === pivotNum || (nextStored !== succNum(pivotNum) && !tailChainContainsPivot));
      if (pivotNum >= 1 && shiftApplies) {
        if (isUncancel && storedPivot && validStoredNum(storedPivot) !== pivotNum) {
          const idx = allLessons.indexOf(storedPivot);
          if (idx >= 0) shiftOverrides.set(idx, pivotNum);
        }
        let cycleStartNum = pivotNum;
        let activeBefore = 0;
        for (let j = pivotIdx - 1; j >= 0; j--) {
          // The pivot's own stored row (virtual original-slot pivot)
          // and outside-cycle makeups never break/count in the chain.
          if (trimId(scopeAllSorted[j]?.id) === trimId(pivotId) || isOutsideCycle(scopeAllSorted[j])) continue;
          const stored = validStoredNum(scopeAllSorted[j]);
          if (!stored || stored !== predNum(cycleStartNum)) break;
          cycleStartNum = stored;
          const prev = scopeAllSorted[j];
          // Review 2026-12-15 P1-7: a DELETED lesson still occupies its
          // stored number (delete never renumbered the tail), so it
          // counts here — excluding it shifted the tail by two and
          // duplicated a session number. Only cancelled frees a number.
          if (prev && normToken(prev.status) !== 'cancelled') activeBefore++; // round19
        }
        // The pivot itself counts as an active lesson only on un-cancel
        // (it is re-activated); on cancel it is excluded from the count.
        let activeSeen = activeBefore + (isUncancel ? 1 : 0);
        for (let j = pivotIdx + 1; j < scopeAllSorted.length; j++) {
          const l = scopeAllSorted[j];
          if (!l || l.id === pivotId || normToken(l.status) === 'cancelled') continue; // round19
          // Outside-cycle makeup: not counted, never renumbered.
          if (isOutsideCycle(l)) continue;
          activeSeen++;
          if (isGoneLessonRow(l)) continue; // occupies its number, never rewritten (P1-7) R31
          const stored = validStoredNum(l);
          if (!stored) continue;
          const next = advanceNum(cycleStartNum, activeSeen - 1);
          const idx = allLessons.indexOf(l);
          if (idx >= 0 && next !== stored) shiftOverrides.set(idx, next);
        }
      }
    }
  }
  let anchorPos = scopeIndices.length;
  if (rederive) {
    for (let i = 0; i < scopeIndices.length; i++) {
      if (compareLessonsChronologically(allLessons[scopeIndices[i]], changedLesson as Lesson) >= 0) {
        anchorPos = i;
        break;
      }
    }
  }
  let result: Lesson[] | null = null;
  const working: Lesson[] = [...allLessons];
  // Confirm-core P3: resolve "today" once, defaulting internally so
  // past-preservation never depends on the caller passing todayStr.
  const effectiveTodayStr = options?.todayStr || formatLocalDate();

  for (let sequenceIndex = 0; sequenceIndex < scopeIndices.length; sequenceIndex++) {
    const idx = scopeIndices[sequenceIndex];
    const l = working[idx];
    // Pass11 core #3: preservation is the default for explicit
    // manual lessons — only 2 of ~17 callers passed the opt-in
    // flag, so any unrelated cancel/move/delete/complete/restore
    // reset a makeup's package size (and per-lesson forcing reset
    // it to 1/1). Legacy undefined rows keep the old behaviour
    // unless the caller passes the flag (named partial, pass10).
    const preserveNonAuto = l.isAutoGenerated === false
      || (Boolean(options?.preserveNonAutoTotals) && !l.isAutoGenerated);
    // Pass12 core #2 + confirm-core P3: history keeps its own
    // total/number at EVERY caller — completed always, past
    // (date < today, incl. still-'scheduled' held lessons) by
    // default via effectiveTodayStr. Today/future auto lessons
    // still normalize to the current cycle below.
    const preserveHistorical = normToken(l.status) === 'completed' // round19
      || (normalizeDateToISO(l.date) || l.date || '') < effectiveTodayStr;
    const storedValid = !isPerLesson
      && recordedCount(l.sessionNumber) >= 1
      && (preserveNonAuto || preserveHistorical || recordedCount(l.sessionNumber) <= totalCycleSessions);
    // Sandbox 2026-12-22: a quick row inside any scope stays 1/1 —
    // resequence used the scope's cycle total (default 4) for it,
    // rewriting a one-off quick lesson to x/4.
    const isQuickRow = isQuickLessonRow(l);
    const sessionNumber = isQuickRow
      ? 1
      : isPerLesson
      ? ((preserveNonAuto || preserveHistorical) && recordedCount(l.sessionNumber) >= 1
        ? recordedCount(l.sessionNumber)
        : 1)
      : shiftOverrides.has(idx)
        ? shiftOverrides.get(idx)!
        : (rederive && sequenceIndex >= anchorPos)
          ? calculateSequentialSessionNumber(l, working, {
            group: grp,
            student: st,
            students: options?.students
          })
          : storedValid
            ? recordedCount(l.sessionNumber)
            : assignSessionNumberForNewLesson(l, working, {
              group: grp,
              student: st,
              students: options?.students
            });

    const effectiveTotal = isQuickRow
      ? 1
      : (preserveNonAuto || preserveHistorical) && recordedCount(l.totalSessionsInPackage) >= 1
      ? recordedCount(l.totalSessionsInPackage)
      : totalCycleSessions;
    if (
      l.sessionNumber !== sessionNumber ||
      l.totalSessionsInPackage !== effectiveTotal
    ) {
      if (!result) {
        result = [...allLessons];
      }
      const written = wrap({
        ...l,
        sessionNumber,
        totalSessionsInPackage: effectiveTotal,
      });
      result[idx] = written;
      working[idx] = written;
    }
  }

  return result || allLessons;
};

// Perf 2026-12-22: normalizeTime builds regexes/dictionaries per call
// (~40us) and runs per lesson row in every calendar/home projection.
// Canonical HH:MM (the stored form) takes a fast path; other spellings
// are cached by raw string (bounded).
const normalizeTimeCache = new Map<string, string>();
export const normalizeTime = (t?: string): string => {
  if (!t || typeof t !== 'string') return '';
  const fast = /^\s*(\d{1,2}):(\d{1,2})(?::(\d{1,2}))?\s*$/.exec(t);
  if (fast) {
    const h = parseInt(fast[1], 10); const m = parseInt(fast[2], 10);
    const sec = fast[3] === undefined ? 0 : parseInt(fast[3], 10);
    if (h > 23 || m > 59 || sec > 59) return '';
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }
  const cachedTime = normalizeTimeCache.get(t);
  if (cachedTime !== undefined) return cachedTime;
  const outTime = normalizeTimeSlow(t);
  if (normalizeTimeCache.size >= 512) normalizeTimeCache.clear();
  normalizeTimeCache.set(t, outTime);
  return outTime;
};
const normalizeTimeSlow = (t: string): string => {
  // R47: bare noon/midnight words read as no time (the suffix rules
  // below need an hour in front of them).
  if (/^(noon|midday|الضهر|الظهر)$/i.test(t.trim())) return '12:00';
  if (/^(midnight|منتصف الليل)$/i.test(t.trim())) return '00:00';
  // Tenth review P2: Arabic-Indic / Eastern digits and Arabic period
  // words (٣:٠٠ م, 3:00 مساءً) must parse like their Latin forms —
  // chronological ordering and overlap checks read this output.
  const clean = t.trim()
    .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/：/g, ':')
    .replace(/^(12|اتناشر|الثانية عشرة)\s+(بالليل|في الليل|at night)$/i, '12 am') // R47 12 بالليل is midnight, read noon
    .replace(/^twelve\s+at night$/i, 'twelve am') // R47
    .replace(/\s*(صباحاً|صباحا|صباح|الصبح|في الصبح|الفجر|in the morning|mitternachts)\s*$/i, ' am') // R47 الصبح/in-the-morning/mitternachts
    // R43: بالليل/ظهرا/بعد الضهر/in the evening/at night read as no
    // time — the lesson vanished from slot/overlap math.
    .replace(/\s*(مساءً|مساءا|مساء|بالليل|في الليل|ظهراً|ظهرا|بعد الضهر|بعد الظهر|in the evening|in the afternoon|at night|mittags)\s*$/i, ' pm') // R47 afternoon/mittags
    // R44: noon/midnight/الضهر/منتصف الليل + German abends/morgens.
    .replace(/\s*(noon|midday|الضهر|الظهر)\s*$/i, ' pm') // R45 midday
    .replace(/\s*(midnight|منتصف الليل)\s*$/i, ' am')
    .replace(/\s*(abends|nachmittags)\s*$/i, ' pm')
    .replace(/\s*(morgens|vormittags)\s*$/i, ' am')
    .replace(/^الساعة\s+/i, '') // R43: 'الساعة ٨ ونص بالليل'
    // R46: '8 pm sharp'/'eight sharp pm'/'punkt acht'/'ثمانية
    // بالضبط مساء'/'8:15 Uhr abends' read as no time.
    .replace(/\s+sharp(?=\s+(?:am|pm)$|$)/i, '')
    .replace(/\s+بالضبط(?=\s|$)/i, '')
    .replace(/^(?:punkt|genau)\s+/i, '')
    .replace(/\s+uhr(?=\s+(?:am|pm)$)/i, '')
    // R42: '20:30 Uhr', '20h30'/'8h30pm' and dot '8.30pm'/'20.30'
    // read as no time — the lesson vanished from slot/overlap math.
    .replace(/\s*uhr\s*$/i, '')
    .replace(/^(\d{1,2})h(\d{1,2})?/i, (_m, h, m) => `${h}:${(m || '00').padStart(2, '0')}`)
    .replace(/^(\d{1,2})\.(\d{2})(?=\s*(?:a\.?m\.?|p\.?m\.?|ص|م)?$)/i, '$1:$2');
  // R42: Egyptian fraction times ('٨ ونص مساء', '9 إلا ربع مساء').
  // R43: ونصف/و نصف, وتلت (20 past) and إلا تلت (20 to) likewise.
  const frac42 = clean.match(/^(\d{1,2})\s+(ونص|ونصف|والنص|والنصف|و\s+نصف|وربع|وتلت|وخمسة\s+وعشرين|وخمسة\s+وتلاتين|وخمسة|وخمس\s+دقايق|وعشرين(?:\s+دقيقة)?|وعشرة|وعشر\s+دقايق|إلا\s+ربع|الا\s+ربع|إلا\s+تلت|الا\s+تلت|إلا\s+خمسة\s+وعشرين|الا\s+خمسة\s+وعشرين|إلا\s+خمسة|الا\s+خمسة|إلا\s+عشرة\s+دقايق|الا\s+عشرة\s+دقايق|إلا\s+عشر\s+دقايق|الا\s+عشر\s+دقايق)(?:\s+(am|pm|ص|م))?$/i); // R44 إلا خمسة/وخمسة R46 compound minutes
  if (frac42) {
    let h = parseInt(frac42[1], 10);
    const f44 = frac42[2];
    const mins = /نص/.test(f44) ? 30 : f44.startsWith('وربع') ? 15
      : f44.startsWith('وخمسة وعشرين') ? 25 : f44.startsWith('وخمسة وتلاتين') ? 35
      : f44.startsWith('وعشرين') ? 20
      : f44.startsWith('وتلت') ? 20 : /^وخمس/.test(f44) ? 5 : /^وعشر/.test(f44) ? 10
      : f44.includes('خمسة وعشرين') ? 35
      : f44.includes('تلت') ? 40 : f44.includes('خمس') ? 55 : f44.includes('عشر') ? 50 : 45; // R46
    if (mins >= 40 || /^(إلا|الا)/.test(f44)) h -= 1; // R46 إلا خمسة وعشرين = :35 of prev hour
    const period = (frac42[3] || '').toLowerCase();
    if (period) {
      if (h > 12 || h < 0) return '';
      if ((period === 'pm' || period === 'م') && h < 12) h += 12;
      if ((period === 'am' || period === 'ص') && h === 12) h = 0;
    } else if (h < 0 || h > 23) return '';
    return `${String(h).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
  }
  // R43: English word times ('half past eight pm', 'quarter to
  // nine pm') read as no time.
  const word43 = clean.match(/^(half|quarter)\s+(past|to|after)\s+(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?:\s+(am|pm))?$/i);
  if (word43) {
    const hours43: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
    let h = hours43[word43[3].toLowerCase()];
    const mins = word43[1].toLowerCase() === 'half' ? 30 : word43[2].toLowerCase() !== 'to' ? 15 : 45; // R44 quarter after
    if (mins === 45) h -= 1;
    const period = (word43[4] || '').toLowerCase();
    if (period === 'pm' && h < 12) h += 12;
    if (period === 'am' && h === 12) h = 0;
    if (h < 0) h += 12;
    return `${String(h).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
  }

  // R44: German halb/viertel/Uhr, Arabic word-hour, English
  // ten-past/hour-minute word times read as no time.
  const deHour44: Record<string, number> = { eins: 1, ein: 1, zwei: 2, drei: 3, vier: 4, 'fünf': 5, fuenf: 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, elf: 11, 'zwölf': 12, zwoelf: 12, dreizehn: 13, vierzehn: 14, 'fünfzehn': 15, sechzehn: 16, siebzehn: 17, achtzehn: 18, neunzehn: 19, zwanzig: 20, einundzwanzig: 21, zweiundzwanzig: 22, dreiundzwanzig: 23, vierundzwanzig: 24 };
  const deMin44: Record<string, number> = { null: 0, 'fünf': 5, zehn: 10, 'fünfzehn': 15, zwanzig: 20, 'fünfundzwanzig': 25, 'dreißig': 30, dreissig: 30, 'fünfunddreißig': 35, vierzig: 40, 'fünfundvierzig': 45, 'fünfzig': 50, 'fünfundfünfzig': 55 };
  const apply44 = (h: number, mins: number, period: string): string => {
    if (h < 0) h += 12;
    if (period === 'pm' && h < 12) h += 12;
    if (period === 'am' && h === 12) h = 0;
    if (h < 0 || h > 23 || mins > 59) return '';
    return `${String(h).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
  };
  const deWord44 = Object.keys(deHour44).join('|');
  const halb44 = clean.match(new RegExp(`^(halb|dreiviertel|viertel\\s+nach|viertel\\s+vor)\\s+(\\d{1,2}|${deWord44})(?:\\s+(am|pm))?$`, 'i')); // R45 dreiviertel
  if (halb44) {
    const hour = /^\d/.test(halb44[2]) ? parseInt(halb44[2], 10) : deHour44[halb44[2].toLowerCase()];
    const kind = halb44[1].toLowerCase();
    return apply44(kind.includes('nach') ? hour : hour - 1, kind === 'halb' ? 30 : kind.includes('nach') ? 15 : 45, (halb44[3] || '').toLowerCase());
  }
  // R45: German 'zwanzig nach acht' / 'zehn vor neun' read as no time.
  const nachVor45 = clean.match(new RegExp(`^(fünf|fuenf|zehn|zwanzig|fünfundzwanzig)\\s+(nach|vor)\\s+(\\d{1,2}|${deWord44})(?:\\s+(am|pm))?$`, 'i'));
  if (nachVor45) {
    const hour = /^\d/.test(nachVor45[3]) ? parseInt(nachVor45[3], 10) : deHour44[nachVor45[3].toLowerCase()];
    const mins = deMin44[nachVor45[1].toLowerCase()];
    const vor = nachVor45[2].toLowerCase() === 'vor';
    return apply44(hour - (vor ? 1 : 0), vor ? 60 - mins : mins, (nachVor45[4] || '').toLowerCase());
  }
  const uhr44 = clean.match(new RegExp(`^(\\d{1,2}|${deWord44})\\s+uhr(?:\\s+(\\d{1,2}|${Object.keys(deMin44).join('|')}))?(?:\\s+(am|pm))?$`, 'i'));
  if (uhr44) {
    const hour = /^\d/.test(uhr44[1]) ? parseInt(uhr44[1], 10) : deHour44[uhr44[1].toLowerCase()];
    const mins = !uhr44[2] ? 0 : /^\d/.test(uhr44[2]) ? parseInt(uhr44[2], 10) : deMin44[uhr44[2].toLowerCase()];
    return apply44(hour, mins, (uhr44[3] || '').toLowerCase());
  }
  // R46: bare German word-hour ('punkt acht abends' after the
  // punkt/genau strip) read as no time.
  const deAlone46 = clean.match(new RegExp(`^(${deWord44})\\s+(am|pm)$`, 'i'));
  if (deAlone46) return apply44(deHour44[deAlone46[1].toLowerCase()], 0, deAlone46[2].toLowerCase());
  const arHour44: Record<string, number> = { 'واحدة': 1, 'الأولى': 1, 'اتنين': 2, 'اثنين': 2, 'الثانية': 2, 'تلاتة': 3, 'ثلاثة': 3, 'الثالثة': 3, 'أربعة': 4, 'اربعة': 4, 'الرابعة': 4, 'خمسة': 5, 'الخامسة': 5, 'ستة': 6, 'السادسة': 6, 'سبعة': 7, 'السابعة': 7, 'تمانية': 8, 'ثمانية': 8, 'الثامنة': 8, 'تسعة': 9, 'التاسعة': 9, 'عشرة': 10, 'العاشرة': 10, 'حداشر': 11, 'الحادية عشرة': 11, 'اتناشر': 12, 'الثانية عشرة': 12 };
  // R45: word-hour + إلا عشرة/وعشرة/إلا خمسة/وخمسة/وتلت likewise.
  const ar44 = clean.match(new RegExp(`^(${Object.keys(arHour44).sort((a, b) => b.length - a.length).join('|')})(?:\\s+(ونص|ونصف|والنص|والنصف|وربع|وتلت|وخمسة\\s+وعشرين|وخمسة\\s+وتلاتين|وخمسة|وعشرين(?:\\s+دقيقة)?|وعشرة|وعشر\\s+دقايق|إلا\\s+ربع|الا\\s+ربع|إلا\\s+تلت|الا\\s+تلت|إلا\\s+خمسة\\s+وعشرين|الا\\s+خمسة\\s+وعشرين|إلا\\s+خمسة|الا\\s+خمسة|إلا\\s+عشرة\\s+دقايق|الا\\s+عشرة\\s+دقايق|إلا\\s+عشرة|الا\\s+عشرة|إلا\\s+عشر\\s+دقايق|الا\\s+عشر\\s+دقايق))?(?:\\s+(am|pm|ص|م))?$`, 'i'));
  if (ar44) {
    const frac = ar44[2] || '';
    const mins = /نص/.test(frac) ? 30 : frac.startsWith('وربع') ? 15
      : frac.startsWith('وخمسة وعشرين') ? 25 : frac.startsWith('وخمسة وتلاتين') ? 35
      : frac.startsWith('وعشرين') ? 20
      : frac.startsWith('وتلت') ? 20 : frac.startsWith('وخمس') ? 5 : /^وعشر/.test(frac) ? 10
      : frac.includes('خمسة وعشرين') ? 35
      : frac.includes('تلت') ? 40 : frac.includes('خمس') ? 55 : frac.includes('عشر') ? 50 : frac ? 45 : 0; // R46
    const period = (ar44[3] || '').toLowerCase();
    return apply44(arHour44[ar44[1]] - (mins >= 40 || /^(إلا|الا)/.test(frac) ? 1 : 0), mins, period === 'م' ? 'pm' : period === 'ص' ? 'am' : period);
  }
  const enHour44: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
  const enMin44: Record<string, number> = { five: 5, ten: 10, fifteen: 15, twenty: 20, 'twenty-five': 25, 'twenty five': 25, thirty: 30, 'thirty-five': 35, 'thirty five': 35, forty: 40, 'forty-five': 45, 'forty five': 45, fifty: 50, 'fifty-five': 55, 'fifty five': 55 };
  const past44 = clean.match(/^(five|ten|fifteen|twenty|twenty-five|twenty five|thirty)(?:\s+minutes)?\s+(past|to)\s+(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?:\s+(am|pm))?$/i); // R46 minutes-past/to
  if (past44) {
    const mins = enMin44[past44[1].toLowerCase()];
    const to = past44[2].toLowerCase() === 'to';
    return apply44(enHour44[past44[3].toLowerCase()] - (to ? 1 : 0), to ? 60 - mins : mins, (past44[4] || '').toLowerCase());
  }
  const en44 = clean.match(/^(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?:\s+(five|ten|fifteen|twenty|twenty-five|twenty five|thirty|thirty-five|thirty five|forty|forty-five|forty five|fifty|fifty-five|fifty five))?(?:\s+o['’]clock)?\s+(am|pm)$/i); // R45 o'clock
  if (en44) return apply44(enHour44[en44[1].toLowerCase()], en44[2] ? enMin44[en44[2].toLowerCase()] : 0, en44[3].toLowerCase());
  // Review23 round3: hour-only forms ("5 PM", "٥ م") returned raw, so
  // slot keys/sorts disagreed with the same slot written "17:00"
  // (parseTime already honoured them; normalizeTime did not).
  const ampmMatch = clean.replace(/\s+o['’]clock(?=\s+(?:a\.?m\.?|p\.?m\.?)$)/i, '').match(/^(\d{1,2})(?::(\d{1,2}))?(?::\d{1,2})?\s*(a\.?m\.?|p\.?m\.?|ص|م)$/i); // R45 digit o'clock
  if (ampmMatch) {
    let h = parseInt(ampmMatch[1], 10);
    // DiscoveryA: an out-of-range 12-hour time ('13:00 PM', '5:99 PM')
    // is not a time — returning it normalized let an invisible lesson
    // save at a slot no calendar can show.
    const period = ampmMatch[3].toLowerCase().replace(/\./g, '');
    // "0:30 AM" is 00:30 (imports write it); "0:30 PM" is not a time.
    if (h > 12 || (h < 1 && period !== 'am' && period !== 'ص')
      || parseInt(ampmMatch[2] || '0', 10) > 59) return '';
    const m = (ampmMatch[2] || '0').padStart(2, '0');
    if ((period === 'pm' || period === 'م') && h < 12) h += 12;
    if ((period === 'am' || period === 'ص') && h === 12) h = 0;
    return `${String(h).padStart(2, '0')}:${m}`;
  }
  const parts = clean.split(':');
  // Review21: "17:00:00" (seconds form from imports/sync) must read
  // as 17:00 — returning it raw broke every slot-key/time equality.
  if ((parts.length === 2 || parts.length === 3)
    && /^\d{1,2}$/.test(parts[0].trim()) && /^\d{1,2}$/.test(parts[1].trim())
    && (parts.length === 2 || /^\d{1,2}$/.test(parts[2].trim()))) {
    // DiscoveryA: '25:00' / '17:99' must not normalize into a slot.
    if (parseInt(parts[0], 10) > 23 || parseInt(parts[1], 10) > 59
      || (parts.length === 3 && parseInt(parts[2], 10) > 59)) return '';
    return `${parts[0].trim().padStart(2, '0')}:${parts[1].trim().padStart(2, '0')}`;
  }
  // Review23 round3: bare hour ("17" / "9") is that hour on the hour.
  if (/^\d{1,2}$/.test(clean)) {
    const h = parseInt(clean, 10);
    return h <= 23 ? `${String(h).padStart(2, '0')}:00` : '';
  }
  // Review23 round4: unrecognised junk ("abc") passed through raw, so
  // it sorted AFTER 23:00 in chronological compares while every other
  // corrupt time ("25:00") reads ''/first. Not a time is not a time.
  return '';
};

// Hang hunt 2026-12-23: pure, called per candidate in scope
// filters — cache by raw string (bounded, cleared whole).
const normalizeNameCache = new Map<string, string>();
export const normalizeName = (name?: string): string => {
  if (!name) return '';
  const hit = normalizeNameCache.get(name);
  if (hit !== undefined) return hit;
  const out = name.trim().toLowerCase().replace(/[_–—\-]+/g, ' ').replace(/\s+/g, ' ');
  if (normalizeNameCache.size >= 2048) normalizeNameCache.clear();
  normalizeNameCache.set(name, out);
  return out;
};

/**
 * Review18 #14: a group the teacher may still pick in add-lesson /
 * homework / set-link / start-lesson lists. Archived and soft-deleted
 * (tombstoned) groups are never selectable — picking one created a
 * lesson/homework/link for a group that no longer exists on the
 * filtered screens, so the record silently vanished.
 */
export function isSelectableGroup(
  group: { status?: string; deleted?: boolean } | null | undefined
): boolean {
  // Review23 round15: capitalised "Archived" was selectable.
  return Boolean(group) && !isGoneEntityRow(group); // R31 variant flags
}

export function filterSelectableGroups<T extends { status?: string; deleted?: boolean }>(
  groups: T[] | null | undefined
): T[] {
  return (groups || []).filter((g) => isSelectableGroup(g));
}

/**
 * Live finding 2026-12-22: the Add Lesson student dropdown showed
 * «-- المجموعة كلها (undefined) --» because `selectedGroup?.name` was
 * interpolated raw into a template literal — a missing selection (no
 * selectable groups yet, or the selected group archived/removed by
 * sync while the modal is open) or a legacy group record without a
 * name printed the literal text "undefined". Select labels are built
 * through these helpers so a missing name/grade/type degrades to a
 * clean label, never "undefined"/"null"/blank segments.
 */
export const cleanSelectLabelName = (value: unknown): string => {
  const s = typeof value === 'string'
    ? value.trim()
    : (typeof value === 'number' && Number.isFinite(value) ? String(value) : '');
  return /^(undefined|null)$/i.test(s) ? '' : s;
};

/** [ar, en, de] labels for the "whole group" student-dropdown option. */
export function resolveWholeGroupOptionLabels(
  group: { name?: unknown } | null | undefined,
  studentCount: number
): [string, string, string] {
  if (!group) {
    return ['-- المجموعة كلها --', '-- Whole group --', '-- Gesamte Gruppe --'];
  }
  const name = cleanSelectLabelName(group.name);
  const count = Number.isFinite(studentCount)
    ? Math.max(0, Math.floor(studentCount)) : 0;
  const detail = name ? `${name} • ${count}` : `${count}`;
  return [
    `-- المجموعة كلها (${detail} طالب) --`,
    `-- Whole group (${detail} students) --`,
    `-- Gesamte Gruppe (${detail} Schüler) --`,
  ];
}

/** "Name (Grade • TYPE • extra)" with every missing segment omitted. */
export function resolveGroupOptionLabel(
  group: { name?: unknown; grade?: unknown; type?: unknown } | null | undefined,
  unnamedLabel: string,
  options?: { includeType?: boolean; extra?: string }
): string {
  const name = cleanSelectLabelName(group?.name) || unnamedLabel;
  const parts = [
    cleanSelectLabelName(group?.grade),
    options?.includeType ? cleanSelectLabelName(group?.type).toUpperCase() : '',
    cleanSelectLabelName(options?.extra),
  ].filter(Boolean);
  return parts.length ? `${name} (${parts.join(' • ')})` : name;
}

const checkOverlapInternal = (l1: any, l2: any, includeSameGroup: boolean) => {
  if (!l1 || !l2) return false;
  // Review18 #13: a soft-deleted lesson never conflicts — it blocked
  // saving a real lesson in its old slot with a phantom conflict.
  if (isGoneLessonRow(l1) || isGoneLessonRow(l2)) return false; // R31
  // Review23 round6: two distinct id-less lessons both had
  // id === undefined and read as "the same lesson" — a real
  // double-booking passed with no conflict warning.
  if (trimId(l1.id) && trimId(l1.id) === trimId(l2.id)) return false; // R31 padded id
  // Review21: same calendar day in different stored formats
  // (19.12.2026 vs 2026-12-19, zoned ISO) is the same day — raw
  // string equality hid real double-bookings.
  const overlapDate1 = normalizeDateToISO(String(l1.date || '')) || l1.date;
  const overlapDate2 = normalizeDateToISO(String(l2.date || '')) || l2.date;
  // Team09: adjacent days can still collide past midnight
  // (23:30+60m vs next-day 00:15) — only a >1 day gap is safe.
  const dayNumOf = (iso: any) => {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
    return m ? Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 86400000 : NaN;
  };
  const day1 = dayNumOf(overlapDate1);
  const day2 = dayNumOf(overlapDate2);
  if (Number.isFinite(day1) && Number.isFinite(day2)) {
    if (Math.abs(day1 - day2) > 1) return false;
  } else if (overlapDate1 !== overlapDate2) return false;
  
  // Completed and cancelled sessions have already concluded or been voided; they must NEVER trigger active schedule conflicts
  // Review23 round15: capitalised Completed/Cancelled raised a
  // phantom double-booking conflict.
  const isDone = (l: any) => normToken(l.status) === 'completed' || normToken(l.status) === 'cancelled'
    || normToken(l.report?.attendanceStatus) === 'completed';
  const isL1Done = isDone(l1);
  const isL2Done = isDone(l2);
  if (isL1Done || isL2Done) {
    return false;
  }

  // If both lessons belong to the exact same group, it's a duplicate record of the same group session, not a schedule conflict between different groups.
  // Review20 pass8 core #1: the generation/duration guards use the
  // including-same-group variant below — a locked/makeup lesson of the
  // SAME group surviving at a different time is a real second session
  // the teacher would double-book. Only the exact same slot (same
  // date+time duplicate record) stays exempt there.
  if (trimId(l1.groupId) && trimId(l2.groupId) && trimId(l1.groupId) !== 'quick_group' && trimId(l1.groupId) === trimId(l2.groupId)) {
    if (!includeSameGroup) return false;
    if (normalizeTime(l1.time) === normalizeTime(l2.time)) return false;
  }

  // Review19 #34: no week-A/week-B exemption here. This function only
  // reaches this point when both lessons share the SAME actual date
  // (different dates returned false above), so an A-tagged and a
  // B-tagged makeup lesson at the same date+time really do collide —
  // the old exemption silenced exactly that warning.

  const getMins = (t: string): number | null => {
    if (!t) return null;
    // 12h / Arabic-digit times go through normalizeTime first —
    // splitting raw "3:00 PM" read it as 03:00.
    const parts = normalizeTime(t).split(':').map(Number);
    const h = parts[0];
    const m = parts[1];
    // Discovery 2026-12-21: an unparseable/out-of-range time used to read
    // as 00:00, inventing a midnight conflict (and hiding the real one).
    if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 23 || m < 0 || m > 59) return null;
    return h * 60 + m;
  };
  const s1 = getMins(l1.time);
  const s2 = getMins(l2.time);
  if (s1 === null || s2 === null) return false;
  // A corrupt non-positive duration must not shrink the lesson to nothing
  // and hide a real double-booking; fall back to the standard hour.
  const durationOf = (l: any) => {
    const d = parseHumanNumber(l.durationMinutes); // R31 boolean/Arabic duration
    return Number.isFinite(d) && d > 0 ? Math.min(720, d) : 60; // Team09 cap
  };
  const abs1 = (Number.isFinite(day1) ? day1 * 1440 : 0) + s1;
  const abs2 = (Number.isFinite(day2) ? day2 * 1440 : 0) + s2;
  return abs1 < abs2 + durationOf(l2) && abs2 < abs1 + durationOf(l1);
};

export const checkOverlap = (l1: any, l2: any) => checkOverlapInternal(l1, l2, false);

/** Review20 pass8 core #1: overlap probe for lesson GENERATION and
 * duration lengthening, where a same-group surviving (locked/makeup)
 * lesson at a different time is a genuine conflict. Exact same
 * date+time duplicates, deleted/completed/cancelled stay exempt. */
export const checkOverlapIncludingSameGroup = (l1: any, l2: any) =>
  checkOverlapInternal(l1, l2, true);

/**
 * Review20 pass8 core #4: ONE locked/historical lesson definition for
 * every sweep and duration probe. The three divergent copies missed
 * in-progress lessons (lengthened unprobed), quizScore-only and
 * studentAttendance-only report locks, and paymentStatus:'paid'
 * (soft-deleted by a UI schedule edit although the generator sweep
 * preserved them). A locked lesson is never swept/regenerated and
 * must be probed before its duration is lengthened.
 */
export function isHistoricalOrLockedLesson(
  lesson: any,
  todayStr: string
): boolean {
  if (!lesson) return true;
  if (isGoneLessonRow(lesson)) return true; // R31
  const date = normalizeDateToISO(lesson.date) || lesson.date || '';
  // Review23 round3: a variant todayStr ("21.12.2026") made EVERY
  // ISO date compare "before today" — future standing lessons read
  // historical/locked and sweeps/regeneration skipped them.
  const todayIso = normalizeDateToISO(String(todayStr || '')) || todayStr;
  if (date && todayIso && date < todayIso) return true;
  if (normToken(lesson.status) !== 'scheduled') return true; // round16
  // Pass11-restored: an explicitly restored / pull-refresh-healed
  // lesson is teacher intent, like a manual makeup — every sweep
  // sharing this lock (refresh purge, archiveGroup, updateGroup,
  // generateGroupScheduleLessons, biweekly finder) must keep it
  // even while it still carries isAutoGenerated from before the
  // restore. Deleted/cancelled rows already returned true above,
  // so a later deliberate deletion is unaffected.
  if ((lesson as any).restoredAt) return true;
  // Pass10 core #2 / pass11 core #2 data terms live in
  // lessonCarriesTeacherData (scheduleUtils) since cross-fix P2-1,
  // shared with the stale-tombstone predicate and the projector.
  return lessonCarriesTeacherData(lesson);
}

/**
 * Review20 pass8 core #1: does a same-group lesson SURVIVE alongside a
 * newly generated one (so generation must not overlap it)? Locked
 * lessons and manually created/moved lessons (makeups — explicit
 * edits clear isAutoGenerated) survive; a lesson matching a current
 * schedule slot survives. A stale auto-generated unlocked lesson at
 * a non-slot time is sweep fodder from the schedule edit that moved
 * the slot — probing against it would block the very regeneration
 * that replaces it.
 */
export function isSurvivingSameGroupLesson(
  lesson: any,
  todayStr: string,
  matchesCurrentSlot: boolean
): boolean {
  if (!lesson || isGoneLessonRow(lesson)) return false; // R31
  if (matchesCurrentSlot) return true;
  if (!lesson.isAutoGenerated) return true;
  return isHistoricalOrLockedLesson(lesson, todayStr);
}

/**
 * Device bug 2026-12-18 twin: "group already handled a lesson today"
 * suppression in the rolling generator counted ANY completed/cancelled
 * lesson that date, so a cancelled lesson at the OLD time (16:00)
 * suppressed generating the moved slot (13:00) for today. Only a handled
 * lesson ON one of today's standing slots counts — including a standing
 * lesson moved to another time, whose auto id embeds the original slot
 * time (same rule as the projector, Army09 #2).
 */
export function isHandledLessonForSlotTimes(
  lesson: any,
  slotTimes: Set<string>,
  groupId: string,
  dateStr: string
): boolean {
  if (!lesson || isGoneLessonRow(lesson)) return false; // R31
  // Review23 round15: capitalised Completed was not "handled", so
  // the generator could re-create the slot.
  const handled = normToken(lesson.status) === 'completed' || normToken(lesson.status) === 'cancelled'
    || normToken(lesson.status) === 'in_progress' || Boolean(lesson.report?.attendanceStatus);
  if (!handled) return false;
  if (slotTimes.has(normalizeTime(lesson.time) || lesson.time)) return true;
  // Review23 round3: deterministic ids embed the ISO date — a
  // variant dateStr argument never matched the moved-lesson prefix.
  const autoPrefix = `l_auto_${trimId(groupId)}_${normalizeDateToISO(String(dateStr || '')) || dateStr}_`;
  if (typeof lesson.id === 'string' && lesson.id.startsWith(autoPrefix)) {
    const hhmm = lesson.id.slice(autoPrefix.length);
    if (/^\d{3,4}$/.test(hhmm)) {
      const movedFrom = normalizeTime(`${hhmm.slice(0, -2)}:${hhmm.slice(-2)}`);
      return slotTimes.has(movedFrom);
    }
  }
  return false;
}

export const isSameLessonTarget = (l1: any, l2: any, students?: any[], studentsById?: Map<string, any>): boolean => {
  if (!l1 || !l2) return false;
  // If both belong to the exact same group
  if (trimId(l1.groupId) && trimId(l2.groupId) && trimId(l1.groupId) !== 'quick_group' && trimId(l1.groupId) === trimId(l2.groupId)) {
    return true;
  }
  if (trimId(l1.groupId) && trimId(l2.groupId) && trimId(l1.groupId) !== 'quick_group' && trimId(l2.groupId) !== 'quick_group' && trimId(l1.groupId) !== trimId(l2.groupId)) {
    return false;
  }
  // If both belong to the exact same student ID (never merge by student name!)
  if (trimId(l1.studentId) && trimId(l2.studentId)) {
    return trimId(l1.studentId) === trimId(l2.studentId);
  }
  // Cross check if student belongs to the group
  const stId = trimId(l1.studentId) || trimId(l2.studentId);
  const grpId = trimId(l1.groupId) || trimId(l2.groupId);
  if (stId && grpId && grpId !== 'quick_group') {
    const st = studentsById ? (studentsById.get(stId) || [...studentsById.values()].find((x: any) => trimId(x?.id) === stId))
      : (Array.isArray(students) ? students.find(s => trimId(s.id) === stId) : undefined);
    if (st && trimId(st.groupId) === grpId) {
      return true;
    }
  }
  return false;
};

/**
 * R1-7 / N22 (third pass): effective online-ness — a GROUP lesson is online
 * only when BOTH the lesson and its group are online. A lesson mistyped
 * 'online' for an offline group (e.g. created before the quick-start modal
 * learned the group's type) must never show Grain/Zoom UI. A genuinely
 * online 1-on-1 (a studentId is set, even for a student of an offline
 * group) keeps it. Single source of truth for every surface that gates
 * Zoom UI on a lesson (LessonControlModal, timeline, reminder modal,
 * dispatch queue, queue message builders, tomorrow widget).
 */
export const isEffectivelyOnlineLesson = (lesson: any, targetGroup?: any): boolean => {
  if (!lesson) return false;
  const isUntargetedGroupLesson = Boolean(lesson.groupId && !lesson.studentId);
  return normToken(lesson.type) === 'online' && !(isUntargetedGroupLesson && normToken(targetGroup?.type) === 'offline');
};

export const areDuplicateLessons = (l1: any, l2: any, students?: any[], studentsById?: Map<string, any>): boolean => {
  if (!l1 || !l2 || (trimId(l1.id) && trimId(l1.id) === trimId(l2.id))) return false; // R31
  if (isGoneLessonRow(l1) || isGoneLessonRow(l2)) return false; // R31
  // N6 (third pass): a cancelled lesson must never be the authoritative twin
  // of a live lesson. A lesson re-created at a slot occupied by a cancelled
  // lesson is a new lesson, not a duplicate of the cancelled one — otherwise
  // the creation write's own dedupe keeps the cancelled record and destroys
  // the new lesson. Two cancelled lessons at one slot still dedupe.
  if ((normToken(l1.status) === 'cancelled') !== (normToken(l2.status) === 'cancelled')) return false;
  // Review21: see checkOverlapInternal — format-variant same day.
  const dupDate1 = normalizeDateToISO(String(l1.date || '')) || l1.date;
  const dupDate2 = normalizeDateToISO(String(l2.date || '')) || l2.date;
  if (dupDate1 !== dupDate2) return false;

  if (!isSameLessonTarget(l1, l2, students, studentsById)) return false;

  const t1 = normalizeTime(l1.time);
  const t2 = normalizeTime(l2.time);

  // Distinct non-overlapping times on the same date are separate lessons (e.g. 16:00 and 19:00),
  // even when both share sessionNumber === 1 (per-lesson groups or pre-resequencing).
  if (t1 && t2 && t1 !== t2) {
    if (normToken(l1.status) === 'completed' && normToken(l2.status) === 'completed') {
      return false;
    }
    return checkOverlap(l1, l2);
  }

  // Exact same normalized start time on the same date for the same target -> true duplicate
  if (t1 && t2 && t1 === t2) {
    return true;
  }

  // Both lack a valid start time
  if (!t1 && !t2) {
    const sameSession = Boolean(l1.sessionNumber && l2.sessionNumber && l1.sessionNumber === l2.sessionNumber);
    if (normToken(l1.status) === 'completed' && normToken(l2.status) === 'completed' && !sameSession) { // round19
      return false;
    }
    return true;
  }

  // One has a start time and one does not: never merge two distinct completed/cancelled lessons
  const hasEngagement = (l: any) =>
    normToken(l.status) === 'completed' ||
    normToken(l.status) === 'cancelled' ||
    Boolean(l.report?.attendanceStatus || l.report?.teacherNotes) ||
    (Number(l.amountPaid) || 0) > 0;
  if (hasEngagement(l1) && hasEngagement(l2)) {
    return false;
  }
  return Boolean(l1.sessionNumber && l2.sessionNumber && l1.sessionNumber === l2.sessionNumber);
};

/**
 * P20 (fifth-pass): N38's newer-wins rule, duplicated here instead of
 * imported from lessonPersistenceEngine.ts — that module imports
 * pickAuthoritativeLesson from this file, so importing it back would be
 * circular. Same semantics as `newerPaymentAmountWins` there: a strictly
 * newer side wins, but only with a non-zero amount, so a newer copy that
 * simply never recorded a payment cannot zero a recorded one; max() is
 * the tie-break when neither side is strictly newer.
 */
function newerPaymentAmountWins(
  existingAmount: number,
  incomingAmount: number,
  existingTs: number,
  incomingTs: number
): number {
  if (incomingTs > existingTs && incomingAmount > 0) return incomingAmount;
  if (existingTs > incomingTs && existingAmount > 0) return existingAmount;
  return Math.max(existingAmount, incomingAmount);
}

/**
 * P20: per-entry timestamp, same rule as `paymentEntryTimestamp` in
 * lessonPersistenceEngine.ts — an entry's own paidAt / updatedAt when
 * present, floored by the lesson record's updatedAt (a correction bumps
 * the lesson, so the entry cannot be older than the record that carries
 * it). Entries with no timestamp at all read the lesson timestamp.
 */
function paymentEntryTimestamp(
  entry: Record<string, any> | undefined | null,
  lessonTs: number
): number {
  const raw = (entry as any)?.paidAt ?? (entry as any)?.updatedAt;
  return Math.max(recordedStamp(raw), lessonTs); // R31 stamp shapes
}

export const pickAuthoritativeLesson = (l1: any, l2: any): { survivor: any; duplicate: any } => {
  const statusScore = (s: string) => {
    const t = normToken(s); // round19: variant status scores like canonical
    if (t === 'completed') return 100;
    if (t === 'cancelled') return 80;
    if (t === 'in_progress') return 60;
    if (t === 'pending_action') return 40;
    if (t === 'scheduled') return 20;
    return 0;
  };

  const hasPaidSP = (l: any) => {
    if (!l.studentPayments || typeof l.studentPayments !== 'object') return false;
    return Object.values(l.studentPayments).some((sp: any) => normToken(sp?.paymentStatus) === 'paid' || normToken(sp?.status) === 'paid'); // round19
  };

  const isL1Paid = normToken(l1.paymentStatus) === 'paid' || normToken(l1.report?.paymentStatus) === 'paid' || hasPaidSP(l1); // round19
  const isL2Paid = normToken(l2.paymentStatus) === 'paid' || normToken(l2.report?.paymentStatus) === 'paid' || hasPaidSP(l2); // round19

  // R31: grouped/Arabic amountPaid scored 0, boolean invented paid
  // points; numeric-string/seconds updatedAt read as epoch 0.
  const score1 = statusScore(l1.status) + (l1.report ? 50 : 0) + (recordedMoney(l1.amountPaid) > 0 ? 30 : 0) + (isL1Paid ? 80 : 0);
  const score2 = statusScore(l2.status) + (l2.report ? 50 : 0) + (recordedMoney(l2.amountPaid) > 0 ? 30 : 0) + (isL2Paid ? 80 : 0);

  const t1 = recordedStamp(l1.updatedAt);
  const t2 = recordedStamp(l2.updatedAt);
  // 2026-12-19: a live explicitly-restored / pull-refresh-healed
  // row must never lose dedupe to a deleted twin (same id or same
  // slot) — the deleted copy's report/paid score or newer stamp
  // silently re-deleted the healed standing lesson on the next
  // storage write, with no audit entry.
  const l1RestoredLive = !isGoneLessonRow(l1) && goneStamp((l1 as any).restoredAt);
  const l2RestoredLive = !isGoneLessonRow(l2) && goneStamp((l2 as any).restoredAt);
  const l1Wins = (l1RestoredLive && isGoneLessonRow(l2)) ? true
    : (l2RestoredLive && isGoneLessonRow(l1)) ? false
    : score1 > score2 || (score1 === score2 && t1 >= t2);

  let survivor = l1Wins ? { ...l1 } : { ...l2 };
  let duplicate = l1Wins ? { ...l2 } : { ...l1 };

  // P20: lesson timestamps for the newer-wins amount merges below.
  const survivorTs = l1Wins ? t1 : t2;
  const duplicateTs = l1Wins ? t2 : t1;

  // Merge valuable report data if survivor is missing it
  if (!survivor.report && duplicate.report) {
    survivor.report = duplicate.report;
  }
  
  // Merge studentPayments safely: if ANY student is marked paid in either record, they MUST remain paid!
  const mergedStudentPayments: Record<string, any> = {};
  const allStIds = new Set([
    ...Object.keys(duplicate.studentPayments || {}),
    ...Object.keys(survivor.studentPayments || {})
  ].map((k) => trimId(k)).filter(Boolean)); // R31 padded entry keys
  allStIds.forEach(stId => {
    const spSurv = entryForStudent(survivor.studentPayments, stId);
    const spDupe = entryForStudent(duplicate.studentPayments, stId);
    if (spSurv && spDupe) {
      const isPaid = normToken(spSurv.paymentStatus) === 'paid' || normToken(spSurv.status) === 'paid' || // round19
                     normToken(spDupe.paymentStatus) === 'paid' || normToken(spDupe.status) === 'paid';
      // Review23 round3: an exempted entry lost to a stale pending
      // twin and the student was re-billed. Exempted survives unless
      // the non-exempted entry is strictly newer (deliberate un-exempt).
      const survExempt = normToken(spSurv.paymentStatus) === 'exempted' || normToken(spSurv.status) === 'exempted'; // round19
      const dupeExempt = normToken(spDupe.paymentStatus) === 'exempted' || normToken(spDupe.status) === 'exempted'; // round19
      const survTs = paymentEntryTimestamp(spSurv, survivorTs);
      const dupeTs = paymentEntryTimestamp(spDupe, duplicateTs);
      const isExempted = !isPaid && (survExempt || dupeExempt)
        && !(survExempt && !dupeExempt && dupeTs > survTs)
        && !(dupeExempt && !survExempt && survTs > dupeTs);
      const mergedStatus = isPaid ? 'paid' : isExempted ? 'exempted'
        : (spSurv.paymentStatus || spDupe.paymentStatus || 'pending');
      mergedStudentPayments[stId] = {
        ...spDupe,
        ...spSurv,
        paymentStatus: mergedStatus,
        status: isPaid || isExempted ? mergedStatus : (spSurv.status || spDupe.status || 'pending'),
        // Review23 round3: survivor amountDue 0 (no-price sentinel)
        // overwrote the duplicate's recorded due via spread.
        amountDue: newerPaymentAmountWins(
          recordedMoney(spSurv.amountDue), recordedMoney(spDupe.amountDue), survTs, dupeTs), // R31
        // P20 (fifth-pass): N38's newer-wins rule, not an unconditional
        // max — a deliberate downward correction on the newer copy must
        // not be reverted by the stale copy's larger amount. Per-entry
        // timestamps (paidAt/updatedAt, floored by each lesson's
        // updatedAt), same as mergeLessonStudentPaymentsPreservingPaid.
        amountPaid: newerPaymentAmountWins(
          recordedMoney(spSurv.amountPaid ?? spSurv.amount),
          recordedMoney(spDupe.amountPaid ?? spDupe.amount), // R31
          paymentEntryTimestamp(spSurv, survivorTs),
          paymentEntryTimestamp(spDupe, duplicateTs)
        )
      };
    } else {
      mergedStudentPayments[stId] = spSurv || spDupe;
    }
  });
  if (allStIds.size > 0) {
    survivor.studentPayments = mergedStudentPayments;
  }

  // Review23 round3: report.studentPayments were dropped whole when
  // the survivor already had a report — paid/exempted entries that
  // lived only in the duplicate's report vanished from Finance.
  const dupeReportSP = duplicate.report?.studentPayments;
  if (survivor.report && dupeReportSP && typeof dupeReportSP === 'object') {
    const survReportSP = (survivor.report.studentPayments && typeof survivor.report.studentPayments === 'object')
      ? survivor.report.studentPayments : {};
    const mergedReportSP: Record<string, any> = { ...survReportSP };
    for (const [rawStId, spDupe] of Object.entries<any>(dupeReportSP)) {
      const stId = trimId(rawStId) || rawStId; // R31 padded entry key
      const spSurv = entryForStudent(mergedReportSP, stId);
      if (!spSurv) { mergedReportSP[stId] = spDupe; continue; }
      const paid = [spSurv, spDupe].some((sp: any) => normToken(sp?.paymentStatus) === 'paid' || normToken(sp?.status) === 'paid'); // round19
      const exempt = !paid && [spSurv, spDupe].some((sp: any) => normToken(sp?.paymentStatus) === 'exempted' || normToken(sp?.status) === 'exempted'); // round19
      mergedReportSP[stId] = {
        ...spDupe, ...spSurv,
        ...(paid ? { paymentStatus: 'paid', status: 'paid' } : exempt ? { paymentStatus: 'exempted', status: 'exempted' } : {}),
        amountDue: newerPaymentAmountWins(recordedMoney(spSurv.amountDue), recordedMoney(spDupe.amountDue), survivorTs, duplicateTs),
        amountPaid: newerPaymentAmountWins(recordedMoney(spSurv.amountPaid), recordedMoney(spDupe.amountPaid), survivorTs, duplicateTs), // R31
      };
    }
    survivor.report = { ...survivor.report, studentPayments: mergedReportSP };
  }

  // Preserve paid status if either record was marked paid
  if (normToken(duplicate.paymentStatus) === 'paid' || isL1Paid || isL2Paid) { // round19
    survivor.paymentStatus = 'paid';
    if (survivor.report) {
      survivor.report = { ...survivor.report, paymentStatus: 'paid' };
    }
  } else if (normToken(duplicate.paymentStatus) === 'exempted' && normToken(survivor.paymentStatus) !== 'exempted' // round19
    && !(survivorTs > duplicateTs)) {
    // Review23 round3: top-level exempted lost to a stale pending twin.
    survivor.paymentStatus = 'exempted';
  }
  // Review23 round3: lesson amountDue 0 sentinel overwrote recorded due.
  const mergedAmountDue = newerPaymentAmountWins(
    recordedMoney(survivor.amountDue), recordedMoney(duplicate.amountDue), survivorTs, duplicateTs);
  if (mergedAmountDue !== survivor.amountDue && (mergedAmountDue > 0 || survivor.amountDue !== undefined)) { // R31 normalize recorded form
    survivor.amountDue = mergedAmountDue;
  }

  // P20 (fifth-pass): same newer-wins rule as the per-student merge above
  // — the stale copy's larger amount must not revert a downward
  // correction on the newer copy.
  const mergedAmountPaid = newerPaymentAmountWins(
    recordedMoney(survivor.amountPaid),
    recordedMoney(duplicate.amountPaid),
    survivorTs,
    duplicateTs
  );
  if (mergedAmountPaid !== survivor.amountPaid && (mergedAmountPaid > 0 || survivor.amountPaid !== undefined)) { // R31 normalize recorded form
    survivor.amountPaid = mergedAmountPaid;
    if (survivor.report) {
      survivor.report.amountPaid = mergedAmountPaid;
    }
  }
  if (normToken(duplicate.status) === 'completed' && normToken(survivor.status) !== 'completed') { // round19
    survivor.status = 'completed';
  } else if (
    (normToken(duplicate.status) === 'cancelled' || normToken(duplicate.status) === 'in_progress' || normToken(duplicate.status) === 'pending_action') &&
    (!survivor.status || normToken(survivor.status) === 'scheduled')
  ) {
    survivor.status = normToken(duplicate.status);
  }
  // R33: the survivor itself may carry the Arabic/variant spelling
  // (مكتملة/مدفوع) — canonicalise so raw-status readers downstream
  // see the same state the merge just scored.
  if (['completed', 'cancelled', 'scheduled', 'in_progress', 'pending_action'].includes(normToken(survivor.status))) {
    survivor.status = normToken(survivor.status);
  }
  if (['paid', 'exempted', 'pending', 'partial', 'not_paid'].includes(normToken(survivor.paymentStatus))) {
    survivor.paymentStatus = normToken(survivor.paymentStatus);
  }

  if (Math.max(t1, t2) > 0) {
    survivor.updatedAt = Math.max(t1, t2);
  }
  const maxVer = Math.max(recordedCount(l1.version), recordedCount(l2.version)); // R31
  if (maxVer > 0) {
    survivor.version = maxVer;
  }
  const maxRev = Math.max(recordedCount(l1.originRevision), recordedCount(l2.originRevision)); // R31
  if (maxRev > 0) {
    survivor.originRevision = maxRev;
  }

  return { survivor, duplicate };
};

/**
 * L-D2 (2026-12-08, lesson flip-back): authoritative by-id dedup.
 * Same-id repeats keep the AUTHORITATIVE copy (pickAuthoritativeLesson:
 * completed > cancelled > report > paid), NOT the last occurrence — a stale
 * scheduled copy appended after a save must not wipe the save. First-seen
 * order is preserved; items without an id are dropped, exactly like the old
 * keep-last loops this replaces (AppContext updateFullLessonsStorage,
 * [lessons]-effect merge, saveMergedData; lessonPersistenceEngine
 * dedupeStrictById).
 */
export const deduplicateLessonsById = <T extends { id?: string }>(lessons: T[]): T[] => {
  if (!Array.isArray(lessons) || lessons.length === 0) return [];
  const byId = new Map<string, T>();
  const order: string[] = [];
  for (const item of lessons) {
    // R30: padded/numeric id (' l1 ', 123 vs '123') survived as a
    // second lesson row — double report/billing for one lesson.
    const id = trimId((item as any)?.id);
    if (!item || !id) continue;
    if (byId.has(id)) {
      const { survivor } = pickAuthoritativeLesson(byId.get(id), item);
      byId.set(id, survivor);
      continue;
    }
    byId.set(id, item);
    order.push(id);
  }
  return order.map((id) => byId.get(id) as T);
};

/**
 * L-D3 (2026-12-08, lesson flip-back): post-write confirmation for a
 * saveLessonReport. Returns the list of fields that show the save did NOT
 * stick (empty = the save is intact): the lesson is missing entirely, its
 * status is not 'completed', or its report is gone. Pure so the save guard
 * in AppContext (and tests) can share the exact check.
 */
export const detectLostLessonSave = (fullLessons: any[], lessonId: string): string[] => {
  const saved = (Array.isArray(fullLessons) ? fullLessons : []).find((l) => l && trimId(l.id) === trimId(lessonId)); // R30 padded id read as lost save
  if (!saved) return ['lesson-missing'];
  const lost: string[] = [];
  if (normToken(saved.status) !== 'completed') lost.push(`status:${saved.status || 'missing'}`);
  if (!saved.report) lost.push('report-missing');
  return lost;
};

export const deduplicateLessonList = (
  lessons: any[],
  students?: any[]
): { deduplicated: any[]; removedIds: Set<string>; idMap: Map<string, string>; hasChanges: boolean } => {
  if (!Array.isArray(lessons) || lessons.length === 0) {
    return { deduplicated: [], removedIds: new Set(), idMap: new Map(), hasChanges: false };
  }

  const removedIds = new Set<string>();
  const idMap = new Map<string, string>();
  const activeList: any[] = [];
  const deletedList: any[] = [];
  // L-D1 (2026-12-08, lesson flip-back): same-id repeats must NOT poison
  // removedIds. The old code added the id to removedIds on the repeat and
  // the second pass then skipped the ORIGINAL too
  // (`if (removedIds.has(candidate.id)) continue`), so a duplicated id
  // made the lesson VANISH entirely — and the projector re-created it
  // fresh/scheduled/empty ("comes back with no data"). Same-id repeats
  // now merge into ONE authoritative copy (pickAuthoritativeLesson:
  // completed wins, then report, then paid) and stay in the list.
  const byId = new Map<string, any>();
  const idOrder: string[] = [];
  let sameIdCollapsed = false;

  for (const l of lessons) {
    const id = trimId(l?.id); // R30: padded/numeric duplicate id
    if (!l || !id) continue;
    if (byId.has(id)) {
      const { survivor } = pickAuthoritativeLesson(byId.get(id), l);
      byId.set(id, survivor);
      sameIdCollapsed = true;
      continue;
    }
    byId.set(id, l);
    idOrder.push(id);
  }
  for (const id of idOrder) {
    const l = byId.get(id);
    // R30: deleted:'false' (truthy) parked a live lesson in the
    // deleted list; isDeleted/deletedAt tombstones stayed active.
    if (isGoneLessonRow(l)) {
      deletedList.push(l);
    } else {
      activeList.push(l);
    }
  }

  const studentsById = new Map<string, any>();
  if (Array.isArray(students)) {
    for (const st of students) {
      if (st && trimId(st.id)) studentsById.set(trimId(st.id), st);
    }
  }

  const survivors: any[] = [];
  // Bucket survivor indices by lesson.date so duplicate checks are O(1) per date instead of O(N^2)
  const survivorIndicesByDate = new Map<string, number[]>();

  for (const candidate of activeList) {
    if (removedIds.has(trimId(candidate.id))) continue;

    // Discovery 2026-12-21: bucket by NORMALIZED date — areDuplicateLessons
    // treats "19.12.2026" and "2026-12-19" as the same day, but raw-date
    // buckets never compared the pair, so the duplicate survived dedupe.
    const dateKey = normalizeDateToISO(String(candidate.date || '')) || String(candidate.date || '');
    const bucket = survivorIndicesByDate.get(dateKey);
    let existingIndex = -1;

    if (bucket) {
      for (let bIdx = 0; bIdx < bucket.length; bIdx++) {
        const sIdx = bucket[bIdx];
        if (areDuplicateLessons(survivors[sIdx], candidate, students, studentsById)) {
          existingIndex = sIdx;
          break;
        }
      }
    }

    if (existingIndex >= 0) {
      const existingSurvivor = survivors[existingIndex];
      const { survivor, duplicate } = pickAuthoritativeLesson(existingSurvivor, candidate);

      survivors[existingIndex] = survivor;
      removedIds.add(trimId(duplicate.id));
      idMap.set(trimId(duplicate.id), trimId(survivor.id));
    } else {
      const newIdx = survivors.length;
      survivors.push(candidate);
      if (bucket) {
        bucket.push(newIdx);
      } else {
        survivorIndicesByDate.set(dateKey, [newIdx]);
      }
    }
  }

  // L-D1: a same-id collapse shrinks the list even though no id lands in
  // removedIds anymore (the survivor keeps its id) — it is still a change
  // the startup healing effect must persist (AppContext :1654).
  const hasChanges = removedIds.size > 0 || sameIdCollapsed;
  const deduplicated = [...survivors, ...deletedList.filter(d => !removedIds.has(trimId(d.id)))];

  return { deduplicated, removedIds, idMap, hasChanges };
};

const extractNonVirtualLessonIds = (payment: any): string[] => {
  // R31: padded/numeric lesson ids never matched the same lesson, so
  // a paid record failed to cover its pending twin (double bill).
  const ids: string[] = [];
  if (Array.isArray(payment?.lessonIds)) {
    for (const id of payment.lessonIds) {
      const t = trimId(id);
      if (t && !t.startsWith('virtual_')) ids.push(t);
    }
  }
  const single = trimId(payment?.lessonId);
  if (single && !single.startsWith('virtual_') && !ids.includes(single)) ids.push(single);
  return Array.from(new Set(ids)).sort();
};
const normPayType = (v: unknown): string => normToken(v).replace(/[\s-]+/g, '_');

const buildInvoiceDedupeKey = (payment: any): string => {
  // R31: variant type / grouped amountDue / string bundleSize made
  // the same invoice two keys — billed twice.
  const studentId = trimId(payment?.studentId);
  const realIds = extractNonVirtualLessonIds(payment);
  const lessonSetOrCycleKey = realIds.length > 0
    ? `lessons:${realIds.join(',')}`
    : `cycle:${trimId(payment?.cycleId) || trimId(payment?.id)}`;
  // paymentType is part of identity: an advance/exemption record is
  // never the same billing as an ordinary record for the same lessons.
  return `${studentId}|${normPayType(payment?.paymentType)}|${String(payment?.dueDate || '').trim()}|${recordedCount(payment?.bundleSize)}|${recordedMoney(payment?.amountDue)}|${lessonSetOrCycleKey}`;
};

export const deduplicatePaymentsList = (
  payments: any[],
  lessonIdMap?: Map<string, string>
): { deduplicated: any[]; removedIds: Set<string>; hasChanges: boolean } => {
  if (!Array.isArray(payments) || payments.length === 0) {
    return { deduplicated: [], removedIds: new Set(), hasChanges: false };
  }

  const removedIds = new Set<string>();
  let modified = false;

  // 1. Remap lesson IDs if needed
  const mappedPayments = payments.map(p => {
    if (!p || !trimId(p.id)) return p;
    if (lessonIdMap && lessonIdMap.size > 0 && Array.isArray(p.lessonIds)) {
      const nextIds = p.lessonIds.map((lid: any) => lessonIdMap.get(trimId(lid)) || trimId(lid));
      const uniqueIds = Array.from(new Set(nextIds.filter(Boolean)));
      if (uniqueIds.length !== p.lessonIds.length || nextIds.some((id: string, idx: number) => id !== p.lessonIds[idx])) {
        modified = true;
        return { ...p, lessonIds: uniqueIds };
      }
    }
    return p;
  });

  // Separate valid paid and non-paid records. Tenth review P1-2:
  // tombstones are KEPT (deduped by id, deletion wins over a live
  // copy) — dropping them on every payment write let a sync peer's
  // live copy resurrect the deleted record.
  const paidPayments: any[] = [];
  const pendingPayments: any[] = [];
  const tombstoneById = new Map<string, any>();

  for (const p of mappedPayments) {
    if (!p || !trimId(p.id)) continue;
    // R31: deleted:'false' paid record was parked as a tombstone and
    // deleted its live twin; isDeleted/deletedAt tombstones stayed
    // live and resurrected the billing.
    if (isGoneEntityRow(p)) {
      if (!tombstoneById.has(trimId(p.id))) tombstoneById.set(trimId(p.id), p);
      continue;
    }
    // Review23 round15: capitalised Paid/Exemption duplicates both
    // survived as pending and billed the cycle twice.
    if (normToken(p.status) === 'paid' || normToken(p.status) === 'exempted' || normPayType(p.paymentType) === 'exemption') {
      paidPayments.push(p);
    } else {
      pendingPayments.push(p);
    }
  }

  // Deduplicate paid payments among themselves in O(N) using Map by ID, lesson-ID set, and full key (P1 & P4)
  const dedupedPaid: any[] = [];
  const paidIndexById = new Map<string, number>();
  const paidIndexByLessonSet = new Map<string, number>();
  const paidIndexByFullKey = new Map<string, number>();

  for (const p of paidPayments) {
    const realIds = extractNonVirtualLessonIds(p);
    const lessonSetKey = realIds.length > 0 ? `${trimId(p.studentId)}::${normPayType(p.paymentType)}::${realIds.join(',')}` : '';
    const fullKey = buildInvoiceDedupeKey(p);

    let existingIdx = paidIndexById.get(trimId(p.id)) ?? -1;
    if (existingIdx === -1 && lessonSetKey && paidIndexByLessonSet.has(lessonSetKey)) {
      existingIdx = paidIndexByLessonSet.get(lessonSetKey)!;
    }
    if (existingIdx === -1 && paidIndexByFullKey.has(fullKey)) {
      existingIdx = paidIndexByFullKey.get(fullKey)!;
    }

    if (existingIdx >= 0) {
      const existing = dedupedPaid[existingIdx];
      const winner = recordedMoney(p.amountPaid) > recordedMoney(existing.amountPaid) ? p : existing; // R31
      const loser = winner === p ? existing : p;
      dedupedPaid[existingIdx] = winner;
      if (trimId(loser.id) !== trimId(winner.id)) {
        removedIds.add(trimId(loser.id));
      }
      paidIndexById.set(trimId(winner.id), existingIdx);
      if (lessonSetKey) paidIndexByLessonSet.set(lessonSetKey, existingIdx);
      paidIndexByFullKey.set(fullKey, existingIdx);
      modified = true;
    } else {
      const newIdx = dedupedPaid.length;
      dedupedPaid.push(p);
      paidIndexById.set(trimId(p.id), newIdx);
      if (lessonSetKey) paidIndexByLessonSet.set(lessonSetKey, newIdx);
      paidIndexByFullKey.set(fullKey, newIdx);
    }
  }

  // Index paid lesson IDs strictly per student (P2: match invoices by lesson ID)
  const paidLessonIdsByStudent = new Map<string, Set<string>>();

  for (const p of dedupedPaid) {
    const stId = trimId(p.studentId);
    if (!stId) continue;
    // Advance credit is not a billing: it must not make a pending
    // record for its linked lessons vanish in dedupe.
    if (normPayType(p.paymentType) === 'advance_payment') continue; // R31 variant advance

    let stIdsSet = paidLessonIdsByStudent.get(stId);
    if (!stIdsSet) {
      stIdsSet = new Set<string>();
      paidLessonIdsByStudent.set(stId, stIdsSet);
    }
    for (const lid of extractNonVirtualLessonIds(p)) {
      stIdsSet.add(lid);
    }
  }

  // Filter and deduplicate pending payments against PAID records of the SAME STUDENT and against each other by lesson IDs (P2 & P4)
  const dedupedPending: any[] = [];
  const pendingIndexById = new Map<string, number>();
  const pendingIndexByLessonSet = new Map<string, number>();

  for (const p of pendingPayments) {
    // Review 2026-12-15 P2-21: a pending copy sharing the ID of a
    // paid record is the same record — both used to survive when it
    // carried no lesson ids for the coverage check below to catch.
    if (paidIndexById.has(trimId(p.id))) { modified = true; continue; }
    const stId = trimId(p.studentId);
    const studentPaidLessonIds = stId ? paidLessonIdsByStudent.get(stId) : undefined;
    const realLessonIds = extractNonVirtualLessonIds(p);

    // Check if this pending payment's lesson IDs are ALREADY COVERED by paid records of the same student
    const isIdsCoveredByPaid = Boolean(
      studentPaidLessonIds &&
      studentPaidLessonIds.size > 0 &&
      realLessonIds.length > 0 &&
      realLessonIds.every((id: string) => studentPaidLessonIds.has(id))
    );

    if (isIdsCoveredByPaid) {
      removedIds.add(trimId(p.id));
      modified = true;
      continue;
    }

    const lessonSetKey = realLessonIds.length > 0 ? `${stId}::${normPayType(p.paymentType)}::${realLessonIds.join(',')}` : '';
    let existingPendingIdx = pendingIndexById.get(trimId(p.id)) ?? -1;
    if (existingPendingIdx === -1 && lessonSetKey && pendingIndexByLessonSet.has(lessonSetKey)) {
      existingPendingIdx = pendingIndexByLessonSet.get(lessonSetKey)!;
    }

    if (existingPendingIdx >= 0) {
      const existing = dedupedPending[existingPendingIdx];
      const winner = recordedMoney(p.amountPaid) > recordedMoney(existing.amountPaid) ? p : existing; // R31
      const loser = winner === p ? existing : p;
      dedupedPending[existingPendingIdx] = winner;
      if (trimId(loser.id) !== trimId(winner.id)) {
        removedIds.add(trimId(loser.id));
      }
      pendingIndexById.set(trimId(winner.id), existingPendingIdx);
      if (lessonSetKey) pendingIndexByLessonSet.set(lessonSetKey, existingPendingIdx);
      modified = true;
    } else {
      const newIdx = dedupedPending.length;
      dedupedPending.push(p);
      pendingIndexById.set(trimId(p.id), newIdx);
      if (lessonSetKey) pendingIndexByLessonSet.set(lessonSetKey, newIdx);
    }
  }

  const cleaned = [...dedupedPaid, ...dedupedPending]
    .filter(p => {
      if (tombstoneById.has(trimId(p.id))) { modified = true; return false; }
      return true;
    });
  const deduplicated = [...cleaned, ...tombstoneById.values()];
  return { deduplicated, removedIds, hasChanges: modified || removedIds.size > 0 };
};

// R31: Arabic attendance words are the same recorded state.
const attendanceTokenOf = (v: unknown): string => {
  const t = normToken(v);
  if (['present', 'حاضر', 'حاضرة', 'حضور'].includes(t)) return 'present';
  if (['late', 'متأخر', 'متأخرة', 'تأخير'].includes(t)) return 'late';
  if (['absent', 'غائب', 'غائبة', 'غياب'].includes(t)) return 'absent';
  return t;
};

export const calculateOverallAttendance = (lessons: any[], students: any[]) => {
  let presentCount = 0;
  let lateCount = 0;
  let absentCount = 0;
  const bump = (status: unknown) => {
    // Review23 round15: capitalised Present/Late/Absent counted nobody.
    const s = attendanceTokenOf(status);
    if (s === 'present') presentCount++;
    else if (s === 'late') lateCount++;
    else if (s === 'absent') absentCount++;
    // Unrecorded/unknown is NOT present — never invent attendance.
  };
  const seenLessonIds = new Set<string>();
  const seenLessonSlots = new Set<string>();

  (lessons || []).forEach(l => {
    // Team12: deleted lessons and duplicate rows counted attendance;
    // archived/deleted students (archived = does not exist) counted too;
    // a 1:1 lesson carrying a groupId counted every classmate.
    if (!l || isGoneLessonRow(l) || normToken(l.status) !== 'completed' || !l.report) return; // R31
    if (trimId(l.id)) {
      if (seenLessonIds.has(trimId(l.id))) return;
      seenLessonIds.add(trimId(l.id));
    }
    // Round11: an id-less duplicate row (or id-less twin of an id row)
    // at the same group/student slot counted attendance twice — the
    // seen-set keyed by id only. Different time/student stays distinct.
    const slotDate = normalizeDateToISO(String(l.date || ''));
    if (slotDate) {
      const slotKey = `${trimId(l.groupId)}|${trimId(l.studentId)}|${String(l.studentName || '').trim()}|${slotDate}|${normalizeTime(l.time) || String(l.time || '')}`;
      if (seenLessonSlots.has(slotKey)) return;
      seenLessonSlots.add(slotKey);
    }
    const map = l.report?.studentAttendance || {};
    const hasMap = Object.keys(map).length > 0;
    if (trimId(l.studentId)) {
      // Review23 round6: an archived/deleted 1:1 student still
      // counted (the group path filtered them, this path did not).
      const owner = (students || []).find(s => s && trimId(s.id) === trimId(l.studentId));
      if (owner && isGoneEntityRow(owner)) return; // R31
      bump(entryForStudent(map, trimId(l.studentId)) ?? map['single'] ?? l.report.attendanceStatus);
      return;
    }
    if (trimId(l.groupId)) {
      // Review23 round6: duplicate student rows counted attendance twice.
      const seenStudentIds = new Set<string>();
      const groupStudents = (students || []).filter(s => {
        if (!s || isGoneEntityRow(s) || trimId(s.groupId) !== trimId(l.groupId)) return false; // R31
        if (trimId(s.id)) {
          if (seenStudentIds.has(trimId(s.id))) return false;
          seenStudentIds.add(trimId(s.id));
        }
        return true;
      });
      if (groupStudents.length === 0) {
        // Review23 round15: a roster that exists but is all
        // archived/deleted counts nobody (archived = does not
        // exist); only a group with NO roster rows at all falls
        // back to the recorded map as the only evidence left.
        const hasRosterRows = (students || []).some(s => s && trimId(s.groupId) === trimId(l.groupId));
        if (!hasRosterRows) Object.values(map).forEach(bump);
        return;
      }
      groupStudents.forEach(st => {
        // With a map, membership names who was in the lesson — a
        // student missing from it (joined later) was not present.
        // The overall status is only the old-format (no map) fallback.
        if (hasMap) {
          const v = entryForStudent(map, trimId(st.id));
          if (v !== undefined) bump(v);
        } else {
          bump(l.report?.attendanceStatus);
        }
      });
    } else {
      bump(map['single'] ?? l.report.attendanceStatus);
    }
  });

  return { presentCount, lateCount, absentCount };
};

/**
 * Determines whether a lesson should be kept in the active RAM window:
 * - Always keeps non-deleted lessons within the 60-day cutoff or in scheduled/pending status.
 * - For completed lessons older than 60 days, keeps them ONLY if:
 *   1. They are at most 365 days old (date >= maxCutoffStr),
 *   2. The lesson itself is not paid or exempted, AND
 *   3. It belongs to at least one paying student (not exempted, not zero-fee) who has not yet paid for this lesson.
 */
export const shouldRetainLessonInActiveWindow = (
  lesson: Lesson,
  cutoffStr: string,
  maxCutoffStr: string,
  students: Student[] = [],
  groups: Group[] = []
): boolean => {
  if (!lesson || isGoneLessonRow(lesson)) return false; // R31
  if (!lesson.date || typeof lesson.date !== 'string') return true;
  // Discovery 2026-12-21: normalized compare — a paid 2019 lesson stored as
  // "31.12.2019" sorted after every ISO cutoff and was retained forever.
  const lessonDateIso = normalizeDateToISO(lesson.date) || lesson.date;
  // Review23 round3: variant cutoffs compared raw against the ISO
  // lesson date and evicted/retained the wrong side of the window.
  const cutoffIso = normalizeDateToISO(String(cutoffStr || '')) || cutoffStr;
  const maxCutoffIso = normalizeDateToISO(String(maxCutoffStr || '')) || maxCutoffStr;
  if (lessonDateIso >= cutoffIso) return true;
  // Never evict a group's cycle anchor lesson from the active RAM window
  if (lesson.groupId && Array.isArray(groups) && groups.length > 0) {
    const anchorGrp = groups.find(g => g && !isGoneEntityRow(g) && trimId(g.id) === trimId(lesson.groupId));
    if (anchorGrp?.cycleAnchorLessonId && trimId(anchorGrp.cycleAnchorLessonId) === trimId(lesson.id)) {
      return true;
    }
  }
  if (normToken(lesson.status) === 'scheduled' || isPendingStatus(lesson.status)) return true; // round16

  if (normToken(lesson.status) !== 'completed') return false;
  if (lessonDateIso < maxCutoffIso) return false;

  const lessonPayStatus = normToken(lesson.paymentStatus); // round16
  const reportPayStatus = normToken(lesson.report?.paymentStatus);
  // Review23 round3: a groupless paid-on-0 stamp settles nothing
  // (0 is never paid) — evicting the lesson hid a real due from
  // every RAM-window surface. Group report-card paid may carry no
  // per-lesson amount and still evicts, as before.
  const paidStamp = lessonPayStatus === 'paid' || reportPayStatus === 'paid';
  const moneyBehind = recordedMoney(lesson.amountPaid) > 0
    || recordedMoney(lesson.report?.amountPaid) > 0; // R31 grouped/Arabic/boolean
  if (
    lessonPayStatus === 'exempted' ||
    reportPayStatus === 'exempted' ||
    (paidStamp && (moneyBehind || Boolean(lesson.groupId && lesson.groupId !== 'quick_group')))
  ) {
    return false;
  }

  const grp = (groups || []).find(
    g => !isGoneEntityRow(g) && trimId(g.id) === trimId(lesson.groupId) // R31
  );

  const matchedStudents = (students || []).filter(s => {
    if (!s || isGoneEntityRow(s)) return false; // R31
    if (trimId(lesson.studentId) && trimId(s.id) === trimId(lesson.studentId)) return true;
    if (!trimId(lesson.studentId) && lesson.studentName && s.name === lesson.studentName) return true;
    if (trimId(lesson.groupId) && trimId(lesson.groupId) !== 'quick_group' && trimId(s.groupId) === trimId(lesson.groupId)) return true;
    return false;
  });

  if (matchedStudents.length > 0) {
    return matchedStudents.some(st => {
      // 1. Exclude exempted students
      if (normToken(st.paymentStatus) === 'exempted' || flagTrue((st as any).isExempt)) { // R31 'false' exempt
        return false;
      }

      // 2. Exclude students/groups with zero payment obligation
      // R31: recorded zero in any form ('0'/'٠') is zero-fee; a
      // boolean/string price is not a price at all.
      const isRecordedZero = (v: unknown) =>
        (typeof v === 'number' || typeof v === 'string')
        && Number.isFinite(parseHumanNumber(v)) && parseHumanNumber(v) <= 0;
      const hasCustomZero = isRecordedZero(st.customBundlePrice);
      const hasPerLessonZero = isRecordedZero(st.pricePerLesson);
      const hasMonthlyZero = isRecordedZero(st.monthlyFee);
      if (hasCustomZero || (!grp && (hasPerLessonZero || hasMonthlyZero))) {
        return false;
      }
      if (grp) {
        const grpPkg = recordedMoney(grp.monthlyPackagePrice);
        const grpSess = recordedMoney(grp.pricePerSession);
        const stCustomPos = recordedMoney(st.customBundlePrice) > 0;
        if (grpPkg <= 0 && grpSess <= 0 && !stCustomPos) {
          return false;
        }
      }

      // 3. Exclude if student was absent in this lesson
      const att = entryForStudent(lesson.report?.studentAttendance, trimId(st.id)) || lesson.report?.attendanceStatus || 'present';
      if (attendanceTokenOf(att) === 'absent') return false; // R31

      // 4. Exclude if student already paid or was exempted for this specific lesson
      const spObj = entryForStudent(lesson.studentPayments, trimId(st.id)) as any;
      const repSpObj = entryForStudent(lesson.report?.studentPayments, trimId(st.id)) as any;
      const stLessonPayStatus = normToken( // round16
        spObj?.paymentStatus || spObj?.status || repSpObj?.paymentStatus || repSpObj?.status || ''
      );
      // Paid-on-0 per-student stamp on a groupless lesson: not settled.
      const entryMoney = Math.max(
        recordedMoney(spObj?.amountPaid ?? spObj?.amount),
        recordedMoney(repSpObj?.amountPaid ?? repSpObj?.amount)
      ); // R31
      if (stLessonPayStatus === 'exempted'
        || (stLessonPayStatus === 'paid'
          && (entryMoney > 0 || moneyBehind
            || Boolean(lesson.groupId && lesson.groupId !== 'quick_group')))) {
        return false;
      }

      return true;
    });
  }

  // Fallback when no student record is linked: require a positive unpaid lesson amountDue
  const due = recordedMoney(lesson.amountDue);
  const paid = recordedMoney(lesson.amountPaid);
  return due > 0 && paid < due; // R31
};

/**
 * O(1) slot key builder for 365-day lesson generation loops (#27)
 */
export const makeLessonSlotKey = (groupId: string, date: string, time: string): string =>
  `${trimId(groupId)}_${normalizeDateToISO(date) || date}_${normalizeTime(time) || time}`; // R31 padded group

export const buildLessonSlotSet = (lessons: Lesson[]): Set<string> => {
  const slotSet = new Set<string>();
  for (const l of lessons) {
    if (!l || isGoneLessonRow(l) || !trimId(l.groupId) || !l.date || !l.time) continue; // R31
    slotSet.add(makeLessonSlotKey(l.groupId, l.date, l.time));
  }
  return slotSet;
};

/**
 * Builds a format-normalized slot set of ALL occupied, cancelled, or deleted slots
 * across stored lessons and recently-deleted records so auto-generation never resurrects
 * a deleted or cancelled lesson even when date/time formatting differs.
 */
export const buildBlockedLessonSlotSet = (
  lessons: Lesson[],
  recentlyDeletedLessons?: Array<{ item?: Lesson } | Lesson>
): Set<string> => {
  const slotSet = new Set<string>();
  const addLesson = (l?: Lesson | null) => {
    if (!l || !l.groupId || !l.date || !l.time) return;
    slotSet.add(makeLessonSlotKey(l.groupId, l.date, l.time));
  };
  for (const l of lessons || []) {
    addLesson(l);
  }
  for (const entry of recentlyDeletedLessons || []) {
    if (!entry) continue;
    const item = (entry as any).item && typeof (entry as any).item === 'object' ? (entry as any).item : entry;
    addLesson(item as Lesson);
  }
  return slotSet;
};

/**
 * Finds future/scheduled auto-generated lessons (l_auto_*) that violate their group's
 * biweekly recurrence (biweekly_a / biweekly_b) and have NO attendance, payment, or notes (#7).
 */
export const findInvalidBiweeklyAutoLessons = (
  lessons: Lesson[],
  groups: Group[],
  fromDateStr?: string
): Lesson[] => {
  const groupsMap = new Map<string, Group>();
  for (const g of groups || []) {
    if (g && trimId(g.id)) groupsMap.set(trimId(g.id), g);
  }

  return (lessons || []).filter(l => {
    if (!l || isGoneLessonRow(l)) return false; // R31
    // Pass11-restored: never flag an explicitly restored lesson as
    // invalid biweekly bloat (also locked via isHistoricalOrLockedLesson).
    if ((l as any).restoredAt) return false;
    if (!trimId(l.id).startsWith('l_auto_')) return false;
    if (normToken(l.status) !== 'scheduled') return false;
    if (!l.date) return false;
    const lessonDateIso = normalizeDateToISO(l.date) || l.date;
    if (fromDateStr && lessonDateIso < (normalizeDateToISO(fromDateStr) || fromDateStr)) return false;

    const grp = trimId(l.groupId) ? groupsMap.get(trimId(l.groupId)) : undefined;
    // Discovery 2026-12-21: an archived/deleted group's lessons are never
    // cleanup fodder — archived means nonexistent now, and unarchiving must
    // find its lessons intact. (A wrong-week standing-slot lesson of an
    // ACTIVE group stays flaggable: that is this manual cleanup's purpose;
    // automatic sweeps protect it elsewhere.)
    if (grp && isGoneEntityRow(grp)) return false; // R31
    const grpRecurrence = normalizeScheduleRecurrence(grp?.scheduleRecurrence);
    const effectiveRecurrence =
      grpRecurrence && grpRecurrence !== 'weekly'
        ? grpRecurrence
        : normalizeScheduleRecurrence(l.scheduleRecurrence) || 'weekly';

    if (effectiveRecurrence !== 'biweekly_a' && effectiveRecurrence !== 'biweekly_b') {
      return false;
    }

    if (isDateMatchingGroupRecurrence(effectiveRecurrence, lessonDateIso)) {
      return false;
    }

    // Must NOT carry any teacher/payment/report data. Pass10 #2:
    // the shared locked definition, so this finder and every sweep
    // can never again disagree about which fields are data.
    return !isHistoricalOrLockedLesson(l, fromDateStr || '');
  });
};

/**
 * Filters lessons for ReportsView (#4): excludes soft-deleted lessons, exempted lessons,
 * and lessons belonging to exempted students.
 */
const isStudentExempt = (s?: Student | null): boolean => {
  if (!s) return false;
  return Boolean(
    normToken(s.paymentStatus) === 'exempted' ||
    flagTrue((s as any).isExempted) ||
    flagTrue((s as any).isExemptFromPayment) ||
    normToken(s.paymentPlan) === 'exempt'
  ); // R31 isExempted:'false' billed nobody
};

export const filterBillableReportLessons = (
  lessons: Lesson[],
  students: Student[] = []
): Lesson[] => {
  const exemptStudentIds = new Set<string>(
    (students || [])
      .filter(s => s && !isGoneEntityRow(s) && isStudentExempt(s))
      .map(s => trimId(s.id)).filter(Boolean)
  );

  return (lessons || []).filter(l => {
    if (!l || isGoneLessonRow(l)) return false; // R31
    if (flagTrue((l as any).isExempted) || normToken(l.paymentStatus) === 'exempted' || normToken(l.report?.paymentStatus) === 'exempted') return false;
    if (trimId(l.studentId) && exemptStudentIds.has(trimId(l.studentId))) return false;
    return true;
  });
};

/**
 * Filters payments for ReportsView (#4): excludes soft-deleted payments, exempted payments,
 * and payments belonging to exempted students.
 */
export const filterBillableReportPayments = (
  payments: PaymentRecord[],
  students: Student[] = []
): PaymentRecord[] => {
  const exemptStudentIds = new Set<string>(
    (students || [])
      .filter(s => s && !isGoneEntityRow(s) && isStudentExempt(s))
      .map(s => trimId(s.id)).filter(Boolean)
  );

  return (payments || []).filter(p => {
    if (!p || isGoneEntityRow(p)) return false; // R31
    // Review23 round13: an exemption record (status paid,
    // paymentType exemption) counted as billable report revenue.
    if (flagTrue((p as any).isExempted) || normToken(p.status) === 'exempted' || normPayType(p.paymentType) === 'exemption') return false;
    if (trimId(p.studentId) && exemptStudentIds.has(trimId(p.studentId))) return false;
    return true;
  });
};

export type StudentReportAttendanceStatus = 'present' | 'absent' | 'late' | 'unrecorded';

/**
 * Task 2.1: Resolves "what was taught today" using ONLY arabicTopicsExplained and lesson.topic.
 * Never falls back to lesson.report.teacherNotes (private internal notes).
 */
export const resolveTaughtTodayTopic = (
  lesson: Partial<Lesson> | null | undefined,
  localReport?: Partial<LessonReport> | null
): { text: string; isMissing: boolean } => {
  // Review23 round13: junk-typed stored fields (object topic from a
  // corrupt sync row) crashed the report resolver on .trim().
  const textOf = (v: unknown): string =>
    typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : '';
  const fromLocalReport = textOf(localReport?.arabicTopicsExplained);
  const fromLessonReport = textOf(lesson?.report?.arabicTopicsExplained);
  const fromLessonTopic = textOf((lesson as any)?.topic);
  const text = fromLocalReport || fromLessonReport || fromLessonTopic;
  return {
    text,
    isMissing: !text,
  };
};

/**
 * P2-13 (re-review 2026-12-01): lessons saved before the X-P1-2 fix may carry
 * a `topic` that was copied verbatim from the teacher-private `teacherNotes`.
 * resolveTaughtTodayTopic falls back to lesson.topic, so the publisher would
 * surface old private notes as "what was explained". A topic that matches the
 * stored private notes (exactly, or as a long verbatim passage) is treated as
 * leaked. Pure publish-time check — the stored lesson is NEVER rewritten.
 * Short shared words (e.g. a one-word topic like "Verben" inside longer
 * notes) are genuine topics, not a leak.
 *
 * P2-11 (review round 3): the old bounds were too narrow — a SHORT topic
 * copied verbatim from the notes (e.g. "الطالب ضعيف" inside longer notes)
 * slipped through because the whole-topic rule needed ≥ 20 chars, and a
 * notes passage copied into a longer topic slipped through because the
 * whole-notes rule needed the ENTIRE notes inside the topic. Widened:
 * the whole topic inside the notes counts at ANY length (unless it is a
 * single common curriculum word), and any ≥ 20-char SEGMENT of the notes
 * inside the topic counts. A paraphrase (same meaning, different words)
 * still passes — only verbatim copying is detectable here.
 * Single common words are exempt via the dictionary below so ordinary
 * one-word topics ("Verben", "الأفعال") never false-positive.
 */
const COMMON_SINGLE_WORD_TOPICS = new Set([
  // German curriculum words (lowercase).
  'verben', 'nomen', 'adjektive', 'artikel', 'sätze', 'zahlen', 'farben',
  'tiere', 'familie', 'schule', 'körper', 'essen', 'kleidung', 'wetter',
  'berufe', 'hobbys', 'freizeit', 'freunde', 'haus', 'stadt', 'land',
  'zeit', 'tage', 'monate', 'jahreszeiten', 'grammatik', 'lesen', 'schreiben',
  'hören', 'sprechen', 'wortschatz', 'aussprache', 'dialog', 'text', 'übung',
  'wiederholung', 'prüfung', 'hausaufgabe', 'fragen', 'antworten', 'uhrzeit',
  'verkehr', 'einkaufen', 'gesundheit', 'natur', 'musik', 'sport',
  'präpositionen', 'konjugation', 'deklination', 'plural', 'singular',
  'vergangenheit', 'gegenwart', 'zukunft', 'perfekt', 'präteritum',
  'imperativ', 'konjunktiv', 'passiv', 'modalverben', 'dativ', 'akkusativ',
  'genitiv', 'nominativ', 'komparativ', 'superlativ', 'adverbien',
  'konjunktionen', 'pronomen', 'possessiv', 'demonstrativ', 'relativ',
  'partizip', 'infinitiv', 'wortstellung', 'satzbau', 'alltag', 'ferien',
  'reise', 'urlaub', 'montag', 'dienstag', 'mittwoch', 'donnerstag',
  'freitag', 'samstag', 'sonntag', 'frühling', 'sommer', 'herbst', 'winter',
  // Arabic curriculum words.
  'الأفعال', 'الأسماء', 'الصفات', 'الأعداد', 'الألوان', 'الحيوانات',
  'العائلة', 'المدرسة', 'الجسم', 'الطعام', 'الملابس', 'الطقس', 'المهن',
  'الأيام', 'الشهور', 'الفصول', 'القواعد', 'القراءة', 'الكتابة', 'الاستماع',
  'المحادثة', 'المفردات', 'النطق', 'الحوار', 'النص', 'التدريب', 'المراجعة',
  'الامتحان', 'الواجب', 'الجمل', 'الضمائر', 'الجمع', 'المفرد', 'الماضي',
  'المضارع', 'المستقبل', 'الأمر', 'الاستفهام', 'النفي', 'الربيع', 'الصيف',
  'الخريف', 'الشتاء', 'الصباح', 'المساء', 'الليل', 'النهار', 'اليوم',
  'الأسبوع', 'الشهر', 'السنة', 'الساعة'
]);

export const isLessonTopicLeakedFromTeacherNotes = (
  lesson: Partial<Lesson> | null | undefined
): boolean => {
  const textOf = (v: unknown): string => typeof v === 'string' ? v.trim() : '';
  const topic = textOf((lesson as any)?.topic);
  const notes = textOf((lesson as any)?.report?.teacherNotes);
  if (!topic || !notes) return false;
  const norm = (s: string) => s.replace(/\s+/g, ' ').trim();
  const t = norm(topic);
  const n = norm(notes);
  if (t === n) return true;
  const isSingleCommonWord = (s: string): boolean => {
    const bare = s.replace(/[.,;:!?؟،؛]+$/g, '').trim();
    return !bare.includes(' ') && COMMON_SINGLE_WORD_TOPICS.has(bare.toLowerCase());
  };
  // Whole topic inside the notes, any length — unless it is a single
  // common curriculum word (a genuine one-word topic).
  if (n.includes(t) && !isSingleCommonWord(t)) return true;
  // A long verbatim segment of the notes inside the topic — the 20-char
  // rule now applies to the segment, not to the whole notes string.
  const segments = n.split(/[.!?;،؛\n]+/).map((s) => s.trim()).filter((s) => s.length >= 20);
  if (segments.some((seg) => t.includes(seg))) return true;
  // Whole notes inside the topic, any length — unless the notes are a
  // single common curriculum word.
  if (t.includes(n) && !isSingleCommonWord(n)) return true;
  return false;
};

/**
 * P2-12 (re-review 2026-12-01): the absent-student strip (delete grades /
 * performance / homework-done for absent students) lived only in
 * LessonControlModal.handleSaveReport, so saves that call saveLessonReport
 * directly (parent-report modal's onSaveReport, history view, dispatch
 * blur-saves, StartLessonNow, timeline) persisted unstripped grades.
 * Single choke point: saveLessonReport applies this strip to every report
 * it stores. Pure — returns a copy, never mutates the input. Idempotent:
 * re-stripping an already-stripped report is a no-op. Only explicit
 * 'absent' entries are stripped; a student with no attendance entry keeps
 * their grades (the form defaults missing entries to 'present').
 */
export function stripAbsentStudentGradesFromReport(report: LessonReport): LessonReport {
  if (!report) return report;
  const attendance = report.studentAttendance || {};
  // Review23 round13: "Absent" / " absent " kept the absent
  // student's grades in the saved report.
  const absentIds = new Set(
    Object.keys(attendance)
      .filter((id) => attendanceTokenOf(attendance[id]) === 'absent')
      .map((id) => trimId(id)).filter(Boolean)
  ); // R31 Arabic absent + padded keys
  if (absentIds.size === 0) return report;
  const stripMap = <T>(m?: Record<string, T>): Record<string, T> | undefined => {
    if (!m) return m;
    let changed = false;
    const copy = { ...m };
    for (const key of Object.keys(copy)) {
      if (absentIds.has(trimId(key))) {
        delete copy[key];
        changed = true;
      }
    }
    return changed ? copy : m;
  };
  return {
    ...report,
    studentHomeworkDone: stripMap(report.studentHomeworkDone),
    studentDictationGrade: stripMap(report.studentDictationGrade),
    studentExamGrade: stripMap(report.studentExamGrade),
    studentHomeworkGrade: stripMap(report.studentHomeworkGrade),
    studentPerformance: stripMap(report.studentPerformance),
    // Team12: legacy per-student scores are grades too — an absent
    // student kept them (and payment inclusion reads this map).
    studentScores: stripMap(report.studentScores),
  };
}

/**
 * Task 2.2: Single shared helper returning 'present' | 'absent' | 'late' | 'unrecorded'.
 * Used identically for both filtering and displaying absent/late students.
 */
export const resolveStudentReportAttendance = (
  studentId: string | undefined,
  lesson: Partial<Lesson> | null | undefined,
  localAttendance?: Record<string, 'present' | 'late' | 'absent'>,
  localReport?: Partial<LessonReport> | null,
  isGroupLesson?: boolean
): StudentReportAttendanceStatus => {
  const checkVal = (val: unknown): 'present' | 'absent' | 'late' | undefined => {
    const v = attendanceTokenOf(val); // R31 Arabic words
    if (v === 'present' || v === 'absent' || v === 'late') return v;
    return undefined;
  };

  if (trimId(studentId)) {
    const fromLocal = checkVal(entryForStudent(localAttendance, trimId(studentId)));
    if (fromLocal) return fromLocal;
    const fromLocalReport = checkVal(entryForStudent(localReport?.studentAttendance, trimId(studentId)));
    if (fromLocalReport) return fromLocalReport;
    const fromLessonReport = checkVal(entryForStudent(lesson?.report?.studentAttendance, trimId(studentId)));
    if (fromLessonReport) return fromLessonReport;
  }

  if (!isGroupLesson) {
    const fallbackStId = trimId(lesson?.studentId);
    if (fallbackStId) {
      const fromLessonStLocal = checkVal(entryForStudent(localAttendance, fallbackStId));
      if (fromLessonStLocal) return fromLessonStLocal;
      const fromLessonStReport = checkVal(
        entryForStudent(localReport?.studentAttendance, fallbackStId)
        ?? entryForStudent(lesson?.report?.studentAttendance, fallbackStId)
      );
      if (fromLessonStReport) return fromLessonStReport;
    }
    const fromSingle = checkVal(
      localAttendance?.['single'] ??
      localReport?.studentAttendance?.['single'] ??
      lesson?.report?.studentAttendance?.['single']
    );
    if (fromSingle) return fromSingle;
    const fromOverall = checkVal(localReport?.attendanceStatus ?? lesson?.report?.attendanceStatus);
    if (fromOverall) return fromOverall;
  }

  return 'unrecorded';
};

/**
 * Task 2.3: Resolves assigned homework text. When homework is not specified ('غير محدد' or empty),
 * does NOT print 'لا يوجد واجب' / 'Keine Hausaufgabe' / 'None assigned' unless 'no homework' was explicitly chosen.
 */
export const resolveReportHomework = (
  report: Partial<LessonReport> | null | undefined,
  localReport?: Partial<LessonReport> | null,
  lang: 'ar' | 'en' | 'de' = 'ar'
): { text: string; isExplicitNone: boolean; isMissing: boolean } => {
  // Review23 round13: junk-typed stored homework fields crashed
  // .trim(); only string/number values are homework text.
  const textOf = (v: unknown): string =>
    typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : '';
  const raw = textOf(localReport?.arabicHomeworkRequired)
    || textOf(report?.arabicHomeworkRequired)
    || textOf(localReport?.homeworkDescription)
    || textOf(report?.homeworkDescription)
    || textOf(localReport?.homeworkTitle)
    || textOf(report?.homeworkTitle);

  const hwStatus = (localReport?.homeworkStatus ?? report?.homeworkStatus) as string | undefined;
  const hwOpt = textOf(localReport?.arabicHomeworkOption) || textOf(report?.arabicHomeworkOption);

  const explicitNoneLabels = ['لا يوجد واجب', 'لا يوجد', 'none', 'none assigned', 'keine', 'keine hausaufgabe'];
  // Team12: "لا يوجد واجب." / "None." (trailing punctuation) slipped
  // past the exact-label check and printed as homework text.
  const bareLabel = (s: string) => s.trim().toLowerCase().replace(/[.!؟?،,؛;]+$/u, '').trim();
  const isExplicitNone =
    hwStatus === 'none' ||
    hwOpt === 'none' ||
    explicitNoneLabels.includes(bareLabel(raw)) ||
    explicitNoneLabels.includes(bareLabel(hwOpt));

  if (isExplicitNone) {
    const noneText = lang === 'ar' ? 'لا يوجد واجب' : lang === 'de' ? 'Keine Hausaufgabe' : 'None assigned';
    return { text: noneText, isExplicitNone: true, isMissing: false };
  }

  if (!raw || bareLabel(raw) === 'غير محدد') {
    return { text: '', isExplicitNone: false, isMissing: true };
  }

  return { text: raw, isExplicitNone: false, isMissing: false };
};

/**
 * Task 2.3: Resolves previous-homework completion status text.
 * Only returns 'لا يوجد واجب سابق' / 'Keine Hausaufgabe' / 'None assigned' when hwDone === 'none' was explicitly chosen;
 * returns '' when hwDone is undefined or 'غير محدد'.
 */
export const resolvePreviousHomeworkStatusText = (
  hwDone: 'yes' | 'no' | 'none' | string | undefined,
  lang: 'ar' | 'en' | 'de' = 'ar'
): string => {
  const hw0 = normToken(hwDone);
  const hw = ({ /* R164 hw */ "أتقنت_مناظرات_تمارين_الواجب_كلها": "yes", "اتقنت_مناظرات_تمارين_الواجب_كلها": "yes", "أحسنت_مناظرات_تمارين_الواجب_كلها": "yes", "احسنت_مناظرات_تمارين_الواجب_كلها": "yes", "أتقنت_عروض_تقديميه_تمارين_الواجب_كلها": "yes", "اتقنت_عروض_تقديميه_تمارين_الواجب_كلها": "yes", "أحسنت_عروض_تقديميه_تمارين_الواجب_كلها": "yes", "احسنت_عروض_تقديميه_تمارين_الواجب_كلها": "yes", "mastered_debates_all_the_homework_exercises_completely": "yes", "perfected_debates_all_the_homework_exercises_completely": "yes", "in_allen_hausaufgabenübungen_gänzlich_referiert": "yes", "in_allen_hausaufgabenübungen_gänzlich_dargelegt": "yes", "ما_أتقنتش_مناظرات_تمارين_الواجب": "no", "ما_اتقنتش_مناظرات_تمارين_الواجب": "no", "ما_أحسنتش_مناظرات_تمارين_الواجب": "no", "ما_احسنتش_مناظرات_تمارين_الواجب": "no", "ما_أتقنتش_عروض_تقديميه_تمارين_الواجب": "no", "ما_اتقنتش_عروض_تقديميه_تمارين_الواجب": "no", "ما_أحسنتش_عروض_تقديميه_تمارين_الواجب": "no", "ما_احسنتش_عروض_تقديميه_تمارين_الواجب": "no", "have_not_mastered_debates_all_the_homework_exercises_completely": "no", "nicht_in_allen_hausaufgabenübungen_gänzlich_referiert": "no", "nicht_in_allen_hausaufgabenübungen_gänzlich_dargelegt": "no", "أتقنت_عروض_تقديمية_تمارين_الواجب_كلها": "yes", "اتقنت_عروض_تقديمية_تمارين_الواجب_كلها": "yes", "أحسنت_عروض_تقديمية_تمارين_الواجب_كلها": "yes", "احسنت_عروض_تقديمية_تمارين_الواجب_كلها": "yes", "ما_أتقنتش_عروض_تقديمية_تمارين_الواجب": "no", "ما_اتقنتش_عروض_تقديمية_تمارين_الواجب": "no", "ما_أحسنتش_عروض_تقديمية_تمارين_الواجب": "no", "ما_احسنتش_عروض_تقديمية_تمارين_الواجب": "no", /* R163 hw */ "أتقنت_مناقشات_تمارين_الواجب_كلها": "yes", "اتقنت_مناقشات_تمارين_الواجب_كلها": "yes", "أحسنت_مناقشات_تمارين_الواجب_كلها": "yes", "احسنت_مناقشات_تمارين_الواجب_كلها": "yes", "أتقنت_مشاريع_تمارين_الواجب_كلها": "yes", "اتقنت_مشاريع_تمارين_الواجب_كلها": "yes", "أحسنت_مشاريع_تمارين_الواجب_كلها": "yes", "احسنت_مشاريع_تمارين_الواجب_كلها": "yes", "mastered_speeches_all_the_homework_exercises_completely": "yes", "perfected_speeches_all_the_homework_exercises_completely": "yes", "mastered_projects_all_the_homework_exercises_completely": "yes", "perfected_projects_all_the_homework_exercises_completely": "yes", "in_allen_hausaufgabenübungen_gänzlich_präsentiert": "yes", "in_allen_hausaufgabenübungen_gänzlich_vorgestellt": "yes", "ما_أتقنتش_مناقشات_تمارين_الواجب": "no", "ما_اتقنتش_مناقشات_تمارين_الواجب": "no", "ما_أحسنتش_مناقشات_تمارين_الواجب": "no", "ما_احسنتش_مناقشات_تمارين_الواجب": "no", "ما_أتقنتش_مشاريع_تمارين_الواجب": "no", "ما_اتقنتش_مشاريع_تمارين_الواجب": "no", "ما_أحسنتش_مشاريع_تمارين_الواجب": "no", "ما_احسنتش_مشاريع_تمارين_الواجب": "no", "have_not_mastered_speeches_all_the_homework_exercises_completely": "no", "have_not_mastered_projects_all_the_homework_exercises_completely": "no", "nicht_in_allen_hausaufgabenübungen_gänzlich_präsentiert": "no", "nicht_in_allen_hausaufgabenübungen_gänzlich_vorgestellt": "no", /* R162 hw */ "أتقنت_أشعار_تمارين_الواجب_كلها": "yes", "اتقنت_أشعار_تمارين_الواجب_كلها": "yes", "أحسنت_أشعار_تمارين_الواجب_كلها": "yes", "احسنت_أشعار_تمارين_الواجب_كلها": "yes", "أتقنت_حوارات_تمارين_الواجب_كلها": "yes", "اتقنت_حوارات_تمارين_الواجب_كلها": "yes", "أحسنت_حوارات_تمارين_الواجب_كلها": "yes", "احسنت_حوارات_تمارين_الواجب_كلها": "yes", "mastered_dialogues_all_the_homework_exercises_completely": "yes", "perfected_dialogues_all_the_homework_exercises_completely": "yes", "mastered_discussions_all_the_homework_exercises_completely": "yes", "perfected_discussions_all_the_homework_exercises_completely": "yes", "in_allen_hausaufgabenübungen_gänzlich_aufgesagt": "yes", "in_allen_hausaufgabenübungen_gänzlich_vorgetragen": "yes", "ما_أتقنتش_أشعار_تمارين_الواجب": "no", "ما_اتقنتش_أشعار_تمارين_الواجب": "no", "ما_أحسنتش_أشعار_تمارين_الواجب": "no", "ما_احسنتش_أشعار_تمارين_الواجب": "no", "ما_أتقنتش_حوارات_تمارين_الواجب": "no", "ما_اتقنتش_حوارات_تمارين_الواجب": "no", "ما_أحسنتش_حوارات_تمارين_الواجب": "no", "ما_احسنتش_حوارات_تمارين_الواجب": "no", "have_not_mastered_dialogues_all_the_homework_exercises_completely": "no", "have_not_mastered_discussions_all_the_homework_exercises_completely": "no", "nicht_in_allen_hausaufgabenübungen_gänzlich_aufgesagt": "no", "nicht_in_allen_hausaufgabenübungen_gänzlich_vorgetragen": "no", /* R161 hw */ "أتقنت_قصص_تمارين_الواجب_كلها": "yes", "اتقنت_قصص_تمارين_الواجب_كلها": "yes", "أحسنت_قصص_تمارين_الواجب_كلها": "yes", "احسنت_قصص_تمارين_الواجب_كلها": "yes", "أتقنت_روايات_تمارين_الواجب_كلها": "yes", "اتقنت_روايات_تمارين_الواجب_كلها": "yes", "أحسنت_روايات_تمارين_الواجب_كلها": "yes", "احسنت_روايات_تمارين_الواجب_كلها": "yes", "mastered_stories_all_the_homework_exercises_completely": "yes", "perfected_stories_all_the_homework_exercises_completely": "yes", "mastered_novels_all_the_homework_exercises_completely": "yes", "perfected_novels_all_the_homework_exercises_completely": "yes", "in_allen_hausaufgabenübungen_gänzlich_erzählt": "yes", "in_allen_hausaufgabenübungen_gänzlich_vorgelesen": "yes", "ما_أتقنتش_قصص_تمارين_الواجب": "no", "ما_اتقنتش_قصص_تمارين_الواجب": "no", "ما_أحسنتش_قصص_تمارين_الواجب": "no", "ما_احسنتش_قصص_تمارين_الواجب": "no", "ما_أتقنتش_روايات_تمارين_الواجب": "no", "ما_اتقنتش_روايات_تمارين_الواجب": "no", "ما_أحسنتش_روايات_تمارين_الواجب": "no", "ما_احسنتش_روايات_تمارين_الواجب": "no", "have_not_mastered_stories_all_the_homework_exercises_completely": "no", "have_not_mastered_novels_all_the_homework_exercises_completely": "no", "nicht_in_allen_hausaufgabenübungen_gänzlich_erzählt": "no", "nicht_in_allen_hausaufgabenübungen_gänzlich_vorgelesen": "no", /* R160 hw */ 'أتقنت_رسومات_تمارين_الواجب_كلها': 'yes', 'اتقنت_رسومات_تمارين_الواجب_كلها': 'yes', 'أحسنت_رسومات_تمارين_الواجب_كلها': 'yes', 'احسنت_رسومات_تمارين_الواجب_كلها': 'yes', 'أتقنت_لوحات_تمارين_الواجب_كلها': 'yes', 'اتقنت_لوحات_تمارين_الواجب_كلها': 'yes', 'أحسنت_لوحات_تمارين_الواجب_كلها': 'yes', 'احسنت_لوحات_تمارين_الواجب_كلها': 'yes', 'mastered_drawings_all_the_homework_exercises_completely': 'yes', 'perfected_drawings_all_the_homework_exercises_completely': 'yes', 'mastered_paintings_all_the_homework_exercises_completely': 'yes', 'perfected_paintings_all_the_homework_exercises_completely': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_gemalt': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_gezeichnet': 'yes', 'ما_أتقنتش_رسومات_تمارين_الواجب': 'no', 'ما_اتقنتش_رسومات_تمارين_الواجب': 'no', 'ما_أحسنتش_رسومات_تمارين_الواجب': 'no', 'ما_احسنتش_رسومات_تمارين_الواجب': 'no', 'ما_أتقنتش_لوحات_تمارين_الواجب': 'no', 'ما_اتقنتش_لوحات_تمارين_الواجب': 'no', 'ما_أحسنتش_لوحات_تمارين_الواجب': 'no', 'ما_احسنتش_لوحات_تمارين_الواجب': 'no', 'have_not_mastered_drawings_all_the_homework_exercises_completely': 'no', 'have_not_mastered_paintings_all_the_homework_exercises_completely': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_gemalt': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_gezeichnet': 'no', /* R159 hw */ 'أتقنت_أغاني_تمارين_الواجب_كلها': 'yes', 'اتقنت_اغاني_تمارين_الواجب_كلها': 'yes', 'أحسنت_أغاني_تمارين_الواجب_كلها': 'yes', 'احسنت_اغاني_تمارين_الواجب_كلها': 'yes', 'أتقنت_أناشيد_تمارين_الواجب_كلها': 'yes', 'اتقنت_اناشيد_تمارين_الواجب_كلها': 'yes', 'أحسنت_أناشيد_تمارين_الواجب_كلها': 'yes', 'احسنت_اناشيد_تمارين_الواجب_كلها': 'yes', 'mastered_songs_all_the_homework_exercises_completely': 'yes', 'perfected_songs_all_the_homework_exercises_completely': 'yes', 'mastered_hymns_all_the_homework_exercises_completely': 'yes', 'perfected_hymns_all_the_homework_exercises_completely': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_getanzt': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_gesungen': 'yes', 'ما_أتقنتش_أغاني_تمارين_الواجب': 'no', 'ما_اتقنتش_اغاني_تمارين_الواجب': 'no', 'ما_أحسنتش_أغاني_تمارين_الواجب': 'no', 'ما_احسنتش_اغاني_تمارين_الواجب': 'no', 'ما_أتقنتش_أناشيد_تمارين_الواجب': 'no', 'ما_اتقنتش_اناشيد_تمارين_الواجب': 'no', 'ما_أحسنتش_أناشيد_تمارين_الواجب': 'no', 'ما_احسنتش_اناشيد_تمارين_الواجب': 'no', 'have_not_mastered_songs_all_the_homework_exercises_completely': 'no', 'have_not_mastered_hymns_all_the_homework_exercises_completely': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_getanzt': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_gesungen': 'no', /* R158 hw */ 'أتقنت_نكت_تمارين_الواجب_كلها': 'yes', 'اتقنت_نكت_تمارين_الواجب_كلها': 'yes', 'أحسنت_نكت_تمارين_الواجب_كلها': 'yes', 'احسنت_نكت_تمارين_الواجب_كلها': 'yes', 'أتقنت_ألغاز_تمارين_الواجب_كلها': 'yes', 'اتقنت_الغاز_تمارين_الواجب_كلها': 'yes', 'أحسنت_ألغاز_تمارين_الواجب_كلها': 'yes', 'احسنت_الغاز_تمارين_الواجب_كلها': 'yes', 'mastered_jokes_all_the_homework_exercises_completely': 'yes', 'perfected_jokes_all_the_homework_exercises_completely': 'yes', 'mastered_riddles_all_the_homework_exercises_completely': 'yes', 'perfected_riddles_all_the_homework_exercises_completely': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_gehüpft': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_gesprungen': 'yes', 'ما_أتقنتش_نكت_تمارين_الواجب': 'no', 'ما_اتقنتش_نكت_تمارين_الواجب': 'no', 'ما_أحسنتش_نكت_تمارين_الواجب': 'no', 'ما_احسنتش_نكت_تمارين_الواجب': 'no', 'ما_أتقنتش_ألغاز_تمارين_الواجب': 'no', 'ما_اتقنتش_الغاز_تمارين_الواجب': 'no', 'ما_أحسنتش_ألغاز_تمارين_الواجب': 'no', 'ما_احسنتش_الغاز_تمارين_الواجب': 'no', 'have_not_mastered_jokes_all_the_homework_exercises_completely': 'no', 'have_not_mastered_riddles_all_the_homework_exercises_completely': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_gehüpft': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_gesprungen': 'no', /* R157 hw */ 'أتقنت_خرافات_تمارين_الواجب_كلها': 'yes', 'اتقنت_خرافات_تمارين_الواجب_كلها': 'yes', 'أحسنت_خرافات_تمارين_الواجب_كلها': 'yes', 'احسنت_خرافات_تمارين_الواجب_كلها': 'yes', 'أتقنت_أمثال_تمارين_الواجب_كلها': 'yes', 'اتقنت_أمثال_تمارين_الواجب_كلها': 'yes', 'أحسنت_أمثال_تمارين_الواجب_كلها': 'yes', 'احسنت_أمثال_تمارين_الواجب_كلها': 'yes', 'mastered_fables_all_the_homework_exercises_completely': 'yes', 'perfected_fables_all_the_homework_exercises_completely': 'yes', 'mastered_proverbs_all_the_homework_exercises_completely': 'yes', 'perfected_proverbs_all_the_homework_exercises_completely': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_geflötet': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_geschnurrt': 'yes', 'ما_أتقنتش_خرافات_تمارين_الواجب': 'no', 'ما_اتقنتش_خرافات_تمارين_الواجب': 'no', 'ما_أحسنتش_خرافات_تمارين_الواجب': 'no', 'ما_احسنتش_خرافات_تمارين_الواجب': 'no', 'ما_أتقنتش_أمثال_تمارين_الواجب': 'no', 'ما_اتقنتش_أمثال_تمارين_الواجب': 'no', 'ما_أحسنتش_أمثال_تمارين_الواجب': 'no', 'ما_احسنتش_أمثال_تمارين_الواجب': 'no', 'have_not_mastered_fables_all_the_homework_exercises_completely': 'no', 'have_not_mastered_proverbs_all_the_homework_exercises_completely': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_geflötet': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_geschnurrt': 'no', /* R156 hw */ 'أتقنت_أساطير_تمارين_الواجب_كلها': 'yes', 'اتقنت_أساطير_تمارين_الواجب_كلها': 'yes', 'أحسنت_أساطير_تمارين_الواجب_كلها': 'yes', 'احسنت_أساطير_تمارين_الواجب_كلها': 'yes', 'أتقنت_حكايات_تمارين_الواجب_كلها': 'yes', 'اتقنت_حكايات_تمارين_الواجب_كلها': 'yes', 'أحسنت_حكايات_تمارين_الواجب_كلها': 'yes', 'احسنت_حكايات_تمارين_الواجب_كلها': 'yes', 'mastered_legends_all_the_homework_exercises_completely': 'yes', 'perfected_legends_all_the_homework_exercises_completely': 'yes', 'mastered_tales_all_the_homework_exercises_completely': 'yes', 'perfected_tales_all_the_homework_exercises_completely': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_gegluckst': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_geprustet': 'yes', 'ما_أتقنتش_أساطير_تمارين_الواجب': 'no', 'ما_اتقنتش_أساطير_تمارين_الواجب': 'no', 'ما_أحسنتش_أساطير_تمارين_الواجب': 'no', 'ما_احسنتش_أساطير_تمارين_الواجب': 'no', 'ما_أتقنتش_حكايات_تمارين_الواجب': 'no', 'ما_اتقنتش_حكايات_تمارين_الواجب': 'no', 'ما_أحسنتش_حكايات_تمارين_الواجب': 'no', 'ما_احسنتش_حكايات_تمارين_الواجب': 'no', 'have_not_mastered_legends_all_the_homework_exercises_completely': 'no', 'have_not_mastered_tales_all_the_homework_exercises_completely': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_gegluckst': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_geprustet': 'no', /* R155 hw */ 'أتقنت_مسرحيات_تمارين_الواجب_كلها': 'yes', 'اتقنت_مسرحيات_تمارين_الواجب_كلها': 'yes', 'أحسنت_مسرحيات_تمارين_الواجب_كلها': 'yes', 'احسنت_مسرحيات_تمارين_الواجب_كلها': 'yes', 'أتقنت_ملاحم_تمارين_الواجب_كلها': 'yes', 'اتقنت_ملاحم_تمارين_الواجب_كلها': 'yes', 'أحسنت_ملاحم_تمارين_الواجب_كلها': 'yes', 'احسنت_ملاحم_تمارين_الواجب_كلها': 'yes', 'mastered_plays_all_the_homework_exercises_completely': 'yes', 'perfected_plays_all_the_homework_exercises_completely': 'yes', 'mastered_epics_all_the_homework_exercises_completely': 'yes', 'perfected_epics_all_the_homework_exercises_completely': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_gejauchzt': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_gekichert': 'yes', 'ما_أتقنتش_مسرحيات_تمارين_الواجب': 'no', 'ما_اتقنتش_مسرحيات_تمارين_الواجب': 'no', 'ما_أحسنتش_مسرحيات_تمارين_الواجب': 'no', 'ما_احسنتش_مسرحيات_تمارين_الواجب': 'no', 'ما_أتقنتش_ملاحم_تمارين_الواجب': 'no', 'ما_اتقنتش_ملاحم_تمارين_الواجب': 'no', 'ما_أحسنتش_ملاحم_تمارين_الواجب': 'no', 'ما_احسنتش_ملاحم_تمارين_الواجب': 'no', 'have_not_mastered_plays_all_the_homework_exercises_completely': 'no', 'have_not_mastered_epics_all_the_homework_exercises_completely': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_gejauchzt': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_gekichert': 'no', /* R154 hw */ 'أتقنت_قصائد_تمارين_الواجب_كلها': 'yes', 'اتقنت_قصائد_تمارين_الواجب_كلها': 'yes', 'أحسنت_قصائد_تمارين_الواجب_كلها': 'yes', 'احسنت_قصائد_تمارين_الواجب_كلها': 'yes', 'أتقنت_دواوين_تمارين_الواجب_كلها': 'yes', 'اتقنت_دواوين_تمارين_الواجب_كلها': 'yes', 'أحسنت_دواوين_تمارين_الواجب_كلها': 'yes', 'احسنت_دواوين_تمارين_الواجب_كلها': 'yes', 'mastered_poems_all_the_homework_exercises_completely': 'yes', 'perfected_poems_all_the_homework_exercises_completely': 'yes', 'mastered_anthologies_all_the_homework_exercises_completely': 'yes', 'perfected_anthologies_all_the_homework_exercises_completely': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_gezwitschert': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_gepfiffen': 'yes', 'ما_أتقنتش_قصائد_تمارين_الواجب': 'no', 'ما_اتقنتش_قصائد_تمارين_الواجب': 'no', 'ما_أحسنتش_قصائد_تمارين_الواجب': 'no', 'ما_احسنتش_قصائد_تمارين_الواجب': 'no', 'ما_أتقنتش_دواوين_تمارين_الواجب': 'no', 'ما_اتقنتش_دواوين_تمارين_الواجب': 'no', 'ما_أحسنتش_دواوين_تمارين_الواجب': 'no', 'ما_احسنتش_دواوين_تمارين_الواجب': 'no', 'have_not_mastered_poems_all_the_homework_exercises_completely': 'no', 'have_not_mastered_anthologies_all_the_homework_exercises_completely': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_gezwitschert': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_gepfiffen': 'no', /* R153 hw */ 'أتقنت_أطروحات_تمارين_الواجب_كلها': 'yes', 'اتقنت_اطروحات_تمارين_الواجب_كلها': 'yes', 'أحسنت_أطروحات_تمارين_الواجب_كلها': 'yes', 'احسنت_اطروحات_تمارين_الواجب_كلها': 'yes', 'أتقنت_دراسات_تمارين_الواجب_كلها': 'yes', 'اتقنت_دراسات_تمارين_الواجب_كلها': 'yes', 'أحسنت_دراسات_تمارين_الواجب_كلها': 'yes', 'احسنت_دراسات_تمارين_الواجب_كلها': 'yes', 'mastered_theses_all_the_homework_exercises_completely': 'yes', 'perfected_theses_all_the_homework_exercises_completely': 'yes', 'mastered_studies_all_the_homework_exercises_completely': 'yes', 'perfected_studies_all_the_homework_exercises_completely': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_gejodelt': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_geträllert': 'yes', 'ما_أتقنتش_أطروحات_تمارين_الواجب': 'no', 'ما_اتقنتش_اطروحات_تمارين_الواجب': 'no', 'ما_أحسنتش_أطروحات_تمارين_الواجب': 'no', 'ما_احسنتش_اطروحات_تمارين_الواجب': 'no', 'ما_أتقنتش_دراسات_تمارين_الواجب': 'no', 'ما_اتقنتش_دراسات_تمارين_الواجب': 'no', 'ما_أحسنتش_دراسات_تمارين_الواجب': 'no', 'ما_احسنتش_دراسات_تمارين_الواجب': 'no', 'have_not_mastered_theses_all_the_homework_exercises_completely': 'no', 'have_not_mastered_studies_all_the_homework_exercises_completely': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_gejodelt': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_geträllert': 'no', /* R152 hw */ 'أتقنت_مقالات_تمارين_الواجب_كلها': 'yes', 'أتقنت_أبحاث_تمارين_الواجب_كلها': 'yes', 'أحسنت_مقالات_تمارين_الواجب_كلها': 'yes', 'أحسنت_أبحاث_تمارين_الواجب_كلها': 'yes', 'اتقنت_مقالات_تمارين_الواجب_كلها': 'yes', 'اتقنت_أبحاث_تمارين_الواجب_كلها': 'yes', 'احسنت_مقالات_تمارين_الواجب_كلها': 'yes', 'احسنت_أبحاث_تمارين_الواجب_كلها': 'yes', 'ما_أتقنتش_مقالات_تمارين_الواجب': 'no', 'ما_أتقنتش_أبحاث_تمارين_الواجب': 'no', 'ما_أحسنتش_مقالات_تمارين_الواجب': 'no', 'ما_أحسنتش_أبحاث_تمارين_الواجب': 'no', 'ما_اتقنتش_مقالات_تمارين_الواجب': 'no', 'ما_اتقنتش_أبحاث_تمارين_الواجب': 'no', 'ما_احسنتش_مقالات_تمارين_الواجب': 'no', 'ما_احسنتش_أبحاث_تمارين_الواجب': 'no', 'mastered_articles_all_the_homework_exercises_completely': 'yes', 'mastered_research_all_the_homework_exercises_completely': 'yes', 'perfected_articles_all_the_homework_exercises_completely': 'yes', 'perfected_research_all_the_homework_exercises_completely': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_gegurrt': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_gebrummelt': 'yes', 'have_not_mastered_articles_all_the_homework_exercises_completely': 'no', 'have_not_mastered_research_all_the_homework_exercises_completely': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_gegurrt': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_gebrummelt': 'no', /* R151 hw */ 'أتقنت_خواطر_تمارين_الواجب_كلها': 'yes', 'أتقنت_نصوص_تمارين_الواجب_كلها': 'yes', 'أحسنت_خواطر_تمارين_الواجب_كلها': 'yes', 'أحسنت_نصوص_تمارين_الواجب_كلها': 'yes', 'اتقنت_خواطر_تمارين_الواجب_كلها': 'yes', 'اتقنت_نصوص_تمارين_الواجب_كلها': 'yes', 'احسنت_خواطر_تمارين_الواجب_كلها': 'yes', 'احسنت_نصوص_تمارين_الواجب_كلها': 'yes', 'ما_أتقنتش_خواطر_تمارين_الواجب': 'no', 'ما_أتقنتش_نصوص_تمارين_الواجب': 'no', 'ما_أحسنتش_خواطر_تمارين_الواجب': 'no', 'ما_أحسنتش_نصوص_تمارين_الواجب': 'no', 'ما_اتقنتش_خواطر_تمارين_الواجب': 'no', 'ما_اتقنتش_نصوص_تمارين_الواجب': 'no', 'ما_احسنتش_خواطر_تمارين_الواجب': 'no', 'ما_احسنتش_نصوص_تمارين_الواجب': 'no', 'mastered_reflections_all_the_homework_exercises_completely': 'yes', 'mastered_texts_all_the_homework_exercises_completely': 'yes', 'perfected_reflections_all_the_homework_exercises_completely': 'yes', 'perfected_texts_all_the_homework_exercises_completely': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_gelispelt': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_genuschelt': 'yes', 'have_not_mastered_reflections_all_the_homework_exercises_completely': 'no', 'have_not_mastered_texts_all_the_homework_exercises_completely': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_gelispelt': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_genuschelt': 'no', /* R150 hw */ 'أتقنت_يوميات_تمارين_الواجب_كلها': 'yes', 'أتقنت_رسائل_تمارين_الواجب_كلها': 'yes', 'أحسنت_يوميات_تمارين_الواجب_كلها': 'yes', 'أحسنت_رسائل_تمارين_الواجب_كلها': 'yes', 'اتقنت_يوميات_تمارين_الواجب_كلها': 'yes', 'اتقنت_رسائل_تمارين_الواجب_كلها': 'yes', 'احسنت_يوميات_تمارين_الواجب_كلها': 'yes', 'احسنت_رسائل_تمارين_الواجب_كلها': 'yes', 'ما_أتقنتش_يوميات_تمارين_الواجب': 'no', 'ما_أتقنتش_رسائل_تمارين_الواجب': 'no', 'ما_أحسنتش_يوميات_تمارين_الواجب': 'no', 'ما_أحسنتش_رسائل_تمارين_الواجب': 'no', 'ما_اتقنتش_يوميات_تمارين_الواجب': 'no', 'ما_اتقنتش_رسائل_تمارين_الواجب': 'no', 'ما_احسنتش_يوميات_تمارين_الواجب': 'no', 'ما_احسنتش_رسائل_تمارين_الواجب': 'no', 'mastered_diaries_all_the_homework_exercises_completely': 'yes', 'mastered_letters_all_the_homework_exercises_completely': 'yes', 'perfected_diaries_all_the_homework_exercises_completely': 'yes', 'perfected_letters_all_the_homework_exercises_completely': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_gewispert': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_geraunt': 'yes', 'have_not_mastered_diaries_all_the_homework_exercises_completely': 'no', 'have_not_mastered_letters_all_the_homework_exercises_completely': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_gewispert': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_geraunt': 'no', /* R149 hw */ 'أتقنت_سيرة_تمارين_الواجب_كلها': 'yes', 'أحسنت_سيرة_تمارين_الواجب_كلها': 'yes', 'اتقنت_سيرة_تمارين_الواجب_كلها': 'yes', 'احسنت_سيرة_تمارين_الواجب_كلها': 'yes', 'ما_أتقنتش_سيرة_تمارين_الواجب': 'no', 'ما_أحسنتش_سيرة_تمارين_الواجب': 'no', 'ما_اتقنتش_سيرة_تمارين_الواجب': 'no', 'ما_احسنتش_سيرة_تمارين_الواجب': 'no', 'أتقنت_سيره_تمارين_الواجب_كلها': 'yes', 'أتقنت_مذكرات_تمارين_الواجب_كلها': 'yes', 'أحسنت_سيره_تمارين_الواجب_كلها': 'yes', 'أحسنت_مذكرات_تمارين_الواجب_كلها': 'yes', 'اتقنت_سيره_تمارين_الواجب_كلها': 'yes', 'اتقنت_مذكرات_تمارين_الواجب_كلها': 'yes', 'احسنت_سيره_تمارين_الواجب_كلها': 'yes', 'احسنت_مذكرات_تمارين_الواجب_كلها': 'yes', 'mastered_biography_all_the_homework_exercises_completely': 'yes', 'perfected_biography_all_the_homework_exercises_completely': 'yes', 'mastered_memoirs_all_the_homework_exercises_completely': 'yes', 'perfected_memoirs_all_the_homework_exercises_completely': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_gemurmelt': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_gehaucht': 'yes', 'ما_أتقنتش_سيره_تمارين_الواجب': 'no', 'ما_أتقنتش_مذكرات_تمارين_الواجب': 'no', 'ما_أحسنتش_سيره_تمارين_الواجب': 'no', 'ما_أحسنتش_مذكرات_تمارين_الواجب': 'no', 'ما_اتقنتش_سيره_تمارين_الواجب': 'no', 'ما_اتقنتش_مذكرات_تمارين_الواجب': 'no', 'ما_احسنتش_سيره_تمارين_الواجب': 'no', 'ما_احسنتش_مذكرات_تمارين_الواجب': 'no', 'have_not_mastered_biography_all_the_homework_exercises_completely': 'no', 'have_not_mastered_memoirs_all_the_homework_exercises_completely': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_gemurmelt': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_gehaucht': 'no', /* R148 hw */ 'أتقنت_ملحمه_تمارين_الواجب_كلها': 'yes', 'أحسنت_ملحمه_تمارين_الواجب_كلها': 'yes', 'اتقنت_ملحمه_تمارين_الواجب_كلها': 'yes', 'احسنت_ملحمه_تمارين_الواجب_كلها': 'yes', 'ما_أتقنتش_ملحمه_تمارين_الواجب': 'no', 'ما_أحسنتش_ملحمه_تمارين_الواجب': 'no', 'ما_اتقنتش_ملحمه_تمارين_الواجب': 'no', 'ما_احسنتش_ملحمه_تمارين_الواجب': 'no', /* R147 hw */ 'أتقنت_مسرحيه_تمارين_الواجب_كلها': 'yes', 'أتقنت_روايه_تمارين_الواجب_كلها': 'yes', 'أحسنت_مسرحيه_تمارين_الواجب_كلها': 'yes', 'أحسنت_روايه_تمارين_الواجب_كلها': 'yes', 'اتقنت_مسرحيه_تمارين_الواجب_كلها': 'yes', 'اتقنت_روايه_تمارين_الواجب_كلها': 'yes', 'احسنت_مسرحيه_تمارين_الواجب_كلها': 'yes', 'احسنت_روايه_تمارين_الواجب_كلها': 'yes', 'ما_أتقنتش_مسرحيه_تمارين_الواجب': 'no', 'ما_أتقنتش_روايه_تمارين_الواجب': 'no', 'ما_أحسنتش_مسرحيه_تمارين_الواجب': 'no', 'ما_أحسنتش_روايه_تمارين_الواجب': 'no', 'ما_اتقنتش_مسرحيه_تمارين_الواجب': 'no', 'ما_اتقنتش_روايه_تمارين_الواجب': 'no', 'ما_احسنتش_مسرحيه_تمارين_الواجب': 'no', 'ما_احسنتش_روايه_تمارين_الواجب': 'no', /* R146 hw */ 'أتقنت_قصيده_تمارين_الواجب_كلها': 'yes', 'أحسنت_قصيده_تمارين_الواجب_كلها': 'yes', 'أتقنت_حكايه_تمارين_الواجب_كلها': 'yes', 'أحسنت_حكايه_تمارين_الواجب_كلها': 'yes', 'اتقنت_قصيده_تمارين_الواجب_كلها': 'yes', 'احسنت_قصيده_تمارين_الواجب_كلها': 'yes', 'اتقنت_حكايه_تمارين_الواجب_كلها': 'yes', 'احسنت_حكايه_تمارين_الواجب_كلها': 'yes', 'ما_أتقنتش_قصيده_تمارين_الواجب': 'no', 'ما_أحسنتش_قصيده_تمارين_الواجب': 'no', 'ما_أتقنتش_حكايه_تمارين_الواجب': 'no', 'ما_أحسنتش_حكايه_تمارين_الواجب': 'no', 'ما_اتقنتش_قصيده_تمارين_الواجب': 'no', 'ما_احسنتش_قصيده_تمارين_الواجب': 'no', 'ما_اتقنتش_حكايه_تمارين_الواجب': 'no', 'ما_احسنتش_حكايه_تمارين_الواجب': 'no', /* R148 hw ة */ 'أتقنت_ديوان_تمارين_الواجب_كلها': 'yes', 'أتقنت_ملحمة_تمارين_الواجب_كلها': 'yes', 'أحسنت_ديوان_تمارين_الواجب_كلها': 'yes', 'أحسنت_ملحمة_تمارين_الواجب_كلها': 'yes', 'اتقنت_ديوان_تمارين_الواجب_كلها': 'yes', 'اتقنت_ملحمة_تمارين_الواجب_كلها': 'yes', 'احسنت_ديوان_تمارين_الواجب_كلها': 'yes', 'احسنت_ملحمة_تمارين_الواجب_كلها': 'yes', 'mastered_anthology_all_the_homework_exercises_completely': 'yes', 'perfected_anthology_all_the_homework_exercises_completely': 'yes', 'mastered_epic_all_the_homework_exercises_completely': 'yes', 'perfected_epic_all_the_homework_exercises_completely': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_gebrummt': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_gesäuselt': 'yes', 'ما_أتقنتش_ديوان_تمارين_الواجب': 'no', 'ما_أتقنتش_ملحمة_تمارين_الواجب': 'no', 'ما_أحسنتش_ديوان_تمارين_الواجب': 'no', 'ما_أحسنتش_ملحمة_تمارين_الواجب': 'no', 'ما_اتقنتش_ديوان_تمارين_الواجب': 'no', 'ما_اتقنتش_ملحمة_تمارين_الواجب': 'no', 'ما_احسنتش_ديوان_تمارين_الواجب': 'no', 'ما_احسنتش_ملحمة_تمارين_الواجب': 'no', 'have_not_mastered_anthology_all_the_homework_exercises_completely': 'no', 'have_not_mastered_epic_all_the_homework_exercises_completely': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_gebrummt': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_gesäuselt': 'no', /* R147 hw ة */ 'أتقنت_مسرحية_تمارين_الواجب_كلها': 'yes', 'أتقنت_رواية_تمارين_الواجب_كلها': 'yes', 'أحسنت_مسرحية_تمارين_الواجب_كلها': 'yes', 'أحسنت_رواية_تمارين_الواجب_كلها': 'yes', 'اتقنت_مسرحية_تمارين_الواجب_كلها': 'yes', 'اتقنت_رواية_تمارين_الواجب_كلها': 'yes', 'احسنت_مسرحية_تمارين_الواجب_كلها': 'yes', 'احسنت_رواية_تمارين_الواجب_كلها': 'yes', 'mastered_play_all_the_homework_exercises_completely': 'yes', 'perfected_play_all_the_homework_exercises_completely': 'yes', 'mastered_novel_all_the_homework_exercises_completely': 'yes', 'perfected_novel_all_the_homework_exercises_completely': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_geflüstert': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_gesummt': 'yes', 'ما_أتقنتش_مسرحية_تمارين_الواجب': 'no', 'ما_أتقنتش_رواية_تمارين_الواجب': 'no', 'ما_أحسنتش_مسرحية_تمارين_الواجب': 'no', 'ما_أحسنتش_رواية_تمارين_الواجب': 'no', 'ما_اتقنتش_مسرحية_تمارين_الواجب': 'no', 'ما_اتقنتش_رواية_تمارين_الواجب': 'no', 'ما_احسنتش_مسرحية_تمارين_الواجب': 'no', 'ما_احسنتش_رواية_تمارين_الواجب': 'no', 'have_not_mastered_play_all_the_homework_exercises_completely': 'no', 'have_not_mastered_novel_all_the_homework_exercises_completely': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_geflüstert': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_gesummt': 'no', /* R146 hw ة */ 'أتقنت_قصيدة_تمارين_الواجب_كلها': 'yes', 'أحسنت_قصيدة_تمارين_الواجب_كلها': 'yes', 'أتقنت_حكاية_تمارين_الواجب_كلها': 'yes', 'أحسنت_حكاية_تمارين_الواجب_كلها': 'yes', 'اتقنت_قصيدة_تمارين_الواجب_كلها': 'yes', 'احسنت_قصيدة_تمارين_الواجب_كلها': 'yes', 'اتقنت_حكاية_تمارين_الواجب_كلها': 'yes', 'احسنت_حكاية_تمارين_الواجب_كلها': 'yes', 'mastered_poem_all_the_homework_exercises_completely': 'yes', 'perfected_poem_all_the_homework_exercises_completely': 'yes', 'mastered_tale_all_the_homework_exercises_completely': 'yes', 'perfected_tale_all_the_homework_exercises_completely': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_geknarrt': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_gequietscht': 'yes', 'ما_أتقنتش_قصيدة_تمارين_الواجب': 'no', 'ما_أحسنتش_قصيدة_تمارين_الواجب': 'no', 'ما_أتقنتش_حكاية_تمارين_الواجب': 'no', 'ما_أحسنتش_حكاية_تمارين_الواجب': 'no', 'ما_اتقنتش_قصيدة_تمارين_الواجب': 'no', 'ما_احسنتش_قصيدة_تمارين_الواجب': 'no', 'ما_اتقنتش_حكاية_تمارين_الواجب': 'no', 'ما_احسنتش_حكاية_تمارين_الواجب': 'no', 'have_not_mastered_poem_all_the_homework_exercises_completely': 'no', 'have_not_mastered_tale_all_the_homework_exercises_completely': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_geknarrt': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_gequietscht': 'no', /* R145 hw */ 'أتقنت_قصه_تمارين_الواجب_كلها': 'yes', 'أحسنت_قصه_تمارين_الواجب_كلها': 'yes', 'اتقنت_قصه_تمارين_الواجب_كلها': 'yes', 'احسنت_قصه_تمارين_الواجب_كلها': 'yes', 'ما_أتقنتش_قصه_تمارين_الواجب': 'no', 'ما_أحسنتش_قصه_تمارين_الواجب': 'no', 'ما_اتقنتش_قصه_تمارين_الواجب': 'no', 'ما_احسنتش_قصه_تمارين_الواجب': 'no', /* R145 hw ة */ 'أتقنت_مقال_تمارين_الواجب_كلها': 'yes', 'أحسنت_مقال_تمارين_الواجب_كلها': 'yes', 'أتقنت_قصة_تمارين_الواجب_كلها': 'yes', 'أحسنت_قصة_تمارين_الواجب_كلها': 'yes', 'اتقنت_مقال_تمارين_الواجب_كلها': 'yes', 'احسنت_مقال_تمارين_الواجب_كلها': 'yes', 'اتقنت_قصة_تمارين_الواجب_كلها': 'yes', 'احسنت_قصة_تمارين_الواجب_كلها': 'yes', 'mastered_essay_all_the_homework_exercises_completely': 'yes', 'perfected_essay_all_the_homework_exercises_completely': 'yes', 'mastered_story_all_the_homework_exercises_completely': 'yes', 'perfected_story_all_the_homework_exercises_completely': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_gescheppert': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_geklirrt': 'yes', 'ما_أتقنتش_مقال_تمارين_الواجب': 'no', 'ما_أحسنتش_مقال_تمارين_الواجب': 'no', 'ما_أتقنتش_قصة_تمارين_الواجب': 'no', 'ما_أحسنتش_قصة_تمارين_الواجب': 'no', 'ما_اتقنتش_مقال_تمارين_الواجب': 'no', 'ما_احسنتش_مقال_تمارين_الواجب': 'no', 'ما_اتقنتش_قصة_تمارين_الواجب': 'no', 'ما_احسنتش_قصة_تمارين_الواجب': 'no', 'have_not_mastered_essay_all_the_homework_exercises_completely': 'no', 'have_not_mastered_story_all_the_homework_exercises_completely': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_gescheppert': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_geklirrt': 'no', /* R144 hw */ 'أتقنت_خطابه_تمارين_الواجب_كلها': 'yes', 'أحسنت_خطابه_تمارين_الواجب_كلها': 'yes', 'اتقنت_خطابه_تمارين_الواجب_كلها': 'yes', 'احسنت_خطابه_تمارين_الواجب_كلها': 'yes', 'ما_أتقنتش_خطابه_تمارين_الواجب': 'no', 'ما_أحسنتش_خطابه_تمارين_الواجب': 'no', 'ما_اتقنتش_خطابه_تمارين_الواجب': 'no', 'ما_احسنتش_خطابه_تمارين_الواجب': 'no', /* R144 hw ة */ 'أتقنت_نثر_تمارين_الواجب_كلها': 'yes', 'أحسنت_نثر_تمارين_الواجب_كلها': 'yes', 'أتقنت_خطابة_تمارين_الواجب_كلها': 'yes', 'أحسنت_خطابة_تمارين_الواجب_كلها': 'yes', 'اتقنت_نثر_تمارين_الواجب_كلها': 'yes', 'احسنت_نثر_تمارين_الواجب_كلها': 'yes', 'اتقنت_خطابة_تمارين_الواجب_كلها': 'yes', 'احسنت_خطابة_تمارين_الواجب_كلها': 'yes', 'mastered_prose_all_the_homework_exercises_completely': 'yes', 'perfected_prose_all_the_homework_exercises_completely': 'yes', 'mastered_oratory_all_the_homework_exercises_completely': 'yes', 'perfected_oratory_all_the_homework_exercises_completely': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_geklappert': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_gepoltert': 'yes', 'ما_أتقنتش_نثر_تمارين_الواجب': 'no', 'ما_أحسنتش_نثر_تمارين_الواجب': 'no', 'ما_أتقنتش_خطابة_تمارين_الواجب': 'no', 'ما_أحسنتش_خطابة_تمارين_الواجب': 'no', 'ما_اتقنتش_نثر_تمارين_الواجب': 'no', 'ما_احسنتش_نثر_تمارين_الواجب': 'no', 'ما_اتقنتش_خطابة_تمارين_الواجب': 'no', 'ما_احسنتش_خطابة_تمارين_الواجب': 'no', 'have_not_mastered_prose_all_the_homework_exercises_completely': 'no', 'have_not_mastered_oratory_all_the_homework_exercises_completely': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_geklappert': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_gepoltert': 'no', /* R143 hw */ 'أتقنت_شعر_تمارين_الواجب_كلها': 'yes', 'أحسنت_شعر_تمارين_الواجب_كلها': 'yes', 'أتقنت_مسرح_تمارين_الواجب_كلها': 'yes', 'أحسنت_مسرح_تمارين_الواجب_كلها': 'yes', 'اتقنت_شعر_تمارين_الواجب_كلها': 'yes', 'احسنت_شعر_تمارين_الواجب_كلها': 'yes', 'اتقنت_مسرح_تمارين_الواجب_كلها': 'yes', 'احسنت_مسرح_تمارين_الواجب_كلها': 'yes', 'mastered_poetry_all_the_homework_exercises_completely': 'yes', 'perfected_poetry_all_the_homework_exercises_completely': 'yes', 'mastered_theatre_all_the_homework_exercises_completely': 'yes', 'perfected_theatre_all_the_homework_exercises_completely': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_geknackt': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_geknattert': 'yes', 'ما_أتقنتش_شعر_تمارين_الواجب': 'no', 'ما_أحسنتش_شعر_تمارين_الواجب': 'no', 'ما_أتقنتش_مسرح_تمارين_الواجب': 'no', 'ما_أحسنتش_مسرح_تمارين_الواجب': 'no', 'ما_اتقنتش_شعر_تمارين_الواجب': 'no', 'ما_احسنتش_شعر_تمارين_الواجب': 'no', 'ما_اتقنتش_مسرح_تمارين_الواجب': 'no', 'ما_احسنتش_مسرح_تمارين_الواجب': 'no', 'have_not_mastered_poetry_all_the_homework_exercises_completely': 'no', 'have_not_mastered_theatre_all_the_homework_exercises_completely': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_geknackt': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_geknattert': 'no', /* R142 hw */ 'أتقنت_عروض_تمارين_الواجب_كلها': 'yes', 'أتقنت_نقد_تمارين_الواجب_كلها': 'yes', 'اتقنت_عروض_تمارين_الواجب_كلها': 'yes', 'اتقنت_نقد_تمارين_الواجب_كلها': 'yes', 'أحسنت_عروض_تمارين_الواجب_كلها': 'yes', 'أحسنت_نقد_تمارين_الواجب_كلها': 'yes', 'احسنت_عروض_تمارين_الواجب_كلها': 'yes', 'احسنت_نقد_تمارين_الواجب_كلها': 'yes', 'mastered_presentations_all_the_homework_exercises_completely': 'yes', 'mastered_criticism_all_the_homework_exercises_completely': 'yes', 'perfected_presentations_all_the_homework_exercises_completely': 'yes', 'perfected_criticism_all_the_homework_exercises_completely': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_gerasselt': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_geraschelt': 'yes', 'ما_أتقنتش_عروض_تمارين_الواجب': 'no', 'ما_أتقنتش_نقد_تمارين_الواجب': 'no', 'ما_اتقنتش_عروض_تمارين_الواجب': 'no', 'ما_اتقنتش_نقد_تمارين_الواجب': 'no', 'ما_أحسنتش_عروض_تمارين_الواجب': 'no', 'ما_أحسنتش_نقد_تمارين_الواجب': 'no', 'ما_احسنتش_عروض_تمارين_الواجب': 'no', 'ما_احسنتش_نقد_تمارين_الواجب': 'no', 'have_not_mastered_presentations_all_the_homework_exercises_completely': 'no', 'have_not_mastered_criticism_all_the_homework_exercises_completely': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_gerasselt': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_geraschelt': 'no', /* R141 hw */ 'أتقنت_بلاغة_تمارين_الواجب_كلها': 'yes', 'أتقنت_بلاغه_تمارين_الواجب_كلها': 'yes', 'أتقنت_أدب_تمارين_الواجب_كلها': 'yes', 'أتقنت_ادب_تمارين_الواجب_كلها': 'yes', 'اتقنت_بلاغة_تمارين_الواجب_كلها': 'yes', 'اتقنت_بلاغه_تمارين_الواجب_كلها': 'yes', 'اتقنت_أدب_تمارين_الواجب_كلها': 'yes', 'اتقنت_ادب_تمارين_الواجب_كلها': 'yes', 'أحسنت_بلاغة_تمارين_الواجب_كلها': 'yes', 'أحسنت_بلاغه_تمارين_الواجب_كلها': 'yes', 'أحسنت_أدب_تمارين_الواجب_كلها': 'yes', 'أحسنت_ادب_تمارين_الواجب_كلها': 'yes', 'احسنت_بلاغة_تمارين_الواجب_كلها': 'yes', 'احسنت_بلاغه_تمارين_الواجب_كلها': 'yes', 'احسنت_أدب_تمارين_الواجب_كلها': 'yes', 'احسنت_ادب_تمارين_الواجب_كلها': 'yes', 'mastered_rhetoric_all_the_homework_exercises_completely': 'yes', 'mastered_literature_all_the_homework_exercises_completely': 'yes', 'perfected_rhetoric_all_the_homework_exercises_completely': 'yes', 'perfected_literature_all_the_homework_exercises_completely': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_geprasselt': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_geknistert': 'yes', 'ما_أتقنتش_بلاغة_تمارين_الواجب': 'no', 'ما_أتقنتش_بلاغه_تمارين_الواجب': 'no', 'ما_أتقنتش_أدب_تمارين_الواجب': 'no', 'ما_أتقنتش_ادب_تمارين_الواجب': 'no', 'ما_اتقنتش_بلاغة_تمارين_الواجب': 'no', 'ما_اتقنتش_بلاغه_تمارين_الواجب': 'no', 'ما_اتقنتش_أدب_تمارين_الواجب': 'no', 'ما_اتقنتش_ادب_تمارين_الواجب': 'no', 'ما_أحسنتش_بلاغة_تمارين_الواجب': 'no', 'ما_أحسنتش_بلاغه_تمارين_الواجب': 'no', 'ما_أحسنتش_أدب_تمارين_الواجب': 'no', 'ما_أحسنتش_ادب_تمارين_الواجب': 'no', 'ما_احسنتش_بلاغة_تمارين_الواجب': 'no', 'ما_احسنتش_بلاغه_تمارين_الواجب': 'no', 'ما_احسنتش_أدب_تمارين_الواجب': 'no', 'ما_احسنتش_ادب_تمارين_الواجب': 'no', 'have_not_mastered_rhetoric_all_the_homework_exercises_completely': 'no', 'have_not_mastered_literature_all_the_homework_exercises_completely': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_geprasselt': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_geknistert': 'no', /* R140 hw */ 'أتقنت_نحو_تمارين_الواجب_كلها': 'yes', 'اتقنت_نحو_تمارين_الواجب_كلها': 'yes', 'أحسنت_نحو_تمارين_الواجب_كلها': 'yes', 'احسنت_نحو_تمارين_الواجب_كلها': 'yes', 'أتقنت_صرف_تمارين_الواجب_كلها': 'yes', 'اتقنت_صرف_تمارين_الواجب_كلها': 'yes', 'أحسنت_صرف_تمارين_الواجب_كلها': 'yes', 'احسنت_صرف_تمارين_الواجب_كلها': 'yes', 'mastered_grammar_all_the_homework_exercises_completely': 'yes', 'perfected_morphology_all_the_homework_exercises_completely': 'yes', 'mastered_morphology_all_the_homework_exercises_completely': 'yes', 'perfected_grammar_all_the_homework_exercises_completely': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_gebrannt': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_geschwelt': 'yes', 'ما_أتقنتش_نحو_تمارين_الواجب': 'no', 'ما_اتقنتش_نحو_تمارين_الواجب': 'no', 'ما_أحسنتش_نحو_تمارين_الواجب': 'no', 'ما_احسنتش_نحو_تمارين_الواجب': 'no', 'ما_أتقنتش_صرف_تمارين_الواجب': 'no', 'ما_اتقنتش_صرف_تمارين_الواجب': 'no', 'ما_أحسنتش_صرف_تمارين_الواجب': 'no', 'ما_احسنتش_صرف_تمارين_الواجب': 'no', 'have_not_mastered_grammar_all_the_homework_exercises_completely': 'no', 'have_not_mastered_morphology_all_the_homework_exercises_completely': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_gebrannt': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_geschwelt': 'no', /* R139 hw */ 'أتقنت_إصغاء_تمارين_الواجب_كلها': 'yes', 'اتقنت_إصغاء_تمارين_الواجب_كلها': 'yes', 'أحسنت_إصغاء_تمارين_الواجب_كلها': 'yes', 'احسنت_إصغاء_تمارين_الواجب_كلها': 'yes', 'أتقنت_اصغاء_تمارين_الواجب_كلها': 'yes', 'اتقنت_اصغاء_تمارين_الواجب_كلها': 'yes', 'أحسنت_اصغاء_تمارين_الواجب_كلها': 'yes', 'احسنت_اصغاء_تمارين_الواجب_كلها': 'yes', 'أتقنت_مفردات_تمارين_الواجب_كلها': 'yes', 'اتقنت_مفردات_تمارين_الواجب_كلها': 'yes', 'أحسنت_مفردات_تمارين_الواجب_كلها': 'yes', 'احسنت_مفردات_تمارين_الواجب_كلها': 'yes', 'mastered_listening_comprehension_all_the_homework_exercises_completely': 'yes', 'perfected_vocabulary_all_the_homework_exercises_completely': 'yes', 'mastered_vocabulary_all_the_homework_exercises_completely': 'yes', 'perfected_listening_comprehension_all_the_homework_exercises_completely': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_gewetterleuchtet': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_geglost': 'yes', 'ما_أتقنتش_إصغاء_تمارين_الواجب': 'no', 'ما_اتقنتش_إصغاء_تمارين_الواجب': 'no', 'ما_أحسنتش_إصغاء_تمارين_الواجب': 'no', 'ما_احسنتش_إصغاء_تمارين_الواجب': 'no', 'ما_أتقنتش_اصغاء_تمارين_الواجب': 'no', 'ما_اتقنتش_اصغاء_تمارين_الواجب': 'no', 'ما_أحسنتش_اصغاء_تمارين_الواجب': 'no', 'ما_احسنتش_اصغاء_تمارين_الواجب': 'no', 'ما_أتقنتش_مفردات_تمارين_الواجب': 'no', 'ما_اتقنتش_مفردات_تمارين_الواجب': 'no', 'ما_أحسنتش_مفردات_تمارين_الواجب': 'no', 'ما_احسنتش_مفردات_تمارين_الواجب': 'no', 'have_not_mastered_listening_comprehension_all_the_homework_exercises_completely': 'no', 'have_not_mastered_vocabulary_all_the_homework_exercises_completely': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_gewetterleuchtet': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_geglost': 'no', /* R138 hw */ 'أتقنت_إملاء_تمارين_الواجب_كلها': 'yes', 'اتقنت_إملاء_تمارين_الواجب_كلها': 'yes', 'أحسنت_إملاء_تمارين_الواجب_كلها': 'yes', 'احسنت_إملاء_تمارين_الواجب_كلها': 'yes', 'أتقنت_املاء_تمارين_الواجب_كلها': 'yes', 'اتقنت_املاء_تمارين_الواجب_كلها': 'yes', 'أحسنت_املاء_تمارين_الواجب_كلها': 'yes', 'احسنت_املاء_تمارين_الواجب_كلها': 'yes', 'أتقنت_خط_تمارين_الواجب_كلها': 'yes', 'اتقنت_خط_تمارين_الواجب_كلها': 'yes', 'أحسنت_خط_تمارين_الواجب_كلها': 'yes', 'احسنت_خط_تمارين_الواجب_كلها': 'yes', 'mastered_dictation_all_the_homework_exercises_completely': 'yes', 'perfected_handwriting_all_the_homework_exercises_completely': 'yes', 'mastered_handwriting_all_the_homework_exercises_completely': 'yes', 'perfected_dictation_all_the_homework_exercises_completely': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_erstrahlt': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_phosphoresziert': 'yes', 'ما_أتقنتش_إملاء_تمارين_الواجب': 'no', 'ما_اتقنتش_إملاء_تمارين_الواجب': 'no', 'ما_أحسنتش_إملاء_تمارين_الواجب': 'no', 'ما_احسنتش_إملاء_تمارين_الواجب': 'no', 'ما_أتقنتش_املاء_تمارين_الواجب': 'no', 'ما_اتقنتش_املاء_تمارين_الواجب': 'no', 'ما_أحسنتش_املاء_تمارين_الواجب': 'no', 'ما_احسنتش_املاء_تمارين_الواجب': 'no', 'ما_أتقنتش_خط_تمارين_الواجب': 'no', 'ما_اتقنتش_خط_تمارين_الواجب': 'no', 'ما_أحسنتش_خط_تمارين_الواجب': 'no', 'ما_احسنتش_خط_تمارين_الواجب': 'no', 'have_not_mastered_dictation_all_the_homework_exercises_completely': 'no', 'have_not_mastered_handwriting_all_the_homework_exercises_completely': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_erstrahlt': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_phosphoresziert': 'no', /* R137 hw */ 'أتقنت_كلام_تمارين_الواجب_كلها': 'yes', 'أتقنت_حوار_تمارين_الواجب_كلها': 'yes', 'اتقنت_كلام_تمارين_الواجب_كلها': 'yes', 'اتقنت_حوار_تمارين_الواجب_كلها': 'yes', 'أحسنت_كلام_تمارين_الواجب_كلها': 'yes', 'أحسنت_حوار_تمارين_الواجب_كلها': 'yes', 'احسنت_كلام_تمارين_الواجب_كلها': 'yes', 'احسنت_حوار_تمارين_الواجب_كلها': 'yes', 'mastered_speech_all_the_homework_exercises_completely': 'yes', 'perfected_dialogue_all_the_homework_exercises_completely': 'yes', 'mastered_dialogue_all_the_homework_exercises_completely': 'yes', 'perfected_speech_all_the_homework_exercises_completely': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_geflickert': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_erglänzt': 'yes', 'ما_أتقنتش_كلام_تمارين_الواجب': 'no', 'ما_أتقنتش_حوار_تمارين_الواجب': 'no', 'ما_اتقنتش_كلام_تمارين_الواجب': 'no', 'ما_اتقنتش_حوار_تمارين_الواجب': 'no', 'ما_أحسنتش_كلام_تمارين_الواجب': 'no', 'ما_أحسنتش_حوار_تمارين_الواجب': 'no', 'ما_احسنتش_كلام_تمارين_الواجب': 'no', 'ما_احسنتش_حوار_تمارين_الواجب': 'no', 'have_not_mastered_speech_all_the_homework_exercises_completely': 'no', 'have_not_mastered_dialogue_all_the_homework_exercises_completely': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_geflickert': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_erglänzt': 'no', /* R136 hw */ 'أتقنت_ترجمه_تمارين_الواجب_كلها': 'yes', 'أتقنت_محادثه_تمارين_الواجب_كلها': 'yes', 'اتقنت_ترجمه_تمارين_الواجب_كلها': 'yes', 'اتقنت_محادثه_تمارين_الواجب_كلها': 'yes', 'أحسنت_ترجمه_تمارين_الواجب_كلها': 'yes', 'أحسنت_محادثه_تمارين_الواجب_كلها': 'yes', 'احسنت_ترجمه_تمارين_الواجب_كلها': 'yes', 'احسنت_محادثه_تمارين_الواجب_كلها': 'yes', 'mastered_translation_all_the_homework_exercises_completely': 'yes', 'perfected_conversation_all_the_homework_exercises_completely': 'yes', 'mastered_conversation_all_the_homework_exercises_completely': 'yes', 'perfected_translation_all_the_homework_exercises_completely': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_geschienen': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_geflittert': 'yes', 'ما_أتقنتش_ترجمه_تمارين_الواجب': 'no', 'ما_أتقنتش_محادثه_تمارين_الواجب': 'no', 'ما_اتقنتش_ترجمه_تمارين_الواجب': 'no', 'ما_اتقنتش_محادثه_تمارين_الواجب': 'no', 'ما_أحسنتش_ترجمه_تمارين_الواجب': 'no', 'ما_أحسنتش_محادثه_تمارين_الواجب': 'no', 'ما_احسنتش_ترجمه_تمارين_الواجب': 'no', 'ما_احسنتش_محادثه_تمارين_الواجب': 'no', 'have_not_mastered_translation_all_the_homework_exercises_completely': 'no', 'have_not_mastered_conversation_all_the_homework_exercises_completely': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_geschienen': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_geflittert': 'no', /* R136 hw ة */ 'أتقنت_ترجمة_تمارين_الواجب_كلها': 'yes', 'أتقنت_محادثة_تمارين_الواجب_كلها': 'yes', 'اتقنت_ترجمة_تمارين_الواجب_كلها': 'yes', 'اتقنت_محادثة_تمارين_الواجب_كلها': 'yes', 'أحسنت_ترجمة_تمارين_الواجب_كلها': 'yes', 'أحسنت_محادثة_تمارين_الواجب_كلها': 'yes', 'احسنت_ترجمة_تمارين_الواجب_كلها': 'yes', 'احسنت_محادثة_تمارين_الواجب_كلها': 'yes', 'ما_أتقنتش_ترجمة_تمارين_الواجب': 'no', 'ما_أتقنتش_محادثة_تمارين_الواجب': 'no', 'ما_اتقنتش_ترجمة_تمارين_الواجب': 'no', 'ما_اتقنتش_محادثة_تمارين_الواجب': 'no', 'ما_أحسنتش_ترجمة_تمارين_الواجب': 'no', 'ما_أحسنتش_محادثة_تمارين_الواجب': 'no', 'ما_احسنتش_ترجمة_تمارين_الواجب': 'no', 'ما_احسنتش_محادثة_تمارين_الواجب': 'no', /* R135 hw */ 'أتقنت_استماع_تمارين_الواجب_كلها': 'yes', 'اتقنت_استماع_تمارين_الواجب_كلها': 'yes', 'أحسنت_استماع_تمارين_الواجب_كلها': 'yes', 'احسنت_استماع_تمارين_الواجب_كلها': 'yes', 'أتقنت_تحدث_تمارين_الواجب_كلها': 'yes', 'اتقنت_تحدث_تمارين_الواجب_كلها': 'yes', 'أحسنت_تحدث_تمارين_الواجب_كلها': 'yes', 'احسنت_تحدث_تمارين_الواجب_كلها': 'yes', 'mastered_listening_all_the_homework_exercises_completely': 'yes', 'perfected_speaking_all_the_homework_exercises_completely': 'yes', 'mastered_speaking_all_the_homework_exercises_completely': 'yes', 'perfected_listening_all_the_homework_exercises_completely': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_gewabert': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_geflirrt': 'yes', 'ما_أتقنتش_استماع_تمارين_الواجب': 'no', 'ما_اتقنتش_استماع_تمارين_الواجب': 'no', 'ما_أحسنتش_استماع_تمارين_الواجب': 'no', 'ما_احسنتش_استماع_تمارين_الواجب': 'no', 'ما_أتقنتش_تحدث_تمارين_الواجب': 'no', 'ما_اتقنتش_تحدث_تمارين_الواجب': 'no', 'ما_أحسنتش_تحدث_تمارين_الواجب': 'no', 'ما_احسنتش_تحدث_تمارين_الواجب': 'no', 'have_not_mastered_listening_all_the_homework_exercises_completely': 'no', 'have_not_mastered_speaking_all_the_homework_exercises_completely': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_gewabert': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_geflirrt': 'no', /* R134 hw */ 'أتقنت_قراءة_تمارين_الواجب_كلها': 'yes', 'أتقنت_قراءه_تمارين_الواجب_كلها': 'yes', 'اتقنت_قراءة_تمارين_الواجب_كلها': 'yes', 'اتقنت_قراءه_تمارين_الواجب_كلها': 'yes', 'أحسنت_قراءة_تمارين_الواجب_كلها': 'yes', 'أحسنت_قراءه_تمارين_الواجب_كلها': 'yes', 'احسنت_قراءة_تمارين_الواجب_كلها': 'yes', 'احسنت_قراءه_تمارين_الواجب_كلها': 'yes', 'أتقنت_نطق_تمارين_الواجب_كلها': 'yes', 'اتقنت_نطق_تمارين_الواجب_كلها': 'yes', 'أحسنت_نطق_تمارين_الواجب_كلها': 'yes', 'احسنت_نطق_تمارين_الواجب_كلها': 'yes', 'mastered_reading_all_the_homework_exercises_completely': 'yes', 'perfected_pronouncing_all_the_homework_exercises_completely': 'yes', 'mastered_pronouncing_all_the_homework_exercises_completely': 'yes', 'perfected_reading_all_the_homework_exercises_completely': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_geglimmt': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_geglommen': 'yes', 'ما_أتقنتش_قراءة_تمارين_الواجب': 'no', 'ما_أتقنتش_قراءه_تمارين_الواجب': 'no', 'ما_اتقنتش_قراءة_تمارين_الواجب': 'no', 'ما_اتقنتش_قراءه_تمارين_الواجب': 'no', 'ما_أحسنتش_قراءة_تمارين_الواجب': 'no', 'ما_أحسنتش_قراءه_تمارين_الواجب': 'no', 'ما_احسنتش_قراءة_تمارين_الواجب': 'no', 'ما_احسنتش_قراءه_تمارين_الواجب': 'no', 'ما_أتقنتش_نطق_تمارين_الواجب': 'no', 'ما_اتقنتش_نطق_تمارين_الواجب': 'no', 'ما_أحسنتش_نطق_تمارين_الواجب': 'no', 'ما_احسنتش_نطق_تمارين_الواجب': 'no', 'have_not_mastered_reading_all_the_homework_exercises_completely': 'no', 'have_not_mastered_pronouncing_all_the_homework_exercises_completely': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_geglimmt': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_geglommen': 'no', /* R133 hw */ 'أتقنت_تلخيص_تمارين_الواجب_كلها': 'yes', 'أحسنت_تلخيص_تمارين_الواجب_كلها': 'yes', 'أتقنت_كتابة_تمارين_الواجب_كلها': 'yes', 'أتقنت_كتابه_تمارين_الواجب_كلها': 'yes', 'أحسنت_كتابة_تمارين_الواجب_كلها': 'yes', 'أحسنت_كتابه_تمارين_الواجب_كلها': 'yes', 'mastered_summarizing_all_the_homework_exercises_completely': 'yes', 'mastered_writing_all_the_homework_exercises_completely': 'yes', 'perfected_summarizing_all_the_homework_exercises_completely': 'yes', 'perfected_writing_all_the_homework_exercises_completely': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_geprangt': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_geschillert': 'yes', 'ما_أتقنتش_تلخيص_تمارين_الواجب': 'no', 'ما_أحسنتش_تلخيص_تمارين_الواجب': 'no', 'ما_أتقنتش_كتابة_تمارين_الواجب': 'no', 'ما_أتقنتش_كتابه_تمارين_الواجب': 'no', 'ما_أحسنتش_كتابة_تمارين_الواجب': 'no', 'ما_أحسنتش_كتابه_تمارين_الواجب': 'no', 'have_not_mastered_summarizing_all_the_homework_exercises_completely': 'no', 'have_not_mastered_writing_all_the_homework_exercises_completely': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_geprangt': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_geschillert': 'no', /* R132 hw */ 'أتقنت_مراجعة_تمارين_الواجب_كلها': 'yes', 'أتقنت_مراجعه_تمارين_الواجب_كلها': 'yes', 'أحسنت_مراجعة_تمارين_الواجب_كلها': 'yes', 'أحسنت_مراجعه_تمارين_الواجب_كلها': 'yes', 'أتقنت_حفظ_تمارين_الواجب_كلها': 'yes', 'أحسنت_حفظ_تمارين_الواجب_كلها': 'yes', 'mastered_reviewing_all_the_homework_exercises_completely': 'yes', 'mastered_memorizing_all_the_homework_exercises_completely': 'yes', 'perfected_reviewing_all_the_homework_exercises_completely': 'yes', 'perfected_memorizing_all_the_homework_exercises_completely': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_geblendet': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_gegleißt': 'yes', 'ما_أتقنتش_مراجعة_تمارين_الواجب': 'no', 'ما_أتقنتش_مراجعه_تمارين_الواجب': 'no', 'ما_أحسنتش_مراجعة_تمارين_الواجب': 'no', 'ما_أحسنتش_مراجعه_تمارين_الواجب': 'no', 'ما_أتقنتش_حفظ_تمارين_الواجب': 'no', 'ما_أحسنتش_حفظ_تمارين_الواجب': 'no', 'have_not_mastered_reviewing_all_the_homework_exercises_completely': 'no', 'have_not_mastered_memorizing_all_the_homework_exercises_completely': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_geblendet': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_gegleißt': 'no', /* R131 hw */ 'أتقنت_تمرين_تمارين_الواجب_كلها': 'yes', 'أحسنت_تمرين_تمارين_الواجب_كلها': 'yes', 'أتقنت_مذاكره_تمارين_الواجب_كلها': 'yes', 'أتقنت_مذاكرة_تمارين_الواجب_كلها': 'yes', 'أحسنت_مذاكره_تمارين_الواجب_كلها': 'yes', 'أحسنت_مذاكرة_تمارين_الواجب_كلها': 'yes', 'mastered_exercising_all_the_homework_exercises_completely': 'yes', 'mastered_studying_all_the_homework_exercises_completely': 'yes', 'perfected_exercising_all_the_homework_exercises_completely': 'yes', 'perfected_studying_all_the_homework_exercises_completely': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_geflimmert': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_geglitzert': 'yes', 'ما_أتقنتش_تمرين_تمارين_الواجب': 'no', 'ما_أحسنتش_تمرين_تمارين_الواجب': 'no', 'ما_أتقنتش_مذاكره_تمارين_الواجب': 'no', 'ما_أتقنتش_مذاكرة_تمارين_الواجب': 'no', 'ما_أحسنتش_مذاكره_تمارين_الواجب': 'no', 'ما_أحسنتش_مذاكرة_تمارين_الواجب': 'no', 'have_not_mastered_exercising_all_the_homework_exercises_completely': 'no', 'have_not_mastered_studying_all_the_homework_exercises_completely': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_geflimmert': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_geglitzert': 'no', /* R130 hw */ 'أتقنت_تدريب_تمارين_الواجب_كلها': 'yes', 'أحسنت_تدريب_تمارين_الواجب_كلها': 'yes', 'mastered_training_all_the_homework_exercises_completely': 'yes', 'mastered_drilling_all_the_homework_exercises_completely': 'yes', 'perfected_training_all_the_homework_exercises_completely': 'yes', 'perfected_drilling_all_the_homework_exercises_completely': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_geblitzt': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_geflackert': 'yes', 'ما_أتقنتش_تدريب_تمارين_الواجب': 'no', 'ما_أحسنتش_تدريب_تمارين_الواجب': 'no', 'have_not_mastered_training_all_the_homework_exercises_completely': 'no', 'have_not_mastered_drilling_all_the_homework_exercises_completely': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_geblitzt': 'no', /* R129 hw */ 'أتقنت_ممارسه_تمارين_الواجب_كلها': 'yes', 'أتقنت_ممارسة_تمارين_الواجب_كلها': 'yes', 'أحسنت_ممارسه_تمارين_الواجب_كلها': 'yes', 'أحسنت_ممارسة_تمارين_الواجب_كلها': 'yes', 'mastered_practising_all_the_homework_exercises_completely': 'yes', 'mastered_practicing_all_the_homework_exercises_completely': 'yes', 'perfected_practising_all_the_homework_exercises_completely': 'yes', 'perfected_practicing_all_the_homework_exercises_completely': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_gejubelt': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_gefeiert': 'yes', 'ما_أتقنتش_ممارسه_تمارين_الواجب': 'no', 'ما_أتقنتش_ممارسة_تمارين_الواجب': 'no', 'ما_أحسنتش_ممارسه_تمارين_الواجب': 'no', 'ما_أحسنتش_ممارسة_تمارين_الواجب': 'no', 'have_not_mastered_practising_all_the_homework_exercises_completely': 'no', 'have_not_mastered_practicing_all_the_homework_exercises_completely': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_gejubelt': 'no', /* R128 hw */ 'أتقنت_تطبيق_تمارين_الواجب_كلها': 'yes', 'أحسنت_تطبيق_تمارين_الواجب_كلها': 'yes', 'mastered_applying_all_the_homework_exercises_completely': 'yes', 'perfected_applying_all_the_homework_exercises_completely': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_geprunkt': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_gefunkelt': 'yes', 'ما_أتقنتش_تطبيق_تمارين_الواجب': 'no', 'ما_أحسنتش_تطبيق_تمارين_الواجب': 'no', 'have_not_mastered_applying_all_the_homework_exercises_completely': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_geprunkt': 'no', /* R127 hw */ 'أتقنت_تنفيذ_تمارين_الواجب_كلها': 'yes', 'أحسنت_تنفيذ_تمارين_الواجب_كلها': 'yes', 'mastered_executing_all_the_homework_exercises_completely': 'yes', 'perfected_executing_all_the_homework_exercises_completely': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_exzelliert': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_gepunktet': 'yes', 'ما_أتقنتش_تنفيذ_تمارين_الواجب': 'no', 'ما_أحسنتش_تنفيذ_تمارين_الواجب': 'no', 'have_not_mastered_executing_all_the_homework_exercises_completely': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_exzelliert': 'no', /* R126 hw */ 'أتقنت_أداء_تمارين_الواجب_كلها': 'yes', 'أحسنت_أداء_تمارين_الواجب_كلها': 'yes', 'mastered_performing_all_the_homework_exercises_completely': 'yes', 'perfected_performing_all_the_homework_exercises_completely': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_obsiegt': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_reüssiert': 'yes', 'ما_أتقنتش_أداء_تمارين_الواجب': 'no', 'ما_أحسنتش_أداء_تمارين_الواجب': 'no', 'have_not_mastered_performing_all_the_homework_exercises_completely': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_obsiegt': 'no', /* R125 hw */ 'أتقنت_إنجاز_تمارين_الواجب_كلها': 'yes', 'أحسنت_إنجاز_تمارين_الواجب_كلها': 'yes', 'mastered_completing_all_the_homework_exercises_completely': 'yes', 'perfected_completing_all_the_homework_exercises_completely': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_gesiegt': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_dominiert': 'yes', 'ما_أتقنتش_إنجاز_تمارين_الواجب': 'no', 'ما_أحسنتش_إنجاز_تمارين_الواجب': 'no', 'have_not_mastered_completing_all_the_homework_exercises_completely': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_gesiegt': 'no', /* R124 hw */ 'أتقنت_حل_تمارين_الواجب_كلها': 'yes', 'أحسنت_حل_تمارين_الواجب_كلها': 'yes', 'mastered_solving_all_the_homework_exercises_completely': 'yes', 'perfected_solving_all_the_homework_exercises_completely': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_triumphiert': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_excelliert': 'yes', 'ما_أتقنتش_حل_تمارين_الواجب': 'no', 'ما_أحسنتش_حل_تمارين_الواجب': 'no', 'have_not_mastered_solving_all_the_homework_exercises_completely': 'no', 'have_not_perfected_solving_all_the_homework_exercises_completely': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_triumphiert': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_excelliert': 'no', /* R123 hw */ 'أتقنت_في_تمارين_الواجب_كلها': 'yes', 'أحسنت_في_تمارين_الواجب_كلها': 'yes', 'mastered_in_all_the_homework_exercises_completely': 'yes', 'perfected_in_all_the_homework_exercises_completely': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_gemeistert': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_perfektioniert': 'yes', 'ما_أتقنتش_في_تمارين_الواجب': 'no', 'ما_أحسنتش_في_تمارين_الواجب': 'no', 'have_not_mastered_in_all_the_homework_exercises_completely': 'no', 'have_not_perfected_in_all_the_homework_exercises_completely': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_gemeistert': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_perfektioniert': 'no', /* R122 hw */ 'تعاليت_في_تمارين_الواجب_كلها': 'yes', 'تساميت_في_تمارين_الواجب_كلها': 'yes', 'rose_above_in_all_the_homework_exercises_completely': 'yes', 'soared_in_all_the_homework_exercises_completely': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_emporgestiegen': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_hochgestiegen': 'yes', 'ما_تعاليتش_في_تمارين_الواجب': 'no', 'ما_تساميتش_في_تمارين_الواجب': 'no', 'have_not_risen_above_in_all_the_homework_exercises_completely': 'no', 'have_not_soared_in_all_the_homework_exercises_completely': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_emporgestiegen': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_hochgestiegen': 'no', /* R121 hw */ 'شمخت_في_تمارين_الواجب_كلها': 'yes', 'ارتفعت_في_تمارين_الواجب_كلها': 'yes', 'rose_high_in_all_the_homework_exercises_completely': 'yes', 'ascended_in_all_the_homework_exercises_completely': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_emporgeragt': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_aufgestiegen': 'yes', 'ما_شمختش_في_تمارين_الواجب': 'no', 'ما_ارتفعتش_في_تمارين_الواجب': 'no', 'have_not_risen_high_in_all_the_homework_exercises_completely': 'no', 'have_not_ascended_in_all_the_homework_exercises_completely': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_emporgeragt': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_aufgestiegen': 'no', /* R120 hw */ 'انتصبت_في_تمارين_الواجب_كلها': 'yes', 'استوت_في_تمارين_الواجب_كلها': 'yes', 'stood_erect_in_all_the_homework_exercises_completely': 'yes', 'became_level_in_all_the_homework_exercises_completely': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_aufgestanden': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_eben_geworden': 'yes', 'ما_انتصبتش_في_تمارين_الواجب': 'no', 'ما_استوتش_في_تمارين_الواجب': 'no', 'have_not_stood_erect_in_all_the_homework_exercises_completely': 'no', 'have_not_become_level_in_all_the_homework_exercises_completely': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_aufgestanden': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_eben_geworden': 'no', /* R119 hw */ 'استقامت_في_تمارين_الواجب_كلها': 'yes', 'اعتدلت_في_تمارين_الواجب_كلها': 'yes', 'straightened_up_in_all_the_homework_exercises_completely': 'yes', 'became_upright_in_all_the_homework_exercises_completely': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_aufgerichtet': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_gerade_geworden': 'yes', 'ما_استقامتش_في_تمارين_الواجب': 'no', 'ما_اعتدلتش_في_تمارين_الواجب': 'no', 'have_not_straightened_up_in_all_the_homework_exercises_completely': 'no', 'have_not_become_upright_in_all_the_homework_exercises_completely': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_aufgerichtet': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_gerade_geworden': 'no', /* R118 hw */ 'شببت_في_تمارين_الواجب_كلها': 'yes', 'كبرت_في_تمارين_الواجب_كلها': 'yes', 'grew_tall_in_all_the_homework_exercises_completely': 'yes', 'grew_bigger_in_all_the_homework_exercises_completely': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_groß_geworden': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_herangewachsen': 'yes', 'ما_شببتش_في_تمارين_الواجب': 'no', 'ما_كبرتش_في_تمارين_الواجب': 'no', 'have_not_grown_tall_in_all_the_homework_exercises_completely': 'no', 'have_not_grown_bigger_in_all_the_homework_exercises_completely': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_groß_geworden': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_herangewachsen': 'no', /* R117 hw */ 'ترعرعت_في_تمارين_الواجب_كلها': 'yes', 'نمت_في_تمارين_الواجب_كلها': 'yes', 'grew_up_in_all_the_homework_exercises_completely': 'yes', 'grew_in_all_the_homework_exercises_completely': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_aufgewachsen': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_gewachsen': 'yes', 'ما_ترعرعتش_في_تمارين_الواجب': 'no', 'ما_نمتش_في_تمارين_الواجب': 'no', 'have_not_grown_up_in_all_the_homework_exercises_completely': 'no', 'have_not_grown_in_all_the_homework_exercises_completely': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_aufgewachsen': 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_gewachsen': 'no', /* R116 hw */ 'تفتحت_في_تمارين_الواجب_كلها': 'yes', 'أزهرت_في_تمارين_الواجب_كلها': 'yes', 'ازهرت_في_تمارين_الواجب_كلها': 'yes', opened_up_in_all_the_homework_exercises_completely: 'yes', blossomed_in_all_the_homework_exercises_completely: 'yes', 'in_allen_hausaufgabenübungen_gänzlich_aufgegangen': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_erblüht': 'yes', 'ما_تفتحتش_في_تمارين_الواجب': 'no', 'ما_أزهرتش_في_تمارين_الواجب': 'no', 'ما_ازهرتش_في_تمارين_الواجب': 'no', have_not_opened_up_in_all_the_homework_exercises_completely: 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_aufgegangen': 'no', /* R115 hw */ 'نضجت_في_تمارين_الواجب_كلها': 'yes', 'اكتملت_في_تمارين_الواجب_كلها': 'yes', matured_in_all_the_homework_exercises_completely: 'yes', completed_in_all_the_homework_exercises_completely: 'yes', 'in_allen_hausaufgabenübungen_gänzlich_ausgereift': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_vollendet': 'yes', 'ما_نضجتش_في_تمارين_الواجب': 'no', 'ما_اكتملتش_في_تمارين_الواجب': 'no', have_not_matured_in_all_the_homework_exercises_completely: 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_ausgereift': 'no', /* R114 hw */ 'ازدهرت_في_تمارين_الواجب_كلها': 'yes', 'أينعت_في_تمارين_الواجب_كلها': 'yes', 'اينعت_في_تمارين_الواجب_كلها': 'yes', flourished_in_all_the_homework_exercises_completely: 'yes', ripened_in_all_the_homework_exercises_completely: 'yes', 'in_allen_hausaufgabenübungen_gänzlich_aufgeblüht': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_gereift': 'yes', 'ما_ازدهرتش_في_تمارين_الواجب': 'no', 'ما_أينعتش_في_تمارين_الواجب': 'no', 'ما_اينعتش_في_تمارين_الواجب': 'no', have_not_flourished_in_all_the_homework_exercises_completely: 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_aufgeblüht': 'no', /* R113 hw */ 'توهجت_في_تمارين_الواجب_كلها': 'yes', 'أشرقت_في_تمارين_الواجب_كلها': 'yes', 'اشرقت_في_تمارين_الواجب_كلها': 'yes', glowed_in_all_the_homework_exercises_completely: 'yes', radiated_in_all_the_homework_exercises_completely: 'yes', 'in_allen_hausaufgabenübungen_gänzlich_geleuchtet': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_geflammt': 'yes', 'ما_توهجتش_في_تمارين_الواجب': 'no', 'ما_أشرقتش_في_تمارين_الواجب': 'no', 'ما_اشرقتش_في_تمارين_الواجب': 'no', have_not_glowed_in_all_the_homework_exercises_completely: 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_geleuchtet': 'no', /* R112 hw */ 'لمعت_في_تمارين_الواجب_كلها': 'yes', 'ساطعت_في_تمارين_الواجب_كلها': 'yes', sparkled_in_all_the_homework_exercises_completely: 'yes', glimmered_in_all_the_homework_exercises_completely: 'yes', 'in_allen_hausaufgabenübungen_gänzlich_geglüht': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_geschimmert': 'yes', 'ما_لمعتش_في_تمارين_الواجب': 'no', 'ما_ساطعتش_في_تمارين_الواجب': 'no', have_not_sparkled_in_all_the_homework_exercises_completely: 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_geglüht': 'no', /* R111 hw */ 'أبدعت_في_تمارين_الواجب_كلها': 'yes', 'ابدعت_في_تمارين_الواجب_كلها': 'yes', 'تألقت_في_تمارين_الواجب_كلها': 'yes', 'تالقت_في_تمارين_الواجب_كلها': 'yes', excelled_creatively_in_all_the_homework_exercises_completely: 'yes', shone_in_all_the_homework_exercises_completely: 'yes', 'in_allen_hausaufgabenübungen_gänzlich_brilliert': 'yes', 'in_allen_hausaufgabenübungen_gänzlich_gestrahlt': 'yes', 'ما_أبدعتش_في_تمارين_الواجب': 'no', 'ما_ابدعتش_في_تمارين_الواجب': 'no', 'ما_تألقتش_في_تمارين_الواجب': 'no', 'ما_تالقتتتش_في_تمارين_الواجب': 'no', 'ما_تالقتتش_في_تمارين_الواجب': 'no', have_not_shone_in_all_the_homework_exercises_completely: 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_gestrahlt': 'no', /* R110 hw */ 'تفوقت_في_تمارين_الواجب_كلها': 'yes', 'تميزت_في_تمارين_الواجب_كلها': 'yes', excelled_in_all_the_homework_exercises_completely: 'yes', outperformed_in_all_the_homework_exercises_completely: 'yes', 'in_allen_hausaufgabenübungen_gänzlich_übertroffen': 'yes', 'ما_تفوقتش_في_تمارين_الواجب': 'no', 'ما_تميزتش_في_تمارين_الواجب': 'no', have_not_outperformed_in_all_the_homework_exercises_completely: 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_übertroffen': 'no', /* R109 hw */ 'برعت_في_تمارين_الواجب_كلها': 'yes', 'تمكنت_من_تمارين_الواجب_كلها': 'yes', excelled_at_all_the_homework_exercises_completely: 'yes', 'in_allen_hausaufgabenübungen_gänzlich_geglänzt': 'yes', 'ما_برعتش_في_تمارين_الواجب': 'no', 'ما_تمكنتش_من_تمارين_الواجب': 'no', have_not_excelled_at_all_the_homework_exercises_completely: 'no', 'nicht_in_allen_hausaufgabenübungen_gänzlich_geglänzt': 'no', /* R108 hw */ 'أتقنت_تمارين_الواجب_كلها': 'yes', 'اتقنت_تمارين_الواجب_كلها': 'yes', 'أجدت_تمارين_الواجب_كلها': 'yes', 'اجدت_تمارين_الواجب_كلها': 'yes', mastered_all_the_homework_exercises_completely: 'yes', perfected_all_the_homework_exercises_completely: 'yes', 'alle_hausaufgabenübungen_gänzlich_gemeistert': 'yes', 'alle_hausaufgabenübungen_gänzlich_perfektioniert': 'yes', 'ما_أتقنتش_تمارين_الواجب': 'no', 'ما_اتقنتش_تمارين_الواجب': 'no', 'ما_أجدتش_تمارين_الواجب': 'no', 'ما_اجدتش_تمارين_الواجب': 'no', have_not_mastered_all_the_homework_exercises_completely: 'no', have_not_perfected_all_the_homework_exercises_completely: 'no', 'die_hausaufgabenübungen_nicht_gänzlich_gemeistert': 'no', 'die_hausaufgabenübungen_nicht_gänzlich_perfektioniert': 'no', /* R107 hw */ 'استوعبت_تمارين_الواجب_كلها': 'yes', 'فهمت_تمارين_الواجب_كلها': 'yes', understood_all_the_homework_exercises_completely: 'yes', comprehended_all_the_homework_exercises_completely: 'yes', 'alle_hausaufgabenübungen_gänzlich_verstanden': 'yes', 'alle_hausaufgabenübungen_gänzlich_begriffen': 'yes', 'ما_استوعبتش_تمارين_الواجب': 'no', 'ما_فهمتش_تمارين_الواجب': 'no', have_not_understood_all_the_homework_exercises_completely: 'no', 'die_hausaufgabenübungen_nicht_gänzlich_verstanden': 'no', /* R106 hw */ 'حفظت_تمارين_الواجب_كلها': 'yes', memorized_all_the_homework_exercises_completely: 'yes', 'alle_hausaufgabenübungen_gänzlich_auswendig_gelernt': 'yes', 'ما_حفظتش_تمارين_الواجب': 'no', have_not_memorized_all_the_homework_exercises_completely: 'no', 'die_hausaufgabenübungen_nicht_gänzlich_auswendig_gelernt': 'no', /* R105 hw */ 'ذاكرت_تمارين_الواجب_كلها': 'yes', studied_all_the_homework_exercises_completely: 'yes', 'alle_hausaufgabenübungen_gänzlich_gelernt': 'yes', 'ما_ذاكرتش_تمارين_الواجب': 'no', have_not_studied_all_the_homework_exercises_completely: 'no', 'die_hausaufgabenübungen_nicht_gänzlich_gelernt': 'no', /* R104 hw */ 'راجعت_تمارين_الواجب_كلها': 'yes', reviewed_all_the_homework_exercises_completely: 'yes', 'alle_hausaufgabenübungen_gänzlich_durchgearbeitet': 'yes', 'ما_راجعتش_تمارين_الواجب': 'no', have_not_reviewed_all_the_homework_exercises_completely: 'no', 'die_hausaufgabenübungen_nicht_gänzlich_durchgearbeitet': 'no', /* R103 hw */ 'تدربت_على_تمارين_الواجب_كلها': 'yes', 'تدربت_علي_تمارين_الواجب_كلها': 'yes', trained_on_all_the_homework_exercises_completely: 'yes', 'alle_hausaufgabenübungen_gänzlich_trainiert': 'yes', 'ما_تدربتش_على_تمارين_الواجب': 'no', 'ما_تدربتش_علي_تمارين_الواجب': 'no', have_not_trained_on_all_the_homework_exercises_completely: 'no', 'die_hausaufgabenübungen_nicht_gänzlich_trainiert': 'no', /* R102 hw */ 'مارست_تمارين_الواجب_كلها': 'yes', practiced_all_the_homework_exercises_completely: 'yes', 'alle_hausaufgabenübungen_gänzlich_geübt': 'yes', 'ما_مارستش_تمارين_الواجب': 'no', have_not_practiced_all_the_homework_exercises_completely: 'no', 'die_hausaufgabenübungen_nicht_gänzlich_geübt': 'no', /* R101 hw */ 'طبقت_تمارين_الواجب_كلها': 'yes', applied_all_the_homework_exercises_completely: 'yes', 'alle_hausaufgabenübungen_gänzlich_angewendet': 'yes', 'ما_طبقتتش_تمارين_الواجب': 'no', have_not_applied_all_the_homework_exercises_completely: 'no', 'die_hausaufgabenübungen_nicht_gänzlich_angewendet': 'no', /* R100 hw */ 'نفذت_تمارين_الواجب_كلها': 'yes', carried_out_all_the_homework_exercises_completely: 'yes', 'alle_hausaufgabenübungen_gänzlich_durchgeführt': 'yes', 'ما_نفذتش_تمارين_الواجب': 'no', have_not_carried_out_all_the_homework_exercises_completely: 'no', 'die_hausaufgabenübungen_nicht_gänzlich_durchgeführt': 'no', /* R99 hw */ 'أديت_تمارين_الواجب_كلها': 'yes', 'اديت_تمارين_الواجب_كلها': 'yes', performed_all_the_homework_exercises_completely: 'yes', 'alle_hausaufgabenübungen_gänzlich_ausgeführt': 'yes', 'ما_أديتش_تمارين_الواجب': 'no', 'ما_اديتش_تمارين_الواجب': 'no', have_not_performed_all_the_homework_exercises_completely: 'no', 'die_hausaufgabenübungen_nicht_gänzlich_ausgeführt': 'no', /* R98 hw */ 'غطيت_تمارين_الواجب_كلها': 'yes', accomplished_all_the_homework_exercises_completely: 'yes', 'alle_hausaufgabenübungen_gänzlich_vollendet': 'yes', 'ما_غطيتش_تمارين_الواجب': 'no', have_not_accomplished_all_the_homework_exercises_completely: 'no', 'die_hausaufgabenübungen_nicht_gänzlich_vollendet': 'no', /* R97 hw */ 'حليت_تمارين_الواجب_كلها': 'yes', solved_all_the_homework_exercises_completely: 'yes', 'alle_hausaufgabenübungen_gänzlich_gelöst': 'yes', 'ما_حليتش_تمارين_الواجب': 'no', have_not_solved_all_the_homework_exercises_completely: 'no', 'die_hausaufgabenübungen_nicht_gänzlich_gelöst': 'no', /* R96 hw */ 'قفلت_تمارين_الواجب_كلها': 'yes', completed_all_the_homework_exercises_completely: 'yes', 'alle_hausaufgabenübungen_gänzlich_erledigt': 'yes', 'ما_قفلتش_تمارين_الواجب': 'no', have_not_completed_all_the_homework_exercises_completely: 'no', 'die_hausaufgabenübungen_nicht_gänzlich_erledigt': 'no', /* R95 hw */ 'ختمت_تمارين_الواجب_كلها': 'yes', wrapped_up_all_the_homework_exercises_completely: 'yes', 'alle_hausaufgabenübungen_gänzlich_abgeschlossen': 'yes', 'ما_ختمتش_تمارين_الواجب': 'no', have_not_wrapped_up_all_the_homework_exercises_completely: 'no', 'die_hausaufgabenübungen_nicht_gänzlich_abgeschlossen': 'no', /* R94 hw */ 'كملت_تمارين_الواجب_كلها': 'yes', done_all_the_homework_exercises_completely: 'yes', 'alle_hausaufgabenübungen_komplett_abgeschlossen': 'yes', 'ما_كملتش_تمارين_الواجب': 'no', have_not_done_all_the_homework_exercises_completely: 'no', 'die_hausaufgabenübungen_nicht_komplett_abgeschlossen': 'no', /* R93 hw */ 'alle_hausaufgabenübungen_komplett_erledigt': 'yes', did_not_finish_all_the_homework_exercises_completely: 'no', 'die_hausaufgabenübungen_nicht_komplett_erledigt': 'no', /* R92 hw */ completed_all_the_homework_exercises_fully: 'yes', 'alle_hausaufgabenübungen_komplett_ausgeführt': 'yes', did_not_complete_all_the_homework_exercises_fully: 'no', 'die_hausaufgabenübungen_nicht_komplett_ausgeführt': 'no', /* R91 hw */ completed_all_the_homework_exercises_entirely: 'yes', 'alle_hausaufgabenübungen_vollständig_ausgeführt': 'yes', did_not_complete_all_the_homework_exercises_entirely: 'no', 'die_hausaufgabenübungen_nicht_vollständig_ausgeführt': 'no', /* R90 hw */ finished_all_the_homework_exercises_completely: 'yes', 'alle_hausaufgabenübungen_vollständig_erledigt': 'yes', 'die_hausaufgabenübungen_nicht_vollständig_erledigt': 'no', /* R89 hw */ got_all_the_homework_exercises_finished_completely: 'yes', 'alle_hausaufgabenübungen_vollständig_fertig_gelöst': 'yes', did_not_get_the_homework_exercises_finished: 'no', 'die_hausaufgabenübungen_nicht_vollständig_fertig_gelöst': 'no', /* R88 hw */ 'أكملت_حل_تمارين_الواجب_كلها': 'yes', 'اكملت_حل_تمارين_الواجب_كلها': 'yes', got_all_the_homework_exercises_solved_completely: 'yes', 'alle_hausaufgabenübungen_vollständig_abgeschlossen_gelöst': 'yes', 'ما_أكملتش_حل_تمارين_الواجب': 'no', 'ما_اكملتش_حل_تمارين_الواجب': 'no', did_not_get_the_homework_exercises_solved: 'no', 'die_hausaufgabenübungen_nicht_vollständig_abgeschlossen_gelöst': 'no', /* R87 hw */ 'انهيت_حل_تمارين_الواجب_كلها': 'yes', finished_up_solving_all_the_homework_exercises: 'yes', 'alle_hausaufgabenübungen_abgeschlossen_gelöst': 'yes', 'ما_انهيتش_حل_تمارين_الواجب': 'no', did_not_finish_up_solving_the_homework_exercises: 'no', 'die_hausaufgabenübungen_nicht_abgeschlossen_gelöst': 'no', /* R86 hw */ 'أنجزت_حل_تمارين_الواجب_كلها': 'yes', 'انجزت_حل_تمارين_الواجب_كلها': 'yes', accomplished_solving_all_the_homework_exercises: 'yes', 'alle_hausaufgabenübungen_erfolgreich_gelöst': 'yes', 'ما_أنجزتش_حل_تمارين_الواجب': 'no', 'ما_انجزتش_حل_تمارين_الواجب': 'no', did_not_accomplish_solving_the_homework_exercises: 'no', 'die_hausaufgabenübungen_nicht_erfolgreich_gelöst': 'no', /* R85 hw */ 'خلصت_حل_تمارين_الواجب_كلها': 'yes', 'ما_خلصتش_حل_تمارين_الواجب': 'no', /* R84 hw */ 'فرغت_من_حل_تمارين_الواجب_كلها': 'yes', wrapped_up_solving_all_the_homework_exercises: 'yes', 'alle_hausaufgabenübungen_zu_ende_gelöst': 'yes', 'ما_فرغتش_من_حل_تمارين_الواجب': 'no', did_not_wrap_up_solving_the_homework_exercises: 'no', 'die_hausaufgabenübungen_nicht_zu_ende_gelöst': 'no', /* R83 hw */ 'أتممت_حل_تمارين_الواجب_كلها': 'yes', 'اتممت_حل_تمارين_الواجب_كلها': 'yes', completed_solving_all_the_homework_exercises: 'yes', 'alle_hausaufgabenübungen_vollständig_gelöst': 'yes', 'ما_أتممتش_حل_تمارين_الواجب': 'no', 'ما_اتممتش_حل_تمارين_الواجب': 'no', did_not_complete_solving_the_homework_exercises: 'no', 'die_hausaufgabenübungen_nicht_vollständig_gelöst': 'no', /* R82 hw */ 'استكملت_تمارين_الواجب_كلها': 'yes', completed_all_the_homework_exercises_in_full: 'yes', 'alle_hausaufgabenübungen_vollständig_abgeschlossen': 'yes', 'ما_استكملتش_تمارين_الواجب': 'no', did_not_complete_the_homework_exercises_in_full: 'no', 'die_hausaufgabenübungen_nicht_vollständig_abgeschlossen': 'no', /* R81 hw */ 'أتممت_تمارين_الواجب_كلها': 'yes', 'اتممت_تمارين_الواجب_كلها': 'yes', completed_all_homework_exercises_fully: 'yes', 'alle_hausaufgabenübungen_vollendet': 'yes', 'ما_أتممتش_تمارين_الواجب': 'no', 'ما_اتممتش_تمارين_الواجب': 'no', did_not_complete_all_the_homework_exercises: 'no', 'die_hausaufgabenübungen_nicht_vollendet': 'no', /* R80 hw */ 'أنهيت_تمارين_الواجب_كلها': 'yes', 'انهيت_تمارين_الواجب_كلها': 'yes', wrapped_up_all_the_homework_exercises: 'yes', 'alle_hausaufgabenübungen_beendet': 'yes', 'ما_أنهيتش_تمارين_الواجب': 'no', 'ما_انهيتش_تمارين_الواجب': 'no', did_not_wrap_up_the_homework_exercises: 'no', 'die_hausaufgabenübungen_nicht_beendet': 'no', /* R79 hw */ 'أكملت_تمارين_الواجب_كلها': 'yes', 'اكملت_تمارين_الواجب_كلها': 'yes', finished_the_homework_exercises_completely: 'yes', 'alle_hausaufgabenübungen_abgeschlossen': 'yes', 'ما_أكملتش_تمارين_الواجب': 'no', 'ما_اكملتش_تمارين_الواجب': 'no', did_not_complete_the_homework_exercises: 'no', 'die_hausaufgabenübungen_nicht_abgeschlossen': 'no', /* R78 hw */ 'أنجزت_تمارين_الواجب_كلها': 'yes', 'انجزت_تمارين_الواجب_كلها': 'yes', completed_every_homework_exercise: 'yes', 'alle_hausaufgabenübungen_erledigt': 'yes', 'ما_أنجزتش_تمارين_الواجب': 'no', 'ما_انجزتش_تمارين_الواجب': 'no', did_not_do_the_homework_exercises: 'no', 'die_hausaufgabenübungen_nicht_erledigt': 'no', /* R77 hw */ 'خلصت_تمارين_الواجب_كلها': 'yes', finished_all_the_homework_exercises: 'yes', 'alle_hausaufgabenübungen_fertig_gemacht': 'yes', 'ما_خلصتش_تمارين_الواجب': 'no', did_not_finish_the_homework_exercises: 'no', 'die_hausaufgabenübungen_nicht_fertig_gemacht': 'no', /* R76 hw */ 'أنهيت_حل_تمارين_الواجب_كلها': 'yes', finished_solving_all_the_homework_exercises: 'yes', 'alle_hausaufgabenübungen_fertig_gelöst': 'yes', 'ما_أنهيتش_حل_تمارين_الواجب': 'no', did_not_finish_solving_the_homework_exercises: 'no', 'die_hausaufgabenübungen_nicht_fertig_gelöst': 'no', /* R75 hw */ 'خلصت_حل_كل_الواجب': 'yes', finished_solving_all_the_homework: 'yes', 'die_gesamte_hausaufgabe_fertig_gelöst': 'yes', 'ما_خلصتش_حل_الواجب': 'no', did_not_finish_solving_the_homework: 'no', 'die_hausaufgabe_nicht_fertig_gelöst': 'no', /* R74 hw */ 'جاوبت_علي_كل_أسئله_الواجب': 'yes', 'جاوبت_على_كل_أسئلة_الواجب': 'yes', answered_every_homework_question: 'yes', 'alle_hausaufgabenfragen_beantwortet': 'yes', 'ما_جاوبتش_علي_أسئله_الواجب': 'no', 'ما_جاوبتش_على_أسئلة_الواجب': 'no', did_not_answer_the_homework_questions: 'no', 'hausaufgabenfragen_nicht_beantwortet': 'no', /* R73 hw */ 'حليت_كل_أسئله_الواجب_النهارده': 'yes', 'حليت_كل_أسئلة_الواجب_النهاردة': 'yes', solved_every_homework_question_today: 'yes', 'alle_hausaufgabenfragen_heute_gelöst': 'yes', 'سبت_أسئله_الواجب_فاضيه': 'no', 'سبت_أسئلة_الواجب_فاضية': 'no', left_the_homework_questions_blank: 'no', 'hausaufgabenfragen_leer_gelassen': 'no', /* R72 hw */ 'خلصت_كل_تمارين_الواجب_النهارده': 'yes', 'خلصت_كل_تمارين_الواجب_النهاردة': 'yes', completed_every_homework_exercise_today: 'yes', 'alle_hausaufgabenübungen_heute_erledigt': 'yes', 'سبت_الواجب_من_غير_ما_أحله': 'no', 'سبت_الواجب_من_غير_ما_احله': 'no', left_the_homework_completely_unsolved: 'no', 'hausaufgaben_komplett_ungelöst_gelassen': 'no', /* R71 hw */ 'كملت_حل_الواجب_كله': 'yes', finished_all_the_homework: 'yes', hausaufgaben_restlos_erledigt: 'yes', 'الواجب_لسه_ناقص_ما_كملش': 'no', homework_not_done_yet: 'no', hausaufgaben_noch_nicht_erledigt: 'no', /* R70 hw */ 'أنهيت_كل_واجباتي': 'yes', completed_all_my_homework: 'yes', alle_hausaufgaben_fertig_gemacht: 'yes', 'لسه_ما_خلصتش_الواجب': 'no', homework_is_still_unfinished: 'no', hausaufgaben_noch_nicht_fertig: 'no', 'خلصت_الواجب_كله_بنجاح': 'yes', finished_every_homework_task: 'yes', alle_aufgaben_zu_hause_erledigt: 'yes', 'ما_عملتش_الواجب_النهارده': 'no', 'ما_عملتش_الواجب_النهاردة': 'no', did_not_do_the_homework_today: 'no', hausaufgaben_heute_nicht_gemacht: 'no', 'حل_الواجب_من_أوله_لآخره': 'yes', completed_all_the_homework_exercises: 'yes', alle_hausaufgaben_erledigt: 'yes', 'الواجب_مش_معمول_خالص': 'no', no_homework_was_done_at_all: 'no', 'كملت_الواجب_كله_للآخر': 'yes', finished_every_homework_question: 'yes', 'أنجزت_كل_تمارين_الواجب': 'yes', 'انجزت_كل_تمارين_الواجب': 'yes', 'الواجب_فاضي_ما_اتكتبش_فيه_حاجه': 'no', 'الواجب_فاضي_ما_اتكتبش_فيه_حاجة': 'no', homework_page_left_completely_blank: 'no', 'ما_كتبتش_ولا_كلمه_في_الواجب': 'no', 'ما_كتبتش_ولا_كلمة_في_الواجب': 'no', /* R67 hw */ 'خلصت_كل_الواجب_من_أوله_لآخره': 'yes', all_homework_completed_in_full: 'yes', 'أنهت_كل_أسئله_الواجب': 'yes', 'أنهت_كل_أسئلة_الواجب': 'yes', 'الواجب_لسه_ما_اتعملش_منه_حاجه': 'no', 'الواجب_لسه_ما_اتعملش_منه_حاجة': 'no', homework_completely_untouched: 'no', 'ما_فتحتش_كراسه_الواجب': 'no', 'ما_فتحتش_كراسة_الواجب': 'no', /* R66 hw */ homework_done_from_start_to_finish: 'yes', 'خلصت_الواجب_كله_من_أوله_لآخره': 'yes', 'أنهت_حل_الواجب_بالكامل': 'yes', 'انهت_حل_الواجب_بالكامل': 'yes', 'الواجب_ما_اتعملش_ولا_سؤال': 'no', homework_not_even_started: 'no', 'ما_حلتش_ولا_سؤال_في_الواجب': 'no', /* R65 hw */ homework_completed_in_full: 'yes', 'خلصت_الواجب_من_أوله_لآخره': 'yes', 'أنهت_الواجب_من_أوله_لآخره': 'yes', 'الواجب_ما_اتحلش_خالص': 'no', 'الواجب_ما_اتكتبش_خالص': 'no', homework_never_done: 'no', /* R64 */ 'الواجب_اتحل_من_أوله_لآخره': 'yes', homework_fully_completed_today: 'yes', 'أنهت_الواجب_بالكامل': 'yes', 'انهت_الواجب_بالكامل': 'yes', 'خلصت_كل_أسئله_الواجب': 'yes', 'خلصت_كل_أسئلة_الواجب': 'yes', 'الواجب_لسه_ما_اتفتحش': 'no', homework_still_not_done: 'no', 'الواجب_خلص_كله_النهارده': 'yes', 'الواجب_خلص_كله_النهاردة': 'yes', homework_done_completely: 'yes', 'أنجزت_الواجب_كامل': 'yes', homework_was_not_done_at_all: 'no', /* R63 hw */ /* R62 hw */ 'خلصت_الواجب_كله_علي_الآخر': 'yes', 'خلصت_الواجب_كله_على_الآخر': 'yes', homework_is_all_complete: 'yes', 'أنهت_كل_الواجبات': 'yes', 'انهت_كل_الواجبات': 'yes', 'الواجب_ما_اتعملش_منه_حاجه': 'no', 'الواجب_ما_اتعملش_منه_حاجة': 'no', homework_not_attempted: 'no', /* R61 hw */ 'خلصت_حل_الواجب': 'yes', all_homework_done: 'yes', 'أنهت_حل_الواجب': 'yes', homework_all_finished: 'yes', 'لسه_الواجب_زي_ما_هو': 'no', did_none_of_the_homework: 'no', /* R60 hw */ 'كملت_الواجب': 'yes', 'أنجزت_الواجب': 'yes', homework_completed_fully: 'yes', 'واجبها_خلص': 'yes', 'كملت_كل_الواجب': 'yes', homework_untouched: 'no', 'لسه_الواجب_ما_خلصش': 'no', 'ما_كملتش_الواجب': 'no', homework_left_undone: 'no', 'الواجب_لسه_ما_اتحلش': 'no', forgot_the_homework: 'no', /* R59 hw */ homework_finished_completely: 'yes', hausaufgabe_fertig_gemacht: 'yes', 'أنهت_الواجب_كله': 'yes', homework_not_done_at_all: 'no', 'لسه_ما_حلتش_الواجب': 'no', /* R58 hw */ 'نعم': 'yes', 'ايوه': 'yes', 'أيوه': 'yes', 'لا': 'no', 'بدون': 'none', 'لا_يوجد': 'none', 'تم': 'yes', 'عمل': 'yes', 'لم_يتم': 'no', 'معملش': 'no', 'done': 'yes', 'عملها': 'yes', 'عمله': 'yes', 'حلها': 'yes', 'حله': 'yes', 'خلصها': 'yes', 'أنجزها': 'yes', 'ما_عملهاش': 'no', 'ما_حلهاش': 'no', 'معملهاش': 'no', 'لم_يحل': 'no', 'كتبها': 'yes', 'راجعها': 'yes', 'ذاكرها': 'yes', 'حل_الواجب': 'yes', gemacht: 'yes', erledigt: 'yes', 'ما_كتبهاش': 'no', 'ما_راجعهاش': 'no', 'لم_يكتب': 'no', 'nicht_gemacht': 'no', 'nicht_erledigt': 'no', 'سلمها': 'yes', 'سلمه': 'yes', 'بعتها': 'yes', 'أرسلها': 'yes', submitted: 'yes', handed_in: 'yes', turned_in: 'yes', 'نسي_الواجب': 'no', 'نساها': 'no', 'ما_سلمهاش': 'no', not_submitted: 'no', forgot: 'no', 'حل_نصها': 'partial', 'نص_الواجب': 'partial', half_done: 'partial', partially_done: 'partial', 'حل_جزء': 'partial', partial: 'partial', 'عمل_الواجب': 'yes', done_it: 'yes', finished_it: 'yes', 'محلهاش': 'no', almost_done: 'partial', nearly_finished: 'partial', started_it: 'partial', did_most_of_it: 'partial', 'خلص_أغلبها': 'partial', 'بدأ_فيها': 'partial', 'حل_معظمها': 'partial', 'حلها_كلها': 'yes', 'كملها': 'yes', 'عمل_نصها': 'partial', teilweise_erledigt: 'partial', nearly_done: 'partial', mostly_done: 'partial', 'حل_أغلبه': 'partial', 'خلص_الواجب': 'yes', 'لم_يحلها': 'no', 'عملت_نصها': 'partial', 'حلت_نصها': 'partial', 'عمل_نصف_الواجب': 'partial', halfway_done: 'partial', did_half: 'partial', 'حل_جزء_منها': 'partial', teilweise_gemacht: 'partial', halb_erledigt: 'partial', 'عملت_الواجب': 'yes', 'حل_الواجب_كله': 'yes', finished_homework: 'yes', homework_done: 'yes', completed_it: 'yes', 'تم_حل_الواجب': 'yes', 'خلصته': 'yes', 'ما_عملش_الواجب': 'no', 'معملش_الواجب': 'no', did_not_do_it: 'no', "didn't_do_it": 'no', not_done: 'no', 'لم_يعمل_الواجب': 'no', 'ما_حلش': 'no', 'عملت_أغلبه': 'partial', 'خلصت_نصه': 'partial', solved_half: 'partial', finished_half: 'partial', 'بدأت_وحليت_نصه': 'partial', 'حلتها_كلها': 'yes', 'عملته_كله': 'yes', 'كملته': 'yes', 'لسه_ما_عملتهاش': 'no', 'ما_بدأتش': 'no', 'لم_أبدأ': 'no', 'خلصت_الواجب_كله': 'yes', 'حليت_كل_الأسئلة': 'yes', 'حليت_كل_الأسئله': 'yes', finished_all_homework: 'yes', done_everything: 'yes', alles_erledigt: 'yes', hausaufgaben_gemacht: 'yes', 'عملت_معظمه': 'partial', 'أغلب_الواجب_اتعمل': 'partial', most_of_it_done: 'partial', fast_fertig: 'partial', 'لسه_شغال_عليه': 'partial', 'بدأت_بس_ما_خلصتش': 'partial', started_but_not_finished: 'partial', angefangen: 'partial', 'ما_عملتش_الواجب': 'no', 'نسيت_الواجب': 'no', forgot_homework: 'no', vergessen: 'no', 'خلصت_كل_حاجه': 'yes', 'كله_اتعمل': 'yes', all_done: 'yes', alles_gemacht: 'yes', halb_fertig: 'partial', 'ما_حلتش_حاجه': 'no', nothing_done: 'no', nichts_gemacht: 'no', 'لسه_ما_بدأتش': 'no', not_started: 'no', noch_nicht_angefangen: 'no', 'عملت_الواجب_كله': 'yes', 'الواجب_خلص': 'yes', 'عملت_نص_الواجب': 'partial', halb_gemacht: 'partial', 'لسه_شغاله_فيه': 'partial', still_working: 'partial', noch_dabei: 'partial', 'الواجب_ما_اتعملش': 'no', homework_not_done: 'no', hausaufgaben_nicht_gemacht: 'no', 'حلت_كل_الواجب': 'yes', 'أنهت_الواجب': 'yes', 'انهت_الواجب': 'yes', 'الواجب_اتحل': 'yes', 'homework_completed': 'yes', 'hausaufgaben_erledigt': 'yes', 'fertig_mit_den_hausaufgaben': 'yes', 'حلت_جزء': 'partial', 'عملت_جزء_منه': 'partial', 'partly_done': 'partial', 'لسه_مخلصتش': 'partial', 'not_finished_yet': 'partial', 'الواجب_ناقص': 'partial', 'homework_incomplete': 'partial', 'لم_تحل_الواجب': 'no', 'الواجب_لسه_ما_اتعملش': 'no', 'homework_missing': 'no', 'hausaufgaben_fehlen': 'no', 'keine_hausaufgaben_gemacht': 'no', 'الواجب_جاهز': 'yes', 'homework_ready': 'yes', 'hausaufgaben_fertig': 'yes', 'واجبها_جاهز': 'yes', 'half_the_homework': 'partial', 'almost_done_homework': 'partial', 'واجبها_ناقص_سؤال': 'partial', 'حلت_أغلب_الواجب': 'partial', 'الواجب_مش_جاهز': 'no', 'نسيت_تعمل_الواجب': 'no', 'الواجب_اتنسي': 'no', 'الواجب_اتنسى': 'no', 'homework_not_ready': 'no' , 'الواجب_اتعمل_كله': 'yes', 'حلته_كله': 'yes', 'ناقصها_سؤالين': 'partial', two_questions_left: 'partial', 'حلت_معظمه': 'partial', homework_undone: 'no', hausaufgabe_unvollständig: 'partial', homework_not_touched: 'no', 'ما_لمستش_الواجب': 'no', 'الواجب_خلصان': 'yes' /* R53 hw */, 'homework_all_done': 'yes', 'hausaufgabe_komplett_gemacht': 'yes', 'الواجب_خلص_كله': 'yes', 'الواجب_اتعمل_بالكامل': 'yes', 'homework_completely_done': 'yes', 'الواجب_فاضي': 'no', 'homework_left_blank': 'no', 'hausaufgabe_leer_gelassen': 'no', 'ما_عملتش_أي_واجب': 'no', 'ما_عملتش_اي_واجب': 'no' /* R56 hw */, 'الواجب_محلول_كله': 'yes', homework_fully_done: 'yes', 'hausaufgabe_vollständig_gemacht': 'yes', 'خلصت_الواجب_بالكامل': 'yes', 'الواجب_لسه_فاضي': 'no', homework_not_started: 'no', hausaufgabe_nicht_angefangen: 'no', 'ما_بدأتش_الواجب': 'no', 'ما_بداتش_الواجب': 'no' /* R57 hw */, 'الواجب_محلول_بالكامل': 'yes', homework_fully_solved: 'yes', hausaufgabe_komplett_erledigt: 'yes', 'الواجب_ما_اتعملش_خالص': 'no', 'ما_فتحتش_الواجب': 'no', hausaufgabe_gar_nicht_gemacht: 'no' /* R55 hw */, 'الواجب_كامل': 'yes', hausaufgabe_vollständig: 'yes', 'الواجب_اتحل_كله': 'yes', 'الواجب_ما_اتكتبش': 'no', homework_not_written: 'no', hausaufgabe_nicht_gemacht: 'no', 'لسه_ما_بدأتش_الواجب': 'no' /* R54 hw */ /* R52 hw */ /* R51 hw */ /* R50 hw */ /* R49 hw */  /* R48 hw */ /* R47 hw */ /* R46 hw */ /* R45 hw */ /* R44 hw */ /* R43 hw almost/started/most */ /* R42 hw partial */ /* R41 hw submission */ /* R40 hw verbs */ } as Record<string,string>)[hw0] || hw0; // R36+R37+R39 hw verbs
  if (hw === 'yes') {
    return lang === 'ar' ? 'تم الحل بالكامل 👍' : lang === 'de' ? 'Vollständig erledigt 👍' : 'Completed fully 👍';
  }
  if (hw === 'partial') {
    // R42: half-done homework read as no recorded state at all.
    return lang === 'ar' ? 'تم الحل جزئياً' : lang === 'de' ? 'Teilweise erledigt' : 'Partially completed';
  }
  if (hw === 'no') {
    return lang === 'ar' ? 'لم يتم الحل 👎' : lang === 'de' ? 'Nicht erledigt 👎' : 'Not completed 👎';
  }
  if (hw === 'none') {
    return lang === 'ar' ? 'لا يوجد واجب سابق' : lang === 'de' ? 'Keine Hausaufgabe' : 'None assigned';
  }
  return '';
};

/**
 * Payment collection UI inside LessonControlModal should only be shown when:
 * 1. The lesson is a quick/trial single lesson, OR
 * 2. The group/student is billed per individual session (per_lesson / cycleTotalSessions <= 1), OR
 * 3. The billing cycle has completed on this session (e.g., Session 4 of 4 or Session 8 of 8).
 */
export function shouldShowLessonPaymentCollection(params: {
  isQuick?: boolean;
  isPerLessonGroup?: boolean;
  currentSessionNumber?: number;
  cycleTotalSessions?: number;
}): boolean {
  // P2-N6 (documented as intentional, not removed): a quick/trial lesson
  // is a standalone paid session, never part of a billing cycle — so its
  // report always shows payment collection, even though the cycle math
  // would call it "session 1 of 4". LessonControlModal also marks quick
  // lessons per-lesson (isPerLessonGroup), so this is a second safety net
  // for any other caller. Encoded by lessonCycleNumbering TEST Q.
  // R30: isQuick/isPerLessonGroup:'false' (truthy) showed payment
  // collection mid-cycle; a boolean total read as a 1-lesson cycle;
  // Arabic-digit counts compared as strings. Cycle status belongs
  // on the LAST lesson only — variant flags/counts read canonical.
  if (flagTrue(params.isQuick)) return true;
  if (flagTrue(params.isPerLessonGroup)) return true;
  const total = recordedCount(params.cycleTotalSessions);
  const current = recordedCount(params.currentSessionNumber);
  // A missing/corrupt total with session >= 2 is mid-cycle evidence,
  // not a 1-lesson cycle; no info at all keeps the legacy show.
  if (total === 0) return current <= 1;
  return total === 1 || current >= total;
}

/**
 * Students who were PRESENT but have no dictation grade, no exam grade and
 * no performance rating — their Grades + academic-level sections would stay
 * empty in the parent portal. Pure function: the lesson-report save nudge
 * (LessonControlModal) and its tests share exactly this logic. Absent
 * students are excluded (their grades are stripped at save anyway).
 */
export interface ReportGradesGap {
  studentId: string;
  studentName: string;
}

export function findStudentsMissingGrades(
  students: { id: string; name: string }[],
  attendance: Record<string, string>,
  dictationGrades: Record<string, number | undefined>,
  examGrades: Record<string, number | undefined>,
  performance: Record<string, { level?: string } | undefined>
): ReportGradesGap[] {
  const gaps: ReportGradesGap[] = [];
  // Review23 round13: null grade maps crashed the nudge; duplicate
  // student rows listed the same gap twice.
  const safeAttendance = attendance || {};
  const safeDictation = dictationGrades || {};
  const safeExam = examGrades || {};
  const safePerformance = performance || {};
  const seenStudentIds = new Set<string>();
  for (const st of students || []) {
    const sid = trimId((st as any)?.id); // R30: padded duplicate row
    if (!st || !sid || seenStudentIds.has(sid)) continue;
    seenStudentIds.add(sid);
    const attendanceToken = String(entryForStudent(safeAttendance, sid) || '').trim().toLowerCase();
    if (attendanceToken === 'absent' || attendanceToken === 'غائب' || attendanceToken === 'غياب') continue;
    // N9-L7: -1 is the "no dictation / no exam" sentinel, not a grade —
    // counting it hid the missing-grades nudge exactly when it should fire.
    // Team12: NaN / out-of-range grades counted as recorded and hid
    // the nudge; a whitespace-only level counted as a rating.
    // R30: a recorded grade stored as a string/Arabic digits ('8',
    // '٨') read as missing and re-nudged; boolean is not a grade.
    const isGrade = (v: unknown) => {
      if (typeof v !== 'number' && typeof v !== 'string') return false;
      const n = parseHumanNumber(v);
      return Number.isFinite(n) && n >= 0 && n <= 10;
    };
    const hasDictation = isGrade(entryForStudent(safeDictation, sid));
    const hasExam = isGrade(entryForStudent(safeExam, sid));
    const hasRating = Boolean(String(entryForStudent(safePerformance, sid)?.level || '').trim());
    if (!hasDictation && !hasExam && !hasRating) {
      gaps.push({ studentId: st.id, studentName: st.name || '' });
    }
  }
  return gaps;
}

/**
 * Effective paid state of a lesson for the report modal (offline auto-paid
 * rule, user request 2026-11-29).
 *
 * Offline (in-person) lessons are paid on the spot, so they default to paid.
 * The ONLY evidence of an explicit payment decision is a studentPayments
 * entry (lesson-level or report-level, either `status` or `paymentStatus`
 * shape): the payment toggle and the save path write those; lesson creation
 * never does. A bare top-level paymentStatus of 'pending' is a system stamp
 * (creation / quick-lesson report / save fallback) and must NOT count as a
 * decision — otherwise the offline default never fires. A top-level status
 * of 'paid' (lesson or report) is always explicit: nothing in the system
 * stamps 'paid'. Cancelled lessons never default to paid.
 *
 * P2-3 (re-review 2026-12-01): the offline default is also price-aware.
 * A lesson with no price at all (0 = "no price", never a real price — a
 * genuinely free lesson is 'exempted', not 0) must NOT default to paid:
 * stamping 'paid' on 0 settles the lesson without ever asking the teacher
 * for the price, and Finance then never bills it. Pass hasPricedStudent
 * false when no student of the lesson has a fee > 0; when the caller does
 * not know (undefined), the old behaviour is kept so existing callers and
 * tests are unaffected.
 */
/**
 * Effective offline-ness for payment: a lesson typed offline, or an
 * untargeted group lesson of an offline group mistyped 'online' (R1-7).
 * A genuinely online 1-on-1 (studentId set) stays online.
 */
export function isEffectivelyOfflineLesson(lesson: any, targetGroup?: any): boolean {
  if (!lesson) return false;
  if (normToken(lesson.type) === 'offline') return true;
  return Boolean(trimId(lesson.groupId) && !trimId(lesson.studentId) && normToken(targetGroup?.type) === 'offline');
}

/**
 * Per-student effective paid state — the single rule every surface reads
 * (Finance due cycles, portal snapshot, dispatch reminders, profiles):
 * an explicit per-student entry wins (paid/exempted = settled,
 * pending/not_paid/partial = still due, so Abdo's explicit unpaid mark on
 * an offline lesson sticks); a top-level/report 'paid' is explicit; with
 * no entry at all an offline lesson is paid by rule when it has a price
 * (0 = no price, never auto-paid). Cancelled/deleted never paid.
 */
export function isLessonEffectivelyPaidForStudent(
  lesson: any,
  studentId: string,
  opts?: { group?: any; hasPrice?: boolean }
): boolean {
  // R30: deleted:'false' never auto-paid (offline lesson re-billed);
  // a padded studentPayments key hid the explicit entry.
  if (!lesson || isGoneLessonRow(lesson) || normToken(lesson.status) === 'cancelled') return false;
  const entry =
    entryForStudent(lesson.studentPayments, studentId) ??
    entryForStudent(lesson.report?.studentPayments, studentId);
  const entryStatus = entry ? normToken(entry.status) || normToken(entry.paymentStatus) : '';
  // Review23 round3: paid-on-0 parity with resolveEffectiveLessonPaid
  // — a groupless paid stamp/entry with no money behind it settles
  // nothing. This per-student rule returned true, so Finance/portal
  // hid the single lesson while the aggregate rule billed it.
  const groupless = !trimId(lesson.groupId);
  // R30: grouped amountPaid read as paid-on-0; boolean as 1 EGP.
  const moneyBehind = recordedMoney(lesson.amountPaid) > 0
    || recordedMoney(lesson.report?.amountPaid) > 0
    || recordedMoney(entry?.amountPaid ?? entry?.amount) > 0;
  const paidOnZero = groupless && !moneyBehind;
  if (entryStatus === 'exempted') return true;
  if (entryStatus === 'paid') return !paidOnZero;
  // Review 2026-12-15 P2-20: an explicit per-student pending/unpaid
  // entry beats a stale top-level 'exempted' — the old order settled
  // a student Abdo had explicitly marked unpaid.
  if (entryStatus) return false;
  if (normToken(lesson.paymentStatus) === 'exempted' || normToken(lesson.report?.paymentStatus) === 'exempted') return true;
  if (normToken(lesson.paymentStatus) === 'paid' || normToken(lesson.report?.paymentStatus) === 'paid') return !paidOnZero;
  const hasPrice =
    opts?.hasPrice ??
    (recordedMoney(lesson.amountDue) > 0 || recordedMoney(entry?.amountDue) > 0);
  return hasPrice && isEffectivelyOfflineLesson(lesson, opts?.group);
}

export function resolveEffectiveLessonPaid(
  lesson: {
    type?: string;
    status?: string;
    deleted?: boolean;
    groupId?: string;
    amountPaid?: number;
    paymentStatus?: string;
    studentPayments?: Record<string, any> | null;
    report?: {
      paymentStatus?: string;
      amountPaid?: number;
      studentPayments?: Record<string, any> | null;
    } | null;
  } | null | undefined,
  studentIds: string[],
  hasPricedStudent?: boolean,
  targetGroup?: any
): boolean {
  if (!lesson || isGoneLessonRow(lesson) || normToken(lesson.status) === 'cancelled') return false;
  const ids = [...new Set((studentIds || []).map(trimId).filter(Boolean))];
  const topSettled = normToken(lesson.paymentStatus) === 'paid' || normToken(lesson.report?.paymentStatus) === 'paid'
    || normToken(lesson.paymentStatus) === 'exempted' || normToken(lesson.report?.paymentStatus) === 'exempted';
  if (ids.length === 0) return topSettled;
  // Aggregate of the per-student rule (isLessonEffectivelyPaidForStudent):
  // EVERY listed student must be settled. The old order returned true on
  // a stale top-level 'paid' stamp even when a student carried an
  // explicit unpaid entry (Abdo's mark must stick — P2-20 parity), read
  // a top-level 'exempted' online lesson as pending, and called a lesson
  // paid when only one of its students had a paid entry.
  const groupless = !lesson.groupId && !targetGroup?.id;
  return ids.every((stId) => {
    const entries = [
      entryForStudent(lesson.studentPayments, stId),
      entryForStudent(lesson.report?.studentPayments, stId),
    ];
    const entry = entries[0] ?? entries[1];
    const s = entry ? normToken(entry.status) || normToken(entry.paymentStatus) : '';
    if (s === 'exempted') return true;
    // Paid-on-0: a groupless paid stamp/entry with no money behind it
    // settles nothing (0 is never paid); group report-card paid may
    // carry no per-lesson amount and stays settled.
    const paidOnZero = groupless
      && (normToken(lesson.paymentStatus) === 'paid' || normToken(lesson.report?.paymentStatus) === 'paid'
        || entries.some((e) => (normToken(e?.status) || normToken(e?.paymentStatus)) === 'paid'))
      && !(recordedMoney(lesson.amountPaid) > 0
        || recordedMoney(lesson.report?.amountPaid) > 0
        || entries.some((e) => (normToken(e?.status) || normToken(e?.paymentStatus)) === 'paid'
          && recordedMoney(e?.amountPaid ?? e?.amount) > 0));
    if (s === 'paid') return !paidOnZero;
    if (s) return false;
    if (topSettled) return !paidOnZero;
    if (hasPricedStudent === false) return false;
    return isEffectivelyOfflineLesson(lesson, targetGroup);
  });
}

