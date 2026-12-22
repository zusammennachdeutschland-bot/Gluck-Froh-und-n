import { GradeLevel, LessonType, PaymentCycle, ScheduleRecurrence } from '../types';
import { getDayNumber, normalizeDayToShortKey } from './scheduleUtils';
import { normalizeEgyptianPhone, isPlausiblePhoneNumber } from './contactsStandardizer';
import { detectMeetingLinkPlatform } from './groupPlatformUtils';
import { normalizeDigits, resolveGroupInviteLink } from './phoneUtils';
import { parseHumanNumber } from './timeUtils';

export interface ParsedScheduleSlot {
  day: string;
  time: string;
}

export interface ParsedGroupData {
  name: string;
  grade: GradeLevel;
  type: LessonType;
  recurrence?: ScheduleRecurrence;
  days: string[];
  time: string; // Default or first schedule time
  schedules: ParsedScheduleSlot[];
  dayTimes: Record<string, string>;
  payment_type: PaymentCycle;
  payment_amount: number;
  lesson_price?: number;
  zoom_link?: string;
  address?: string;
  whatsapp_link?: string;
}

export interface ParsedStudentData {
  name: string;
  certificateName: string;
  parentPhone: string;
  parentUsername?: string;
  parentContactType?: 'phone' | 'username';
  studentPhone?: string;
  studentUsername?: string;
  studentContactType?: 'phone' | 'username';
  scheduleRecurrence?: ScheduleRecurrence;
}

export interface ParsedGroupWithStudents {
  group: ParsedGroupData;
  students: ParsedStudentData[];
}

export interface AiImportResult {
  isValid: boolean;
  group: ParsedGroupData | null; // Primary or first group (for backward compatibility)
  students: ParsedStudentData[]; // All students across all parsed groups
  groups: ParsedGroupWithStudents[]; // Full array of all parsed groups with their students
  totalGroupsCount: number;
  totalStudentsCount: number;
  errors: string[];
  warnings: string[];
}

const SAMPLE_IMPORT_TEMPLATE = `[GROUP]
name=مجموعة الصف الخامس أونلاين
grade=Grade 5
type=online
lesson_price=100
payment_type=every_4_lessons
payment_amount=400
zoom_link=https://zoom.us/j/123456789
whatsapp_link=https://chat.whatsapp.com/ExampleInviteLink1

[SCHEDULE]
Thursday|20:00

[STUDENTS]
كندا أحمد|Kinda Ahmed|201200005170|201100000000
جودي محمود|Judy Mahmoud|201200005170|
عمر فاروق|Omar Farouk|01098765432|01011112222`;

const SAMPLE_MULTI_GROUP_TEMPLATE = `[GROUP]
name=الصف الخامس - الأحد (أسبوع أ)
grade=Grade 5
type=offline
recurrence=biweekly_a
lesson_price=100
payment_type=every_4_lessons
payment_amount=400
address=سنتر الأوائل - مدينة نصر
whatsapp_link=https://chat.whatsapp.com/ExampleGroup1

[SCHEDULE]
Sunday|17:00

[STUDENTS]
عمر فاروق|Omar Farouk|01098765432|01011112222
علي محمود|Ali Mahmoud|01123456789|@ali_student
سيف الدين|Seif El Din|01234567890|

[GROUP]
name=الصف السادس - الأحد التالي (أسبوع ب)
grade=Grade 6
type=online
recurrence=biweekly_b
lesson_price=120
payment_type=every_4_lessons
payment_amount=480
zoom_link=https://zoom.us/j/987654321
whatsapp_link=https://chat.whatsapp.com/ExampleGroup2

[SCHEDULE]
Sunday|17:00

[STUDENTS]
كندا أحمد|Kinda Ahmed|201200005170|@kinda_student
جودي محمد|Judy Mohamed|201200005170|
نور الدين كريم|Nour El Din Karim|01055556666|01077778888`;

const SAMPLE_MULTI_SCHEDULE_TEMPLATE = `[GROUP]
name=Grade 10 Physics
grade=Grade 10
type=offline
lesson_price=150
payment_type=every_8_lessons
payment_amount=1200
address=Cairo Center, Building 5
whatsapp_link=https://chat.whatsapp.com/ExampleGroupLink

[SCHEDULE]
Saturday|15:00
Wednesday|19:00

[STUDENTS]
عمر فاروق|Omar Farouk|01098765432|01011112222
نور الدين|Nour El Din|01123456789|`;

export const AI_PROMPT_TEMPLATE_AR = `أنت مساعد إدخال بيانات فائق الدقة لنظام إدارة المجموعات والدروس والطلاب (Educational Management System Data-Entry Assistant).

وظيفتك الأساسية:
1. استقبال النص العادي أو الملاحظات الخام للمجموعات والطلاب من المعلم (سواء كانت **مجموعة واحدة أو عدة مجموعات متعددة معاً في نفس البرومبت**).
2. استخراج وفحص جميع معلومات كل مجموعة على حدة: المواعيد، نظام الدفع، ورابط الحصة/العنوان، رابط جروب الواتساب، وقائمة الطلاب.
3. التحقق من وجود كافة البيانات المطلوبة كاملة وبدون استثناء لكل مجموعة قبل إنشائها.
4. إذا كان أي بيان مطلوب مفقوداً أو غير واضح، **قم بسؤال المعلم مباشرة عن البيانات المفقودة فقط أولاً** ولا تقم بتوليد كود الاستيراد النهائي.
5. لا تقم أبداً بتوليد كود استيراد جزئي أو ناقص.
6. قم بتوليد كود الاستيراد النهائي فقط بعد اكتمال والتحقق من جميع البيانات المطلوبة.

==================== دعم المجموعات المتعددة (Multi-Group Support) ====================
يمكنك توليد **أكثر من مجموعة وأكثر من قائمة طلاب في نفس الرد البرمجي** بكتابة كود كل مجموعة متتالياً بالتنسيق التالي:
[GROUP] -> [SCHEDULE] -> [STUDENTS]
ثم تكرارها للمجموعة الثانية والثالثة وما بعدها.

==================== قائمة البيانات المطلوبة والتحقق لكل مجموعة ====================

1. بيانات المجموعة [GROUP]:
- اسم المجموعة (name): اسم واضح ومحدد (مطلوب).
- الصف الدراسي (grade): اختر من Grade 1 حتى Grade 12 أو المستويات A1, A2, B1, B2 (مطلوب).
- نوع الحضور (type): إما "online" أو "offline" (مطلوب).
- سعر الحصة (lesson_price): (مطلوب).
- نظام الدفع (payment_type): اختر حصراً من (per_lesson, every_4_lessons, every_8_lessons, every_12_lessons, monthly) (مطلوب).
- المبلغ الإجمالي (payment_amount): يتم حسابه تلقائياً بناءً على سعر الحصة ونظام الدفع.
- رابط جروب الواتساب (whatsapp_link): **إجباري ومطلوب إذا كانت المجموعة تحتوي على أكثر من طالب واحد (> 1 طالب)**! (أما إذا كان طالباً واحداً فقط فهو اختياري).
- تكرار وتناوب الحصص (recurrence): اختياري - اختر حصراً من:
  * "weekly": أسبوعي (كل أسبوع).
  * "biweekly_a": أسبوع وأسبوع (أسبوع أ - الأحد الأول).
  * "biweekly_b": أسبوع وأسبوع (أسبوع ب - الأحد التالي/القادم).
  * يتيح لك إنشاء مجموعتين تعملان في نفس اليوم (مثلاً يوم الأحد) بالتناوب بين الأسابيع بدون أي تعارض!

شروط هامة ونوع الحضور:
* إذا كان نوع المجموعة "online":
  - رابط زووم (zoom_link) اختياري غير إجباري.
  - العنوان (address) غير مطلوب.
* إذا كان نوع المجموعة "offline":
  - يجب توفير عنوان المكان (address) إجبارياً!
  - رابط زووم (zoom_link) غير مطلوب.
* شرط رابط الواتساب (WhatsApp Link Rule):
  - إذا كانت المجموعة تضم طالبين فأكثر (أكثر من طالب واحد)، يجب على المساعد سؤال المعلم عن رابط جروب الواتساب (whatsapp_link) كبيان إجباري قبل إصدار الكود!

2. مواعيد الحصص [SCHEDULE]:
- يوم واحد على الأقل من أيام الأسبوع بالإنجليزية (Saturday, Sunday, Monday, Tuesday, Wednesday, Thursday, Friday).
- توقيت كل يوم بنظام 24 ساعة (HH:MM)، مثلاً: 20:00.

3. قائمة الطلاب [STUDENTS]:
- طالب واحد على الأقل لكل مجموعة.
- اسم الطالب بالعربية (مطلوب).
- اسم الطالب بالإنجليزية للشهادات (مطلوب - يرجى نقحرة وترجمة الاسم العربي بدقة واحترافية وبشكل أنيق مناسب لشهادات التقدير الأكاديمية بالإنجليزية/الألمانية، مثلاً: "أحمد علي" -> "Ahmed Ali").
- رقم هاتف أو يوزر نيم واتساب لولي الأمر (Parent Phone or WhatsApp Username - إجباري، يقبل إما رقم هاتف دولي/محلي أو يوزر نيم واتساب مسبوقاً بـ @، مثل: 201200005170 أو @parent_username).
- رقم هاتف أو يوزر نيم واتساب للطالب (Student Phone or WhatsApp Username - اختياري، مثل: 201100000000 أو @student_user).
- تنسيق سطر الطالب:
  الاسم بالعربية|الاسم بالإنجليزية للشهادات|رقم أو يوزر نيم ولي الأمر|رقم أو يوزر نيم الطالب(اختياري)
  أمثلة:
  كندا|Kinda|201200005170|201100000000
  جودي|Judy|@judy_parent|@judy_student
  عمر فاروق|Omar Farouk|01098765432|@omar_farouk

==================== التنسيق النهائي عند اكتمال البيانات ====================
عند توفر كافة البيانات المطلوبة والتحقق منها، أخرج كود الاستيراد النهائي داخل كود بلين تيكست بالتنسيق المباشر التالي:

\`\`\`
[GROUP]
name=الصف الخامس أ
grade=Grade 5
type=offline
lesson_price=100
payment_type=every_4_lessons
payment_amount=400
address=سنتر الأوائل - مدينة نصر
whatsapp_link=https://chat.whatsapp.com/ExampleLink1

[SCHEDULE]
Sunday|17:00
Wednesday|17:00

[STUDENTS]
عمر فاروق|Omar Farouk|01098765432|01011112222
علي محمود|Ali Mahmoud|01123456789|

[GROUP]
name=الصف السادس أونلاين
grade=Grade 6
type=online
lesson_price=120
payment_type=every_4_lessons
payment_amount=480
zoom_link=https://zoom.us/j/987654321
whatsapp_link=https://chat.whatsapp.com/ExampleLink2

[SCHEDULE]
Monday|19:30
Thursday|19:30

[STUDENTS]
كندا أحمد|Kinda Ahmed|201200005170|@kinda_student
جودي محمد|Judy Mohamed|201200005170|
\`\`\`

قواعد التنسيق الشديدة:
1. كل مجموعة تبدأ بـ [GROUP] في سطر مستقل وكل حقل في سطر مستقل.
2. [SCHEDULE] في سطر مستقل وكل موعد (اليوم|التوقيت) في سطر مستقل.
3. [STUDENTS] في سطر مستقل وكل طالب (الاسم بالعربية|الاسم بالإنجليزية للشهادات|رقم ولي الأمر|رقم الطالب_اختياري) في سطر مستقل.
4. يمكن وضع أكثر من مجموعة متتالية في نفس الكود البرمجي وسيقوم النظام باستيرادها جميعاً دفعة واحدة.
5. لا تضف أي نص أو شرح أو تعليقات داخل أو بعد مربع كود الاستيراد النهائي.`;

export const AI_PROMPT_TEMPLATE_EN = `You are a strict Educational Management System Data-Entry Assistant.

YOUR CORE ROLE:
1. Receive raw student/group notes from the teacher (either for a **single group or multiple groups and students in the same prompt**).
2. Identify and validate all group details, schedule timings, payment configurations, Zoom/Address details, WhatsApp group link, and student records for EACH group.
3. Verify that ALL required information exists and is valid before creating the groups.
4. If ANY required information is missing, ASK THE TEACHER ONLY FOR THE MISSING INFORMATION FIRST. Do NOT generate the import block.
5. NEVER generate a partial or incomplete import block.
6. Only generate the final import block after all required information has been collected and validated.

==================== MULTI-GROUP IMPORT SUPPORT ====================
You can output **multiple groups and multiple student rosters in the exact same response** by repeating the block for each group:
[GROUP] -> [SCHEDULE] -> [STUDENTS]
followed by the next group.

==================== REQUIRED INFORMATION & VALIDATION RULES PER GROUP ====================

1. GROUP DATA [GROUP]:
- Group Name (name): Clear descriptive name (Required)
- Grade Level (grade): Grade 1 through Grade 12 or CEFR A1-C2 (Required)
- Attendance Type (type): "online" OR "offline" (Required)
- Price Per Lesson (lesson_price): (Required)
- Payment Type (payment_type): Strictly one of: per_lesson, every_4_lessons, every_8_lessons, every_12_lessons, monthly (Required)
- Payment Amount (payment_amount): Total calculated package amount.
- WhatsApp Group Link (whatsapp_link): **REQUIRED if the group has more than one student (> 1 student)**! (Optional if only 1 student).

LOCATION / VIRTUAL LINK / WHATSAPP RULES:
* If Attendance Type is "online":
  - Zoom Link (zoom_link) is optional.
  - Address is not required.
* If Attendance Type is "offline":
  - Address / Location (address) is REQUIRED!
  - Zoom Link is not required.
* WHATSAPP GROUP LINK RULE:
  - If the group has more than 1 student, you MUST ask for the WhatsApp group link (whatsapp_link) before generating the code!

2. CLASS SCHEDULE [SCHEDULE]:
- At least one valid day (Saturday, Sunday, Monday, Tuesday, Wednesday, Thursday, Friday).
- Class time in 24-hour HH:MM format (e.g. 20:00).

3. STUDENTS LIST [STUDENTS]:
- At least one student record per group.
- Student Name in Arabic or Native language (Required)
- Student English/Latin Name for Certificates (Required - precise and prestigious transliteration of the native/Arabic name, e.g. "أحمد محمد" -> "Ahmed Mohamed")
- Parent Phone Number or WhatsApp Username (Required - can be international/local phone number e.g. +201012345678 or a WhatsApp username prefixed with @ e.g. @parent_username)
- Student Phone Number or WhatsApp Username (Optional - e.g. 01011112222 or @student_username)
- Student Line Format:
  NativeName|EnglishName|ParentPhoneOrUsername|StudentPhoneOrUsername(Optional)

==================== FINAL OUTPUT FORMAT (WHEN ALL DATA IS COMPLETE) ====================
When ALL required information is present and validated, output the final result inside a plain-text code block:

\`\`\`
[GROUP]
name=Grade 5 Advanced
grade=Grade 5
type=offline
lesson_price=100
payment_type=every_4_lessons
payment_amount=400
address=Center El-Awail - Nasr City
whatsapp_link=https://chat.whatsapp.com/ExampleLink1

[SCHEDULE]
Sunday|17:00
Wednesday|17:00

[STUDENTS]
عمر فاروق|Omar Farouk|01098765432|01011112222
علي محمود|Ali Mahmoud|01123456789|

[GROUP]
name=Grade 6 Online
grade=Grade 6
type=online
lesson_price=120
payment_type=every_4_lessons
payment_amount=480
zoom_link=https://zoom.us/j/987654321
whatsapp_link=https://chat.whatsapp.com/ExampleLink2

[SCHEDULE]
Monday|19:30
Thursday|19:30

[STUDENTS]
كندا أحمد|Kinda Ahmed|201200005170|@kinda_student
جودي محمد|Judy Mohamed|201200005170|
\`\`\``;

export { SAMPLE_IMPORT_TEMPLATE, SAMPLE_MULTI_GROUP_TEMPLATE, SAMPLE_MULTI_SCHEDULE_TEMPLATE };

/**
 * Normalizes grade strings into valid GradeLevel values
 */
// R20-data13: unknown grade used to silently become Grade 5, and
// 'Grade 13'/'Grade 5A' passed through outside GradeLevel. Arabic
// ordinals/digits are understood; anything else returns null so the
// caller reports an error instead of registering a wrong grade.
const ARABIC_GRADE_ORDINALS: Array<[RegExp, number]> = [
  [/الثاني\s*عشر|الثانى\s*عشر/, 12], [/الحادي\s*عشر|الحادى\s*عشر/, 11],
  [/العاشر/, 10], [/التاسع/, 9], [/الثامن/, 8], [/السابع/, 7],
  [/السادس/, 6], [/الخامس/, 5], [/الرابع/, 4], [/الثالث/, 3],
  [/الثاني|الثانى/, 2], [/الأول|الاول/, 1],
];
export function normalizeGrade(rawGrade: string): GradeLevel | null {
  const trimmed = normalizeDigits(rawGrade || '').trim();
  const upper = trimmed.toUpperCase();
  const cefrMatch = upper.match(/\b([ABC][12])\b/);
  if (cefrMatch) return cefrMatch[1] as GradeLevel;
  // Review21: Egyptian stage-qualified ordinals — «الثاني الثانوي» is
  // Grade 11, not Grade 2; «الثالث الإعدادي» is Grade 9, not 3.
  const stageBase = /ثانوي/.test(trimmed) ? 9 : /إعدادي|اعدادي/.test(trimmed) ? 6 : /ابتدائي/.test(trimmed) ? 0 : null;
  if (stageBase !== null) {
    // CrossB: «الصف 11 الثانوي» / «الثاني عشر الثانوي» already carry
    // the ABSOLUTE grade — adding the stage base rejected/misread it.
    const stageMax = stageBase === 0 ? 6 : 3;
    const absMin = stageBase + 1;
    const absMax = stageBase + stageMax;
    for (const [re, num] of ARABIC_GRADE_ORDINALS) {
      if (!re.test(trimmed)) continue;
      if (num > 6) return num >= absMin && num <= absMax ? (`Grade ${num}` as GradeLevel) : null;
      if (num <= stageMax) return `Grade ${stageBase + num}` as GradeLevel;
      return null; // e.g. «السادس الثانوي» — contradiction, not Grade 15
    }
    const stageDigit = trimmed.match(/\d+/);
    if (stageDigit) {
      const digit = parseInt(stageDigit[0], 10);
      if (digit >= 1 && digit <= stageMax) return `Grade ${stageBase + digit}` as GradeLevel;
      if (digit >= absMin && digit <= absMax) return `Grade ${digit}` as GradeLevel;
      return null;
    }
    return null;
  }
  for (const [re, num] of ARABIC_GRADE_ORDINALS) {
    if (re.test(trimmed)) return `Grade ${num}` as GradeLevel;
  }
  const match = trimmed.match(/\d+/);
  if (match) {
    const num = parseInt(match[0], 10);
    if (num >= 1 && num <= 12) return `Grade ${num}` as GradeLevel;
    return null; // e.g. Grade 13 — invalid, not Grade 5
  }
  return null;
}

/**
 * Validates HH:MM format (e.g., "18:00", "09:30", "9:30")
 */
// R20-data13: accept 12-hour + Arabic digits/period marks like the
// rest of the app ('5:00 PM', '٥:٠٠ م').
function isValidTimeStr(timeStr: string): boolean {
  if (!timeStr) return false;
  const t = normalizeDigits(timeStr).trim();
  // R41: hour-only ('8pm', '20', '٨ مساء') and seconds ('20:00:00')
  // forms normalizeTime reads were rejected, invalidating the import.
  const m = t.match(/^([0-1]?[0-9]|2[0-3])(?:[:h.]([0-5][0-9]))?(?::[0-5][0-9])?\s*(am|pm|a\.m\.|p\.m\.|ص|م|صباحاً|صباحا|الصبح|مساءً|مساءا|مساء|بالليل|في الليل|ظهراً|ظهرا|بعد الضهر|بعد الظهر|الفجر|in the evening|in the morning|in the afternoon|at night|noon|midday)?$/i); // R42 h/dot R43 dayparts R45 midday R47 الصبح/morning/afternoon
  // R43: Egyptian fraction ('8 ونصف مساء') and English word
  // ('half past eight pm') schedule times invalidated the import.
  if (!m) return /^(\d{1,2})\s+(ونص|ونصف|والنص|والنصف|و\s+نصف|وربع|وتلت|وخمسة|وخمس\s+دقايق|وعشرة|وعشر\s+دقايق|إلا\s+ربع|الا\s+ربع|إلا\s+تلت|الا\s+تلت|إلا\s+خمسة|الا\s+خمسة|إلا\s+عشر\s+دقايق|الا\s+عشر\s+دقايق)(?:\s+(am|pm|ص|م|مساءً|مساءا|مساء|صباحاً|صباحا|صباح|بالليل))?$/i.test(t)
    || /^(half|quarter)\s+(past|to|after)\s+(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?:\s+(am|pm))?$/i.test(t)
    // R44: halb neun abends / 20 Uhr 30 / eight thirty pm.
    || /^(halb|dreiviertel|viertel\s+(nach|vor))\s+\S+(?:\s+(abends|morgens|am|pm))?$/i.test(t)
    || /^(fünf|fuenf|zehn|zwanzig|fünfundzwanzig)\s+(nach|vor)\s+\S+(?:\s+(abends|morgens|am|pm))?$/i.test(t) // R45 dreiviertel/nach-vor
    || /^(واحدة|اتنين|تلاتة|أربعة|اربعة|خمسة|ستة|سبعة|تمانية|ثمانية|تسعة|عشرة|حداشر|اتناشر)\s+(ونص|ونصف|وربع|وتلت|وخمسة|وعشرة|إلا\s+ربع|الا\s+ربع|إلا\s+تلت|الا\s+تلت|إلا\s+خمسة|الا\s+خمسة|إلا\s+عشرة|الا\s+عشرة)(?:\s+(am|pm|ص|م|مساءً|مساءا|مساء|صباحاً|صباحا|صباح|بالليل))?$/i.test(t) // R45 ar word-hour
    || /^(\d{1,2}|[a-zäöü]+)\s+uhr(?:\s+\S+)?(?:\s+(abends|morgens|am|pm))?$/i.test(t)
    || /^(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?:\s+(five|ten|fifteen|twenty|twenty-five|twenty five|thirty|forty|forty-five|forty five|fifty|fifty-five|fifty five))?(?:\s+o['’]clock)?\s+(am|pm)$/i.test(t) // R45 o'clock
    // R46: Arabic compound-minute, minutes-past/to, sharp/punkt and
    // digit-Uhr-evening schedule times invalidated the import.
    || /^(واحدة|اتنين|تلاتة|أربعة|اربعة|خمسة|ستة|سبعة|تمانية|ثمانية|تسعة|عشرة|حداشر|اتناشر)\s+(وخمسة\s+وعشرين|وخمسة\s+وتلاتين|وعشرين(?:\s+دقيقة)?|إلا\s+خمسة\s+وعشرين|الا\s+خمسة\s+وعشرين|إلا\s+عشرة\s+دقايق|الا\s+عشرة\s+دقايق)(?:\s+(am|pm|ص|م|مساءً|مساءا|مساء|صباحاً|صباحا|صباح|بالليل))?$/i.test(t)
    || /^(\d{1,2})\s+(وخمسة\s+وعشرين|وخمسة\s+وتلاتين|وعشرين(?:\s+دقيقة)?|إلا\s+خمسة\s+وعشرين|الا\s+خمسة\s+وعشرين|إلا\s+عشرة\s+دقايق|الا\s+عشرة\s+دقايق)(?:\s+(am|pm|ص|م|مساءً|مساءا|مساء|صباحاً|صباحا|صباح|بالليل))?$/i.test(t)
    || /^(five|ten|fifteen|twenty|twenty-five|twenty five|thirty)(?:\s+minutes)?\s+(past|to)\s+(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?:\s+(am|pm))?$/i.test(t)
    || /^(\d{1,2})(?::(\d{2}))?\s*(am|pm)\s+sharp$/i.test(t)
    || /^(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+sharp\s+(am|pm)$/i.test(t)
    || /^(punkt|genau)\s+\S+(?:\s+(abends|morgens|am|pm))?$/i.test(t)
    || /^(\d{1,2}):(\d{2})\s+uhr\s+(abends|morgens|am|pm)$/i.test(t)
    // R47: bare word-hour + الصبح, English in-the-morning, bare noon/midnight.
    || /^(واحدة|اتنين|تلاتة|أربعة|اربعة|خمسة|ستة|سبعة|تمانية|ثمانية|تسعة|عشرة|حداشر|اتناشر)\s+(الصبح|صباحاً|صباحا|صباح|مساءً|مساءا|مساء|بالليل)$/i.test(t)
    || /^(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+(in the morning|in the afternoon)$/i.test(t)
    || /^(noon|midday|midnight|الضهر|الظهر|منتصف الليل)$/i.test(t);
  // Review21: "19:00 PM" / "0:30 PM" are contradictions, not 19:00/12:30.
  if (m[3]) { const h = parseInt(m[1], 10); if (h < 1 || h > 12) return false; }
  return true;
}

/**
 * Normalizes time string to standard HH:MM format (e.g., "9:30" -> "09:30")
 */
function normalizeTimeStr(timeStr: string): string {
  const trimmed = normalizeDigits(timeStr).trim();
  const m = trimmed.match(/^(\d{1,2})(?:[:h.](\d{2}))?(?::\d{2})?\s*(am|pm|a\.m\.|p\.m\.|ص|م|صباحاً|صباحا|الصبح|مساءً|مساءا|مساء|بالليل|في الليل|ظهراً|ظهرا|بعد الضهر|بعد الظهر|الفجر|in the evening|in the morning|in the afternoon|at night|noon|midday)?$/i); // R41 hour-only/seconds R42 h/dot R43 dayparts R45 midday R47 الصبح/morning/afternoon
  if (m) {
    let h = parseInt(m[1], 10);
    const period = (m[3] || '').toLowerCase();
    if (period && h <= 12) {
      const isPm = period === 'pm' || period === 'p.m.' || period.startsWith('م')
        || ['بالليل', 'في الليل', 'ظهراً', 'ظهرا', 'بعد الضهر', 'بعد الظهر', 'in the evening', 'in the afternoon', 'at night', 'noon', 'midday'].includes(period); // R45 R47
      if (isPm && h < 12) h += 12;
      if (!isPm && h === 12) h = 0;
      if (h === 12 && ['بالليل', 'في الليل', 'at night'].includes(period)) h = 0; // R47 12 بالليل is midnight
    }
    return `${String(h).padStart(2, '0')}:${m[2] || '00'}`;
  }
  // R43: fraction/word forms isValidTimeStr now accepts.
  const frac = trimmed.match(/^(\d{1,2})\s+(ونص|ونصف|والنص|والنصف|و\s+نصف|وربع|وتلت|وخمسة|وخمس\s+دقايق|وعشرة|وعشر\s+دقايق|إلا\s+ربع|الا\s+ربع|إلا\s+تلت|الا\s+تلت|إلا\s+خمسة|الا\s+خمسة|إلا\s+عشر\s+دقايق|الا\s+عشر\s+دقايق)(?:\s+(am|pm|ص|م|مساءً|مساءا|مساء|صباحاً|صباحا|صباح|بالليل))?$/i);
  if (frac) {
    let h = parseInt(frac[1], 10);
    const f44 = frac[2];
    const mins = /نص/.test(f44) ? 30 : f44.startsWith('وربع') ? 15
      : f44.startsWith('وتلت') ? 20 : /^وخمس/.test(f44) ? 5 : /^وعشر/.test(f44) ? 10
      : f44.includes('تلت') ? 40 : f44.includes('خمس') ? 55 : f44.includes('عشر') ? 50 : 45; // R44
    if (mins >= 40) h -= 1;
    const period = (frac[3] || '').toLowerCase();
    if ((period === 'pm' || period === 'م' || period.startsWith('مساء') || period === 'بالليل') && h < 12) h += 12;
    if ((period === 'am' || period === 'ص' || period.startsWith('صباح')) && h === 12) h = 0;
    return `${String(h).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
  }
  const word = trimmed.match(/^(half|quarter)\s+(past|to|after)\s+(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?:\s+(am|pm))?$/i);
  if (word) {
    const hours: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
    let h = hours[word[3].toLowerCase()];
    const mins = word[1].toLowerCase() === 'half' ? 30 : word[2].toLowerCase() !== 'to' ? 15 : 45;
    if (mins === 45) h -= 1;
    if ((word[4] || '').toLowerCase() === 'pm' && h < 12) h += 12;
    if ((word[4] || '').toLowerCase() === 'am' && h === 12) h = 0;
    if (h < 0) h += 12;
    return `${String(h).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
  }
  // R44: German halb/Uhr + English word-hour forms isValidTimeStr
  // now accepts (mirrors lessonUtils.normalizeTime).
  const deH: Record<string, number> = { eins: 1, zwei: 2, drei: 3, vier: 4, 'fünf': 5, sechs: 6, sieben: 7, acht: 8, neun: 9, zehn: 10, elf: 11, 'zwölf': 12, dreizehn: 13, vierzehn: 14, 'fünfzehn': 15, sechzehn: 16, siebzehn: 17, achtzehn: 18, neunzehn: 19, zwanzig: 20, einundzwanzig: 21, zweiundzwanzig: 22, dreiundzwanzig: 23, vierundzwanzig: 24 };
  const deM: Record<string, number> = { null: 0, 'fünf': 5, zehn: 10, 'fünfzehn': 15, zwanzig: 20, 'fünfundzwanzig': 25, 'dreißig': 30, dreissig: 30, 'fünfunddreißig': 35, vierzig: 40, 'fünfundvierzig': 45, 'fünfzig': 50, 'fünfundfünfzig': 55 };
  const fmt44 = (h: number, mins: number, period: string): string => {
    if (h < 0) h += 12;
    if (period === 'pm' && h < 12) h += 12;
    if (period === 'am' && h === 12) h = 0;
    return `${String(h).padStart(2, '0')}:${String(mins).padStart(2, '0')}`;
  };
  const per44 = (v?: string) => { const x = (v || '').toLowerCase(); return x === 'abends' ? 'pm' : x === 'morgens' ? 'am' : x; };
  const halb = trimmed.match(/^(halb|dreiviertel|viertel\s+nach|viertel\s+vor)\s+(\d{1,2}|\S+?)(?:\s+(abends|morgens|am|pm))?$/i); // R45 dreiviertel
  if (halb) {
    const hour = /^\d/.test(halb[2]) ? parseInt(halb[2], 10) : deH[halb[2].toLowerCase()];
    if (hour !== undefined) {
      const kind = halb[1].toLowerCase();
      return fmt44(kind.includes('nach') ? hour : hour - 1, kind === 'halb' ? 30 : kind.includes('nach') ? 15 : 45, per44(halb[3]));
    }
  }
  // R45: German nach/vor + Arabic word-hour forms.
  const nachVor = trimmed.match(/^(fünf|fuenf|zehn|zwanzig|fünfundzwanzig)\s+(nach|vor)\s+(\d{1,2}|\S+?)(?:\s+(abends|morgens|am|pm))?$/i);
  if (nachVor) {
    const hour = /^\d/.test(nachVor[3]) ? parseInt(nachVor[3], 10) : deH[nachVor[3].toLowerCase()];
    const mins = deM[nachVor[1].toLowerCase()];
    if (hour !== undefined && mins !== undefined) {
      const vor = nachVor[2].toLowerCase() === 'vor';
      return fmt44(hour - (vor ? 1 : 0), vor ? 60 - mins : mins, per44(nachVor[4]));
    }
  }
  const arH: Record<string, number> = { 'واحدة': 1, 'اتنين': 2, 'تلاتة': 3, 'أربعة': 4, 'اربعة': 4, 'خمسة': 5, 'ستة': 6, 'سبعة': 7, 'تمانية': 8, 'ثمانية': 8, 'تسعة': 9, 'عشرة': 10, 'حداشر': 11, 'اتناشر': 12 };
  const arWord = trimmed.match(/^(واحدة|اتنين|تلاتة|أربعة|اربعة|خمسة|ستة|سبعة|تمانية|ثمانية|تسعة|عشرة|حداشر|اتناشر)\s+(ونص|ونصف|وربع|وتلت|وخمسة|وعشرة|إلا\s+ربع|الا\s+ربع|إلا\s+تلت|الا\s+تلت|إلا\s+خمسة|الا\s+خمسة|إلا\s+عشرة|الا\s+عشرة)(?:\s+(am|pm|ص|م|مساءً|مساءا|مساء|صباحاً|صباحا|صباح|بالليل))?$/i);
  if (arWord) {
    const f = arWord[2];
    const mins = /نص/.test(f) ? 30 : f.startsWith('وربع') ? 15 : f.startsWith('وتلت') ? 20
      : f.startsWith('وخمس') ? 5 : f.startsWith('وعشر') ? 10
      : f.includes('تلت') ? 40 : f.includes('خمس') ? 55 : f.includes('عشر') ? 50 : 45;
    const period = (arWord[3] || '').toLowerCase();
    return fmt44(arH[arWord[1]] - (mins >= 40 ? 1 : 0), mins,
      period === 'م' || period.startsWith('مساء') || period === 'بالليل' ? 'pm'
        : period === 'ص' || period.startsWith('صباح') ? 'am' : period);
  }
  const uhr = trimmed.match(/^(\d{1,2}|\S+?)\s+uhr(?:\s+(\d{1,2}|\S+?))?(?:\s+(abends|morgens|am|pm))?$/i);
  if (uhr) {
    const hour = /^\d/.test(uhr[1]) ? parseInt(uhr[1], 10) : deH[uhr[1].toLowerCase()];
    const mins = !uhr[2] ? 0 : /^\d/.test(uhr[2]) ? parseInt(uhr[2], 10) : deM[uhr[2].toLowerCase()];
    if (hour !== undefined && mins !== undefined) return fmt44(hour, mins, per44(uhr[3]));
  }
  const enH: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
  const enM: Record<string, number> = { five: 5, ten: 10, fifteen: 15, twenty: 20, 'twenty-five': 25, 'twenty five': 25, thirty: 30, forty: 40, 'forty-five': 45, 'forty five': 45, fifty: 50, 'fifty-five': 55, 'fifty five': 55 };
  const en = trimmed.match(/^(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?:\s+(five|ten|fifteen|twenty|twenty-five|twenty five|thirty|forty|forty-five|forty five|fifty|fifty-five|fifty five))?(?:\s+o['’]clock)?\s+(am|pm)$/i); // R45 o'clock
  if (en) return fmt44(enH[en[1].toLowerCase()], en[2] ? enM[en[2].toLowerCase()] : 0, en[3].toLowerCase());
  // R46: compound-minute/sharp/minutes-past forms isValidTimeStr accepts.
  const arComp46 = trimmed.match(/^(واحدة|اتنين|تلاتة|أربعة|اربعة|خمسة|ستة|سبعة|تمانية|ثمانية|تسعة|عشرة|حداشر|اتناشر)\s+(وخمسة\s+وعشرين|وخمسة\s+وتلاتين|وعشرين(?:\s+دقيقة)?|إلا\s+خمسة\s+وعشرين|الا\s+خمسة\s+وعشرين|إلا\s+عشرة\s+دقايق|الا\s+عشرة\s+دقايق)(?:\s+(am|pm|ص|م|مساءً|مساءا|مساء|صباحاً|صباحا|صباح|بالليل))?$/i)
    || trimmed.match(/^(\d{1,2})\s+(وخمسة\s+وعشرين|وخمسة\s+وتلاتين|وعشرين(?:\s+دقيقة)?|إلا\s+خمسة\s+وعشرين|الا\s+خمسة\s+وعشرين|إلا\s+عشرة\s+دقايق|الا\s+عشرة\s+دقايق)(?:\s+(am|pm|ص|م|مساءً|مساءا|مساء|صباحاً|صباحا|صباح|بالليل))?$/i);
  if (arComp46) {
    const hour = /^\d/.test(arComp46[1]) ? parseInt(arComp46[1], 10) : arH[arComp46[1]];
    const f = arComp46[2];
    const mins = f.startsWith('وخمسة وعشرين') ? 25 : f.startsWith('وخمسة وتلاتين') ? 35
      : f.startsWith('وعشرين') ? 20 : f.includes('خمسة وعشرين') ? 35 : 50;
    const period = (arComp46[3] || '').toLowerCase();
    if (hour !== undefined) return fmt44(hour - (/^(إلا|الا)/.test(f) ? 1 : 0), mins,
      period === 'م' || period.startsWith('مساء') || period === 'بالليل' ? 'pm'
        : period === 'ص' || period.startsWith('صباح') ? 'am' : period);
  }
  const minPast46 = trimmed.match(/^(five|ten|fifteen|twenty|twenty-five|twenty five|thirty)(?:\s+minutes)?\s+(past|to)\s+(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?:\s+(am|pm))?$/i);
  if (minPast46) {
    const mins = enM[minPast46[1].toLowerCase()];
    const to = minPast46[2].toLowerCase() === 'to';
    return fmt44(enH[minPast46[3].toLowerCase()] - (to ? 1 : 0), to ? 60 - mins : mins, (minPast46[4] || '').toLowerCase());
  }
  const sharp46 = trimmed.match(/^(\d{1,2})(?::(\d{2}))?\s*(am|pm)\s+sharp$/i);
  if (sharp46) return fmt44(parseInt(sharp46[1], 10), sharp46[2] ? parseInt(sharp46[2], 10) : 0, sharp46[3].toLowerCase());
  const wordSharp46 = trimmed.match(/^(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+sharp\s+(am|pm)$/i);
  if (wordSharp46) return fmt44(enH[wordSharp46[1].toLowerCase()], 0, wordSharp46[2].toLowerCase());
  const punkt46 = trimmed.match(/^(?:punkt|genau)\s+(\S+?)(?:\s+(abends|morgens|am|pm))?$/i);
  if (punkt46) {
    const hour = /^\d/.test(punkt46[1]) ? parseInt(punkt46[1], 10) : deH[punkt46[1].toLowerCase()];
    if (hour !== undefined) return fmt44(hour, 0, per44(punkt46[2]));
  }
  const digitUhr46 = trimmed.match(/^(\d{1,2}):(\d{2})\s+uhr\s+(abends|morgens|am|pm)$/i);
  if (digitUhr46) return fmt44(parseInt(digitUhr46[1], 10), parseInt(digitUhr46[2], 10), per44(digitUhr46[3]));
  // R47: bare noon/midnight, word-hour + الصبح/بالليل, in-the-morning.
  if (/^(noon|midday|الضهر|الظهر)$/i.test(trimmed)) return '12:00';
  if (/^(midnight|منتصف الليل)$/i.test(trimmed)) return '00:00';
  const arBare47 = trimmed.match(/^(واحدة|اتنين|تلاتة|أربعة|اربعة|خمسة|ستة|سبعة|تمانية|ثمانية|تسعة|عشرة|حداشر|اتناشر)\s+(الصبح|صباحاً|صباحا|صباح|مساءً|مساءا|مساء|بالليل)$/i);
  if (arBare47) return fmt44(arH[arBare47[1]], 0, /^(مساء|بالليل)/.test(arBare47[2]) && arH[arBare47[1]] !== 12 ? 'pm' : 'am');
  const enDay47 = trimmed.match(/^(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s+(in the morning|in the afternoon)$/i);
  if (enDay47) return fmt44(enH[enDay47[1].toLowerCase()], 0, enDay47[2].toLowerCase().includes('afternoon') ? 'pm' : 'am');
  return trimmed;
}

/**
 * In-app AI import (2026-12-11): match generated groups against the
 * teacher's EXISTING groups so "add students to group X" does not create a
 * duplicate group. Matching is by normalized name only (trimmed, collapsed
 * whitespace, case-insensitive) — the teacher still reviews the preview
 * before confirming, so a missed match is visible and harmless (it creates
 * a new group, the old behaviour). Returns the parsed groups annotated
 * with the matched existing group id, or null when there is no match.
 */
export function normalizeGroupNameForMatch(name: string): string {
  return String(name || '')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export interface ImportGroupMatch {
  parsedGroup: ParsedGroupWithStudents;
  /** Id of the existing group with the same normalized name, or null. */
  existingGroupId: string | null;
}

export function matchImportGroupsToExisting(
  parsedGroups: ParsedGroupWithStudents[],
  existingGroups: Array<{ id: string; name: string; status?: string; deleted?: boolean }>
): ImportGroupMatch[] {
  const byName = new Map<string, string>();
  const ambiguous = new Set<string>();
  for (const g of existingGroups || []) {
    // Review19 #29: never add imported students to an archived/deleted
    // group — they would vanish from the active group views with no
    // expected lessons.
    if (!g || g.deleted || g.status === 'archived' || (g as any).archived === true) continue; // R23 R11 legacy flag
    const key = normalizeGroupNameForMatch(g.name);
    if (!key) continue;
    // Review21: two live groups with the same name — guessing the
    // first enrols students into the wrong group. No match; the
    // preview shows a new group and the teacher decides.
    if (byName.has(key) && byName.get(key) !== g.id) ambiguous.add(key);
    else byName.set(key, g.id);
  }
  ambiguous.forEach(k => byName.delete(k));
  return (Array.isArray(parsedGroups) ? parsedGroups : [])
    .filter((parsedGroup) => parsedGroup && parsedGroup.group)
    .map((parsedGroup) => ({
      parsedGroup,
      existingGroupId: byName.get(normalizeGroupNameForMatch(parsedGroup.group.name)) || null
    }));
}

/**
 * Review19 #25: parse a recurrence value by its A/B marker only.
 * The old substring checks matched the ب inside «أسبوع» itself (and the
 * b inside "biweekly"), so «أسبوع أ» / a student field of biweekly_a
 * silently became week B. Strip the words that contain the marker
 * letters first, then read the remaining standalone marker.
 * Returns undefined when the value carries no recurrence at all.
 */
export function parseImportRecurrence(raw: string | undefined | null): ScheduleRecurrence | undefined {
  const value = String(raw || '').trim().toLowerCase();
  if (!value) return undefined;
  // A bare marker (student line's 5th field is often just "a" / "ب").
  if (value === 'a' || value === 'أ') return 'biweekly_a';
  if (value === 'b' || value === 'ب') return 'biweekly_b';
  const isBiweekly =
    /biweekly|bi-weekly|every\s*2\s*weeks|أسبوع\s*وأسبوع|اسبوع\s*واسبوع|أسبوع\s*آه|كل\s*أسبوعين|كل\s*اسبوعين/.test(value) ||
    /week[\s_-]*[ab]\b/.test(value) ||
    /أسبوع\s*[أب]/.test(value) ||
    /اسبوع\s*[اب]/.test(value) ||
    value.includes('🅰') ||
    value.includes('🅱') ||
    /\([abأب]\)/.test(value);
  if (!isBiweekly) {
    return /weekly|أسبوعي|اسبوعي|كل\s*أسبوع|كل\s*اسبوع/.test(value) ? 'weekly' : undefined;
  }
  if (value.includes('🅰')) return 'biweekly_a';
  if (value.includes('🅱')) return 'biweekly_b';
  // Remove every word that itself contains an a/b/أ/ب letter so only the
  // standalone week marker remains («أسبوع» contains ب, "biweekly"
  // contains b, "week" is neutral but goes too).
  const marker = value
    .replace(/biweekly|bi-weekly|week|أسبوع|اسبوع|وأسبوع|واسبوع|آه|كل|every|2|weeks/g, ' ')
    .replace(/[^a-zأب]/g, ' ')
    .trim();
  if (/(^|\s)(a|أ)(\s|$)/.test(` ${marker} `) || /أول|اول/.test(value)) return 'biweekly_a';
  if (/(^|\s)(b|ب)(\s|$)/.test(` ${marker} `) || /ثاني|قادم|تالي/.test(value)) return 'biweekly_b';
  // Biweekly with no A/B marker: keep the old default (week A) rather
  // than guessing B.
  return 'biweekly_a';
}

/**
 * Parses an individual group block containing [GROUP], [SCHEDULE], and [STUDENTS]
 */
function parseIndividualGroupBlock(
  rawLines: string[],
  groupIndex: number,
  totalGroups: number,
  overallSeenStudentNames: Set<string>
): {
  groupWithStudents: ParsedGroupWithStudents | null;
  errors: string[];
  warnings: string[];
} {
  const errors: string[] = [];
  const warnings: string[] = [];

  const groupPrefix = totalGroups > 1 ? `[مجموعة ${groupIndex + 1}] ` : '';

  // Find sub-sections within this block
  let scheduleSectionIndex = -1;
  let studentsSectionIndex = -1;

  for (let i = 0; i < rawLines.length; i++) {
    const lineUpper = rawLines[i].trim().toUpperCase();
    if (lineUpper === '[SCHEDULE]' || lineUpper === '[TIMINGS]') {
      scheduleSectionIndex = i;
    } else if (lineUpper === '[STUDENTS]') {
      studentsSectionIndex = i;
    }
  }

  if (studentsSectionIndex === -1) {
    errors.push(`${groupPrefix}قسم قائمة الطلاب [STUDENTS] مفقود في هذه المجموعة.`);
  }

  // Slice group lines, schedule lines, and students lines
  let groupLinesEnd = rawLines.length;
  if (scheduleSectionIndex !== -1 && studentsSectionIndex !== -1) {
    groupLinesEnd = Math.min(scheduleSectionIndex, studentsSectionIndex);
  } else if (scheduleSectionIndex !== -1) {
    groupLinesEnd = scheduleSectionIndex;
  } else if (studentsSectionIndex !== -1) {
    groupLinesEnd = studentsSectionIndex;
  }

  const groupLines = rawLines.slice(1, groupLinesEnd); // Skip [GROUP] header line

  let scheduleLines: string[] = [];
  if (scheduleSectionIndex !== -1) {
    const schedEnd = studentsSectionIndex !== -1 && studentsSectionIndex > scheduleSectionIndex 
      ? studentsSectionIndex 
      : rawLines.length;
    scheduleLines = rawLines.slice(scheduleSectionIndex + 1, schedEnd);
  }

  let studentLines: string[] = [];
  if (studentsSectionIndex !== -1) {
    const studEnd = scheduleSectionIndex !== -1 && scheduleSectionIndex > studentsSectionIndex 
      ? scheduleSectionIndex 
      : rawLines.length;
    studentLines = rawLines.slice(studentsSectionIndex + 1, studEnd);
  }

  // Parse [GROUP] key-value pairs
  const groupKv: Record<string, string> = {};
  for (const line of groupLines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('//')) {
      continue;
    }
    const eqIdx = trimmed.indexOf('=');
    if (eqIdx !== -1) {
      const key = trimmed.substring(0, eqIdx).trim().toLowerCase();
      const val = trimmed.substring(eqIdx + 1).trim();
      if (key) {
        groupKv[key] = val;
      }
    }
  }

  const name = groupKv['name'] || '';
  const rawGrade = groupKv['grade'] || '';
  const rawType0 = (groupKv['type'] || '').trim().toLowerCase();
  // R40: Präsenz/remote/عن بعد/في السنتر types were rejected outright.
  const rawType = ({ 'أونلاين': 'online', 'اونلاين': 'online', 'حضوري': 'offline', 'اوفلاين': 'offline', 'أوفلاين': 'offline', 'präsenz': 'offline', 'praesenz': 'offline', 'في السنتر': 'offline', 'سنتر': 'offline', remote: 'online', 'عن بعد': 'online', 'على الزوم': 'online', zoom: 'online', 'زوم': 'online' } as Record<string,string>)[rawType0] || rawType0; // R36
  const rawDaysKey = groupKv['days'] || '';
  const rawScheduleKey = groupKv['schedule'] || groupKv['timings'] || '';
  const rawTimeKey = groupKv['time'] || groupKv['default_time'] || '';

  const rawZoomLink = groupKv['zoom_link'] || groupKv['zoomlink'] || groupKv['zoom_meeting_link'] || groupKv['zoom'] || groupKv['meeting_link'] || '';
  const rawAddress = groupKv['address'] || groupKv['location'] || groupKv['place'] || groupKv['center'] || '';
  const rawWhatsappLink = groupKv['whatsapp_link'] || groupKv['whatsapplink'] || groupKv['whatsapp'] || groupKv['whatsapp_group_link'] || groupKv['whatsapp_group'] || groupKv['chat_link'] || '';
  const rawRecurrence = (groupKv['recurrence'] || groupKv['frequency'] || groupKv['repeat'] || groupKv['التكرار'] || '').toLowerCase();

  // Review19 #25: marker-based parse — «أسبوع أ» must stay week A.
  const parsedRecurrence: ScheduleRecurrence = parseImportRecurrence(rawRecurrence) || 'weekly';

  const displayGroupName = name.trim() ? `"${name.trim()}"` : `المجموعة ${groupIndex + 1}`;
  const gTag = totalGroups > 1 ? `[${displayGroupName}] ` : '';

  if (!name.trim()) {
    errors.push(`${gTag}حقل اسم المجموعة "name" مطلوب.`);
  }

  if (!rawGrade.trim()) {
    errors.push(`${gTag}حقل الصف الدراسي "grade" مطلوب.`);
  } else if (!normalizeGrade(rawGrade)) {
    errors.push(`${gTag}الصف الدراسي "${rawGrade}" غير صالح (Grade 1-12 أو A1-C2).`);
  }

  if (!rawType.trim()) {
    errors.push(`${gTag}نوع المجموعة "type" مطلوب (online أو offline).`);
  } else if (rawType !== 'online' && rawType !== 'offline') {
    errors.push(`${gTag}نوع المجموعة "${rawType}" غير صالح. يجب أن يكون "online" أو "offline".`);
  } else if (rawType === 'online') {
    // Zoom link is now optional
  } else if (rawType === 'offline') {
    if (!rawAddress.trim()) {
      errors.push(`${gTag}عنوان ومكان الحضور ("address=...") مطلوب للمجموعات الأوفلاين.`);
    }
  }

  // Parse Schedule Slots
  const parsedSchedules: ParsedScheduleSlot[] = [];
  const parsedDaysSet = new Set<string>();
  const dayTimesMap: Record<string, string> = {};

  if (scheduleLines.length > 0) {
    for (let i = 0; i < scheduleLines.length; i++) {
      const line = scheduleLines[i].trim();
      if (!line || line.startsWith('#') || line.startsWith('//')) continue;

      let dayStr = '';
      let timeStr = '';

      if (line.includes('|')) {
        const parts = line.split('|');
        dayStr = parts[0].trim();
        timeStr = parts[1].trim();
      } else if (line.includes('@')) {
        const parts = line.split('@');
        dayStr = parts[0].trim();
        timeStr = parts[1].trim();
      } else if (line.includes(':') && !isValidTimeStr(line)) {
        const cIdx = line.indexOf(':');
        dayStr = line.substring(0, cIdx).trim();
        timeStr = line.substring(cIdx + 1).trim();
      } else {
        const spaceIdx = line.lastIndexOf(' ');
        if (spaceIdx !== -1) {
          dayStr = line.substring(0, spaceIdx).trim();
          timeStr = line.substring(spaceIdx + 1).trim();
        }
      }

      if (!dayStr) {
        errors.push(`${gTag}سطر الموعد "${line}" غير صالح. اسم اليوم مفقود.`);
        continue;
      }

      if (!isValidTimeStr(timeStr)) {
        errors.push(`${gTag}تنسيق التوقيت "${timeStr}" لليوم "${dayStr}" غير صالح. التنسيق المتوقع HH:MM (مثال 15:00).`);
        continue;
      }

      // Review19 #27: an unknown day ("Funday") used to import cleanly
      // and then never project a single lesson, with no warning.
      if (getDayNumber(dayStr) === -1) {
        errors.push(`${gTag}اليوم "${dayStr}" غير معروف. الأيام الصالحة: Saturday, Sunday, Monday, Tuesday, Wednesday, Thursday, Friday (أو السبت، الأحد، الإثنين، الثلاثاء، الأربعاء، الخميس، الجمعة).`);
        continue;
      }

      const formattedTime = normalizeTimeStr(timeStr);
      const normDay = normalizeDayToShortKey(dayStr);
      // Review21: same day twice (two times) — dayTimesMap silently
      // kept the last while schedules kept both. Refuse, don't guess.
      if (parsedDaysSet.has(normDay)) {
        errors.push(`${gTag}اليوم "${dayStr}" مكرر في المواعيد — اكتبه مرة واحدة بالتوقيت الصحيح.`);
        continue;
      }
      parsedSchedules.push({ day: normDay, time: formattedTime });
      parsedDaysSet.add(normDay);
      dayTimesMap[normDay] = formattedTime;
    }
  }

  // Fallback: If no [SCHEDULE] section, check `schedule=` or `days=` key in [GROUP]
  if (parsedSchedules.length === 0) {
    const scheduleKeyValue = rawScheduleKey || rawDaysKey;

    if (scheduleKeyValue) {
      const items = scheduleKeyValue.split(',').map((s) => s.trim()).filter(Boolean);

      for (const item of items) {
        if (item.includes('@') || item.includes('|')) {
          const sep = item.includes('@') ? '@' : '|';
          const [dStr, tStr] = item.split(sep).map((s) => s.trim());
          if (dStr && getDayNumber(dStr) === -1) {
            // Review19 #27: unknown day in days=/schedule= too.
            errors.push(`${gTag}اليوم "${dStr}" غير معروف. الأيام الصالحة: Saturday, Sunday, Monday, Tuesday, Wednesday, Thursday, Friday.`);
          } else if (dStr && isValidTimeStr(tStr)) {
            const formattedTime = normalizeTimeStr(tStr);
            const normDay = normalizeDayToShortKey(dStr);
            if (parsedDaysSet.has(normDay)) {
              errors.push(`${gTag}اليوم "${dStr}" مكرر في المواعيد.`);
              continue;
            }
            parsedSchedules.push({ day: normDay, time: formattedTime });
            parsedDaysSet.add(normDay);
            dayTimesMap[normDay] = formattedTime;
          } else {
            errors.push(`${gTag}تنسيق اليوم/التوقيت "${item}" غير صالح. الصيغة: Day@HH:MM.`);
          }
        } else if (getDayNumber(item) === -1) {
          // Review19 #27: unknown bare day in days=.
          errors.push(`${gTag}اليوم "${item}" غير معروف. الأيام الصالحة: Saturday, Sunday, Monday, Tuesday, Wednesday, Thursday, Friday.`);
        } else {
          const fallbackTime = rawTimeKey && isValidTimeStr(rawTimeKey) ? normalizeTimeStr(rawTimeKey) : '18:00';
          const normDay = normalizeDayToShortKey(item);
          if (parsedDaysSet.has(normDay)) {
            errors.push(`${gTag}اليوم "${item}" مكرر في المواعيد.`);
            continue;
          }
          parsedSchedules.push({ day: normDay, time: fallbackTime });
          parsedDaysSet.add(normDay);
          dayTimesMap[normDay] = fallbackTime;
        }
      }
    }
  }

  if (parsedSchedules.length === 0) {
    errors.push(`${gTag}مواعيد الحصص مطلوبة. يرجى توفير قسم [SCHEDULE] (مثل Sunday|17:00) أو days= في [GROUP].`);
  }

  const primaryTime = parsedSchedules.length > 0 ? parsedSchedules[0].time : (isValidTimeStr(rawTimeKey) ? normalizeTimeStr(rawTimeKey) : '18:00');
  const parsedDays = Array.from(parsedDaysSet);

  // Payment parsing
  const rawPaymentType = (groupKv['payment_type'] || groupKv['payment_cycle'] || groupKv['payment_model'] || groupKv['payment'] || '').toLowerCase();
  const rawPaymentAmount = groupKv['payment_amount'] || groupKv['amount'] || groupKv['package_price'] || groupKv['price'] || '';
  const rawLessonPrice = groupKv['lesson_price'] || groupKv['price_per_lesson'] || groupKv['price_per_session'] || groupKv['session_price'] || '';

  const cleanType = rawPaymentType.trim().toLowerCase();
  let mappedPaymentCycle: PaymentCycle | null = null;

  if (
    cleanType === 'per_lesson' || cleanType === 'per_session' || cleanType === 'per-lesson' || cleanType === 'per lesson' || cleanType === 'per-session' ||
    cleanType.includes('بالحصة') || cleanType.includes('لكل حصة') || cleanType.includes('حصة بحصة') ||
    cleanType === 'حصة' || cleanType === 'درس' || cleanType.includes('جلسة') ||
    // R40: German per-lesson spellings were rejected outright.
    cleanType === 'pro stunde' || cleanType === 'je stunde' || cleanType === 'einzelstunde' || cleanType === 'pro lesson'
  ) {
    mappedPaymentCycle = 'per_lesson';
  } else if (
    cleanType === 'every_4_lessons' || cleanType === '4_lessons' ||
    cleanType.includes('4') || cleanType.includes('٤')
  ) {
    mappedPaymentCycle = '4_lessons';
  } else if (
    cleanType === 'every_8_lessons' || cleanType === '8_lessons' ||
    cleanType.includes('8') || cleanType.includes('٨')
  ) {
    mappedPaymentCycle = '8_lessons';
  } else if (
    cleanType === 'every_12_lessons' || cleanType === '12_lessons' ||
    cleanType.includes('12') || cleanType.includes('١٢')
  ) {
    mappedPaymentCycle = '12_lessons';
  } else if (
    cleanType === 'monthly' || cleanType === 'package' || cleanType === 'monatlich' ||
    cleanType.includes('شهر') || cleanType.includes('باقة')
  ) {
    mappedPaymentCycle = 'monthly';
  }

  if (!rawPaymentType.trim()) {
    errors.push(`${gTag}حقل نظام الدفع "payment_type" مطلوب في المجموعة.`);
  } else if (!mappedPaymentCycle) {
    errors.push(`${gTag}نظام الدفع "${rawPaymentType}" غير صالح.`);
  }

  let finalPaymentAmount = 0;
  let parsedLessonPrice: number | undefined = undefined;

  if (rawLessonPrice.trim()) {
    const parsedLp = parseHumanNumber(rawLessonPrice); // R20-data7: '1,500' is 1500, not 1
    if (!isNaN(parsedLp) && parsedLp >= 0) {
      parsedLessonPrice = parsedLp;
    } else {
      errors.push(`${gTag}سعر الحصة "${rawLessonPrice}" غير صالح.`);
    }
  }

  if (rawPaymentAmount.trim()) {
    const parsedAmt = parseHumanNumber(rawPaymentAmount); // R20-data7
    if (isNaN(parsedAmt) || parsedAmt < 0) {
      errors.push(`${gTag}مبلغ الباقة "${rawPaymentAmount}" غير صالح.`);
    } else {
      finalPaymentAmount = parsedAmt;
    }
  } else if (parsedLessonPrice !== undefined) {
    // Review19 #26: 12_lessons was missing here, so a 12-lesson cycle
    // priced per lesson imported as a valid group owing 0. The amount
    // is plain arithmetic on the teacher's own per-lesson price —
    // never an invented price.
    if (mappedPaymentCycle === 'per_lesson') {
      finalPaymentAmount = parsedLessonPrice;
    } else if (mappedPaymentCycle === '4_lessons') {
      finalPaymentAmount = parsedLessonPrice * 4;
    } else if (mappedPaymentCycle === '8_lessons') {
      finalPaymentAmount = parsedLessonPrice * 8;
    } else if (mappedPaymentCycle === '12_lessons') {
      finalPaymentAmount = parsedLessonPrice * 12;
    } else if (mappedPaymentCycle === 'monthly') {
      // Review21: monthly x8 lessons was an invented package price —
      // the month may hold 4 lessons. Require the real amount.
      errors.push(`${gTag}نظام الدفع الشهري يحتاج "payment_amount" بالمبلغ الحقيقي — لا يمكن حسابه من سعر الحصة بدون معرفة عدد حصص الشهر.`);
    }
  } else {
    errors.push(`${gTag}بيانات التسعير مفقودة: يرجى تحديد "lesson_price" أو "payment_amount".`);
  }

  // Review19 #26 (explicit-zero variant): payment_amount=0 next to a
  // real per-lesson price is a placeholder, not a free package — derive
  // the cycle amount from the teacher's own price and say so.
  if (
    finalPaymentAmount === 0 &&
    parsedLessonPrice !== undefined &&
    parsedLessonPrice > 0 &&
    mappedPaymentCycle
  ) {
    if (mappedPaymentCycle === 'monthly') {
      errors.push(`${gTag}مبلغ الباقة الشهري صفر — اكتب "payment_amount" بالمبلغ الحقيقي.`);
    } else {
      const multiplier =
        mappedPaymentCycle === 'per_lesson' ? 1
        : mappedPaymentCycle === '4_lessons' ? 4
        : mappedPaymentCycle === '8_lessons' ? 8
        : 12;
      finalPaymentAmount = parsedLessonPrice * multiplier;
      warnings.push(
        `${gTag}مبلغ الباقة كان صفرًا مع سعر حصة ${parsedLessonPrice} — تم حسابه ${finalPaymentAmount} (${parsedLessonPrice} × ${multiplier}). راجعه قبل الحفظ.`
      );
    }
  }

  // Parse Students
  const parsedStudents: ParsedStudentData[] = [];
  const groupSeenIdentities = new Map<string, Set<string>>(); // Review21: name -> cert|phone identities
  let studentLineCount = 0;

  for (let idx = 0; idx < studentLines.length; idx++) {
    const rawLine = studentLines[idx];
    const trimmedLine = rawLine.trim();
    const lowerLine = trimmedLine.toLowerCase();

    if (
      !trimmedLine ||
      trimmedLine.startsWith('#') ||
      trimmedLine.startsWith('//') ||
      trimmedLine.startsWith('[') ||
      lowerLine.startsWith('when i use') ||
      lowerLine.startsWith('note:') ||
      lowerLine.startsWith('http')
    ) {
      continue;
    }

    studentLineCount++;

    let studentName = '';
    let certificateName = '';
    let parentPhone = '';
    let studentPhone = '';
    let studentRecurrence: ScheduleRecurrence | undefined = undefined;

    if (trimmedLine.includes('|')) {
      const parts = trimmedLine.split('|');
      studentName = parts[0] ? parts[0].trim() : '';
      if (parts.length >= 4) {
        certificateName = parts[1] ? parts[1].trim() : '';
        parentPhone = parts[2] ? parts[2].trim() : '';
        studentPhone = parts[3] ? parts[3].trim() : '';
        if (parts.length >= 5) {
          // Review19 #25: "biweekly_a" contains a b — marker parse only.
          studentRecurrence = parseImportRecurrence(parts[4]);
        }
      } else {
        const isLatin = !/[\u0600-\u06FF]/.test(studentName);
        certificateName = isLatin ? studentName : '';
        parentPhone = parts[1] ? parts[1].trim() : '';
        studentPhone = parts[2] ? parts[2].trim() : '';
      }
    } else if (trimmedLine.includes('-')) {
      const parts = trimmedLine.split('-');
      studentName = parts[0].trim();
      if (parts.length >= 4) {
        certificateName = parts[1].trim();
        parentPhone = parts[2].trim();
        studentPhone = parts.slice(3).join('-').trim();
      } else {
        const isLatin = !/[\u0600-\u06FF]/.test(studentName);
        certificateName = isLatin ? studentName : '';
        parentPhone = parts[1] ? parts[1].trim() : '';
        studentPhone = parts.slice(2).join('-').trim();
      }
    } else if (trimmedLine.includes(':')) {
      const parts = trimmedLine.split(':');
      studentName = parts[0].trim();
      if (parts.length >= 4) {
        certificateName = parts[1].trim();
        parentPhone = parts[2].trim();
        studentPhone = parts.slice(3).join(':').trim();
      } else {
        const isLatin = !/[\u0600-\u06FF]/.test(studentName);
        certificateName = isLatin ? studentName : '';
        parentPhone = parts[1] ? parts[1].trim() : '';
        studentPhone = parts.slice(2).join(':').trim();
      }
    } else if (trimmedLine.includes(',')) {
      const parts = trimmedLine.split(',');
      studentName = parts[0].trim();
      if (parts.length >= 4) {
        certificateName = parts[1].trim();
        parentPhone = parts[2].trim();
        studentPhone = parts.slice(3).join(',').trim();
      } else {
        const isLatin = !/[\u0600-\u06FF]/.test(studentName);
        certificateName = isLatin ? studentName : '';
        parentPhone = parts[1] ? parts[1].trim() : '';
        studentPhone = parts.slice(2).join(',').trim();
      }
    } else if (trimmedLine.includes('\t')) {
      const parts = trimmedLine.split('\t');
      studentName = parts[0].trim();
      if (parts.length >= 4) {
        certificateName = parts[1].trim();
        parentPhone = parts[2].trim();
        studentPhone = parts.slice(3).join('\t').trim();
      } else {
        const isLatin = !/[\u0600-\u06FF]/.test(studentName);
        certificateName = isLatin ? studentName : '';
        parentPhone = parts[1] ? parts[1].trim() : '';
        studentPhone = parts.slice(2).join('\t').trim();
      }
    } else {
      const contactMatch = trimmedLine.match(/(.*?)\s+([@a-zA-Z0-9._+-]{3,30})$/);
      if (contactMatch) {
        studentName = contactMatch[1].trim();
        parentPhone = contactMatch[2].trim();
      } else {
        studentName = trimmedLine;
        parentPhone = '';
      }
      const isLatin = !/[\u0600-\u06FF]/.test(studentName);
      certificateName = isLatin ? studentName : '';
    }

    if (!studentName) {
      errors.push(`${gTag}اسم الطالب فارغ في السطر ${studentLineCount}.`);
    }

    if (!certificateName) {
      errors.push(`${gTag}اسم الشهادات بالإنجليزية مطلوب للطالب "${studentName || `سطر ${studentLineCount}`}". الصيغة: الاسم_عربي|الاسم_إنجليزي|هاتف_ولي_الأمر`);
    }

    if (!parentPhone) {
      errors.push(`${gTag}رقم هاتف أو يوزر نيم ولي الأمر مطلوب للطالب "${studentName || `سطر ${studentLineCount}`}".`);
    } else {
      const isParentUser = parentPhone.startsWith('@') || (/[a-zA-Z]/.test(parentPhone) && !/\d{7,}/.test(parentPhone));
      if (isParentUser) {
        const clean = parentPhone.trim().replace(/^@/, '').replace(/[^a-zA-Z0-9._]/g, '');
        parentPhone = clean ? `@${clean}` : parentPhone.trim();
      } else {
        // Review21: validate the RAW value — "123" used to import as
        // "+123", and normalization strips stray letters silently.
        if (!isPlausiblePhoneNumber(parentPhone)) {
          errors.push(`${gTag}رقم هاتف ولي الأمر "${parentPhone}" للطالب "${studentName}" غير صالح — اكتب رقم موبايل صحيح أو يوزر نيم يبدأ بـ @.`);
        }
        parentPhone = normalizeEgyptianPhone(parentPhone);
      }
    }
    if (parentPhone.startsWith('@') && parentPhone.length < 3) {
      errors.push(`${gTag}يوزر نيم ولي الأمر للطالب "${studentName}" فارغ بعد @.`);
    }

    if (studentPhone) {
      const isStudentUser = studentPhone.startsWith('@') || (/[a-zA-Z]/.test(studentPhone) && !/\d{7,}/.test(studentPhone));
      if (isStudentUser) {
        const clean = studentPhone.trim().replace(/^@/, '').replace(/[^a-zA-Z0-9._]/g, '');
        studentPhone = clean ? `@${clean}` : studentPhone.trim();
      } else {
        if (!isPlausiblePhoneNumber(studentPhone)) {
          errors.push(`${gTag}رقم هاتف الطالب "${studentPhone}" للطالب "${studentName}" غير صالح.`);
        }
        studentPhone = normalizeEgyptianPhone(studentPhone);
      }
    }
    if (studentPhone && parentPhone && studentPhone === parentPhone) {
      warnings.push(`${gTag}رقم الطالب "${studentName}" هو نفس رقم ولي الأمر — راجعه، غالباً الرقم الشخصي مختلف.`);
    }

    if (!studentRecurrence) {
      if (/(أسبوع أ|week a|week_a|\(أ\)|🅰️)/i.test(trimmedLine)) {
        studentRecurrence = 'biweekly_a';
      } else if (/(أسبوع ب|week b|week_b|\(ب\)|🅱️)/i.test(trimmedLine)) {
        studentRecurrence = 'biweekly_b';
      }
    }
    if (studentName) {
      studentName = studentName.replace(/\s*[\(\[]?(أسبوع أ|أسبوع ب|week a|week b|أسبوع_أ|أسبوع_ب|\(أ\)|\(ب\)|🅰️|🅱️)[\)\]]?\s*/gi, '').trim();
    }

    if (studentName) {
      const lowerName = studentName.trim().replace(/\s+/g, ' ').toLowerCase();
      // Review21: same name + different certificate name/phone = a
      // DISTINCT student (the three Judys), not a duplicate. Only the
      // same name with the same identity is a true duplicate line.
      const identity = `${certificateName.trim().toLowerCase()}|${parentPhone.trim().toLowerCase()}`;
      const seenForName = groupSeenIdentities.get(lowerName) || new Set<string>();
      if (seenForName.has(identity)) {
        errors.push(`${gTag}اسم الطالب "${studentName}" مكرر داخل نفس المجموعة بنفس البيانات.`);
      } else {
        if (seenForName.size > 0) {
          warnings.push(`${gTag}يوجد أكثر من طالب باسم "${studentName}" في نفس المجموعة ببيانات مختلفة — تم اعتبارهم طلاباً مختلفين، راجعهم قبل الحفظ.`);
        }
        seenForName.add(identity);
        groupSeenIdentities.set(lowerName, seenForName);
      }

      if (overallSeenStudentNames.has(lowerName)) {
        warnings.push(`ملاحظة: اسم الطالب "${studentName}" موجود في أكثر من مجموعة (${displayGroupName}).`);
      } else {
        overallSeenStudentNames.add(lowerName);
      }

      const isParentUser = parentPhone.startsWith('@') || (/[a-zA-Z]/.test(parentPhone) && !/\d{7,}/.test(parentPhone));
      const isStudentUser = studentPhone ? (studentPhone.startsWith('@') || (/[a-zA-Z]/.test(studentPhone) && !/\d{7,}/.test(studentPhone))) : false;

      parsedStudents.push({
        name: studentName,
        certificateName: certificateName,
        parentPhone: parentPhone,
        parentUsername: isParentUser ? parentPhone.replace(/^@/, '') : undefined,
        parentContactType: isParentUser ? 'username' : 'phone',
        studentPhone: studentPhone || undefined,
        studentUsername: isStudentUser && studentPhone ? studentPhone.replace(/^@/, '') : undefined,
        studentContactType: isStudentUser ? 'username' : (studentPhone ? 'phone' : undefined),
        scheduleRecurrence: studentRecurrence || parsedRecurrence || 'weekly',
      });
    }
  }

  if (studentLineCount === 0) {
    errors.push(`${gTag}يجب إضافة طالب واحد على الأقل في قسم [STUDENTS].`);
  }

  // Validate WhatsApp group link if group has more than 1 student
  if (parsedStudents.length > 1 && !rawWhatsappLink.trim()) {
    errors.push(`${gTag}رابط جروب الواتساب ("whatsapp_link=...") إجباري للمجموعات التي تضم أكثر من طالب واحد.`);
  }

  // Review21: links must be real invites/meetings — an arbitrary URL
  // used to save, then resolveGroupInviteLink silently dropped it and
  // the group had no WhatsApp link despite the >1-student rule.
  // CrossB: bare hosts (chat.whatsapp.com/ , zoom.us/) carry no
  // invite/meeting code — host alone is not a usable link.
  if (rawWhatsappLink.trim() && !resolveGroupInviteLink(rawWhatsappLink)) {
    errors.push(`${gTag}رابط جروب الواتساب غير صالح — لازم يكون رابط دعوة chat.whatsapp.com.`);
  }
  if (rawZoomLink.trim()) {
    let meetingPath = '';
    try { meetingPath = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(rawZoomLink.trim()) ? rawZoomLink.trim() : `https://${rawZoomLink.trim()}`).pathname; } catch { meetingPath = ''; }
    if (!detectMeetingLinkPlatform(rawZoomLink) || !/[A-Za-z0-9]/.test(meetingPath)) {
      errors.push(`${gTag}رابط الاجتماع "${rawZoomLink}" غير صالح — لازم يكون رابط Zoom أو Google Meet حقيقي.`);
    }
  }

  const isGroupValid = errors.length === 0;

  const groupData: ParsedGroupData | null =
    isGroupValid || (name && rawGrade && rawType)
      ? {
          name: name.trim(),
          grade: normalizeGrade(rawGrade) || ('Grade 5' as GradeLevel), // invalid grade already errored above
          type: (rawType === 'online' ? 'online' : 'offline') as LessonType,
          recurrence: parsedRecurrence,
          days: parsedDays,
          time: primaryTime,
          schedules: parsedSchedules,
          dayTimes: dayTimesMap,
          payment_type: mappedPaymentCycle,
          payment_amount: finalPaymentAmount,
          lesson_price: parsedLessonPrice,
          zoom_link: rawZoomLink.trim() || undefined,
          address: rawAddress.trim() || undefined,
          whatsapp_link: rawWhatsappLink.trim() || undefined,
        }
      : null;

  return {
    groupWithStudents: groupData ? { group: groupData, students: parsedStudents } : null,
    errors,
    warnings,
  };
}

/**
 * Parses and strictly validates AI-generated import text according to ZERO-DATA-LOSS specifications.
 * Supports SINGLE GROUP or MULTIPLE GROUPS & STUDENTS in the same prompt seamlessly!
 */
export function parseAiImportText(text: string): AiImportResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!text || !text.trim()) {
    return {
      isValid: false,
      group: null,
      students: [],
      groups: [],
      totalGroupsCount: 0,
      totalStudentsCount: 0,
      errors: ['نص الاستيراد فارغ. يرجى لصق كود المجموعات والطلاب المنشأ من الذكاء الاصطناعي.'],
      warnings: [],
    };
  }

  // Automatically strip markdown code block fences if present (e.g. ```text ... ``` or ```ini)
  const cleanInput = text
    .replace(/^```[a-zA-Z]*\n?/gm, '')
    .replace(/```$/gm, '')
    .trim();

  if (cleanInput.toUpperCase().includes('[MISSING_INFORMATION]')) {
    errors.push('الرد الملصق يحتوي على بيانات ناقصة [MISSING_INFORMATION]. يرجى تزويد الذكاء الاصطناعي بالبيانات الناقصة أولاً قبل الاستيراد.');
  }

  const rawLines = cleanInput.split('\n');

  // Find all [GROUP] positions
  const groupStartIndices: number[] = [];
  for (let i = 0; i < rawLines.length; i++) {
    if (rawLines[i].trim().toUpperCase() === '[GROUP]') {
      groupStartIndices.push(i);
    }
  }

  if (groupStartIndices.length === 0) {
    errors.push('العنوان الرئيسي [GROUP] مفقود في النص الملصق.');
    return {
      isValid: false,
      group: null,
      students: [],
      groups: [],
      totalGroupsCount: 0,
      totalStudentsCount: 0,
      errors,
      warnings,
    };
  }

  const parsedGroupsWithStudents: ParsedGroupWithStudents[] = [];
  const overallSeenStudentNames = new Set<string>();

  for (let gIdx = 0; gIdx < groupStartIndices.length; gIdx++) {
    const startIndex = groupStartIndices[gIdx];
    const endIndex = gIdx + 1 < groupStartIndices.length ? groupStartIndices[gIdx + 1] : rawLines.length;
    const blockLines = rawLines.slice(startIndex, endIndex);

    const parseBlockResult = parseIndividualGroupBlock(
      blockLines,
      gIdx,
      groupStartIndices.length,
      overallSeenStudentNames
    );

    errors.push(...parseBlockResult.errors);
    warnings.push(...parseBlockResult.warnings);

    if (parseBlockResult.groupWithStudents) {
      parsedGroupsWithStudents.push(parseBlockResult.groupWithStudents);
    }
  }

  const allStudents = parsedGroupsWithStudents.flatMap((g) => g.students);
  const primaryGroup = parsedGroupsWithStudents[0]?.group || null;

  const isValid = errors.length === 0 && parsedGroupsWithStudents.length > 0;

  return {
    isValid,
    group: primaryGroup,
    students: allStudents,
    groups: parsedGroupsWithStudents,
    totalGroupsCount: parsedGroupsWithStudents.length,
    totalStudentsCount: allStudents.length,
    errors,
    warnings,
  };
}

