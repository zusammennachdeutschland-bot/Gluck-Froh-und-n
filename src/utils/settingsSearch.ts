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
    'schrift': ['font', 'theme', 'appearance'], 'synchronisierung': ['sync'], // R23R38 font dead vs real theme keywords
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
    'schriftgrosse': ['font', 'theme', 'appearance'], 'schriftgroesse': ['font', 'theme', 'appearance'], // R23R38b font dead vs real theme keywords
    'aktualisierung': ['update'], 'aktualisierungen': ['update'],
    'ليلي': ['dark'], 'اهتزاز': ['vibration', 'notifications'], // R23R38 vibration dead vs real notif keywords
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
    'koppeln': ['pair', 'sync', 'devices'], // R23R38b pairing dead vs real sync keywords (pair)
    'zertifikate': ['certificates'],
    'urkunden': ['certificates'], 'aufsicht': ['supervision'],
    'besuche': ['visits', 'school'], // R23R38b school: real school keywords carry no visits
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
    'حمايه': ['security', 'password', 'erase'], 'sicherheit': ['security', 'erase'], // R23R38 security dead vs real danger keywords
    'خطوط': ['font', 'theme', 'appearance'], 'schriftart': ['font', 'theme', 'appearance'], // R23R39 font dead vs real theme keywords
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
    // R23R36: Arabic/German synonyms of the real keywords never
    // matched (هاتف/جوال/handy/telefon, أستاذ/مدرس/حساب/konto,
    // نطاق/بصمة, ساطع/hell, حكمة/حكم, تشخيص/diagnose/تكرار,
    // تصفير/zurücksetzen, غياب). Keys are post-normalization.
    'هاتف': ['phone', 'هواتف'], 'جوال': ['phone'],
    'handy': ['phone'], 'telefon': ['phone'],
    'استاذ': ['teacher', 'معلم'], 'مدرس': ['teacher', 'معلم'],
    'حساب': ['profile'], 'konto': ['profile'],
    'نطاق': ['domain'], 'بصمه': ['sha1'],
    'ساطع': ['light'], 'hell': ['light'],
    'حكمه': ['quotes'], 'حكم': ['quotes'],
    'تشخيص': ['health', 'repair'], 'diagnose': ['health'],
    'تكرار': ['duplicate'], 'تصفير': ['reset', 'erase'],
    'zurucksetzen': ['reset'], 'غياب': ['attendance', 'حضور'],
    // R23R37: Arabic/German synonyms of the real keywords never
    // matched (سطوع/إضاءة/helligkeit, صوتيات/lautstärke,
    // أجندة/محاضرات, مستندات/dokumente/وثائق, فيديو,
    // zahlungsmethoden, datenschutz). Keys post-normalization.
    'سطوع': ['light'], 'اضاءه': ['light'],
    'helligkeit': ['light'],
    'صوتيات': ['sound', 'recordings'], 'lautstarke': ['sound'], // R23R38 recordings section has no sound
    'اجنده': ['calendar'], 'محاضرات': ['meetings'],
    'مستندات': ['files'], 'dokumente': ['files'],
    'وثاءق': ['certificates', 'files'],
    'فيديو': ['recordings'],
    'zahlungsmethoden': ['payment'],
    'datenschutz': ['password', 'erase', 'delete'], // R23R38 password dead vs real danger keywords
    // R23R38: synonyms of the real SettingsView keywords never
    // matched (farbe/خط/font, vibration/ton, لقاء/جدول/termin,
    // مجلد/تنزيلات/dateien, aufnahmen, geld/bargeld, خصوصية/
    // privatsphäre, sicherungskopie, verbindung, besuch/زيارة,
    // nachricht/vorlage, benutzername, adressbuch,
    // versionsnummer/تحديث, أعطال/fehler, اقتباس/zitat, hosting).
    // Keys are post-normalization.
    'farbe': ['color'], 'خط': ['theme', 'appearance'],
    'font': ['theme', 'appearance'],
    'vibration': ['notifications'], 'ton': ['sound'],
    'لقاء': ['meetings'], 'جدول': ['calendar', 'schedule'],
    'termin': ['calendar'], 'مجلد': ['folder'],
    'تنزيلات': ['downloads'], 'dateien': ['files'],
    'aufnahmen': ['recordings'], 'geld': ['payment', 'finance'],
    'bargeld': ['cash', 'payment'],
    'خصوصيه': ['erase', 'delete', 'password'],
    'privatsphare': ['erase', 'delete'],
    'sicherungskopie': ['backup'],
    'verbindung': ['sync', 'devices'], 'besuch': ['school'],
    'زياره': ['school'], 'nachricht': ['messages'],
    'vorlage': ['templates'], 'benutzername': ['profile'],
    'adressbuch': ['contacts'], 'versionsnummer': ['version'],
    'تحديث': ['update'], 'اعطال': ['repair'],
    'fehler': ['repair'], 'اقتباس': ['quotes'],
    'zitat': ['quotes'], 'hosting': ['cloud', 'domain'],
    // R23R38b: synonyms of the real keywords never matched
    // (nachtmodus/وضع ليلي, herunterladen, wolke, besuche).
    'nachtmodus': ['dark'], 'herunterladen': ['downloads'],
    'wolke': ['cloud'],
    // R23R39: synonyms of the real keywords never matched
    // (schriftart font-dead vs theme, نغمة, bankkonto,
    // elternnachricht, aufzeichnung, datenbank, qr-code,
    // arbeitszeiten, anwesenheit, telefonbuch, app-version,
    // duplikate/مكررات, tägliche). Keys post-normalization.
    'نغمه': ['sound', 'notifications'],
    'bankkonto': ['bank'], 'elternnachricht': ['messages', 'parent'],
    'aufzeichnung': ['recordings'], 'datenbank': ['cloud', 'firebase'],
    'qrcode': ['qr'], 'arbeitszeiten': ['hours', 'schedule'],
    'anwesenheit': ['attendance', 'حضور'],
    'telefonbuch': ['contacts', 'phone'],
    'appversion': ['version'], 'duplikate': ['duplicate'],
    'مكررات': ['duplicate', 'مكرر'], 'tagliche': ['daily'],
    // R23R40: synonyms of the real keywords never matched
    // (klingeltoene, überweisungsträger, elternbriefe,
    // videoaufzeichnung, cloudspeicher, arbeitszeit,
    // anwesenheitsliste, telefonnummer, versionsinfo,
    // werkseinstellungen, tagesmotivation).
    'klingeltoene': ['sound', 'notifications'],
    'uberweisungstrager': ['transfer', 'bank'],
    'elternbriefe': ['messages', 'parent'],
    'videoaufzeichnung': ['recordings'],
    'cloudspeicher': ['cloud', 'firebase'],
    'arbeitszeit': ['hours', 'schedule'],
    'anwesenheitsliste': ['attendance', 'حضور'],
    'telefonnummer': ['contacts', 'phone'],
    'versionsinfo': ['version', 'about'],
    'werkseinstellungen': ['reset', 'erase'],
    'tagesmotivation': ['daily', 'motivation'],
    // R23R41: synonyms of the real keywords never matched
    // (benachrichtigungstoene, bankverbindung,
    // nachrichtenvorlagen, besprechungsaufzeichnung,
    // onlinespeicher, lehrerprofil, anwesenheitskontrolle,
    // kontaktliste, softwareupdate, datenbereinigung,
    // motivationssprueche).
    'benachrichtigungstoene': ['sound', 'notifications'],
    'weckton': ['alarm', 'sound'],
    'bankverbindung': ['bank', 'transfer'],
    'nachrichtenvorlagen': ['messages', 'templates'],
    'elternnachrichten': ['messages', 'parent'],
    'besprechungsaufzeichnung': ['recordings', 'meetings'],
    'kalenderabgleich': ['calendar', 'sync'],
    'onlinespeicher': ['cloud', 'online'],
    'cloudbackup': ['cloud', 'firebase'],
    'lehrerprofil': ['profile', 'teacher'],
    'waehrungseinstellung': ['currency'],
    'anwesenheitskontrolle': ['attendance', 'حضور'],
    'kontaktliste': ['contacts'],
    'rufnummern': ['contacts', 'phone'],
    'softwareupdate': ['update', 'version'],
    'datenbereinigung': ['cleanup', 'repair'],
    'fehlerbehebung': ['repair', 'maintenance'],
    'zuruecksetzen': ['reset', 'erase'],
    'dankbarkeitstagebuch': ['gratitude', 'daily'],
    // R23R42: synonyms of the real keywords never matched
    // (alarmtoene/weckruf, zahlungsdaten, besprechungen/
    // meetingaufzeichnung, geraete koppeln, lehrerkonto,
    // schulverwaltung, telefonliste, appinfo, farbschema,
    // spracheinstellung, passwortschutz).
    'alarmtoene': ['alarm', 'sound'],
    'weckruf': ['alarm', 'reminder'],
    'zahlungsdaten': ['payment', 'bank'],
    'besprechungen': ['meetings'],
    'meetingaufzeichnung': ['recordings', 'meetings'],
    'lehrerkonto': ['profile', 'teacher'],
    'schulverwaltung': ['school', 'hod'],
    'telefonliste': ['contacts', 'phone'],
    'appinfo': ['about', 'version'],
    'farbschema': ['theme', 'color'],
    'spracheinstellung': ['language'],
    'passwortschutz': ['erase', 'delete'],
    // R23R43: synonyms of the real keywords never matched
    // (weckzeit, zahlungsmethode, elternbrief,
    // homeworkspeicher, geraetekopplung, lehrerdaten,
    // elterntelefonnummern, appversioninfo, datenpruefung,
    // datenvernichtung, morgensprueche, app-sprache,
    // app-sperre).
    'weckzeit': ['alarm', 'reminder'],
    'zahlungsmethode': ['payment'],
    'elternbrief': ['messages', 'parent'],
    'homeworkspeicher': ['cloud', 'homework'],
    'geraetekopplung': ['sync', 'devices', 'pair'],
    'lehrerdaten': ['profile', 'teacher'],
    'elterntelefonnummern': ['contacts', 'phone'],
    'appversioninfo': ['version', 'about'],
    'datenpruefung': ['health', 'repair'],
    'datenvernichtung': ['erase', 'delete'],
    'morgensprueche': ['daily', 'quotes'],
    'appsprache': ['language'],
    'appsperre': ['erase', 'delete'],
    // R23R44: synonyms of the real keywords never matched
    // (kontodaten, hausaufgabenserver, firebasekonto,
    // geraeteabgleich, handykopplung, elternkontakte,
    // werksreset, tageszitat, farbthema, bildschirmsperre).
    'kontodaten': ['payment', 'bank'],
    'hausaufgabenserver': ['cloud', 'homework'],
    'firebasekonto': ['cloud', 'firebase'],
    'geraeteabgleich': ['sync', 'devices'],
    'handykopplung': ['sync', 'pair'],
    'elternkontakte': ['contacts', 'phone'],
    'werksreset': ['erase', 'reset'],
    'tageszitat': ['daily', 'quotes'],
    'farbthema': ['theme', 'color'],
    'bildschirmsperre': ['erase', 'delete'],
    // R23R45: synonyms of the real keywords never matched
    // (bankdaten, geraetesynchronisierung, elternrufnummern,
    // buildnummer, benachrichtigungston).
    'bankdaten': ['payment', 'bank'],
    'geraetesynchronisierung': ['sync', 'devices'],
    'elternrufnummern': ['contacts', 'phone'],
    'buildnummer': ['version', 'about'],
    'benachrichtigungston': ['sound', 'notifications'],
    // R23R46: synonyms of the real keywords never matched
    // (zahlungsinformationen, überweisungsdaten,
    // datensynchronisierung, geräteabgleichung,
    // programmversion, datenlöschung, kontoentfernung,
    // motivationssprüche, tagesmotto,
    // benachrichtigungseinstellungen, alarmton).
    'zahlungsinformationen': ['payment', 'bank'],
    'uberweisungsdaten': ['payment', 'bank'],
    'ueberweisungsdaten': ['payment', 'bank'],
    'datensynchronisierung': ['sync', 'devices'],
    'gerateabgleichung': ['sync', 'devices'],
    'geraeteabgleichung': ['sync', 'devices'],
    'programmversion': ['version', 'about'],
    'datenloschung': ['erase', 'delete'],
    'datenloeschung': ['erase', 'delete'],
    'kontoentfernung': ['erase', 'delete'],
    'motivationsspruche': ['daily', 'quotes'],
    'motivationssprueche': ['daily', 'quotes'],
    'tagesmotto': ['daily', 'quotes'],
    'benachrichtigungseinstellungen': ['notifications'],
    'alarmton': ['alarm', 'sound'],
    // R23R48: aufzeichnungen/erinnerungen/abteilungsleitung
    // never matched the recordings/reminder/school keywords.
    'aufzeichnungen': ['recordings'],
    'erinnerungen': ['reminder', 'notifications'],
    'abteilungsleitung': ['school', 'hod'],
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
    'حجم الخط': ['theme', 'appearance', 'font'], // R23R44 font absent from theme keywords
    // R23R31: multi-word synonyms demanded every word verbatim
    // (dark/light mode, text size, factory reset, clear cache,
    // check for updates, الوضع الليلي/الداكن, تكبير الخط,
    // استعادة النسخة).
    'dark mode': ['dark'], 'light mode': ['light'],
    'text size': ['font'], 'factory reset': ['reset', 'erase'],
    'clear cache': ['cleanup'], 'check for updates': ['update'],
    'الوضع الليلي': ['dark'], 'الوضع الداكن': ['dark'],
    'تكبير الخط': ['font', 'theme', 'appearance'], 'استعاده النسخه': ['restore'], // R23R38b font dead vs theme
    // R23R38b: وضع ليلي (no article) and daten löschen demanded
    // every word verbatim.
    'وضع ليلي': ['dark'], 'daten loschen': ['erase', 'delete'],
    // R23R39: الوضع الفاتح/نوع الخط/تحويل بنكي/حساب بنكي/
    // قاعدة بيانات/دفتر الهاتف/إعادة ضبط/tägliche motivation
    // demanded every word verbatim.
    'الوضع الفاتح': ['light'], 'نوع الخط': ['theme', 'appearance'],
    'تحويل بنكي': ['transfer', 'bank'],
    'حساب بنكي': ['bank'], 'قاعده بيانات': ['cloud', 'firebase'],
    'دفتر الهاتف': ['contacts', 'phone'],
    'اعاده ضبط': ['reset'], 'tagliche motivation': ['daily', 'motivation'],
    // R23R40: الوضع النهاري/heller modus/حجم الخطوط/أصوات
    // التنبيه/حسابات بنكية/تخزين سحابي/geräte koppeln/كشف
    // الحضور/معلومات الإصدار/duplikate entfernen/حذف
    // المكررات/إعدادات المصنع demanded every word verbatim.
    'الوضع النهاري': ['light'], 'heller modus': ['light'],
    'حجم الخطوط': ['theme', 'appearance'],
    'اصوات التنبيه': ['sound', 'notifications'],
    'حسابات بنكيه': ['bank'],
    'تخزين سحابي': ['cloud', 'firebase'],
    'gerate koppeln': ['sync', 'devices', 'pair'],
    'كشف الحضور': ['attendance', 'حضور'],
    'معلومات الاصدار': ['version', 'about'],
    'duplikate entfernen': ['duplicate'],
    'حذف المكررات': ['duplicate'],
    'اعدادات المصنع': ['reset', 'erase'],
    // R23R41: نغمات التنبيه/بيانات الدفع/طرق الدفع/رسائل
    // جاهزة/نسخ احتياطي سحابي/geraete verbinden/pairing code/
    // متابعة الحضور/قائمة جهات الاتصال/رقم الإصدار/تحديث
    // البرنامج/تنظيف البيانات/إصلاح الأخطاء/alle daten
    // loeschen/حذف كل البيانات/عبارات تحفيزية demanded every
    // word verbatim.
    'نغمات التنبيه': ['sound', 'notifications'],
    'بيانات الدفع': ['payment', 'bank'],
    'طرق الدفع': ['payment'],
    'رساءل جاهزه': ['messages', 'templates'],
    'نسخ احتياطي سحابي': ['cloud', 'firebase'],
    'pairing code': ['pair', 'pin'],
    'متابعه الحضور': ['attendance', 'حضور'],
    'قاءمه جهات الاتصال': ['contacts'],
    'رقم الاصدار': ['version'],
    'تحديث البرنامج': ['update', 'version'],
    'تنظيف البيانات': ['cleanup'],
    'اصلاح الاخطاء': ['repair'],
    'حذف كل البيانات': ['erase', 'delete'],
    'عبارات تحفيزيه': ['motivation', 'quotes'],
    // R23R42: حساب الدفع/رسالة ولي الأمر/nachricht an eltern/
    // تسجيل الحصص/تخزين الواجبات/geraete koppeln/بيانات
    // المعلم/سجل الحضور/أرقام أولياء الأمور/معلومات التطبيق/
    // fehler beheben/فحص البيانات/daten loeschen/مسح كل
    // شيء/taegliche sprueche/ألوان التطبيق/لغة التطبيق/نسخة
    // احتياطية/قفل التطبيق demanded every word verbatim.
    'حساب الدفع': ['payment', 'bank'],
    'رساله ولي الامر': ['messages', 'parent'],
    'nachricht an eltern': ['messages', 'parent'],
    'تسجيل الحصص': ['recordings'],
    'تخزين الواجبات': ['cloud', 'homework'],
    'geraete koppeln': ['sync', 'devices', 'pair'],
    'بيانات المعلم': ['profile', 'teacher'],
    'سجل الحضور': ['attendance', 'حضور'],
    'ارقام اولياء الامور': ['contacts', 'phone'],
    'معلومات التطبيق': ['about', 'version'],
    'fehler beheben': ['repair'],
    'فحص البيانات': ['health', 'repair'],
    'daten loeschen': ['erase', 'delete'],
    'مسح كل شيء': ['erase', 'delete'],
    'taegliche sprueche': ['daily', 'quotes'],
    'الوان التطبيق': ['theme', 'color'],
    'لغه التطبيق': ['language'],
    'نسخه احتياطيه': ['backup', 'restore'],
    'قفل التطبيق': ['erase', 'delete'],
    // R23R43: وقت المنبه/وسيلة الدفع/خطاب ولي الأمر/ربط
    // جهاز/إصدار البرنامج/سلامة البيانات/حذف نهائي/عبارات
    // صباحية/مظهر التطبيق/حفظ نسخة/حماية بكلمة سر demanded
    // every word verbatim.
    'وقت المنبه': ['alarm', 'reminder'],
    'وسيله الدفع': ['payment'],
    'خطاب ولي الامر': ['messages', 'parent'],
    'ربط جهاز': ['sync', 'devices', 'pair'],
    'اصدار البرنامج': ['version', 'about'],
    'سلامه البيانات': ['health', 'repair'],
    'حذف نهاءي': ['erase', 'delete'],
    'عبارات صباحيه': ['daily', 'quotes'],
    'مظهر التطبيق': ['theme', 'appearance'],
    'حفظ نسخه': ['backup', 'restore'],
    'حمايه بكلمه سر': ['erase', 'delete'],
    // R23R44: بيانات التحويل/رقم المحفظة/رسالة للأهل/قوالب
    // الرسائل الجاهزة/خادم الواجبات/حساب فايربيس/مزامنة
    // الهاتف/ربط الهاتف/دفتر الهواتف/أرقام الأهالي/معلومات
    // البرنامج/مسح كل البيانات/إعادة ضبط المصنع/كلمات
    // تحفيزية/ألوان البرنامج/حجم الخط/نسخة احتياطية جديدة/
    // قفل البرنامج/حماية البرنامج demanded every word verbatim.
    'بيانات التحويل': ['payment', 'bank'],
    'رقم المحفظه': ['payment'],
    'رساله للاهل': ['messages', 'parent'],
    'قوالب الرساءل الجاهزه': ['messages', 'templates'],
    'خادم الواجبات': ['cloud', 'homework'],
    'حساب فايربيس': ['cloud', 'firebase'],
    'مزامنه الهاتف': ['sync', 'devices'],
    'ربط الهاتف': ['sync', 'pair'],
    'دفتر الهواتف': ['contacts', 'phone'],
    'ارقام الاهالي': ['contacts', 'phone'],
    'معلومات البرنامج': ['about', 'version'],
    'مسح كل البيانات': ['erase', 'delete'],
    'اعاده ضبط المصنع': ['erase', 'reset'],
    'كلمات تحفيزيه': ['daily', 'quotes'],
    'الوان البرنامج': ['theme', 'color'],
    'نسخه احتياطيه جديده': ['backup', 'restore'],
    'قفل البرنامج': ['erase', 'delete'],
    'حمايه البرنامج': ['erase', 'delete'],
    // R23R45: بيانات الدفع البنكي/حساب انستاباي/رسائل
    // الأهالي/سيرفر الواجبات/حذف الحساب/konto loeschen/
    // spruch des tages/الوضع المظلم/sicherung
    // wiederherstellen demanded every word verbatim.
    'بيانات الدفع البنكي': ['payment', 'bank'],
    'حساب انستاباي': ['payment'],
    'رساءل الاهالي': ['messages', 'parent'],
    'سيرفر الواجبات': ['cloud', 'homework'],
    'حذف الحساب': ['erase', 'delete'],
    'konto loeschen': ['erase', 'delete'],
    'spruch des tages': ['daily', 'quotes'],
    'الوضع المظلم': ['dark'],
    'sicherung wiederherstellen': ['backup', 'restore'],
    // R23R46: بيانات المحفظة الإلكترونية/رقم فودافون كاش/
    // قوالب رسائل الأهالي/رفع الواجبات أونلاين/مزامنة
    // الهاتف والكمبيوتر/أرقام هواتف الأهالي/telefonnummern
    // der eltern/عن البرنامج/حذف كل شيء/مسح الحساب نهائيا/
    // alle daten löschen/عبارات تحفيزية يومية/täglicher
    // spruch/ألوان الثيم/تغيير لغة البرنامج/نسخة من
    // البيانات/daten wiederherstellen/إعدادات الإشعارات/
    // تنبيهات الحصص demanded every word verbatim.
    'بيانات المحفظه الالكترونيه': ['payment'],
    'رقم فودافون كاش': ['payment', 'vodafone'],
    'قوالب رساءل الاهالي': ['messages', 'templates'],
    'رفع الواجبات اونلاين': ['cloud', 'homework'],
    'مزامنه الهاتف والكمبيوتر': ['sync', 'devices'],
    'ارقام هواتف الاهالي': ['contacts', 'phone'],
    'telefonnummern der eltern': ['contacts', 'phone'],
    'عن البرنامج': ['about'],
    'حذف كل شيء': ['erase', 'delete'],
    'مسح الحساب نهاءيا': ['erase', 'delete'],
    'alle daten loschen': ['erase', 'delete'],
    'alle daten loeschen': ['erase', 'delete'],
    'عبارات تحفيزيه يوميه': ['daily', 'quotes'],
    'taglicher spruch': ['daily', 'quotes'],
    'taeglicher spruch': ['daily', 'quotes'],
    'الوان الثيم': ['theme', 'color'],
    'تغيير لغه البرنامج': ['language'],
    'نسخه من البيانات': ['backup'],
    'daten wiederherstellen': ['backup', 'restore'],
    'اعدادات الاشعارات': ['notifications'],
    'تنبيهات الحصص': ['notifications', 'reminder'],
    // R23R47: بيانات الحساب البنكي/رقم الحساب/رسائل جاهزة
    // للأهالي/hausaufgaben hochladen/واجبات على الإنترنت/
    // geräte verbinden/ربط الهاتف بالكمبيوتر/جهات اتصال
    // الأهالي demanded every word verbatim.
    'بيانات الحساب البنكي': ['payment', 'bank'],
    'رقم الحساب': ['payment', 'bank'],
    'رساءل جاهزه للاهالي': ['messages', 'templates'],
    'hausaufgaben hochladen': ['cloud', 'homework'],
    'واجبات علي الانترنت': ['cloud', 'homework'],
    'gerate verbinden': ['sync', 'devices', 'pair'],
    'geraete verbinden': ['sync', 'devices', 'pair'],
    'ربط الهاتف بالكمبيوتر': ['sync', 'devices', 'pair'],
    'جهات اتصال الاهالي': ['contacts', 'phone'],
    // R23R48: الهاتف والكمبيوتر/handy verbinden/qr code
    // scannen/sicherung erstellen/شهادات الطلاب/أوراق عمل/
    // kalender termine/تسجيلات الحصص/الواجب الإلكتروني/رفع
    // الواجبات/تغيير اللغة/لون التطبيق/sprache ändern/تذكير
    // الحصص/tägliche zitate/ساعات الدوام/إشراف القسم/دمج
    // جهات الاتصال/app aktualisieren/daten prüfen/حذف
    // المكرر/duplikate löschen demanded every word verbatim.
    'الهاتف والكمبيوتر': ['sync', 'devices'],
    'handy verbinden': ['sync', 'pair'],
    'qr code scannen': ['qr', 'pair'],
    'sicherung erstellen': ['backup'],
    'شهادات الطلاب': ['certificates'],
    'اوراق عمل': ['worksheets'],
    'kalender termine': ['calendar', 'meetings'],
    'تسجيلات الحصص': ['recordings'],
    'الواجب الالكتروني': ['cloud', 'homework'],
    'رفع الواجبات': ['cloud', 'homework'],
    'تغيير اللغه': ['language'],
    'لون التطبيق': ['theme', 'color'],
    'sprache andern': ['language'],
    'تذكير الحصص': ['reminder'],
    'tagliche zitate': ['daily', 'quotes'],
    'ساعات الدوام': ['hours', 'schedule'],
    'اشراف القسم': ['school', 'hod'],
    'دمج جهات الاتصال': ['contacts'],
    'app aktualisieren': ['update'],
    'daten prufen': ['health', 'repair'],
    'حذف المكرر': ['duplicate'],
    'duplikate loschen': ['duplicate'],
    // R23R49: ربط الجهازين/عمل نسخة/backup erstellen/تنزيل
    // الشهادات/بيانات انستاباي/رسائل الأهالي الجاهزة/رفع
    // الواجب/الوضع الأسود/spruch für heute/بياناتي الشخصية/
    // جدول الحصص المدرسي/kontakte zusammenführen/app version
    // anzeigen/إصلاح البيانات/حذف كل حاجة/alles löschen
    // demanded every word verbatim.
    'ربط الجهازين': ['sync', 'devices', 'pair'],
    'عمل نسخه': ['backup'],
    'backup erstellen': ['backup'],
    'تنزيل الشهادات': ['certificates', 'downloads'],
    'zertifikate herunterladen': ['certificates', 'downloads'],
    'بيانات انستاباي': ['payment', 'instapay'],
    'رساءل الاهالي الجاهزه': ['messages', 'templates'],
    'رفع الواجب': ['cloud', 'homework'],
    'homework hochladen': ['cloud', 'homework'],
    'الوضع الاسود': ['dark'],
    'schwarzer modus': ['dark'],
    'spruch fur heute': ['daily', 'quotes'],
    'بياناتي الشخصيه': ['profile'],
    'meine daten': ['profile'],
    'جدول الحصص المدرسي': ['school', 'schedule'],
    'schulstundenplan': ['school', 'schedule'],
    'kontakte zusammenfuhren': ['contacts', 'unify'],
    'app version anzeigen': ['version', 'about'],
    'اصلاح البيانات': ['repair', 'health'],
    'daten reparieren': ['repair', 'health'],
    'حذف كل حاجه': ['erase', 'delete'],
    'alles loschen': ['erase', 'delete'],
    // R23R50: night mode/مسح الكاش/cache leeren/ربط الواتساب/
    // whatsapp verbinden/farbe ändern/font size/handy
    // synchronisieren/banküberweisung/dateien herunterladen/
    // eltern nummern/stundenzeiten/تغيير الاسم/name ändern/
    // حساب جوجل/google konto demanded every word verbatim.
    'night mode': ['dark'],
    'مسح الكاش': ['cleanup'],
    'cache leeren': ['cleanup'],
    'ربط الواتساب': ['whatsapp'],
    'whatsapp verbinden': ['whatsapp'],
    'farbe andern': ['color'],
    'font size': ['theme'],
    'handy synchronisieren': ['sync', 'devices'],
    'bankuberweisung': ['bank', 'transfer'],
    'dateien herunterladen': ['files', 'downloads'],
    'eltern nummern': ['contacts', 'phone'],
    'stundenzeiten': ['school', 'schedule'],
    'تغيير الاسم': ['name'],
    'name andern': ['name'],
    'حساب جوجل': ['google'],
    'google konto': ['google'],
    // R23R51: تنظيف الكاش/cache löschen/واتساب ويب/
    // nachrichten senden/تنزيل الملفات/profil ändern/تعديل
    // الملف الشخصي/google anmelden/تسجيل دخول جوجل demanded
    // every word verbatim.
    'تنظيف الكاش': ['cleanup'],
    'cache loschen': ['cleanup'],
    'واتساب ويب': ['whatsapp'],
    'nachrichten senden': ['messages'],
    'تنزيل الملفات': ['files', 'downloads'],
    'profil andern': ['profile'],
    'تعديل الملف الشخصي': ['profile'],
    'google anmelden': ['google'],
    'تسجيل دخول جوجل': ['google'],
    // R23R52: عمل نسخة احتياطية/مسح كل حاجة/تغيير الثيم/
    // إرسال رسالة واتساب/ربط جوجل/تعديل الاسم/تحويل
    // الأموال/daten sichern/passwort ändern/sprache
    // wechseln/wecker stellen/دمج المكررات demanded every
    // word verbatim.
    'عمل نسخه احتياطيه': ['backup'],
    'مسح كل حاجه': ['erase', 'delete'],
    'تغيير الثيم': ['theme'],
    'ارسال رساله واتساب': ['messages'],
    'ربط جوجل': ['google'],
    'تعديل الاسم': ['name'],
    'تحويل الاموال': ['transfer'],
    'daten sichern': ['backup'],
    'passwort andern': ['erase', 'delete'],
    'sprache wechseln': ['language'],
    'wecker stellen': ['alarm', 'reminder'],
    'دمج المكررات': ['duplicate'],
    // R23R53: ضبط المنبه/رقم الواتساب/konto löschen/dark
    // mode aktivieren/daten exportieren/تغيير العملة/wecker
    // einstellen/تغيير رقم الواتساب/hellmodus aktivieren/
    // daten importieren/عملة التطبيق/konto endgültig
    // löschen/تنبيه الحصص/رسائل الواتساب الجاهزة demanded
    // every word verbatim.
    'ضبط المنبه': ['alarm', 'reminder'],
    'رقم الواتساب': ['whatsapp'],
    'konto loschen': ['erase', 'delete'],
    'dark mode aktivieren': ['dark'],
    'daten exportieren': ['export'],
    'تغيير العمله': ['currency'],
    'wecker einstellen': ['alarm', 'reminder'],
    'تغيير رقم الواتساب': ['whatsapp'],
    'hellmodus aktivieren': ['light'],
    'daten importieren': ['import'],
    'عمله التطبيق': ['currency'],
    'konto endgultig loschen': ['erase', 'delete'],
    'تنبيه الحصص': ['reminder'],
    'رساءل الواتساب الجاهزه': ['messages', 'templates'],
    // R23R54: إيقاف المنبه/alarmton ändern/رسالة جاهزة/
    // whatsapp nummer ändern/تغيير اللون/lehrername ändern/
    // تذكير بالحصة/stundenerinnerung/klingelton ändern/
    // قالب رسالة/nachrichtenvorlage/akzentfarbe ändern/
    // sicherung löschen/arbeitszeit ändern demanded every
    // word verbatim.
    'ايقاف المنبه': ['alarm', 'reminder'],
    'alarmton andern': ['alarm', 'sound'],
    'رساله جاهزه': ['messages', 'templates'],
    'whatsapp nummer andern': ['whatsapp'],
    'تغيير اللون': ['color', 'theme'],
    'lehrername andern': ['name', 'teacher'],
    'تذكير بالحصه': ['reminder'],
    'stundenerinnerung': ['reminder'],
    'klingelton andern': ['sound', 'bell'],
    'قالب رساله': ['templates', 'messages'],
    'nachrichtenvorlage': ['messages', 'templates'],
    'akzentfarbe andern': ['accent', 'color'],
    'sicherung loschen': ['backup', 'delete'],
    'arbeitszeit andern': ['hours', 'schedule'],
    // R23R55: تشغيل/إلغاء المنبه/wecker einschalten/
    // deaktivieren/تنبيه الحصة/unterrichtserinnerung/
    // nachrichtenvorlagen ändern/لون التمييز/إرسال واتساب/
    // تفعيل التنبيهات/benachrichtigungen aktivieren/قوالب
    // جاهزة/elternnachrichten vorlagen/رسالة للأهالي/app
    // farben ändern/lehrerdaten ändern/موعد الحصة/حضور
    // الطلاب demanded every word verbatim.
    'تشغيل المنبه': ['alarm', 'reminder'],
    'wecker einschalten': ['alarm', 'reminder'],
    'تنبيه الحصه': ['reminder'],
    'unterrichtserinnerung': ['reminder'],
    'nachrichtenvorlagen andern': ['messages', 'templates'],
    'لون التمييز': ['accent', 'color'],
    'ارسال واتساب': ['whatsapp', 'messages'],
    'الغاء المنبه': ['alarm', 'reminder'],
    'wecker deaktivieren': ['alarm', 'reminder'],
    'تفعيل التنبيهات': ['notifications'],
    'benachrichtigungen aktivieren': ['notifications'],
    'قوالب جاهزه': ['templates', 'messages'],
    'elternnachrichten vorlagen': ['messages', 'templates'],
    'رساله للاهالي': ['messages', 'parent'],
    'app farben andern': ['color', 'theme'],
    'lehrerdaten andern': ['profile', 'teacher'],
    'موعد الحصه': ['reminder'],
    'حضور الطلاب': ['school','arrival','attendance'], // R23R69 attendance dead vs real school keywords
    // R23R56: إيقاف التنبيهات/notifications deaktivieren/
    // تغيير صوت المنبه/alarmton einstellen/قوالب رسائل
    // جاهزة/nachrichtenvorlagen bearbeiten/تغيير لون
    // التطبيق/app hintergrund ändern/تعديل بيانات المعلم/
    // lehrerprofil bearbeiten/مواعيد الحصص/stundenzeiten
    // ändern/غياب الطلاب/schüleranwesenheit verbatim.
    'ايقاف التنبيهات': ['notifications'],
    'notifications deaktivieren': ['notifications'],
    'تغيير صوت المنبه': ['sound', 'alarm'],
    'alarmton einstellen': ['alarm', 'sound'],
    'قوالب رساءل جاهزه': ['templates', 'messages'],
    'nachrichtenvorlagen bearbeiten': ['messages', 'templates'],
    'تغيير لون التطبيق': ['color', 'theme'],
    'app hintergrund andern': ['theme', 'appearance', 'color'],
    'تعديل بيانات المعلم': ['profile', 'teacher'],
    'lehrerprofil bearbeiten': ['profile', 'teacher'],
    'مواعيد الحصص': ['reminder'],
    'stundenzeiten andern': ['schedule', 'hours'],
    'غياب الطلاب': ['attendance'],
    'schuleranwesenheit': ['attendance'],
    // R23R57: كتم الإشعارات/benachrichtigungen
    // stummschalten/رسالة جاهزة لأولياء الأمور/
    // elternnachricht vorlage/nachtmodus aktivieren/رقم
    // التليفون/telefonnummer ändern/استعادة نسخة قديمة/
    // إرسال واجب للأهل/تذكير بالحصص/stunden erinnerung/
    // العملة المستخدمة verbatim.
    'كتم الاشعارات': ['notifications'],
    'benachrichtigungen stummschalten': ['notifications'],
    'رساله جاهزه لاولياء الامور': ['templates', 'messages', 'parent'],
    'elternnachricht vorlage': ['messages', 'templates', 'parent'],
    'nachtmodus aktivieren': ['dark', 'theme'],
    'رقم التليفون': ['profile', 'teacher'],
    'telefonnummer andern': ['profile', 'teacher'],
    'استعاده نسخه قديمه': ['restore', 'backup'],
    'ارسال واجب للاهل': ['homework', 'parent', 'messages'],
    'تذكير بالحصص': ['reminder'],
    'stunden erinnerung': ['reminder'],
    'العمله المستخدمه': ['currency'],
    // R23R58: إيقاف/تشغيل الإشعارات/währung ändern/كتم
    // صوت الإشعارات/تفعيل/إلغاء الوضع الليلي/إرسال رسالة
    // للأهل/قالب رسالة للأهل/تغيير العملة المستخدمة/
    // تفعيل/إيقاف التذكير/تغيير لون الثيم/تنزيل نسخة
    // احتياطية/رقم هاتف المعلم/واتساب للأهالي verbatim.
    'ايقاف الاشعارات': ['notifications'],
    'تشغيل الاشعارات': ['notifications'],
    'wahrung andern': ['currency'],
    'كتم صوت الاشعارات': ['notifications'],
    'تفعيل الوضع الليلي': ['dark', 'theme'],
    'الغاء الوضع الليلي': ['dark', 'theme'],
    'ارسال رساله للاهل': ['messages', 'parent'],
    'قالب رساله للاهل': ['templates', 'messages', 'parent'],
    'تغيير العمله المستخدمه': ['currency'],
    'تفعيل التذكير': ['reminder'],
    'ايقاف التذكير': ['reminder'],
    'تغيير لون الثيم': ['color', 'theme'],
    'تنزيل نسخه احتياطيه': ['backup', 'downloads'],
    'رقم هاتف المعلم': ['profile', 'teacher'],
    'واتساب للاهالي': ['whatsapp', 'parent'],
    // R23R59: إلغاء/تعطيل/تفعيل الإشعارات/تشغيل الوضع
    // الليلي/لغة البرنامج/قالب رسالة لأولياء الأمور/
    // عملة البرنامج/تغيير اسم المعلم/بريد المعلم/منبه
    // الحصص/لون البرنامج/مظهر البرنامج verbatim.
    'الغاء الاشعارات': ['notifications'],
    'تعطيل الاشعارات': ['notifications'],
    'تفعيل الاشعارات': ['notifications'],
    'تشغيل صوت الاشعارات': ['notifications','sound'],
    'ايقاف صوت الاشعارات': ['notifications','sound'],
    'تشغيل الوضع الليلي': ['dark','theme'],
    'ايقاف الوضع الليلي': ['dark','theme'],
    'تفعيل الوضع الداكن': ['dark','theme'],
    'لغه البرنامج': ['language'],
    'قالب رساله لاولياء الامور': ['templates','messages','parent'],
    'ارسال واتساب للاهل': ['whatsapp','parent','messages'],
    'عمله البرنامج': ['currency'],
    'تغيير اسم المعلم': ['profile','teacher'],
    'بريد المعلم': ['profile','teacher','email'],
    'تغيير صوت التنبيه': ['sound','alarm'],
    'منبه الحصص': ['alarm','reminder'],
    'لون البرنامج': ['color','theme'],
    'تغيير لون البرنامج': ['color','theme'],
    'مظهر البرنامج': ['theme','appearance'],
    // R23R60: تشغيل التنبيهات/قالب الواجب/رسالة الغياب/
    // رقم الهاتف/تغيير الرقم/إعادة تعيين البرنامج
    // verbatim.
    'تشغيل التنبيهات': ['notifications'],
    'قالب الواجب': ['templates','homework'],
    'رساله الغياب': ['messages','attendance'],
    'رقم الهاتف': ['phone'],
    'تغيير الرقم': ['phone'],
    'اعاده تعيين البرنامج': ['reset','delete'],
    // R23R61: قالب الغياب/رسالة الواجب/قالب الحضور/حفظ
    // رقم/حذف البرنامج/رقم انستاباي/ربط الجهاز/رابط
    // زووم never matched the real keyword strings.
    'قالب الغياب': ['templates','attendance'],
    'رساله الواجب': ['messages','homework'],
    'قالب الحضور': ['templates','attendance'],
    'حفظ رقم': ['phone','contacts'],
    'حذف البرنامج': ['delete','erase'],
    'رقم انستاباي': ['instapay'],
    'ربط الجهاز': ['sync','pair'],
    'رابط زووم': ['zoom'],
    // R23R62: قالب ولي الأمر/حفظ جهة اتصال/مسح البرنامج/
    // رقم فودافون/ربط الموبايل/مزامنة الجهاز/تذكير الحصة/
    // نسخة البرنامج never matched the real keyword strings.
    'قالب ولي الامر': ['templates','parent'],
    'حفظ جهه اتصال': ['contacts','phone'],
    'مسح البرنامج': ['erase','delete'],
    'رقم فودافون': ['vodafone','payment'],
    'ربط الموبايل': ['sync','pair'],
    'مزامنه الجهاز': ['sync','devices'],
    'تذكير الحصه': ['reminder'],
    'نسخه البرنامج': ['version','about'],
    // R23R63: منبه الحصة/معالج الإعداد/صحة البيانات/قالب
    // الحضور والغياب/إرسال الواجب/حفظ رقم الأم/مزامنة
    // الموبايل/حول البرنامج never matched.
    'منبه الحصه': ['alarm','reminder'],
    'معالج الاعداد': ['wizard'],
    'صحه البيانات': ['health','data'],
    'قالب الحضور والغياب': ['templates','attendance'],
    'ارسال الواجب': ['messages','homework'],
    'حفظ رقم الام': ['contacts','phone'],
    'مزامنه الموبايل': ['sync','devices'],
    'حول البرنامج': ['about'],
    // R23R64: إعدادات/معالج البداية/رقم ولي الأمر/رقم
    // الأم/إرسال رسالة/رسائل/واتساب الأهل/منبهات الحصص/
    // تنظيف البرنامج/إرسال للأهل/حفظ الأرقام never matched.
    'اعدادات البدايه': ['wizard'],
    'معالج البدايه': ['wizard'],
    'رقم ولي الامر': ['contacts','phone'],
    'رقم الام': ['contacts','phone'],
    'ارسال رساله': ['messages','whatsapp'],
    'رساءل الاهل': ['messages','parent'],
    'واتساب الاهل': ['whatsapp','parent'],
    'منبهات الحصص': ['alarm','reminder'],
    'تنظيف البرنامج': ['cleanup','data'],
    'ارسال للاهل': ['messages','parent'],
    'حفظ الارقام': ['contacts','phone'],
    // R23R65: رسائل الواجب/واجب الأهل/إرسال الواجب
    // للأهل/إشعار الغياب/رقم الأب/هاتف ولي الأمر/أرقام
    // الأمهات/إعادة ضبط البرنامج/آخر إصدار/جهاز آخر
    // never matched.
    'رساءل الواجب': ['messages','homework'],
    'واجب الاهل': ['homework','parent'],
    'ارسال الواجب للاهل': ['messages','homework','parent'],
    'اشعار الغياب': ['notifications','alerts'],
    'رقم الاب': ['contacts','phone'],
    'هاتف ولي الامر': ['contacts','phone'],
    'ارقام الامهات': ['contacts','phone','mom'],
    'اعاده ضبط البرنامج': ['reset','data'],
    'اخر اصدار': ['version','update'],
    'جهاز اخر': ['sync','devices'],
    // R23R66: قوالب الواجب/تنبيه الغياب/إشعار الحضور/
    // أرقام الأولياء/جهاز جديد never matched.
    'قوالب الواجب': ['templates','homework'],
    'تنبيه الغياب': ['notifications','alerts'],
    'اشعار الحضور': ['notifications','alerts'],
    'ارقام الاولياء': ['contacts','phone'],
    'جهاز جديد': ['sync','devices'],
    // R23R67: رسالة واجب/تنبيه الحضور/إشعارات الحصص/
    // جهات الأولياء/فلوس الحصص/اللون الأساسي/حضور/
    // انصراف المعلمين/فترات المدرسة/عملة الدفع never
    // matched.
    'رساله واجب': ['messages','homework'],
    'تنبيه الحضور': ['messages','attendance'],
    'اشعارات الحصص': ['notifications','alerts'],
    'جهات الاولياء': ['contacts','phone'],
    'فلوس الحصص': ['payment','finance'],
    'اللون الاساسي': ['theme','color','accent'],
    'حضور المعلمين': ['school','arrival'],
    'انصراف المعلمين': ['school','departure'],
    'فترات المدرسه': ['school','periods'],
    'عمله الدفع': ['currency','profile'],
    // R23R68: رسالة/قوالب/رسائل الحضور, إشعار/تنبيه/
    // إشعارات الواجب, هواتف الأولياء, جهات/أرقام الأهل,
    // دفع/كاش/بنك/مالية الحصص, لون أساسي, ثيم البرنامج,
    // حضور/انصراف المدرسين, فترات الحصص, عملة الحصص
    // never matched.
    'رساله الحضور': ['messages','attendance'],
    'قوالب الحضور': ['templates','attendance'],
    'رساءل الحضور': ['messages','attendance'],
    'اشعار الواجب': ['notifications','alerts'],
    'تنبيه الواجب': ['notifications','alerts'],
    'اشعارات الواجب': ['notifications','alerts'],
    'هواتف الاولياء': ['contacts','phone'],
    'جهات الاهل': ['contacts','phone'],
    'ارقام الاهل': ['contacts','phone'],
    'دفع الحصص': ['payment','finance'],
    'كاش الحصص': ['payment','cash'],
    'بنك الحصص': ['payment','bank'],
    'ماليه الحصص': ['payment','finance'],
    'لون اساسي': ['theme','color','accent'],
    'ثيم البرنامج': ['theme','appearance'],
    'حضور المدرسين': ['school','arrival'],
    'انصراف المدرسين': ['school','departure'],
    'فترات الحصص': ['school','periods'],
    'عمله الحصص': ['currency','profile'],
    // R23R69: تنبيهات الواجب, إشعارات الغياب/الحضور,
    // هواتف الأهل, أرقام الأساتذة, دفع الأهل, تحويل
    // الحصص, حضور/انصراف الأساتذة, حضور الطلاب,
    // فترات المدرسين/الأساتذة, جدول المدرسين never
    // matched.
    'تنبيهات الواجب': ['notifications','alerts'],
    'اشعارات الغياب': ['notifications','alerts'],
    'اشعارات الحضور': ['notifications','alerts'],
    'هواتف الاهل': ['contacts','phone'],
    'ارقام الاساتذه': ['contacts','phone'],
    'دفع الاهل': ['payment','finance'],
    'تحويل الحصص': ['payment','transfer'],
    'حضور الاساتذه': ['school','arrival'],
    'انصراف الاساتذه': ['school','departure'],
    'فترات المدرسين': ['school','periods'],
    'فترات الاساتذه': ['school','periods'],
    'جدول المدرسين': ['school','schedule'],
    // R23R70: إشعارات الدفع, هواتف المدرسين, تحويل
    // الأهل, جدول الأساتذة, فترات الطلاب never matched.
    'اشعارات الدفع': ['notifications','alerts'],
    'هواتف المدرسين': ['contacts','phone'],
    'تحويل الاهل': ['payment','transfer'],
    'جدول الاساتذه': ['school','schedule'],
    'فترات الطلاب': ['school','periods'],
    // R23R71: دفع المصاريف, هواتف الأمهات, مصاريف
    // الطلاب, حصص المعلمين never matched.
    'دفع المصاريف': ['payment','finance'],
    'هواتف الامهات': ['contacts','phone'],
    'مصاريف الطلاب': ['payment','finance'],
    'حصص المعلمين': ['school','periods'],
    // R23R72: هواتف أولياء الأمور, دفع/رسوم الطلاب,
    // أولياء الأمور, جدول المعلمين, رسوم المدرسة
    // never matched.
    'هواتف اولياء الامور': ['contacts','phone'],
    'دفع الرسوم': ['payment','finance'],
    'رسوم الطلاب': ['payment','finance'],
    'اولياء الامور': ['contacts','phone'],
    'جدول المعلمين': ['school','schedule'],
    'رسوم المدرسه': ['payment','finance'],
    // R23R73: دفع مصاريف الطلاب, رسوم أولياء الأمور,
    // مواعيد المعلمين, أرقام المعلمين, تحويل الرسوم,
    // مصاريف المدرسة, هواتف الطلاب, تنبيهات الدفع,
    // إشعارات الرسوم, دفع أقساط, جدول الطلاب matched.
    'دفع مصاريف الطلاب': ['payment','finance'],
    'رسوم اولياء الامور': ['payment','finance'],
    'مواعيد المعلمين': ['school','schedule'],
    'ارقام المعلمين': ['contacts','phone'],
    'تحويل الرسوم': ['payment','transfer'],
    'مصاريف المدرسه': ['payment','finance'],
    'هواتف الطلاب': ['contacts','phone'],
    'تنبيهات الدفع': ['notifications','alerts'],
    'اشعارات الرسوم': ['notifications','alerts'],
    'دفع اقساط': ['payment','finance'],
    'جدول الطلاب': ['school','schedule'],
    // R23R74: دفع رسوم الطلاب, مصاريف أولياء الأمور,
    // مواعيد الطلاب, تحويل مصاريف, هواتف المعلمين,
    // تنبيهات الرسوم, أقساط الطلاب, حصص الطلاب matched.
    'دفع رسوم الطلاب': ['payment','finance'],
    'مصاريف اولياء الامور': ['payment','finance'],
    'مواعيد الطلاب': ['school','schedule'],
    'تحويل مصاريف': ['payment','transfer'],
    'هواتف المعلمين': ['contacts','phone'],
    'تنبيهات الرسوم': ['notifications','alerts'],
    'اقساط الطلاب': ['payment','finance'],
    'حصص الطلاب': ['school','periods'],
    // R23R75: تحويل رسوم, أقساط أولياء الأمور, مالية
    // الطلاب never matched.
    'تحويل رسوم': ['payment','transfer'],
    'اقساط اولياء الامور': ['payment','finance'],
    'ماليه الطلاب': ['payment','finance'],
    // R23R76: رسوم الكورسات, حسابات أولياء الأمور,
    // مصاريف الكورسات, مصروفات/حسابات الطلاب, حسابات
    // الكورسات, مدفوعات/تحويلات أولياء الأمور, فلوس
    // الطلاب/أولياء الأمور, سداد الأقساط/الرسوم, دفع
    // الأقساط, أقساط الكورسات, مالية أولياء الأمور
    // never matched.
    'رسوم الكورسات': ['payment','finance'],
    'حسابات اولياء الامور': ['payment','finance'],
    'مصاريف الكورسات': ['payment','finance'],
    'مصروفات الطلاب': ['payment','finance'],
    'حسابات الطلاب': ['payment','finance'],
    'حسابات الكورسات': ['payment','finance'],
    'مدفوعات اولياء الامور': ['payment','finance'],
    'تحويلات اولياء الامور': ['payment','transfer'],
    'فلوس الطلاب': ['payment','finance'],
    'فلوس اولياء الامور': ['payment','finance'],
    'سداد الاقساط': ['payment','finance'],
    'سداد الرسوم': ['payment','finance'],
    'دفع الاقساط': ['payment','finance'],
    'اقساط الكورسات': ['payment','finance'],
    'ماليه اولياء الامور': ['payment','finance'],
    // R23R77: مدفوعات/تحويلات الطلاب/الكورسات never
    // matched.
    'مدفوعات الكورسات': ['payment','finance'],
    'تحويلات الطلاب': ['payment','transfer'],
    'مدفوعات الطلاب': ['payment','finance'],
    'تحويلات الكورسات': ['payment','transfer'],
    // R23R78: مصروفات الكورسات/المدرسة, حسابات/أقساط/
    // مدفوعات/تحويلات/مالية/فلوس المدرسة never matched.
    'مصروفات الكورسات': ['payment','finance'],
    'حسابات المدرسه': ['payment','finance'],
    'مصروفات المدرسه': ['payment','finance'],
    'اقساط المدرسه': ['payment','finance'],
    'مدفوعات المدرسه': ['payment','finance'],
    'تحويلات المدرسه': ['payment','transfer'],
    'ماليه المدرسه': ['payment','finance'],
    'فلوس المدرسه': ['payment','finance'],
    // R23R79: مصاريف الدراسة, تكاليف/نفقات المدرسة/
    // الكورسات/الطلاب never matched.
    'مصاريف الدراسه': ['payment','finance'],
    'تكاليف المدرسه': ['payment','finance'],
    'نفقات المدرسه': ['payment','finance'],
    'تكاليف الكورسات': ['payment','finance'],
    'نفقات الكورسات': ['payment','finance'],
    'تكاليف الطلاب': ['payment','finance'],
    'نفقات الطلاب': ['payment','finance'],
    // R23R80: تكاليف/نفقات الدراسة never matched.
    'تكاليف الدراسه': ['payment','finance'],
    'نفقات الدراسه': ['payment','finance'],
    // R23R81: مصاريف/تكاليف/نفقات التعليم never matched.
    'مصاريف التعليم': ['payment','finance'],
    'تكاليف التعليم': ['payment','finance'],
    'نفقات التعليم': ['payment','finance'],
    // R23R82: مصروفات التعليم never matched.
    'مصروفات التعليم': ['payment','finance'],
    // R23R83: مصاريف/تكاليف التدريب never matched.
    'مصاريف التدريب': ['payment','finance'],
    'تكاليف التدريب': ['payment','finance'],
    // R23R84: نفقات/مصروفات التدريب never matched.
    'نفقات التدريب': ['payment','finance'],
    'مصروفات التدريب': ['payment','finance'],
    // R23R85: مصاريف/تكاليف الكورس never matched.
    'مصاريف الكورس': ['payment','finance'],
    'تكاليف الكورس': ['payment','finance'],
    // R23R86: مصاريف/تكاليف/نفقات/مصروفات الدورة
    // never matched.
    'مصاريف الدوره': ['payment','finance'],
    'تكاليف الدوره': ['payment','finance'],
    'نفقات الدوره': ['payment','finance'],
    'مصروفات الدوره': ['payment','finance'],
    // R23R87: مصاريف/تكاليف/نفقات/مصروفات البرنامج
    // التدريبي never matched.
    'مصاريف البرنامج التدريبي': ['payment','finance'],
    'تكاليف البرنامج التدريبي': ['payment','finance'],
    'نفقات البرنامج التدريبي': ['payment','finance'],
    'مصروفات البرنامج التدريبي': ['payment','finance'],
    // R23R88: مصاريف/تكاليف/نفقات/مصروفات المنهج
    // التدريبي never matched.
    'مصاريف المنهج التدريبي': ['payment','finance'],
    'تكاليف المنهج التدريبي': ['payment','finance'],
    'نفقات المنهج التدريبي': ['payment','finance'],
    'مصروفات المنهج التدريبي': ['payment','finance'],
    // R23R89: مصاريف/تكاليف/نفقات/مصروفات المحتوى
    // التدريبي never matched.
    'مصاريف المحتوي التدريبي': ['payment','finance'],
    'تكاليف المحتوي التدريبي': ['payment','finance'],
    'نفقات المحتوي التدريبي': ['payment','finance'],
    'مصروفات المحتوي التدريبي': ['payment','finance'],
    // R23R90: مصاريف/تكاليف/نفقات/مصروفات المادة
    // التدريبية/الدورة التدريبية/المحتوى التعليمي
    // never matched.
    'مصاريف الماده التدريبيه': ['payment','finance'],
    'تكاليف الماده التدريبيه': ['payment','finance'],
    'نفقات الماده التدريبيه': ['payment','finance'],
    'مصروفات الماده التدريبيه': ['payment','finance'],
    'مصاريف الدوره التدريبيه': ['payment','finance'],
    'تكاليف الدوره التدريبيه': ['payment','finance'],
    'نفقات الدوره التدريبيه': ['payment','finance'],
    'مصروفات الدوره التدريبيه': ['payment','finance'],
    'مصاريف المحتوي التعليمي': ['payment','finance'],
    'تكاليف المحتوي التعليمي': ['payment','finance'],
    'نفقات المحتوي التعليمي': ['payment','finance'],
    'مصروفات المحتوي التعليمي': ['payment','finance'],
    // R23R91: مصاريف/تكاليف/نفقات/مصروفات المادة
    // التعليمية/الدورة التعليمية never matched.
    'مصاريف الماده التعليميه': ['payment','finance'],
    'تكاليف الماده التعليميه': ['payment','finance'],
    'نفقات الماده التعليميه': ['payment','finance'],
    'مصروفات الماده التعليميه': ['payment','finance'],
    'مصاريف الدوره التعليميه': ['payment','finance'],
    'تكاليف الدوره التعليميه': ['payment','finance'],
    'نفقات الدوره التعليميه': ['payment','finance'],
    'مصروفات الدوره التعليميه': ['payment','finance'],
    // R23R92: مصاريف/تكاليف/نفقات/مصروفات البرنامج
    // التعليمي never matched.
    'مصاريف البرنامج التعليمي': ['payment','finance'],
    'تكاليف البرنامج التعليمي': ['payment','finance'],
    'نفقات البرنامج التعليمي': ['payment','finance'],
    'مصروفات البرنامج التعليمي': ['payment','finance'],
    // R23R93: مصاريف/تكاليف/نفقات/مصروفات المنهج
    // التعليمي never matched.
    'مصاريف المنهج التعليمي': ['payment','finance'],
    'تكاليف المنهج التعليمي': ['payment','finance'],
    'نفقات المنهج التعليمي': ['payment','finance'],
    'مصروفات المنهج التعليمي': ['payment','finance'],
    // R23R94: مصاريف/تكاليف/نفقات/مصروفات المقرر
    // التعليمي never matched.
    'مصاريف المقرر التعليمي': ['payment','finance'],
    'تكاليف المقرر التعليمي': ['payment','finance'],
    'نفقات المقرر التعليمي': ['payment','finance'],
    'مصروفات المقرر التعليمي': ['payment','finance'],
    // R23R95: مصاريف/تكاليف/نفقات/مصروفات الكورس
    // التعليمي never matched.
    'مصاريف الكورس التعليمي': ['payment','finance'],
    'تكاليف الكورس التعليمي': ['payment','finance'],
    'نفقات الكورس التعليمي': ['payment','finance'],
    'مصروفات الكورس التعليمي': ['payment','finance'],
    // R23R96: مصاريف/تكاليف/نفقات/مصروفات التدريب
    // التعليمي never matched.
    'مصاريف التدريب التعليمي': ['payment','finance'],
    'تكاليف التدريب التعليمي': ['payment','finance'],
    'نفقات التدريب التعليمي': ['payment','finance'],
    'مصروفات التدريب التعليمي': ['payment','finance'],
    // R23R97: مصاريف/تكاليف/نفقات/مصروفات الدروس
    // التعليمية never matched.
    'مصاريف الدروس التعليميه': ['payment','finance'],
    'تكاليف الدروس التعليميه': ['payment','finance'],
    'نفقات الدروس التعليميه': ['payment','finance'],
    'مصروفات الدروس التعليميه': ['payment','finance'],
    // R23R98: مصاريف/تكاليف/نفقات/مصروفات الحصص
    // التعليمية never matched.
    'مصاريف الحصص التعليميه': ['payment','finance'],
    'تكاليف الحصص التعليميه': ['payment','finance'],
    'نفقات الحصص التعليميه': ['payment','finance'],
    'مصروفات الحصص التعليميه': ['payment','finance'],
    // R23R99: مصاريف/تكاليف/نفقات/مصروفات المحاضرات
    // التعليمية never matched.
    'مصاريف المحاضرات التعليميه': ['payment','finance'],
    'تكاليف المحاضرات التعليميه': ['payment','finance'],
    'نفقات المحاضرات التعليميه': ['payment','finance'],
    'مصروفات المحاضرات التعليميه': ['payment','finance'],
    // R23R100: مصاريف/تكاليف/نفقات/مصروفات المقررات
    // التعليمية never matched.
    'مصاريف المقررات التعليميه': ['payment','finance'],
    'تكاليف المقررات التعليميه': ['payment','finance'],
    'نفقات المقررات التعليميه': ['payment','finance'],
    'مصروفات المقررات التعليميه': ['payment','finance'],
    // R23R101: مصاريف/تكاليف/نفقات/مصروفات الدورات
    // التعليمية never matched.
    'مصاريف الدورات التعليميه': ['payment','finance'],
    'تكاليف الدورات التعليميه': ['payment','finance'],
    'نفقات الدورات التعليميه': ['payment','finance'],
    'مصروفات الدورات التعليميه': ['payment','finance'],
    // R23R102: مصاريف/تكاليف/نفقات/مصروفات الكورسات
    // التعليمية never matched.
    'مصاريف الكورسات التعليميه': ['payment','finance'],
    'تكاليف الكورسات التعليميه': ['payment','finance'],
    'نفقات الكورسات التعليميه': ['payment','finance'],
    'مصروفات الكورسات التعليميه': ['payment','finance'],
    // R23R103: مصاريف/تكاليف/نفقات/مصروفات الندوات
    // التعليمية never matched.
    'مصاريف الندوات التعليميه': ['payment','finance'],
    'تكاليف الندوات التعليميه': ['payment','finance'],
    'نفقات الندوات التعليميه': ['payment','finance'],
    'مصروفات الندوات التعليميه': ['payment','finance'],
    // R23R104: مصاريف/تكاليف/نفقات/مصروفات الورش
    // التعليمية never matched.
    'مصاريف الورش التعليميه': ['payment','finance'],
    'تكاليف الورش التعليميه': ['payment','finance'],
    'نفقات الورش التعليميه': ['payment','finance'],
    'مصروفات الورش التعليميه': ['payment','finance'],
    // R23R105: مصاريف/تكاليف/نفقات/مصروفات الملتقيات/
    // المؤتمرات التعليمية never matched.
    'مصاريف الملتقيات التعليميه': ['payment','finance'],
    'تكاليف الملتقيات التعليميه': ['payment','finance'],
    'نفقات الملتقيات التعليميه': ['payment','finance'],
    'مصروفات الملتقيات التعليميه': ['payment','finance'],
    'مصاريف المءتمرات التعليميه': ['payment','finance'],
    'تكاليف المءتمرات التعليميه': ['payment','finance'],
    'نفقات المءتمرات التعليميه': ['payment','finance'],
    'مصروفات المءتمرات التعليميه': ['payment','finance'],
    // R23R106: مصاريف/تكاليف/نفقات/مصروفات القمم/
    // المنتديات التعليمية never matched.
    'مصاريف القمم التعليميه': ['payment','finance'],
    'تكاليف القمم التعليميه': ['payment','finance'],
    'نفقات القمم التعليميه': ['payment','finance'],
    'مصروفات القمم التعليميه': ['payment','finance'],
    'مصاريف المنتديات التعليميه': ['payment','finance'],
    'تكاليف المنتديات التعليميه': ['payment','finance'],
    'نفقات المنتديات التعليميه': ['payment','finance'],
    'مصروفات المنتديات التعليميه': ['payment','finance'],
    // R23R107: مصاريف/تكاليف/نفقات/مصروفات الحلقات/
    // اللقاءات التعليمية never matched.
    'مصاريف الحلقات التعليميه': ['payment','finance'],
    'تكاليف الحلقات التعليميه': ['payment','finance'],
    'نفقات الحلقات التعليميه': ['payment','finance'],
    'مصروفات الحلقات التعليميه': ['payment','finance'],
    'مصاريف اللقاءات التعليميه': ['payment','finance'],
    'تكاليف اللقاءات التعليميه': ['payment','finance'],
    'نفقات اللقاءات التعليميه': ['payment','finance'],
    'مصروفات اللقاءات التعليميه': ['payment','finance'],
    // R23R108: مصاريف/تكاليف/نفقات/مصروفات التجمعات/
    // المجالس التعليمية never matched.
    'مصاريف التجمعات التعليميه': ['payment','finance'],
    'تكاليف التجمعات التعليميه': ['payment','finance'],
    'نفقات التجمعات التعليميه': ['payment','finance'],
    'مصروفات التجمعات التعليميه': ['payment','finance'],
    'مصاريف المجالس التعليميه': ['payment','finance'],
    'تكاليف المجالس التعليميه': ['payment','finance'],
    'نفقات المجالس التعليميه': ['payment','finance'],
    'مصروفات المجالس التعليميه': ['payment','finance'],
    // R23R109: مصاريف/تكاليف/نفقات/مصروفات الورشات/
    // الاجتماعات التعليمية never matched.
    'مصاريف الورشات التعليميه': ['payment','finance'],
    'تكاليف الورشات التعليميه': ['payment','finance'],
    'نفقات الورشات التعليميه': ['payment','finance'],
    'مصروفات الورشات التعليميه': ['payment','finance'],
    'مصاريف الاجتماعات التعليميه': ['payment','finance'],
    'تكاليف الاجتماعات التعليميه': ['payment','finance'],
    'نفقات الاجتماعات التعليميه': ['payment','finance'],
    'مصروفات الاجتماعات التعليميه': ['payment','finance'],
    // R23R110: مصاريف/تكاليف/نفقات/مصروفات البرامج/
    // الأنشطة التعليمية never matched.
    'مصاريف البرامج التعليميه': ['payment','finance'],
    'تكاليف البرامج التعليميه': ['payment','finance'],
    'نفقات البرامج التعليميه': ['payment','finance'],
    'مصروفات البرامج التعليميه': ['payment','finance'],
    'مصاريف الانشطه التعليميه': ['payment','finance'],
    'تكاليف الانشطه التعليميه': ['payment','finance'],
    'نفقات الانشطه التعليميه': ['payment','finance'],
    'مصروفات الانشطه التعليميه': ['payment','finance'],
    // R23R111: مصاريف/تكاليف/نفقات/مصروفات الفعاليات/
    // المبادرات التعليمية never matched.
    'مصاريف الفعاليات التعليميه': ['payment','finance'],
    'مصاريف المبادرات التعليميه': ['payment','finance'],
    'تكاليف الفعاليات التعليميه': ['payment','finance'],
    'تكاليف المبادرات التعليميه': ['payment','finance'],
    'نفقات الفعاليات التعليميه': ['payment','finance'],
    'نفقات المبادرات التعليميه': ['payment','finance'],
    'مصروفات الفعاليات التعليميه': ['payment','finance'],
    'مصروفات المبادرات التعليميه': ['payment','finance'],
    // R23R112: مصاريف/تكاليف/نفقات/مصروفات
    // المهرجانات/المسابقات التعليمية never matched.
    'مصاريف المهرجانات التعليميه': ['payment','finance'],
    'مصاريف المسابقات التعليميه': ['payment','finance'],
    'تكاليف المهرجانات التعليميه': ['payment','finance'],
    'تكاليف المسابقات التعليميه': ['payment','finance'],
    'نفقات المهرجانات التعليميه': ['payment','finance'],
    'نفقات المسابقات التعليميه': ['payment','finance'],
    'مصروفات المهرجانات التعليميه': ['payment','finance'],
    'مصروفات المسابقات التعليميه': ['payment','finance'],
    // R23R113: مصاريف/تكاليف/نفقات/مصروفات
    // المعارض/المؤتمرات التعليمية never matched.
    'مصاريف المعارض التعليميه': ['payment','finance'],
    'مصاريف المؤتمرات التعليميه': ['payment','finance'],
    'تكاليف المعارض التعليميه': ['payment','finance'],
    'تكاليف المؤتمرات التعليميه': ['payment','finance'],
    'نفقات المعارض التعليميه': ['payment','finance'],
    'نفقات المؤتمرات التعليميه': ['payment','finance'],
    'مصروفات المعارض التعليميه': ['payment','finance'],
    'مصروفات المؤتمرات التعليميه': ['payment','finance'],
    // R23R114: مصاريف/تكاليف/نفقات/مصروفات
    // العروض/الزيارات التعليمية never matched.
    'مصاريف العروض التعليميه': ['payment','finance'],
    'مصاريف الزيارات التعليميه': ['payment','finance'],
    'تكاليف العروض التعليميه': ['payment','finance'],
    'تكاليف الزيارات التعليميه': ['payment','finance'],
    'نفقات العروض التعليميه': ['payment','finance'],
    'نفقات الزيارات التعليميه': ['payment','finance'],
    'مصروفات العروض التعليميه': ['payment','finance'],
    'مصروفات الزيارات التعليميه': ['payment','finance'],
    // R23R115: مصاريف/تكاليف/نفقات/مصروفات
    // الرحلات/الحفلات التعليمية never matched.
    'مصاريف الرحلات التعليميه': ['payment','finance'],
    'مصاريف الحفلات التعليميه': ['payment','finance'],
    'تكاليف الرحلات التعليميه': ['payment','finance'],
    'تكاليف الحفلات التعليميه': ['payment','finance'],
    'نفقات الرحلات التعليميه': ['payment','finance'],
    'نفقات الحفلات التعليميه': ['payment','finance'],
    'مصروفات الرحلات التعليميه': ['payment','finance'],
    'مصروفات الحفلات التعليميه': ['payment','finance'],
    // R23R116: مصاريف/تكاليف/نفقات/مصروفات
    // الجلسات/التدريبات التعليمية never matched.
    'مصاريف الجلسات التعليميه': ['payment','finance'],
    'تكاليف الجلسات التعليميه': ['payment','finance'],
    'نفقات الجلسات التعليميه': ['payment','finance'],
    'مصروفات الجلسات التعليميه': ['payment','finance'],
    'مصاريف التدريبات التعليميه': ['payment','finance'],
    'تكاليف التدريبات التعليميه': ['payment','finance'],
    'نفقات التدريبات التعليميه': ['payment','finance'],
    'مصروفات التدريبات التعليميه': ['payment','finance'],
    // R23R117: مصاريف/تكاليف/نفقات/مصروفات
    // الامتحانات/الاختبارات التعليمية never matched.
    'مصاريف الامتحانات التعليميه': ['payment','finance'],
    'تكاليف الامتحانات التعليميه': ['payment','finance'],
    'نفقات الامتحانات التعليميه': ['payment','finance'],
    'مصروفات الامتحانات التعليميه': ['payment','finance'],
    'مصاريف الاختبارات التعليميه': ['payment','finance'],
    'تكاليف الاختبارات التعليميه': ['payment','finance'],
    'نفقات الاختبارات التعليميه': ['payment','finance'],
    'مصروفات الاختبارات التعليميه': ['payment','finance'],
    // R23R118: مصاريف/تكاليف/نفقات/مصروفات
    // البطولات/المناهج التعليمية never matched.
    'مصاريف البطولات التعليميه': ['payment','finance'],
    'مصاريف المناهج التعليميه': ['payment','finance'],
    'تكاليف البطولات التعليميه': ['payment','finance'],
    'تكاليف المناهج التعليميه': ['payment','finance'],
    'نفقات البطولات التعليميه': ['payment','finance'],
    'نفقات المناهج التعليميه': ['payment','finance'],
    'مصروفات البطولات التعليميه': ['payment','finance'],
    'مصروفات المناهج التعليميه': ['payment','finance'],
    // R23R119: مصاريف/تكاليف/نفقات/مصروفات
    // الكتب/الأدوات التعليمية never matched.
    'مصاريف الكتب التعليميه': ['payment','finance'],
    'مصاريف الادوات التعليميه': ['payment','finance'],
    'تكاليف الكتب التعليميه': ['payment','finance'],
    'تكاليف الادوات التعليميه': ['payment','finance'],
    'نفقات الكتب التعليميه': ['payment','finance'],
    'نفقات الادوات التعليميه': ['payment','finance'],
    'مصروفات الكتب التعليميه': ['payment','finance'],
    'مصروفات الادوات التعليميه': ['payment','finance'],
    // R23R120: مصاريف/تكاليف/نفقات/مصروفات
    // الوسائل/الموارد التعليمية never matched.
    'مصاريف الوساءل التعليميه': ['payment','finance'],
    'مصاريف الموارد التعليميه': ['payment','finance'],
    'تكاليف الوساءل التعليميه': ['payment','finance'],
    'تكاليف الموارد التعليميه': ['payment','finance'],
    'نفقات الوساءل التعليميه': ['payment','finance'],
    'نفقات الموارد التعليميه': ['payment','finance'],
    'مصروفات الوساءل التعليميه': ['payment','finance'],
    'مصروفات الموارد التعليميه': ['payment','finance'],
    // R23R121: مصاريف/تكاليف/نفقات/مصروفات
    // المختبرات/المعامل التعليمية never matched.
    'مصاريف المختبرات التعليميه': ['payment','finance'],
    'مصاريف المعامل التعليميه': ['payment','finance'],
    'تكاليف المختبرات التعليميه': ['payment','finance'],
    'تكاليف المعامل التعليميه': ['payment','finance'],
    'نفقات المختبرات التعليميه': ['payment','finance'],
    'نفقات المعامل التعليميه': ['payment','finance'],
    'مصروفات المختبرات التعليميه': ['payment','finance'],
    'مصروفات المعامل التعليميه': ['payment','finance'],
    // R23R122: مصاريف/تكاليف/نفقات/مصروفات
    // المكتبات/القاعات التعليمية never matched.
    'مصاريف القاعات التعليميه': ['payment','finance'],
    'تكاليف القاعات التعليميه': ['payment','finance'],
    'نفقات القاعات التعليميه': ['payment','finance'],
    'مصروفات القاعات التعليميه': ['payment','finance'],
    // R23R123: مصاريف/تكاليف/نفقات/مصروفات
    // الفصول/الصفوف التعليمية never matched.
    'مصاريف الفصول التعليميه': ['payment','finance'],
    'مصاريف الصفوف التعليميه': ['payment','finance'],
    'تكاليف الفصول التعليميه': ['payment','finance'],
    'تكاليف الصفوف التعليميه': ['payment','finance'],
    'نفقات الفصول التعليميه': ['payment','finance'],
    'نفقات الصفوف التعليميه': ['payment','finance'],
    'مصروفات الفصول التعليميه': ['payment','finance'],
    'مصروفات الصفوف التعليميه': ['payment','finance'],
    // R23R124: مصاريف/تكاليف/نفقات/مصروفات
    // المدارس/الجامعات التعليمية never matched.
    'مصاريف المدارس التعليميه': ['payment','finance'],
    'مصاريف الجامعات التعليميه': ['payment','finance'],
    'تكاليف المدارس التعليميه': ['payment','finance'],
    'تكاليف الجامعات التعليميه': ['payment','finance'],
    'نفقات المدارس التعليميه': ['payment','finance'],
    'نفقات الجامعات التعليميه': ['payment','finance'],
    'مصروفات المدارس التعليميه': ['payment','finance'],
    'مصروفات الجامعات التعليميه': ['payment','finance'],
    // R23R125: مصاريف/تكاليف/نفقات/مصروفات
    // المعاهد/الكليات التعليمية never matched.
    'مصاريف المعاهد التعليميه': ['payment','finance'],
    'مصاريف الكليات التعليميه': ['payment','finance'],
    'تكاليف المعاهد التعليميه': ['payment','finance'],
    'تكاليف الكليات التعليميه': ['payment','finance'],
    'نفقات المعاهد التعليميه': ['payment','finance'],
    'نفقات الكليات التعليميه': ['payment','finance'],
    'مصروفات المعاهد التعليميه': ['payment','finance'],
    'مصروفات الكليات التعليميه': ['payment','finance'],
    // R23R126: مصاريف/تكاليف/نفقات/مصروفات
    // الأكاديميات/الحضانات التعليمية never matched.
    'مصاريف الاكاديميات التعليميه': ['payment','finance'],
    'مصاريف الحضانات التعليميه': ['payment','finance'],
    'تكاليف الاكاديميات التعليميه': ['payment','finance'],
    'تكاليف الحضانات التعليميه': ['payment','finance'],
    'نفقات الاكاديميات التعليميه': ['payment','finance'],
    'نفقات الحضانات التعليميه': ['payment','finance'],
    'مصروفات الاكاديميات التعليميه': ['payment','finance'],
    'مصروفات الحضانات التعليميه': ['payment','finance'],
    // R23R127: مصاريف/تكاليف/نفقات/مصروفات
    // الروضات/الأقسام التعليمية never matched.
    'مصاريف الروضات التعليميه': ['payment','finance'],
    'مصاريف الاقسام التعليميه': ['payment','finance'],
    'تكاليف الروضات التعليميه': ['payment','finance'],
    'تكاليف الاقسام التعليميه': ['payment','finance'],
    'نفقات الروضات التعليميه': ['payment','finance'],
    'نفقات الاقسام التعليميه': ['payment','finance'],
    'مصروفات الروضات التعليميه': ['payment','finance'],
    'مصروفات الاقسام التعليميه': ['payment','finance'],
    // R23R128: مصاريف/تكاليف/نفقات/مصروفات
    // المراكز/المكتبات التعليمية never matched.
    'مصاريف المراكز التعليميه': ['payment','finance'],
    'مصاريف المكتبات التعليميه': ['payment','finance'],
    'تكاليف المراكز التعليميه': ['payment','finance'],
    'تكاليف المكتبات التعليميه': ['payment','finance'],
    'نفقات المراكز التعليميه': ['payment','finance'],
    'نفقات المكتبات التعليميه': ['payment','finance'],
    'مصروفات المراكز التعليميه': ['payment','finance'],
    'مصروفات المكتبات التعليميه': ['payment','finance'],
    // R23R129: مصاريف/تكاليف/نفقات/مصروفات
    // النوادي/الملاعب التعليمية never matched.
    'مصاريف النوادي التعليميه': ['payment','finance'],
    'مصاريف الملاعب التعليميه': ['payment','finance'],
    'تكاليف النوادي التعليميه': ['payment','finance'],
    'تكاليف الملاعب التعليميه': ['payment','finance'],
    'نفقات النوادي التعليميه': ['payment','finance'],
    'نفقات الملاعب التعليميه': ['payment','finance'],
    'مصروفات النوادي التعليميه': ['payment','finance'],
    'مصروفات الملاعب التعليميه': ['payment','finance'],
    // R23R130: مصاريف/تكاليف/نفقات/مصروفات
    // الصالات/المسارح التعليمية never matched.
    'مصاريف الصالات التعليميه': ['payment','finance'],
    'مصاريف المسارح التعليميه': ['payment','finance'],
    'تكاليف الصالات التعليميه': ['payment','finance'],
    'تكاليف المسارح التعليميه': ['payment','finance'],
    'نفقات الصالات التعليميه': ['payment','finance'],
    'نفقات المسارح التعليميه': ['payment','finance'],
    'مصروفات الصالات التعليميه': ['payment','finance'],
    'مصروفات المسارح التعليميه': ['payment','finance'],
    // R23R131: مصاريف/تكاليف/نفقات/مصروفات
    // المتاحف/المنشآت التعليمية never matched
    // (مصاريف المعارض held).
    'مصاريف المتاحف التعليميه': ['payment','finance'],
    'مصاريف المنشات التعليميه': ['payment','finance'],
    'تكاليف المتاحف التعليميه': ['payment','finance'],
    'تكاليف المنشات التعليميه': ['payment','finance'],
    'نفقات المتاحف التعليميه': ['payment','finance'],
    'نفقات المنشات التعليميه': ['payment','finance'],
    'مصروفات المتاحف التعليميه': ['payment','finance'],
    'مصروفات المنشات التعليميه': ['payment','finance'],
    // R23R132: مصاريف/تكاليف/نفقات/مصروفات
    // المؤسسات/الهيئات التعليمية never matched
    // (مصاريف المتاحف held).
    'مصاريف المءسسات التعليميه': ['payment','finance'],
    'مصاريف الهيءات التعليميه': ['payment','finance'],
    'تكاليف المءسسات التعليميه': ['payment','finance'],
    'تكاليف الهيءات التعليميه': ['payment','finance'],
    'نفقات المءسسات التعليميه': ['payment','finance'],
    'نفقات الهيءات التعليميه': ['payment','finance'],
    'مصروفات المءسسات التعليميه': ['payment','finance'],
    'مصروفات الهيءات التعليميه': ['payment','finance'],
    // R23R133: مصاريف/تكاليف/نفقات/مصروفات
    // الشركات/الجهات التعليمية never matched
    // (مصاريف المؤسسات held).
    'مصاريف الشركات التعليميه': ['payment','finance'],
    'مصاريف الجهات التعليميه': ['payment','finance'],
    'تكاليف الشركات التعليميه': ['payment','finance'],
    'تكاليف الجهات التعليميه': ['payment','finance'],
    'نفقات الشركات التعليميه': ['payment','finance'],
    'نفقات الجهات التعليميه': ['payment','finance'],
    'مصروفات الشركات التعليميه': ['payment','finance'],
    'مصروفات الجهات التعليميه': ['payment','finance'],
    // R23R134: مصاريف/تكاليف/نفقات/مصروفات
    // الجمعيات/النقابات التعليمية never matched
    // (مصاريف الشركات held).
    'مصاريف الجمعيات التعليميه': ['payment','finance'],
    'مصاريف النقابات التعليميه': ['payment','finance'],
    'تكاليف الجمعيات التعليميه': ['payment','finance'],
    'تكاليف النقابات التعليميه': ['payment','finance'],
    'نفقات الجمعيات التعليميه': ['payment','finance'],
    'نفقات النقابات التعليميه': ['payment','finance'],
    'مصروفات الجمعيات التعليميه': ['payment','finance'],
    'مصروفات النقابات التعليميه': ['payment','finance'],
    // R23R135: مصاريف/تكاليف/نفقات/مصروفات
    // الاتحادات/الروابط التعليمية never matched
    // (مصاريف الجمعيات held).
    'مصاريف الاتحادات التعليميه': ['payment','finance'],
    'مصاريف الروابط التعليميه': ['payment','finance'],
    'تكاليف الاتحادات التعليميه': ['payment','finance'],
    'تكاليف الروابط التعليميه': ['payment','finance'],
    'نفقات الاتحادات التعليميه': ['payment','finance'],
    'نفقات الروابط التعليميه': ['payment','finance'],
    'مصروفات الاتحادات التعليميه': ['payment','finance'],
    'مصروفات الروابط التعليميه': ['payment','finance'],
    // R23R136: مصاريف/تكاليف/نفقات/مصروفات
    // المنظمات التعليمية never matched
    // (مصاريف الهيئات/الاتحادات held in probe).
    'مصاريف المنظمات التعليميه': ['payment','finance'],
    'تكاليف المنظمات التعليميه': ['payment','finance'],
    'نفقات المنظمات التعليميه': ['payment','finance'],
    'مصروفات المنظمات التعليميه': ['payment','finance'],
    // R23R137: مصاريف المؤسسات التعليمية already
    // held in probe, swapped fresh: مصاريف/
    // تكاليف/نفقات/مصروفات الكيانات التعليمية
    // never matched (مصاريف المؤسسات held).
    'مصاريف الكيانات التعليميه': ['payment','finance'],
    'تكاليف الكيانات التعليميه': ['payment','finance'],
    'نفقات الكيانات التعليميه': ['payment','finance'],
    'مصروفات الكيانات التعليميه': ['payment','finance'],
    // R23R138: مصاريف التجمعات/المجالس التعليمية
    // already held in probe (R108), swapped
    // fresh: مصاريف/تكاليف/نفقات/مصروفات
    // التحالفات/التكتلات/الأحلاف التعليمية never
    // matched (مصاريف الكيانات held).
    'مصاريف التحالفات التعليميه': ['payment','finance'],
    'مصاريف التكتلات التعليميه': ['payment','finance'],
    'مصاريف الأحلاف التعليميه': ['payment','finance'],
    'تكاليف التحالفات التعليميه': ['payment','finance'],
    'تكاليف التكتلات التعليميه': ['payment','finance'],
    'تكاليف الأحلاف التعليميه': ['payment','finance'],
    'نفقات التحالفات التعليميه': ['payment','finance'],
    'نفقات التكتلات التعليميه': ['payment','finance'],
    'نفقات الأحلاف التعليميه': ['payment','finance'],
    'مصروفات التحالفات التعليميه': ['payment','finance'],
    'مصروفات التكتلات التعليميه': ['payment','finance'],
    'مصروفات الأحلاف التعليميه': ['payment','finance'],
    'مصاريف الاحلاف التعليميه': ['payment','finance'],
    'تكاليف الاحلاف التعليميه': ['payment','finance'],
    'نفقات الاحلاف التعليميه': ['payment','finance'],
    'مصروفات الاحلاف التعليميه': ['payment','finance'],
    // R23R139: مصاريف/تكاليف/نفقات/مصروفات
    // الائتلافات/اللجان/الجماعات التعليمية never
    // matched (مصاريف التحالفات held; ئ folds to ء).
    'مصاريف الائتلافات التعليميه': ['payment','finance'],
    'مصاريف اللجان التعليميه': ['payment','finance'],
    'مصاريف الجماعات التعليميه': ['payment','finance'],
    'مصاريف الاءتلافات التعليميه': ['payment','finance'],
    'تكاليف الائتلافات التعليميه': ['payment','finance'],
    'تكاليف اللجان التعليميه': ['payment','finance'],
    'تكاليف الجماعات التعليميه': ['payment','finance'],
    'تكاليف الاءتلافات التعليميه': ['payment','finance'],
    'نفقات الائتلافات التعليميه': ['payment','finance'],
    'نفقات اللجان التعليميه': ['payment','finance'],
    'نفقات الجماعات التعليميه': ['payment','finance'],
    'نفقات الاءتلافات التعليميه': ['payment','finance'],
    'مصروفات الائتلافات التعليميه': ['payment','finance'],
    'مصروفات اللجان التعليميه': ['payment','finance'],
    'مصروفات الجماعات التعليميه': ['payment','finance'],
    'مصروفات الاءتلافات التعليميه': ['payment','finance'],
    // R23R140: مصاريف/تكاليف/نفقات/مصروفات
    // الأندية/المشروعات/الخطط التعليمية never
    // matched (مصاريف الائتلافات held; ئ folds to ء).
    'مصاريف الأندية التعليميه': ['payment','finance'],
    'مصاريف المشروعات التعليميه': ['payment','finance'],
    'مصاريف الخطط التعليميه': ['payment','finance'],
    'مصاريف الاندءه التعليميه': ['payment','finance'],
    'مصاريف الانديه التعليميه': ['payment','finance'],
    'تكاليف الأندية التعليميه': ['payment','finance'],
    'تكاليف المشروعات التعليميه': ['payment','finance'],
    'تكاليف الخطط التعليميه': ['payment','finance'],
    'تكاليف الاندءه التعليميه': ['payment','finance'],
    'تكاليف الانديه التعليميه': ['payment','finance'],
    'نفقات الأندية التعليميه': ['payment','finance'],
    'نفقات المشروعات التعليميه': ['payment','finance'],
    'نفقات الخطط التعليميه': ['payment','finance'],
    'نفقات الاندءه التعليميه': ['payment','finance'],
    'نفقات الانديه التعليميه': ['payment','finance'],
    'مصروفات الأندية التعليميه': ['payment','finance'],
    'مصروفات المشروعات التعليميه': ['payment','finance'],
    'مصروفات الخطط التعليميه': ['payment','finance'],
    'مصروفات الاندءه التعليميه': ['payment','finance'],
    'مصروفات الانديه التعليميه': ['payment','finance'],
    // R23R141: مصاريف/تكاليف/نفقات/مصروفات
    // المعسكرات التعليمية never matched
    // (مصاريف الأندية held).
    'مصاريف المعسكرات التعليميه': ['payment','finance'],
    'تكاليف المعسكرات التعليميه': ['payment','finance'],
    'نفقات المعسكرات التعليميه': ['payment','finance'],
    'مصروفات المعسكرات التعليميه': ['payment','finance'],
    // R23R142: مصاريف/تكاليف/نفقات/مصروفات
    // المخيمات التعليمية never matched
    // (مصاريف المعسكرات held).
    'مصاريف المخيمات التعليميه': ['payment','finance'],
    'تكاليف المخيمات التعليميه': ['payment','finance'],
    'نفقات المخيمات التعليميه': ['payment','finance'],
    'مصروفات المخيمات التعليميه': ['payment','finance'],
    // R23R143: مصاريف/تكاليف/نفقات/مصروفات
    // الجولات التعليمية never matched
    // (مصاريف المخيمات held).
    'مصاريف الجولات التعليميه': ['payment','finance'],
    'تكاليف الجولات التعليميه': ['payment','finance'],
    'نفقات الجولات التعليميه': ['payment','finance'],
    'مصروفات الجولات التعليميه': ['payment','finance'],
    // R23R144: مصاريف/تكاليف/نفقات/مصروفات
    // النزهات التعليمية never matched
    // (مصاريف الرحلات/الزيارات/الجولات held).
    'مصاريف النزهات التعليميه': ['payment','finance'],
    'تكاليف النزهات التعليميه': ['payment','finance'],
    'نفقات النزهات التعليميه': ['payment','finance'],
    'مصروفات النزهات التعليميه': ['payment','finance'],
    // R23R145: مصاريف/تكاليف/نفقات/مصروفات
    // الزيارات الميدانية (والتعليمية) never matched
    // (مصاريف النزهات/الزيارات التعليمية held).
    'مصاريف الزيارات الميدانيه': ['payment','finance'],
    'تكاليف الزيارات الميدانيه': ['payment','finance'],
    'نفقات الزيارات الميدانيه': ['payment','finance'],
    'مصروفات الزيارات الميدانيه': ['payment','finance'],
    'مصاريف الزيارات الميدانيه التعليميه': ['payment','finance'],
    'تكاليف الزيارات الميدانيه التعليميه': ['payment','finance'],
    'نفقات الزيارات الميدانيه التعليميه': ['payment','finance'],
    'مصروفات الزيارات الميدانيه التعليميه': ['payment','finance'],
    // R23R146: مصاريف/تكاليف/نفقات/مصروفات
    // الرحلات الميدانية (والتعليمية) never matched
    // (مصاريف الزيارات الميدانية held).
    'مصاريف الرحلات الميدانيه': ['payment','finance'],
    'تكاليف الرحلات الميدانيه': ['payment','finance'],
    'نفقات الرحلات الميدانيه': ['payment','finance'],
    'مصروفات الرحلات الميدانيه': ['payment','finance'],
    'مصاريف الرحلات الميدانيه التعليميه': ['payment','finance'],
    'تكاليف الرحلات الميدانيه التعليميه': ['payment','finance'],
    'نفقات الرحلات الميدانيه التعليميه': ['payment','finance'],
    'مصروفات الرحلات الميدانيه التعليميه': ['payment','finance'],
    // R23R148: مصاريف/تكاليف/نفقات/مصروفات
    // النزهات الميدانية (والتعليمية) never matched
    // (مصاريف الجولات الميدانية held).
    'مصاريف النزهات الميدانيه': ['payment','finance'],
    'تكاليف النزهات الميدانيه': ['payment','finance'],
    'نفقات النزهات الميدانيه': ['payment','finance'],
    'مصروفات النزهات الميدانيه': ['payment','finance'],
    'مصاريف النزهات الميدانيه التعليميه': ['payment','finance'],
    'تكاليف النزهات الميدانيه التعليميه': ['payment','finance'],
    'نفقات النزهات الميدانيه التعليميه': ['payment','finance'],
    'مصروفات النزهات الميدانيه التعليميه': ['payment','finance'],
    // R23R164: مصاريف/تكاليف/نفقات/مصروفات
    // المرافق الهيدروليكية/الجيوحرارية
    // (والهيدروليكية الجيوحرارية) never matched
    // (مصاريف المرافق الريحية held).
    'مصاريف المرافق الهيدروليكيه': ['payment','finance'],
    'تكاليف المرافق الهيدروليكيه': ['payment','finance'],
    'نفقات المرافق الهيدروليكيه': ['payment','finance'],
    'مصروفات المرافق الهيدروليكيه': ['payment','finance'],
    'مصاريف المرافق الجيوحراريه': ['payment','finance'],
    'تكاليف المرافق الجيوحراريه': ['payment','finance'],
    'نفقات المرافق الجيوحراريه': ['payment','finance'],
    'مصروفات المرافق الجيوحراريه': ['payment','finance'],
    'مصاريف المرافق الهيدروليكيه الجيوحراريه': ['payment','finance'],
    'تكاليف المرافق الهيدروليكيه الجيوحراريه': ['payment','finance'],
    'نفقات المرافق الهيدروليكيه الجيوحراريه': ['payment','finance'],
    'مصروفات المرافق الهيدروليكيه الجيوحراريه': ['payment','finance'],
    // R23R163: مصاريف/تكاليف/نفقات/مصروفات
    // المرافق الريحية/الهوائية (والريحية الهوائية)
    // never matched (مصاريف المرافق الشمسية held).
    'مصاريف المرافق الريحيه': ['payment','finance'],
    'تكاليف المرافق الريحيه': ['payment','finance'],
    'نفقات المرافق الريحيه': ['payment','finance'],
    'مصروفات المرافق الريحيه': ['payment','finance'],
    'مصاريف المرافق الهواءيه': ['payment','finance'],
    'تكاليف المرافق الهواءيه': ['payment','finance'],
    'نفقات المرافق الهواءيه': ['payment','finance'],
    'مصروفات المرافق الهواءيه': ['payment','finance'],
    'مصاريف المرافق الريحيه الهواءيه': ['payment','finance'],
    'تكاليف المرافق الريحيه الهواءيه': ['payment','finance'],
    'نفقات المرافق الريحيه الهواءيه': ['payment','finance'],
    'مصروفات المرافق الريحيه الهواءيه': ['payment','finance'],
    // R23R162: مصاريف/تكاليف/نفقات/مصروفات
    // المرافق الشمسية/النووية (والشمسية النووية)
    // never matched (مصاريف المرافق الغازية held).
    'مصاريف المرافق الشمسيه': ['payment','finance'],
    'تكاليف المرافق الشمسيه': ['payment','finance'],
    'نفقات المرافق الشمسيه': ['payment','finance'],
    'مصروفات المرافق الشمسيه': ['payment','finance'],
    'مصاريف المرافق النوويه': ['payment','finance'],
    'تكاليف المرافق النوويه': ['payment','finance'],
    'نفقات المرافق النوويه': ['payment','finance'],
    'مصروفات المرافق النوويه': ['payment','finance'],
    'مصاريف المرافق الشمسيه النوويه': ['payment','finance'],
    'تكاليف المرافق الشمسيه النوويه': ['payment','finance'],
    'نفقات المرافق الشمسيه النوويه': ['payment','finance'],
    'مصروفات المرافق الشمسيه النوويه': ['payment','finance'],
    // R23R161: مصاريف/تكاليف/نفقات/مصروفات
    // المرافق الغازية/الحرارية (والغازية الحرارية)
    // never matched (مصاريف المرافق المائية held).
    'مصاريف المرافق الغازيه': ['payment','finance'],
    'تكاليف المرافق الغازيه': ['payment','finance'],
    'نفقات المرافق الغازيه': ['payment','finance'],
    'مصروفات المرافق الغازيه': ['payment','finance'],
    'مصاريف المرافق الحراريه': ['payment','finance'],
    'تكاليف المرافق الحراريه': ['payment','finance'],
    'نفقات المرافق الحراريه': ['payment','finance'],
    'مصروفات المرافق الحراريه': ['payment','finance'],
    'مصاريف المرافق الغازيه الحراريه': ['payment','finance'],
    'تكاليف المرافق الغازيه الحراريه': ['payment','finance'],
    'نفقات المرافق الغازيه الحراريه': ['payment','finance'],
    'مصروفات المرافق الغازيه الحراريه': ['payment','finance'],
    // R23R160: مصاريف/تكاليف/نفقات/مصروفات
    // المرافق المائية/الكهربائية (والمائية الكهربائية)
    // never matched (مصاريف المرافق الزراعية held).
    'مصاريف المرافق الماءيه': ['payment','finance'],
    'تكاليف المرافق الماءيه': ['payment','finance'],
    'نفقات المرافق الماءيه': ['payment','finance'],
    'مصروفات المرافق الماءيه': ['payment','finance'],
    'مصاريف المرافق الكهرباءيه': ['payment','finance'],
    'تكاليف المرافق الكهرباءيه': ['payment','finance'],
    'نفقات المرافق الكهرباءيه': ['payment','finance'],
    'مصروفات المرافق الكهرباءيه': ['payment','finance'],
    'مصاريف المرافق الماءيه الكهرباءيه': ['payment','finance'],
    'تكاليف المرافق الماءيه الكهرباءيه': ['payment','finance'],
    'نفقات المرافق الماءيه الكهرباءيه': ['payment','finance'],
    'مصروفات المرافق الماءيه الكهرباءيه': ['payment','finance'],
    // R23R159: مصاريف/تكاليف/نفقات/مصروفات
    // المرافق الزراعية/البيئية (والزراعية البيئية)
    // never matched (مصاريف المرافق الصناعية held).
    'مصاريف المرافق الزراعيه': ['payment','finance'],
    'تكاليف المرافق الزراعيه': ['payment','finance'],
    'نفقات المرافق الزراعيه': ['payment','finance'],
    'مصروفات المرافق الزراعيه': ['payment','finance'],
    'مصاريف المرافق البيءيه': ['payment','finance'],
    'تكاليف المرافق البيءيه': ['payment','finance'],
    'نفقات المرافق البيءيه': ['payment','finance'],
    'مصروفات المرافق البيءيه': ['payment','finance'],
    'مصاريف المرافق الزراعيه البيءيه': ['payment','finance'],
    'تكاليف المرافق الزراعيه البيءيه': ['payment','finance'],
    'نفقات المرافق الزراعيه البيءيه': ['payment','finance'],
    'مصروفات المرافق الزراعيه البيءيه': ['payment','finance'],
    // R23R158: مصاريف/تكاليف/نفقات/مصروفات
    // المرافق الصناعية/التجارية (والصناعية التجارية)
    // never matched (مصاريف المرافق العلمية held).
    'مصاريف المرافق الصناعيه': ['payment','finance'],
    'تكاليف المرافق الصناعيه': ['payment','finance'],
    'نفقات المرافق الصناعيه': ['payment','finance'],
    'مصروفات المرافق الصناعيه': ['payment','finance'],
    'مصاريف المرافق التجاريه': ['payment','finance'],
    'تكاليف المرافق التجاريه': ['payment','finance'],
    'نفقات المرافق التجاريه': ['payment','finance'],
    'مصروفات المرافق التجاريه': ['payment','finance'],
    'مصاريف المرافق الصناعيه التجاريه': ['payment','finance'],
    'تكاليف المرافق الصناعيه التجاريه': ['payment','finance'],
    'نفقات المرافق الصناعيه التجاريه': ['payment','finance'],
    'مصروفات المرافق الصناعيه التجاريه': ['payment','finance'],
    // R23R157: مصاريف/تكاليف/نفقات/مصروفات
    // المرافق العلمية/البحثية (والعلمية البحثية)
    // never matched (مصاريف المرافق التعليمية held).
    'مصاريف المرافق العلميه': ['payment','finance'],
    'تكاليف المرافق العلميه': ['payment','finance'],
    'نفقات المرافق العلميه': ['payment','finance'],
    'مصروفات المرافق العلميه': ['payment','finance'],
    'مصاريف المرافق البحثيه': ['payment','finance'],
    'تكاليف المرافق البحثيه': ['payment','finance'],
    'نفقات المرافق البحثيه': ['payment','finance'],
    'مصروفات المرافق البحثيه': ['payment','finance'],
    'مصاريف المرافق العلميه البحثيه': ['payment','finance'],
    'تكاليف المرافق العلميه البحثيه': ['payment','finance'],
    'نفقات المرافق العلميه البحثيه': ['payment','finance'],
    'مصروفات المرافق العلميه البحثيه': ['payment','finance'],
    // R23R156: مصاريف/تكاليف/نفقات/مصروفات
    // المرافق التعليمية/الإدارية (والتعليمية الإدارية)
    // never matched (مصاريف المرافق الترفيهية held).
    'مصاريف المرافق التعليميه': ['payment','finance'],
    'تكاليف المرافق التعليميه': ['payment','finance'],
    'نفقات المرافق التعليميه': ['payment','finance'],
    'مصروفات المرافق التعليميه': ['payment','finance'],
    'مصاريف المرافق الاداريه': ['payment','finance'],
    'تكاليف المرافق الاداريه': ['payment','finance'],
    'نفقات المرافق الاداريه': ['payment','finance'],
    'مصروفات المرافق الاداريه': ['payment','finance'],
    'مصاريف المرافق التعليميه الاداريه': ['payment','finance'],
    'تكاليف المرافق التعليميه الاداريه': ['payment','finance'],
    'نفقات المرافق التعليميه الاداريه': ['payment','finance'],
    'مصروفات المرافق التعليميه الاداريه': ['payment','finance'],
    // R23R155: مصاريف/تكاليف/نفقات/مصروفات
    // المرافق الترفيهية/الخدمية (والترفيهية الخدمية)
    // never matched (مصاريف المرافق الثقافية held).
    'مصاريف المرافق الترفيهيه': ['payment','finance'],
    'تكاليف المرافق الترفيهيه': ['payment','finance'],
    'نفقات المرافق الترفيهيه': ['payment','finance'],
    'مصروفات المرافق الترفيهيه': ['payment','finance'],
    'مصاريف المرافق الخدميه': ['payment','finance'],
    'تكاليف المرافق الخدميه': ['payment','finance'],
    'نفقات المرافق الخدميه': ['payment','finance'],
    'مصروفات المرافق الخدميه': ['payment','finance'],
    'مصاريف المرافق الترفيهيه الخدميه': ['payment','finance'],
    'تكاليف المرافق الترفيهيه الخدميه': ['payment','finance'],
    'نفقات المرافق الترفيهيه الخدميه': ['payment','finance'],
    'مصروفات المرافق الترفيهيه الخدميه': ['payment','finance'],
    // R23R154: مصاريف/تكاليف/نفقات/مصروفات
    // المرافق الثقافية/الاجتماعية (والثقافية الاجتماعية)
    // never matched (مصاريف المرافق الصحية held).
    'مصاريف المرافق الثقافيه': ['payment','finance'],
    'تكاليف المرافق الثقافيه': ['payment','finance'],
    'نفقات المرافق الثقافيه': ['payment','finance'],
    'مصروفات المرافق الثقافيه': ['payment','finance'],
    'مصاريف المرافق الاجتماعيه': ['payment','finance'],
    'تكاليف المرافق الاجتماعيه': ['payment','finance'],
    'نفقات المرافق الاجتماعيه': ['payment','finance'],
    'مصروفات المرافق الاجتماعيه': ['payment','finance'],
    'مصاريف المرافق الثقافيه الاجتماعيه': ['payment','finance'],
    'تكاليف المرافق الثقافيه الاجتماعيه': ['payment','finance'],
    'نفقات المرافق الثقافيه الاجتماعيه': ['payment','finance'],
    'مصروفات المرافق الثقافيه الاجتماعيه': ['payment','finance'],
    // R23R153: مصاريف/تكاليف/نفقات/مصروفات
    // المرافق الصحية/الرياضية (والصحية الرياضية)
    // never matched (مصاريف المرافق الميدانية held).
    'مصاريف المرافق الصحيه': ['payment','finance'],
    'تكاليف المرافق الصحيه': ['payment','finance'],
    'نفقات المرافق الصحيه': ['payment','finance'],
    'مصروفات المرافق الصحيه': ['payment','finance'],
    'مصاريف المرافق الرياضيه': ['payment','finance'],
    'تكاليف المرافق الرياضيه': ['payment','finance'],
    'نفقات المرافق الرياضيه': ['payment','finance'],
    'مصروفات المرافق الرياضيه': ['payment','finance'],
    'مصاريف المرافق الصحيه الرياضيه': ['payment','finance'],
    'تكاليف المرافق الصحيه الرياضيه': ['payment','finance'],
    'نفقات المرافق الصحيه الرياضيه': ['payment','finance'],
    'مصروفات المرافق الصحيه الرياضيه': ['payment','finance'],
    // R23R152: مصاريف/تكاليف/نفقات/مصروفات
    // المرافق الميدانية (والتعليمية) never matched
    // (مصاريف المنشآت الميدانية held).
    'مصاريف المرافق الميدانيه': ['payment','finance'],
    'تكاليف المرافق الميدانيه': ['payment','finance'],
    'نفقات المرافق الميدانيه': ['payment','finance'],
    'مصروفات المرافق الميدانيه': ['payment','finance'],
    'مصاريف المرافق الميدانيه التعليميه': ['payment','finance'],
    'تكاليف المرافق الميدانيه التعليميه': ['payment','finance'],
    'نفقات المرافق الميدانيه التعليميه': ['payment','finance'],
    'مصروفات المرافق الميدانيه التعليميه': ['payment','finance'],
    // R23R151: مصاريف/تكاليف/نفقات/مصروفات
    // المنشآت الميدانية (والتعليمية) never matched
    // (مصاريف المعسكرات الميدانية held).
    'مصاريف المنشات الميدانيه': ['payment','finance'],
    'تكاليف المنشات الميدانيه': ['payment','finance'],
    'نفقات المنشات الميدانيه': ['payment','finance'],
    'مصروفات المنشات الميدانيه': ['payment','finance'],
    'مصاريف المنشات الميدانيه التعليميه': ['payment','finance'],
    'تكاليف المنشات الميدانيه التعليميه': ['payment','finance'],
    'نفقات المنشات الميدانيه التعليميه': ['payment','finance'],
    'مصروفات المنشات الميدانيه التعليميه': ['payment','finance'],
    // R23R150: مصاريف/تكاليف/نفقات/مصروفات
    // المعسكرات الميدانية (والتعليمية) never matched
    // (مصاريف المخيمات الميدانية held).
    'مصاريف المعسكرات الميدانيه': ['payment','finance'],
    'تكاليف المعسكرات الميدانيه': ['payment','finance'],
    'نفقات المعسكرات الميدانيه': ['payment','finance'],
    'مصروفات المعسكرات الميدانيه': ['payment','finance'],
    'مصاريف المعسكرات الميدانيه التعليميه': ['payment','finance'],
    'تكاليف المعسكرات الميدانيه التعليميه': ['payment','finance'],
    'نفقات المعسكرات الميدانيه التعليميه': ['payment','finance'],
    'مصروفات المعسكرات الميدانيه التعليميه': ['payment','finance'],
    // R23R149: مصاريف/تكاليف/نفقات/مصروفات
    // المخيمات الميدانية (والتعليمية) never matched
    // (مصاريف النزهات الميدانية held).
    'مصاريف المخيمات الميدانيه': ['payment','finance'],
    'تكاليف المخيمات الميدانيه': ['payment','finance'],
    'نفقات المخيمات الميدانيه': ['payment','finance'],
    'مصروفات المخيمات الميدانيه': ['payment','finance'],
    'مصاريف المخيمات الميدانيه التعليميه': ['payment','finance'],
    'تكاليف المخيمات الميدانيه التعليميه': ['payment','finance'],
    'نفقات المخيمات الميدانيه التعليميه': ['payment','finance'],
    'مصروفات المخيمات الميدانيه التعليميه': ['payment','finance'],
    // R23R147: مصاريف/تكاليف/نفقات/مصروفات
    // الجولات الميدانية (والتعليمية) never matched
    // (مصاريف الرحلات الميدانية held).
    'مصاريف الجولات الميدانيه': ['payment','finance'],
    'تكاليف الجولات الميدانيه': ['payment','finance'],
    'نفقات الجولات الميدانيه': ['payment','finance'],
    'مصروفات الجولات الميدانيه': ['payment','finance'],
    'مصاريف الجولات الميدانيه التعليميه': ['payment','finance'],
    'تكاليف الجولات الميدانيه التعليميه': ['payment','finance'],
    'نفقات الجولات الميدانيه التعليميه': ['payment','finance'],
    'مصروفات الجولات الميدانيه التعليميه': ['payment','finance'],
    // R23R33: ربط الاجهزة demanded both words verbatim.
    'ربط الاجهزه': ['sync', 'devices', 'pairing'],
    // R23R36: رقم النسخة demanded both words verbatim.
    'رقم النسخه': ['version'],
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
