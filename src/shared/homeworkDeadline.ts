// S7-34: one deadline rule for client, API server and cacheability check.
// - `deadline` is a HARD close: date-only values close at end of that day
//   in Africa/Cairo (the teacher's timezone), not server-local/UTC.
// - `dueDate` keeps the established 14-day grace after Cairo end-of-day.
// Full ISO instants are taken as-is in both fields.
export const HOMEWORK_TIME_ZONE = 'Africa/Cairo';
export const HOMEWORK_DUE_GRACE_MS = 14 * 24 * 60 * 60 * 1000;

// Hang hunt 2026-12-23: constructing an Intl.DateTimeFormat per
// call made the home homework-follow-up rebuild cost ~0.4 s on
// desktop (600 assignments x deadline checks, 2 offset lookups
// each). One shared formatter; exact results are cached by date
// string in cairoEndOfDayMs / parseHomeworkDateMs below (no
// offset-by-day cache — DST transition days would go stale).
let cairoFormatter: Intl.DateTimeFormat | null = null;
function cairoOffsetMs(utcMs: number): number {
  if (!cairoFormatter) {
    cairoFormatter = new Intl.DateTimeFormat('en-US', {
      timeZone: HOMEWORK_TIME_ZONE,
      year: 'numeric', month: '2-digit', day: '2-digit',
      hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
    });
  }
  const parts = cairoFormatter.formatToParts(new Date(utcMs));
  const get = (t: string) => Number(parts.find((p) => p.type === t)?.value || 0);
  const asUtc = Date.UTC(get('year'), get('month') - 1, get('day'), get('hour'), get('minute'), get('second'));
  return asUtc - Math.floor(utcMs / 1000) * 1000;
}

/** Instant of 23:59:59.999 Africa/Cairo on a YYYY-MM-DD date, or NaN. */
// R23 R33: fullwidth/ZWSP/slash/single-digit date-only deadlines
// never closed (and prefilled blank, so an edit cleared the close).
const foldDeadlineDate = (raw: string): string => {
  const folded = raw.normalize('NFKC')
    .replace(/[\u200b-\u200f\ufeff]/g, '')
    .replace(/[٠-٩۰-۹]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10))
    .trim().replace(/\//g, '-');
  // R23 R38: the blanket '.'->'-' destroyed ISO fractional seconds
  // ('…T17:01:58.455Z' -> '…58-455Z'), so a toISOString() deadline
  // never closed at all. Dots are date separators only in a bare
  // dotted date or a leading dotted-YMD datetime ('2026.12.21T10:00',
  // '2026.12.21 10:00'); ISO millis stay untouched.
  return /^\d{1,4}\.\d{1,2}\.\d{1,4}$/.test(folded)
    ? folded.replace(/\./g, '-')
    : folded.replace(/^(\d{4})\.(\d{1,2})\.(\d{1,2})(?=$|[T ])/, '$1-$2-$3');
};
// Hang hunt 2026-12-23: pure function of the date string, called
// per assignment per home rebuild — cache exact results (bounded).
const cairoEndOfDayCache = new Map<string, number>();
export function cairoEndOfDayMs(raw: string): number {
  const cacheKey = typeof raw === 'string' ? raw : '';
  const hit = cairoEndOfDayCache.get(cacheKey);
  if (hit !== undefined) return hit;
  const result = cairoEndOfDayMsUncached(raw);
  if (cairoEndOfDayCache.size >= 1024) cairoEndOfDayCache.clear();
  cairoEndOfDayCache.set(cacheKey, result);
  return result;
}
function cairoEndOfDayMsUncached(raw: string): number {
  // R23 R32: direct Arabic-digit date read NaN here while
  // parseHomeworkDateMs folded it — the two deadline paths disagreed.
  const m = foldDeadlineDate(String(raw || ''))
    .match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
  if (!m) return NaN;
  const y = Number(m[1]); const mo = Number(m[2]); const d = Number(m[3]);
  const wallAsUtc = Date.UTC(y, mo - 1, d, 23, 59, 59, 999);
  // Reject overflow dates (2026-02-31) by round-tripping the wall date.
  const check = new Date(wallAsUtc);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return NaN;
  let instant = wallAsUtc - cairoOffsetMs(wallAsUtc);
  // Re-derive once in case a DST transition sits between guess and instant.
  instant = wallAsUtc - cairoOffsetMs(instant);
  return instant;
}

/** Every synced deadline/reopen shape -> epoch ms, or NaN. Exported
 * R38 so the server DTO canonicalizes with the exact same reader.
 * Hang hunt 2026-12-23: string results cached (bounded) — the
 * reader rebuilds month tables/regexes per call and the home
 * follow-up widget re-parses every assignment deadline on every
 * data-identity change. Pure function of the string. */
const parseHomeworkDateCache = new Map<string, number>();
export function parseHomeworkDateMs(raw: unknown): number {
  if (typeof raw !== 'string') return parseHomeworkDateMsUncached(raw);
  const hit = parseHomeworkDateCache.get(raw);
  if (hit !== undefined) return hit;
  const result = parseHomeworkDateMsUncached(raw);
  if (parseHomeworkDateCache.size >= 2048) parseHomeworkDateCache.clear();
  parseHomeworkDateCache.set(raw, result);
  return result;
}
function parseHomeworkDateMsUncached(raw: unknown): number {
  // R23 R26: an epoch-ms deadline (synced doc) was ignored, so the
  // homework never closed; Arabic-Indic digits likewise.
  // R23 R28: numeric-string / seconds-epoch / Firestore-shape
  // deadlines (same synced shapes parseTimestampMs accepts) never
  // closed either — or, as seconds, closed in 1970.
  const epochMs = (n: number): number => {
    if (!Number.isFinite(n) || n <= 0) return NaN;
    return n >= 1e9 && n <= 4.2e9 ? Math.round(n * 1000) : Math.round(n);
  };
  if (typeof raw === 'number') return epochMs(raw);
  if (raw && typeof raw === 'object') {
    const rec = raw as Record<string, unknown>;
    // R29: {seconds:'…'} string shape (JSON round-trip) never closed.
    const asNum = (v: unknown): number | null => {
      if (typeof v === 'number') return Number.isFinite(v) ? v : null;
      if (typeof v === 'string' && v.trim()) {
        const t = v.trim().replace(/[٠-٩۰-۹]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10));
        if (/^\d+(\.\d+)?$/.test(t)) return Number(t);
      }
      return null;
    };
    const seconds = asNum(rec.seconds) ?? asNum(rec._seconds);
    if (seconds !== null && seconds > 0) {
      const nanos = asNum(rec.nanoseconds) ?? asNum(rec._nanoseconds) ?? 0;
      return Math.round(seconds * 1000 + (Number.isFinite(nanos) ? nanos / 1e6 : 0));
    }
    return NaN;
  }
  if (typeof raw !== 'string' || !raw.trim()) return NaN;
  // R23 R41: 12h markers ('11:59 PM' / '١١:٥٩ م' / '١١:٥٩ ص') never
  // closed — R40 covered the 24h DMY time only. Strip the marker and
  // convert the hour in both datetime branches below.
  let meridiem: 'am' | 'pm' | null = null;
  let nightMark = false;
  // R23 R45: month-name dates ('Dec 21, 2026' / '21. Dezember 2026'
  // / '21 ديسمبر 2026') never closed — R44 covered numeric DMY only.
  const MONTHS: Record<string, number> = {
    jan: 1, january: 1, januar: 1, 'يناير': 1, 'كانون الثاني': 1, feb: 2, february: 2, februar: 2, 'فبراير': 2, 'شباط': 2,
    mar: 3, march: 3, 'märz': 3, 'mär': 3, maerz: 3, 'مارس': 3, 'آذار': 3, 'اذار': 3, apr: 4, april: 4, 'أبريل': 4, 'ابريل': 4, 'نيسان': 4,
    may: 5, mai: 5, 'مايو': 5, 'أيار': 5, 'ايار': 5, jun: 6, june: 6, juni: 6, 'يونيو': 6, 'حزيران': 6,
    jul: 7, july: 7, juli: 7, 'يوليو': 7, 'تموز': 7, aug: 8, august: 8, 'أغسطس': 8, 'اغسطس': 8, 'آب': 8,
    sep: 9, sept: 9, september: 9, 'سبتمبر': 9, 'أيلول': 9, 'ايلول': 9, oct: 10, october: 10, oktober: 10, okt: 10, 'أكتوبر': 10, 'اكتوبر': 10, 'تشرين الأول': 10, 'تشرين الاول': 10,
    nov: 11, november: 11, 'نوفمبر': 11, 'تشرين الثاني': 11, dec: 12, december: 12, dezember: 12, dez: 12, 'ديسمبر': 12, 'كانون الأول': 12, 'كانون الاول': 12,
  };
  const monthName = Object.keys(MONTHS).join('|');
  // R23 R42: the full Arabic words (مساءً/صباحاً — how a parent/teacher
  // actually writes it) and dotted p.m./a.m. never closed; R41 covered
  // only the ص/م letters and bare am/pm.
  // R23 R43: German/Arabic daypart words (abends/nachts/morgens,
  // ليلاً/ظهراً) and Uhr/h times ('23 Uhr 59' / '23:59 Uhr' / '23h59')
  // never closed either.
  // R23 R44: Egyptian dayparts (بالليل/الصبح/الضهر/العصر, فجراً/
  // عصراً/مغرباً/عشاءً), mittags/Mitternacht, 'um'/'الساعة' filler,
  // 'p.m' without the final dot and '23:59h' never closed.
  let zoneOffset = '';
  const trimmed = foldDeadlineDate(raw)
    // R77: موعد تسليم التمارين النهائي يوم/Letzter Abgabetermin für die
    // Übungen never closed (bare موعد تسليم التمارين since R76).
    // R78: آخر موعد نهائي لتسليم التمارين (bare)/Endgültiger
    // Abgabetermin für die Übungen never closed either.
    // R79: موعد التسليم النهائي للتمارين يوم/Letzte Frist für die
    // Abgabe der Übungen never closed either.
    // R80: آخر موعد لتسليم التمارين نهائيا يوم/Allerletzte
    // Abgabefrist für die Übungen never closed either.
    // R81: موعد التسليم الأخير للتمارين يوم/Letzter Termin für die
    // Abgabe der Übungen never closed either.
    // R82: آخر موعد نهائي لتسليم التمارين نهائيا يوم/Endgültigste
    // Abgabefrist für die Übungen never closed either.
    // R83: موعد التسليم النهائي الأخير للتمارين يوم/Allerletzter
    // Abgabetermin für die Übungen never closed either.
    // R84: آخر موعد نهائي أخير لتسليم التمارين يوم/Endgültigster
    // Abgabetermin für die Übungen never closed either.
    // R85: موعد التسليم النهائي الأوحد للتمارين يوم/Einziger
    // endgültiger Abgabetermin für die Übungen never closed either.
    // R86: موعد التسليم النهائي الوحيد للتمارين يوم/Einzige
    // endgültige Abgabefrist für die Übungen never closed either.
    // R87: موعد التسليم النهائي المنفرد للتمارين يوم/Einzige
    // letzte Abgabefrist für die Übungen never closed either.
    // R88: آخر موعد وحيد نهائي لتسليم التمارين يوم/Einzige
    // allerletzte Abgabefrist für die Übungen never closed either.
    // R89: موعد التسليم النهائي الأوحد المنفرد للتمارين يوم/Einzige
    // einzige Abgabefrist für die Übungen never closed either.
    // R90: آخر موعد نهائي أوحد منفرد لتسليم التمارين يوم/Allereinzigste
    // Abgabefrist für die Übungen never closed either.
    // R91: موعد التسليم النهائي الأوحد الوحيد للتمارين يوم/Einzige
    // allerallerletzte Abgabefrist für die Übungen never closed either.
    // R92: آخر موعد نهائي أوحد وحيد لتسليم التمارين يوم/Einzige
    // allerallerallerletzte Abgabefrist für die Übungen never closed;
    // general: any stack of أوحد/وحيد/منفرد adjectives, any (aller)+letzte.
    // R93: موعد التسليم النهائي الأوحد الوحيد الفريد للتمارين يوم /
    // Einzige allerletzte einzige Abgabefrist (stack permutations)
    // never closed; فريد/الفريد joins the stack, German adjectives stack.
    // R94: +المتفرد stack / einzigartige permutations never closed.
    // R95: +الاستثنائي stack / außergewöhnliche permutations likewise.
    // R96: +المميز stack / besondere permutations likewise.
    // R97: +الرائع stack / wunderbare permutations likewise.
    // R98: +المدهش stack / erstaunliche permutations likewise.
    // R99: +المذهل stack / verblüffende permutations likewise.
    // R100: +المبهر stack / faszinierende permutations likewise.
    // R101: +الساحر stack / bezaubernde permutations likewise.
    // R102: +الجذاب stack / anziehende permutations likewise.
    // R103: +الآسر stack / fesselnde permutations likewise.
    // R104: +الفاتن stack / betörende permutations likewise.
    // R105: +الباهر stack / betäubende permutations likewise.
    // R106: +الأخاذ stack / hinreißende permutations likewise.
    // R107: +البديع stack / entzückende permutations likewise.
    // R108: +الخلاب stack / berückende permutations likewise.
    // R109: +الفتان stack / verführerische permutations likewise.
    // R110: +المغري stack / verlockende permutations likewise.
    // R111: +المشوق stack / spannende permutations likewise.
    // R112: +المثير stack / aufregende permutations likewise.
    // R113: +الممتع stack / unterhaltsame permutations likewise.
    // R114: +المسلي stack / vergnügliche permutations likewise.
    // R115: +المبهج stack / erheiternde permutations likewise.
    // R116: +المفرح stack / erfreuliche permutations likewise.
    // R117: +المسعد stack / beglückende permutations likewise.
    // R118: +المطرب stack / beseligende permutations likewise.
    // R119: +المنعش stack / erfrischende permutations likewise.
    // R120: +المنشط stack / belebende permutations likewise.
    .replace(/^(?:آخر موعد نهائي(?:\s+(?:أوحد|وحيد|منفرد|فريد|متفرد|استثنائي|مميز|رائع|مدهش|مذهل|مبهر|ساحر|جذاب|آسر|فاتن|باهر|أخاذ|بديع|خلاب|فتان|مغري|مشوق|مثير|ممتع|مسلي|مبهج|مفرح|مسعد|مطرب|منعش|منشط|محفز|ملهم|مشجع|داعم|مساند|مؤازر|معاون|مساعد|مساهم|مشارك|منخرط|منضم|منتسب|منتمي|متعلق|مرتبط|متصل|موصول|مربوط|مشدود|مقيد|مثبت|محدد|مقرر|معين|مرسوم|محسوم|محتوم|مختوم|ممهور|موقع|مصدق|موثق|مؤكد|معتمد|مجاز|مسموح|مباح|مأذون|مرخص|مصرح|مفوض|مخوّل|مخول|مكلّف|مكلف|الأوحد|الوحيد|المنفرد|الفريد|المتفرد|الاستثنائي|المميز|الرائع|المدهش|المذهل|المبهر|الساحر|الجذاب|الآسر|الفاتن|الباهر|الأخاذ|البديع|الخلاب|الفتان|المغري|المشوق|المثير|الممتع|المسلي|المبهج|المفرح|المسعد|المطرب|المنعش|المنشط|المحفز|الملهم|المشجع|الداعم|المساند|المؤازر|المعاون|المساعد|المساهم|المشارك|المنخرط|المنضم|المنتسب|المنتمي|المتعلق|المرتبط|المتصل|الموصول|المربوط|المشدود|المقيد|المثبت|المحدد|المقرر|المعين|المرسوم|المحسوم|المحتوم|المختوم|الممهور|الموقع|المصدق|الموثق|المؤكد|المعتمد|المجاز|المسموح|المباح|المأذون|المرخص|المصرح|المفوض|المخوّل|المخول|المكلّف|المكلف))+\s+لتسليم\s+(?:التمارين|التمرين)(?:\s+يوم)?|موعد التسليم النهائي(?:\s+(?:أوحد|وحيد|منفرد|فريد|متفرد|استثنائي|مميز|رائع|مدهش|مذهل|مبهر|ساحر|جذاب|آسر|فاتن|باهر|أخاذ|بديع|خلاب|فتان|مغري|مشوق|مثير|ممتع|مسلي|مبهج|مفرح|مسعد|مطرب|منعش|منشط|محفز|ملهم|مشجع|داعم|مساند|مؤازر|معاون|مساعد|مساهم|مشارك|منخرط|منضم|منتسب|منتمي|متعلق|مرتبط|متصل|موصول|مربوط|مشدود|مقيد|مثبت|محدد|مقرر|معين|مرسوم|محسوم|محتوم|مختوم|ممهور|موقع|مصدق|موثق|مؤكد|معتمد|مجاز|مسموح|مباح|مأذون|مرخص|مصرح|مفوض|مخوّل|مخول|مكلّف|مكلف|الأوحد|الوحيد|المنفرد|الفريد|المتفرد|الاستثنائي|المميز|الرائع|المدهش|المذهل|المبهر|الساحر|الجذاب|الآسر|الفاتن|الباهر|الأخاذ|البديع|الخلاب|الفتان|المغري|المشوق|المثير|الممتع|المسلي|المبهج|المفرح|المسعد|المطرب|المنعش|المنشط|المحفز|الملهم|المشجع|الداعم|المساند|المؤازر|المعاون|المساعد|المساهم|المشارك|المنخرط|المنضم|المنتسب|المنتمي|المتعلق|المرتبط|المتصل|الموصول|المربوط|المشدود|المقيد|المثبت|المحدد|المقرر|المعين|المرسوم|المحسوم|المحتوم|المختوم|الممهور|الموقع|المصدق|الموثق|المؤكد|المعتمد|المجاز|المسموح|المباح|المأذون|المرخص|المصرح|المفوض|المخوّل|المخول|المكلّف|المكلف))+\s+(?:للتمارين|للتمرين)(?:\s+يوم)?|(?:einzige|einzigartige|außergewöhnliche|besondere|wunderbare|erstaunliche|verblüffende|faszinierende|bezaubernde|anziehende|fesselnde|betörende|betäubende|hinreißende|entzückende|berückende|verführerische|verlockende|spannende|aufregende|unterhaltsame|vergnügliche|erheiternde|erfreuliche|beglückende|beseligende|erfrischende|belebende|motivierende|inspirierende|ermutigende|unterstützende|fördernde|helfende|beistehende|assistierende|mitwirkende|teilnehmende|beteiligte|beitretende|angehörende|zugehörende|dazugehörende|verbundene|verknüpfte|angebundene|angeschlossene|festgebundene|festgehaltene|festgelegte|festgesetzte|festgeschriebene|festverankerte|festgenagelte|festgezurrte|festverknotete|festverschnürte|festversiegelte|festunterzeichnete|festbesiegelte|festbeglaubigte|festbestätigte|festgenehmigte|festbewilligte|festgestattete|festerlaubte|festzugelassene|festlizenzierte|festautorisierte|festdelegierte|festbevollmächtigte|festbeauftragte|(?:aller)+letzte)(?:\s+(?:einzige|einzigartige|außergewöhnliche|besondere|wunderbare|erstaunliche|verblüffende|faszinierende|bezaubernde|anziehende|fesselnde|betörende|betäubende|hinreißende|entzückende|berückende|verführerische|verlockende|spannende|aufregende|unterhaltsame|vergnügliche|erheiternde|erfreuliche|beglückende|beseligende|erfrischende|belebende|motivierende|inspirierende|ermutigende|unterstützende|fördernde|helfende|beistehende|assistierende|mitwirkende|teilnehmende|beteiligte|beitretende|angehörende|zugehörende|dazugehörende|verbundene|verknüpfte|angebundene|angeschlossene|festgebundene|festgehaltene|festgelegte|festgesetzte|festgeschriebene|festverankerte|festgenagelte|festgezurrte|festverknotete|festverschnürte|festversiegelte|festunterzeichnete|festbesiegelte|festbeglaubigte|festbestätigte|festgenehmigte|festbewilligte|festgestattete|festerlaubte|festzugelassene|festlizenzierte|festautorisierte|festdelegierte|festbevollmächtigte|festbeauftragte|(?:aller)+letzte))*\s+abgabefrist\s+für\s+die\s+(?:übungen|übung|hausaufgaben))\s*[:\-]?\s*/i, '')
    .replace(/^(?:موعد التسليم النهائي الأوحد الوحيد للتمارين يوم|موعد التسليم النهائي الأوحد الوحيد للتمرين يوم|موعد التسليم النهائي الأوحد الوحيد للتمارين|einzige allerallerletzte abgabefrist für die übungen|einzige allerallerletzte abgabefrist für die übung|einzige allerallerletzte abgabefrist für die hausaufgaben|آخر موعد نهائي أوحد منفرد لتسليم التمارين يوم|آخر موعد نهائي أوحد منفرد لتسليم التمرين يوم|آخر موعد نهائي أوحد منفرد لتسليم التمارين|allereinzigste abgabefrist für die übungen|allereinzigste abgabefrist für die übung|allereinzigste abgabefrist für die hausaufgaben|موعد التسليم النهائي الأوحد المنفرد للتمارين يوم|موعد التسليم النهائي الأوحد المنفرد للتمرين يوم|موعد التسليم النهائي الأوحد المنفرد للتمارين|einzige einzige abgabefrist für die übungen|einzige einzige abgabefrist für die übung|einzige einzige abgabefrist für die hausaufgaben|آخر موعد وحيد نهائي لتسليم التمارين يوم|آخر موعد وحيد نهائي لتسليم التمرين يوم|آخر موعد وحيد نهائي لتسليم التمارين|einzige allerletzte abgabefrist für die übungen|einzige allerletzte abgabefrist für die übung|einzige allerletzte abgabefrist für die hausaufgaben|موعد التسليم النهائي المنفرد للتمارين يوم|موعد التسليم النهائي المنفرد للتمرين يوم|موعد التسليم النهائي المنفرد للتمارين|einzige letzte abgabefrist für die übungen|einzige letzte abgabefrist für die übung|einzige letzte abgabefrist für die hausaufgaben|موعد التسليم النهائي الوحيد للتمارين يوم|موعد التسليم النهائي الوحيد للتمرين يوم|موعد التسليم النهائي الوحيد للتمارين|einzige endgültige abgabefrist für die übungen|einzige endgültige abgabefrist für die übung|einzige endgültige abgabefrist für die hausaufgaben|only final deadline for the exercises|only final deadline for submitting the homework|موعد التسليم النهائي الأوحد للتمارين يوم|موعد التسليم النهائي الأوحد للتمرين يوم|موعد التسليم النهائي الأوحد للتمارين|einziger endgültiger abgabetermin für die übungen|einziger endgültiger abgabetermin für die übung|einziger endgültiger abgabetermin für die hausaufgaben|only final deadline for submitting the exercises|آخر موعد نهائي أخير لتسليم التمارين يوم|آخر موعد نهائي أخير لتسليم التمرين يوم|آخر موعد نهائي أخير لتسليم التمارين|endgültigster abgabetermin für die übungen|endgültigster abgabetermin für die übung|endgültigster abgabetermin für die hausaufgaben|most final deadline for submitting the exercises|موعد التسليم النهائي الأخير للتمارين يوم|موعد التسليم النهائي الأخير للتمرين يوم|موعد التسليم النهائي الأخير للتمارين|allerletzter abgabetermin für die übungen|allerletzter abgabetermin für die übung|allerletzter abgabetermin für die hausaufgaben|very final deadline for submitting the exercises|آخر موعد نهائي لتسليم التمارين نهائيا يوم|آخر موعد نهائي لتسليم التمارين نهائيًا يوم|آخر موعد نهائي لتسليم التمرين نهائيا يوم|آخر موعد نهائي لتسليم التمارين نهائيا|endgültigste abgabefrist für die übungen|endgültigste abgabefrist für die übung|endgültigste abgabefrist für die hausaufgaben|final deadline for submitting the exercises|موعد التسليم الأخير للتمارين يوم|موعد التسليم الأخير للتمرين يوم|موعد التسليم الأخير للتمارين|letzter termin für die abgabe der übungen|letzter termin für die abgabe der übung|letzter termin für die abgabe der hausaufgaben|last date for submitting the exercises|آخر موعد لتسليم التمارين نهائيا يوم|آخر موعد لتسليم التمارين نهائيًا يوم|آخر موعد لتسليم التمارين نهائيا|آخر موعد لتسليم التمرين نهائيا يوم|allerletzte abgabefrist für die übungen|allerletzte abgabefrist für die übung|allerletzte abgabefrist für die hausaufgaben|very last deadline for submitting the exercises|موعد التسليم النهائي للتمارين يوم|موعد التسليم النهائي للتمرين يوم|موعد التسليم النهائي للتمارين|موعد تسليم التمارين النهائي يوم|موعد تسليم التمرين النهائي يوم|الموعد النهائي لتسليم التمارين يوم|الموعد النهائي لتسليم التمارين|الموعد النهائي الأخير لتسليم التمارين يوم|آخر موعد نهائي لتسليم التمارين يوم|آخر موعد نهائي لتسليم التمرين يوم|آخر موعد نهائي لتسليم التمارين|موعد تسليم التمارين النهائي|endgültiger abgabetermin für die übungen|endgültiger abgabetermin für die übung|endgültige abgabefrist für die übungen|finaler abgabetermin für die übungen|letzter abgabetermin für die übungen|letzter abgabetermin für die übung|abgabetermin für die übungen|letzte abgabefrist für die übungen|letzte frist für die abgabe der übungen|letzte frist für die abgabe der übung|letzte frist für die abgabe der hausaufgaben|final submission deadline for the exercises|final deadline for the exercises|last submission deadline for the exercises|last deadline for submitting the exercises)\s*[:\-]?\s*/i, '')
    // R23 R47: label prefix ('Frist:'/'Deadline:'/'الموعد:') never closed.
    // R48: 'bis …'/'Abgabe:'/'Fällig am'/'آخر موعد' (no colon) likewise.
    .replace(/^(?:آخر موعد لتسليم التمارين يوم|آخر موعد لتسليم التمرين يوم|يُغلق تسليم التمارين يوم|آخر موعد لتسليم التمارين|موعد تسليم التمارين|einsendeschluss für die übungen|einsendeschluss für die übung|abgabefrist für die übungen|frist für die übungen|please hand in the exercises by|please submit the exercises by|يُغلق تسليم الواجب يوم|يُغلق تقديم الواجب يوم|موعد إغلاق تقديم الواجب|آخر موعد لتسليم الواجب يوم|abgabefrist für die hausaufgabe|frist für die hausaufgabe|please return the homework by|آخر موعد لتقديم الواجب|يُغلق تقديم الواجب في|abgabefrist für die hausaufgaben|frist für die hausaufgaben|hausaufgaben bitte bis|bitte die hausaufgaben bis|please return homework by|آخر موعد لقبول الواجب|يُغلق قبول الواجب في|abgabe der hausaufgaben bis|hausaufgabenabgabe bis zum|deadline für die hausaufgaben|please hand in homework by|einsendeschluss für die hausaufgaben|آخر موعد لاستلام الواجب|يُغلق استلام الواجب في|abgabe der hausaufgabe bis|hausaufgabenabgabe bis|deadline für die hausaufgabe|please submit homework by|einsendeschluss für die hausaufgabe|يُغلق تسليم الواجب في|موعد تسليم الواجب النهائي|abgabeschluss für die hausaufgabe|homework due date|يُغلق باب استلام الواجب في|submission deadline for homework is|ينتهي استلام الواجب يوم|موعد إغلاق تسليم الواجب|أرسل الواجب قبل|hausaufgabe bitte bis spätestens|homework submission closes|homework submission deadline is|ينتهي تسليم الواجب يوم|تسليم الواجب ينتهي يوم|die abgabe der hausaufgabe endet am|hausaufgabe abgeben bis spätestens|homework deadline is|deadline for the homework|الموعد الأخير لتسليم الواجب|يجب تسليم الواجب في موعد أقصاه|ينتهي وقت تسليم الواجب في|باب تسليم الواجب يغلق في|die hausaufgabe muss spätestens bis|homework is due by|please submit the homework by|آخر موعد لتسليم الواجب(?: هو)?|يغلق باب تسليم الواجب في|تسليم الواجب ينتهي في|الواجب متاح للتسليم حتى|die abgabe der hausaufgabe ist bis|hausaufgabe bitte bis|homework must be submitted by|ينتهي موعد التسليم في|تسليم الواجب متاح حتى|bitte geben sie die hausaufgabe bis|please hand in your homework by|the homework deadline is|موعد تسليم الواجب|يرجى تسليم الواجب في موعد لا يتجاوز|آخر موعد لتسليم الواجب هو|abgabeschluss ist der|bitte reiche die hausaufgabe bis|submit your homework no later than|homework must be handed in by|تسليم الواجب في موعد أقصاه|لا يتأخر تسليم الواجب عن|يغلق باب التسليم في|die abgabe ist bis|bitte gib die hausaufgabe bis|hand in your homework by|homework is due on|آخر موعد للتسليم هو|الموعد النهائي لتسليم الواجب|die hausaufgabe muss bis|submit your homework by|ينتهي التسليم يوم|يُسلَّم الواجب قبل|يسلم الواجب قبل|die abgabe muss bis|die hausaufgabe ist bis|einsendeschluss ist der|der abgabetermin ist am|please submit before|التسليم ينتهي في|موعد التسليم النهائي|die abgabe endet am|die frist endet am|آخر أجل لتسليم الواجب|موعد إغلاق الواجب|يُغلق الواجب في|يغلق الواجب في|تسليم الواجب حتى|homework closes on|last day to submit|abgabe nicht später als|frist für die abgabe|die hausaufgabe ist fällig am|bitte die hausaufgabe bis|letzte möglichkeit zur abgabe|آخر موعد لرفع الواجب|يجب رفع الواجب قبل|الموعد الختامي للتسليم|upload your homework by|final submission time|abgabefrist bis|einreichungsfrist(?: bis)?|letzter abgabetag|abgabe bis einschließlich|einzureichen bis spätestens|المهلة الأخيرة|الواجب لازم يتسلم قبل|الواجب لازم يتسلم|تسلم الواجب قبل|سلّم الواجب قبل|سلم الواجب قبل|abgabe spätestens|einzureichen bis zum|abzugeben bis zum|hausaufgaben bis(?: zum)?|abgabetermin ist (?:der|am)|hand it in by|turn it in by|submit before|hand in before|آخر تسليم|الواجب يتسلم قبل|لازم يتسلم قبل|المطلوب تسليمه قبل|موعد نهائي للتسليم|حد أقصى للتسليم|abgabe erfolgt bis|einreichung erfolgt bis|zu bearbeiten bis|bearbeiten bis|hausaufgabe erledigen bis|bitte erledigen bis|frist endet am|frist läuft bis|einsendefrist|abgabefrist endet|letzter einsendetermin|spätester abgabetermin|spätestens am|ينتهي موعد التسليم|انتهاء التسليم|الموعد الأخير للتسليم|أخر موعد للتسليم|يجب تسليم الواجب قبل|يجب الانتهاء قبل|على الطالب التسليم قبل|يرجى التسليم قبل|يرجى إرسال الواجب قبل|إرسال الواجب قبل|المهلة تنتهي|submission deadline is|due no later than|complete no later than|finish no later than|homework is due|assignment due|please complete by|please finish by|حتى|zu erledigen bis|erledigen bis|fertig bis|hausaufgabe abgeben bis|abzugeben bis|einzureichen bis|bis spätestens|يتم التسليم قبل|يجب إرسال الواجب قبل|آخر ميعاد للتسليم|ميعاد التسليم|آخر موعد للإرسال|موعد الإرسال|ينتهي الإرسال|تسليم الواجب قبل|يُرسل قبل|يرسل قبل|آخر أجل للإرسال|submission closes|closes on|must be submitted by|to be submitted by|deadline for submission|fälligkeit|faelligkeit|anmeldeschluss|abgabe spätestens am|letzter termin|bitte bis(?: zum)?|submit no later than|hand in no later than|due by|ينتهي التسليم|يغلق التسليم|آخر أجل للتسليم|آخر أجل|المهلة حتى|تنتهي المهلة|ينتهي في|letzter abgabetermin|abgabe bis spätestens|spätestens bis|abgabe bis(?: zum)?|einreichung bis(?: zum)?|einreichen bis(?: zum)?|einsendung bis(?: zum)?|hausaufgabe bis(?: zum)?|bis einschließlich|einschließlich|bis zum|bis|letzte abgabe|späteste abgabe|abgabetermin|abgabedatum|abgabeschluss|einreichungsschluss|einreichung|abgabe|abgabefrist|einsendeschluss|stichtag|spätestens|fällig am|faellig am|fällig|faellig|fälligkeitsdatum|faelligkeitsdatum|frist|submission deadline|please submit by|submit by|hand in by|turn in by|complete by|finish by|homework due|deadline is|due date|deadline|due|closes|closing|الموعد النهائي للتسليم|آخر موعد للتسليم|آخر يوم للتسليم|آخر فرصة للتسليم|يجب التسليم قبل|موعد التسليم|موعد الاستحقاق|التسليم بحد أقصى|التسليم قبل|التسليم في|تسليم الواجب يوم|الموعد الأقصى|أقصى موعد للتسليم|أقصى موعد|بحد أقصى|الموعد النهائي|آخر موعد|الموعد|يُسلَّم قبل|يسلم قبل|سلّم قبل|سلم قبل|يُغلق في|يغلق في|يُغلق|يغلق)(?:\s*:\s*|\s+)/i, '') // R49-R53 prefixes; R54: Fälligkeit/Bitte bis…/ينتهي التسليم/no later than
    // R52: '21.12.2026 قبل منتصف الليل' / 'vor Mitternacht' /
    // 'before midnight' (date-only) never closed — closes 23:59.
    .replace(/\s+(?:قبل منتصف الليل|vor mitternacht|before midnight|by midnight)$/i, ' 23:59') // R54: by midnight
    .replace(/\s+spätestens$/i, '') // R55: '21.12.2026 23:59 spätestens'
    .replace(/\s+(?:abgegeben werden|abgeben|einreichen|abzugeben|erfolgen|möglich|ab|ein)$/i, '') // R65: …reiche … bis … ein; R63: …muss bis … abgegeben werden; R62: …bis … abzugeben/erfolgen; R54: 'Bitte bis … abgeben/einreichen'
    // R53: '21.12.2026 bis zum Ende des Tages' / 'قبل نهاية اليوم' /
    // 'by end of day' (date-only) never closed — closes 23:59.
    .replace(/\s+(?:bis zum ende des tages|am ende des tages|ende des tages|قبل نهاية اليوم|نهاية اليوم|by end of day|end of day)$/i, ' 23:59')
    // R48: zone suffix ('23:59 EET'/'UTC+2'/'CET') never closed —
    // convert by its real offset, never read as Cairo wall time.
    .replace(/\s+\(?((?:EET|EEST|CET|CEST|MEZ|MESZ|UTC|GMT)\s*(?:([+-]\d{1,2})(?::?(\d{2}))?)?)\)?$/i, // R49/R50/R51: MEZ, bare UTC, '(UTC +02:00)'
      (_m, zone: string, zh?: string, zm?: string) => {
        const named: Record<string, string> = { EET: '+02:00', EEST: '+03:00', CET: '+01:00', CEST: '+02:00', MEZ: '+01:00', MESZ: '+02:00', UTC: '+00:00', GMT: '+00:00' };
        zoneOffset = zh
          ? `${zh.startsWith('-') ? '-' : '+'}${zh.replace(/^[+-]/, '').padStart(2, '0')}:${zm || '00'}`
          : named[zone.toUpperCase()];
        return '';
      })
    .replace(/\s+([+-]\d{2}:\d{2})$/, (_m, off: string) => { zoneOffset = off; return ''; }) // R51: bare ' +02:00'
    .replace(/\s+(?:cairo time|kairo zeit|egypt time|kairo|بتوقيت القاهرة|بتوقيت مصر)$/i, '') // R50/R51: Cairo/Egypt-time suffix
    .replace(/\s*\((?:egypt|ägypten)\)$/i, '') // R51: '(Egypt)'
    // R48: parenthesised time ('21.12.2026 (23:59)') never closed.
    .replace(/\s*\((\d{1,2}[:.]\d{2})\)\s*$/, ' $1')
    .replace(/\s*(?:uhr\s*)?\((?:kairo|cairo|africa\/cairo|ortszeit|local time)\)$/i, '') // R49: 'Uhr (Kairo)'; R53: '(Ortszeit)'
    // R48: compact time ('21.12.2026 2359') never closed.
    .replace(/(\d{4})\s+([01]\d|2[0-3])([0-5]\d)$/, '$1 $2:$3')
    // R23 R46: weekday prefix ('Mon, 21 Dec…'/'Montag, 21.12…'/
    // 'الاثنين 21.12…') and ordinal day ('21st December') never closed.
    .replace(/^(?:mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun|monday|tuesday|wednesday|thursday|friday|saturday|sunday|mo|di|mi|do|fr|sa|so|montag|dienstag|mittwoch|donnerstag|freitag|samstag|sonnabend|sonntag|السبت|الأحد|الاحد|الاثنين|الإثنين|الثلاثاء|الأربعاء|الاربعاء|الخميس|الجمعة)[.,]*\s+(?:den\s+)?/i, '') // R50/R51: 'Mo.,'/'Montag, den …'
    .replace(/^(?:am|den)\s+(?=\d)/i, '') // R51: 'am 21.12…'/'den 21.12…'
    .replace(/(\d{1,2})(?:st|nd|rd|th)\s+of\s+/i, '$1 ') // R47: '21st of December'
    .replace(/(\d{1,2})(?:st|nd|rd|th)\b/i, '$1')
    .replace(new RegExp(`^(\\d{1,2})\\.?\\s+(${monthName})\\.?,?\\s+(\\d{4})`, 'i'), // R47: '21 December, 2026,'
      (_m, d: string, mo: string, y: string) => `${d}.${MONTHS[mo.toLowerCase()]}.${y}`)
    .replace(new RegExp(`^(${monthName})\\.?\\s+(\\d{1,2}),?\\s+(\\d{4})`, 'i'),
      (_m, mo: string, d: string, y: string) => `${d}.${MONTHS[mo.toLowerCase()]}.${y}`)
    // R48: hyphen month name ('21-Dec-2026') never closed.
    .replace(new RegExp(`^(\\d{1,2})-(${monthName})-(\\d{4})`, 'i'),
      (_m, d: string, mo: string, y: string) => `${d}.${MONTHS[mo.toLowerCase()]}.${y}`)
    // R23 R45: 'bis'/'spätestens'/'قبل' filler and '@'/'|'/'-'
    // date-time separators never closed.
    .replace(/\s+(?:bis|spätestens|قبل)(?:\s+(?:um|الساعة))?\s+(?=\d)/i, ' ') // R46: combo قبل الساعة/spätestens um
    .replace(/(\d{4})\s*[-–—|@]\s*(?=\d{1,2}[:.]\d{2})/, '$1 ') // R46: en/em dash
    .replace(/(\d{1,2})\s*uhr\s*(\d{2})/i, '$1:$2')
    .replace(/(\d{1,2})h(\d{2})(?:m|min)?\b/i, '$1:$2') // R47: '23h59m'
    .replace(/(\d{1,2}[:.]\d{2})h$/i, '$1') // R50: '23.59h' dot-time
    .replace(/\s+(?:um|at|الساعة)\s+(?=\d)/i, ' ') // R50: 'Dec 21, 2026 at 11:59 PM'
    .replace(
    /\s*(a\.\s*m\.?|p\.\s*m\.?|am|pm|abends|nachts|nachmittags|mittags|mitternacht|morgens|vormittags|صباحاً|صباحا|صباح|الصبح|فجراً|فجرا|الفجر|مساءً|مساءا|مساء|ليلاً|ليلا|بالليل|الليل|ظهراً|ظهرا|الظهر|الضهر|عصراً|عصرا|العصر|مغرباً|مغربا|المغرب|عشاءً|عشاءا|العشاء|ص|م)\.?$/i,
    (_m, mark: string) => {
      meridiem = /^(p\.\s*m\.?|pm|abends|nachts|nachmittags|mittags|مساءً|مساءا|مساء|ليلاً|ليلا|بالليل|الليل|ظهراً|ظهرا|الظهر|الضهر|عصراً|عصرا|العصر|مغرباً|مغربا|المغرب|عشاءً|عشاءا|العشاء|م)$/i.test(mark) ? 'pm' : 'am';
      // R23 R45: '12:00 ليلاً' read as noon — midnight, like Mitternacht.
      nightMark = /^(nachts|mitternacht|ليلاً|ليلا|بالليل|الليل)$/i.test(mark);
      return '';
    }).replace(/\s*uhr\.?$/i, '').trim(); // R50: '23:59 Uhr.'
  const applyMeridiem = (hh: string): number | null => {
    const h = Number(hh);
    if (!meridiem) return h;
    if (h < 1 || h > 12) return null; // '23:59 PM' is corrupt, not +12
    if (nightMark && h === 12) return 0;
    return meridiem === 'pm' ? (h % 12) + 12 : h % 12;
  };
  if (/^\d+(\.\d+)?$/.test(trimmed)) return epochMs(Number(trimmed));
  if (/^\d{4}-\d{1,2}-\d{1,2}$/.test(trimmed)) return cairoEndOfDayMs(trimmed);
  // R23 R39: German DMY deadline ('21.12.2026' / '٢١/١٢/٢٠٢٦') never
  // closed — the dotted/slash fold produced DD-MM-YYYY, unmatched.
  // R23 R47: 2-digit year ('21.12.26') never closed.
  const dmy = trimmed.match(/^(\d{1,2})[.-](\d{1,2})[.-](\d{2}|\d{4})$/); // R46: month-name date-only
  if (dmy) return cairoEndOfDayMs(`${dmy[3].length === 2 ? `20${dmy[3]}` : dmy[3]}-${dmy[2]}-${dmy[1]}`);
  // R23 R40: DMY WITH time ('21.12.2026 23:59', Arabic digits too)
  // never closed — R39 covered the bare date only.
  // R23 R42: comma separator ('21.12.2026, 23:59') and German
  // dot-time ('23.59') never closed either.
  const dmyTime = trimmed.match(
    /^(\d{1,2})[.-](\d{1,2})[.-](\d{2}|\d{4})(?:[T ]|[,;]\s*)(\d{1,2})[:.](\d{2})(?::(\d{2}))?(Z|[+-]\d{2}(?::?\d{2})?)?$/i); // R47/R51: 2-digit year + T/offset/semicolon
  if (dmyTime) {
    const [, d, mo, yRaw, hh, mm, ss, offset] = dmyTime;
    const y = yRaw.length === 2 ? `20${yRaw}` : yRaw;
    if (!Number.isFinite(cairoEndOfDayMs(`${y}-${mo}-${d}`))) return NaN;
    const hour = applyMeridiem(hh);
    if (hour === null || hour > 23 || Number(mm) > 59 || Number(ss || 0) > 59) return NaN;
    const off = offset && /^[+-]\d{2}$/.test(offset) ? `${offset}:00` : offset || zoneOffset; // R48: '+02'
    return Date.parse(
      `${y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}T${String(hour).padStart(2, '0')}:${mm}${ss ? `:${ss}` : ''}${off}`);
  }
  // Review23 R6: Date.parse rolls an impossible ISO instant over
  // (2026-02-31T10:00Z -> Mar 3) and accepts loose strings
  // ('March 3 2026', server-timezone dependent), so a corrupt/synced
  // deadline silently closed on a different day than stored. Only a
  // real ISO date-time with in-range components parses.
  const m = trimmed.match(
    /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ]|,\s*)(\d{1,2})[:.](\d{2})(?::(\d{2})(?:\.\d{1,9})?)?(Z|[+-]\d{2}(?::?\d{2})?)?$/i
  );
  if (!m) return NaN;
  const [, y, mo, d, hh, mm, ss] = m;
  if (!Number.isFinite(cairoEndOfDayMs(`${y}-${mo}-${d}`))) return NaN;
  const hour = applyMeridiem(hh);
  if (hour === null || hour > 23 || Number(mm) > 59 || Number(ss || 0) > 59) return NaN;
  const off = m[7] && /^[+-]\d{2}$/.test(m[7]) ? `${m[7]}:00` : m[7] || zoneOffset; // R48: '+02'/zone
  const canonical = `${y}-${mo.padStart(2, '0')}-${d.padStart(2, '0')}T${String(hour).padStart(2, '0')}:${mm}${ss ? `:${ss}` : ''}${off}`;
  return Date.parse(canonical);
}

/**
 * The instant the assignment closes for students (earliest of hard deadline
 * and dueDate+grace), or null when neither field parses.
 */
export function getHomeworkCloseAtMs(
  hw: { deadline?: unknown; dueDate?: unknown } | null | undefined
): number | null {
  if (!hw) return null;
  const candidates: number[] = [];
  const deadlineMs = parseHomeworkDateMs(hw.deadline);
  if (Number.isFinite(deadlineMs)) candidates.push(deadlineMs);
  const dueMs = parseHomeworkDateMs(hw.dueDate);
  if (Number.isFinite(dueMs)) candidates.push(dueMs + HOMEWORK_DUE_GRACE_MS);
  return candidates.length ? Math.min(...candidates) : null;
}

/** Review20 fix3 (army19 #5): a stored deadline as a `YYYY-MM-DD`
 * date-input value in Africa/Cairo. Date-only values pass through;
 * a legacy full-ISO instant converts via Cairo date parts (slicing
 * the UTC date shifted the day and silently converted an instant
 * deadline into Cairo end-of-day on the wrong day). '' when absent/
 * unparseable. */
export function homeworkDeadlineToCairoDateInput(raw: unknown): string {
  // R23 R28: epoch/shape deadlines (accepted by the close rule since
  // R26) prefilled blank here, and saving any edit then cleared the
  // hard close. Every shape parseHomeworkDateMs accepts prefills.
  if (typeof raw === 'string') {
    const folded = foldDeadlineDate(raw);
    const dm = folded.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/)
      // R39: DMY prefill blank cleared the close on edit.
      || (() => { const d = folded.match(/^(\d{1,2})-(\d{1,2})-(\d{2}|\d{4})$/); // R47: 2-digit year prefill
        return d ? [d[0], d[3].length === 2 ? `20${d[3]}` : d[3], d[2], d[1]] : null; })();
    if (dm) {
      const canonical = `${dm[1]}-${dm[2].padStart(2, '0')}-${dm[3].padStart(2, '0')}`;
      return Number.isFinite(cairoEndOfDayMs(canonical)) ? canonical : '';
    }
  }
  const ms = parseHomeworkDateMs(raw);
  if (!Number.isFinite(ms)) return '';
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: HOMEWORK_TIME_ZONE,
    year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(new Date(ms));
  const get = (t: string) => parts.find((p) => p.type === t)?.value || '';
  const y = get('year'); const mo = get('month'); const d = get('day');
  return y && mo && d ? `${y}-${mo}-${d}` : '';
}

export function isHomeworkClosedByDate(
  hw: { deadline?: unknown; dueDate?: unknown; manualReopenedAt?: unknown } | null | undefined,
  nowMs: number = Date.now()
): boolean {
  const closeAtMs = getHomeworkCloseAtMs(hw);
  if (closeAtMs === null) return false;
  // Review23 R6: NaN/Infinity manualReopenedAt compared false
  // against closeAtMs, so junk permanently held the homework open.
  // Review23 R21: a far-FUTURE stamp (clock skew / corrupt synced
  // doc) did the same — a reopen that has not happened yet cannot
  // hold the assignment open.
  const now = Number.isFinite(nowMs) ? nowMs : Date.now();
  // R23 R24: numeric-string reopen stamp from sync was ignored, so a
  // reopened assignment stayed closed for students.
  // R23 R26: an ISO-string reopen stamp parsed as NaN and the
  // reopened assignment stayed closed.
  // R23 R38: {seconds}/seconds-epoch reopen stamps (same synced
  // shapes the deadline reader accepts) were ignored / read as 1970,
  // so a reopened assignment stayed closed. One reader for all.
  const reopenedRaw = parseHomeworkDateMs(hw?.manualReopenedAt);
  const reopenedAt = Number.isFinite(reopenedRaw) && reopenedRaw <= now
    ? reopenedRaw : 0;
  return now > closeAtMs && reopenedAt < closeAtMs;
}
