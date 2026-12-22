// Review23 ROUND36 teaching/games/homework/sets/worship — 2026-12-21.
// Fresh variants: Lernstudio components raw gone-predicates (archived
// assignable / live hidden), worshipNav fullwidth+Arabic sections,
// sound-mute + voice-phrase spellings, homework review Arabic/fullwidth
// flags + ZW/fullwidth keys + epoch-second/Firestore ordering,
// certificate lang/type spellings, builtin-set id spellings, German
// voice lang 'ger'/fullwidth. ß never folded. Archived not assignable.
// Unwired: TZ=Africa/Cairo npx tsx src/tests/review23Round36TeachingWorship20261221.test.ts
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { requestWorshipSection, consumeWorshipSection } from '../services/worship/worshipNav';
import { isSoundMuted, setSoundMuted } from '../shared/lernstudioAudioUtils';
import { collectWrongWordsFromSubmissions, normalizeReviewWordKey } from '../utils/homeworkIdeas';
import { getCertificateDefaultText } from '../data/certificateTypes';
import { isBuiltinCurriculumSetId } from '../shared/firebaseCloudSync';
import { findGermanVoice } from '../shared/audioSpeechUtils';
import { isLiveActiveRecord } from '../utils/studentGroupGuards';

const checks: Array<[string, () => void]> = [];
const check = (name: string, fn: () => void) => { checks.push([name, fn]); };

check('lernstudio components: no raw gone predicate, shared guard used', () => {
  // Sanity: the shared guard reads every variant the raw form missed.
  for (const rec of [
    { status: ' Archived ' }, { status: 'مؤرشف' }, { isArchived: true },
    { archived: 'نعم' }, { deletedAt: '2026-12-01' }, { status: 'deleted' },
    { isDeleted: 'yes' },
  ]) assert.equal(isLiveActiveRecord(rec as any), false, JSON.stringify(rec));
  assert.equal(isLiveActiveRecord({ deleted: 'false', status: 'active' } as any), true,
    "deleted:'false' hid a live student/group");
  for (const file of [
    'src/shared/components/LernstudioClassroomBoard.tsx',
    'src/shared/components/LernstudioGameSetupScreen.tsx',
    'src/shared/components/LernstudioHomeworkModal.tsx',
    'src/shared/components/LernstudioView.tsx',
  ]) {
    const src = readFileSync(file, 'utf8');
    assert.ok(!src.includes("status !== 'archived'"), `${file} raw archived compare`);
    assert.ok(src.includes('isLiveActiveRecord'), `${file} must use shared guard`);
  }
  const hw = readFileSync('src/shared/components/LernstudioHomeworkModal.tsx', 'utf8');
  assert.ok(!hw.includes("a?.deleted !== true"), 'follow-up list raw deleted compare');
});

check('worshipNav: fullwidth/ZW/Arabic section names land', () => {
  const store = new Map<string, string>();
  (globalThis as any).sessionStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
  };
  for (const [raw, want] of [
    ['ｑｕｒａｎ', 'quran'], ['qur\u200ban', 'quran'], ['القرآن', 'quran'],
    ['المصحف', 'quran'], ['السبحة', 'tasbih'], ['الأذكار', 'hisn'],
    ['حصن المسلم', 'hisn'], ['السباق', 'race'], ['مواقيت الصلاة', 'prayer'],
    ['الإعدادات', 'settings'], ['المتابعة', 'tracker'],
  ] as const) {
    requestWorshipSection(raw as any);
    assert.equal(consumeWorshipSection(), want, raw);
  }
  requestWorshipSection('quran');
  requestWorshipSection('junk' as any);
  assert.equal(consumeWorshipSection(), 'quran', 'junk overwrote pending intent');
});

check('sound mute: variant true mutes, variant false unmutes', () => {
  for (const v of ['true', ' TRUE ', 'نعم', '١', 1, 'ｔｒｕｅ', 'on']) {
    setSoundMuted(v as never);
    assert.equal(isSoundMuted(), true, JSON.stringify(v));
  }
  for (const v of ['false', 'لا', '٠', 0, 'off', false]) {
    setSoundMuted(v as never);
    assert.equal(isSoundMuted(), false, JSON.stringify(v));
  }
});

check('homework review: Arabic/fullwidth flags, ZW/fullwidth keys', () => {
  assert.equal(normalizeReviewWordKey('Ｈｕｎｄ'), 'hund');
  assert.equal(normalizeReviewWordKey('Hu\u200bnd'), 'hund');
  assert.equal(normalizeReviewWordKey('straße'), 'straße', 'ß must not fold');
  // isCorrect:'نعم' = learned, so the word must NOT enter review.
  const learned = collectWrongWordsFromSubmissions([
    { studentId: 's1', responses: [{ germanWord: 'Hund', isCorrect: 'نعم' }] },
    { studentId: 's1', responses: [{ germanWord: 'Katze', isCorrect: 'ｔｒｕｅ' }] },
    // pendingServerGrading:'نعم' = not judged yet, must not enter.
    { studentId: 's1', responses: [{ germanWord: 'Vogel', isCorrect: false, pendingServerGrading: 'نعم' }] },
  ] as any);
  assert.deepEqual(learned.map((w) => w.key), [], 'Arabic/fullwidth flags flipped review list');
  // ZW/fullwidth twins are one word, counted together.
  const twins = collectWrongWordsFromSubmissions([
    { studentId: 's1', responses: [{ germanWord: 'Ｈｕｎｄ', isCorrect: false }] },
    { studentId: 's1', responses: [{ germanWord: 'Hu\u200bnd', isCorrect: false }] },
  ] as any);
  assert.equal(twins.length, 1);
  assert.equal(twins[0].incorrectCount, 2);
});

check('homework review ordering: epoch-seconds/Firestore/Arabic-digit times', () => {
  const wrongAt = Math.floor(Date.parse('2026-12-20T10:00:00Z') / 1000);
  // Later correct answer stamped epoch-SECONDS must clear the word
  // (read as ms it was 1970, so the older wrong answer won forever).
  const cleared = collectWrongWordsFromSubmissions([
    { studentId: 's1', updatedAt: '2026-12-19T10:00:00Z', responses: [{ germanWord: 'Hund', isCorrect: false }] },
    { studentId: 's1', updatedAt: wrongAt + 86400, responses: [{ germanWord: 'Hund', isCorrect: true }] },
  ] as any);
  assert.deepEqual(cleared, [], 'epoch-seconds correct answer lost to older wrong');
  const clearedFs = collectWrongWordsFromSubmissions([
    { studentId: 's1', updatedAt: '2026-12-19T10:00:00Z', responses: [{ germanWord: 'Hund', isCorrect: false }] },
    { studentId: 's1', updatedAt: { seconds: wrongAt + 86400, nanoseconds: 0 }, responses: [{ germanWord: 'Hund', isCorrect: true }] },
  ] as any);
  assert.deepEqual(clearedFs, [], 'Firestore-stamp correct answer lost');
});

check('certificate default text: lang/type spellings', () => {
  const ar = getCertificateDefaultText('achievement', 'ar');
  for (const lang of ['ar-EG', 'ar_EG', 'العربية', 'arabic', 'ａｒ']) {
    assert.equal(getCertificateDefaultText('achievement', lang as never).title, ar.title, lang);
  }
  const de = getCertificateDefaultText('achievement', 'de');
  for (const lang of ['de-DE', 'deutsch', 'german', 'الألمانية']) {
    assert.equal(getCertificateDefaultText('achievement', lang as never).title, de.title, lang);
  }
  const out = getCertificateDefaultText('outstanding_achievement', 'de');
  for (const type of ['outstanding-achievement', 'Outstanding Achievement', 'ｏｕｔｓｔａｎｄｉｎｇ＿ａｃｈｉｅｖｅｍｅｎｔ']) {
    assert.equal(getCertificateDefaultText(type as never, 'de').title, out.title, type);
  }
});

check('builtin curriculum set id: case/fullwidth/ZW spellings', () => {
  for (const id of ['curric_a1_1', 'CURRIC_A1_1', 'ｃｕｒｒｉｃ_a1', 'cur\u200bric_a1', 'SET_DEF_x', ' set_def_x ']) {
    assert.equal(isBuiltinCurriculumSetId(id), true, id);
  }
  for (const id of ['my_curric_set', 'custom1', '', 'curriculum_x']) {
    assert.equal(isBuiltinCurriculumSetId(id), false, id);
  }
});

check('german voice: ger/fullwidth lang, den still rejected', () => {
  const ger = { lang: 'ger-DE', name: 'Ger' } as any;
  const full = { lang: 'ｄｅ-ＤＥ', name: 'Full' } as any;
  const den = { lang: 'den', name: 'Den' } as any;
  assert.equal(findGermanVoice([den, ger]), ger);
  assert.equal(findGermanVoice([full]), full);
  assert.equal(findGermanVoice([den]), null);
});

let failed = 0;
for (const [name, fn] of checks) {
  try { fn(); console.log(`ok - ${name}`); }
  catch (e) { failed++; console.log(`FAIL - ${name}: ${(e as Error).message}`); }
}
console.log(`${checks.length - failed}/${checks.length} passed`);
if (failed) process.exit(1);
