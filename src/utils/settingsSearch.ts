// Settings search matching with Arabic normalization (ة/ه, ي/ى, إ/ا)
// so "الاعدادات" finds "الإعدادات" and "مدرسه" finds "مدرسة".
export function normalizeSettingsSearchText(value: string): string {
  return String(value || '')
    // R23R15: NFD splits hamza seats (ؤ/ئ/إ) and Latin accents
    // (ü) into base + combining mark, so مسؤول matches مسئول and
    // Über matches uber once the marks are stripped below.
    // مسؤول/مسئول: both hamza seats fold to ء (NFD alone would
    // split them to و vs ي and they would never meet).
    .replace(/[ؤئ]/g, 'ء')
    // R23R17: NFKC folds fullwidth Latin (ｗｉｆｉ) and ligatures
    // (ﬁ); Persian ک/ی fold to Arabic ك/ي.
    .normalize('NFKC')
    .replace(/ک/g, 'ك')
    .replace(/ی/g, 'ي')
    .normalize('NFD')
    .toLowerCase()
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/ß/g, 'ss')
    // R23R18: zero-width/format chars pasted into the query and
    // apostrophes never matched the plain title.
    .replace(/[\u200B-\u200F\u2060\uFEFF\u00AD]/g, '')
    // R23R22: Unicode hyphens (Wi\u2011Fi non-breaking hyphen,
    // en/em dashes pasted from docs) never matched ASCII '-'.
    .replace(/[\u2010-\u2015\u2212]/g, '-')
    .replace(/['’`]/g, '')
    .replace(/[ً-ٰٟ]/g, '')
    // R23R8: tatweel (الإعــدادات) and Arabic-Indic digits (٣)
    // never matched their plain spellings.
    .replace(/ـ/g, '')
    .replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x6f0))
    .replace(/[إأآ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface SettingsSearchableItem {
  title: string;
  description: string;
  keywords: string;
}

export function matchesSettingsSearch(item: SettingsSearchableItem, query: string): boolean {
  const q = normalizeSettingsSearchText(query);
  if (!q) return true;
  // R23R8: missing fields interpolated as the literal "undefined",
  // so searching "undefined" matched every incomplete item.
  const rawHaystack = `${item?.title || ''} ${item?.description || ''} ${item?.keywords || ''}`;
  const haystack = normalizeSettingsSearchText(rawHaystack);
  if (q.split(' ').every((word) => haystack.includes(word))) return true;
  // R23R16: hyphenated names never matched the joined spelling
  // (Wi-Fi/wifi, E-Mail/email, either direction) and German digraph
  // spellings (maedchen/ueber) never matched umlauts. Compare
  // separator-stripped and digraph-folded variants as well; the
  // R15 plain fold above stays the primary path.
  const digraph = (s: string) => normalizeSettingsSearchText(
    s.replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue')
      .replace(/Ä/g, 'Ae').replace(/Ö/g, 'Oe').replace(/Ü/g, 'Ue'));
  // R23R17: joined multi-word queries (googlecalendar, wifionly)
  // never matched the spaced title — spaces join too.
  // R23R18: dot spellings (wi.fi) and '&' vs 'and' too.
  const joined = (s: string) => s.replace(/[-_/\s.]+/g, '');
  const amp = (s: string) => s.replace(/&/g, ' and ').replace(/\s+/g, ' ').trim();
  const haystacks = [haystack, digraph(rawHaystack), amp(haystack),
    joined(haystack), joined(digraph(rawHaystack)), joined(amp(haystack))];
  // R23R22: Arabic transliterations of the Latin brand names in
  // the keywords (زوم for زووم/Zoom, واتس for واتساب/WhatsApp,
  // جيميل, تيليجرام) never matched — expand the query word to the
  // canonical spellings as extra variants.
  const TRANSLIT: Record<string, string[]> = {
    'زوم': ['زووم', 'zoom'], 'واتس': ['واتساب', 'whatsapp'],
    'جيميل': ['gmail'], 'تيليجرام': ['telegram', 'تليجرام'],
    'تليجرام': ['telegram'], 'انستا': ['انستاباي', 'instapay'],
    'جوجل': ['google'], 'يوتيوب': ['youtube'],
    // R23R23: واي فاي / غرين spellings never matched Wi-Fi/Grain.
    'وايفاي': ['wifi'], 'غرين': ['grain', 'جرين'], 'جرين': ['grain'],
    // R23R25: درايف/كالندر never matched Drive/Calendar.
    'درايف': ['drive'], 'كالندر': ['calendar'], 'كاليندر': ['calendar'],
    // R23R27: غوغل/قوقل, ايميل, تلغرام, غراين never matched.
    'غوغل': ['google', 'جوجل'], 'قوقل': ['google', 'جوجل'],
    'ايميل': ['email'], 'تلغرام': ['telegram'], 'غراين': ['grain', 'جراين'],
    // R23R28: transliterations of the Latin names in the real
    // settings keywords (backup/restore/firebase/cloud/dark/amoled/
    // notifications/update/version/profile/sync/pdf/downloads).
    'باكاب': ['backup'], 'باكب': ['backup'], 'ريستور': ['restore'],
    'فايربيز': ['firebase'], 'فايربيس': ['firebase'],
    'كلاود': ['cloud'], 'دارك': ['dark'], 'اموليد': ['amoled'],
    'نوتفيكيشن': ['notifications'], 'ابديت': ['update'],
    'فيرجن': ['version'], 'بروفايل': ['profile'], 'سينك': ['sync'],
    'بيدياف': ['pdf'], 'داونلود': ['downloads'],
    // R23R29: transliterations of the remaining Latin names in the
    // real settings keywords (export/import/certificates/finance/
    // transfer/templates/desktop/meetings/recordings/appearance/
    // accent/alerts/reminder/teacher/currency/periods/contacts/
    // android/wizard/developer/maintenance/erase/devices/qr).
    'اكسبورت': ['export'], 'امبورت': ['import'],
    'سيرتيفيكيت': ['certificates'], 'سيرتيفيكيتس': ['certificates'],
    'فاينانس': ['finance'], 'ترانسفير': ['transfer'],
    'تمبلت': ['templates'], 'ديسكتوب': ['desktop'],
    'ميتنج': ['meetings'], 'ريكوردنج': ['recordings'],
    'ابيرنس': ['appearance'], 'اكسنت': ['accent'],
    'اليرت': ['alerts'], 'ريمايندر': ['reminder'],
    'تيشر': ['teacher'], 'كرنسي': ['currency'],
    'بيريود': ['periods'], 'كونتاكتس': ['contacts'],
    'اندرويد': ['android'], 'ويزارد': ['wizard'],
    'ديفلوبر': ['developer'], 'مينتنانس': ['maintenance'],
    'ايريز': ['erase'], 'ديفايس': ['devices'],
    'كيوار': ['qr'],
    // R23R30: German UI words and Arabic synonyms of the real
    // settings keywords never matched (sprache/passwort/
    // benachrichtigungen/sicherung/kalender/zahlung, ضبط/فلوس/
    // مدفوعات/قالب/تحميل/فونت/ساوند/باسورد/مواقيت).
    'sprache': ['language'], 'passwort': ['password'],
    'benachrichtigungen': ['notifications'],
    'benachrichtigung': ['notifications'],
    'sicherung': ['backup'], 'sicherheitskopie': ['backup'],
    'wiederherstellen': ['restore'], 'kalender': ['calendar'],
    'zahlung': ['payment'], 'einstellungen': ['settings'],
    'erscheinungsbild': ['appearance'], 'dunkel': ['dark'],
    'schrift': ['font'], 'synchronisierung': ['sync'],
    'exportieren': ['export'], 'importieren': ['import'],
    // R23R31: 'währung' was a dead key — lookup runs on the
    // normalized query ('wahrung'), so it never matched.
    'wahrung': ['currency'], 'waehrung': ['currency'],
    'lehrer': ['teacher'],
    'schule': ['school'], 'kontakte': ['contacts'],
    'wartung': ['maintenance'], 'gebet': ['prayer'],
    // R23R31: German compound/synonym + Arabic synonyms of the
    // real keywords (dunkelmodus/hellmodus/schriftgröße/
    // aktualisierung, الوضع الليلي/الداكن, الاهتزاز, تصدير/
    // استيراد — keywords carry only export/import).
    'dunkelmodus': ['dark'], 'hellmodus': ['light'],
    'schriftgrosse': ['font'], 'schriftgroesse': ['font'],
    'aktualisierung': ['update'], 'aktualisierungen': ['update'],
    'ليلي': ['dark'], 'اهتزاز': ['vibration'],
    'تصدير': ['export'], 'استيراد': ['import'],
    'ضبط': ['settings'], 'فلوس': ['finance', 'payment'],
    'مدفوعات': ['payment'], 'قالب': ['templates'],
    'تحميل': ['downloads'], 'فونت': ['font'],
    'ساوند': ['sound'], 'باسورد': ['password'],
    'مواقيت': ['prayer', 'adhan'],
    // R23R32: German compounds (datenexport/datensicherung/
    // datenimport/videokonferenz) and اجتماعات/اجتماع never
    // matched the export/backup/import/zoom/meetings keywords.
    'datenexport': ['export'], 'datensicherung': ['backup'],
    'datenimport': ['import'], 'videokonferenz': ['zoom', 'meetings'],
    'اجتماعات': ['meetings'], 'اجتماع': ['meetings', 'meeting'],
    // R23R33: Arabic/German synonyms of the real keywords never
    // matched (استرجاع/استرداد/sichern/wiederherstellung, مكالمة/
    // مقابلة/besprechung/konferenz, تنبيهات/erinnerung, الوان/
    // farben/design, عربي/انجليزي/الماني/arabisch, عملات/finanzen/
    // zahlungen, gebetszeiten, geräte/koppeln, zertifikate/
    // urkunden, aufsicht/besuche).
    'استرجاع': ['restore'], 'استرداد': ['restore'],
    'sichern': ['backup'], 'wiederherstellung': ['restore'],
    'مكالمه': ['zoom', 'meeting'], 'مقابله': ['meeting', 'meetings'],
    'besprechung': ['meetings'], 'konferenz': ['zoom', 'meetings'],
    'تنبيهات': ['notifications', 'alerts'], 'erinnerung': ['reminder'],
    'الوان': ['appearance', 'theme'], 'farben': ['appearance', 'theme'],
    'design': ['appearance', 'theme'],
    'عربي': ['arabic'], 'انجليزي': ['english'], 'الماني': ['german'],
    'arabisch': ['arabic'], 'عملات': ['currency'],
    'finanzen': ['finance'], 'zahlungen': ['payment'],
    'gebetszeiten': ['prayer'], 'gerate': ['devices'],
    'koppeln': ['pairing'], 'zertifikate': ['certificates'],
    'urkunden': ['certificates'], 'aufsicht': ['supervision'],
    'besuche': ['visits'],
    // R23R34: Arabic/German synonyms of the real keywords never
    // matched (منبه/wecker, شكل/aussehen, لغات/sprachen,
    // مصروفات/ausgaben, gebetszeit, abgleich, zeugnis, مشرف/
    // schulaufsicht, حماية/sicherheit, خطوط/schriftart, رنين/
    // klingelton, مواعيد/termine, تلاميذ/schüler, واجبات/
    // hausaufgaben, تقارير/berichte, تحديثات, مسح/löschen,
    // أرقام/telefonnummern). Keys are post-normalization.
    'منبه': ['reminder', 'notifications'], 'wecker': ['reminder'],
    'شكل': ['appearance', 'theme'], 'aussehen': ['appearance'],
    'لغات': ['language'], 'sprachen': ['language'],
    'مصروفات': ['finance', 'payment'], 'ausgaben': ['finance'],
    'gebetszeit': ['prayer'], 'abgleich': ['sync'],
    'zeugnis': ['certificates'], 'مشرف': ['supervision'],
    'schulaufsicht': ['supervision', 'school'],
    'حمايه': ['security', 'password'], 'sicherheit': ['security'],
    'خطوط': ['font'], 'schriftart': ['font'],
    'رنين': ['sound'], 'klingelton': ['sound'],
    'مواعيد': ['calendar', 'schedule'], 'termine': ['calendar'],
    'تلاميذ': ['students'], 'schuler': ['students'],
    'واجبات': ['homework'], 'hausaufgaben': ['homework'],
    'تقارير': ['reports'], 'berichte': ['reports'],
    'تحديثات': ['update'], 'مسح': ['erase', 'delete'],
    'loschen': ['erase', 'delete'], 'ارقام': ['contacts', 'phone'],
    'telefonnummern': ['contacts', 'phone'],
    // R23R35: Arabic/German synonyms of the real keywords never
    // matched (جرس/glocke, خلفية/hintergrund, محفظة/geldbörse,
    // حوالة/überweisung, لقاءات, مجلدات/ordner, اقتباسات/zitate,
    // استضافة, رسالة/nachrichten, فيديوهات, vorlagen,
    // arbeitsblätter, drucken, stundenplan, ankunft, abfahrt).
    // Keys are post-normalization (ة->ه, ä->a, ö->o, ü->u).
    'جرس': ['bell', 'notifications'], 'glocke': ['bell'],
    'خلفيه': ['theme', 'appearance'], 'hintergrund': ['theme', 'appearance'],
    'محفظه': ['payment', 'finance'], 'geldborse': ['payment'],
    'حواله': ['transfer', 'payment'], 'uberweisung': ['transfer'],
    'لقاءات': ['meetings'], 'مجلدات': ['folder', 'archive'],
    'ordner': ['folder'], 'اقتباسات': ['quotes'],
    'zitate': ['quotes'], 'استضافه': ['cloud', 'domain'],
    'رساله': ['messages'], 'nachrichten': ['messages'],
    'vorlagen': ['templates'], 'فيديوهات': ['recordings'],
    'arbeitsblatter': ['worksheets'], 'drucken': ['طباعه'],
    'stundenplan': ['schedule'], 'ankunft': ['arrival'],
    'abfahrt': ['departure'],
  };
  const translitQueries = q.split(' ').flatMap((word) =>
    (TRANSLIT[word] || []).map((alt) => q.replace(word, alt)));
  // R23R23: a query carrying the Arabic definite article (النسخ)
  // never matched the bare keyword (نسخ) — the reverse direction
  // already worked by substring. Compare article-stripped variants
  // of both sides (word length guard keeps الله/الى intact-ish).
  const deArticle = (s: string) => s.split(' ')
    .map((w) => (w.startsWith('ال') && w.length >= 5 ? w.slice(2) : w)).join(' ');
  haystacks.push(deArticle(haystack), joined(deArticle(haystack)));
  // R23R24: article + transliteration never composed (الزوم length 4
  // hit the >=5 guard; الواي فاي de-articled to واي فاي but the
  // transliteration table was only consulted on the raw query), and
  // article + ة suffix (النسخة -> نسخه) never reached the bare نسخ.
  const deArticleShort = (s: string) => s.split(' ')
    .map((w) => (w.startsWith('ال') && w.length >= 4
      && !['الله', 'الذي', 'التي'].includes(w) ? w.slice(2) : w)).join(' ');
  const deSuffix = (s: string) => s.split(' ')
    .map((w) => (w.length >= 3 && w.endsWith('ه') ? w.slice(0, -1) : w)).join(' ');
  // R23R25: Arabic clitic prefixes (بالزوم/والزوم/للنسخ/بالنسخة/
  // للتيليجرام/للواي فاي/للإشعارات) never matched — strip
  // بال/وال/فال and the contracted لل, then compose with the
  // article/suffix/transliteration variants below.
  const deClitic = (s: string) => s.split(' ')
    .map((w) => (/^(?:بال|وال|فال|كال)/.test(w) && w.length >= 6 ? w.slice(3)
      : (w.startsWith('لل') && w.length >= 5 ? w.slice(2)
      // R23R26: single-letter clitics (وزوم/ونسخ/فزوم/بزوم/
      // وإشعارات) never matched — only بال/وال/فال/لل stripped.
      // Remainder >= 3 keeps ولد/ورد intact.
      : (/^[وفبلك]/.test(w) && w.length >= 4 ? w.slice(1) : w)))).join(' '); // R23R27 ل/ك clitics too
  const articleVariants = [deArticle(q), deArticleShort(q),
    deSuffix(deArticleShort(q)), deClitic(q),
    deSuffix(deClitic(q)), deArticleShort(deClitic(q))];
  const translitOf = (variant: string) => [
    ...variant.split(' ').flatMap((word) =>
      (TRANSLIT[word] || []).map((alt) => variant.replace(word, alt))),
    ...(TRANSLIT[joined(variant)] || []),
  ];
  // R23R30: English plurals/-ing (backups/syncing/pairing/themes)
  // never matched the singular keyword, and Arabic phrases
  // (حذف البيانات/البريد الإلكتروني/حجم الخط) demanded every word
  // verbatim. Stemmed + phrase-synonym variants join the set.
  const stem = (s2: string) => s2.split(' ').map((w) =>
    w.length > 5 && w.endsWith('ing') ? w.slice(0, -3)
      : (w.length > 4 && w.endsWith('es') ? w.slice(0, -2)
      : (w.length > 3 && w.endsWith('s') ? w.slice(0, -1) : w))).join(' ');
  const phraseSynonyms: Record<string, string[]> = {
    'حذف البيانات': ['erase', 'delete'],
    'البريد الالكتروني': ['email'],
    'حجم الخط': ['font'],
    // R23R31: multi-word synonyms demanded every word verbatim
    // (dark/light mode, text size, factory reset, clear cache,
    // check for updates, الوضع الليلي/الداكن, تكبير الخط,
    // استعادة النسخة).
    'dark mode': ['dark'], 'light mode': ['light'],
    'text size': ['font'], 'factory reset': ['reset', 'erase'],
    'clear cache': ['cleanup'], 'check for updates': ['update'],
    'الوضع الليلي': ['dark'], 'الوضع الداكن': ['dark'],
    'تكبير الخط': ['font'], 'استعاده النسخه': ['restore'],
    // R23R33: ربط الاجهزة demanded both words verbatim.
    'ربط الاجهزه': ['sync', 'devices', 'pairing'],
  };
  const queries = [q, digraph(query), amp(q), joined(q), joined(digraph(query)), joined(amp(q)),
    stem(q), ...(phraseSynonyms[q] || []),
    deArticle(q), joined(deArticle(q)),
    ...articleVariants, ...articleVariants.map(joined),
    ...articleVariants.flatMap(translitOf),
    ...articleVariants.flatMap(translitOf).map(joined),
    ...translitQueries, ...translitQueries.map(joined),
    ...(TRANSLIT[joined(q)] || [])];
  return queries.some((variant) => variant
    && haystacks.some((h) => variant.split(' ').every((word) => h.includes(word))));
}
