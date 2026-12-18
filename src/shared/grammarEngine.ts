import type {
  ExerciseSourceOrigin,
  GrammarContent,
  GrammarExample,
  GrammarExercise,
  GrammarExerciseType,
  GrammarPageImageRef,
  GrammarRule,
  LernstudioContentOrigin,
  LernstudioExercise,
  LernstudioSet,
  LernstudioSetKind
} from '../types/lernstudio.js';

export const VALID_GRAMMAR_EXERCISE_TYPES: readonly GrammarExerciseType[] = [
  'multiple_choice',
  'fill_blank',
  'correct_mistake',
  'choose_correct_sentence',
  'sentence_ordering',
  'short_answer'
];

export function isValidGrammarExerciseType(val: any): val is GrammarExerciseType {
  return VALID_GRAMMAR_EXERCISE_TYPES.includes(String(val || '').trim() as GrammarExerciseType);
}

/**
 * Checks whether a set carries structured grammar content or grammar exercises.
 */
export function hasGrammarContent(set?: Partial<LernstudioSet> | null): boolean {
  if (!set) return false;
  if (set.grammarContent) {
    const gc = set.grammarContent;
    if (
      (gc.rules && gc.rules.length > 0) ||
      (gc.examples && gc.examples.length > 0) ||
      (gc.exercises && gc.exercises.length > 0) ||
      Boolean(gc.explanationAr?.trim() || gc.explanationDe?.trim() || gc.explanationEn?.trim())
    ) {
      return true;
    }
  }
  if (
    Array.isArray(set.customExercises) &&
    set.customExercises.some((ex) => ex && isValidGrammarExerciseType(ex.type))
  ) {
    const hasNoItems = !Array.isArray(set.items) || set.items.length === 0;
    return set.setKind === 'grammar' || set.setKind === 'mixed' || hasNoItems;
  }
  return false;
}

export function isGrammarSet(set?: Partial<LernstudioSet> | null): boolean {
  if (!set) return false;
  if (set.setKind === 'grammar') return true;
  if (set.setKind === 'mixed' && hasGrammarContent(set)) return true;
  if (!set.setKind && hasGrammarContent(set) && (!Array.isArray(set.items) || set.items.length === 0)) {
    return true;
  }
  return false;
}

export function isPureGrammarSet(set?: Partial<LernstudioSet> | null): boolean {
  if (!set) return false;
  return set.setKind === 'grammar' && (!Array.isArray(set.items) || set.items.length === 0);
}

export function inferSetKind(set?: Partial<LernstudioSet> | null): LernstudioSetKind {
  if (!set) return 'vocab';
  if (set.setKind === 'verb_group') return 'verb_group';
  if (set.setKind === 'grammar') {
    if (Array.isArray(set.items) && set.items.length > 0 && hasGrammarContent(set)) {
      // Allow pure grammar sets that carry a small list of anchor items, OR keep explicit 'grammar' if items < 4
      return set.items.length >= 6 ? 'mixed' : 'grammar';
    }
    return 'grammar';
  }
  if (set.setKind === 'mixed') return 'mixed';
  const itemsCount = Array.isArray(set.items) ? set.items.length : 0;
  if (hasGrammarContent(set)) {
    return itemsCount > 0 ? 'mixed' : 'grammar';
  }
  return 'vocab';
}

/** Review20 pass2 #8: inner field caps — a pasted/model exercise with
 * tens of thousands of chars per field must not pass just because the
 * whole JSON stayed under the total cap. Generous vs real content. */
const capField = (v: unknown, max: number): string => String(v ?? '').trim().slice(0, max);
export const MAX_GRAMMAR_QUESTION_CHARS = 2000;
export const MAX_GRAMMAR_ANSWER_CHARS = 500;
export const MAX_GRAMMAR_OPTIONS = 8;
export const MAX_GRAMMAR_TOKENS = 30;

export function normalizeGrammarRule(raw: any, index = 0): GrammarRule | null {
  if (!raw || typeof raw !== 'object') return null;
  const title = capField(raw.title || raw.titleAr || raw.titleDe || raw.titleEn || `قاعدة ${index + 1}`, 300);
  const summaryAr = capField(raw.summaryAr || raw.summary || raw.explanationAr || raw.explanation || '', 4000);
  const summaryDe = raw.summaryDe ? capField(raw.summaryDe, 4000) : undefined;
  const summaryEn = raw.summaryEn ? capField(raw.summaryEn, 4000) : undefined;
  if (!title && !summaryAr && !summaryDe && !summaryEn) return null;

  let table: GrammarRule['table'] | undefined;
  if (
    raw.table &&
    typeof raw.table === 'object' &&
    Array.isArray(raw.table.headers) &&
    Array.isArray(raw.table.rows)
  ) {
    const headers = raw.table.headers.slice(0, 12).map((h: any) => capField(h, 200));
    const rows = raw.table.rows
      .filter((r: any) => Array.isArray(r))
      .slice(0, 30)
      .map((r: any[]) => r.slice(0, 12).map((cell) => capField(cell, 200)));
    if (headers.length > 0 && rows.length > 0) {
      table = { headers, rows };
    }
  }

  return {
    id: capField(raw.id || `rule_${index + 1}`, 100),
    title,
    ...(raw.titleAr ? { titleAr: capField(raw.titleAr, 300) } : {}),
    ...(raw.titleDe ? { titleDe: capField(raw.titleDe, 300) } : {}),
    ...(raw.titleEn ? { titleEn: capField(raw.titleEn, 300) } : {}),
    summaryAr: summaryAr || summaryDe || summaryEn || title,
    ...(summaryDe ? { summaryDe } : {}),
    ...(summaryEn ? { summaryEn } : {}),
    ...(raw.pattern ? { pattern: capField(raw.pattern, 500) } : {}),
    ...(table ? { table } : {}),
    ...(raw.tipAr ? { tipAr: capField(raw.tipAr, 1000) } : {}),
    ...(raw.tipDe ? { tipDe: capField(raw.tipDe, 1000) } : {}),
    ...(raw.tipEn ? { tipEn: capField(raw.tipEn, 1000) } : {})
  };
}

export function normalizeGrammarExample(raw: any, index = 0): GrammarExample | null {
  if (!raw || typeof raw !== 'object') return null;
  const german = capField(raw.german || raw.de || raw.sentence || '', 1000);
  const arabic = capField(raw.arabic || raw.ar || raw.translation || '', 1000);
  if (!german) return null;

  return {
    id: capField(raw.id || `gex_${index + 1}`, 100),
    german,
    arabic: arabic || (raw.english ? capField(raw.english, 1000) : german),
    ...(raw.english ? { english: capField(raw.english, 1000) } : {}),
    // FIX165 #5: a highlight that is not in the sentence is stale.
    ...(raw.highlight && german.toLowerCase().includes(capField(raw.highlight, 300).toLowerCase())
      ? { highlight: capField(raw.highlight, 300) }
      : {}),
    ...(raw.noteAr ? { noteAr: capField(raw.noteAr, 1000) } : {}),
    ...(raw.noteDe ? { noteDe: capField(raw.noteDe, 1000) } : {}),
    ...(raw.noteEn ? { noteEn: capField(raw.noteEn, 1000) } : {})
  };
}

export interface NormalizeGrammarOptions {
  allowAnswerless?: boolean;
}

/**
 * Deterministically scrambles sentence ordering tokens using an exercise seed,
 * guaranteeing that arrays of length >= 2 do not stay in the exact expected order.
 */
export function scrambleOrderingTokensDeterministic(
  tokens: string[],
  seedStr: string,
  forbiddenOrder?: string[]
): string[] {
  const clean = (Array.isArray(tokens) ? tokens : []).map((t) => String(t || '').trim()).filter(Boolean);
  if (clean.length <= 1) return clean;

  let hash = 2166136261;
  const s = `${seedStr}|${clean.join('|')}`;
  for (let i = 0; i < s.length; i++) {
    hash ^= s.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }

  const nextRand = () => {
    hash ^= hash << 13;
    hash ^= hash >>> 17;
    hash ^= hash << 5;
    return (hash >>> 0) / 4294967296;
  };

  const out = [...clean];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }

  const reference = forbiddenOrder && forbiddenOrder.length === out.length ? forbiddenOrder : clean;
  const matchesReference = out.every((tok, idx) => tok.toLowerCase() === reference[idx]?.toLowerCase());
  if (matchesReference) {
    const diffIdx = out.findIndex((tok, idx) => tok.toLowerCase() !== reference[0]?.toLowerCase() && idx > 0);
    const swapWith = diffIdx > 0 ? diffIdx : out.length - 1;
    [out[0], out[swapWith]] = [out[swapWith], out[0]];
  }
  return out;
}

export function normalizeGrammarExercise(
  raw: any,
  index = 0,
  defaultSource: ExerciseSourceOrigin = 'original',
  normalizeOptions?: NormalizeGrammarOptions
): GrammarExercise | null {
  if (!raw || typeof raw !== 'object') return null;
  const allowAnswerless = Boolean(normalizeOptions?.allowAnswerless);
  const question = capField(raw.question || raw.sentenceWithBlank || raw.faultySentence || raw.prompt || '', MAX_GRAMMAR_QUESTION_CHARS);
  const correctAnswer = capField(raw.correctAnswer || '', MAX_GRAMMAR_ANSWER_CHARS);
  if (!question || (!correctAnswer && !allowAnswerless)) return null;

  const rawType = String(raw.type || '').trim();
  const type: GrammarExerciseType = isValidGrammarExerciseType(rawType)
    ? rawType
    : rawType === 'der_die_das' || rawType === 'plural_match'
    ? 'multiple_choice'
    : rawType === 'sentence_builder'
    ? 'sentence_ordering'
    : 'multiple_choice';

  let options: string[] | undefined = Array.isArray(raw.options)
    ? Array.from(
        new Set(
          raw.options
            .map((o: any) => capField(o, MAX_GRAMMAR_ANSWER_CHARS))
            .filter(Boolean)
        )
      )
    : undefined;

  if (
    correctAnswer &&
    (type === 'multiple_choice' || type === 'choose_correct_sentence') &&
    options &&
    options.length > 0
  ) {
    if (!options.some((o) => o.toLowerCase() === correctAnswer.toLowerCase())) {
      options = [correctAnswer, ...options];
    }
    // Cap AFTER ensuring the correct answer is present (pass2 #8:
    // slice-then-unshift produced 9 options).
    options = options.slice(0, MAX_GRAMMAR_OPTIONS);
  }
  if (type === 'short_answer' && options && options.length === 0) {
    options = undefined;
  }

  let tokens: string[] | undefined = Array.isArray(raw.tokens)
    ? raw.tokens
        .slice(0, MAX_GRAMMAR_TOKENS)
        .map((t: any) => capField(t, 100))
        .filter(Boolean)
    : undefined;
  if (type === 'sentence_ordering' && correctAnswer) {
    // FIX165 #5: tokens must be able to compose the correct answer —
    // stale tokens (answer edited after import) made the exercise
    // unwinnable. Rebuild from the answer when the multiset differs.
    const splitTokens = correctAnswer.split(/\s+/).filter(Boolean).slice(0, MAX_GRAMMAR_TOKENS);
    const multiset = (arr: string[]) => [...arr].map((s) => s.toLowerCase()).sort().join('␞');
    if (splitTokens.length >= 2 && (!tokens || multiset(tokens) !== multiset(splitTokens))) {
      tokens = [...splitTokens];
    }
  }


  const acceptedAnswers =
    correctAnswer && Array.isArray(raw.acceptedAnswers)
      ? Array.from(
          new Set(
            [
              correctAnswer,
              ...raw.acceptedAnswers
                .slice(0, 9)
                .map((a: any) => capField(a, MAX_GRAMMAR_ANSWER_CHARS))
            ].filter(Boolean)
          )
        )
      : undefined;

  const source: ExerciseSourceOrigin =
    raw.source === 'generated' ? 'generated' : raw.source === 'original' ? 'original' : defaultSource;

  return {
    id: capField(raw.id || `gexq_${Date.now()}_${index}`, 100),
    type,
    ...(raw.prompt ? { prompt: capField(raw.prompt, MAX_GRAMMAR_QUESTION_CHARS) } : {}),
    question,
    ...(raw.sentenceWithBlank ? { sentenceWithBlank: capField(raw.sentenceWithBlank, MAX_GRAMMAR_QUESTION_CHARS) } : {}),
    ...(raw.faultySentence ? { faultySentence: capField(raw.faultySentence, MAX_GRAMMAR_QUESTION_CHARS) } : {}),
    ...(tokens && tokens.length > 0 ? { tokens } : {}),
    ...(options && options.length > 0 ? { options } : {}),
    correctAnswer,
    ...(acceptedAnswers && acceptedAnswers.length > 1 ? { acceptedAnswers } : {}),
    ...(raw.explanation ? { explanation: capField(raw.explanation, 2000) } : {}),
    ...(raw.explanationAr ? { explanationAr: capField(raw.explanationAr, 2000) } : {}),
    ...(raw.explanationDe ? { explanationDe: capField(raw.explanationDe, 2000) } : {}),
    ...(raw.explanationEn ? { explanationEn: capField(raw.explanationEn, 2000) } : {}),
    ...(raw.ruleRef ? { ruleRef: capField(raw.ruleRef, 100) } : {}),
    source,
    ...(raw.isUncertain ? { isUncertain: true } : {}),
    ...(raw.uncertaintyReason ? { uncertaintyReason: capField(raw.uncertaintyReason, 500) } : {})
  };
}

export function normalizeGrammarContent(
  raw: any,
  fallbackTitle = 'درس قواعد',
  fallbackTopic = 'Grammatik',
  defaultOrigin: LernstudioContentOrigin = 'teacher_created',
  normalizeOptions?: NormalizeGrammarOptions
): GrammarContent | undefined {
  if (!raw || typeof raw !== 'object') return undefined;

  const rules = Array.isArray(raw.rules)
    ? raw.rules.map((r: any, idx: number) => normalizeGrammarRule(r, idx)).filter((r): r is GrammarRule => Boolean(r))
    : [];
  const examples = Array.isArray(raw.examples)
    ? raw.examples
        .map((e: any, idx: number) => normalizeGrammarExample(e, idx))
        .filter((e): e is GrammarExample => Boolean(e))
    : [];
  const exercises = Array.isArray(raw.exercises)
    ? raw.exercises
        .map((ex: any, idx: number) => normalizeGrammarExercise(ex, idx, 'original', normalizeOptions))
        .filter((ex): ex is GrammarExercise => Boolean(ex))
    : [];

  const pageImageRefs: GrammarPageImageRef[] | undefined = Array.isArray(raw.pageImageRefs)
    ? raw.pageImageRefs
        .filter((p: any) => p && typeof p === 'object' && p.id)
        .map((p: any, idx: number) => ({
          id: String(p.id).trim(),
          fileName: String(p.fileName || `page_${idx + 1}.jpg`).trim(),
          mimeType: String(p.mimeType || 'image/jpeg').trim(),
          ...(typeof p.sizeBytes === 'number' ? { sizeBytes: p.sizeBytes } : {}),
          ...(typeof p.width === 'number' ? { width: p.width } : {}),
          ...(typeof p.height === 'number' ? { height: p.height } : {}),
          pageOrder: Number.isFinite(Number(p.pageOrder)) ? Number(p.pageOrder) : idx + 1,
          ...(p.localStorageKey ? { localStorageKey: String(p.localStorageKey).trim() } : {}),
          ...(p.checksum ? { checksum: String(p.checksum).trim() } : {})
        }))
    : undefined;

  const origin: LernstudioContentOrigin =
    raw.origin === 'builtin' ? 'builtin' : raw.origin === 'teacher_created' ? 'teacher_created' : defaultOrigin;

  return {
    lessonTitle: capField(raw.lessonTitle || raw.lessonTitleAr || raw.lessonTitleDe || fallbackTitle, 300),
    ...(raw.lessonTitleAr ? { lessonTitleAr: capField(raw.lessonTitleAr, 300) } : {}),
    ...(raw.lessonTitleDe ? { lessonTitleDe: capField(raw.lessonTitleDe, 300) } : {}),
    ...(raw.lessonTitleEn ? { lessonTitleEn: capField(raw.lessonTitleEn, 300) } : {}),
    grammarTopic: capField(raw.grammarTopic || raw.grammarTopicDe || raw.grammarTopicAr || fallbackTopic, 300),
    ...(raw.grammarTopicAr ? { grammarTopicAr: capField(raw.grammarTopicAr, 300) } : {}),
    ...(raw.grammarTopicDe ? { grammarTopicDe: capField(raw.grammarTopicDe, 300) } : {}),
    ...(raw.grammarTopicEn ? { grammarTopicEn: capField(raw.grammarTopicEn, 300) } : {}),
    explanationAr: capField(raw.explanationAr || raw.explanation || raw.explanationDe || raw.explanationEn || '', 8000),
    ...(raw.explanationDe ? { explanationDe: capField(raw.explanationDe, 8000) } : {}),
    ...(raw.explanationEn ? { explanationEn: capField(raw.explanationEn, 8000) } : {}),
    rules,
    examples,
    exercises,
    origin,
    ...(pageImageRefs && pageImageRefs.length > 0 ? { pageImageRefs } : {}),
    ...(raw.sourceBookInfo ? { sourceBookInfo: capField(raw.sourceBookInfo, 500) } : {}),
    ...(raw.extractionConfidenceNote
      ? { extractionConfidenceNote: String(raw.extractionConfidenceNote).trim() }
      : {})
  };
}

/**
 * Non-destructively normalizes any LernstudioSet (including legacy vocab/verb sets).
 */
export function normalizeLernstudioSet(raw: any, normalizeOptions?: NormalizeGrammarOptions): LernstudioSet {
  const safeRaw = raw && typeof raw === 'object' ? raw : {};
  const title = String(safeRaw.title || 'مجموعة بدون اسم').trim();
  const topic = String(safeRaw.topic || safeRaw.category || 'Wortschatz').trim();
  const items = Array.isArray(safeRaw.items) ? safeRaw.items : [];
  const originDefault: LernstudioContentOrigin =
    String(safeRaw.id || '').startsWith('curric_') || safeRaw.contentOrigin === 'builtin'
      ? 'builtin'
      : 'teacher_created';

  const grammarContent = safeRaw.grammarContent
    ? normalizeGrammarContent(safeRaw.grammarContent, title, topic, originDefault, normalizeOptions)
    : undefined;

  const allowAnswerless = Boolean(normalizeOptions?.allowAnswerless);
  const customExercises: LernstudioExercise[] | undefined = Array.isArray(safeRaw.customExercises)
    ? safeRaw.customExercises.filter(
        (ex: any) => ex && typeof ex === 'object' && ex.question && (ex.correctAnswer || allowAnswerless)
      )
    : undefined;

  const candidate: LernstudioSet = {
    ...safeRaw,
    id: String(safeRaw.id || `set_${Date.now()}`),
    title,
    level: safeRaw.level || 'A1',
    topic,
    difficulty: safeRaw.difficulty || 'medium',
    items,
    ...(customExercises ? { customExercises } : {}),
    ...(grammarContent ? { grammarContent } : {}),
    contentOrigin: safeRaw.contentOrigin || originDefault,
    createdAt: safeRaw.createdAt || new Date().toISOString(),
    // C9: parse an ISO updatedAt with Date.parse FIRST — Number('2026-…')
    // is NaN, so a valid ISO timestamp used to be re-stamped with Date.now()
    // and an old copy looked newest, overwriting a newer peer edit.
    updatedAt: (() => {
      const raw = (safeRaw as any).updatedAt;
      const parsed =
        typeof raw === 'number' ? raw : Date.parse(String(raw ?? ''));
      return Number.isFinite(parsed) && parsed > 0
        ? parsed
        : Number(raw) || Date.now();
    })()
  };

  // Review 17 #41: an unrecognised kind (e.g. Grain's old 'vocabulary')
  // is re-inferred so the editor shows a kind selected instead of none.
  const validKinds: LernstudioSetKind[] = ['vocab', 'verb_group', 'grammar', 'mixed'];
  if (!candidate.setKind || !validKinds.includes(candidate.setKind)) {
    candidate.setKind = inferSetKind(candidate);
  }

  return candidate;
}

/**
 * Returns unified grammar exercises from both `set.grammarContent.exercises`
 * and grammar-compatible `set.customExercises`, deduplicated by id.
 */
export function getGrammarLessonExercises(
  set?: Partial<LernstudioSet> | null,
  normalizeOptions?: NormalizeGrammarOptions
): GrammarExercise[] {
  if (!set) return [];
  const results: GrammarExercise[] = [];
  const seenIds = new Set<string>();
  const allowAnswerless = Boolean(normalizeOptions?.allowAnswerless);

  if (set.grammarContent?.exercises && Array.isArray(set.grammarContent.exercises)) {
    set.grammarContent.exercises.forEach((ex, idx) => {
      const normalized = normalizeGrammarExercise(ex, idx, 'original', normalizeOptions);
      if (normalized && !seenIds.has(normalized.id)) {
        seenIds.add(normalized.id);
        results.push(normalized);
      }
    });
  }

  if (Array.isArray(set.customExercises)) {
    set.customExercises.forEach((ex, idx) => {
      if (!ex || !ex.question || (!ex.correctAnswer && !allowAnswerless)) return;
      if (seenIds.has(ex.id)) return;
      const isGrammarOrMc = isValidGrammarExerciseType(ex.type) || ex.type === 'sentence_builder';
      if (!isGrammarOrMc) return;
      const normalized = normalizeGrammarExercise(ex, idx, 'original', normalizeOptions);
      if (normalized && !seenIds.has(normalized.id)) {
        seenIds.add(normalized.id);
        results.push(normalized);
      }
    });
  }

  return results;
}

/**
 * R15-14: built-in grammar exercises store the correct option FIRST
 * (32/32), so any surface rendering options in stored order (worksheet,
 * Teach practice) teaches "pick the first one". Shuffle deterministically
 * per exercise + caller seed (worksheet variant / Teach session) so the
 * answer position varies between exercises and sessions but stays stable
 * within one render/print. Correct-answer tracking is by value, so it is
 * unaffected. Ordering tokens are shuffled too and never left already
 * solved. The stored exercise is never mutated.
 */
export function shuffleGrammarExerciseForDisplay(
  exercise: GrammarExercise,
  seedKey: string
): GrammarExercise {
  let hash = 0;
  const seed = `${seedKey}::${exercise.id || ''}::${exercise.question || ''}`;
  for (let i = 0; i < seed.length; i++) {
    hash = (hash << 5) - hash + seed.charCodeAt(i);
    hash |= 0;
  }
  const random = (): number => {
    hash = (hash + 0x6d2b79f5) | 0;
    let t = Math.imul(hash ^ (hash >>> 15), 1 | hash);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const shuffle = <T,>(arr: T[]): T[] => {
    const result = [...arr];
    for (let i = result.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [result[i], result[j]] = [result[j], result[i]];
    }
    return result;
  };

  const next: GrammarExercise = { ...exercise };
  if (Array.isArray(exercise.options) && exercise.options.length > 1) {
    next.options = shuffle(exercise.options);
  }
  if (Array.isArray(exercise.tokens) && exercise.tokens.length > 1) {
    const shuffled = shuffle(exercise.tokens);
    const alreadySolved = shuffled.every((tok, i) => tok === exercise.tokens![i]);
    if (alreadySolved) {
      const swapIdx = shuffled.findIndex((tok) => tok !== shuffled[0]);
      if (swapIdx > 0) [shuffled[0], shuffled[swapIdx]] = [shuffled[swapIdx], shuffled[0]];
    }
    next.tokens = shuffled;
  }
  return next;
}

/**
 * R15-39: a sentence-ordering word bank piece is used up once picked.
 * Count-aware so a token that legitimately appears twice in the bank can
 * be picked twice, but never a third time.
 */
export function isOrderingBankPieceUsed(
  bankTokens: string[],
  bankIndex: number,
  usedTokens: string[]
): boolean {
  const token = bankTokens[bankIndex];
  if (token === undefined) return true;
  const rankAmongSame = bankTokens
    .slice(0, bankIndex + 1)
    .filter((tok) => tok === token).length;
  const usedCount = usedTokens.filter((tok) => tok === token).length;
  return rankAmongSame <= usedCount;
}

/**
 * Normalizes student & reference German answers for reliable comparison across exercises:
 * - trims outer whitespace
 * - collapses repeated internal whitespace
 * - unifies typographic quotes/apostrophes/dashes
 * - case-insensitive comparison
 * - optional trailing punctuation tolerance for typed/ordered answers
 */
export function normalizeGermanGrammarAnswer(
  value: string | undefined | null,
  options?: { ignoreTrailingPunctuation?: boolean }
): string {
  let s = String(value || '')
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/\u00A0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (options?.ignoreTrailingPunctuation !== false) {
    s = s.replace(/[.!?;:,]+$/g, '').trim();
  }
  return s.toLowerCase();
}

export function evaluateNormalizedGrammarAnswer(
  studentAnswer: string | undefined | null,
  expected: {
    correctAnswer: string;
    acceptedAnswers?: string[];
    ignoreTrailingPunctuation?: boolean;
  }
): boolean {
  const normStudent = normalizeGermanGrammarAnswer(studentAnswer, {
    ignoreTrailingPunctuation: expected.ignoreTrailingPunctuation
  });
  if (!normStudent) return false;

  const candidates = [expected.correctAnswer, ...(expected.acceptedAnswers || [])].filter(Boolean);
  for (const cand of candidates) {
    const normCand = normalizeGermanGrammarAnswer(cand, {
      ignoreTrailingPunctuation: expected.ignoreTrailingPunctuation
    });
    if (normCand && normStudent === normCand) {
      return true;
    }
  }
  return false;
}

export function getLocalizedGrammarField(
  obj: Record<string, any> | undefined | null,
  baseKey: string,
  language: string = 'ar'
): string {
  if (!obj) return '';
  const lang = (language || 'ar').toLowerCase();
  if (lang === 'de') {
    return String(obj[`${baseKey}De`] || obj[baseKey] || obj[`${baseKey}En`] || obj[`${baseKey}Ar`] || '').trim();
  }
  if (lang === 'en') {
    return String(obj[`${baseKey}En`] || obj[baseKey] || obj[`${baseKey}De`] || obj[`${baseKey}Ar`] || '').trim();
  }
  return String(obj[`${baseKey}Ar`] || obj[baseKey] || obj[`${baseKey}De`] || obj[`${baseKey}En`] || '').trim();
}

/**
 * Ensures any accidental base64 blobs on grammar set media/items are stripped before sync
 * while preserving lightweight `pageImageRefs` metadata and all rules/examples/exercises.
 */
export function stripHeavyGrammarMediaForSync<T extends Record<string, any>>(setObj: T): T {
  if (!setObj || typeof setObj !== 'object') return setObj;
  const copy: any = { ...setObj };
  if (Array.isArray(copy.items)) {
    copy.items = copy.items.map((item: any) => {
      if (!item || typeof item !== 'object') return item;
      const itemCopy = { ...item };
      for (const mediaKey of ['imageUrl', 'imageDataUrl', 'audioUrl', 'audioDataUrl', 'image']) {
        const val = itemCopy[mediaKey];
        if (typeof val === 'string' && (val.startsWith('data:') || val.length > 500)) {
          delete itemCopy[mediaKey];
        }
      }
      return itemCopy;
    });
  }
  if (copy.grammarContent && typeof copy.grammarContent === 'object') {
    const gcCopy = { ...copy.grammarContent };
    if (Array.isArray(gcCopy.pageImageRefs)) {
      gcCopy.pageImageRefs = gcCopy.pageImageRefs.map((ref: any) => {
        if (!ref || typeof ref !== 'object') return ref;
        const { base64Data: _b64, dataUrl: _du, ...rest } = ref;
        return rest;
      });
    }
    delete gcCopy.rawImages;
    delete gcCopy.uploadedImagesBase64;
    copy.grammarContent = gcCopy;
  }
  return copy;
}
