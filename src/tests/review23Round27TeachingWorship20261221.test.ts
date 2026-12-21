// Review23 ROUND27 teaching/games/homework/sets/worship — 2026-12-21.
// NEW only (rounds 1-26 deduped): filterVerbs returning B1 verbs past
// the A2 cap + variant level/class/topic tokens, imported level
// spellings ('A 2', 'Level B1', Arabic digit) demoted to A1 + set-kind
// derivation ignoring padded kind/wordType and trusting 'false'
// hasGrammar, grammar kind hyphen spellings + junk-object rule/example
// fields printing '[object Object]' + NFD highlight, active homework
// session lost on padded assignmentId, prayer padded/Arabic-digit
// date falling back to today + string coords ignored, race padded
// day keys (patch/toggle/can-mark/board/Friday score), azkar/tasbih
// writers wiping counts on a padded stored date, Quran string
// surah/ayah numbers throwing, weather cache padded city + cached
// isDay:'false' reading as day, certificate filename crash on
// null/numeric id, worksheet NFD domain detection + flag/ZWJ emoji
// surviving stripEmoji.
// Unwired on purpose: run directly with
// `TZ=Africa/Cairo npx tsx src/tests/review23Round27TeachingWorship20261221.test.ts`.
import assert from 'node:assert/strict';
import { filterVerbs, ALL_VERB_CLASSIFICATIONS } from '../shared/verbEngine';
import { clampLernstudioLevel, resolveSetKindFromContent } from '../shared/lernstudioAiUtils';
import {
  inferSetKind, isGrammarSet, normalizeGrammarExample, normalizeGrammarRule,
} from '../shared/grammarEngine';
import {
  loadActiveHomeworkSession, saveActiveHomeworkSession,
} from '../shared/homeworkGamification';
import { computePrayerTimes, formatCountdown } from '../services/worship/prayerTimes';
import {
  canMarkRacePrayer, isFridayKey, patchRaceDay, raceBoardDays,
  raceDayMax, raceDayScore, toggleRacePrayer,
} from '../services/worship/raceTracker';
import { azkarCount, setAzkarCount } from '../services/worship/azkarProgress';
import { getAzkar } from '../services/worship/azkarData';
import { tapTasbih } from '../services/worship/tasbih';
import {
  ayahAudioUrl, getSurah, globalToSurahAyah, parseAlQuranCloudSurahResponse,
  setCurrentAyah, emptyQuranReadingState, surahAyahToGlobal,
} from '../services/worship/quranService';
import { readCachedWeather } from '../services/worship/weather';
import { buildCertificateDownloadFilename } from '../utils/certificateExportUtils';
import { detectSetDomains, stripEmoji } from '../shared/lernstudioWorksheetBuilder';

const checks: Array<[string, () => void]> = [];
const check = (name: string, fn: () => void) => { checks.push([name, fn]); };

check('verbs: filterVerbs never returns B1+; variant tokens match', () => {
  assert.ok(filterVerbs({}).every((v) => v.level === 'A1' || v.level === 'A2'),
    'filterVerbs({}) leaked B1 verbs past the A2 cap');
  assert.equal(filterVerbs({ levels: [' b1 ' as any] }).length, 0, 'B1 filter returned B1 verbs');
  assert.ok(filterVerbs({ levels: [' a2 ' as any] }).length > 0, "padded ' a2 ' matched nothing");
  assert.ok(filterVerbs({ levels: ['a2' as any] }).every((v) => v.level === 'A2'));
  const cls = ALL_VERB_CLASSIFICATIONS[0];
  assert.ok(filterVerbs({ classifications: [` ${cls.toLowerCase()} ` as any] }).length > 0,
    'padded/cased classification matched nothing');
});

check('sets: imported level spellings clamp to A2, not demote to A1', () => {
  assert.equal(clampLernstudioLevel('A 2'), 'A2');
  assert.equal(clampLernstudioLevel('Level B1'), 'A2', 'prefixed B1 demoted to A1 instead of A2 cap');
  assert.equal(clampLernstudioLevel('CEFR A2.1'), 'A2');
  assert.equal(clampLernstudioLevel('A٢'), 'A2', 'Arabic-digit level demoted');
  assert.equal(clampLernstudioLevel('a-1'), 'A1');
  assert.equal(clampLernstudioLevel('banana'), 'A1');
});

check('sets: kind derivation canonicalises kind/wordType, distrusts false-string grammar', () => {
  const verbs = [{ wordType: ' Verb ' }, { wordType: 'VERB' }];
  assert.equal(resolveSetKindFromContent(' verb_group ' as any, verbs as any, false), 'verb_group');
  assert.equal(resolveSetKindFromContent('verb-group' as any, verbs as any, false), 'verb_group');
  assert.equal(resolveSetKindFromContent(' Grammar ' as any, [{ wordType: 'noun' }] as any, true), 'grammar');
  assert.equal(resolveSetKindFromContent('grammar' as any, [{ wordType: 'noun' }] as any, 'false' as any), 'vocab',
    "'false' hasGrammar labelled a vocab set grammar");
  assert.equal(resolveSetKindFromContent('verb_group' as any, [null, { wordType: 'verb' }] as any, false), 'vocab',
    'junk item entry crashed / counted as verb');
});

check('grammar: hyphen kind, junk-object fields, NFD highlight', () => {
  assert.equal(inferSetKind({ setKind: 'verb-group', items: [] } as any), 'verb_group');
  assert.equal(isGrammarSet({ setKind: ' Grammar ', items: [] } as any), true);
  const rule = normalizeGrammarRule({ title: {}, summaryAr: { x: 1 }, summaryDe: 'Regel' } as any, 0);
  assert.ok(rule && !rule.title.includes('[object'), `junk title printed: ${rule?.title}`);
  assert.ok(rule && !rule.summaryAr.includes('[object'), `junk summary printed: ${rule?.summaryAr}`);
  assert.equal(normalizeGrammarExample({ german: {}, arabic: 'x' } as any, 0), null,
    'junk-object german kept as an example');
  const ex = normalizeGrammarExample(
    { german: 'Ich bin schön.', arabic: 'x', highlight: 'scho\u0308n' } as any, 0);
  assert.ok(ex?.highlight, 'NFD highlight dropped as stale');
});

check('homework: active session survives padded assignmentId', () => {
  const store = new Map<string, string>();
  (globalThis as any).window = {};
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
  };
  try {
    saveActiveHomeworkSession({
      version: 1, assignmentId: ' hw27 ', updatedAtMs: Date.now(),
    } as any);
    assert.ok(loadActiveHomeworkSession('hw27'), 'padded-id session lost on load');
    assert.ok(loadActiveHomeworkSession(' hw27 '), 'padded load id lost the session');
  } finally {
    delete (globalThis as any).window;
    delete (globalThis as any).localStorage;
  }
});

check('prayer: padded/Arabic-digit date and string coords honoured', () => {
  assert.equal(computePrayerTimes(' 2026-12-20 ').dateStr, '2026-12-20',
    'padded date fell back to today');
  assert.equal(computePrayerTimes('٢٠٢٦-١٢-٢٠').dateStr, '2026-12-20',
    'Arabic-digit date fell back to today');
  const day = computePrayerTimes('2026-12-21', { latitude: '31.2', longitude: '29.9' } as any);
  assert.equal(day.latitude, 31.2, 'string latitude ignored for Cairo');
  assert.equal(day.longitude, 29.9);
  assert.equal(formatCountdown('61000' as any), '00:01:01', 'string countdown rendered 0');
  assert.equal(formatCountdown(61000, 'false' as any), '00:01:01', "'false' short flag shortened");
});

check('race: padded day keys patch/toggle/score like clean keys', () => {
  // 2026-12-25 is a Friday.
  assert.equal(isFridayKey(' 2026-12-25 '), true);
  assert.equal(raceDayMax(' 2026-12-25 '), 10);
  const day: any = { p: [1, 1, 1, 1, 1], a: 3, q: 1, t: 1, k: 1, f: 0 };
  assert.equal(raceDayScore(day, ' 2026-12-25 '), 10, 'padded Friday lost the Kahf point');
  const patched = patchRaceDay({}, ' 2026-12-21 ', (d) => ({ ...d, q: 1 }));
  assert.equal(patched['2026-12-21']?.q, 1, 'padded patch key silently dropped');
  const toggled = toggleRacePrayer({}, ' 2026-12-20 ', 'fajr');
  assert.equal(toggled?.['2026-12-20']?.p[0], 1, 'padded toggle key marked nothing');
  assert.equal(canMarkRacePrayer(' 2026-12-20 ', 0, new Date('2026-12-21T12:00:00Z')), true,
    'padded past day not markable');
  const board = raceBoardDays({ '2026-12-20': day }, ' 2026-12-21 ');
  assert.equal(board['2026-12-20'], 9, 'padded board today shifted the window');
});

check('azkar/tasbih: writers keep counts on a padded stored date', () => {
  const first = getAzkar('morning')[0];
  const progress: any = { date: ' 2026-12-20 ', morning: { [first.id]: 1 }, evening: {} };
  const next = setAzkarCount(progress, 'morning', first.id, 2);
  assert.equal(next.date, '2026-12-20', 'padded date jumped to today, wiping the record day');
  assert.equal(azkarCount(next, 'morning', first.id), Math.min(2, first.repeat));
  const tapped = tapTasbih({
    date: ' 2026-12-20 ', phraseId: 'subhanallah', target: 33, count: 5, total: 5,
  } as any);
  assert.equal(tapped.state.date, '2026-12-20');
  assert.equal(tapped.state.count, 6, 'padded tasbih date zeroed the round on tap');
  assert.equal(tapped.state.total, 6);
});

check('quran: string surah/ayah numbers resolve instead of throwing', () => {
  assert.equal(getSurah('2' as any).number, 2);
  assert.equal(surahAyahToGlobal('2' as any, '255' as any), 262);
  assert.deepEqual(
    (({ surah, ayah }) => ({ surah, ayah }))(globalToSurahAyah('262' as any)),
    { surah: 2, ayah: 255 });
  assert.ok(ayahAudioUrl('262' as any, { bitrate: '64', edition: ' ar.alafasy ' } as any)
    .includes('/64/ar.alafasy/262.mp3'), 'string bitrate/padded edition fell back');
  const meta = getSurah(112);
  const payload = {
    data: {
      number: '112',
      ayahs: Array.from({ length: meta.ayahCount }, (_, i) => ({
        number: String(meta.firstGlobalAyah + i),
        numberInSurah: String(i + 1),
        text: 'نص',
      })),
    },
  };
  assert.equal(parseAlQuranCloudSurahResponse(payload, '112' as any).length, meta.ayahCount,
    'string-numbered surah payload rejected');
  assert.equal(setCurrentAyah(emptyQuranReadingState(), '262' as any).lastReadGlobal, 261);
});

check('weather cache: padded city reads back; cached false isDay is night', () => {
  const store = new Map<string, string>();
  (globalThis as any).window = {};
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
  };
  try {
    store.set('dl_worship_weather_v1_alexandria', JSON.stringify({
      cityId: ' Alexandria ', temperature: 20, apparentTemperature: 19,
      humidity: 50, windKmh: 5, weatherCode: 0, isDay: 'false',
      kind: 'clear-day', todayMax: 25, todayMin: 15,
      fetchedAt: String(Date.now()),
    }));
    const got = readCachedWeather(' Alexandria ');
    assert.ok(got, 'padded city/cache entry missed');
    assert.equal(got?.cityId, 'alexandria');
    assert.equal(got?.isDay, false, "cached isDay:'false' read as day");
    assert.equal(got?.kind, 'clear-night');
  } finally {
    delete (globalThis as any).window;
    delete (globalThis as any).localStorage;
  }
});

check('certificates: download filename survives null/numeric id', () => {
  assert.ok(buildCertificateDownloadFilename(null as any).includes('Student'));
  const name = buildCertificateDownloadFilename(
    { recipientName: 'Ali', title: 'A1', id: 123456 } as any);
  assert.ok(name.includes('3456'), `numeric id suffix lost: ${name}`);
});

check('worksheet: NFD domains detected; flag/ZWJ emoji stripped', () => {
  const domains = detectSetDomains({
    title: 'Mo\u0308bel und Ko\u0308rper', topic: '', items: [],
  } as any);
  assert.ok(domains.has('furniture'), 'NFD Möbel domain missed');
  assert.ok(domains.has('body'), 'NFD Körper domain missed');
  assert.equal(stripEmoji('Hund 🇪🇬 🐶‍🦺 👍🏽'), 'Hund');
});

let failed = 0;
for (const [name, fn] of checks) {
  try { fn(); console.log(`ok - ${name}`); }
  catch (e) { failed++; console.log(`FAIL - ${name}: ${(e as Error).message}`); }
}
if (failed) { console.log(`${failed}/${checks.length} failed`); process.exit(1); }
console.log(`all ${checks.length} checks passed`);
