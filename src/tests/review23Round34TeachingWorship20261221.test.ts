// Review23 ROUND34 teaching/games/homework/sets/worship — 2026-12-21.
// Leads: certificates raw .deleted surfaces; grainIntegration
// grammatik/offene assertion (mojibake grammar-evidence patterns).
// Fresh: tasbih/azkar Arabic-digit+Arabic period, dictation
// fullwidth/ZWSP + Arabic tombstone copy, weather Arabic code,
// distractors fullwidth/ZWSP, series display names, gamification
// fullwidth/numeric ids/نعم flag, lang/team-name variants.
// Rules: max A2, race بودا, archived not assignable, ß not folded.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round34TeachingWorship20261221.test.ts
import assert from 'node:assert/strict';
import { isCertificateRecordGone } from '../utils/certificateUtils';
import { extractStructuredGermanLessonContentDeterministically } from '../services/grainService';
import { normalizeTasbih, setTasbihTarget, emptyTasbih } from '../services/worship/tasbih';
import {
  normalizeAzkarProgress, azkarCount, setAzkarCount, resetAzkarProgress,
} from '../services/worship/azkarProgress';
import { judgeDictationAttempt, buildDictationDeck } from '../shared/germanDictation';
import { weatherKind } from '../services/worship/weather';
import { isGermanNumberWord, isGreetingOrPoliteTerm } from '../shared/lernstudioDistractors';
import { isSeriesId, getSetSeriesKey, sanitizeSeriesEdition } from '../shared/seriesMeta';
import {
  restoreGamificationStateFromSnapshot, toGamificationSnapshot,
} from '../shared/homeworkGamification';
import { getLernstudioTranslations, getLocalizedTeamName } from '../shared/lernstudioTranslations';

const checks: Array<[string, () => void]> = [];
const check = (name: string, fn: () => void) => { checks.push([name, fn]); };

check('certificates: variant tombstones gone, لا/false-string stay live', () => {
  for (const gone of [
    { deleted: 'نعم' }, { deleted: 1 }, { archived: 'yes' },
    { archived: 'مؤرشف' }, { status: 'Archived ' }, { status: 'محذوف' },
    { status: 'gelöscht' }, { status: 'is-deleted' },
    { deletedAt: '2026-12-01' }, { archivedAt: 123 },
    { isDeleted: 'ｔｒｕｅ' }, { deleted: 'محذوف' },
  ]) assert.equal(isCertificateRecordGone(gone as any), true, JSON.stringify(gone));
  for (const live of [
    {}, { deleted: false }, { deleted: 'لا' }, { deleted: 'false' },
    { archived: 'no' }, { status: 'active' }, { deletedAt: 'لا' },
    { deletedAt: '' }, null, undefined,
  ]) assert.equal(isCertificateRecordGone(live as any), false, JSON.stringify(live));
});

check('grain grammar evidence: real ä/ü topics + offene cues extracted', () => {
  const r = extractStructuredGermanLessonContentDeterministically({
    part1Text: 'Lehrer: Thema der Stunde: Akkusativ und der Bahnhof. Ist der Akkusativ jetzt klar?',
    part2Text: 'Lehrer: Wir müssen Wechselpräpositionen noch üben. Gestern war das Präteritum dran. Nebensätze mit weil sind wichtig. Jetzt eine Übung machen.',
  });
  const topics = r.grammatik.map((g) => g.topic).join(' | ');
  assert.match(topics, /Akkusativ/);
  assert.match(topics, /Wechselpr/);
  assert.match(topics, /Pr.teritum/);
  assert.match(topics, /Nebens/);
  assert.ok(r.offenePunkte.length >= 1, `offene: ${JSON.stringify(r.offenePunkte)}`);
  assert.ok(r.uebungenUndAktivitaeten.some((u) => u.includes('Übung')),
    `uebungen: ${JSON.stringify(r.uebungenUndAktivitaeten)}`);
  const vocab = extractStructuredGermanLessonContentDeterministically({
    part1Text: 'Lehrer: Heute lernen wir der Zug und die Verspätung. Die Übung ist leicht.',
    part1AiNotes: 'Neue Wörter: der Anschluss, die Durchsage\nÜbung: Hörverstehen Seite 64.',
  });
  assert.equal(vocab.neueWoerterUndRedemittel.filter((v) => v.german === 'Verspätung').length, 1);
  assert.equal(vocab.neueWoerterUndRedemittel.some((v) => v.german === 'Versp'), false);
  assert.equal(vocab.neueWoerterUndRedemittel.some((v) => v.german === 'Übung'), false);
  assert.ok(vocab.uebungenUndAktivitaeten.some((x) => x.includes('Hörverstehen')));
  // Negated mention is still not evidence.
  const neg = extractStructuredGermanLessonContentDeterministically({
    part1Text: 'Lehrer: Heute kein Akkusativ, nur Wortschatz.',
  });
  assert.equal(neg.grammatik.some((g) => g.topic.includes('Akkusativ')), false);
});

check('tasbih: Arabic/fullwidth digits + ZWSP phrase survive normalize', () => {
  const s = normalizeTasbih({
    date: '2026-12-21', phraseId: 'alhamdu\u200blillah',
    target: '١٠٠', count: '٣٣', total: '４０',
  } as any, '2026-12-21');
  assert.equal(s.phraseId, 'alhamdulillah');
  assert.equal(s.target, 100);
  assert.equal(s.count, 33);
  assert.equal(s.total, 40);
  assert.equal(setTasbihTarget(s, '٣٣' as any).target, 33);
  assert.equal(emptyTasbih('2026-12-21', 'ｓａｌａｗａｔ', '١٠٠' as any).phraseId, 'salawat');
  assert.equal(emptyTasbih('2026-12-21', 'salawat', '١٠٠' as any).target, 100);
});

check('azkar: Arabic period + Arabic-digit counts in progress helpers', () => {
  const base = normalizeAzkarProgress({
    date: '2026-12-21',
    morning: { 'm-al-ikhlas': '٢', 'm-al-falaq\u200b': '٣' },
    evening: {},
  } as any, '2026-12-21');
  assert.equal(azkarCount(base, 'صباح' as any, 'm-al-ikhlas'), 2);
  assert.equal(azkarCount(base, 'morning', 'm-al-falaq'), 3);
  const set = setAzkarCount(base, 'أذكار الصباح' as any, 'm-al-ikhlas', '٣' as any);
  assert.equal(azkarCount(set, 'morning', 'm-al-ikhlas'), 3);
  const reset = resetAzkarProgress(set, 'مساء' as any);
  assert.equal(azkarCount(reset, 'morning', 'm-al-ikhlas'), 3, 'evening reset keeps morning');
});

check('dictation: fullwidth/ZWSP heard exact; Arabic tombstone not drilled', () => {
  assert.equal(judgeDictationAttempt('der Hund', 'ｄｅｒ Ｈｕｎｄ').verdict, 'exact');
  assert.equal(judgeDictationAttempt('Hund', 'Hu\u200bnd').verdict, 'exact');
  assert.equal(judgeDictationAttempt('einundzwanzig', '２１').verdict, 'exact');
  const deck = buildDictationDeck([
    { id: 'a', german: 'Hund', article: 'ｄｅｒ' },
    { id: 'b', german: 'Katze', deleted: 'نعم' },
    { id: 'c', german: 'Vogel', status: 'محذوف' },
    { id: 'd', german: 'Fisch', archived: 'مؤرشف' },
  ] as any);
  assert.deepEqual(deck.map((d) => d.german), ['der Hund']);
});

check('weather: Arabic-digit code + نعم isDay read correctly', () => {
  assert.equal(weatherKind('٠' as any, 'نعم' as any), 'clear-day');
  assert.equal(weatherKind('٩٥' as any, false), 'thunderstorm');
  assert.equal(weatherKind(0, 'لا' as any), 'clear-night');
});

check('distractors: fullwidth/Arabic number + ZWSP greeting classified', () => {
  assert.equal(isGermanNumberWord('ｆüｎｆ'), true);
  assert.equal(isGermanNumberWord('٢١'), true);
  assert.equal(isGermanNumberWord('fünf\u200b'), true);
  assert.equal(isGermanNumberWord('Jahrhundert'), false);
  assert.equal(isGreetingOrPoliteTerm('guten\u200b morgen'), true);
  assert.equal(isGreetingOrPoliteTerm('ｈａｌｌｏ'), true);
  assert.equal(isGreetingOrPoliteTerm('wie geht es dir؟'), true);
});

check('series: display names/fullwidth/ZWSP resolve to folder', () => {
  assert.equal(isSeriesId('Beste Freunde'), true);
  assert.equal(getSetSeriesKey({ series: 'Dabei!' } as any), 'dabei');
  assert.equal(getSetSeriesKey({ series: 'Ping Pong' } as any), 'ping_pong');
  assert.equal(getSetSeriesKey({ series: 'ｓｃｈｒｉｔｔｅ' } as any), 'schritte');
  assert.equal(getSetSeriesKey({ series: 'sonnen\u200bschein' } as any), 'sonnenschein');
  assert.equal(sanitizeSeriesEdition('Deutsch Profis', 'vol1').series, 'deutsch_profis');
});

check('gamification: fullwidth digits, numeric/ZWSP ids, نعم double flag', () => {
  const restored = restoreGamificationStateFromSnapshot({
    points: '９０', streak: '٥', doublePointsActive: 'نعم',
    timeRemainingSeconds: '６０', initialTimerSeconds: 120,
    processedQuestionIds: [7, 'q1', 'q1\u200b', ' q1 '],
    appliedBonusRoundIds: [3, '3'],
  } as any, 10);
  assert.equal(restored.points, 90);
  assert.equal(restored.streak, 5);
  assert.equal(restored.doublePointsActive, true);
  assert.equal(restored.timeRemainingSeconds, 60);
  assert.deepEqual(restored.processedQuestionIds, ['7', 'q1']);
  assert.deepEqual(restored.appliedBonusRoundIds, ['3']);
  const snap = toGamificationSnapshot({
    ...restored, doublePointsActive: 'نعم',
  } as any);
  assert.equal(snap.doublePointsActive, true);
});

check('lang/team: Deutsch/العربية/fullwidth lang; German/Arabic colour teams', () => {
  assert.equal(getLernstudioTranslations('Deutsch' as any),
    getLernstudioTranslations('de'));
  assert.equal(getLernstudioTranslations('ｄｅ' as any),
    getLernstudioTranslations('de'));
  assert.equal(getLernstudioTranslations('English' as any),
    getLernstudioTranslations('en'));
  assert.match(getLocalizedTeamName('rot', 'de'), /Rot/);
  assert.match(getLocalizedTeamName('blau', 'de'), /Blau/);
  assert.match(getLocalizedTeamName('احمر', 'ar'), /الأحمر/);
  assert.match(getLocalizedTeamName('ازرق', 'ar'), /الأزرق/);
  assert.match(getLocalizedTeamName('Redwood', 'en', 'Redwood'), /Redwood/);
});

let failed = 0;
for (const [name, fn] of checks) {
  try { fn(); console.log(`ok - ${name}`); }
  catch (e) { failed += 1; console.error(`FAIL - ${name}\n  ${(e as Error).message}`); }
}
console.log(`\n${checks.length - failed}/${checks.length} checks passed`);
if (failed) process.exit(1);
