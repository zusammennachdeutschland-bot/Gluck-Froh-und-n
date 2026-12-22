import { GrammarExercise, LernstudioItem, LernstudioSet } from '../types/lernstudio';
import { getItemTranslation } from './lernstudioTranslations';
import { createSeededRandom, seededShuffle } from './lernstudioWorksheetBuilder';
import { isItemVerb } from './verbEngine';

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
  // R18: NFD umlaut (synced/AI text) never equalled its NFC twin, so
  // prompts leaked the answer and duplicate distractors passed.
  // R23 R32: transliteration twins (Strasse/Maedchen) and ZWSP twins
  // (Hu\u200bnd) passed the prompt-leak guard and showed the answer
  // as its own meaning. Fold digraphs + zero-width like verb search.
  return String(text || '')
    .normalize('NFC')
    .replace(/[\u200b-\u200f\u2060\ufeff]/g, '')
    .trim()
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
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
  // R18: a blank-German candidate was a "valid" distractor (empty choice).
  if (!normalizeChoiceText(target.german) || !normalizeChoiceText(candidate.german)) return false;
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
 * R23 R31: a tombstoned item (archived/deleted flag variants or an
 * archivedAt/deletedAt stamp from sync) was still playable in every
 * game and re-saved as live. One predicate for all item consumers.
 */
export function isTombstonedLernstudioItem(item: unknown): boolean {
  if (!item || typeof item !== 'object') return false;
  const r = item as Record<string, unknown>;
  // R23 R33: Arabic/fullwidth tombstone flags and Arabic statuses
  // resurfaced deleted/archived items into games/homework.
  // R23 R35: flag values 'محذوف'/'مؤرشف'/'١'/ZWSP twins and German
  // statuses 'gelöscht'/'archiviert' resurfaced tombstoned items.
  const key = (v: unknown) => typeof v === 'string'
    ? v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '')
        .trim().toLowerCase().replace(/[\s-]+/g, '_') : '';
  const flag = (v: unknown) => v === true || v === 1
    || ['true', 'yes', 'on', '1', '١', 'نعم', 'أيوه', 'ايوه', 'محذوف', 'مؤرشف']
      .includes(key(v));
  const stamp = (v: unknown) => (typeof v === 'number' && v > 0)
    || (typeof v === 'string' && v.trim() !== ''
      && !['false', 'no', 'off', '0', 'null', 'undefined', 'لا']
        .includes(key(v)));
  const status = key(r.status);
  return flag(r.archived) || flag(r.isArchived) || flag(r.deleted)
    || flag(r.isDeleted) || stamp(r.archivedAt) || stamp(r.deletedAt)
    || ['archived', 'is_archived', 'deleted', 'is_deleted',
      'محذوف', 'مؤرشف', 'gelöscht', 'archiviert'].includes(status);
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
  // Review23 R23: import remints duplicate ids (S7-57) but an edited
  // synced set saved here kept them — homework/gamification then
  // judged two different questions as one processed id. Remint the
  // later duplicates (content kept, first id untouched).
  const seenIds = new Set<string>();
  const remintId = (rawId: unknown): string | null => {
    const id = typeof rawId === 'string' ? rawId.trim() : '';
    if (!id) return null;
    if (!seenIds.has(id)) {
      seenIds.add(id);
      return null;
    }
    let suffix = 2;
    while (seenIds.has(`${id}-${suffix}`)) suffix += 1;
    const minted = `${id}-${suffix}`;
    seenIds.add(minted);
    return minted;
  };
  for (const item of Array.isArray(items) ? items : []) {
    // R18: junk-typed fields (number from a synced draft) crashed save.
    const str = (v: unknown) => (typeof v === 'string' ? v : '');
    const hasGerman = Boolean(str(item?.german).trim());
    const hasArabic = Boolean(str(item?.arabic).trim());
    const hasEnglish = Boolean(str(item?.english).trim());
    if (!hasGerman || (!hasArabic && !hasEnglish)
      || isTombstonedLernstudioItem(item)) {
      droppedCount += 1;
      continue;
    }
    const printedArticle = str(item.german).match(/^(der|die|das)\b/i)?.[1].toLowerCase() ?? '';
    const dupArticle = printedArticle || String(item.article || '').toLowerCase().trim();
    // CrossC: "die Katze" vs "Katze" (article field die) is the same
    // item — key on the bare noun. Meaning keys on BOTH languages so
    // an arabic+english item is not collapsed into an english-only
    // twin (losing the arabic) or vice versa.
    const bareGerman = normalizeChoiceText(
      str(item.german).trim().replace(/^(der|die|das)\s+/i, '')
    );
    const dupKey = `${dupArticle}␞${bareGerman}␞${normalizeChoiceText(str(item.arabic))}␞${normalizeChoiceText(str(item.english))}`;
    if (seenContent.has(dupKey)) {
      droppedCount += 1;
      continue;
    }
    seenContent.add(dupKey);
    if (!hasArabic && hasEnglish) englishOnlyCount += 1;
    const mintedId = remintId(item.id);
    validItems.push(mintedId ? { ...item, id: mintedId } : item);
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
  // F1: exact duplicate exercises (same question+answer+options)
  // double-counted in homework stages; collapse like vocab items.
  const seenExercises = new Set<string>();
  const seenExerciseIds = new Set<string>();
  for (const ex of Array.isArray(exercises) ? exercises : []) {
    if (typeof ex?.question !== 'string' || !ex.question.trim() ||
        typeof ex?.correctAnswer !== 'string' || !ex.correctAnswer.trim()) {
      droppedCount += 1;
      continue;
    }
    // R18: exercises differing only in acceptedAnswers collapsed,
    // losing a grading variant; junk options spread into chars.
    const dupKey = [
      String(ex.type || '').trim().toLowerCase(),
      normalizeChoiceText(ex.question),
      normalizeChoiceText(ex.correctAnswer),
      (Array.isArray(ex.options) ? ex.options : []).map((o) => normalizeChoiceText(String(o ?? ''))).sort().join('|'),
      (Array.isArray(ex.acceptedAnswers) ? ex.acceptedAnswers : []).map((o) => normalizeChoiceText(String(o ?? ''))).sort().join('|')
    ].join('␞');
    if (seenExercises.has(dupKey)) {
      droppedCount += 1;
      continue;
    }
    seenExercises.add(dupKey);
    // Review23 R23: same duplicate-id remint as vocab items above.
    const exId = typeof ex.id === 'string' ? ex.id.trim() : '';
    if (exId && seenExerciseIds.has(exId)) {
      let suffix = 2;
      while (seenExerciseIds.has(`${exId}-${suffix}`)) suffix += 1;
      const minted = `${exId}-${suffix}`;
      seenExerciseIds.add(minted);
      validExercises.push({ ...ex, id: minted });
    } else {
      if (exId) seenExerciseIds.add(exId);
      validExercises.push(ex);
    }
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
  // R18: leading space kept the article (phrase -> no mask); NFD
  // umlaut masked around a combining mark.
  const clean = String(german || '').normalize('NFC').trim().replace(/^(der|die|das)\s+/i, '').trim();
  // Review20 pass2 #11: phrases are not missing-letter material —
  // masking a consonant in the second word of "guten Morgen" drills
  // a whole phrase as one letter question. Single words only.
  if (!clean || /\s/.test(clean)) return '';
  if (clean.length <= 2) return '';
  const isConsonant = (ch: string) => /[bcdfghjklmnpqrstvwxyzß]/i.test(ch);
  const mid = Math.floor(clean.length / 2);
  let best = -1;
  let bestDist = Infinity;
  // F1: INTERNAL consonant only — masking the last letter (Ta_)
  // breaks pronounceability and the worksheet builder rejects it.
  for (let i = 1; i < clean.length - 1; i++) {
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
  if (!Array.isArray(items) || items.length === 0) return [];
  // R23 R31: an Arabic-digit/string count ('٣') dealt an empty deck,
  // and duplicate item ids (padded twins) dealt the same question
  // twice in one pass. Canonicalise count; dedupe the pool by id.
  const rawCount: unknown = count;
  const countNum = typeof rawCount === 'string' && rawCount.trim()
    ? Number(rawCount.trim()
      .replace(/[٠-٩۰-۹]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10)))
    : rawCount;
  // Review23 R5: Infinity/huge count (corrupt synced game config)
  // looped forever building passes — the game screen froze on open.
  // Setup caps at 40; 1000 is generous headroom, never a hang.
  const safeCount = typeof countNum === 'number' && Number.isFinite(countNum)
    ? Math.min(1000, Math.floor(countNum)) : 0;
  if (safeCount <= 0) return [];
  const seenPoolIds = new Set<string>();
  items = items.filter((item) => {
    const rawId = (item as { id?: unknown } | null)?.id;
    const id = typeof rawId === 'string' ? rawId.trim()
      : typeof rawId === 'number' && Number.isFinite(rawId) ? String(rawId) : '';
    if (!id) return true;
    if (seenPoolIds.has(id)) return false;
    seenPoolIds.add(id);
    return true;
  });
  const baseSeed = String(seed ?? 'lernstudio');
  const result: T[] = [];
  let pass = 0;

  while (result.length < safeCount) {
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
      if (result.length >= safeCount) break;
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
  // R18: null/blank-German rows counted as playable, so empty sets
  // opened games and compatibility read playable.
  return set.items.filter(
    (item) => item && typeof item.german === 'string' && item.german.trim()
      && !isTombstonedLernstudioItem(item)
  );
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

  return selectedRaw
    .filter((item) => item && typeof item.german === 'string' && item.german.trim())
    .map((item, idx) => {
    const rawTranslation = getItemTranslation(item, language) || item.arabic || item.english || item.german;
    const translation = typeof rawTranslation === 'string' ? rawTranslation : item.german;
    const emoji = item.emoji || getFallbackEmoji(item.german, idx);

    return {
      id: item.id || `vocab_${idx}`,
      german: item.german.trim(),
      translation: translation.trim(),
      emoji,
      imageUrl: item.imageUrl,
      // Review23 R4: AI/synced sets carry 'Der'/'DER' (or no field at
      // all, article only in the German text). Games grading exact-case
      // (TugOfWar) made 'Der' unwinnable against the 'der' option, and
      // article modes (Balloon/Basket/Tug) skipped field-less nouns.
      // Normalize once here: printed article wins, field is lowercased
      // and validated, verbs never gain one.
      article: (() => {
        // R23 R24: padded/cased wordType let a verb gain a noun article.
        // R23 R39: Arabic/fullwidth wordType ('فعل'/'ｖｅｒｂ') did too —
        // delegate to isItemVerb; fullwidth printed/field article lost.
        if (isItemVerb(item as any)) return undefined;
        const printed = item.german.normalize('NFKC').trim().match(/^(der|die|das)\s+/i)?.[1].toLowerCase();
        const rawField = typeof item.article === 'string'
          ? item.article.normalize('NFKC').trim().toLowerCase()
          : '';
        const field = ({ 'دير': 'der', 'دي': 'die', 'داس': 'das' } as Record<string, string>)[rawField] || rawField;
        const resolved = printed || field;
        return resolved === 'der' || resolved === 'die' || resolved === 'das'
          ? (resolved as 'der' | 'die' | 'das')
          : undefined;
      })(),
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
  if (!targetItem) return [];
  // Review23 R5: count 0/negative still dealt a distractor and NaN
  // dealt the whole pool (length >= NaN is never true). NaN falls
  // back to the default 3; the cap bounds a corrupt config.
  const safeCount = Number.isFinite(count)
    ? Math.max(0, Math.min(20, Math.floor(count)))
    : 3;
  if (safeCount === 0) return [targetItem];
  const targetGermanKey = normalizeChoiceText(targetItem.german);
  const targetTransKey = normalizeChoiceText(targetItem.translation);

  const seenGerman = new Set<string>(targetGermanKey ? [targetGermanKey] : []);
  const seenTrans = new Set<string>(targetTransKey ? [targetTransKey] : []);
  const uniqueCandidates: AdaptedVocabItem[] = [];

  for (const it of seededShuffle(allItems, rng)) {
    // R23 R24: padded twin id dealt the target itself as a distractor.
    if (!it || (typeof it.id === 'string' && typeof targetItem.id === 'string'
      ? it.id.trim() === targetItem.id.trim() : it.id === targetItem.id)
      || !String(it.german || '').trim()) continue;
    const gKey = normalizeChoiceText(it.german);
    const tKey = normalizeChoiceText(it.translation);
    if ((gKey && seenGerman.has(gKey)) || (tKey && seenTrans.has(tKey))) {
      continue;
    }
    if (gKey) seenGerman.add(gKey);
    if (tKey) seenTrans.add(tKey);
    uniqueCandidates.push(it);
    if (uniqueCandidates.length >= safeCount) break;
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
