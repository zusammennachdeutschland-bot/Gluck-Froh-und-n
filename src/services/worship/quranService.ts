/**
 * Quran reading service (Ideas 4 + 10): surah metadata, ayah text fetch
 * with an IndexedDB cache, per-ayah audio URLs, last-read / khatma state,
 * and an ayah-by-ayah reading mode.
 *
 * Sources (free, documented):
 *  - Text: AlQuran Cloud API, edition `quran-uthmani`
 *    `GET https://api.alquran.cloud/v1/surah/{surah}/quran-uthmani`
 *    Note: in that edition the basmala is prefixed to ayah 1 of every surah
 *    except Al-Fatiha (1) and At-Tawba (9); text is returned as served.
 *  - Audio: Islamic Network CDN (verified against alquran.cloud/cdn docs)
 *    `https://cdn.islamic.network/quran/audio/128/ar.alafasy/{globalAyah}.mp3`
 *    globalAyah is 1..6236. Plain <audio> playback needs no CORS.
 *
 * Storage rules:
 *  - Ayah TEXT goes to IndexedDB only — never localStorage (essentially
 *    full on the user's device). A surah is cached whole after first fetch,
 *    so re-reading it works offline.
 *  - Reading POSITION is a tiny localStorage record (a few numbers).
 *  - No cache + no network => QuranOfflineError with an Arabic message the
 *    UI can show as-is. Nothing is fabricated offline.
 *
 * Reading-state semantics:
 *  - `lastReadGlobal` = last ayah completed, 0 = none yet, 6236 = khatma
 *    just finished (progress 100%).
 *  - The ayah-by-ayah "current" ayah is the NEXT one to read:
 *    lastReadGlobal + 1, wrapping 6236 -> 1 for a new khatma.
 *  - `markAyahRead` reads the current ayah and advances; reading 6236
 *    increments `khatmas`. `daily.count` resets on a new local day.
 */

import { normalizeDateStr } from './prayerTimes';

// Applies [pattern, replacement] pairs in order — the loop form of a long
// .replace() chain (giant chains overflow tsc's stack; see TSC-FIX D).
const applyReplacements = (
  value: string,
  replacements: ReadonlyArray<readonly [RegExp, string | ((substring: string, ...args: any[]) => string)]>,
): string => {
  let result = value;
  for (const [pattern, replacement] of replacements) {
    result = typeof replacement === 'string'
      ? result.replace(pattern, replacement)
      : result.replace(pattern, replacement);
  }
  return result;
};


// --- constants --------------------------------------------------------------

export const TOTAL_AYAHS = 6236;
export const TOTAL_SURAHS = 114;
/** Madani mushaf page count, for approximate page math only. */
export const TOTAL_PAGES = 604;
export const QURAN_TEXT_EDITION = 'quran-uthmani';
export const QURAN_AUDIO_EDITION = 'ar.alafasy';
export const QURAN_AUDIO_BITRATE = 128;
export const QURAN_READING_STORAGE_KEY = 'gluck.worship.quranReading.v1';
export const QURAN_OFFLINE_MESSAGE =
  'لا يوجد اتصال بالإنترنت، وهذه السورة غير محفوظة على الجهاز بعد. اتصل بالإنترنت مرة واحدة لتحميلها، وبعدها ستعمل دون اتصال.';

export class QuranOfflineError extends Error {
  constructor(message: string = QURAN_OFFLINE_MESSAGE) {
    super(message);
    this.name = 'QuranOfflineError';
  }
}

// --- surah metadata ---------------------------------------------------------

export type RevelationType = 'Makki' | 'Madani';

export interface SurahMeta {
  /** 1..114 */
  number: number;
  /** Arabic name without the word سورة, e.g. الفاتحة. */
  nameArabic: string;
  /** Transliterated name, e.g. Al-Fatiha. */
  nameTransliterated: string;
  ayahCount: number;
  revelation: RevelationType;
  /** Global ayah number (1-based) of this surah's first ayah. */
  firstGlobalAyah: number;
}

// [nameArabic, nameTransliterated, ayahCount, revelation] in mushaf order.
// Revelation follows the common mushaf classification (a few surahs are
// disputed in the literature, e.g. Ar-Ra'd / Ar-Rahman / Az-Zalzala).
const SURAH_TABLE: ReadonlyArray<
  readonly [string, string, number, RevelationType]
> = [
  ['الفاتحة', 'Al-Fatiha', 7, 'Makki'],
  ['البقرة', 'Al-Baqarah', 286, 'Madani'],
  ['آل عمران', 'Aal-e-Imran', 200, 'Madani'],
  ['النساء', 'An-Nisa', 176, 'Madani'],
  ['المائدة', "Al-Ma'idah", 120, 'Madani'],
  ['الأنعام', "Al-An'am", 165, 'Makki'],
  ['الأعراف', "Al-A'raf", 206, 'Makki'],
  ['الأنفال', 'Al-Anfal', 75, 'Madani'],
  ['التوبة', 'At-Tawbah', 129, 'Madani'],
  ['يونس', 'Yunus', 109, 'Makki'],
  ['هود', 'Hud', 123, 'Makki'],
  ['يوسف', 'Yusuf', 111, 'Makki'],
  ['الرعد', "Ar-Ra'd", 43, 'Madani'],
  ['إبراهيم', 'Ibrahim', 52, 'Makki'],
  ['الحجر', 'Al-Hijr', 99, 'Makki'],
  ['النحل', 'An-Nahl', 128, 'Makki'],
  ['الإسراء', 'Al-Isra', 111, 'Makki'],
  ['الكهف', 'Al-Kahf', 110, 'Makki'],
  ['مريم', 'Maryam', 98, 'Makki'],
  ['طه', 'Ta-Ha', 135, 'Makki'],
  ['الأنبياء', 'Al-Anbiya', 112, 'Makki'],
  ['الحج', 'Al-Hajj', 78, 'Madani'],
  ['المؤمنون', "Al-Mu'minun", 118, 'Makki'],
  ['النور', 'An-Nur', 64, 'Madani'],
  ['الفرقان', 'Al-Furqan', 77, 'Makki'],
  ['الشعراء', "Ash-Shu'ara", 227, 'Makki'],
  ['النمل', 'An-Naml', 93, 'Makki'],
  ['القصص', 'Al-Qasas', 88, 'Makki'],
  ['العنكبوت', 'Al-Ankabut', 69, 'Makki'],
  ['الروم', 'Ar-Rum', 60, 'Makki'],
  ['لقمان', 'Luqman', 34, 'Makki'],
  ['السجدة', 'As-Sajdah', 30, 'Makki'],
  ['الأحزاب', 'Al-Ahzab', 73, 'Madani'],
  ['سبأ', 'Saba', 54, 'Makki'],
  ['فاطر', 'Fatir', 45, 'Makki'],
  ['يس', 'Ya-Sin', 83, 'Makki'],
  ['الصافات', 'As-Saffat', 182, 'Makki'],
  ['ص', 'Sad', 88, 'Makki'],
  ['الزمر', 'Az-Zumar', 75, 'Makki'],
  ['غافر', 'Ghafir', 85, 'Makki'],
  ['فصلت', 'Fussilat', 54, 'Makki'],
  ['الشورى', 'Ash-Shura', 53, 'Makki'],
  ['الزخرف', 'Az-Zukhruf', 89, 'Makki'],
  ['الدخان', 'Ad-Dukhan', 59, 'Makki'],
  ['الجاثية', 'Al-Jathiyah', 37, 'Makki'],
  ['الأحقاف', 'Al-Ahqaf', 35, 'Makki'],
  ['محمد', 'Muhammad', 38, 'Madani'],
  ['الفتح', 'Al-Fath', 29, 'Madani'],
  ['الحجرات', 'Al-Hujurat', 18, 'Madani'],
  ['ق', 'Qaf', 45, 'Makki'],
  ['الذاريات', 'Adh-Dhariyat', 60, 'Makki'],
  ['الطور', 'At-Tur', 49, 'Makki'],
  ['النجم', 'An-Najm', 62, 'Makki'],
  ['القمر', 'Al-Qamar', 55, 'Makki'],
  ['الرحمن', 'Ar-Rahman', 78, 'Madani'],
  ['الواقعة', "Al-Waqi'ah", 96, 'Makki'],
  ['الحديد', 'Al-Hadid', 29, 'Madani'],
  ['المجادلة', 'Al-Mujadila', 22, 'Madani'],
  ['الحشر', 'Al-Hashr', 24, 'Madani'],
  ['الممتحنة', 'Al-Mumtahanah', 13, 'Madani'],
  ['الصف', 'As-Saff', 14, 'Madani'],
  ['الجمعة', "Al-Jumu'ah", 11, 'Madani'],
  ['المنافقون', 'Al-Munafiqun', 11, 'Madani'],
  ['التغابن', 'At-Taghabun', 18, 'Madani'],
  ['الطلاق', 'At-Talaq', 12, 'Madani'],
  ['التحريم', 'At-Tahrim', 12, 'Madani'],
  ['الملك', 'Al-Mulk', 30, 'Makki'],
  ['القلم', 'Al-Qalam', 52, 'Makki'],
  ['الحاقة', 'Al-Haqqah', 52, 'Makki'],
  ['المعارج', "Al-Ma'arij", 44, 'Makki'],
  ['نوح', 'Nuh', 28, 'Makki'],
  ['الجن', 'Al-Jinn', 28, 'Makki'],
  ['المزمل', 'Al-Muzzammil', 20, 'Makki'],
  ['المدثر', 'Al-Muddaththir', 56, 'Makki'],
  ['القيامة', 'Al-Qiyamah', 40, 'Makki'],
  ['الإنسان', 'Al-Insan', 31, 'Madani'],
  ['المرسلات', 'Al-Mursalat', 50, 'Makki'],
  ['النبأ', 'An-Naba', 40, 'Makki'],
  ['النازعات', "An-Nazi'at", 46, 'Makki'],
  ['عبس', 'Abasa', 42, 'Makki'],
  ['التكوير', 'At-Takwir', 29, 'Makki'],
  ['الانفطار', 'Al-Infitar', 19, 'Makki'],
  ['المطففين', 'Al-Mutaffifin', 36, 'Makki'],
  ['الانشقاق', 'Al-Inshiqaq', 25, 'Makki'],
  ['البروج', 'Al-Buruj', 22, 'Makki'],
  ['الطارق', 'At-Tariq', 17, 'Makki'],
  ['الأعلى', "Al-A'la", 19, 'Makki'],
  ['الغاشية', 'Al-Ghashiyah', 26, 'Makki'],
  ['الفجر', 'Al-Fajr', 30, 'Makki'],
  ['البلد', 'Al-Balad', 20, 'Makki'],
  ['الشمس', 'Ash-Shams', 15, 'Makki'],
  ['الليل', 'Al-Layl', 21, 'Makki'],
  ['الضحى', 'Ad-Duha', 11, 'Makki'],
  ['الشرح', 'Ash-Sharh', 8, 'Makki'],
  ['التين', 'At-Tin', 8, 'Makki'],
  ['العلق', 'Al-Alaq', 19, 'Makki'],
  ['القدر', 'Al-Qadr', 5, 'Makki'],
  ['البينة', 'Al-Bayyinah', 8, 'Madani'],
  ['الزلزلة', 'Az-Zalzalah', 8, 'Madani'],
  ['العاديات', 'Al-Adiyat', 11, 'Makki'],
  ['القارعة', "Al-Qari'ah", 11, 'Makki'],
  ['التكاثر', 'At-Takathur', 8, 'Makki'],
  ['العصر', 'Al-Asr', 3, 'Makki'],
  ['الهمزة', 'Al-Humazah', 9, 'Makki'],
  ['الفيل', 'Al-Fil', 5, 'Makki'],
  ['قريش', 'Quraysh', 4, 'Makki'],
  ['الماعون', "Al-Ma'un", 7, 'Makki'],
  ['الكوثر', 'Al-Kawthar', 3, 'Makki'],
  ['الكافرون', 'Al-Kafirun', 6, 'Makki'],
  ['النصر', 'An-Nasr', 3, 'Madani'],
  ['المسد', 'Al-Masad', 5, 'Makki'],
  ['الإخلاص', 'Al-Ikhlas', 4, 'Makki'],
  ['الفلق', 'Al-Falaq', 5, 'Makki'],
  ['الناس', 'An-Nas', 6, 'Makki'],
];

export const SURAHS: readonly SurahMeta[] = (() => {
  let nextFirst = 1;
  return SURAH_TABLE.map(([nameArabic, nameTransliterated, ayahCount, revelation], i) => {
    const meta: SurahMeta = {
      number: i + 1,
      nameArabic,
      nameTransliterated,
      ayahCount,
      revelation,
      firstGlobalAyah: nextFirst,
    };
    nextFirst += ayahCount;
    return meta;
  });
})();

export function revelationLabelArabic(revelation: RevelationType): string {
  // R23 R17: junk revelation invented 'مدنية' instead of no label.
  // R23 R35: Arabic/fullwidth/English spellings ('مكية', 'Meccan',
  // 'ｍａｋｋｉ') lost their label.
  const clean = typeof revelation === 'string'
    ? revelation.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '')
        .trim().toLowerCase() : '';
  if (['makki', 'makkah', 'meccan', 'مكي', 'مكية'].includes(clean)) return 'مكية';
  if (['madani', 'madinah', 'medinan', 'مدني', 'مدنية'].includes(clean)) return 'مدنية';
  return '';
}

// R23 R27: surah/ayah numbers arrive as strings from synced state,
// URL params and cached API payloads ('2', '٢٥٥') and threw instead
// of resolving. Accept numeric strings (Arabic/Persian digits too);
// junk still throws.
const quranInt = (v: unknown): number => {
  if (typeof v === 'number') return v;
  if (typeof v !== 'string' || !v.trim()) return NaN;
  // R23 R35: fullwidth digits ('２') resolved to NaN and threw.
  return Number(v.normalize('NFKC').trim()
    .replace(/[٠-٩۰-۹]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10)));
};

function assertSurah(surah: number): SurahMeta {
  const clean = quranInt(surah);
  const meta = SURAHS[clean - 1];
  if (!meta || !Number.isInteger(clean)) {
    throw new RangeError(`Surah must be an integer 1..${TOTAL_SURAHS}, got ${surah}`);
  }
  return meta;
}

export function getSurah(surah: number): SurahMeta {
  return assertSurah(surah);
}

// --- global <-> surah/ayah conversion ---------------------------------------

export interface SurahAyahRef {
  surah: number;
  /** 1-based ayah within the surah. */
  ayah: number;
  surahNameArabic: string;
}

export function surahAyahToGlobal(surah: number, ayah: number): number {
  const meta = assertSurah(surah);
  const cleanAyah = quranInt(ayah);
  if (!Number.isInteger(cleanAyah) || cleanAyah < 1 || cleanAyah > meta.ayahCount) {
    throw new RangeError(
      `Ayah must be an integer 1..${meta.ayahCount} for surah ${meta.number}, got ${ayah}`,
    );
  }
  return meta.firstGlobalAyah + cleanAyah - 1;
}

export function globalToSurahAyah(globalAyah: number): SurahAyahRef {
  const cleanGlobal = quranInt(globalAyah);
  if (
    !Number.isInteger(cleanGlobal) ||
    cleanGlobal < 1 ||
    cleanGlobal > TOTAL_AYAHS
  ) {
    throw new RangeError(
      `Global ayah must be an integer 1..${TOTAL_AYAHS}, got ${globalAyah}`,
    );
  }
  // Binary search for the last surah whose first ayah is <= globalAyah.
  let lo = 0;
  let hi = SURAHS.length - 1;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (SURAHS[mid].firstGlobalAyah <= cleanGlobal) lo = mid;
    else hi = mid - 1;
  }
  const meta = SURAHS[lo];
  return {
    surah: meta.number,
    ayah: cleanGlobal - meta.firstGlobalAyah + 1,
    surahNameArabic: meta.nameArabic,
  };
}

/** Approximate Madani-mushaf page (1..604) for a global ayah. */
export function approxPageForGlobalAyah(globalAyah: number): number {
  globalToSurahAyah(globalAyah); // validates range
  return Math.min(TOTAL_PAGES, Math.max(1, Math.ceil((quranInt(globalAyah) / TOTAL_AYAHS) * TOTAL_PAGES)));
}

/** Approximate pages covered by `ayahCount` ayahs (1 decimal). */
export function approxPagesForAyahCount(ayahCount: number): number {
  const clean = quranInt(ayahCount);
  if (!Number.isFinite(clean) || clean <= 0) return 0;
  // R23 R7: a corrupt daily count reported millions of pages.
  return Math.min(TOTAL_PAGES, Math.round((clean / TOTAL_AYAHS) * TOTAL_PAGES * 10) / 10);
}

// --- audio ------------------------------------------------------------------

export interface AyahAudioOptions {
  bitrate?: number;
  edition?: string;
}

/** Streaming URL for one ayah (Mishary Alafasy, 128 kbps by default). */
// R23 R9: edition/bitrate were interpolated raw — '../../etc?x=1'
// escaped the audio path. Only slug-shaped editions and known
// bitrates may reach the URL; anything else falls back to defaults.
function safeAudioEdition(edition: unknown): string {
  const clean = typeof edition === 'string' ? edition.trim() : '';
  return /^[a-z0-9][a-z0-9._-]*$/i.test(clean) ? clean : QURAN_AUDIO_EDITION;
}
function safeAudioBitrate(bitrate: unknown): number {
  const clean = quranInt(bitrate);
  return [32, 40, 48, 64, 96, 128, 192].includes(clean)
    ? clean
    : QURAN_AUDIO_BITRATE;
}

export function ayahAudioUrl(globalAyah: number, options: AyahAudioOptions = {}): string {
  globalToSurahAyah(globalAyah); // validates range
  const opts = options && typeof options === 'object' ? options : {};
  return `https://cdn.islamic.network/quran/audio/${safeAudioBitrate(opts.bitrate)}/${safeAudioEdition(opts.edition)}/${quranInt(globalAyah)}.mp3`;
}

export function surahAudioUrl(surah: number, options: AyahAudioOptions = {}): string {
  const meta = assertSurah(surah);
  const opts = options && typeof options === 'object' ? options : {};
  return `https://cdn.islamic.network/quran/audio-surah/${safeAudioBitrate(opts.bitrate)}/${safeAudioEdition(opts.edition)}/${meta.number}.mp3`;
}

// --- ayah text fetch + IndexedDB cache --------------------------------------

export interface QuranAyah {
  globalAyah: number;
  surah: number;
  /** 1-based ayah within the surah. */
  ayah: number;
  text: string;
  audioUrl: string;
}

export interface SurahText {
  surah: SurahMeta;
  ayahs: QuranAyah[];
  source: 'cache' | 'network';
}

export interface QuranCacheAdapter {
  get(key: string): Promise<unknown | null>;
  set(key: string, value: unknown): Promise<void>;
  clear?(): Promise<void>;
}

export function alQuranCloudSurahUrl(
  surah: number,
  edition: string = QURAN_TEXT_EDITION,
): string {
  const meta = assertSurah(surah);
  const cleanEdition = typeof edition === 'string' ? edition.trim() : '';
  const safeEdition = /^[a-z0-9][a-z0-9._-]*$/i.test(cleanEdition)
    ? cleanEdition
    : QURAN_TEXT_EDITION;
  return `https://api.alquran.cloud/v1/surah/${meta.number}/${safeEdition}`;
}

function cacheKey(surah: number, edition: string): string {
  const cleanEdition = typeof edition === 'string' && edition.trim()
    ? edition.trim() : QURAN_TEXT_EDITION;
  return `${cleanEdition}:${quranInt(surah)}`;
}

/**
 * Parse/validate an AlQuran Cloud surah response. Pure — throws on any
 * shape mismatch (wrong surah, wrong ayah count, empty text) so a corrupt
 * cache entry or API change can never render as Quran text.
 */
export function parseAlQuranCloudSurahResponse(
  json: unknown,
  surah: number,
): QuranAyah[] {
  const meta = assertSurah(surah);
  const data = (json as { data?: unknown } | null)?.data as
    | { number?: unknown; ayahs?: unknown }
    | undefined;
  if (!data || quranInt(data.number) !== meta.number || !Array.isArray(data.ayahs)) {
    throw new Error(`Unexpected AlQuran Cloud response for surah ${surah}`);
  }
  if (data.ayahs.length !== meta.ayahCount) {
    throw new Error(
      `Surah ${surah}: expected ${meta.ayahCount} ayahs, got ${data.ayahs.length}`,
    );
  }
  return data.ayahs.map((raw, i) => {
    const a = (raw && typeof raw === 'object' ? raw : {}) as { number?: unknown; numberInSurah?: unknown; text?: unknown };
    const ayah = i + 1;
    const globalAyah = meta.firstGlobalAyah + i;
    if (
      quranInt(a.numberInSurah) !== ayah ||
      quranInt(a.number) !== globalAyah ||
      typeof a.text !== 'string' ||
      !a.text.trim()
    ) {
      throw new Error(`Surah ${surah} ayah ${ayah}: malformed ayah record`);
    }
    return { globalAyah, surah: meta.number, ayah, text: a.text, audioUrl: ayahAudioUrl(globalAyah) };
  });
}

const IDB_NAME = 'gluck-worship-quran';
const IDB_STORE = 'surahs';

/** IndexedDB-backed cache. Every operation resolves null/no-ops on failure
 *  (private mode, quota) instead of throwing into the reading UI. */
export function createIndexedDbQuranCache(): QuranCacheAdapter {
  const open = (): Promise<IDBDatabase | null> =>
    new Promise((resolve) => {
      try {
        if (typeof indexedDB === 'undefined') return resolve(null);
        const req = indexedDB.open(IDB_NAME, 1);
        req.onupgradeneeded = () => {
          if (!req.result.objectStoreNames.contains(IDB_STORE)) {
            req.result.createObjectStore(IDB_STORE);
          }
        };
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => resolve(null);
        req.onblocked = () => resolve(null);
      } catch {
        resolve(null);
      }
    });

  const run = async <T>(
    mode: IDBTransactionMode,
    op: (store: IDBObjectStore) => IDBRequest<T>,
  ): Promise<T | null> => {
    const db = await open();
    if (!db) return null;
    return new Promise((resolve) => {
      try {
        const req = op(db.transaction(IDB_STORE, mode).objectStore(IDB_STORE));
        req.onsuccess = () => resolve(req.result ?? null);
        req.onerror = () => resolve(null);
      } catch {
        resolve(null);
      } finally {
        db.close();
      }
    });
  };

  return {
    get: (key) => run('readonly', (s) => s.get(key)),
    set: async (key, value) => {
      await run('readwrite', (s) => s.put(value, key));
    },
    clear: async () => {
      await run('readwrite', (s) => s.clear());
    },
  };
}

let sharedCache: QuranCacheAdapter | null = null;
function defaultCache(): QuranCacheAdapter {
  sharedCache ??= createIndexedDbQuranCache();
  return sharedCache;
}

export const QURAN_FETCH_TIMEOUT_MS = 15000;
/** Pass3 P3-3: a hung/blocked IndexedDB read must not freeze the
 * load before the (already timed-out) network fetch even starts. */
export const QURAN_CACHE_TIMEOUT_MS = 3000;
/** Army28 Quran cache expiry: cached surah text never expired, so a
 * corrected edition/corrupt-but-parseable entry rendered forever.
 * Entries are wrapped {cachedAt,payload}; older than this refetch
 * (offline fallback keeps the stale copy rather than nothing). */
export const QURAN_CACHE_TTL_MS = 90 * 24 * 60 * 60 * 1000;

export function wrapQuranCacheEntry(payload: unknown, now: number = Date.now()): unknown {
  return { cachedAt: now, payload };
}

/** Unwrap a cache entry. Legacy raw payloads (pre-expiry) count as
 * fresh once and are rewrapped by the caller. */
export function unwrapQuranCacheEntry(
  entry: unknown, now: number = Date.now(),
): { payload: unknown; fresh: boolean; legacy: boolean } | null {
  if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null;
  const r = entry as { cachedAt?: unknown; payload?: unknown };
  // R23 R31: a string/ISO/Arabic-digit cachedAt (synced cache) fell
  // into the legacy branch — the wrapper itself became the payload
  // and read fresh forever, so the surah text never refetched.
  const cachedAtMs = typeof r.cachedAt === 'number' ? r.cachedAt
    : typeof r.cachedAt === 'string' && r.cachedAt.trim()
      ? (() => {
          const digits = r.cachedAt.trim()
            .replace(/[٠-٩۰-۹]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10));
          const asNum = Number(digits);
          return Number.isFinite(asNum) && asNum > 0 ? asNum : Date.parse(digits);
        })()
      : NaN;
  if ('payload' in r && (typeof r.cachedAt === 'number'
    || (typeof r.cachedAt === 'string' && r.cachedAt.trim()))) {
    // R23 R15: an undefined payload unwrapped as a usable entry; a
    // NaN clock must read stale, never fresh.
    if (r.payload === undefined || r.payload === null) return null;
    return {
      payload: r.payload,
      fresh: Number.isFinite(cachedAtMs) && Number.isFinite(now)
        && now - cachedAtMs < QURAN_CACHE_TTL_MS
        && cachedAtMs <= now,
      legacy: false,
    };
  }
  return { payload: entry, fresh: true, legacy: true };
}

export interface FetchSurahOptions {
  edition?: string;
  /** Abort the network fetch after this long (review20 P3-11). */
  timeoutMs?: number;
  /** Injectable for tests; defaults to global fetch. */
  fetchFn?: typeof fetch;
  /** Injectable for tests; defaults to the IndexedDB cache. Pass null to disable caching. */
  cache?: QuranCacheAdapter | null;
  /** Skip the cache read (still writes the fresh copy). */
  forceRefresh?: boolean;
  /** Give up on the cache read after this long (pass3 P3-3). */
  cacheTimeoutMs?: number;
}

// Pass4 P3-8: in-flight dedupe. The Quran section fetches the browsed
// surah and the current ayah concurrently; when they are the same
// surah (the normal entry case) both missed cache together = two
// identical network fetches + two IndexedDB writes. Concurrent calls
// for the same cache key now share one promise. Fetch/cache identity
// is part of the key so injected test doubles never cross-contaminate.
const inFlightSurahs = new Map<string, Promise<SurahText>>();
const identityIds = new WeakMap<object, number>();
let nextIdentityId = 1;
function identityId(obj: object | null | undefined): string {
  if (!obj) return 'none';
  let id = identityIds.get(obj);
  if (id === undefined) {
    id = nextIdentityId++;
    identityIds.set(obj, id);
  }
  return String(id);
}

/**
 * Ayahs of one surah: IndexedDB cache first, then the free API (caching the
 * raw response). Throws QuranOfflineError when neither is available.
 */
export async function fetchSurahAyahs(
  surah: number,
  options: FetchSurahOptions = {},
): Promise<SurahText> {
  assertSurah(surah);
  const edition = options.edition ?? QURAN_TEXT_EDITION;
  const cache = options.cache === undefined ? defaultCache() : options.cache;
  const dedupeKey = [
    cacheKey(surah, edition),
    options.forceRefresh ? 'refresh' : 'normal',
    identityId(cache),
    identityId(options.fetchFn),
  ].join('|');
  const existing = inFlightSurahs.get(dedupeKey);
  if (existing) return existing;
  const promise = fetchSurahAyahsInternal(surah, options)
    .finally(() => {
      if (inFlightSurahs.get(dedupeKey) === promise) {
        inFlightSurahs.delete(dedupeKey);
      }
    });
  inFlightSurahs.set(dedupeKey, promise);
  return promise;
}

async function fetchSurahAyahsInternal(
  surah: number,
  options: FetchSurahOptions = {},
): Promise<SurahText> {
  const meta = assertSurah(surah);
  const edition = options.edition ?? QURAN_TEXT_EDITION;
  const cache = options.cache === undefined ? defaultCache() : options.cache;
  const key = cacheKey(surah, edition);
  let staleFallback: QuranAyah[] | null = null;

  if (cache && !options.forceRefresh) {
    const cached = await Promise.race([
      cache.get(key).catch(() => null),
      new Promise<null>((resolve) => {
        setTimeout(() => resolve(null),
          options.cacheTimeoutMs ?? QURAN_CACHE_TIMEOUT_MS);
      }),
    ]);
    const unwrapped = unwrapQuranCacheEntry(cached);
    if (unwrapped?.fresh) {
      try {
        const ayahs = parseAlQuranCloudSurahResponse(unwrapped.payload, surah);
        if (unwrapped.legacy) {
          // Stamp legacy entries so the TTL starts now.
          void cache.set(key, wrapQuranCacheEntry(unwrapped.payload)).catch(() => undefined);
        }
        return { surah: meta, ayahs, source: 'cache' };
      } catch {
        // Corrupt/stale cache entry: fall through to the network.
      }
    } else if (unwrapped) {
      // Expired: try the network below, but keep the stale text as
      // the offline fallback instead of showing nothing.
      try {
        staleFallback = parseAlQuranCloudSurahResponse(unwrapped.payload, surah);
      } catch { /* corrupt expired entry: no fallback */ }
    }
  }

  const fetchFn = options.fetchFn ?? (typeof fetch !== 'undefined' ? fetch : null);
  if (!fetchFn) throw new QuranOfflineError();
  let json: unknown;
  // Review20 P3-11: a hung network used to leave "بيحمّل…" forever.
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller
    ? setTimeout(() => controller.abort(), options.timeoutMs ?? QURAN_FETCH_TIMEOUT_MS)
    : null;
  try {
    const res = await fetchFn(
      alQuranCloudSurahUrl(surah, edition),
      controller ? { signal: controller.signal } : undefined,
    );
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    json = await res.json();
  } catch {
    if (staleFallback) return { surah: meta, ayahs: staleFallback, source: 'cache' };
    throw new QuranOfflineError();
  } finally {
    if (timer) clearTimeout(timer);
  }
  let ayahs: QuranAyah[];
  try {
    ayahs = parseAlQuranCloudSurahResponse(json, surah);
  } catch {
    // Fix165 K (team17 P3-3): a malformed 200 (API shape change —
    // the scenario parse validation anticipates) must fall back to
    // the expired-but-valid cached text like a fetch failure does,
    // not block reading while good text sits on the device.
    if (staleFallback) return { surah: meta, ayahs: staleFallback, source: 'cache' };
    // Parse/validation failures surface in Arabic, never raw English.
    throw new QuranOfflineError(
      'وصلت بيانات غير سليمة من مصدر القرآن. جرّب تاني بعد شوية.',
    );
  }
  // Cache write must not delay already-fetched text (hung IndexedDB).
  if (cache) void cache.set(key, wrapQuranCacheEntry(json)).catch(() => undefined);
  return { surah: meta, ayahs, source: 'network' };
}

/** One ayah's text (via its surah, so the whole surah gets cached). */
export async function fetchAyah(
  globalAyah: number,
  options: FetchSurahOptions = {},
): Promise<QuranAyah> {
  const ref = globalToSurahAyah(globalAyah);
  const { ayahs } = await fetchSurahAyahs(ref.surah, options);
  return ayahs[ref.ayah - 1];
}

export async function clearQuranTextCache(
  cache: QuranCacheAdapter = defaultCache(),
): Promise<void> {
  await cache.clear?.().catch(() => undefined);
}

// --- last-read / khatma / ayah-by-ayah state --------------------------------

export interface QuranReadingState {
  version: 1;
  /** Last ayah completed: 0 = none, 1..6236. */
  lastReadGlobal: number;
  /** Completed khatmas (full readings). */
  khatmas: number;
  daily: {
    /** Cairo `YYYY-MM-DD` the count belongs to. */
    date: string;
    /** Ayahs marked read that day. */
    count: number;
  };
  updatedAt: string | null;
}

export interface KhatmaProgress {
  /** Ayahs completed in the current khatma (= lastReadGlobal). */
  position: number;
  total: number;
  /** 0–100, one decimal. */
  percent: number;
  remaining: number;
  khatmas: number;
  /** Next ayah to read in ayah-by-ayah mode (wraps 6236 -> 1). */
  currentGlobalAyah: number;
  current: SurahAyahRef;
  dailyCount: number;
  /** Approximate pages read today (dailyCount scaled to 604 pages). */
  pagesTodayApprox: number;
  /** Approximate mushaf page of the current ayah. */
  currentPageApprox: number;
}

export interface QuranStorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** Cairo day (review20 P3-12): daily wird count shares the race day. */
function localDateKey(now: Date): string {
  // Review23 R5: invalid Date produced 'NaN-NaN-NaN' as the day key
  // (azkarProgress already guards this; quran did not).
  if (!(now instanceof Date) || !Number.isFinite(now.getTime())) now = new Date();
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Cairo', year: 'numeric', month: '2-digit', day: '2-digit',
    }).format(now);
  } catch {
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${now.getFullYear()}-${m}-${d}`;
  }
}

export function emptyQuranReadingState(now: Date = new Date()): QuranReadingState {
  return {
    version: 1,
    lastReadGlobal: 0,
    khatmas: 0,
    daily: { date: localDateKey(now), count: 0 },
    updatedAt: null,
  };
}

/** Coerce stored JSON into a valid state; a new day resets only the daily count. */
export function normalizeQuranReadingState(
  raw: unknown,
  now: Date = new Date(),
): QuranReadingState {
  const today = localDateKey(now);
  if (!raw || typeof raw !== 'object') return emptyQuranReadingState(now);
  const r = raw as Partial<QuranReadingState>;
  // R23 R25: string counts ('100') reset the khatma position to 0,
  // a padded daily date reset today's count, and an epoch updatedAt
  // was dropped.
  // R23 R33: Arabic/fullwidth digit counts ('٦٢٣٦') read NaN and
  // reset the khatma to 0; an Arabic-digit daily date reset the
  // wird. Booleans are not counts.
  const foldDigits = (v: string): string => v.normalize('NFKC')
    .replace(/[٠-٩۰-۹]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10));
  const clampInt = (v: unknown, min: number, max: number): number => {
    // R23 R41: grouped position ('٦٬٢٣٦') read NaN and reset the khatma.
    const grouped = (s: string): string => {
      // R23 R44: '(6236)' / '6236 مرة' position reset.
      const t = applyReplacements(foldDigits(s).trim(), [
        [/^(?:ألف|الف)(?:\s+(?:مرة|مرات))?\.?$/, '1000'],
        // R48
        [/^(اثنان وعشرون مليارا ونصف|zweiundzwanzigeinhalb milliarden|اثنان وعشرون تريليونا|zweiundzwanzig billionen|١٨٫٥ مليار|18٫5 مليار|18\.5 مليار|18,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'اثنان وعشرون مليارا ونصف': '22500000000', 'zweiundzwanzigeinhalb milliarden': '22500000000', 'اثنان وعشرون تريليونا': '22000000000000', 'zweiundzwanzig billionen': '22000000000000', '١٨٫٥ مليار': '18500000000', '18٫5 مليار': '18500000000', '18.5 مليار': '18500000000', '18,5 مليار': '18500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R77
        [/^(ثلاثة وعشرون مليارا ونصف|dreiundzwanzigeinhalb milliarden|ثلاثة وعشرون تريليونا|dreiundzwanzig billionen|١٩٫٥ مليار|19٫5 مليار|19\.5 مليار|19,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'ثلاثة وعشرون مليارا ونصف': '23500000000', 'dreiundzwanzigeinhalb milliarden': '23500000000', 'ثلاثة وعشرون تريليونا': '23000000000000', 'dreiundzwanzig billionen': '23000000000000', '١٩٫٥ مليار': '19500000000', '19٫5 مليار': '19500000000', '18.5 مليار': '19500000000', '19,5 مليار': '19500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R78
        [/^(أربعة وعشرون مليارا ونصف|vierundzwanzigeinhalb milliarden|أربعة وعشرون تريليونا|vierundzwanzig billionen|٢٠٫٥ مليار|20٫5 مليار|20\.5 مليار|20,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'أربعة وعشرون مليارا ونصف': '24500000000', 'vierundzwanzigeinhalb milliarden': '24500000000', 'أربعة وعشرون تريليونا': '24000000000000', 'vierundzwanzig billionen': '24000000000000', '٢٠٫٥ مليار': '20500000000', '20٫5 مليار': '20500000000', '20.5 مليار': '20500000000', '20,5 مليار': '20500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R79
        [/^(ستة وعشرون مليارا ونصف|sechsundzwanzigeinhalb milliarden|ستة وعشرون تريليونا|sechsundzwanzig billionen|٢٢٫٥ مليار|22٫5 مليار|22\.5 مليار|22,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'ستة وعشرون مليارا ونصف': '26500000000', 'sechsundzwanzigeinhalb milliarden': '26500000000', 'ستة وعشرون تريليونا': '26000000000000', 'sechsundzwanzig billionen': '26000000000000', '٢٢٫٥ مليار': '22500000000', '22٫5 مليار': '22500000000', '22.5 مليار': '22500000000', '22,5 مليار': '22500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R81
        [/^(سبعة وعشرون مليارا ونصف|siebenundzwanzigeinhalb milliarden|سبعة وعشرون تريليونا|siebenundzwanzig billionen|٢٣٫٥ مليار|23٫5 مليار|23\.5 مليار|23,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'سبعة وعشرون مليارا ونصف': '27500000000', 'siebenundzwanzigeinhalb milliarden': '27500000000', 'سبعة وعشرون تريليونا': '27000000000000', 'siebenundzwanzig billionen': '27000000000000', '٢٣٫٥ مليار': '23500000000', '23٫5 مليار': '23500000000', '22.5 مليار': '23500000000', '23,5 مليار': '23500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R82
        [/^(ثمانية وعشرون مليارا ونصف|تمانية وعشرون مليارا ونصف|achtundzwanzigeinhalb milliarden|ثمانية وعشرون تريليونا|تمانية وعشرون تريليونا|achtundzwanzig billionen|٢٤٫٥ مليار|24٫5 مليار|24\.5 مليار|24,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'ثمانية وعشرون مليارا ونصف': '28500000000', 'تمانية وعشرون مليارا ونصف': '28500000000', 'achtundzwanzigeinhalb milliarden': '28500000000', 'ثمانية وعشرون تريليونا': '28000000000000', 'تمانية وعشرون تريليونا': '28000000000000', 'achtundzwanzig billionen': '28000000000000', '٢٤٫٥ مليار': '24500000000', '24٫5 مليار': '24500000000', '24.5 مليار': '24500000000', '24,5 مليار': '24500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R83
        [/^(تسعة وعشرون مليارا ونصف|neunundzwanzigeinhalb milliarden|تسعة وعشرون تريليونا|neunundzwanzig billionen|٢٥٫٥ مليار|25٫5 مليار|25\.5 مليار|25,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'تسعة وعشرون مليارا ونصف': '29500000000', 'neunundzwanzigeinhalb milliarden': '29500000000', 'تسعة وعشرون تريليونا': '29000000000000', 'neunundzwanzig billionen': '29000000000000', '٢٥٫٥ مليار': '25500000000', '25٫5 مليار': '25500000000', '25.5 مليار': '25500000000', '25,5 مليار': '25500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R84
        [/^(تلاتين مليارا ونصف|ثلاثون مليارا ونصف|dreißigeinhalb milliarden|تلاتين تريليونا|ثلاثون تريليونا|dreißig billionen|٢٦٫٥ مليار|26٫5 مليار|26\.5 مليار|26,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'تلاتين مليارا ونصف': '30500000000', 'ثلاثون مليارا ونصف': '30500000000', 'dreißigeinhalb milliarden': '30500000000', 'تلاتين تريليونا': '30000000000000', 'ثلاثون تريليونا': '30000000000000', 'dreißig billionen': '30000000000000', '٢٦٫٥ مليار': '26500000000', '26٫5 مليار': '26500000000', '26.5 مليار': '26500000000', '26,5 مليار': '26500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R85
        [/^(واحد وتلاتين مليارا ونصف|واحد وثلاثون مليارا ونصف|einunddreißigeinhalb milliarden|واحد وتلاتين تريليونا|واحد وثلاثون تريليونا|einunddreißig billionen|٢٧٫٥ مليار|27٫5 مليار|27\.5 مليار|27,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'واحد وتلاتين مليارا ونصف': '31500000000', 'واحد وثلاثون مليارا ونصف': '31500000000', 'einunddreißigeinhalb milliarden': '31500000000', 'واحد وتلاتين تريليونا': '31000000000000', 'واحد وثلاثون تريليونا': '31000000000000', 'einunddreißig billionen': '31000000000000', '٢٧٫٥ مليار': '27500000000', '27٫5 مليار': '27500000000', '27.5 مليار': '27500000000', '27,5 مليار': '27500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R86
        [/^(اتنين وتلاتين مليارا ونصف|اثنان وثلاثون مليارا ونصف|zweiunddreißigeinhalb milliarden|اتنين وتلاتين تريليونا|اثنان وثلاثون تريليونا|zweiunddreißig billionen|٢٨٫٥ مليار|28٫5 مليار|28\.5 مليار|28,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'اتنين وتلاتين مليارا ونصف': '32500000000', 'اثنان وثلاثون مليارا ونصف': '32500000000', 'zweiunddreißigeinhalb milliarden': '32500000000', 'اتنين وتلاتين تريليونا': '32000000000000', 'اثنان وثلاثون تريليونا': '32000000000000', 'zweiunddreißig billionen': '32000000000000', '٢٨٫٥ مليار': '28500000000', '28٫5 مليار': '28500000000', '28.5 مليار': '28500000000', '28,5 مليار': '28500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R87
        [/^(سبعة وتلاتين مليارا ونصف|سبعة وثلاثون مليارا ونصف|siebenunddreißigeinhalb milliarden|سبعة وتلاتين تريليونا|سبعة وثلاثون تريليونا|siebenunddreißig billionen|٣٣٫٥ مليار|33٫5 مليار|33\.5 مليار|33,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'سبعة وتلاتين مليارا ونصف': '37500000000', 'سبعة وثلاثون مليارا ونصف': '37500000000', 'siebenunddreißigeinhalb milliarden': '37500000000', 'سبعة وتلاتين تريليونا': '37000000000000', 'سبعة وثلاثون تريليونا': '37000000000000', 'siebenunddreißig billionen': '37000000000000', '٣٣٫٥ مليار': '33500000000', '33٫5 مليار': '33500000000', '33.5 مليار': '33500000000', '33,5 مليار': '33500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R92
        [/^(تمانية وتلاتين مليارا ونصف|ثمانية وثلاثون مليارا ونصف|achtunddreißigeinhalb milliarden|تمانية وتلاتين تريليونا|ثمانية وثلاثون تريليونا|achtunddreißig billionen|٣٤٫٥ مليار|34٫5 مليار|34\.5 مليار|34,5 مليار|٣٨٫٥ مليار|38٫5 مليار|38\.5 مليار|38,5 مليار|تسعة وتلاتين مليارا ونصف|تسعة وثلاثون مليارا ونصف|neununddreißigeinhalb milliarden|تسعة وتلاتين تريليونا|تسعة وثلاثون تريليونا|neununddreißig billionen|٣٩٫٥ مليار|39٫5 مليار|39\.5 مليار|39,5 مليار|أربعين مليارا ونصف|أربعون مليارا ونصف|vierzigeinhalb milliarden|أربعين تريليونا|أربعون تريليونا|vierzig billionen|٤٠٫٥ مليار|40٫5 مليار|40\.5 مليار|40,5 مليار|واحد وأربعين مليارا ونصف|واحد وأربعون مليارا ونصف|einundvierzigeinhalb milliarden|واحد وأربعين تريليونا|واحد وأربعون تريليونا|einundvierzig billionen|٤١٫٥ مليار|41٫5 مليار|41\.5 مليار|41,5 مليار|اتنين وأربعين مليارا ونصف|اتنين وأربعون مليارا ونصف|اثنان وأربعون مليارا ونصف|zweiundvierzigeinhalb milliarden|اتنين وأربعين تريليونا|اتنين وأربعون تريليونا|اثنان وأربعون تريليونا|zweiundvierzig billionen|٤٢٫٥ مليار|42٫5 مليار|42\.5 مليار|42,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'تمانية وتلاتين مليارا ونصف': '38500000000', 'ثمانية وثلاثون مليارا ونصف': '38500000000', 'achtunddreißigeinhalb milliarden': '38500000000', 'تمانية وتلاتين تريليونا': '38000000000000', 'ثمانية وثلاثون تريليونا': '38000000000000', 'achtunddreißig billionen': '38000000000000', '٣٤٫٥ مليار': '34500000000', '34٫5 مليار': '34500000000', '34.5 مليار': '34500000000', '34,5 مليار': '34500000000', '٣٨٫٥ مليار': '38500000000', '38٫5 مليار': '38500000000', '38.5 مليار': '38500000000', '38,5 مليار': '38500000000', 'تسعة وتلاتين مليارا ونصف': '39500000000', 'تسعة وثلاثون مليارا ونصف': '39500000000', 'neununddreißigeinhalb milliarden': '39500000000', 'تسعة وتلاتين تريليونا': '39000000000000', 'تسعة وثلاثون تريليونا': '39000000000000', 'neununddreißig billionen': '39000000000000', '٣٩٫٥ مليار': '39500000000', '39٫5 مليار': '39500000000', '39.5 مليار': '39500000000', '39,5 مليار': '39500000000', 'أربعين مليارا ونصف': '40500000000', 'أربعون مليارا ونصف': '40500000000', 'vierzigeinhalb milliarden': '40500000000', 'أربعين تريليونا': '40000000000000', 'أربعون تريليونا': '40000000000000', 'vierzig billionen': '40000000000000', '٤٠٫٥ مليار': '40500000000', '40٫5 مليار': '40500000000', '40.5 مليار': '40500000000', '40,5 مليار': '40500000000', 'واحد وأربعين مليارا ونصف': '41500000000', 'واحد وأربعون مليارا ونصف': '41500000000', 'einundvierzigeinhalb milliarden': '41500000000', 'واحد وأربعين تريليونا': '41000000000000', 'واحد وأربعون تريليونا': '41000000000000', 'einundvierzig billionen': '41000000000000', '٤١٫٥ مليار': '41500000000', '41٫5 مليار': '41500000000', '41.5 مليار': '41500000000', '41,5 مليار': '41500000000', 'اتنين وأربعين مليارا ونصف': '42500000000', 'اتنين وأربعون مليارا ونصف': '42500000000', 'اثنان وأربعون مليارا ونصف': '42500000000', 'zweiundvierzigeinhalb milliarden': '42500000000', 'اتنين وأربعين تريليونا': '42000000000000', 'اتنين وأربعون تريليونا': '42000000000000', 'اثنان وأربعون تريليونا': '42000000000000', 'zweiundvierzig billionen': '42000000000000', '٤٢٫٥ مليار': '42500000000', '42٫5 مليار': '42500000000', '42.5 مليار': '42500000000', '42,5 مليار': '42500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R93
        [/^(تلاتة وأربعين مليارا ونصف|تلاتة وأربعون مليارا ونصف|ثلاثة وأربعون مليارا ونصف|ثلاثة وأربعين مليارا ونصف|dreiundvierzigeinhalb milliarden|تلاتة وأربعين تريليونا|ثلاثة وأربعون تريليونا|dreiundvierzig billionen|٤٣٫٥ مليار|43٫5 مليار|43\.5 مليار|43,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'تلاتة وأربعين مليارا ونصف': '43500000000', 'تلاتة وأربعون مليارا ونصف': '43500000000', 'ثلاثة وأربعون مليارا ونصف': '43500000000', 'ثلاثة وأربعين مليارا ونصف': '43500000000', 'dreiundvierzigeinhalb milliarden': '43500000000', 'تلاتة وأربعين تريليونا': '43000000000000', 'ثلاثة وأربعون تريليونا': '43000000000000', 'dreiundvierzig billionen': '43000000000000', '٤٣٫٥ مليار': '43500000000', '43٫5 مليار': '43500000000', '43.5 مليار': '43500000000', '43,5 مليار': '43500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R98: تلاتة وأربعين مليارا ونصف 43.5B
        [/^(أربعة وأربعين مليارا ونصف|أربعة وأربعون مليارا ونصف|اربعة وأربعون مليارا ونصف|اربعة وأربعين مليارا ونصف|vierundvierzigeinhalb milliarden|أربعة وأربعين تريليونا|أربعة وأربعون تريليونا|vierundvierzig billionen|٤٤٫٥ مليار|44٫5 مليار|44\.5 مليار|44,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'أربعة وأربعين مليارا ونصف': '44500000000', 'أربعة وأربعون مليارا ونصف': '44500000000', 'اربعة وأربعون مليارا ونصف': '44500000000', 'اربعة وأربعين مليارا ونصف': '44500000000', 'vierundvierzigeinhalb milliarden': '44500000000', 'أربعة وأربعين تريليونا': '44000000000000', 'أربعة وأربعون تريليونا': '44000000000000', 'vierundvierzig billionen': '44000000000000', '٤٤٫٥ مليار': '44500000000', '44٫5 مليار': '44500000000', '44.5 مليار': '44500000000', '44,5 مليار': '44500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R99
        [/^(خمسة وأربعين مليارا ونصف|خمسة وأربعون مليارا ونصف|خمسه وأربعون مليارا ونصف|خمسه وأربعين مليارا ونصف|fünfundvierzigeinhalb milliarden|خمسة وأربعين تريليونا|خمسة وأربعون تريليونا|fünfundvierzig billionen|٤٥٫٥ مليار|45٫5 مليار|45\.5 مليار|45,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'خمسة وأربعين مليارا ونصف': '45500000000', 'خمسة وأربعون مليارا ونصف': '45500000000', 'خمسه وأربعون مليارا ونصف': '45500000000', 'خمسه وأربعين مليارا ونصف': '45500000000', 'fünfundvierzigeinhalb milliarden': '45500000000', 'خمسة وأربعين تريليونا': '45000000000000', 'خمسة وأربعون تريليونا': '45000000000000', 'fünfundvierzig billionen': '45000000000000', '٤٥٫٥ مليار': '45500000000', '45٫5 مليار': '45500000000', '45.5 مليار': '45500000000', '45,5 مليار': '45500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R100
        [/^(ستة وأربعين مليارا ونصف|ستة وأربعون مليارا ونصف|سته وأربعون مليارا ونصف|سته وأربعين مليارا ونصف|sechsundvierzigeinhalb milliarden|ستة وأربعين تريليونا|ستة وأربعون تريليونا|sechsundvierzig billionen|٤٦٫٥ مليار|46٫5 مليار|46\.5 مليار|46,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'ستة وأربعين مليارا ونصف': '46500000000', 'ستة وأربعون مليارا ونصف': '46500000000', 'سته وأربعون مليارا ونصف': '46500000000', 'سته وأربعين مليارا ونصف': '46500000000', 'sechsundvierzigeinhalb milliarden': '46500000000', 'ستة وأربعين تريليونا': '46000000000000', 'ستة وأربعون تريليونا': '46000000000000', 'sechsundvierzig billionen': '46000000000000', '٤٦٫٥ مليار': '46500000000', '46٫5 مليار': '46500000000', '46.5 مليار': '46500000000', '46,5 مليار': '46500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R101
        [/^(سبعة وأربعين مليارا ونصف|سبعة وأربعون مليارا ونصف|سبعه وأربعون مليارا ونصف|سبعه وأربعين مليارا ونصف|siebenundvierzigeinhalb milliarden|سبعة وأربعين تريليونا|سبعة وأربعون تريليونا|siebenundvierzig billionen|٤٧٫٥ مليار|47٫5 مليار|47\.5 مليار|47,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'سبعة وأربعين مليارا ونصف': '47500000000', 'سبعة وأربعون مليارا ونصف': '47500000000', 'سبعه وأربعون مليارا ونصف': '47500000000', 'سبعه وأربعين مليارا ونصف': '47500000000', 'siebenundvierzigeinhalb milliarden': '47500000000', 'سبعة وأربعين تريليونا': '47000000000000', 'سبعة وأربعون تريليونا': '47000000000000', 'siebenundvierzig billionen': '47000000000000', '٤٧٫٥ مليار': '47500000000', '47٫5 مليار': '47500000000', '47.5 مليار': '47500000000', '47,5 مليار': '47500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R102
        [/^(تمانية وأربعين مليارا ونصف|ثمانية وأربعين مليارا ونصف|ثمانية وأربعون مليارا ونصف|ثمانيه وأربعون مليارا ونصف|ثمانيه وأربعين مليارا ونصف|achtundvierzigeinhalb milliarden|تمانية وأربعين تريليونا|ثمانية وأربعين تريليونا|ثمانية وأربعون تريليونا|achtundvierzig billionen|٤٨٫٥ مليار|48٫5 مليار|48\.5 مليار|48,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'تمانية وأربعين مليارا ونصف': '48500000000', 'ثمانية وأربعين مليارا ونصف': '48500000000', 'ثمانية وأربعون مليارا ونصف': '48500000000', 'ثمانيه وأربعون مليارا ونصف': '48500000000', 'ثمانيه وأربعين مليارا ونصف': '48500000000', 'achtundvierzigeinhalb milliarden': '48500000000', 'تمانية وأربعين تريليونا': '48000000000000', 'ثمانية وأربعين تريليونا': '48000000000000', 'ثمانية وأربعون تريليونا': '48000000000000', 'achtundvierzig billionen': '48000000000000', '٤٨٫٥ مليار': '48500000000', '48٫5 مليار': '48500000000', '48.5 مليار': '48500000000', '48,5 مليار': '48500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R103
        [/^(تسعة وأربعين مليارا ونصف|تسعة وأربعون مليارا ونصف|تسعه وأربعون مليارا ونصف|تسعه وأربعين مليارا ونصف|neunundvierzigeinhalb milliarden|تسعة وأربعين تريليونا|تسعة وأربعون تريليونا|neunundvierzig billionen|٤٩٫٥ مليار|49٫5 مليار|49\.5 مليار|49,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'تسعة وأربعين مليارا ونصف': '49500000000', 'تسعة وأربعون مليارا ونصف': '49500000000', 'تسعه وأربعون مليارا ونصف': '49500000000', 'تسعه وأربعين مليارا ونصف': '49500000000', 'neunundvierzigeinhalb milliarden': '49500000000', 'تسعة وأربعين تريليونا': '49000000000000', 'تسعة وأربعون تريليونا': '49000000000000', 'neunundvierzig billionen': '49000000000000', '٤٩٫٥ مليار': '49500000000', '49٫5 مليار': '49500000000', '49.5 مليار': '49500000000', '49,5 مليار': '49500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R104
        [/^(خمسين مليارا ونصف|خمسون مليارا ونصف|خمسون مليارا ونصف|خمسين مليارا ونصف|fünfzigeinhalb milliarden|خمسين تريليونا|خمسون تريليونا|fünfzig billionen|٥٠٫٥ مليار|50٫5 مليار|50\.5 مليار|50,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'خمسون مليارا ونصف': '50500000000', 'خمسين مليارا ونصف': '50500000000', 'fünfzigeinhalb milliarden': '50500000000', 'خمسين تريليونا': '50000000000000', 'خمسون تريليونا': '50000000000000', 'fünfzig billionen': '50000000000000', '٥٠٫٥ مليار': '50500000000', '50٫5 مليار': '50500000000', '49.5 مليار': '50500000000', '50,5 مليار': '50500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R105
        [/^(اتنين وخمسين مليارا ونصف|اثنان وخمسون مليارا ونصف|zweiundfünfzigeinhalb milliarden|اتنين وخمسين تريليونا|اثنان وخمسون تريليونا|zweiundfünfzig billionen|٥٢٫٥ مليار|52٫5 مليار|52\.5 مليار|52,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'اتنين وخمسين مليارا ونصف': '52500000000', 'اثنان وخمسون مليارا ونصف': '52500000000', 'zweiundfünfzigeinhalb milliarden': '52500000000', 'اتنين وخمسين تريليونا': '52000000000000', 'اثنان وخمسون تريليونا': '52000000000000', 'zweiundfünfzig billionen': '52000000000000', '٥٢٫٥ مليار': '52500000000', '52٫5 مليار': '52500000000', '51.5 مليار': '52500000000', '52,5 مليار': '52500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R107
        [/^(تلاتة وخمسين مليارا ونصف|ثلاثة وخمسون مليارا ونصف|dreiundfünfzigeinhalb milliarden|تلاتة وخمسين تريليونا|ثلاثة وخمسون تريليونا|dreiundfünfzig billionen|٥٣٫٥ مليار|53٫5 مليار|53\.5 مليار|53,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'تلاتة وخمسين مليارا ونصف': '53500000000', 'ثلاثة وخمسون مليارا ونصف': '53500000000', 'dreiundfünfzigeinhalb milliarden': '53500000000', 'تلاتة وخمسين تريليونا': '53000000000000', 'ثلاثة وخمسون تريليونا': '53000000000000', 'dreiundfünfzig billionen': '53000000000000', '٥٣٫٥ مليار': '53500000000', '53٫5 مليار': '53500000000', '51.5 مليار': '53500000000', '53,5 مليار': '53500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R108
        [/^(أربعة وخمسين مليارا ونصف|أربعة وخمسون مليارا ونصف|vierundfünfzigeinhalb milliarden|أربعة وخمسين تريليونا|أربعة وخمسون تريليونا|vierundfünfzig billionen|٥٤٫٥ مليار|54٫5 مليار|54\.5 مليار|54,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'أربعة وخمسين مليارا ونصف': '54500000000', 'أربعة وخمسون مليارا ونصف': '54500000000', 'vierundfünfzigeinhalb milliarden': '54500000000', 'أربعة وخمسين تريليونا': '54000000000000', 'أربعة وخمسون تريليونا': '54000000000000', 'vierundfünfzig billionen': '54000000000000', '٥٤٫٥ مليار': '54500000000', '54٫5 مليار': '54500000000', '54.5 مليار': '54500000000', '54,5 مليار': '54500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R109
        [/^(خمسة وخمسين مليارا ونصف|خمسة وخمسون مليارا ونصف|fünfundfünfzigeinhalb milliarden|خمسة وخمسين تريليونا|خمسة وخمسون تريليونا|fünfundfünfzig billionen|٥٥٫٥ مليار|55٫5 مليار|55\.5 مليار|55,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'خمسة وخمسين مليارا ونصف': '55500000000', 'خمسة وخمسون مليارا ونصف': '55500000000', 'fünfundfünfzigeinhalb milliarden': '55500000000', 'خمسة وخمسين تريليونا': '55000000000000', 'خمسة وخمسون تريليونا': '55000000000000', 'fünfundfünfzig billionen': '55000000000000', '٥٥٫٥ مليار': '55500000000', '55٫5 مليار': '55500000000', '55.5 مليار': '55500000000', '55,5 مليار': '55500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R110
        [/^(ستة وخمسين مليارا ونصف|ستة وخمسون مليارا ونصف|sechsundfünfzigeinhalb milliarden|ستة وخمسين تريليونا|ستة وخمسون تريليونا|sechsundfünfzig billionen|٥٦٫٥ مليار|56٫5 مليار|56\.5 مليار|56,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'ستة وخمسين مليارا ونصف': '56500000000', 'ستة وخمسون مليارا ونصف': '56500000000', 'sechsundfünfzigeinhalb milliarden': '56500000000', 'ستة وخمسين تريليونا': '56000000000000', 'ستة وخمسون تريليونا': '56000000000000', 'sechsundfünfzig billionen': '56000000000000', '٥٦٫٥ مليار': '56500000000', '56٫5 مليار': '56500000000', '56.5 مليار': '56500000000', '56,5 مليار': '56500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R111
        [/^(سبعة وخمسين مليارا ونصف|سبعة وخمسون مليارا ونصف|siebenundfünfzigeinhalb milliarden|سبعة وخمسين تريليونا|سبعة وخمسون تريليونا|siebenundfünfzig billionen|٥٧٫٥ مليار|57٫5 مليار|57\.5 مليار|57,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'سبعة وخمسين مليارا ونصف': '57500000000', 'سبعة وخمسون مليارا ونصف': '57500000000', 'siebenundfünfzigeinhalb milliarden': '57500000000', 'سبعة وخمسين تريليونا': '57000000000000', 'سبعة وخمسون تريليونا': '57000000000000', 'siebenundfünfzig billionen': '57000000000000', '٥٧٫٥ مليار': '57500000000', '57٫5 مليار': '57500000000', '57.5 مليار': '57500000000', '57,5 مليار': '57500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R112
        [/^(تمانية وخمسين مليارا ونصف|ثمانية وخمسين مليارا ونصف|ثمانية وخمسون مليارا ونصف|achtundfünfzigeinhalb milliarden|تمانية وخمسين تريليونا|ثمانية وخمسين تريليونا|ثمانية وخمسون تريليونا|achtundfünfzig billionen|٥٨٫٥ مليار|58٫5 مليار|58\.5 مليار|58,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'تمانية وخمسين مليارا ونصف': '58500000000', 'ثمانية وخمسين مليارا ونصف': '58500000000', 'ثمانية وخمسون مليارا ونصف': '58500000000', 'achtundfünfzigeinhalb milliarden': '58500000000', 'تمانية وخمسين تريليونا': '58000000000000', 'ثمانية وخمسين تريليونا': '58000000000000', 'ثمانية وخمسون تريليونا': '58000000000000', 'achtundfünfzig billionen': '58000000000000', '٥٨٫٥ مليار': '58500000000', '58٫5 مليار': '58500000000', '58.5 مليار': '58500000000', '58,5 مليار': '58500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R113
        [/^(تسعة وخمسين مليارا ونصف|تسعة وخمسون مليارا ونصف|neunundfünfzigeinhalb milliarden|تسعة وخمسين تريليونا|تسعة وخمسون تريليونا|neunundfünfzig billionen|٥٩٫٥ مليار|59٫5 مليار|59\.5 مليار|59,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'تسعة وخمسين مليارا ونصف': '59500000000', 'تسعة وخمسون مليارا ونصف': '59500000000', 'neunundfünfzigeinhalb milliarden': '59500000000', 'تسعة وخمسين تريليونا': '59000000000000', 'تسعة وخمسون تريليونا': '59000000000000', 'neunundfünfzig billionen': '59000000000000', '٥٩٫٥ مليار': '59500000000', '59٫5 مليار': '59500000000', '59.5 مليار': '59500000000', '59,5 مليار': '59500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R114
        [/^(ستين مليارا ونصف|ستون مليارا ونصف|sechzigeinhalb milliarden|ستين تريليونا|ستون تريليونا|sechzig billionen|٦٠٫٥ مليار|60٫5 مليار|59\.5 مليار|60,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'ستين مليارا ونصف': '60500000000', 'ستون مليارا ونصف': '60500000000', 'sechzigeinhalb milliarden': '60500000000', 'ستين تريليونا': '60000000000000', 'ستون تريليونا': '60000000000000', 'sechzig billionen': '60000000000000', '٦٠٫٥ مليار': '60500000000', '60٫5 مليار': '60500000000', '60.5 مليار': '60500000000', '60,5 مليار': '60500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R115
        [/^(واحد وستين مليارا ونصف|واحد وستون مليارا ونصف|einundsechzigeinhalb milliarden|واحد وستين تريليونا|واحد وستون تريليونا|einundsechzig billionen|٦١٫٥ مليار|61٫5 مليار|61\.5 مليار|61,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'واحد وستين مليارا ونصف': '61500000000', 'واحد وستون مليارا ونصف': '61500000000', 'einundsechzigeinhalb milliarden': '61500000000', 'واحد وستين تريليونا': '61000000000000', 'واحد وستون تريليونا': '61000000000000', 'einundsechzig billionen': '61000000000000', '٦١٫٥ مليار': '61500000000', '61٫5 مليار': '61500000000', '61.5 مليار': '61500000000', '61,5 مليار': '61500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R116
        [/^(تلاتة وستين مليارا ونصف|ثلاثة وستين مليارا ونصف|ثلاثة وستون مليارا ونصف|dreiundsechzigeinhalb milliarden|تلاتة وستين تريليونا|ثلاثة وستين تريليونا|ثلاثة وستون تريليونا|dreiundsechzig billionen|٦٣٫٥ مليار|63٫5 مليار|63\.5 مليار|63,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'تلاتة وستين مليارا ونصف': '63500000000', 'ثلاثة وستين مليارا ونصف': '63500000000', 'ثلاثة وستون مليارا ونصف': '63500000000', 'dreiundsechzigeinhalb milliarden': '63500000000', 'تلاتة وستين تريليونا': '63000000000000', 'ثلاثة وستين تريليونا': '63000000000000', 'ثلاثة وستون تريليونا': '63000000000000', 'dreiundsechzig billionen': '63000000000000', '٦٣٫٥ مليار': '63500000000', '63٫5 مليار': '63500000000', '63.5 مليار': '63500000000', '63,5 مليار': '63500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R118
        [/^(اربعة وستين مليارا ونصف|أربعة وستين مليارا ونصف|أربعة وستون مليارا ونصف|vierundsechzigeinhalb milliarden|اربعة وستين تريليونا|أربعة وستين تريليونا|أربعة وستون تريليونا|vierundsechzig billionen|٦٤٫٥ مليار|64٫5 مليار|63\.5 مليار|64,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'اربعة وستين مليارا ونصف': '64500000000', 'أربعة وستين مليارا ونصف': '64500000000', 'أربعة وستون مليارا ونصف': '64500000000', 'vierundsechzigeinhalb milliarden': '64500000000', 'اربعة وستين تريليونا': '64000000000000', 'أربعة وستين تريليونا': '64000000000000', 'أربعة وستون تريليونا': '64000000000000', 'vierundsechzig billionen': '64000000000000', '٦٤٫٥ مليار': '64500000000', '64٫5 مليار': '64500000000', '64.5 مليار': '64500000000', '64,5 مليار': '64500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R119
        [/^(خمسة وستين مليارا ونصف|خمسة وستون مليارا ونصف|fünfundsechzigeinhalb milliarden|خمسة وستين تريليونا|خمسة وستون تريليونا|fünfundsechzig billionen|٦٥٫٥ مليار|65٫5 مليار|65\.5 مليار|65,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'خمسة وستين مليارا ونصف': '65500000000', 'خمسة وستون مليارا ونصف': '65500000000', 'fünfundsechzigeinhalb milliarden': '65500000000', 'خمسة وستين تريليونا': '65000000000000', 'خمسة وستون تريليونا': '65000000000000', 'fünfundsechzig billionen': '65000000000000', '٦٥٫٥ مليار': '65500000000', '65٫5 مليار': '65500000000', '65.5 مليار': '65500000000', '65,5 مليار': '65500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R120
        [/^(ستة وستين مليارا ونصف|ستة وستون مليارا ونصف|sechsundsechzigeinhalb milliarden|ستة وستين تريليونا|ستة وستون تريليونا|sechsundsechzig billionen|٦٦٫٥ مليار|66٫5 مليار|66\.5 مليار|66,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'ستة وستين مليارا ونصف': '66500000000', 'ستة وستون مليارا ونصف': '66500000000', 'sechsundsechzigeinhalb milliarden': '66500000000', 'ستة وستين تريليونا': '66000000000000', 'ستة وستون تريليونا': '66000000000000', 'sechsundsechzig billionen': '66000000000000', '٦٦٫٥ مليار': '66500000000', '66٫5 مليار': '66500000000', '66.5 مليار': '66500000000', '66,5 مليار': '66500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R121
        [/^(سبعة وستين مليارا ونصف|سبعة وستون مليارا ونصف|siebenundsechzigeinhalb milliarden|سبعة وستين تريليونا|سبعة وستون تريليونا|siebenundsechzig billionen|٦٧٫٥ مليار|67٫5 مليار|67\.5 مليار|67,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'سبعة وستين مليارا ونصف': '67500000000', 'سبعة وستون مليارا ونصف': '67500000000', 'siebenundsechzigeinhalb milliarden': '67500000000', 'سبعة وستين تريليونا': '67000000000000', 'سبعة وستون تريليونا': '67000000000000', 'siebenundsechzig billionen': '67000000000000', '٦٧٫٥ مليار': '67500000000', '67٫5 مليار': '67500000000', '66.5 مليار': '67500000000', '67,5 مليار': '67500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R122
        [/^(ثمانية وستين مليارا ونصف|ثمانية وستون مليارا ونصف|achtundsechzigeinhalb milliarden|ثمانية وستين تريليونا|ثمانية وستون تريليونا|achtundsechzig billionen|٦٨٫٥ مليار|68٫5 مليار|68\.5 مليار|68,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'ثمانية وستين مليارا ونصف': '68500000000', 'ثمانية وستون مليارا ونصف': '68500000000', 'achtundsechzigeinhalb milliarden': '68500000000', 'ثمانية وستين تريليونا': '68000000000000', 'ثمانية وستون تريليونا': '68000000000000', 'achtundsechzig billionen': '68000000000000', '٦٨٫٥ مليار': '68500000000', '68٫5 مليار': '68500000000', '68.5 مليار': '68500000000', '68,5 مليار': '68500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R123
        [/^(تسعة وستين مليارا ونصف|تسعة وستون مليارا ونصف|neunundsechzigeinhalb milliarden|تسعة وستين تريليونا|تسعة وستون تريليونا|neunundsechzig billionen|٦٩٫٥ مليار|69٫5 مليار|69\.5 مليار|69,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'تسعة وستين مليارا ونصف': '69500000000', 'تسعة وستون مليارا ونصف': '69500000000', 'neunundsechzigeinhalb milliarden': '69500000000', 'تسعة وستين تريليونا': '69000000000000', 'تسعة وستون تريليونا': '69000000000000', 'neunundsechzig billionen': '69000000000000', '٦٩٫٥ مليار': '69500000000', '69٫5 مليار': '69500000000', '69.5 مليار': '69500000000', '69,5 مليار': '69500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R124
        [/^(سبعين مليارا ونصف|سبعون مليارا ونصف|siebzigeinhalb milliarden|سبعين تريليونا|سبعون تريليونا|siebzig billionen|٧٠٫٥ مليار|70٫5 مليار|70\.5 مليار|70,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'سبعين مليارا ونصف': '70500000000', 'سبعون مليارا ونصف': '70500000000', 'siebzigeinhalb milliarden': '70500000000', 'سبعين تريليونا': '70000000000000', 'سبعون تريليونا': '70000000000000', 'siebzig billionen': '70000000000000', '٧٠٫٥ مليار': '70500000000', '70٫5 مليار': '70500000000', '70.5 مليار': '70500000000', '70,5 مليار': '70500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R125
        [/^(واحد وسبعين مليارا ونصف|واحد وسبعون مليارا ونصف|einundsiebzigeinhalb milliarden|واحد وسبعين تريليونا|واحد وسبعون تريليونا|einundsiebzig billionen|٧١٫٥ مليار|71٫5 مليار|71\.5 مليار|71,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'واحد وسبعين مليارا ونصف': '71500000000', 'واحد وسبعون مليارا ونصف': '71500000000', 'einundsiebzigeinhalb milliarden': '71500000000', 'واحد وسبعين تريليونا': '71000000000000', 'واحد وسبعون تريليونا': '71000000000000', 'einundsiebzig billionen': '71000000000000', '٧١٫٥ مليار': '71500000000', '71٫5 مليار': '71500000000', '71.5 مليار': '71500000000', '71,5 مليار': '71500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R126
        [/^(اثنين وسبعين مليارا ونصف|اثنان وسبعون مليارا ونصف|zweiundsiebzigeinhalb milliarden|اثنين وسبعين تريليونا|اثنان وسبعون تريليونا|zweiundsiebzig billionen|٧٢٫٥ مليار|72٫5 مليار|72\.5 مليار|72,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'اثنين وسبعين مليارا ونصف': '72500000000', 'اثنان وسبعون مليارا ونصف': '72500000000', 'zweiundsiebzigeinhalb milliarden': '72500000000', 'اثنين وسبعين تريليونا': '72000000000000', 'اثنان وسبعون تريليونا': '72000000000000', 'zweiundsiebzig billionen': '72000000000000', '٧٢٫٥ مليار': '72500000000', '72٫5 مليار': '72500000000', '72.5 مليار': '72500000000', '72,5 مليار': '72500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R127
        [/^(ثلاثة وسبعين مليارا ونصف|ثلاثة وسبعون مليارا ونصف|dreiundsiebzigeinhalb milliarden|ثلاثة وسبعين تريليونا|ثلاثة وسبعون تريليونا|dreiundsiebzig billionen|٧٣٫٥ مليار|73٫5 مليار|73\.5 مليار|73,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'ثلاثة وسبعين مليارا ونصف': '73500000000', 'ثلاثة وسبعون مليارا ونصف': '73500000000', 'dreiundsiebzigeinhalb milliarden': '73500000000', 'ثلاثة وسبعين تريليونا': '73000000000000', 'ثلاثة وسبعون تريليونا': '73000000000000', 'dreiundsiebzig billionen': '73000000000000', '٧٣٫٥ مليار': '73500000000', '73٫5 مليار': '73500000000', '73.5 مليار': '73500000000', '73,5 مليار': '73500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R128
        [/^(أربعة وسبعين مليارا ونصف|أربعة وسبعون مليارا ونصف|vierundsiebzigeinhalb milliarden|أربعة وسبعين تريليونا|أربعة وسبعون تريليونا|vierundsiebzig billionen|٧٤٫٥ مليار|74٫5 مليار|74\.5 مليار|74,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'أربعة وسبعين مليارا ونصف': '74500000000', 'أربعة وسبعون مليارا ونصف': '74500000000', 'vierundsiebzigeinhalb milliarden': '74500000000', 'أربعة وسبعين تريليونا': '74000000000000', 'أربعة وسبعون تريليونا': '74000000000000', 'vierundsiebzig billionen': '74000000000000', '٧٤٫٥ مليار': '74500000000', '74٫5 مليار': '74500000000', '74.5 مليار': '74500000000', '74,5 مليار': '74500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R129
        [/^(خمسة وسبعين مليارا ونصف|خمسة وسبعون مليارا ونصف|fünfundsiebzigeinhalb milliarden|خمسة وسبعين تريليونا|خمسة وسبعون تريليونا|fünfundsiebzig billionen|٧٥٫٥ مليار|75٫5 مليار|75\.5 مليار|75,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'خمسة وسبعين مليارا ونصف': '75500000000', 'خمسة وسبعون مليارا ونصف': '75500000000', 'fünfundsiebzigeinhalb milliarden': '75500000000', 'خمسة وسبعين تريليونا': '75000000000000', 'خمسة وسبعون تريليونا': '75000000000000', 'fünfundsiebzig billionen': '75000000000000', '٧٥٫٥ مليار': '75500000000', '75٫5 مليار': '75500000000', '74.5 مليار': '75500000000', '75,5 مليار': '75500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R130
        [/^(ستة وسبعين مليارا ونصف|ستة وسبعون مليارا ونصف|sechsundsiebzigeinhalb milliarden|ستة وسبعين تريليونا|ستة وسبعون تريليونا|sechsundsiebzig billionen|٧٦٫٥ مليار|76٫5 مليار|76\.5 مليار|76,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'ستة وسبعين مليارا ونصف': '76500000000', 'ستة وسبعون مليارا ونصف': '76500000000', 'sechsundsiebzigeinhalb milliarden': '76500000000', 'ستة وسبعين تريليونا': '76000000000000', 'ستة وسبعون تريليونا': '76000000000000', 'sechsundsiebzig billionen': '76000000000000', '٧٦٫٥ مليار': '76500000000', '76٫5 مليار': '76500000000', '76.5 مليار': '76500000000', '76,5 مليار': '76500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R131
        [/^(سبعة وسبعين مليارا ونصف|سبعة وسبعون مليارا ونصف|siebenundsiebzigeinhalb milliarden|سبعة وسبعين تريليونا|سبعة وسبعون تريليونا|siebenundsiebzig billionen|٧٧٫٥ مليار|77٫5 مليار|76\.5 مليار|77,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'سبعة وسبعين مليارا ونصف': '77500000000', 'سبعة وسبعون مليارا ونصف': '77500000000', 'siebenundsiebzigeinhalb milliarden': '77500000000', 'سبعة وسبعين تريليونا': '77000000000000', 'سبعة وسبعون تريليونا': '77000000000000', 'siebenundsiebzig billionen': '77000000000000', '٧٧٫٥ مليار': '77500000000', '77٫5 مليار': '77500000000', '77.5 مليار': '77500000000', '77,5 مليار': '77500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R132
        [/^(ثمانية وسبعين مليارا ونصف|ثمانية وسبعون مليارا ونصف|achtundsiebzigeinhalb milliarden|ثمانية وسبعين تريليونا|ثمانية وسبعون تريليونا|achtundsiebzig billionen|٧٨٫٥ مليار|78٫5 مليار|78\.5 مليار|78,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'ثمانية وسبعين مليارا ونصف': '78500000000', 'ثمانية وسبعون مليارا ونصف': '78500000000', 'achtundsiebzigeinhalb milliarden': '78500000000', 'ثمانية وسبعين تريليونا': '78000000000000', 'ثمانية وسبعون تريليونا': '78000000000000', 'achtundsiebzig billionen': '78000000000000', '٧٨٫٥ مليار': '78500000000', '78٫5 مليار': '78500000000', '78.5 مليار': '78500000000', '78,5 مليار': '78500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R133
        [/^(تسعة وسبعين مليارا ونصف|تسعة وسبعون مليارا ونصف|neunundsiebzigeinhalb milliarden|تسعة وسبعين تريليونا|تسعة وسبعون تريليونا|neunundsiebzig billionen|٧٩٫٥ مليار|79٫5 مليار|79\.5 مليار|79,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'تسعة وسبعين مليارا ونصف': '79500000000', 'تسعة وسبعون مليارا ونصف': '79500000000', 'neunundsiebzigeinhalb milliarden': '79500000000', 'تسعة وسبعين تريليونا': '79000000000000', 'تسعة وسبعون تريليونا': '79000000000000', 'neunundsiebzig billionen': '79000000000000', '٧٩٫٥ مليار': '79500000000', '79٫5 مليار': '79500000000', '79.5 مليار': '79500000000', '79,5 مليار': '79500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R134
        [/^(ثمانين مليارا ونصف|ثمانون مليارا ونصف|achtzigeinhalb milliarden|ثمانين تريليونا|ثمانون تريليونا|achtzig billionen|٨٠٫٥ مليار|80٫5 مليار|80\.5 مليار|80,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'ثمانين مليارا ونصف': '80500000000', 'ثمانون مليارا ونصف': '80500000000', 'achtzigeinhalb milliarden': '80500000000', 'ثمانين تريليونا': '80000000000000', 'ثمانون تريليونا': '80000000000000', 'achtzig billionen': '80000000000000', '٨٠٫٥ مليار': '80500000000', '80٫5 مليار': '80500000000', '80.5 مليار': '80500000000', '80,5 مليار': '80500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R135
        [/^(واحد وثمانين مليارا ونصف|واحد وثمانون مليارا ونصف|إحدى وثمانين مليارا ونصف|einundachtzigeinhalb milliarden|واحد وثمانين تريليونا|واحد وثمانون تريليونا|einundachtzig billionen|٨١٫٥ مليار|81٫5 مليار|81\.5 مليار|81,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'واحد وثمانين مليارا ونصف': '81500000000', 'واحد وثمانون مليارا ونصف': '81500000000', 'إحدى وثمانين مليارا ونصف': '81500000000', 'einundachtzigeinhalb milliarden': '81500000000', 'واحد وثمانين تريليونا': '81000000000000', 'واحد وثمانون تريليونا': '81000000000000', 'einundachtzig billionen': '81000000000000', '٨١٫٥ مليار': '81500000000', '81٫5 مليار': '81500000000', '81.5 مليار': '81500000000', '81,5 مليار': '81500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R136
        [/^(اثنين وثمانين مليارا ونصف|اثنان وثمانون مليارا ونصف|اثنتين وثمانين مليارا ونصف|zweiundachtzigeinhalb milliarden|اثنين وثمانين تريليونا|اثنان وثمانون تريليونا|zweiundachtzig billionen|٨٢٫٥ مليار|82٫5 مليار|82\.5 مليار|82,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'اثنين وثمانين مليارا ونصف': '82500000000', 'اثنان وثمانون مليارا ونصف': '82500000000', 'اثنتين وثمانين مليارا ونصف': '82500000000', 'zweiundachtzigeinhalb milliarden': '82500000000', 'اثنين وثمانين تريليونا': '82000000000000', 'اثنان وثمانون تريليونا': '82000000000000', 'zweiundachtzig billionen': '82000000000000', '٨٢٫٥ مليار': '82500000000', '82٫5 مليار': '82500000000', '82.5 مليار': '82500000000', '82,5 مليار': '82500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R137
        [/^(ثلاثة وثمانين مليارا ونصف|ثلاثة وثمانون مليارا ونصف|ثلاث وثمانين مليارا ونصف|dreiundachtzigeinhalb milliarden|ثلاثة وثمانين تريليونا|ثلاثة وثمانون تريليونا|dreiundachtzig billionen|٨٣٫٥ مليار|83٫5 مليار|83\.5 مليار|83,5 مليار|أربعة وثمانين مليارا ونصف|أربعة وثمانون مليارا ونصف|أربع وثمانين مليارا ونصف|vierundachtzigeinhalb milliarden|أربعة وثمانين تريليونا|أربعة وثمانون تريليونا|vierundachtzig billionen|٨٤٫٥ مليار|84٫5 مليار|84\.5 مليار|84,5 مليار|خمسة وثمانين مليارا ونصف|خمسة وثمانون مليارا ونصف|خمس وثمانين مليارا ونصف|fünfundachtzigeinhalb milliarden|خمسة وثمانين تريليونا|خمسة وثمانون تريليونا|fünfundachtzig billionen|٨٥٫٥ مليار|85٫5 مليار|85\.5 مليار|85,5 مليار|ستة وثمانين مليارا ونصف|ستة وثمانون مليارا ونصف|ست وثمانين مليارا ونصف|sechsundachtzigeinhalb milliarden|ستة وثمانين تريليونا|ستة وثمانون تريليونا|sechsundachtzig billionen|٨٦٫٥ مليار|86٫5 مليار|86\.5 مليار|86,5 مليار|سبعة وثمانين مليارا ونصف|سبعة وثمانون مليارا ونصف|سبع وثمانين مليارا ونصف|siebenundachtzigeinhalb milliarden|سبعة وثمانين تريليونا|سبعة وثمانون تريليونا|siebenundachtzig billionen|٨٧٫٥ مليار|87٫5 مليار|87\.5 مليار|87,5 مليار|ثمانية وثمانين مليارا ونصف|ثمانية وثمانون مليارا ونصف|ثمان وثمانين مليارا ونصف|achtundachtzigeinhalb milliarden|ثمانية وثمانين تريليونا|ثمانية وثمانون تريليونا|achtundachtzig billionen|٨٨٫٥ مليار|88٫5 مليار|88\.5 مليار|88,5 مليار|تسعة وثمانين مليارا ونصف|تسعة وثمانون مليارا ونصف|تسع وثمانين مليارا ونصف|neunundachtzigeinhalb milliarden|تسعة وثمانين تريليونا|تسعة وثمانون تريليونا|neunundachtzig billionen|٨٩٫٥ مليار|89٫5 مليار|89\.5 مليار|89,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'ثلاثة وثمانين مليارا ونصف': '83500000000', 'ثلاثة وثمانون مليارا ونصف': '83500000000', 'ثلاث وثمانين مليارا ونصف': '83500000000', 'dreiundachtzigeinhalb milliarden': '83500000000', 'ثلاثة وثمانين تريليونا': '83000000000000', 'ثلاثة وثمانون تريليونا': '83000000000000', 'dreiundachtzig billionen': '83000000000000', '٨٣٫٥ مليار': '83500000000', '83٫5 مليار': '83500000000', '82.5 مليار': '83500000000', '83,5 مليار': '83500000000', 'أربعة وثمانين مليارا ونصف': '84500000000', 'أربعة وثمانون مليارا ونصف': '84500000000', 'أربع وثمانين مليارا ونصف': '84500000000', 'vierundachtzigeinhalb milliarden': '84500000000', 'أربعة وثمانين تريليونا': '84000000000000', 'أربعة وثمانون تريليونا': '84000000000000', 'vierundachtzig billionen': '84000000000000', '٨٤٫٥ مليار': '84500000000', '84٫5 مليار': '84500000000', '84.5 مليار': '84500000000', '84,5 مليار': '84500000000', 'خمسة وثمانين مليارا ونصف': '85500000000', 'خمسة وثمانون مليارا ونصف': '85500000000', 'خمس وثمانين مليارا ونصف': '85500000000', 'fünfundachtzigeinhalb milliarden': '85500000000', 'خمسة وثمانين تريليونا': '85000000000000', 'خمسة وثمانون تريليونا': '85000000000000', 'fünfundachtzig billionen': '85000000000000', '٨٥٫٥ مليار': '85500000000', '85٫5 مليار': '85500000000', '85.5 مليار': '85500000000', '85,5 مليار': '85500000000', 'ستة وثمانين مليارا ونصف': '86500000000', 'ستة وثمانون مليارا ونصف': '86500000000', 'ست وثمانين مليارا ونصف': '86500000000', 'sechsundachtzigeinhalb milliarden': '86500000000', 'ستة وثمانين تريليونا': '86000000000000', 'ستة وثمانون تريليونا': '86000000000000', 'sechsundachtzig billionen': '86000000000000', '٨٦٫٥ مليار': '86500000000', '86٫5 مليار': '86500000000', '86.5 مليار': '86500000000', '86,5 مليار': '86500000000', 'سبعة وثمانين مليارا ونصف': '87500000000', 'سبعة وثمانون مليارا ونصف': '87500000000', 'سبع وثمانين مليارا ونصف': '87500000000', 'siebenundachtzigeinhalb milliarden': '87500000000', 'سبعة وثمانين تريليونا': '87000000000000', 'سبعة وثمانون تريليونا': '87000000000000', 'siebenundachtzig billionen': '87000000000000', '٨٧٫٥ مليار': '87500000000', '87٫5 مليار': '87500000000', '87.5 مليار': '87500000000', '87,5 مليار': '87500000000', 'ثمانية وثمانين مليارا ونصف': '88500000000', 'ثمانية وثمانون مليارا ونصف': '88500000000', 'ثمان وثمانين مليارا ونصف': '88500000000', 'achtundachtzigeinhalb milliarden': '88500000000', 'ثمانية وثمانين تريليونا': '88000000000000', 'ثمانية وثمانون تريليونا': '88000000000000', 'achtundachtzig billionen': '88000000000000', '٨٨٫٥ مليار': '88500000000', '88٫5 مليار': '88500000000', '88.5 مليار': '88500000000', '88,5 مليار': '88500000000', 'تسعة وثمانين مليارا ونصف': '89500000000', 'تسعة وثمانون مليارا ونصف': '89500000000', 'تسع وثمانين مليارا ونصف': '89500000000', 'neunundachtzigeinhalb milliarden': '89500000000', 'تسعة وثمانين تريليونا': '89000000000000', 'تسعة وثمانون تريليونا': '89000000000000', 'neunundachtzig billionen': '89000000000000', '٨٩٫٥ مليار': '89500000000', '89٫5 مليار': '89500000000', '89.5 مليار': '89500000000', '89,5 مليار': '89500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R138+R143+R144
        [/^(تسعين مليارا ونصف|تسعون مليارا ونصف|neunzigeinhalb milliarden|تسعين تريليونا|تسعون تريليونا|neunzig billionen|٩٠٫٥ مليار|90٫5 مليار|90\.5 مليار|90,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'تسعين مليارا ونصف': '90500000000', 'تسعون مليارا ونصف': '90500000000', 'neunzigeinhalb milliarden': '90500000000', 'تسعين تريليونا': '90000000000000', 'تسعون تريليونا': '90000000000000', 'neunzig billionen': '90000000000000', '٩٠٫٥ مليار': '90500000000', '90٫5 مليار': '90500000000', '90.5 مليار': '90500000000', '90,5 مليار': '90500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R145
        [/^(واحد وتسعين مليارا ونصف|واحد وتسعون مليارا ونصف|إحدى وتسعين مليارا ونصف|einundneunzigeinhalb milliarden|واحد وتسعين تريليونا|واحد وتسعون تريليونا|einundneunzig billionen|٩١٫٥ مليار|91٫5 مليار|91\.5 مليار|91,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'واحد وتسعين مليارا ونصف': '91500000000', 'واحد وتسعون مليارا ونصف': '91500000000', 'إحدى وتسعين مليارا ونصف': '91500000000', 'einundneunzigeinhalb milliarden': '91500000000', 'واحد وتسعين تريليونا': '91000000000000', 'واحد وتسعون تريليونا': '91000000000000', 'einundneunzig billionen': '91000000000000', '٩١٫٥ مليار': '91500000000', '91٫5 مليار': '91500000000', '91.5 مليار': '91500000000', '91,5 مليار': '91500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R146
        [/^(اثنان وتسعين مليارا ونصف|اثنان وتسعون مليارا ونصف|اثنين وتسعين مليارا ونصف|اتنين وتسعين مليارا ونصف|اثنتان وتسعين مليارا ونصف|اثنتين وتسعين مليارا ونصف|zweiundneunzigeinhalb milliarden|اثنان وتسعين تريليونا|اثنان وتسعون تريليونا|اثنين وتسعين تريليونا|اتنين وتسعين تريليونا|اثنتان وتسعين تريليونا|اثنتين وتسعين تريليونا|zweiundneunzig billionen|٩٢٫٥ مليار|92٫5 مليار|92\.5 مليار|92,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'اثنان وتسعين مليارا ونصف': '92500000000', 'اثنان وتسعون مليارا ونصف': '92500000000', 'اثنين وتسعين مليارا ونصف': '92500000000', 'اتنين وتسعين مليارا ونصف': '92500000000', 'اثنتان وتسعين مليارا ونصف': '92500000000', 'اثنتين وتسعين مليارا ونصف': '92500000000', 'zweiundneunzigeinhalb milliarden': '92500000000', 'اثنان وتسعين تريليونا': '92000000000000', 'اثنان وتسعون تريليونا': '92000000000000', 'اثنين وتسعين تريليونا': '92000000000000', 'اتنين وتسعين تريليونا': '92000000000000', 'اثنتان وتسعين تريليونا': '92000000000000', 'اثنتين وتسعين تريليونا': '92000000000000', 'zweiundneunzig billionen': '92000000000000', '٩٢٫٥ مليار': '92500000000', '92٫5 مليار': '92500000000', '92.5 مليار': '92500000000', '92,5 مليار': '92500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R147
        [/^(ثلاثة وتسعين مليارا ونصف|ثلاثة وتسعون مليارا ونصف|ثلاث وتسعين مليارا ونصف|تلاتة وتسعين مليارا ونصف|ثلاث وتسعون مليارا ونصف|ثلاثة وتسعين مليارا ونصف|dreiundneunzigeinhalb milliarden|ثلاثة وتسعين تريليونا|ثلاثة وتسعون تريليونا|ثلاث وتسعين تريليونا|تلاتة وتسعين تريليونا|ثلاث وتسعون تريليونا|ثلاثة وتسعين تريليونا|dreiundneunzig billionen|٩٣٫٥ مليار|93٫5 مليار|93\.5 مليار|93,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'ثلاثة وتسعون مليارا ونصف': '93500000000', 'ثلاث وتسعين مليارا ونصف': '93500000000', 'تلاتة وتسعين مليارا ونصف': '93500000000', 'ثلاث وتسعون مليارا ونصف': '93500000000', 'ثلاثة وتسعين مليارا ونصف': '93500000000', 'dreiundneunzigeinhalb milliarden': '93500000000', 'ثلاثة وتسعون تريليونا': '93000000000000', 'ثلاث وتسعين تريليونا': '93000000000000', 'تلاتة وتسعين تريليونا': '93000000000000', 'ثلاث وتسعون تريليونا': '93000000000000', 'ثلاثة وتسعين تريليونا': '93000000000000', 'dreiundneunzig billionen': '93000000000000', '٩٣٫٥ مليار': '93500000000', '93٫5 مليار': '93500000000', '93.5 مليار': '93500000000', '93,5 مليار': '93500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R148
        [/^(أربعة وتسعين مليارا ونصف|أربعة وتسعون مليارا ونصف|أربع وتسعين مليارا ونصف|اربعة وتسعين مليارا ونصف|أربع وتسعون مليارا ونصف|أربعة وتسعين مليارا ونصف|vierundneunzigeinhalb milliarden|أربعة وتسعين تريليونا|أربعة وتسعون تريليونا|أربع وتسعين تريليونا|اربعة وتسعين تريليونا|أربع وتسعون تريليونا|أربعة وتسعين تريليونا|vierundneunzig billionen|٩٤٫٥ مليار|94٫5 مليار|93\.5 مليار|94,5 مليار|خمسة وتسعين مليارا ونصف|خمسة وتسعون مليارا ونصف|خمس وتسعين مليارا ونصف|خمس وتسعون مليارا ونصف|خمسه وتسعين مليارا ونصف|fünfundneunzigeinhalb milliarden|خمسة وتسعين تريليونا|خمسة وتسعون تريليونا|خمس وتسعين تريليونا|خمسه وتسعين تريليونا|خمس وتسعون تريليونا|fünfundneunzig billionen|٩٥٫٥ مليار|95٫5 مليار|95\.5 مليار|95,5 مليار|ستة وتسعين مليارا ونصف|ستة وتسعون مليارا ونصف|ست وتسعين مليارا ونصف|ست وتسعون مليارا ونصف|سته وتسعين مليارا ونصف|sechsundneunzigeinhalb milliarden|ستة وتسعين تريليونا|ستة وتسعون تريليونا|ست وتسعين تريليونا|سته وتسعين تريليونا|ست وتسعون تريليونا|sechsundneunzig billionen|٩٦٫٥ مليار|96٫5 مليار|96\.5 مليار|96,5 مليار|سبعة وتسعين مليارا ونصف|سبعة وتسعون مليارا ونصف|سبع وتسعين مليارا ونصف|سبع وتسعون مليارا ونصف|سبعه وتسعين مليارا ونصف|siebenundneunzigeinhalb milliarden|سبعة وتسعين تريليونا|سبعة وتسعون تريليونا|سبع وتسعين تريليونا|سبعه وتسعين تريليونا|سبع وتسعون تريليونا|siebenundneunzig billionen|٩٧٫٥ مليار|97٫5 مليار|97\.5 مليار|97,5 مليار|ثمانية وتسعين مليارا ونصف|ثمانية وتسعون مليارا ونصف|ثمان وتسعين مليارا ونصف|ثمان وتسعون مليارا ونصف|ثمانيه وتسعين مليارا ونصف|achtundneunzigeinhalb milliarden|ثمانية وتسعين تريليونا|ثمانية وتسعون تريليونا|ثمانيه وتسعين تريليونا|ثمان وتسعين تريليونا|ثمان وتسعون تريليونا|achtundneunzig billionen|٩٨٫٥ مليار|98٫5 مليار|98\.5 مليار|98,5 مليار|تسعة وتسعين مليارا ونصف|تسعة وتسعون مليارا ونصف|تسع وتسعين مليارا ونصف|تسع وتسعون مليارا ونصف|تسعه وتسعين مليارا ونصف|neunundneunzigeinhalb milliarden|تسعة وتسعين تريليونا|تسعة وتسعون تريليونا|تسعه وتسعين تريليونا|تسع وتسعين تريليونا|تسع وتسعون تريليونا|neunundneunzig billionen|٩٩٫٥ مليار|99٫5 مليار|99\.5 مليار|99,5 مليار|مائة مليارا ونصف|مئة مليارا ونصف|مائة ونصف مليار|مئة ونصف مليار|مايه مليارا ونصف|einhunderteinhalb milliarden|hunderteinhalb milliarden|مائة تريليونا|مئة تريليونا|مايه تريليونا|einhundert billionen|hundert billionen|١٠٠٫٥ مليار|100٫5 مليار|100\.5 مليار|100,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'أربعة وتسعون مليارا ونصف': '94500000000', 'أربع وتسعين مليارا ونصف': '94500000000', 'اربعة وتسعين مليارا ونصف': '94500000000', 'أربع وتسعون مليارا ونصف': '94500000000', 'أربعة وتسعين مليارا ونصف': '94500000000', 'vierundneunzigeinhalb milliarden': '94500000000', 'أربعة وتسعون تريليونا': '94000000000000', 'أربع وتسعين تريليونا': '94000000000000', 'اربعة وتسعين تريليونا': '94000000000000', 'أربع وتسعون تريليونا': '94000000000000', 'أربعة وتسعين تريليونا': '94000000000000', 'vierundneunzig billionen': '94000000000000', '٩٤٫٥ مليار': '94500000000', '94٫5 مليار': '94500000000', '94.5 مليار': '94500000000', '94,5 مليار': '94500000000', 'خمسة وتسعين مليارا ونصف': '95500000000', 'خمسة وتسعون مليارا ونصف': '95500000000', 'خمس وتسعين مليارا ونصف': '95500000000', 'خمس وتسعون مليارا ونصف': '95500000000', 'خمسه وتسعين مليارا ونصف': '95500000000', 'fünfundneunzigeinhalb milliarden': '95500000000', 'خمسة وتسعين تريليونا': '95000000000000', 'خمسة وتسعون تريليونا': '95000000000000', 'خمس وتسعين تريليونا': '95000000000000', 'خمسه وتسعين تريليونا': '95000000000000', 'خمس وتسعون تريليونا': '95000000000000', 'fünfundneunzig billionen': '95000000000000', '٩٥٫٥ مليار': '95500000000', '95٫5 مليار': '95500000000', '95.5 مليار': '95500000000', '95,5 مليار': '95500000000', 'ستة وتسعين مليارا ونصف': '96500000000', 'ستة وتسعون مليارا ونصف': '96500000000', 'ست وتسعين مليارا ونصف': '96500000000', 'ست وتسعون مليارا ونصف': '96500000000', 'سته وتسعين مليارا ونصف': '96500000000', 'sechsundneunzigeinhalb milliarden': '96500000000', 'ستة وتسعين تريليونا': '96000000000000', 'ستة وتسعون تريليونا': '96000000000000', 'ست وتسعين تريليونا': '96000000000000', 'سته وتسعين تريليونا': '96000000000000', 'ست وتسعون تريليونا': '96000000000000', 'sechsundneunzig billionen': '96000000000000', '٩٦٫٥ مليار': '96500000000', '96٫5 مليار': '96500000000', '96.5 مليار': '96500000000', '96,5 مليار': '96500000000', 'سبعة وتسعين مليارا ونصف': '97500000000', 'سبعة وتسعون مليارا ونصف': '97500000000', 'سبع وتسعين مليارا ونصف': '97500000000', 'سبع وتسعون مليارا ونصف': '97500000000', 'سبعه وتسعين مليارا ونصف': '97500000000', 'siebenundneunzigeinhalb milliarden': '97500000000', 'سبعة وتسعين تريليونا': '97000000000000', 'سبعة وتسعون تريليونا': '97000000000000', 'سبع وتسعين تريليونا': '97000000000000', 'سبعه وتسعين تريليونا': '97000000000000', 'سبع وتسعون تريليونا': '97000000000000', 'siebenundneunzig billionen': '97000000000000', '٩٧٫٥ مليار': '97500000000', '97٫5 مليار': '97500000000', '97.5 مليار': '97500000000', '97,5 مليار': '97500000000', 'ثمانية وتسعين مليارا ونصف': '98500000000', 'ثمانية وتسعون مليارا ونصف': '98500000000', 'ثمان وتسعين مليارا ونصف': '98500000000', 'ثمان وتسعون مليارا ونصف': '98500000000', 'ثمانيه وتسعين مليارا ونصف': '98500000000', 'achtundneunzigeinhalb milliarden': '98500000000', 'ثمانية وتسعين تريليونا': '98000000000000', 'ثمانية وتسعون تريليونا': '98000000000000', 'ثمانيه وتسعين تريليونا': '98000000000000', 'ثمان وتسعين تريليونا': '98000000000000', 'ثمان وتسعون تريليونا': '98000000000000', 'achtundneunzig billionen': '98000000000000', '٩٨٫٥ مليار': '98500000000', '98٫5 مليار': '98500000000', '98.5 مليار': '98500000000', '98,5 مليار': '98500000000', 'تسعة وتسعين مليارا ونصف': '99500000000', 'تسعة وتسعون مليارا ونصف': '99500000000', 'تسع وتسعين مليارا ونصف': '99500000000', 'تسع وتسعون مليارا ونصف': '99500000000', 'تسعه وتسعين مليارا ونصف': '99500000000', 'neunundneunzigeinhalb milliarden': '99500000000', 'تسعة وتسعين تريليونا': '99000000000000', 'تسعة وتسعون تريليونا': '99000000000000', 'تسعه وتسعين تريليونا': '99000000000000', 'تسع وتسعين تريليونا': '99000000000000', 'تسع وتسعون تريليونا': '99000000000000', 'neunundneunzig billionen': '99000000000000', '٩٩٫٥ مليار': '99500000000', '99٫5 مليار': '99500000000', '99.5 مليار': '99500000000', '99,5 مليار': '99500000000', 'مائة مليارا ونصف': '100500000000', 'مئة مليارا ونصف': '100500000000', 'مائة ونصف مليار': '100500000000', 'مئة ونصف مليار': '100500000000', 'مايه مليارا ونصف': '100500000000', 'einhunderteinhalb milliarden': '100500000000', 'hunderteinhalb milliarden': '100500000000', 'مائة تريليونا': '100000000000000', 'مئة تريليونا': '100000000000000', 'مايه تريليونا': '100000000000000', 'einhundert billionen': '100000000000000', 'hundert billionen': '100000000000000', '١٠٠٫٥ مليار': '100500000000', '100٫5 مليار': '100500000000', '100.5 مليار': '100500000000', '100,5 مليار': '100500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R149
        [/^(مائة وواحد مليارا ونصف|مئة وواحد مليارا ونصف|مائة وواحد ونصف مليار|مئة وواحد ونصف مليار|مايه وواحد مليارا ونصف|einhunderteineinhalb milliarden|hunderteineinhalb milliarden|مائة وواحد تريليونا|مئة وواحد تريليونا|مايه وواحد تريليونا|einhunderteins billionen|hunderteins billionen|einhundertundeins billionen|hundertundeins billionen|١٠١٫٥ مليار|101٫5 مليار|101\.5 مليار|101,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'مائة وواحد مليارا ونصف': '101500000000', 'مئة وواحد مليارا ونصف': '101500000000', 'مائة وواحد ونصف مليار': '101500000000', 'مئة وواحد ونصف مليار': '101500000000', 'مايه وواحد مليارا ونصف': '101500000000', 'einhunderteineinhalb milliarden': '101500000000', 'hunderteineinhalb milliarden': '101500000000', 'مائة وواحد تريليونا': '101000000000000', 'مئة وواحد تريليونا': '101000000000000', 'مايه وواحد تريليونا': '101000000000000', 'einhunderteins billionen': '101000000000000', 'hunderteins billionen': '101000000000000', 'einhundertundeins billionen': '101000000000000', 'hundertundeins billionen': '101000000000000', '١٠١٫٥ مليار': '101500000000', '101٫5 مليار': '101500000000', '101.5 مليار': '101500000000', '101,5 مليار': '101500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R156: 101.5B/101T counters
        [/^(مائة واثنان مليارا ونصف|مئة واثنان مليارا ونصف|مائة واثنين مليارا ونصف|مائة واثنتان مليارا ونصف|مائة واثنان ونصف مليار|مئة واثنان ونصف مليار|مايه واثنان مليارا ونصف|einhundertzweieinhalb milliarden|hundertzweieinhalb milliarden|einhundertundzweieinhalb milliarden|hundertundzweieinhalb milliarden|مائة واثنان تريليونا|مئة واثنان تريليونا|مايه واثنان تريليونا|مائة واثنين تريليونا|einhundertzwei billionen|hundertzwei billionen|einhundertundzwei billionen|hundertundzwei billionen|١٠٢٫٥ مليار|102٫5 مليار|102\.5 مليار|102,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'مائة واثنان مليارا ونصف': '102500000000', 'مئة واثنان مليارا ونصف': '102500000000', 'مائة واثنين مليارا ونصف': '102500000000', 'مائة واثنتان مليارا ونصف': '102500000000', 'مائة واثنان ونصف مليار': '102500000000', 'مئة واثنان ونصف مليار': '102500000000', 'مايه واثنان مليارا ونصف': '102500000000', 'einhundertzweieinhalb milliarden': '102500000000', 'hundertzweieinhalb milliarden': '102500000000', 'einhundertundzweieinhalb milliarden': '102500000000', 'hundertundzweieinhalb milliarden': '102500000000', 'مائة واثنان تريليونا': '102000000000000', 'مئة واثنان تريليونا': '102000000000000', 'مايه واثنان تريليونا': '102000000000000', 'مائة واثنين تريليونا': '102000000000000', 'einhundertzwei billionen': '102000000000000', 'hundertzwei billionen': '102000000000000', 'einhundertundzwei billionen': '102000000000000', 'hundertundzwei billionen': '102000000000000', '١٠٢٫٥ مليار': '102500000000', '102٫5 مليار': '102500000000', '102.5 مليار': '102500000000', '102,5 مليار': '102500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R157: 102.5B/102T counters
        [/^(مائة وثلاثة مليارا ونصف|مئة وثلاثة مليارا ونصف|مائة وثلاث مليارا ونصف|مائة وثلاثة ونصف مليار|مئة وثلاثة ونصف مليار|مايه وثلاثة مليارا ونصف|einhundertdreieinhalb milliarden|hundertdreieinhalb milliarden|einhundertunddreieinhalb milliarden|hundertunddreieinhalb milliarden|مائة وثلاثة تريليونا|مئة وثلاثة تريليونا|مايه وثلاثة تريليونا|مائة وثلاث تريليونا|einhundertdrei billionen|hundertdrei billionen|einhundertunddrei billionen|hundertunddrei billionen|١٠٣٫٥ مليار|103٫5 مليار|103\.5 مليار|103,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'مائة وثلاثة مليارا ونصف': '103500000000', 'مئة وثلاثة مليارا ونصف': '103500000000', 'مائة وثلاث مليارا ونصف': '103500000000', 'مائة وثلاثة ونصف مليار': '103500000000', 'مئة وثلاثة ونصف مليار': '103500000000', 'مايه وثلاثة مليارا ونصف': '103500000000', 'einhundertdreieinhalb milliarden': '103500000000', 'hundertdreieinhalb milliarden': '103500000000', 'einhundertunddreieinhalb milliarden': '103500000000', 'hundertunddreieinhalb milliarden': '103500000000', 'مائة وثلاثة تريليونا': '103000000000000', 'مئة وثلاثة تريليونا': '103000000000000', 'مايه وثلاثة تريليونا': '103000000000000', 'مائة وثلاث تريليونا': '103000000000000', 'einhundertdrei billionen': '103000000000000', 'hundertdrei billionen': '103000000000000', 'einhundertunddrei billionen': '103000000000000', 'hundertunddrei billionen': '103000000000000', '١٠٣٫٥ مليار': '103500000000', '103٫5 مليار': '103500000000', '103.5 مليار': '103500000000', '103,5 مليار': '103500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R158: 103.5B/103T counters
        [/^(مائة وأربعة مليارا ونصف|مئة وأربعة مليارا ونصف|مائة وأربع مليارا ونصف|مائة وأربعة ونصف مليار|مئة وأربعة ونصف مليار|مايه وأربعة مليارا ونصف|einhundertviereinhalb milliarden|hundertviereinhalb milliarden|einhundertundviereinhalb milliarden|hundertundviereinhalb milliarden|مائة وأربعة تريليونا|مئة وأربعة تريليونا|مايه وأربعة تريليونا|مائة وأربع تريليونا|einhundertvier billionen|hundertvier billionen|einhundertundvier billionen|hundertundvier billionen|١٠٤٫٥ مليار|104٫5 مليار|104\.5 مليار|104,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'مائة وأربعة مليارا ونصف': '104500000000', 'مئة وأربعة مليارا ونصف': '104500000000', 'مائة وأربع مليارا ونصف': '104500000000', 'مائة وأربعة ونصف مليار': '104500000000', 'مئة وأربعة ونصف مليار': '104500000000', 'مايه وأربعة مليارا ونصف': '104500000000', 'einhundertviereinhalb milliarden': '104500000000', 'hundertviereinhalb milliarden': '104500000000', 'einhundertundviereinhalb milliarden': '104500000000', 'hundertundviereinhalb milliarden': '104500000000', 'مائة وأربعة تريليونا': '104000000000000', 'مئة وأربعة تريليونا': '104000000000000', 'مايه وأربعة تريليونا': '104000000000000', 'مائة وأربع تريليونا': '104000000000000', 'einhundertvier billionen': '104000000000000', 'hundertvier billionen': '104000000000000', 'einhundertundvier billionen': '104000000000000', 'hundertundvier billionen': '104000000000000', '١٠٤٫٥ مليار': '104500000000', '104٫5 مليار': '104500000000', '103.5 مليار': '104500000000', '104,5 مليار': '104500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R159: 104.5B/104T counters
        [/^(مائة وخمسة مليارا ونصف|مئة وخمسة مليارا ونصف|مائة وخمس مليارا ونصف|مائة وخمسة ونصف مليار|مئة وخمسة ونصف مليار|مايه وخمسة مليارا ونصف|einhundertfünfeinhalb milliarden|hundertfünfeinhalb milliarden|einhundertundfünfeinhalb milliarden|hundertundfünfeinhalb milliarden|مائة وخمسة تريليونا|مئة وخمسة تريليونا|مايه وخمسة تريليونا|مائة وخمس تريليونا|einhundertfünf billionen|hundertfünf billionen|einhundertundfünf billionen|hundertundfünf billionen|١٠٥٫٥ مليار|105٫5 مليار|105\.5 مليار|105,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'مائة وخمسة مليارا ونصف': '105500000000', 'مئة وخمسة مليارا ونصف': '105500000000', 'مائة وخمس مليارا ونصف': '105500000000', 'مائة وخمسة ونصف مليار': '105500000000', 'مئة وخمسة ونصف مليار': '105500000000', 'مايه وخمسة مليارا ونصف': '105500000000', 'einhundertfünfeinhalb milliarden': '105500000000', 'hundertfünfeinhalb milliarden': '105500000000', 'einhundertundfünfeinhalb milliarden': '105500000000', 'hundertundfünfeinhalb milliarden': '105500000000', 'مائة وخمسة تريليونا': '105000000000000', 'مئة وخمسة تريليونا': '105000000000000', 'مايه وخمسة تريليونا': '105000000000000', 'مائة وخمس تريليونا': '105000000000000', 'einhundertfünf billionen': '105000000000000', 'hundertfünf billionen': '105000000000000', 'einhundertundfünf billionen': '105000000000000', 'hundertundfünf billionen': '105000000000000', '١٠٥٫٥ مليار': '105500000000', '105٫5 مليار': '105500000000', '105.5 مليار': '105500000000', '105,5 مليار': '105500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R160: 105.5B/105T counters
        [/^(مائة وستة مليارا ونصف|مئة وستة مليارا ونصف|مائة وست مليارا ونصف|مائة وستة ونصف مليار|مئة وستة ونصف مليار|مايه وستة مليارا ونصف|einhundertsechseinhalb milliarden|hundertsechseinhalb milliarden|einhundertundsechseinhalb milliarden|hundertundsechseinhalb milliarden|مائة وستة تريليونا|مئة وستة تريليونا|مايه وستة تريليونا|مائة وست تريليونا|einhundertsechs billionen|hundertsechs billionen|einhundertundsechs billionen|hundertundsechs billionen|١٠٦٫٥ مليار|106٫5 مليار|106\.5 مليار|106,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'مائة وستة مليارا ونصف': '106500000000', 'مئة وستة مليارا ونصف': '106500000000', 'مائة وست مليارا ونصف': '106500000000', 'مائة وستة ونصف مليار': '106500000000', 'مئة وستة ونصف مليار': '106500000000', 'مايه وستة مليارا ونصف': '106500000000', 'einhundertsechseinhalb milliarden': '106500000000', 'hundertsechseinhalb milliarden': '106500000000', 'einhundertundsechseinhalb milliarden': '106500000000', 'hundertundsechseinhalb milliarden': '106500000000', 'مائة وستة تريليونا': '106000000000000', 'مئة وستة تريليونا': '106000000000000', 'مايه وستة تريليونا': '106000000000000', 'مائة وست تريليونا': '106000000000000', 'einhundertsechs billionen': '106000000000000', 'hundertsechs billionen': '106000000000000', 'einhundertundsechs billionen': '106000000000000', 'hundertundsechs billionen': '106000000000000', '١٠٦٫٥ مليار': '106500000000', '106٫5 مليار': '106500000000', '106.5 مليار': '106500000000', '106,5 مليار': '106500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R161: 106.5B/106T counters
        [/^(مائة وسبعة مليارا ونصف|مئة وسبعة مليارا ونصف|مائة وسبع مليارا ونصف|مائة وسبعة ونصف مليار|مئة وسبعة ونصف مليار|مايه وسبعة مليارا ونصف|einhundertsiebeneinhalb milliarden|hundertsiebeneinhalb milliarden|einhundertundsiebeneinhalb milliarden|hundertundsiebeneinhalb milliarden|مائة وسبعة تريليونا|مئة وسبعة تريليونا|مايه وسبعة تريليونا|مائة وسبع تريليونا|einhundertsieben billionen|hundertsieben billionen|einhundertundsieben billionen|hundertundsieben billionen|١٠٧٫٥ مليار|107٫5 مليار|107\.5 مليار|107,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'مائة وسبعة مليارا ونصف': '107500000000', 'مئة وسبعة مليارا ونصف': '107500000000', 'مائة وسبع مليارا ونصف': '107500000000', 'مائة وسبعة ونصف مليار': '107500000000', 'مئة وسبعة ونصف مليار': '107500000000', 'مايه وسبعة مليارا ونصف': '107500000000', 'einhundertsiebeneinhalb milliarden': '107500000000', 'hundertsiebeneinhalb milliarden': '107500000000', 'einhundertundsiebeneinhalb milliarden': '107500000000', 'hundertundsiebeneinhalb milliarden': '107500000000', 'مائة وسبعة تريليونا': '107000000000000', 'مئة وسبعة تريليونا': '107000000000000', 'مايه وسبعة تريليونا': '107000000000000', 'مائة وسبع تريليونا': '107000000000000', 'einhundertsieben billionen': '107000000000000', 'hundertsieben billionen': '107000000000000', 'einhundertundsieben billionen': '107000000000000', 'hundertundsieben billionen': '107000000000000', '١٠٧٫٥ مليار': '107500000000', '107٫5 مليار': '107500000000', '106.5 مليار': '107500000000', '107,5 مليار': '107500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R162: 107.5B/107T counters
        [/^(مائة وثمانية مليارا ونصف|مئة وثمانية مليارا ونصف|مائة وثمان مليارا ونصف|مائة وثمانية ونصف مليار|مئة وثمانية ونصف مليار|مايه وثمانية مليارا ونصف|einhundertachteinhalb milliarden|hundertachteinhalb milliarden|einhundertundachteinhalb milliarden|hundertundachteinhalb milliarden|مائة وثمانية تريليونا|مئة وثمانية تريليونا|مايه وثمانية تريليونا|مائة وثمان تريليونا|einhundertacht billionen|hundertacht billionen|einhundertundacht billionen|hundertundacht billionen|١٠٨٫٥ مليار|108٫5 مليار|108\.5 مليار|108,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'مائة وثمانية مليارا ونصف': '108500000000', 'مئة وثمانية مليارا ونصف': '108500000000', 'مائة وثمان مليارا ونصف': '108500000000', 'مائة وثمانية ونصف مليار': '108500000000', 'مئة وثمانية ونصف مليار': '108500000000', 'مايه وثمانية مليارا ونصف': '108500000000', 'einhundertachteinhalb milliarden': '108500000000', 'hundertachteinhalb milliarden': '108500000000', 'einhundertundachteinhalb milliarden': '108500000000', 'hundertundachteinhalb milliarden': '108500000000', 'مائة وثمانية تريليونا': '108000000000000', 'مئة وثمانية تريليونا': '108000000000000', 'مايه وثمانية تريليونا': '108000000000000', 'مائة وثمان تريليونا': '108000000000000', 'einhundertacht billionen': '108000000000000', 'hundertacht billionen': '108000000000000', 'einhundertundacht billionen': '108000000000000', 'hundertundacht billionen': '108000000000000', '١٠٨٫٥ مليار': '108500000000', '108٫5 مليار': '108500000000', '108.5 مليار': '108500000000', '108,5 مليار': '108500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R163: 108.5B/108T counters
        [/^(مائة وتسعة مليارا ونصف|مئة وتسعة مليارا ونصف|مائة وتسع مليارا ونصف|مائة وتسعة ونصف مليار|مئة وتسعة ونصف مليار|مايه وتسعة مليارا ونصف|einhundertneuneinhalb milliarden|hundertneuneinhalb milliarden|einhundertundneuneinhalb milliarden|hundertundneuneinhalb milliarden|مائة وتسعة تريليونا|مئة وتسعة تريليونا|مايه وتسعة تريليونا|مائة وتسع تريليونا|einhundertneun billionen|hundertneun billionen|einhundertundneun billionen|hundertundneun billionen|١٠٩٫٥ مليار|109٫5 مليار|109\.5 مليار|109,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'مائة وتسعة مليارا ونصف': '109500000000', 'مئة وتسعة مليارا ونصف': '109500000000', 'مائة وتسع مليارا ونصف': '109500000000', 'مائة وتسعة ونصف مليار': '109500000000', 'مئة وتسعة ونصف مليار': '109500000000', 'مايه وتسعة مليارا ونصف': '109500000000', 'einhundertneuneinhalb milliarden': '109500000000', 'hundertneuneinhalb milliarden': '109500000000', 'einhundertundneuneinhalb milliarden': '109500000000', 'hundertundneuneinhalb milliarden': '109500000000', 'مائة وتسعة تريليونا': '109000000000000', 'مئة وتسعة تريليونا': '109000000000000', 'مايه وتسعة تريليونا': '109000000000000', 'مائة وتسع تريليونا': '109000000000000', 'einhundertneun billionen': '109000000000000', 'hundertneun billionen': '109000000000000', 'einhundertundneun billionen': '109000000000000', 'hundertundneun billionen': '109000000000000', '١٠٩٫٥ مليار': '109500000000', '109٫5 مليار': '109500000000', '109.5 مليار': '109500000000', '109,5 مليار': '109500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R164: 109.5B/109T counters
        [/^(اتنين وستين مليارا ونصف|اثنين وستين مليارا ونصف|اثنان وستون مليارا ونصف|zweiundsechzigeinhalb milliarden|اتنين وستين تريليونا|اثنين وستين تريليونا|اثنان وستون تريليونا|zweiundsechzig billionen|٦٢٫٥ مليار|62٫5 مليار|62\.5 مليار|62,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'اتنين وستين مليارا ونصف': '62500000000', 'اثنين وستين مليارا ونصف': '62500000000', 'اثنان وستون مليارا ونصف': '62500000000', 'zweiundsechzigeinhalb milliarden': '62500000000', 'اتنين وستين تريليونا': '62000000000000', 'اثنين وستين تريليونا': '62000000000000', 'اثنان وستون تريليونا': '62000000000000', 'zweiundsechzig billionen': '62000000000000', '٦٢٫٥ مليار': '62500000000', '62٫5 مليار': '62500000000', '62.5 مليار': '62500000000', '62,5 مليار': '62500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R117
        [/^(واحد وخمسين مليارا ونصف|واحد وخمسون مليارا ونصف|einundfünfzigeinhalb milliarden|واحد وخمسين تريليونا|واحد وخمسون تريليونا|einundfünfzig billionen|٥١٫٥ مليار|51٫5 مليار|51\.5 مليار|51,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'واحد وخمسين مليارا ونصف': '51500000000', 'واحد وخمسون مليارا ونصف': '51500000000', 'einundfünfzigeinhalb milliarden': '51500000000', 'واحد وخمسين تريليونا': '51000000000000', 'واحد وخمسون تريليونا': '51000000000000', 'einundfünfzig billionen': '51000000000000', '٥١٫٥ مليار': '51500000000', '51٫5 مليار': '51500000000', '51.5 مليار': '51500000000', '51,5 مليار': '51500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R106
        [/^(ستة وتلاتين مليارا ونصف|ستة وثلاثون مليارا ونصف|sechsunddreißigeinhalb milliarden|ستة وتلاتين تريليونا|ستة وثلاثون تريليونا|sechsunddreißig billionen|٣٢٫٥ مليار|32٫5 مليار|32\.5 مليار|32,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'ستة وتلاتين مليارا ونصف': '36500000000', 'ستة وثلاثون مليارا ونصف': '36500000000', 'sechsunddreißigeinhalb milliarden': '36500000000', 'ستة وتلاتين تريليونا': '36000000000000', 'ستة وثلاثون تريليونا': '36000000000000', 'sechsunddreißig billionen': '36000000000000', '٣٢٫٥ مليار': '32500000000', '32٫5 مليار': '32500000000', '32.5 مليار': '32500000000', '32,5 مليار': '32500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R91
        [/^(خمسة وتلاتين مليارا ونصف|خمسة وثلاثون مليارا ونصف|fünfunddreißigeinhalb milliarden|خمسة وتلاتين تريليونا|خمسة وثلاثون تريليونا|fünfunddreißig billionen|٣١٫٥ مليار|31٫5 مليار|31\.5 مليار|31,5 مليار|أربعة وتلاتين مليارا ونصف|أربعة وثلاثون مليارا ونصف|vierunddreißigeinhalb milliarden|أربعة وتلاتين تريليونا|أربعة وثلاثون تريليونا|vierunddreißig billionen|٣٠٫٥ مليار|30٫5 مليار|30\.5 مليار|30,5 مليار|تلاتة وتلاتين مليارا ونصف|ثلاثة وثلاثون مليارا ونصف|dreiunddreißigeinhalb milliarden|تلاتة وتلاتين تريليونا|ثلاثة وثلاثون تريليونا|dreiunddreißig billionen|٢٩٫٥ مليار|29٫5 مليار|29\.5 مليار|29,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'خمسة وتلاتين مليارا ونصف': '35500000000', 'خمسة وثلاثون مليارا ونصف': '35500000000', 'fünfunddreißigeinhalb milliarden': '35500000000', 'خمسة وتلاتين تريليونا': '35000000000000', 'خمسة وثلاثون تريليونا': '35000000000000', 'fünfunddreißig billionen': '35000000000000', '٣١٫٥ مليار': '31500000000', '31٫5 مليار': '31500000000', '31.5 مليار': '31500000000', '31,5 مليار': '31500000000', 'أربعة وتلاتين مليارا ونصف': '34500000000', 'أربعة وثلاثون مليارا ونصف': '34500000000', 'vierunddreißigeinhalb milliarden': '34500000000', 'أربعة وتلاتين تريليونا': '34000000000000', 'أربعة وثلاثون تريليونا': '34000000000000', 'vierunddreißig billionen': '34000000000000', '٣٠٫٥ مليار': '30500000000', '30٫5 مليار': '30500000000', '30.5 مليار': '30500000000', '30,5 مليار': '30500000000', 'تلاتة وتلاتين مليارا ونصف': '33500000000', 'ثلاثة وثلاثون مليارا ونصف': '33500000000', 'dreiunddreißigeinhalb milliarden': '33500000000', 'تلاتة وتلاتين تريليونا': '33000000000000', 'ثلاثة وثلاثون تريليونا': '33000000000000', 'dreiunddreißig billionen': '33000000000000', '٢٩٫٥ مليار': '29500000000', '29٫5 مليار': '29500000000', '29.5 مليار': '29500000000', '29,5 مليار': '29500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R88
        [/^(خمسة وعشرون مليارا ونصف|fünfundzwanzigeinhalb milliarden|خمسة وعشرون تريليونا|fünfundzwanzig billionen|٢١٫٥ مليار|21٫5 مليار|21\.5 مليار|21,5 مليار)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'خمسة وعشرون مليارا ونصف': '25500000000', 'fünfundzwanzigeinhalb milliarden': '25500000000', 'خمسة وعشرون تريليونا': '25000000000000', 'fünfundzwanzig billionen': '25000000000000', '٢١٫٥ مليار': '21500000000', '21٫5 مليار': '21500000000', '21.5 مليار': '21500000000', '21,5 مليار': '21500000000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R80
        [/^(واحد وعشرون مليارا ونصف|einundzwanzigeinhalb milliarden|واحد وعشرون تريليونا|einundzwanzig billionen|١٧٫٥ مليار|17٫5 مليار|17\.5 مليار|17,5 مليار|عشرون مليارا ونصف|zwanzigeinhalb milliarden|عشرون تريليونا|zwanzig billionen|١٦٫٥ مليار|16٫5 مليار|16\.5 مليار|16,5 مليار|تسعة عشر مليارا ونصف|neunzehneinhalb milliarden|تسعة عشر تريليونا|neunzehn billionen|١٥٫٥ مليار|15٫5 مليار|15\.5 مليار|15,5 مليار|ثمانية عشر مليارا ونصف|achtzehneinhalb milliarden|ثمانية عشر تريليونا|achtzehn billionen|١٤٫٥ مليار|14٫5 مليار|14\.5 مليار|14,5 مليار|سبعة عشر مليارا ونصف|siebzehneinhalb milliarden|سبعة عشر تريليونا|siebzehn billionen|١٣٫٥ مليار|13٫5 مليار|13\.5 مليار|13,5 مليار|ستة عشر مليارا ونصف|sechzehneinhalb milliarden|ستة عشر تريليونا|sechzehn billionen|١٢٫٥ مليار|12٫5 مليار|12\.5 مليار|12,5 مليار|أربعة عشر مليارا ونصف|vierzehneinhalb milliarden|خمسة عشر تريليونا|fünfzehn billionen|١١٫٥ مليار|11٫5 مليار|11\.5 مليار|11,5 مليار|ثلاثة عشر مليارا ونصف|dreizehneinhalb milliarden|أربعة عشر تريليونا|vierzehn billionen|١٠٫٥ مليار|10٫5 مليار|10\.5 مليار|10,5 مليار|اثنا عشر مليارا ونصف|zwölfeinhalb milliarden|ثلاثة عشر تريليونا|dreizehn billionen|٩٫٥ مليار|9٫5 مليار|9\.5 مليار|9,5 مليار|أحد عشر مليارا ونصف|elfeinhalb milliarden|اثنا عشر تريليونا|zwölf billionen|٨٫٥ مليار|8٫5 مليار|8\.5 مليار|8,5 مليار|عشرة مليارات ونصف|zehneinhalb milliarden|عشرة تريليونات|elf billionen|٧٫٥ مليار|7٫5 مليار|7\.5 مليار|7,5 مليار|zehn milliarden|تسعة تريليونات|zehn billionen|٦٫٥ مليار|6٫5 مليار|6\.5 مليار|6,5 مليار|تسعة مليارات ونصف|neuneinhalb milliarden|ثمانية تريليونات|neun billionen|٥٫٥ مليار|5٫5 مليار|5\.5 مليار|5,5 مليار|سبعمائة ألف|siebenhunderttausend|ثمانمائة ألف|achthunderttausend|ثمانية مليارات ونصف|achteinhalb milliarden|سبعة تريليونات|acht billionen|٤٫٥ مليار|4٫5 مليار|4\.5 مليار|4,5 مليار|أربعمائة ألف|vierhunderttausend|خمسمائة ألف|fünfhunderttausend|سبعة مليارات ونصف|siebeneinhalb milliarden|ستة تريليونات|sieben billionen|٣٫٥ مليار|3٫5 مليار|3\.5 مليار|3,5 مليار|سبعون ألفا|siebzigtausend|ستمائة ألف|sechshunderttausend|ثلاثمائة ألف|dreihunderttausend|ستة مليارات ونصف|sechseinhalb milliarden|خمسة تريليونات|fünf billionen|eine dreiviertelmillion|٢٫٥ مليار|2٫5 مليار|2\.5 مليار|2,5 مليار|تسعون ألفا|ثمانون ألفا|neunzigtausend|achtzigtausend|تسعمائة ألف|neunhunderttausend|مائتا ألف|zweihunderttausend|أربعة ملايين ونصف|viereinhalb millionen|خمسة مليارات ونصف|fünfeinhalb milliarden|أربعة تريليونات|vier billionen|eine viertelmillion|ثلاثة أرباع مليون|drei viertelmillionen|١٫٥ مليار|1٫5 مليار|1\.5 مليار|1,5 مليار|ثمانون مليونا|تسعون مليونا|sechs milliarden|sieben milliarden|siebzig millionen|achtzig millionen|3,5 millionen|٤٫٥ مليون|4٫5 مليون|4.5 مليون|drei billionen|ثلاثة تريليونات|ستة ملايين ونصف|sechseinhalb millionen|ثلاث مليارات ونصف|dreieinhalb milliarden|نصف تريليون|eine halbe billion|خمسة ملايين ونصف|ملياران ونصف|خمسون مليونا|أربعون مليونا|ستون مليونا|سبعون مليونا|fünfeinhalb millionen|zweieinhalb milliarden|vier milliarden|fünf milliarden|fünfzig millionen|vierzig millionen|sechzig millionen|2,5 millionen|2\.5 millionen|٣٫٥ مليون|3٫5 مليون|3\.5 مليون|2,5 milliarden|تريليون|ألف مليار|eine billion|zwei billionen|tausend milliarden|ثلاثة مليارات ونصف|خمسة وعشرون مليونا|ثلاثون مليونا|مليار ونصف|نصف مليار|ربع مليار|مائتا مليون|مئتا مليون|eine halbe milliarde|anderthalb milliarden|1,5 milliarden|drei milliarden|fünfundzwanzig millionen|dreißig millionen|zweihundert millionen|نصف ألف|ألف ونصف|ثلاثة أرباع المليون|واحد وعشرون مليونا|eineinhalb millionen|anderthalb millionen|zweieinhalb millionen|einundzwanzig millionen|eine halbe million|tausend millionen|hundert millionen|zwanzig millionen|ثلاثة مليارات|خمسة مليارات|عشرة مليارات|مليونان ونصف|مليون ونصف|عشرون مليونا|مائة مليون|مئة مليون|ألف مليون|نصف مليون|ربع مليون|ملياران|مليارين|1,5 millionen|1\.5 millionen|مليون ومائة ألف|ثلاثة ملايين|خمسة ملايين|عشرة ملايين|مليونان|مليونين|مليون|مليار|eine million|zwei millionen|drei millionen|zehn millionen|1 million|2 millionen|million|eine milliarde|zwei milliarden|milliarde|ثلاثة عشر ألفا|خمسة عشر ألفا|مائة ألف|مئة ألف|عشرة آلاف وخمسمائة|ألف ومائتان|ألفا ومائة|dreizehntausend|fünfzehntausend|einhunderttausend|hunderttausend|zehntausendfünfhundert|tausendfünfhundert|أحد عشر ألفا|اثنا عشر ألفا|عشرون ألفا|ثلاثون ألفا|ألف وثلاثمائة|ألفان وثلاثمائة|خمسة آلاف وخمسمائة|أربعة آلاف وخمسمائة|ألف ومائة وخمسون|ألف ومئتان وخمسون|elftausend|zwölftausend|zwanzigtausend|dreißigtausend|eintausendzweihundert|zweitausenddreihundert|fünftausendfünfhundert|viertausendfünfhundert|ألف وخمسمائة|ألفان وخمسمائة|ستة آلاف|سبعة آلاف|ثمانية آلاف|تسعة آلاف|عشرة آلاف|ثلثمائة|اربعمائة|سبعمائة|ثمانمائة|viertausend|sechtausend|siebentausend|achttausend|neuntausend|zweihundertfünfzig|eintausendfünfhundert|zweitausendfünfhundert|ألف ومائة|ألف ومئة|ألف ومئتان|ألفان ومائة|أربعة آلاف|ثلاثمائة|أربعمائة|ستمائة|تسعمائة|vierhundert|sechshundert|dreitausend|fünftausend|خمسة آلاف|مئتان|مائتين|مئة|مائة|خمسمائة|ألفان|ألفين|ثلاثة آلاف|zweihundert|dreihundert|einhundert|eintausend|zweitausend|hundert|fünfhundert|tausend)(?:\s+(?:مرة|مرات))?\.?$/i, (_m: string, w: string) => ({ 'واحد وعشرون مليارا ونصف': '21500000000', 'einundzwanzigeinhalb milliarden': '21500000000', 'واحد وعشرون تريليونا': '21000000000000', 'einundzwanzig billionen': '21000000000000', '١٧٫٥ مليار': '17500000000', '17٫5 مليار': '17500000000', '17.5 مليار': '17500000000', '17,5 مليار': '17500000000', 'عشرون مليارا ونصف': '20500000000', 'zwanzigeinhalb milliarden': '20500000000', 'عشرون تريليونا': '20000000000000', 'zwanzig billionen': '20000000000000', '١٦٫٥ مليار': '16500000000', '16٫5 مليار': '16500000000', '16.5 مليار': '16500000000', '16,5 مليار': '16500000000', 'تسعة عشر مليارا ونصف': '19500000000', 'neunzehneinhalb milliarden': '19500000000', 'تسعة عشر تريليونا': '19000000000000', 'neunzehn billionen': '19000000000000', '١٥٫٥ مليار': '15500000000', '15٫5 مليار': '15500000000', '15.5 مليار': '15500000000', '15,5 مليار': '15500000000', 'ثمانية عشر مليارا ونصف': '18500000000', 'achtzehneinhalb milliarden': '18500000000', 'ثمانية عشر تريليونا': '18000000000000', 'achtzehn billionen': '18000000000000', '١٤٫٥ مليار': '14500000000', '14٫5 مليار': '14500000000', '14.5 مليار': '14500000000', '14,5 مليار': '14500000000', 'سبعة عشر مليارا ونصف': '17500000000', 'siebzehneinhalb milliarden': '17500000000', 'سبعة عشر تريليونا': '17000000000000', 'siebzehn billionen': '17000000000000', '١٣٫٥ مليار': '13500000000', '13٫5 مليار': '13500000000', '13.5 مليار': '13500000000', '13,5 مليار': '13500000000', 'ستة عشر مليارا ونصف': '16500000000', 'sechzehneinhalb milliarden': '16500000000', 'ستة عشر تريليونا': '16000000000000', 'sechzehn billionen': '16000000000000', '١٢٫٥ مليار': '12500000000', '12٫5 مليار': '12500000000', '12.5 مليار': '12500000000', '12,5 مليار': '12500000000', 'أربعة عشر مليارا ونصف': '14500000000', 'vierzehneinhalb milliarden': '14500000000', 'خمسة عشر تريليونا': '15000000000000', 'fünfzehn billionen': '15000000000000', '١١٫٥ مليار': '11500000000', '11٫5 مليار': '11500000000', '11.5 مليار': '11500000000', '11,5 مليار': '11500000000', 'ثلاثة عشر مليارا ونصف': '13500000000', 'dreizehneinhalb milliarden': '13500000000', 'أربعة عشر تريليونا': '14000000000000', 'vierzehn billionen': '14000000000000', '١٠٫٥ مليار': '10500000000', '10٫5 مليار': '10500000000', '10.5 مليار': '10500000000', '10,5 مليار': '10500000000', 'اثنا عشر مليارا ونصف': '12500000000', 'zwölfeinhalb milliarden': '12500000000', 'ثلاثة عشر تريليونا': '13000000000000', 'dreizehn billionen': '13000000000000', '٩٫٥ مليار': '9500000000', '9٫5 مليار': '9500000000', '9.5 مليار': '9500000000', '9,5 مليار': '9500000000', 'أحد عشر مليارا ونصف': '11500000000', 'elfeinhalb milliarden': '11500000000', 'اثنا عشر تريليونا': '12000000000000', 'zwölf billionen': '12000000000000', '٨٫٥ مليار': '8500000000', '8٫5 مليار': '8500000000', '8.5 مليار': '8500000000', '8,5 مليار': '8500000000', 'عشرة مليارات ونصف': '10500000000', 'zehneinhalb milliarden': '10500000000', 'عشرة تريليونات': '10000000000000', 'elf billionen': '11000000000000', '٧٫٥ مليار': '7500000000', '7٫5 مليار': '7500000000', '7.5 مليار': '7500000000', '7,5 مليار': '7500000000', 'zehn milliarden': '10000000000', 'تسعة تريليونات': '9000000000000', 'zehn billionen': '10000000000000', '٦٫٥ مليار': '6500000000', '6٫5 مليار': '6500000000', '6.5 مليار': '6500000000', '6,5 مليار': '6500000000', 'تسعة مليارات ونصف': '9500000000', 'neuneinhalb milliarden': '9500000000', 'ثمانية تريليونات': '8000000000000', 'neun billionen': '9000000000000', '٥٫٥ مليار': '5500000000', '5٫5 مليار': '5500000000', '5.5 مليار': '5500000000', '5,5 مليار': '5500000000', 'سبعمائة ألف': '700000', 'siebenhunderttausend': '700000', 'ثمانمائة ألف': '800000', 'achthunderttausend': '800000', 'ثمانية مليارات ونصف': '8500000000', 'achteinhalb milliarden': '8500000000', 'سبعة تريليونات': '7000000000000', 'acht billionen': '8000000000000', '٤٫٥ مليار': '4500000000', '4٫5 مليار': '4500000000', '4.5 مليار': '4500000000', '4,5 مليار': '4500000000', 'أربعمائة ألف': '400000', 'vierhunderttausend': '400000', 'خمسمائة ألف': '500000', 'fünfhunderttausend': '500000', 'سبعة مليارات ونصف': '7500000000', 'siebeneinhalb milliarden': '7500000000', 'ستة تريليونات': '6000000000000', 'sieben billionen': '7000000000000', '٣٫٥ مليار': '3500000000', '3٫5 مليار': '3500000000', '3.5 مليار': '3500000000', '3,5 مليار': '3500000000', 'سبعون ألفا': '70000', 'siebzigtausend': '70000', 'ستمائة ألف': '600000', 'sechshunderttausend': '600000', 'ثلاثمائة ألف': '300000', 'dreihunderttausend': '300000', 'ستة مليارات ونصف': '6500000000', 'sechseinhalb milliarden': '6500000000', 'خمسة تريليونات': '5000000000000', 'fünf billionen': '5000000000000', 'eine dreiviertelmillion': '750000', '٢٫٥ مليار': '2500000000', '2٫5 مليار': '2500000000', '2.5 مليار': '2500000000', '2,5 مليار': '2500000000', 'تسعون ألفا': '90000', 'ثمانون ألفا': '80000', 'neunzigtausend': '90000', 'achtzigtausend': '80000', 'تسعمائة ألف': '900000', 'neunhunderttausend': '900000', 'مائتا ألف': '200000', 'zweihunderttausend': '200000', 'أربعة ملايين ونصف': '4500000', 'viereinhalb millionen': '4500000', 'خمسة مليارات ونصف': '5500000000', 'fünfeinhalb milliarden': '5500000000', 'أربعة تريليونات': '4000000000000', 'vier billionen': '4000000000000', 'eine viertelmillion': '250000', 'ثلاثة أرباع مليون': '750000', 'drei viertelmillionen': '750000', '١٫٥ مليار': '1500000000', '1٫5 مليار': '1500000000', '1.5 مليار': '1500000000', '1,5 مليار': '1500000000', 'ثمانون مليونا': '80000000', 'تسعون مليونا': '90000000', 'sechs milliarden': '6000000000', 'sieben milliarden': '7000000000', 'siebzig millionen': '70000000', 'achtzig millionen': '80000000', '3,5 millionen': '3500000', '٤٫٥ مليون': '4500000', '4٫5 مليون': '4500000', '4.5 مليون': '4500000', 'drei billionen': '3000000000000', 'ثلاثة تريليونات': '3000000000000', 'ستة ملايين ونصف': '6500000', 'sechseinhalb millionen': '6500000', 'ثلاث مليارات ونصف': '3500000000', 'dreieinhalb milliarden': '3500000000', 'نصف تريليون': '500000000000', 'eine halbe billion': '500000000000', 'خمسة ملايين ونصف': '5500000', 'ملياران ونصف': '2500000000', 'خمسون مليونا': '50000000', 'أربعون مليونا': '40000000', 'ستون مليونا': '60000000', 'سبعون مليونا': '70000000', 'fünfeinhalb millionen': '5500000', 'zweieinhalb milliarden': '2500000000', 'vier milliarden': '4000000000', 'fünf milliarden': '5000000000', 'fünfzig millionen': '50000000', 'vierzig millionen': '40000000', 'sechzig millionen': '60000000', '2,5 millionen': '2500000', '2.5 millionen': '2500000', '٣٫٥ مليون': '3500000', '3٫5 مليون': '3500000', '3.5 مليون': '3500000', '2,5 milliarden': '2500000000', 'تريليون': '1000000000000', 'ألف مليار': '1000000000000', 'eine billion': '1000000000000', 'zwei billionen': '2000000000000', 'tausend milliarden': '1000000000000', 'ثلاثة مليارات ونصف': '3500000000', 'خمسة وعشرون مليونا': '25000000', 'ثلاثون مليونا': '30000000', 'مليار ونصف': '1500000000', 'نصف مليار': '500000000', 'ربع مليار': '250000000', 'مائتا مليون': '200000000', 'مئتا مليون': '200000000', 'eine halbe milliarde': '500000000', 'anderthalb milliarden': '1500000000', '1,5 milliarden': '1500000000', 'drei milliarden': '3000000000', 'fünfundzwanzig millionen': '25000000', 'dreißig millionen': '30000000', 'zweihundert millionen': '200000000', 'نصف ألف': '500', 'ألف ونصف': '1500', 'ثلاثة أرباع المليون': '750000', 'واحد وعشرون مليونا': '21000000', 'eineinhalb millionen': '1500000', 'anderthalb millionen': '1500000', 'zweieinhalb millionen': '2500000', 'einundzwanzig millionen': '21000000', 'eine halbe million': '500000', 'tausend millionen': '1000000000', 'hundert millionen': '100000000', 'zwanzig millionen': '20000000', 'ثلاثة مليارات': '3000000000', 'خمسة مليارات': '5000000000', 'عشرة مليارات': '10000000000', 'مليونان ونصف': '2500000', 'مليون ونصف': '1500000', 'عشرون مليونا': '20000000', 'مائة مليون': '100000000', 'مئة مليون': '100000000', 'ألف مليون': '1000000000', 'نصف مليون': '500000', 'ربع مليون': '250000', 'ملياران': '2000000000', 'مليارين': '2000000000', '1,5 millionen': '1500000', '1.5 millionen': '1500000', 'مليون ومائة ألف': '1100000', 'ثلاثة ملايين': '3000000', 'خمسة ملايين': '5000000', 'عشرة ملايين': '10000000', 'مليونان': '2000000', 'مليونين': '2000000', 'مليون': '1000000', 'مليار': '1000000000', 'eine million': '1000000', 'zwei millionen': '2000000', 'drei millionen': '3000000', 'zehn millionen': '10000000', '1 million': '1000000', '2 millionen': '2000000', 'million': '1000000', 'eine milliarde': '1000000000', 'zwei milliarden': '2000000000', 'milliarde': '1000000000', 'ثلاثة عشر ألفا': '13000', 'خمسة عشر ألفا': '15000', 'مائة ألف': '100000', 'مئة ألف': '100000', 'عشرة آلاف وخمسمائة': '10500', 'ألف ومائتان': '1200', 'ألفا ومائة': '1100', 'dreizehntausend': '13000', 'fünfzehntausend': '15000', 'einhunderttausend': '100000', 'hunderttausend': '100000', 'zehntausendfünfhundert': '10500', 'tausendfünfhundert': '1500', 'أحد عشر ألفا': '11000', 'اثنا عشر ألفا': '12000', 'عشرون ألفا': '20000', 'ثلاثون ألفا': '30000', 'ألف وثلاثمائة': '1300', 'ألفان وثلاثمائة': '2300', 'خمسة آلاف وخمسمائة': '5500', 'أربعة آلاف وخمسمائة': '4500', 'ألف ومائة وخمسون': '1150', 'ألف ومئتان وخمسون': '1250', 'elftausend': '11000', 'zwölftausend': '12000', 'zwanzigtausend': '20000', 'dreißigtausend': '30000', 'eintausendzweihundert': '1200', 'zweitausenddreihundert': '2300', 'fünftausendfünfhundert': '5500', 'viertausendfünfhundert': '4500', 'ألف وخمسمائة': '1500', 'ألفان وخمسمائة': '2500', 'ستة آلاف': '6000', 'سبعة آلاف': '7000', 'ثمانية آلاف': '8000', 'تسعة آلاف': '9000', 'عشرة آلاف': '10000', 'ثلثمائة': '300', 'اربعمائة': '400', 'سبعمائة': '700', 'ثمانمائة': '800', viertausend: '4000', sechtausend: '6000', siebentausend: '7000', achttausend: '8000', neuntausend: '9000', 'zweihundertfünfzig': '250', eintausendfünfhundert: '1500', zweitausendfünfhundert: '2500', 'ألف ومائة': '1100', 'ألف ومئة': '1100', 'ألف ومئتان': '1200', 'ألفان ومائة': '2100', 'أربعة آلاف': '4000', 'ثلاثمائة': '300', 'أربعمائة': '400', 'ستمائة': '600', 'تسعمائة': '900', vierhundert: '400', sechshundert: '600', dreitausend: '3000', 'fünftausend': '5000', 'خمسة آلاف': '5000', 'مئتان': '200', 'مائتين': '200', 'مئة': '100', 'مائة': '100', 'خمسمائة': '500', 'ألفان': '2000', 'ألفين': '2000', 'ثلاثة آلاف': '3000', zweihundert: '200', dreihundert: '300', einhundert: '100', eintausend: '1000', zweitausend: '2000', hundert: '100', 'fünfhundert': '500', tausend: '1000' } as Record<string, string>)[w.toLowerCase()] ?? w],
        // R49/R50/R53 word counters; R54: ثلاثة عشر ألفا/dreizehntausend…
        // R23 R46: '[6236]'/'6236-mal'/'(6236) مرة' reset likewise.
        // R23 R47: '~1000'/'«1000»'/'"1000"'/'*1000'/'1000-mal.'/
        // '1000 mal!'/'1000 مرة باليوم' zeroed likewise.
        [/^[~≈«"“*]\s*/, ''], [/\s*[»"”*!]$/, ''],
        [/\s*(?:مرة يومياً|مرة يوميا|يومياً|يوميا|مرة باليوم|مرة في اليوم|مرةً|مرة|مرات|تسبيحات|تسبيحة|تسبيح|ذكر)\.?$/, ''],
      ]).trim()
        .replace(/^[\[(](.*)[\])]$/, '$1').trim()
        .replace(/\s*(?:مرة يومياً|مرة يوميا|يومياً|يوميا|مرة باليوم|مرة في اليوم|مرةً|مرة|مرات|تسبيحات|تسبيحة|تسبيح|ذكر)\.?$/, '').trim()
        .replace(/(\d)\s*[- ]?mal[.!]?$/i, '$1')
        .replace(/^[×x]\s*/i, '').replace(/\s*[x×+]$/i, '').trim();
      // R23 R42: space/apostrophe grouping ('6 236') reset too.
      // R23 R43: German dot grouping ('6.236') read as 6.
      if (/^[+-]?\d{1,3}(\.\d{3})+(,\d+)?$/.test(t)) {
        return t.replace(/\./g, '').replace(',', '.');
      }
      return /^[+-]?\d{1,3}([,٬'’_\s\u00a0\u202f]\d{3})+(\.\d+)?$/.test(t)
        ? t.replace(/[,٬'’_\s\u00a0\u202f]/g, '') : t.replace('٫', '.');
    };
    const raw = typeof v === 'number' ? v
      : typeof v === 'string' && v.trim() ? Number(grouped(v.trim())) : NaN;
    const n = Math.floor(raw);
    return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : min;
  };
  const dailyDate = normalizeDateStr(r.daily?.date) ?? '';
  const updatedRaw = typeof r.updatedAt === 'string'
    ? foldDigits(r.updatedAt.trim()) : r.updatedAt;
  const updatedMs = typeof updatedRaw === 'number' ? updatedRaw
    : typeof updatedRaw === 'string' && /^\d+$/.test(updatedRaw)
      ? Number(updatedRaw)
      : typeof updatedRaw === 'string' ? Date.parse(updatedRaw) : NaN;
  return {
    version: 1,
    lastReadGlobal: clampInt(r.lastReadGlobal, 0, TOTAL_AYAHS),
    khatmas: clampInt(r.khatmas, 0, Number.MAX_SAFE_INTEGER),
    daily:
      dailyDate === today
        ? { date: today, count: clampInt(r.daily?.count, 0, Number.MAX_SAFE_INTEGER) }
        : { date: today, count: 0 },
    // R23 R17: a junk updatedAt string ('not-a-date') survived normalize.
    updatedAt:
      Number.isFinite(updatedMs) && updatedMs > 0 && updatedMs <= Date.now() + 86400000
        ? new Date(updatedMs).toISOString()
        : null,
  };
}

/** Next ayah to read (ayah-by-ayah mode's current ayah). */
export function currentGlobalAyah(state: QuranReadingState): number {
  // R23 R17: null/NaN state crashed or produced NaN ayah lookups.
  const pos = Number((state as QuranReadingState | null)?.lastReadGlobal);
  const clean = Number.isFinite(pos) ? Math.max(0, Math.min(TOTAL_AYAHS, Math.floor(pos))) : 0;
  return clean >= TOTAL_AYAHS ? 1 : clean + 1;
}

function withDailyBump(state: QuranReadingState, now: Date): QuranReadingState['daily'] {
  const today = localDateKey(now);
  return state.daily.date === today
    ? { date: today, count: state.daily.count + 1 }
    : { date: today, count: 1 };
}

/**
 * Mark the current ayah as read and advance by one. Reading ayah 6236
 * completes a khatma (khatmas + 1, progress 100%); the next call starts
 * the new khatma at ayah 1. Pure.
 */
export function markAyahRead(
  stateInput: QuranReadingState,
  now: Date = new Date(),
): QuranReadingState {
  // F3: normalize first — a corrupt record (negative position /
  // khatmas / daily count) used to advance from the corrupt value
  // and persist it again.
  // R23 R17: invalid `now` threw RangeError from toISOString (the
  // setLastRead path was fixed in R5; this one was not).
  const safeNow = now instanceof Date && Number.isFinite(now.getTime()) ? now : new Date();
  const state = normalizeQuranReadingState(stateInput, safeNow);
  const read = currentGlobalAyah(state);
  return {
    ...state,
    lastReadGlobal: read,
    khatmas: state.khatmas + (read === TOTAL_AYAHS ? 1 : 0),
    daily: withDailyBump(state, safeNow),
    updatedAt: safeNow.toISOString(),
  };
}

/** Jump: record `globalAyah` as the last ayah read (no daily/khatma change). Pure. */
export function setLastRead(
  state: QuranReadingState,
  globalAyah: number,
  now: Date = new Date(),
): QuranReadingState {
  const cleanGlobal = quranInt(globalAyah);
  if (!Number.isInteger(cleanGlobal) || cleanGlobal < 0 || cleanGlobal > TOTAL_AYAHS) {
    throw new RangeError(`Last-read must be an integer 0..${TOTAL_AYAHS}, got ${globalAyah}`);
  }
  // Review23 R5: normalize like markAyahRead (F3) — a corrupt record
  // (negative khatmas/daily) was carried through the jump and
  // re-persisted; an invalid `now` threw RangeError from toISOString.
  const safeNow = now instanceof Date && Number.isFinite(now.getTime()) ? now : new Date();
  const normalized = normalizeQuranReadingState(state, safeNow);
  return { ...normalized, lastReadGlobal: cleanGlobal, updatedAt: safeNow.toISOString() };
}

/** Jump ayah-by-ayah mode so `globalAyah` becomes the current ayah. Pure. */
export function setCurrentAyah(
  state: QuranReadingState,
  globalAyah: number,
  now: Date = new Date(),
): QuranReadingState {
  globalToSurahAyah(globalAyah); // validates 1..6236
  return setLastRead(state, quranInt(globalAyah) - 1, now);
}

export function khatmaProgress(
  state: QuranReadingState,
  now: Date = new Date(),
): KhatmaProgress {
  const normalized = normalizeQuranReadingState(state, now);
  const current = currentGlobalAyah(normalized);
  return {
    position: normalized.lastReadGlobal,
    total: TOTAL_AYAHS,
    percent: Math.round((normalized.lastReadGlobal / TOTAL_AYAHS) * 1000) / 10,
    remaining: TOTAL_AYAHS - normalized.lastReadGlobal,
    khatmas: normalized.khatmas,
    currentGlobalAyah: current,
    current: globalToSurahAyah(current),
    dailyCount: normalized.daily.count,
    pagesTodayApprox: approxPagesForAyahCount(normalized.daily.count),
    currentPageApprox: approxPageForGlobalAyah(current),
  };
}

// --- position storage wrappers (tiny record, never throw) -------------------

function defaultStorage(): QuranStorageLike | null {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : null;
  } catch {
    return null;
  }
}

// CrossC P3-5: session cache (see azkarProgress) — a quota-failed
// khatma advance survives section switches; external writes win.
let cachedReading: QuranReadingState | null = null;
let lastSeenReadingRaw: string | null | undefined;
let readingCacheStorage: QuranStorageLike | null | undefined;
function readingRawOf(storage: QuranStorageLike | null): string | null {
  try { return storage?.getItem(QURAN_READING_STORAGE_KEY) ?? null; } catch { return null; }
}
export function loadQuranReadingState(
  storage: QuranStorageLike | null = defaultStorage(),
  now: Date = new Date(),
): QuranReadingState {
  if (storage !== readingCacheStorage) {
    readingCacheStorage = storage;
    cachedReading = null;
    lastSeenReadingRaw = undefined;
  }
  const raw = readingRawOf(storage);
  if (cachedReading && raw === lastSeenReadingRaw) {
    cachedReading = normalizeQuranReadingState(cachedReading, now);
    return cachedReading;
  }
  lastSeenReadingRaw = raw;
  try {
    cachedReading = normalizeQuranReadingState(raw ? JSON.parse(raw) : null, now);
  } catch {
    cachedReading = emptyQuranReadingState(now);
  }
  return cachedReading;
}

/** Returns false when storage is missing/full — caller keeps in-memory state. */
export function saveQuranReadingState(
  stateInput: QuranReadingState,
  storage: QuranStorageLike | null = defaultStorage(),
): boolean {
  const dailyDate = stateInput?.daily?.date;
  // Review23 R5: shape-only check let 2026-02-31 roll over to
  // 2026-03-03 and persist that invented day (azkar save fixed the
  // same class with isRealDateStr). Impossible date -> today.
  const cleanDaily = normalizeDateStr(dailyDate);
  const state = normalizeQuranReadingState(stateInput,
    cleanDaily ? new Date(`${cleanDaily}T12:00:00Z`) : undefined);
  readingCacheStorage = storage;
  cachedReading = state;
  if (!storage) return false;
  const raw = JSON.stringify(state);
  try {
    storage.setItem(QURAN_READING_STORAGE_KEY, raw);
    lastSeenReadingRaw = raw;
    return true;
  } catch {
    lastSeenReadingRaw = readingRawOf(storage);
    return false;
  }
}
