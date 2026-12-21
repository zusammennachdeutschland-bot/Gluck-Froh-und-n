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
    const raw = typeof v === 'number' ? v
      : typeof v === 'string' && v.trim() ? Number(foldDigits(v.trim())) : NaN;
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
