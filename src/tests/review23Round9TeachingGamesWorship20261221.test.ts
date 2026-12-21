// Review23 ROUND9 teaching/games/homework/sets+worship — 2026-12-21.
// Unwired on purpose: run directly with
// `TZ=Africa/Cairo tsx src/tests/review23Round9TeachingGamesWorship20261221.test.ts`.
import assert from 'node:assert/strict';
import { isGermanNumberWord, isGreetingOrPoliteTerm } from '../shared/lernstudioDistractors';
import {
  isGermanNumberWord as isNumUtils,
  isGreetingOrPoliteTerm as isGreetUtils
} from '../utils/lernstudioDistractors';
import {
  conjugateGermanVerb,
  detectWordType,
  extractNumeralForItem,
  isValidOddOneOut,
  paginateBlocks
} from '../shared/lernstudioWorksheetBuilder';
import {
  buildSelectableHomeworkSets,
  filterLernstudioSetsByQuery,
  getItemTranslation,
  matchesGradeFilter
} from '../shared/lernstudioTranslations';
import { matchesGradeFolder, sanitizeSeriesEdition } from '../shared/seriesMeta';
import {
  buildOnlineAwareHomeworkFollowUps,
  getPendingHomeworkFollowUps
} from '../utils/homeworkFollowUpUtils';
import { readMergedPickerNames } from '../utils/pickerNamesUtils';
import { getAzkar, getZikr } from '../services/worship/azkarData';
import { consumeWorshipSection, requestWorshipSection } from '../services/worship/worshipNav';
import {
  alQuranCloudSurahUrl,
  ayahAudioUrl,
  parseAlQuranCloudSurahResponse,
  surahAudioUrl
} from '../services/worship/quranService';
import { matchImportGroupsToExisting } from '../utils/aiImportParser';
import { normalizeClassCode } from '../utils/classNormalizer';
import { findDuplicateStudentByName, matchesSearchTokens } from '../utils/nameUtils';

let passed = 0;
const check = (name: string, fn: () => void) => {
  fn();
  passed += 1;
  console.log(`ok - ${name}`);
};

check('number words: Jahrhundert/Jahrtausend are nouns, compounds still numbers', () => {
  for (const fn of [isGermanNumberWord, isNumUtils]) {
    assert.equal(fn('das Jahrhundert'), false);
    assert.equal(fn('Jahrtausend'), false);
    assert.equal(fn('zweihundert'), true);
    assert.equal(fn('einundzwanzig'), true);
    assert.equal(fn('dreitausend'), true);
    assert.equal(fn('zwanzig'), true);
    assert.equal(fn(null as any), false);
    assert.equal(fn(42 as any), false);
  }
  assert.equal(isGreetingOrPoliteTerm(null as any), false);
  assert.equal(isGreetUtils(42 as any), false);
  assert.equal(isGreetingOrPoliteTerm('Guten Morgen'), true);
});

check('worksheet: prototype keys never become numerals/verbs/conjugations', () => {
  assert.equal(extractNumeralForItem({ german: 'constructor', arabic: '' } as any), undefined);
  assert.equal(extractNumeralForItem(null as any), undefined);
  assert.equal(extractNumeralForItem({ german: 42, arabic: 7 } as any), undefined);
  assert.equal(extractNumeralForItem({ german: 'zwanzig', arabic: '' } as any), '20');
  assert.equal(conjugateGermanVerb('constructor'), null);
  assert.ok(conjugateGermanVerb('machen'));
  assert.equal(detectWordType({ german: 'constructor' } as any), 'other');
  assert.equal(detectWordType(null as any), 'other');
  assert.equal(detectWordType({ german: 'Hund', wordType: 'bogus' } as any), 'other');
  assert.equal(detectWordType({ german: 'der Hund' } as any), 'noun');
});

check('worksheet: odd-one-out and pagination survive junk rows/heights', () => {
  assert.equal(isValidOddOneOut({ options: [null, null, null, null], promptDe: 'x' } as any, []), false);
  assert.equal(isValidOddOneOut({ options: [
    { text: 'der Hund', isCorrect: false }, { text: 'die Katze', isCorrect: false },
    { text: 'das Haus', isCorrect: false }, { text: 'laufen', isCorrect: true }
  ], promptDe: null } as any, []), true);
  assert.deepEqual(paginateBlocks(null as any), []);
  const pages = paginateBlocks([
    { id: 'a', type: 'question', height: NaN, html: '' },
    null,
    { id: 'b', type: 'question', height: -50, html: '' },
    { id: 'c', type: 'question', height: 10, html: '' }
  ] as any);
  assert.deepEqual(pages.flat().map((b) => b.id), ['a', 'b', 'c']);
  assert.equal(pages.length, 1);
});

check('sets: deleted sets not assignable; junk rows never crash filters', () => {
  const sets = [
    { id: 'live', items: [{ german: 'der Hund', arabic: 'كلب' }] },
    { id: 'gone', deleted: true, items: [{ german: 'die Katze', arabic: 'قطة' }] },
    { id: 'arch', isArchived: true, items: [] }
  ] as any;
  assert.deepEqual(buildSelectableHomeworkSets(sets, 'vocab').map((s) => s.id), ['live']);
  assert.deepEqual(buildSelectableHomeworkSets(null as any, 'vocab'), []);
  assert.deepEqual(
    filterLernstudioSetsByQuery([{ id: 'x', title: 'T', items: [null] }] as any, 'hund'), []
  );
  assert.equal(matchesGradeFilter(null as any, 'grade_1'), false);
  assert.equal(matchesGradeFilter({ grade: 5 } as any, 'grade_5'), false);
  assert.equal(matchesGradeFilter({ grade: 'Grade 5' } as any, 'grade_5'), true);
  assert.equal(getItemTranslation({ english: 42, arabic: 'كلب' } as any, 'en'), 'كلب');
  assert.equal(getItemTranslation(null as any), '');
});

check('series folders: null set in no folder; edition case normalized', () => {
  assert.equal(matchesGradeFolder(null as any, 'grade_1'), false);
  assert.equal(matchesGradeFolder({ title: 'Klasse 10' } as any, 'grade_10'), true);
  assert.deepEqual(sanitizeSeriesEdition('dabei', 'a1.1'), { series: 'dabei', edition: 'A1.1' });
  assert.deepEqual(sanitizeSeriesEdition('sonnenschein', 'Grade3'), {
    series: 'sonnenschein', edition: 'grade3'
  });
  assert.deepEqual(sanitizeSeriesEdition('ping_pong', 'VOL2'), {
    series: 'ping_pong', edition: 'vol2'
  });
  assert.deepEqual(sanitizeSeriesEdition('dabei', 'B1.1'), { series: 'dabei' });
});

check('homework follow-up: next lesson is not today already-started; junk safe', () => {
  assert.deepEqual(getPendingHomeworkFollowUps(null as any, null as any), []);
  const now = new Date('2026-12-21T12:00:00');
  const lessons = [
    { id: 'prev', groupId: 'g1', status: 'completed', date: '2026-12-20', time: '10:00',
      report: { onlineHomeworkAssignmentId: 'hw1' } },
    { id: 'today-past', groupId: 'g1', status: 'scheduled', date: '2026-12-21', time: '09:00' },
    { id: 'future', groupId: 'g1', status: 'scheduled', date: '2026-12-23', time: '09:00' }
  ] as any;
  const out = buildOnlineAwareHomeworkFollowUps({
    lessons,
    groups: [{ id: 'g1', name: 'G' }] as any,
    students: [],
    assignments: [{ id: 'hw1', title: 'HW', groupId: 'g1', status: 'active',
      createdAt: '2026-12-20T10:00:00', shortId: 's1' }] as any,
    submissions: [],
    now
  });
  assert.equal(out.length, 1);
  assert.equal(out[0].nextLessonDateStr, '2026-12-23');
  assert.equal(out[0].isToday, false);
});

check('picker: explicit canonical clear beats stale legacy mirror', () => {
  const store = new Map<string, string>([
    ['glueck_picker_custom_names', '[]'],
    ['dl_picker_names', '["OldName"]']
  ]);
  (globalThis as any).window = {
    localStorage: {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
      removeItem: (k: string) => store.delete(k),
      key: (i: number) => [...store.keys()][i] ?? null,
      get length() { return store.size; }
    },
    dispatchEvent: () => true
  };
  const cleared = readMergedPickerNames();
  assert.deepEqual(cleared.names, []);
  assert.equal(cleared.needsMirrorSync, true);
  // Legacy-only first-run migration still preserves names.
  store.delete('glueck_picker_custom_names');
  assert.deepEqual(readMergedPickerNames().names, ['OldName']);
});

check('worship: azkar proto period, nav junk intent, quran URL injection', () => {
  assert.deepEqual(getAzkar('__proto__' as any), []);
  assert.deepEqual(getAzkar('constructor' as any), []);
  assert.equal(getZikr('__proto__' as any, 'x'), undefined);
  assert.ok(getAzkar('morning').length > 0);

  const session = new Map<string, string>();
  (globalThis as any).sessionStorage = {
    getItem: (k: string) => session.get(k) ?? null,
    setItem: (k: string, v: string) => session.set(k, v),
    removeItem: (k: string) => session.delete(k)
  };
  requestWorshipSection('race');
  requestWorshipSection('bogus' as any);
  assert.equal(consumeWorshipSection(), 'race');

  assert.equal(
    ayahAudioUrl(1, { edition: '../../etc?x=1', bitrate: '../9' as any }),
    'https://cdn.islamic.network/quran/audio/128/ar.alafasy/1.mp3'
  );
  assert.equal(
    ayahAudioUrl(1, null as any),
    'https://cdn.islamic.network/quran/audio/128/ar.alafasy/1.mp3'
  );
  assert.ok(surahAudioUrl(2, { bitrate: 64, edition: 'ar.alafasy' }).includes('/64/ar.alafasy/2.mp3'));
  assert.equal(
    alQuranCloudSurahUrl(1, '../2/quran-uthmani'),
    'https://api.alquran.cloud/v1/surah/1/quran-uthmani'
  );
  assert.throws(
    () => parseAlQuranCloudSurahResponse(
      { data: { number: 112, ayahs: [null, null, null, null] } }, 112
    ),
    /malformed ayah record/
  );
});

check('import/class/names: null rows, invented grades, archived duplicate', () => {
  assert.deepEqual(
    matchImportGroupsToExisting([null, { group: { name: 'G1' }, students: [] }] as any,
      [{ id: 'g1', name: 'g1' }]).map((m) => m.existingGroupId),
    ['g1']
  );
  assert.equal(normalizeClassCode('13A'), '');
  assert.equal(normalizeClassCode('0A'), '');
  assert.equal(normalizeClassCode('99'), '');
  assert.equal(normalizeClassCode('10/27'), '');
  assert.equal(normalizeClassCode('KG3A'), '');
  assert.equal(normalizeClassCode('10/2'), '10B');
  assert.equal(normalizeClassCode('11B'), '11B');
  assert.equal(normalizeClassCode('KG1A'), 'KG1A');
  assert.equal(
    findDuplicateStudentByName([{ id: '1', name: 'Omar', status: 'archived' }], 'Omar'),
    undefined
  );
  assert.equal(
    findDuplicateStudentByName([{ id: '1', name: 'Omar', status: 'active' }], 'Omar')?.id,
    '1'
  );
  assert.equal(matchesSearchTokens(null as any, 'omar'), false);
  assert.equal(matchesSearchTokens(['Omar'], ''), true);
});

console.log(`\n${passed} checks passed`);
