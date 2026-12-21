import { LernstudioSet, LernstudioItem, LernstudioDifficulty, LernstudioLevel } from '../../types/lernstudio.js';
import { BATCH_01_SETS } from './batch01_first_words_numbers.js';
import { BATCH_02_SETS } from './batch02_animals_nature.js';
import { BATCH_03_SETS } from './batch03_food_drinks.js';
import { BATCH_04_SETS } from './batch04_family_body_health.js';
import { BATCH_05_SETS } from './batch05_school_toys_hobbies.js';
import { BATCH_06_SETS } from './batch06_home_town_transport.js';
import { BATCH_07_SETS } from './batch07_professions_routine.js';
import { BATCH_08_SETS } from './batch08_actions_sports.js';
import { BATCH_09_SETS } from './batch09_adjectives_grammar_shopping.js';
import { BATCH_10_SETS } from './batch10_culture_tech_stories_expansion.js';
import { BATCH_11_SETS } from './batch11_dabei_a1_2.js';
import { BATCH_12_SETS } from './batch12_sonnenschein.js';
import { BUILTIN_GRAMMAR_SETS } from '../builtinGrammarSets.js';
import { COURSE_PRACTICE_SETS } from './coursePracticeSets.js';

export interface RawCurriculumSet {
  id: string;
  title: string;
  titleTranslation?: string;
  gradeLevel?: string;
  category?: string;
  description?: string;
  emoji?: string;
  items: Array<{
    id: string;
    german: string;
    arabic: string;
    article?: 'der' | 'die' | 'das';
    plural?: string;
    emoji?: string;
    exampleSentenceGerman?: string;
    exampleSentenceArabic?: string;
  }>;
}

const RAW_ALL_SETS: RawCurriculumSet[] = [
  ...(BATCH_01_SETS as unknown as RawCurriculumSet[]),
  ...(BATCH_02_SETS as unknown as RawCurriculumSet[]),
  ...(BATCH_03_SETS as unknown as RawCurriculumSet[]),
  ...(BATCH_04_SETS as unknown as RawCurriculumSet[]),
  ...(BATCH_05_SETS as unknown as RawCurriculumSet[]),
  ...(BATCH_06_SETS as unknown as RawCurriculumSet[]),
  ...(BATCH_07_SETS as unknown as RawCurriculumSet[]),
  ...(BATCH_08_SETS as unknown as RawCurriculumSet[]),
  ...(BATCH_09_SETS as unknown as RawCurriculumSet[]),
  ...(BATCH_10_SETS as unknown as RawCurriculumSet[]),
  ...(BATCH_11_SETS as unknown as RawCurriculumSet[]),
  ...(BATCH_12_SETS as unknown as RawCurriculumSet[])
];

function mapGrade(rawGrade?: string): { grade: string; level: LernstudioLevel; difficulty: LernstudioDifficulty } {
  switch (rawGrade) {
    case 'preschool':
      return { grade: 'روضة أطفال (Preschool)', level: 'A1', difficulty: 'easy' };
    case 'grade1':
      return { grade: 'جريد 1 (Grade 1)', level: 'A1', difficulty: 'easy' };
    case 'grade2':
      return { grade: 'جريد 2 (Grade 2)', level: 'A1', difficulty: 'easy' };
    case 'grade3':
      return { grade: 'جريد 3 (Grade 3)', level: 'A2', difficulty: 'medium' };
    case 'grade4':
      return { grade: 'جريد 4 (Grade 4)', level: 'A2', difficulty: 'medium' };
    case 'grade5':
      return { grade: 'جريد 5 (Grade 5)', level: 'A2', difficulty: 'hard' };
    case 'grade6':
      return { grade: 'جريد 6 (Grade 6)', level: 'A2', difficulty: 'hard' };
    case 'beginner_a1':
      return { grade: 'مبتدئ A1 (Beginner)', level: 'A1', difficulty: 'easy' };
    case 'elementary_a2':
      return { grade: 'أساسي A2 (Elementary)', level: 'A2', difficulty: 'medium' };
    default:
      return { grade: 'جريد 1 (Grade 1)', level: 'A1', difficulty: 'easy' };
  }
}

// Team7 (2026-12-21): the missing letter is a CONSONANT, never a vowel
// (Abdo's exam rule, so kids can still pronounce the word) — and the
// game adapter rejects vowel/phrase masks. The old generator masked the
// first vowel, and most stored batch masks do the same, so 3565 of 3587
// builtin items silently produced NO missing-letter question. A stored
// mask is kept only when it already hides one internal consonant of a
// single word; otherwise a consonant mask is regenerated here, and
// phrases (517 items) get no mask at all instead of an unusable one.
function generateMissingLetterWord(word: string, stored?: string): string | undefined {
  const clean = String(word || '').trim().replace(/\s+/g, ' ');
  const articleMatch = clean.match(/^(der|die|das)\s+(.+)$/i);
  const prefix = articleMatch ? `${articleMatch[1].toLowerCase()} ` : '';
  const mainWord = articleMatch ? articleMatch[2] : clean;
  if (!mainWord || /\s/.test(mainWord) || mainWord.length < 3) return undefined;

  const storedClean = String(stored || '').trim().replace(/\s+/g, ' ');
  const storedMain = storedClean.replace(/^(der|die|das)\s+/i, '');
  const blankAt = storedMain.indexOf('_');
  if (
    storedMain.length === mainWord.length &&
    blankAt > 0 &&
    blankAt < mainWord.length - 1 &&
    (storedMain.match(/_/g) || []).length === 1 &&
    /[bcdfghjklmnpqrstvwxyzß]/i.test(mainWord[blankAt]) &&
    storedMain.split('').every((ch, i) => ch === '_' || ch.toLowerCase() === mainWord[i].toLowerCase())
  ) {
    return storedClean;
  }

  const consonantIndices: number[] = [];
  for (let i = 1; i < mainWord.length - 1; i++) {
    if (/[bcdfghjklmnpqrstvwxyzß]/i.test(mainWord[i])) consonantIndices.push(i);
  }
  if (consonantIndices.length === 0) return undefined;
  const mid = (mainWord.length - 1) / 2;
  const targetIdx = consonantIndices.reduce((best, i) =>
    Math.abs(i - mid) < Math.abs(best - mid) ? i : best
  );
  return `${prefix}${mainWord.substring(0, targetIdx)}_${mainWord.substring(targetIdx + 1)}`;
}

function generateSentence4Elements(sentence?: string, germanWord?: string): [string, string, string, string] | undefined {
  if (!sentence) return undefined;
  const tokens = sentence.trim().split(/\s+/).filter(Boolean);
  if (tokens.length === 4) {
    return [tokens[0], tokens[1], tokens[2], tokens[3]];
  }
  if (tokens.length > 4) {
    // Group into 4 chunks
    const chunk1 = tokens[0];
    const chunk2 = tokens.slice(1, Math.ceil(tokens.length / 2)).join(' ');
    const chunk3 = tokens.slice(Math.ceil(tokens.length / 2), tokens.length - 1).join(' ');
    const chunk4 = tokens[tokens.length - 1];
    return [chunk1, chunk2, chunk3, chunk4];
  }
  // Team7: never invent pieces ('✨' / 'Hier … !') to pad a 2–3 word
  // sentence to four blocks — the builder graded the invented sentence
  // as correct word order (61 builtin items). Short sentences simply
  // have no sentence-builder material.
  return undefined;
}

const MAPPED_VOCAB_SETS: LernstudioSet[] = RAW_ALL_SETS.map((raw: any, setIndex) => {
  const gradeMapping = mapGrade(raw.gradeLevel);
  const grade = raw.grade || gradeMapping.grade;
  const level: LernstudioLevel = raw.level || gradeMapping.level;
  const difficulty: LernstudioDifficulty = raw.difficulty || gradeMapping.difficulty;
  const topicName = raw.topic || raw.category || 'Wortschatz';
  const hasArticles = raw.hasArticles !== undefined ? raw.hasArticles : (raw.items || []).some((item: any) => !!item.article);

  const transformedItems: LernstudioItem[] = (raw.items || []).map((item: any, itemIdx: number) => {
    return {
      id: item.id || `curric_${setIndex + 1}_item_${itemIdx + 1}`,
      german: item.german,
      arabic: item.arabic,
      article: item.article,
      plural: item.plural,
      emoji: item.emoji || raw.emoji || '📖',
      exampleSentenceGerman: item.exampleSentenceGerman,
      exampleSentenceArabic: item.exampleSentenceArabic,
      missingLetterWord: generateMissingLetterWord(item.german, item.missingLetterWord),
      // Team7: stored blocks padded with invented pieces ('✨'/'!')
      // are dropped and rebuilt from the real example sentence.
      sentence4Elements:
        Array.isArray(item.sentence4Elements) &&
        item.sentence4Elements.length === 4 &&
        item.sentence4Elements.every(
          (piece: string) => String(piece || '').trim() && !/^[✨!?.]+$/.test(String(piece).trim())
        )
          ? item.sentence4Elements
          : generateSentence4Elements(item.exampleSentenceGerman, item.german)
    };
  });

  return {
    id: raw.id,
    title: raw.title,
    titleTranslations: raw.titleTranslations || {
      de: raw.title,
      ar: raw.titleTranslation || raw.title,
      en: raw.title
    },
    topic: topicName,
    topicTranslations: raw.topicTranslations || {
      de: topicName,
      ar: topicName,
      en: topicName
    },
    grade,
    level,
    difficulty,
    // Book-series folder: explicit series wins, builtin sets without one
    // default to the general curriculum folder.
    series: (raw as any).series || 'general',
    ...((raw as any).edition ? { edition: (raw as any).edition } : {}),
    hasArticles,
    sentenceBuilderSupported: true,
    setKind: raw.setKind || 'vocab',
    contentOrigin: 'builtin',
    description: raw.description || `مجموعة تدريبية تفاعلية للأطفال: ${raw.titleTranslation || raw.title}`,
    descriptionTranslations: raw.descriptionTranslations || {
      de: raw.description || raw.title,
      ar: raw.description || raw.titleTranslation || raw.title,
      en: raw.description || raw.title
    },
    items: transformedItems,
    createdAt: raw.createdAt || '2026-01-01T00:00:00.000Z',
    updatedAt: raw.updatedAt || 1767225600000
  };
});

export const COMPLETE_CURRICULUM_SETS: LernstudioSet[] = [
  ...MAPPED_VOCAB_SETS,
  ...BUILTIN_GRAMMAR_SETS,
  // Herr Abdul-rahman course practice sets + grammar cards (A1/A2 only).
  ...COURSE_PRACTICE_SETS
];

// Category and Grade metadata for rich filtering & curriculum navigation
export const CURRICULUM_GRADES = [
  'روضة أطفال (Preschool)',
  'جريد 1 (Grade 1)',
  'جريد 2 (Grade 2)',
  'جريد 3 (Grade 3)',
  'جريد 4 (Grade 4)',
  'جريد 5 (Grade 5)',
  'جريد 6 (Grade 6)',
  'Klasse 11',
  'مبتدئ A1 (Beginner)',
  'أساسي A2 (Elementary)'
];

export const CURRICULUM_DOMAINS = [
  'Erste Wörter & Grundlagen',
  'Zahlen & Mathematik',
  'Farben & Formen',
  'Tiere & Natur',
  'Essen & Trinken',
  'Familie & Menschen',
  'Körper & Gesundheit',
  'Kleidung & Mode',
  'Schule & Lernen',
  'Spielzeug & Hobbys',
  'Zuhause & Möbel',
  'Natur & Umwelt',
  'Wetter & Jahreszeiten',
  'Fahrzeuge & Verkehr',
  'Stadt & Gebäude',
  'Berufe & Arbeit',
  'Zeit & Tagesablauf',
  'Verben & Bewegung',
  'Sport & Fitness',
  'Adjektive & Beschreibungen',
  'Grammatik & Satzbausteine',
  'Präpositionen & Positionen',
  'Einkaufen & Geld',
  'Länder & Kulturen',
  'Musik & Kunst',
  'Digitale Welt & Technik',
  'Gefühle & Sozialkompetenz',
  'Sicherheit & Regeln',
  'Geschichten & Fantasiewelten',
  'Wortschatz-Erweiterung'
];
