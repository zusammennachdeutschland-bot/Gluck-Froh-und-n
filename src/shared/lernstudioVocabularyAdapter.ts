import { GrammarExercise, LernstudioItem, LernstudioSet } from '../types/lernstudio';
import { getItemTranslation } from './lernstudioTranslations';
import { createSeededRandom, seededShuffle } from './lernstudioWorksheetBuilder';

export { createSeededRandom, seededShuffle };

export interface AdaptedVocabItem {
  id: string;
  german: string;
  translation: string;
  emoji: string;
  imageUrl?: string;
  article?: 'der' | 'die' | 'das';
  plural?: string;
  exampleSentenceGerman?: string;
  exampleSentenceArabic?: string;
  originalItem: LernstudioItem;
}

function normalizeChoiceText(text: string | undefined | null): string {
  return String(text || '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

const GERMAN_ARTICLE_TOKENS = new Set([
  'der', 'die', 'das', 'den', 'dem', 'des', 'ein', 'eine', 'einen', 'einem', 'einer', 'eines'
]);

/**
 * Prompt text for a "pick the German word" question: the meaning
 * (Arabic/English), never the German answer itself.
 *
 * AdaptedVocabItem carries no arabic/english fields — they live on
 * originalItem — so passing the adapted item to getItemTranslation()
 * always fell through to its German fallback and the prompt card showed
 * the correct option verbatim (TicTacToe challenge modal, 2026-12-08).
 * Read the meaning from originalItem/translation instead, and reject any
 * candidate that still contains the target word (missing translation,
 * translation copied from the German, bare noun without its article):
 * the caller then shows the emoji/image alone rather than the answer.
 */
function meaningPromptFromCandidates(german: string, candidates: unknown[]): string {
  const germanTokens = normalizeChoiceText(german)
    .split(/[^a-zäöüß]+/i)
    .filter((token) => token && !GERMAN_ARTICLE_TOKENS.has(token));
  for (const candidate of candidates) {
    const prompt = String(candidate || '').trim();
    if (!prompt) continue;
    const promptTokens = new Set(
      normalizeChoiceText(prompt).split(/[^a-zäöüß]+/i).filter(Boolean)
    );
    if (germanTokens.some((token) => promptTokens.has(token))) continue;
    return prompt;
  }
  return '';
}

export function getVocabPromptText(item: AdaptedVocabItem, language: string = 'ar'): string {
  if (!item) return '';
  return meaningPromptFromCandidates(item.german, [
    getItemTranslation(item.originalItem, language),
    item.translation,
    item.originalItem?.arabic,
    item.originalItem?.english
  ]);
}

/**
 * Same meaning-only prompt for a RAW LernstudioItem (or any item-shaped
 * value carrying german/arabic/english). getItemTranslation() falls back
 * to the German word when no translation exists, so using it directly as
 * a "pick the German word / article / missing letter" prompt — or as the
 * correct translation choice under a German prompt — shows the answer
 * verbatim (audit 2026-12-08, same class as the TicTacToe giveaway).
 * Returns '' when no usable meaning exists; callers then show the
 * emoji/image/audio clue alone or skip that question type.
 */
export function getItemPromptText(
  item: Partial<LernstudioItem> | null | undefined,
  language: string = 'ar'
): string {
  if (!item) return '';
  return meaningPromptFromCandidates(item.german || '', [
    getItemTranslation(item, language),
    item.arabic,
    item.english
  ]);
}

/**
 * S7-54: a distractor for a meaning->German question must differ from the
 * target in German text AND in meaning. Deduping by German text alone let
 * a synonym (different German word, same Arabic meaning) appear as a
 * second correct-looking option that was judged wrong. Same rule the
 * teach page applies via isValidTeachDistractor, shared here so the
 * question adapter, GameRunner and ClassroomBoard cannot drift apart.
 */
export function isValidMeaningDistractor(
  target: Partial<LernstudioItem> | null | undefined,
  candidate: Partial<LernstudioItem> | null | undefined,
  language: string = 'ar'
): boolean {
  if (!target || !candidate) return false;
  if (candidate.id && target.id && candidate.id === target.id) return false;
  if (
    normalizeChoiceText(candidate.german) ===
    normalizeChoiceText(target.german)
  ) {
    return false;
  }
  const targetMeaning = normalizeChoiceText(getItemPromptText(target, language));
  if (
    targetMeaning &&
    normalizeChoiceText(getItemPromptText(candidate, language)) === targetMeaning
  ) {
    return false;
  }
  return true;
}

/**
 * S7-58: partition set-editor items for saving. An item with a German word
 * and an English meaning (but no Arabic) is KEPT — imported English-only
 * sets used to lose every item silently on save. Only items with no
 * German word, or with neither Arabic nor English meaning, are dropped,
 * and the caller warns with `droppedCount` before saving.
 */
export function partitionSaveableSetItems(items: LernstudioItem[]): {
  validItems: LernstudioItem[];
  droppedCount: number;
  englishOnlyCount: number;
} {
  const validItems: LernstudioItem[] = [];
  let droppedCount = 0;
  let englishOnlyCount = 0;
  // Review21: exact duplicates (same article+German+meaning) saved
  // from the editor/AI draft became ambiguous game/homework choices
  // judged by id. Import already collapses them; save does too now,
  // counted in droppedCount so the confirm names them. Homonyms
  // (der See / die See, different meaning) are kept.
  const seenContent = new Set<string>();
  for (const item of Array.isArray(items) ? items : []) {
    const hasGerman = Boolean(item?.german?.trim());
    const hasArabic = Boolean(item?.arabic?.trim());
    const hasEnglish = Boolean(item?.english?.trim());
    if (!hasGerman || (!hasArabic && !hasEnglish)) {
      droppedCount += 1;
      continue;
    }
    const printedArticle = item.german.match(/^(der|die|das)\b/i)?.[1].toLowerCase() ?? '';
    const dupArticle = printedArticle || String(item.article || '').toLowerCase().trim();
    // CrossC: "die Katze" vs "Katze" (article field die) is the same
    // item — key on the bare noun. Meaning keys on BOTH languages so
    // an arabic+english item is not collapsed into an english-only
    // twin (losing the arabic) or vice versa.
    const bareGerman = item.german
      .trim()
      .replace(/^(der|die|das)\s+/i, '')
      .toLowerCase();
    const dupKey = `${dupArticle}␞${bareGerman}␞${(item.arabic || '').trim().toLowerCase()}␞${(
      item.english || ''
    )
      .trim()
      .toLowerCase()}`;
    if (seenContent.has(dupKey)) {
      droppedCount += 1;
      continue;
    }
    seenContent.add(dupKey);
    if (!hasArabic && hasEnglish) englishOnlyCount += 1;
    validItems.push(item);
  }
  return { validItems, droppedCount, englishOnlyCount };
}

/**
 * R15-39: partition set-editor grammar exercises for saving, mirroring
 * partitionSaveableSetItems. An exercise without a question or without a
 * correct answer cannot be played and is dropped — but never silently:
 * the caller warns with `droppedCount` and confirms before saving.
 */
export function partitionSaveableGrammarExercises(exercises: GrammarExercise[]): {
  validExercises: GrammarExercise[];
  droppedCount: number;
} {
  const validExercises: GrammarExercise[] = [];
  let droppedCount = 0;
  for (const ex of Array.isArray(exercises) ? exercises : []) {
    if (!ex?.question?.trim() || !ex?.correctAnswer?.trim()) {
      droppedCount += 1;
      continue;
    }
    validExercises.push(ex);
  }
  return { validExercises, droppedCount };
}


/**
 * Review20 #20/#22: build a missing-letter mask masking a CONSONANT
 * (never a vowel — the exam rule), preferring a middle consonant.
 * Words with no maskable consonant (Ei, Au) return '' so the question
 * is skipped instead of showing the whole word as its own answer
 * (Typ/Sylt have consonants and mask fine: T_p / S_lt).
 */
export function buildMissingLetterMask(german: string): string {
  const clean = String(german || '').replace(/^(der|die|das)\s+/i, '').trim();
  // Review20 pass2 #11: phrases are not missing-letter material —
  // masking a consonant in the second word of "guten Morgen" drills
  // a whole phrase as one letter question. Single words only.
  if (!clean || /\s/.test(clean)) return '';
  if (clean.length <= 2) return '';
  const isConsonant = (ch: string) => /[bcdfghjklmnpqrstvwxyzß]/i.test(ch);
  const mid = Math.floor(clean.length / 2);
  let best = -1;
  let bestDist = Infinity;
  for (let i = 1; i < clean.length; i++) {
    if (!isConsonant(clean[i])) continue;
    const dist = Math.abs(i - mid);
    if (dist < bestDist) { bestDist = dist; best = i; }
  }
  if (best < 0) return '';
  return clean.substring(0, best) + '_' + clean.substring(best + 1);
}

/**
 * Builds a deterministic session deck of `count` items using a seeded PRNG.
 * No item is repeated within a pass until all available items have been used.
 */
export function buildSeededSessionDeck<T>(
  items: T[],
  count: number,
  seed: string | number
): T[] {
  if (!Array.isArray(items) || items.length === 0 || count <= 0) return [];
  const baseSeed = String(seed ?? 'lernstudio');
  const result: T[] = [];
  let pass = 0;

  while (result.length < count) {
    const passRng = createSeededRandom(`${baseSeed}::pass_${pass}`);
    const shuffledPass = seededShuffle(items, passRng);
    // Review20 #23: never repeat the same item across a pass boundary.
    if (
      result.length > 0 &&
      shuffledPass.length > 1 &&
      shuffledPass[0] === result[result.length - 1]
    ) {
      [shuffledPass[0], shuffledPass[1]] = [shuffledPass[1], shuffledPass[0]];
    }
    for (const item of shuffledPass) {
      result.push(item);
      if (result.length >= count) break;
    }
    pass += 1;
  }

  return result;
}

/**
 * Returns real playable LernstudioItem[] present on a set (vocab, verb_group, or mixed).
 * Pure grammar sets with empty `set.items` return `[]` rather than synthesizing fake vocabulary items.
 */
export function getSetPlayableItems(set?: Partial<LernstudioSet> | null): LernstudioItem[] {
  if (!set || !Array.isArray(set.items)) return [];
  return set.items;
}

/**
 * Returns adapted vocabulary items from the selected set.
 * Respects caller-specified `maxItems` (no hardcoded 10-item cap) and optional deterministic `seed`.
 */
export function getSetVocabularyItems(
  set: LernstudioSet,
  language: string = 'ar',
  maxItems?: number,
  seed?: string | number
): AdaptedVocabItem[] {
  const sourceItems = getSetPlayableItems(set);
  if (sourceItems.length === 0) {
    return [];
  }

  let selectedRaw: LernstudioItem[];
  if (typeof maxItems === 'number' && maxItems > 0) {
    selectedRaw =
      seed !== undefined
        ? buildSeededSessionDeck(sourceItems, maxItems, seed)
        : sourceItems.slice(0, maxItems);
  } else if (seed !== undefined) {
    selectedRaw = seededShuffle(sourceItems, createSeededRandom(String(seed)));
  } else {
    selectedRaw = sourceItems;
  }

  return selectedRaw.map((item, idx) => {
    const translation = getItemTranslation(item, language) || item.arabic || item.english || item.german;
    const emoji = item.emoji || getFallbackEmoji(item.german, idx);

    return {
      id: item.id || `vocab_${idx}`,
      german: item.german.trim(),
      translation: translation.trim(),
      emoji,
      imageUrl: item.imageUrl,
      article: item.article,
      plural: item.plural,
      exampleSentenceGerman: item.exampleSentenceGerman,
      exampleSentenceArabic: item.exampleSentenceArabic,
      originalItem: item
    };
  });
}

/**
 * Gets deduplicated distractor choices for a target item using an optional PRNG.
 * Ensures no choice shares the same normalized German text or translation as another choice or the target.
 */
export function getDistractorChoices(
  targetItem: AdaptedVocabItem,
  allItems: AdaptedVocabItem[],
  count: number = 3,
  rng: () => number = Math.random
): AdaptedVocabItem[] {
  const targetGermanKey = normalizeChoiceText(targetItem.german);
  const targetTransKey = normalizeChoiceText(targetItem.translation);

  const seenGerman = new Set<string>(targetGermanKey ? [targetGermanKey] : []);
  const seenTrans = new Set<string>(targetTransKey ? [targetTransKey] : []);
  const uniqueCandidates: AdaptedVocabItem[] = [];

  for (const it of seededShuffle(allItems, rng)) {
    if (!it || it.id === targetItem.id) continue;
    const gKey = normalizeChoiceText(it.german);
    const tKey = normalizeChoiceText(it.translation);
    if ((gKey && seenGerman.has(gKey)) || (tKey && seenTrans.has(tKey))) {
      continue;
    }
    if (gKey) seenGerman.add(gKey);
    if (tKey) seenTrans.add(tKey);
    uniqueCandidates.push(it);
    if (uniqueCandidates.length >= count) break;
  }

  return seededShuffle([targetItem, ...uniqueCandidates], rng);
}

/**
 * Shuffles an array of items randomly using Fisher-Yates (or seeded PRNG if supplied).
 */
export function shuffleArray<T>(array: T[], rng: () => number = Math.random): T[] {
  return seededShuffle(array, rng);
}

function getFallbackEmoji(german: string, idx: number): string {
  const fallbacks = ['⭐', '🎈', '🎨', '🚀', '🐱', '🍎', '🚗', '📚', '🏆', '💎'];
  const lower = german.toLowerCase();

  if (lower.includes('katze') || lower.includes('hund') || lower.includes('tier')) return '🐾';
  if (lower.includes('apfel') || lower.includes('brot') || lower.includes('wasser')) return '🍎';
  if (lower.includes('auto') || lower.includes('zug') || lower.includes('bus')) return '🚗';
  if (lower.includes('buch') || lower.includes('schule') || lower.includes('stift')) return '📚';
  if (lower.includes('haus') || lower.includes('zimmer') || lower.includes('tisch')) return '🏠';

  return fallbacks[idx % fallbacks.length];
}
