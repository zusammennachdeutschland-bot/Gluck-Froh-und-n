/**
 * Azkar + Quran data/services (2026-12-17, Ideas 3/4/10).
 * Run: npx tsx src/tests/worshipAzkarQuran20261217.test.ts
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  MORNING_AZKAR,
  EVENING_AZKAR,
  getAzkar,
  getZikr,
} from '../services/worship/azkarData';
import {
  AZKAR_PROGRESS_STORAGE_KEY,
  azkarCompletion,
  azkarCount,
  completeZikr,
  emptyAzkarProgress,
  incrementAzkar,
  isZikrDone,
  loadAzkarProgress,
  localDateKey,
  normalizeAzkarProgress,
  resetAzkarProgress,
  saveAzkarProgress,
  setAzkarCount,
} from '../services/worship/azkarProgress';
import {
  QURAN_OFFLINE_MESSAGE,
  QuranOfflineError,
  SURAHS,
  TOTAL_AYAHS,
  alQuranCloudSurahUrl,
  approxPageForGlobalAyah,
  approxPagesForAyahCount,
  ayahAudioUrl,
  currentGlobalAyah,
  emptyQuranReadingState,
  fetchAyah,
  fetchSurahAyahs,
  getSurah,
  globalToSurahAyah,
  khatmaProgress,
  loadQuranReadingState,
  markAyahRead,
  normalizeQuranReadingState,
  parseAlQuranCloudSurahResponse,
  revelationLabelArabic,
  saveQuranReadingState,
  setCurrentAyah,
  setLastRead,
  surahAudioUrl,
  surahAyahToGlobal,
  type QuranCacheAdapter,
} from '../services/worship/quranService';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (rel: string): string => readFileSync(join(root, rel), 'utf8');

let passed = 0;
function check(name: string, fn: () => void): void {
  fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}
async function checkAsync(name: string, fn: () => Promise<void>): Promise<void> {
  await fn();
  passed += 1;
  console.log(`  ✓ ${name}`);
}

function fakeStorage() {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
  };
}

// --- azkar data -------------------------------------------------------------

check('azkar: ~15+ each period, unique ids, sane repeats, text+virtue present', () => {
  for (const [period, list] of [['morning', MORNING_AZKAR], ['evening', EVENING_AZKAR]] as const) {
    assert.ok(list.length >= 15, `${period} has ${list.length}`);
    assert.equal(getAzkar(period), list);
    const ids = new Set(list.map((z) => z.id));
    assert.equal(ids.size, list.length, `${period} ids unique`);
    for (const z of list) {
      assert.equal(z.period, period);
      assert.ok(z.id.startsWith(period === 'morning' ? 'm-' : 'e-'), z.id);
      assert.ok(z.title.trim() && z.text.trim().length > 10 && z.virtue.trim(), z.id);
      assert.ok(Number.isInteger(z.repeat) && z.repeat >= 1 && z.repeat <= 100, z.id);
    }
  }
  const allIds = [...MORNING_AZKAR, ...EVENING_AZKAR].map((z) => z.id);
  assert.equal(new Set(allIds).size, allIds.length);
});

check('azkar: required texts with their customary counts', () => {
  const expect: Array<[Parameters<typeof getZikr>[0], string, number, string]> = [
    ['morning', 'm-ayat-al-kursi', 1, 'الْحَيُّ الْقَيُّومُ'],
    ['evening', 'e-ayat-al-kursi', 1, 'الْحَيُّ الْقَيُّومُ'],
    ['morning', 'm-al-ikhlas', 3, 'قُلْ هُوَ اللَّهُ أَحَدٌ'],
    ['morning', 'm-al-falaq', 3, 'بِرَبِّ الْفَلَقِ'],
    ['evening', 'e-an-nas', 3, 'بِرَبِّ النَّاسِ'],
    ['morning', 'm-sayyid-al-istighfar', 1, 'أَبُوءُ لَكَ بِنِعْمَتِكَ'],
    ['morning', 'm-subhanallah-wa-bihamdihi-100', 100, 'سُبْحَانَ اللَّهِ وَبِحَمْدِهِ'],
    ['evening', 'e-subhanallah-wa-bihamdihi-100', 100, 'سُبْحَانَ اللَّهِ وَبِحَمْدِهِ'],
    ['morning', 'm-la-ilaha-wahdahu-10', 10, 'وَحْدَهُ لَا شَرِيكَ لَهُ'],
    ['morning', 'm-bismillahilladhi', 3, 'لَا يَضُرُّ مَعَ اسْمِهِ شَيْءٌ'],
    ['evening', 'e-raditu-billahi-rabba', 3, 'رَضِيتُ بِاللَّهِ رَبًّا'],
    ['morning', 'm-allahumma-bika-asbahna', 1, 'بِكَ أَصْبَحْنَا'],
    ['evening', 'e-allahumma-bika-amsayna', 1, 'بِكَ أَمْسَيْنَا'],
    ['morning', 'm-hasbiyallah', 7, 'حَسْبِيَ اللَّهُ'],
    ['evening', 'e-hasbiyallah', 7, 'حَسْبِيَ اللَّهُ'],
  ];
  for (const [period, id, repeat, fragment] of expect) {
    const z = getZikr(period, id);
    assert.ok(z, id);
    assert.equal(z!.repeat, repeat, id);
    assert.ok(z!.text.includes(fragment), `${id} text`);
  }
  // Morning/evening wording actually differs where it should.
  assert.ok(getZikr('morning', 'm-asbahna-wa-asbaha-al-mulk')!.text.includes('أَصْبَحْنَا'));
  assert.ok(getZikr('evening', 'e-amsayna-wa-amsa-al-mulk')!.text.includes('أَمْسَيْنَا'));
});

// --- azkar progress -----------------------------------------------------------

check('azkar progress: increment clamps at repeat, completion % both ways', () => {
  let p = emptyAzkarProgress('2026-12-17');
  assert.deepEqual(azkarCompletion(p, 'morning'), {
    done: 0,
    total: MORNING_AZKAR.length,
    percent: 0,
    completedRepeats: 0,
    totalRepeats: MORNING_AZKAR.reduce((s, z) => s + z.repeat, 0),
    repeatPercent: 0,
  });
  p = incrementAzkar(p, 'morning', 'm-ayat-al-kursi');
  p = incrementAzkar(p, 'morning', 'm-ayat-al-kursi'); // past target: stays 1
  assert.equal(azkarCount(p, 'morning', 'm-ayat-al-kursi'), 1);
  assert.ok(isZikrDone(p, 'morning', 'm-ayat-al-kursi'));
  p = setAzkarCount(p, 'morning', 'm-subhanallah-wa-bihamdihi-100', 250);
  assert.equal(azkarCount(p, 'morning', 'm-subhanallah-wa-bihamdihi-100'), 100);
  p = setAzkarCount(p, 'morning', 'm-subhanallah-wa-bihamdihi-100', -5);
  assert.equal(azkarCount(p, 'morning', 'm-subhanallah-wa-bihamdihi-100'), 0);
  assert.ok(!('m-subhanallah-wa-bihamdihi-100' in p.morning), 'zero removes entry (tiny record)');
  p = completeZikr(p, 'evening', 'e-hasbiyallah');
  assert.equal(azkarCount(p, 'evening', 'e-hasbiyallah'), 7);
  // Unknown id is a no-op, never stored.
  assert.equal(incrementAzkar(p, 'morning', 'm-nope'), p);
  const c = azkarCompletion(p, 'morning');
  assert.equal(c.done, 1);
  assert.equal(c.percent, Math.round((1 / MORNING_AZKAR.length) * 100));
  // Full completion.
  let full = emptyAzkarProgress('2026-12-17');
  for (const z of MORNING_AZKAR) full = completeZikr(full, 'morning', z.id);
  assert.equal(azkarCompletion(full, 'morning').percent, 100);
  assert.equal(azkarCompletion(full, 'morning').repeatPercent, 100);
  // Reset one period keeps the other + date.
  const reset = resetAzkarProgress(p, 'evening');
  assert.deepEqual(reset.evening, {});
  assert.equal(reset.morning['m-ayat-al-kursi'], 1);
  assert.equal(reset.date, '2026-12-17');
});

check('azkar progress: daily reset + garbage sanitizing (pure)', () => {
  const yesterday = {
    date: '2026-12-16',
    morning: { 'm-ayat-al-kursi': 1 },
    evening: { 'e-hasbiyallah': 7 },
  };
  assert.deepEqual(normalizeAzkarProgress(yesterday, '2026-12-17'), emptyAzkarProgress('2026-12-17'));
  assert.deepEqual(normalizeAzkarProgress(null, '2026-12-17'), emptyAzkarProgress('2026-12-17'));
  assert.deepEqual(normalizeAzkarProgress('junk', '2026-12-17'), emptyAzkarProgress('2026-12-17'));
  const sameDay = normalizeAzkarProgress(
    {
      date: '2026-12-17',
      morning: { 'm-al-ikhlas': 99, 'm-unknown': 5, 'm-al-falaq': 0, 'm-an-nas': 'x' },
      evening: null,
    },
    '2026-12-17',
  );
  assert.deepEqual(sameDay.morning, { 'm-al-ikhlas': 3 }); // clamped, junk dropped
  assert.deepEqual(sameDay.evening, {});
  assert.equal(localDateKey(new Date(Date.UTC(2026, 11, 17, 10, 0))), '2026-12-17');
});

check('azkar progress: tiny storage round-trip, full storage never throws', () => {
  const storage = fakeStorage();
  const now = new Date(2026, 11, 17, 8, 0);
  let p = loadAzkarProgress(storage, now);
  p = incrementAzkar(p, 'morning', 'm-al-ikhlas');
  assert.equal(saveAzkarProgress(p, storage), true);
  const raw = storage.map.get(AZKAR_PROGRESS_STORAGE_KEY)!;
  assert.ok(raw.length < 200, `record stays tiny (${raw.length} bytes)`);
  assert.equal(azkarCount(loadAzkarProgress(storage, now), 'morning', 'm-al-ikhlas'), 1);
  // Next day through storage: reset.
  assert.deepEqual(loadAzkarProgress(storage, new Date(2026, 11, 18, 8, 0)).morning, {});
  const full = {
    getItem: () => '{broken json',
    setItem: () => {
      throw new Error('QuotaExceededError');
    },
  };
  assert.deepEqual(loadAzkarProgress(full, now), emptyAzkarProgress('2026-12-17'));
  assert.equal(saveAzkarProgress(p, full), false);
  assert.equal(saveAzkarProgress(p, null), false);
});

// --- surah metadata + conversion ----------------------------------------------

check('quran: 114 surahs, ayah counts sum to 6236, first-ayah offsets chain', () => {
  assert.equal(SURAHS.length, 114);
  assert.equal(SURAHS.reduce((s, x) => s + x.ayahCount, 0), TOTAL_AYAHS);
  assert.equal(TOTAL_AYAHS, 6236);
  SURAHS.forEach((s, i) => {
    assert.equal(s.number, i + 1);
    assert.ok(s.nameArabic.trim() && s.nameTransliterated.trim());
    assert.ok(s.revelation === 'Makki' || s.revelation === 'Madani');
    if (i > 0) {
      assert.equal(s.firstGlobalAyah, SURAHS[i - 1].firstGlobalAyah + SURAHS[i - 1].ayahCount);
    }
  });
  assert.deepEqual(
    { ...getSurah(1) },
    { number: 1, nameArabic: 'الفاتحة', nameTransliterated: 'Al-Fatiha', ayahCount: 7, revelation: 'Makki', firstGlobalAyah: 1 },
  );
  assert.equal(getSurah(2).ayahCount, 286);
  assert.equal(getSurah(9).revelation, 'Madani');
  assert.equal(getSurah(36).nameArabic, 'يس');
  assert.equal(getSurah(114).nameArabic, 'الناس');
  assert.equal(getSurah(114).firstGlobalAyah, 6231);
  assert.equal(revelationLabelArabic('Makki'), 'مكية');
  assert.equal(revelationLabelArabic('Madani'), 'مدنية');
  assert.throws(() => getSurah(0), RangeError);
  assert.throws(() => getSurah(115), RangeError);
});

check('quran: global <-> surah/ayah roundtrip for every ayah + known anchors', () => {
  // Ayat al-Kursi is 2:255 = global 262 (also the CDN docs example).
  assert.equal(surahAyahToGlobal(2, 255), 262);
  assert.deepEqual(globalToSurahAyah(262), { surah: 2, ayah: 255, surahNameArabic: 'البقرة' });
  assert.equal(surahAyahToGlobal(1, 1), 1);
  assert.equal(surahAyahToGlobal(114, 6), 6236);
  assert.deepEqual(globalToSurahAyah(6236), { surah: 114, ayah: 6, surahNameArabic: 'الناس' });
  assert.deepEqual(globalToSurahAyah(8), { surah: 2, ayah: 1, surahNameArabic: 'البقرة' });
  for (let g = 1; g <= TOTAL_AYAHS; g += 1) {
    const ref = globalToSurahAyah(g);
    assert.equal(surahAyahToGlobal(ref.surah, ref.ayah), g);
  }
  assert.throws(() => globalToSurahAyah(0), RangeError);
  assert.throws(() => globalToSurahAyah(6237), RangeError);
  assert.throws(() => surahAyahToGlobal(1, 8), RangeError);
  assert.throws(() => surahAyahToGlobal(2, 0), RangeError);
});

check('quran: audio URLs follow the verified Islamic Network CDN pattern', () => {
  assert.equal(ayahAudioUrl(262), 'https://cdn.islamic.network/quran/audio/128/ar.alafasy/262.mp3');
  assert.equal(ayahAudioUrl(1), 'https://cdn.islamic.network/quran/audio/128/ar.alafasy/1.mp3');
  assert.equal(
    ayahAudioUrl(6236, { bitrate: 64 }),
    'https://cdn.islamic.network/quran/audio/64/ar.alafasy/6236.mp3',
  );
  assert.equal(surahAudioUrl(114), 'https://cdn.islamic.network/quran/audio-surah/128/ar.alafasy/114.mp3');
  assert.throws(() => ayahAudioUrl(0), RangeError);
  assert.equal(alQuranCloudSurahUrl(2), 'https://api.alquran.cloud/v1/surah/2/quran-uthmani');
  assert.equal(approxPageForGlobalAyah(1), 1);
  assert.equal(approxPageForGlobalAyah(6236), 604);
  assert.equal(approxPagesForAyahCount(6236), 604);
  assert.equal(approxPagesForAyahCount(0), 0);
});

// --- fetch / cache / offline ----------------------------------------------------

function surahFixture(surah: number) {
  const meta = getSurah(surah);
  return {
    code: 200,
    status: 'OK',
    data: {
      number: surah,
      name: `سورة ${meta.nameArabic}`,
      englishName: meta.nameTransliterated,
      numberOfAyahs: meta.ayahCount,
      revelationType: meta.revelation === 'Makki' ? 'Meccan' : 'Medinan',
      ayahs: Array.from({ length: meta.ayahCount }, (_, i) => ({
        number: meta.firstGlobalAyah + i,
        text: `نص الآية ${i + 1}`,
        numberInSurah: i + 1,
      })),
    },
  };
}

check('quran: parse validates shape/counts, rejects corrupt payloads', () => {
  const ayahs = parseAlQuranCloudSurahResponse(surahFixture(112), 112);
  assert.equal(ayahs.length, 4);
  assert.deepEqual(ayahs[0], {
    globalAyah: 6222,
    surah: 112,
    ayah: 1,
    text: 'نص الآية 1',
    audioUrl: 'https://cdn.islamic.network/quran/audio/128/ar.alafasy/6222.mp3',
  });
  assert.throws(() => parseAlQuranCloudSurahResponse(null, 112));
  assert.throws(() => parseAlQuranCloudSurahResponse(surahFixture(113), 112));
  const short = surahFixture(112);
  short.data.ayahs.pop();
  assert.throws(() => parseAlQuranCloudSurahResponse(short, 112));
  const blank = surahFixture(112);
  blank.data.ayahs[0].text = '  ';
  assert.throws(() => parseAlQuranCloudSurahResponse(blank, 112));
});

async function fetchChecks(): Promise<void> {
  await checkAsync('quran: fetch caches whole surah, second read is cache-only', async () => {
    const store = new Map<string, unknown>();
    const cache: QuranCacheAdapter = {
      get: async (k) => store.get(k) ?? null,
      set: async (k, v) => void store.set(k, v),
      clear: async () => store.clear(),
    };
    let calls = 0;
    const fetchFn = (async (url: string) => {
      calls += 1;
      assert.equal(url, 'https://api.alquran.cloud/v1/surah/112/quran-uthmani');
      return { ok: true, status: 200, json: async () => surahFixture(112) };
    }) as unknown as typeof fetch;

    const first = await fetchSurahAyahs(112, { fetchFn, cache });
    assert.equal(first.source, 'network');
    assert.equal(first.ayahs.length, 4);
    assert.equal(calls, 1);
    assert.ok(store.has('quran-uthmani:112'));

    const second = await fetchSurahAyahs(112, {
      cache,
      fetchFn: (async () => {
        throw new Error('must not hit network');
      }) as unknown as typeof fetch,
    });
    assert.equal(second.source, 'cache');
    assert.deepEqual(second.ayahs, first.ayahs);

    const ayah = await fetchAyah(6225, { cache }); // 112:4 from cache
    assert.equal(ayah.ayah, 4);
  });

  await checkAsync('quran: offline + uncached throws Arabic QuranOfflineError', async () => {
    const emptyCache: QuranCacheAdapter = { get: async () => null, set: async () => undefined };
    const deadFetch = (async () => {
      throw new TypeError('Failed to fetch');
    }) as unknown as typeof fetch;
    await assert.rejects(
      fetchSurahAyahs(2, { cache: emptyCache, fetchFn: deadFetch }),
      (err: unknown) => {
        assert.ok(err instanceof QuranOfflineError);
        assert.equal((err as Error).message, QURAN_OFFLINE_MESSAGE);
        return true;
      },
    );
    const http500 = (async () => ({ ok: false, status: 500, json: async () => ({}) })) as unknown as typeof fetch;
    await assert.rejects(fetchSurahAyahs(2, { cache: null, fetchFn: http500 }), QuranOfflineError);
    // Corrupt cache entry falls through to network instead of rendering junk.
    const corrupt: QuranCacheAdapter = { get: async () => ({ data: 'junk' }), set: async () => undefined };
    const okFetch = (async () => ({
      ok: true,
      status: 200,
      json: async () => surahFixture(108),
    })) as unknown as typeof fetch;
    const recovered = await fetchSurahAyahs(108, { cache: corrupt, fetchFn: okFetch });
    assert.equal(recovered.source, 'network');
    assert.equal(recovered.ayahs.length, 3);
  });
}

// --- khatma / ayah-by-ayah state ------------------------------------------------

check('quran state: mark-read advances, daily count, khatma wrap at 6236', () => {
  const day1 = new Date(2026, 11, 17, 9, 0);
  let s = emptyQuranReadingState(day1);
  assert.equal(currentGlobalAyah(s), 1);
  s = markAyahRead(s, day1);
  s = markAyahRead(s, day1);
  assert.equal(s.lastReadGlobal, 2);
  assert.equal(currentGlobalAyah(s), 3);
  assert.equal(s.daily.count, 2);
  assert.equal(s.khatmas, 0);

  // Jump near the end, finish the khatma.
  s = setCurrentAyah(s, 6236, day1);
  assert.equal(s.lastReadGlobal, 6235);
  assert.equal(currentGlobalAyah(s), 6236);
  s = markAyahRead(s, day1);
  assert.equal(s.lastReadGlobal, 6236);
  assert.equal(s.khatmas, 1);
  assert.equal(currentGlobalAyah(s), 1); // new khatma starts
  const done = khatmaProgress(s, day1);
  assert.equal(done.percent, 100);
  assert.equal(done.remaining, 0);
  assert.equal(done.current.surah, 1);
  s = markAyahRead(s, day1); // first ayah of the new khatma
  assert.equal(s.lastReadGlobal, 1);
  assert.equal(s.khatmas, 1);

  // Next day: daily resets, position/khatmas survive.
  const day2 = new Date(2026, 11, 18, 9, 0);
  const normalized = normalizeQuranReadingState(s, day2);
  assert.equal(normalized.daily.count, 0);
  assert.equal(normalized.lastReadGlobal, 1);
  assert.equal(normalized.khatmas, 1);
  const bumped = markAyahRead(s, day2); // stale daily date handled in mark too
  assert.equal(bumped.daily.count, 1);
  assert.equal(bumped.daily.date, '2026-12-18');
});

check('quran state: progress math, setLastRead validation, garbage normalize', () => {
  const now = new Date(2026, 11, 17, 9, 0);
  let s = setLastRead(emptyQuranReadingState(now), 3118, now); // exactly half
  s = { ...s, khatmas: 2, daily: { date: '2026-12-17', count: 103 } };
  const p = khatmaProgress(s, now);
  assert.equal(p.position, 3118);
  assert.equal(p.total, 6236);
  assert.equal(p.percent, 50);
  assert.equal(p.remaining, 3118);
  assert.equal(p.khatmas, 2);
  assert.equal(p.currentGlobalAyah, 3119);
  assert.equal(p.dailyCount, 103);
  assert.equal(p.pagesTodayApprox, 10); // 103 ayahs ≈ 10 pages
  assert.ok(p.currentPageApprox >= 302 && p.currentPageApprox <= 303);
  assert.throws(() => setLastRead(s, 6237), RangeError);
  assert.throws(() => setLastRead(s, -1), RangeError);
  assert.throws(() => setCurrentAyah(s, 0), RangeError);
  const garbage = normalizeQuranReadingState(
    { lastReadGlobal: 99999, khatmas: -3, daily: { date: '2026-12-17', count: 'x' } },
    now,
  );
  assert.equal(garbage.lastReadGlobal, 6236);
  assert.equal(garbage.khatmas, 0);
  assert.equal(garbage.daily.count, 0);
  assert.deepEqual(normalizeQuranReadingState(null, now), emptyQuranReadingState(now));
});

check('quran state: tiny storage round-trip, full storage never throws', () => {
  const storage = fakeStorage();
  const now = new Date(2026, 11, 17, 9, 0);
  const s = markAyahRead(emptyQuranReadingState(now), now);
  assert.equal(saveQuranReadingState(s, storage), true);
  assert.equal(loadQuranReadingState(storage, now).lastReadGlobal, 1);
  assert.equal(loadQuranReadingState(storage, new Date(2026, 11, 19)).daily.count, 0);
  const full = {
    getItem: () => '{broken',
    setItem: () => {
      throw new Error('QuotaExceededError');
    },
  };
  assert.deepEqual(loadQuranReadingState(full, now), emptyQuranReadingState(now));
  assert.equal(saveQuranReadingState(s, full), false);
});

check('storage discipline: ayah text is IndexedDB, never localStorage', () => {
  const src = read('src/services/worship/quranService.ts');
  assert.ok(src.includes('indexedDB.open'), 'text cache must use IndexedDB');
  // The only localStorage touchpoints are the tiny position record helpers.
  const localStorageUses = src.match(/localStorage/g) ?? [];
  assert.ok(localStorageUses.length <= 4, `localStorage mentions: ${localStorageUses.length}`);
  assert.ok(!/localStorage\.setItem\([^)]*(text|ayahs|surah)/i.test(src));
});

await fetchChecks();
console.log(`\nworshipAzkarQuran20261217: ${passed} checks passed`);
