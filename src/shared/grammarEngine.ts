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


// R23 R25: 'false'-string booleans are truthy — allowAnswerless and
// ignoreTrailingPunctuation must read them as false.
const grammarFlag = (v: unknown): boolean =>
  v === true || v === 1 ||
  (typeof v === 'string' && ['true', 'yes'].includes(v.trim().toLowerCase()));
const grammarExplicitFalse = (v: unknown): boolean =>
  v === false || v === 0 ||
  (typeof v === 'string' && ['false', 'no'].includes(v.trim().toLowerCase()));

export const VALID_GRAMMAR_EXERCISE_TYPES: readonly GrammarExerciseType[] = [
  'multiple_choice',
  'fill_blank',
  'correct_mistake',
  'choose_correct_sentence',
  'sentence_ordering',
  'short_answer'
];

// R23 R33: hyphen/space/fullwidth/Arabic type labels from AI or
// synced sets matched no exact check, so a fill-blank stored as
// multiple_choice (no options) and grammar content read as vocab.
const GRAMMAR_TYPE_ALIASES: Record<string, GrammarExerciseType> = {
  'اختيار_من_متعدد': 'multiple_choice',
  'أكمل_الفراغ': 'fill_blank',
  'املأ_الفراغ': 'fill_blank',
  'صحح_الخطأ': 'correct_mistake',
  'اختر_الجملة_الصحيحة': 'choose_correct_sentence',
  'ترتيب_الجملة': 'sentence_ordering',
  'إجابة_قصيرة': 'short_answer',
  der_die_das: 'multiple_choice',
  plural_match: 'multiple_choice',
  sentence_builder: 'sentence_ordering',
};
export function canonicalGrammarExerciseType(val: unknown): GrammarExerciseType | null {
  if (typeof val !== 'string') return null;
  const key = val.normalize('NFKC')
    .replace(/[\u200b-\u200f\ufeff]/g, '')
    .trim().toLowerCase().replace(/[\s-]+/g, '_');
  if ((VALID_GRAMMAR_EXERCISE_TYPES as readonly string[]).includes(key)) {
    return key as GrammarExerciseType;
  }
  return GRAMMAR_TYPE_ALIASES[key] ?? null;
}
export function isValidGrammarExerciseType(val: any): val is GrammarExerciseType {
  return canonicalGrammarExerciseType(val) !== null;
}

// R23 R27: hyphen/space kind spellings ('verb-group') from pasted or
// synced sets missed every exact kind check below.
const SET_KIND_ALIASES: Record<string, string> = {
  'قواعد': 'grammar', grammatik: 'grammar',
  'مفردات': 'vocab', 'كلمات': 'vocab', vokabeln: 'vocab', wortschatz: 'vocab',
  'أفعال': 'verb_group', verben: 'verb_group',
  'مختلط': 'mixed', 'شامل': 'mixed', gemischt: 'mixed',
};
const cleanSetKind = (set?: Partial<LernstudioSet> | null): string => {
  if (typeof set?.setKind !== 'string') return '';
  // R23 R33: Arabic/fullwidth/German kind labels matched nothing.
  const key = set.setKind.normalize('NFKC')
    .replace(/[\u200b-\u200f\ufeff]/g, '')
    .trim().toLowerCase().replace(/[\s-]+/g, '_');
  return SET_KIND_ALIASES[key] ?? key;
};
const grammarItemTombstoned = (item: any): boolean => {
  if (!item || typeof item !== 'object') return true;
  const flag = (v: unknown) => v === true || v === 1
    || (typeof v === 'string' && ['true', 'yes', 'on', '1', 'نعم', 'أيوه', 'ايوه']
      .includes(v.normalize('NFKC').trim().toLowerCase()));
  const status = typeof item.status === 'string'
    ? item.status.normalize('NFKC').trim().toLowerCase().replace(/[\s-]+/g, '_') : '';
  return flag(item.deleted) || flag(item.isDeleted)
    || flag(item.archived) || flag(item.isArchived)
    || ['deleted', 'is_deleted', 'archived', 'is_archived', 'محذوف', 'مؤرشف'].includes(status);
};

/**
 * Checks whether a set carries structured grammar content or grammar exercises.
 */
export function hasGrammarContent(set?: Partial<LernstudioSet> | null): boolean {
  if (!set) return false;
  if (set.grammarContent) {
    const gc = set.grammarContent;
    // R18: junk-typed gc fields (string rules, numeric explanation)
    // read as grammar content or crashed the check.
    const hasText = (v: unknown) => typeof v === 'string' && Boolean(v.trim());
    if (
      (Array.isArray(gc.rules) && gc.rules.length > 0) ||
      (Array.isArray(gc.examples) && gc.examples.length > 0) ||
      (Array.isArray(gc.exercises) && gc.exercises.length > 0) ||
      hasText(gc.explanationAr) || hasText(gc.explanationDe) || hasText(gc.explanationEn)
    ) {
      return true;
    }
  }
  if (
    Array.isArray(set.customExercises) &&
    set.customExercises.some((ex) => ex && isValidGrammarExerciseType(ex.type))
  ) {
    const hasNoItems = !Array.isArray(set.items) || set.items.length === 0;
    const kind = cleanSetKind(set);
    return kind === 'grammar' || kind === 'mixed' || hasNoItems;
  }
  return false;
}

export function isGrammarSet(set?: Partial<LernstudioSet> | null): boolean {
  if (!set) return false;
  const kind = cleanSetKind(set);
  if (kind === 'grammar') return true;
  if (kind === 'mixed' && hasGrammarContent(set)) return true;
  if (!kind && hasGrammarContent(set) && (!Array.isArray(set.items) || set.items.length === 0)) {
    return true;
  }
  return false;
}

export function isPureGrammarSet(set?: Partial<LernstudioSet> | null): boolean {
  if (!set) return false;
  // R23 R33: a set whose only items are tombstoned is still pure
  // grammar — the dead rows read as vocab content.
  const liveItems = Array.isArray(set.items)
    ? set.items.filter((item) => !grammarItemTombstoned(item)) : [];
  return cleanSetKind(set) === 'grammar' && liveItems.length === 0;
}

export function inferSetKind(set?: Partial<LernstudioSet> | null): LernstudioSetKind {
  if (!set) return 'vocab';
  const kind = cleanSetKind(set);
  if (kind === 'verb_group') return 'verb_group';
  if (kind === 'grammar') {
    if (Array.isArray(set.items) && set.items.length > 0 && hasGrammarContent(set)) {
      // Allow pure grammar sets that carry a small list of anchor items, OR keep explicit 'grammar' if items < 4
      return set.items.length >= 6 ? 'mixed' : 'grammar';
    }
    return 'grammar';
  }
  if (kind === 'mixed') return 'mixed';
  const itemsCount = Array.isArray(set.items) ? set.items.length : 0;
  if (hasGrammarContent(set)) {
    return itemsCount > 0 ? 'mixed' : 'grammar';
  }
  return 'vocab';
}

/** Review20 pass2 #8: inner field caps — a pasted/model exercise with
 * tens of thousands of chars per field must not pass just because the
 * whole JSON stayed under the total cap. Generous vs real content. */
// R23 R27: scalar-only — a junk-object field stringified to
// '[object Object]' (Latin letters!) and passed as a rule title /
// example sentence, like the import capStr guard (R2).
const capField = (v: unknown, max: number): string =>
  typeof v === 'string' || (typeof v === 'number' && Number.isFinite(v))
    ? String(v).trim().slice(0, max) : '';
const firstCapField = (values: unknown[], max: number): string => {
  for (const v of values) {
    const clean = capField(v, max);
    if (clean) return clean;
  }
  return '';
};
export const MAX_GRAMMAR_QUESTION_CHARS = 2000;
export const MAX_GRAMMAR_ANSWER_CHARS = 500;
export const MAX_GRAMMAR_OPTIONS = 8;
export const MAX_GRAMMAR_TOKENS = 30;

export function normalizeGrammarRule(raw: any, index = 0): GrammarRule | null {
  if (!raw || typeof raw !== 'object') return null;
  const title = firstCapField([raw.title, raw.titleAr, raw.titleDe, raw.titleEn], 300) || `قاعدة ${index + 1}`;
  const summaryAr = firstCapField([raw.summaryAr, raw.summary, raw.explanationAr, raw.explanation], 4000);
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
  const german = firstCapField([raw.german, raw.de, raw.sentence], 1000).normalize('NFC');
  const arabic = firstCapField([raw.arabic, raw.ar, raw.translation], 1000);
  if (!german) return null;

  return {
    id: capField(raw.id || `gex_${index + 1}`, 100),
    german,
    arabic: arabic || (raw.english ? capField(raw.english, 1000) : german),
    ...(raw.english ? { english: capField(raw.english, 1000) } : {}),
    // FIX165 #5: a highlight that is not in the sentence is stale.
    // R23 R27: an NFD highlight never substring-matched the NFC
    // sentence and was dropped as stale.
    ...(capField(raw.highlight, 300)
      && german.toLowerCase().includes(capField(raw.highlight, 300).normalize('NFC').toLowerCase())
      ? { highlight: capField(raw.highlight, 300).normalize('NFC') }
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
// Review23 R3: solution comparison must ignore case, spacing and
// trailing punctuation — AI tokens often drop the final '.' (or carry
// multi-word pieces), so an exact token compare let the shuffle land
// on the solved sentence (34/200 seeds) in Teach/worksheet/homework.
const orderingKey = (parts: string[]): string => parts
  .join(' ')
  .toLowerCase()
  .replace(/\s+/g, ' ')
  .replace(/([.!?;:,])\s/g, ' ')
  .replace(/[.!?;:,]+$/g, '')
  .trim();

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

  const forbiddenKey = forbiddenOrder && forbiddenOrder.length > 0
    ? orderingKey(forbiddenOrder) : '';
  // Forbidden (solution) order wins: avoiding the stored order too
  // could swap a scrambled display INTO the solution.
  const matchesReference = forbiddenKey !== ''
    ? orderingKey(out) === forbiddenKey
    : orderingKey(out) === orderingKey(clean);
  if (matchesReference) {
    const diffIdx = out.findIndex(
      (tok, idx) => idx > 0 && orderingKey([tok]) !== orderingKey([out[0]]));
    if (diffIdx > 0) [out[0], out[diffIdx]] = [out[diffIdx], out[0]];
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
  const allowAnswerless = grammarFlag(normalizeOptions?.allowAnswerless);
  const question = capField(raw.question || raw.sentenceWithBlank || raw.faultySentence || raw.prompt || '', MAX_GRAMMAR_QUESTION_CHARS);
  const correctAnswer = capField(raw.correctAnswer || '', MAX_GRAMMAR_ANSWER_CHARS);
  if (!question || (!correctAnswer && !allowAnswerless)) return null;

  // Review23 R22: isValidGrammarExerciseType canonicalises for the
  // check but the raw cased type ('Multiple_Choice') was stored —
  // every downstream exact check (options cap, sentence ordering,
  // short-answer) then missed it and options could omit the answer.
  const type: GrammarExerciseType =
    canonicalGrammarExerciseType(raw.type) ?? 'multiple_choice';

  // Team7: dedupe case-insensitively — 'Der' + 'der' both grade correct
  // (comparison is case-insensitive), so they are one option, not two.
  // Review23 R23: the editor text parser already deduped NFD/spacing
  // variants (R15), but this import/sync path keyed on raw lowercase,
  // so 'schön' + NFD 'schön' (and 'im  Park', 'schön.') dealt as
  // separate options that all grade correct. Key on the same
  // normalisation grading uses.
  const answerKey = (v: string) => normalizeGermanGrammarAnswer(v);
  // First occurrence wins: a later 'schön.' variant must not replace
  // the clean stored option text.
  const dedupeByAnswerKey = (values: string[]): string[] => {
    const byKey = new Map<string, string>();
    for (const v of values) {
      const k = answerKey(v);
      if (!byKey.has(k)) byKey.set(k, v);
    }
    return Array.from(byKey.values());
  };
  let options: string[] | undefined = Array.isArray(raw.options)
    ? dedupeByAnswerKey(
        raw.options
          .map((o: any) => capField(o, MAX_GRAMMAR_ANSWER_CHARS))
          .filter(Boolean)
      )
    : undefined;

  if (
    correctAnswer &&
    (type === 'multiple_choice' || type === 'choose_correct_sentence') &&
    options &&
    options.length > 0
  ) {
    if (!options.some((o) => answerKey(o) === answerKey(correctAnswer))) {
      options = [correctAnswer, ...options];
    }
    // Cap AFTER ensuring the correct answer is present (pass2 #8:
    // slice-then-unshift produced 9 options). Review23 R2: a correct
    // answer sitting past the cap in the stored list was sliced off
    // entirely — an unwinnable question. Keep it, drop a distractor.
    if (options.length > MAX_GRAMMAR_OPTIONS) {
      const correctIdx = options.findIndex(
        (o) => answerKey(o) === answerKey(correctAnswer)
      );
      options = options.slice(0, MAX_GRAMMAR_OPTIONS);
      if (correctIdx >= MAX_GRAMMAR_OPTIONS) {
        options[MAX_GRAMMAR_OPTIONS - 1] = correctAnswer;
      }
    }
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
      ? dedupeByAnswerKey(
          [
            correctAnswer,
            ...raw.acceptedAnswers
              .slice(0, 9)
              .map((a: any) => capField(a, MAX_GRAMMAR_ANSWER_CHARS))
          ].filter(Boolean)
        )
      : undefined;

  // Review23 R3: an accepted variant sitting in options is a second
  // correct choice (grading accepts it) — drop it as a distractor,
  // like buildGrammarExerciseOptions already does for game pools.
  if (options && acceptedAnswers && acceptedAnswers.length > 1) {
    const acceptedKeys = new Set(
      acceptedAnswers
        .filter((a) => answerKey(a) !== answerKey(correctAnswer))
        .map((a) => answerKey(a)));
    if (acceptedKeys.size > 0) {
      options = options.filter((o) => !acceptedKeys.has(answerKey(o)));
    }
  }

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

  // R23 R33: duplicate rule/example/exercise ids (synced/AI sets)
  // judged two different entries as one — remint later duplicates,
  // content kept, first id untouched (like set-item save, R23).
  const remintDupIds = <T extends { id: string }>(list: T[], prefix: string): T[] => {
    const seen = new Set<string>();
    return list.map((entry, idx) => {
      const id = typeof entry.id === 'string' ? entry.id.trim() : '';
      if (id && !seen.has(id)) { seen.add(id); return { ...entry, id }; }
      let reminted = `${prefix}_${idx + 1}`;
      let suffix = 2;
      while (seen.has(reminted)) reminted = `${prefix}_${idx + 1}_${suffix++}`;
      seen.add(reminted);
      return { ...entry, id: reminted };
    });
  };
  const rules: GrammarRule[] = remintDupIds(Array.isArray(raw.rules)
    ? raw.rules.map((r: any, idx: number) => normalizeGrammarRule(r, idx)).filter((r): r is GrammarRule => Boolean(r))
    : [], 'rule');
  const examples: GrammarExample[] = remintDupIds(Array.isArray(raw.examples)
    ? raw.examples
        .map((e: any, idx: number) => normalizeGrammarExample(e, idx))
        .filter((e): e is GrammarExample => Boolean(e))
    : [], 'gex');
  const exercises: GrammarExercise[] = remintDupIds(Array.isArray(raw.exercises)
    ? raw.exercises
        .map((ex: any, idx: number) => normalizeGrammarExercise(ex, idx, 'original', normalizeOptions))
        .filter((ex): ex is GrammarExercise => Boolean(ex))
    : [], 'ex');

  // R23 R33: refs kept duplicate/tombstoned ids, script-bearing
  // mimes (svg/html), '[object Object]' names/keys, NaN/negative
  // dimensions, and dropped Arabic-digit dims/order.
  const refNumber = (v: unknown): number | undefined => {
    const n = typeof v === 'number' ? v
      : typeof v === 'string' && v.trim()
        ? Number(v.trim().normalize('NFKC')
            .replace(/[٠-٩۰-۹]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10)))
        : NaN;
    return Number.isFinite(n) && n > 0 ? Math.floor(n) : undefined;
  };
  const SAFE_REF_MIMES = new Set(['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/gif']);
  const seenRefIds = new Set<string>();
  const pageImageRefs: GrammarPageImageRef[] | undefined = Array.isArray(raw.pageImageRefs)
    ? raw.pageImageRefs.flatMap((p: any, idx: number) => {
        if (!p || typeof p !== 'object' || grammarItemTombstoned(p)) return [];
        const id = typeof p.id === 'string' ? p.id.trim()
          : typeof p.id === 'number' && Number.isFinite(p.id) ? String(p.id) : '';
        if (!id || seenRefIds.has(id)) return [];
        seenRefIds.add(id);
        const mime = typeof p.mimeType === 'string'
          ? p.mimeType.split(';')[0].trim().toLowerCase() : '';
        const sizeBytes = refNumber(p.sizeBytes);
        const width = refNumber(p.width);
        const height = refNumber(p.height);
        const localStorageKey = capField(p.localStorageKey, 300);
        const checksum = capField(p.checksum, 300);
        return [{
          id,
          fileName: capField(p.fileName, 300) || `page_${idx + 1}.jpg`,
          mimeType: SAFE_REF_MIMES.has(mime) ? mime : 'image/jpeg',
          ...(sizeBytes !== undefined ? { sizeBytes } : {}),
          ...(width !== undefined ? { width } : {}),
          ...(height !== undefined ? { height } : {}),
          pageOrder: refNumber(p.pageOrder) ?? idx + 1,
          ...(localStorageKey ? { localStorageKey } : {}),
          ...(checksum ? { checksum } : {}),
        }];
      })
    : undefined;

  const originKey = typeof raw.origin === 'string'
    ? raw.origin.normalize('NFKC').trim().toLowerCase().replace(/[\s-]+/g, '_') : '';
  const origin: LernstudioContentOrigin =
    originKey === 'builtin' || originKey === 'مدمج' ? 'builtin'
    : originKey === 'teacher_created' ? 'teacher_created' : defaultOrigin;

  return {
    lessonTitle: firstCapField([raw.lessonTitle, raw.lessonTitleAr, raw.lessonTitleDe, fallbackTitle], 300),
    ...(raw.lessonTitleAr ? { lessonTitleAr: capField(raw.lessonTitleAr, 300) } : {}),
    ...(raw.lessonTitleDe ? { lessonTitleDe: capField(raw.lessonTitleDe, 300) } : {}),
    ...(raw.lessonTitleEn ? { lessonTitleEn: capField(raw.lessonTitleEn, 300) } : {}),
    grammarTopic: firstCapField([raw.grammarTopic, raw.grammarTopicDe, raw.grammarTopicAr, fallbackTopic], 300),
    ...(raw.grammarTopicAr ? { grammarTopicAr: capField(raw.grammarTopicAr, 300) } : {}),
    ...(raw.grammarTopicDe ? { grammarTopicDe: capField(raw.grammarTopicDe, 300) } : {}),
    ...(raw.grammarTopicEn ? { grammarTopicEn: capField(raw.grammarTopicEn, 300) } : {}),
    explanationAr: firstCapField([raw.explanationAr, raw.explanation, raw.explanationDe, raw.explanationEn], 8000),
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

  const allowAnswerless = grammarFlag(normalizeOptions?.allowAnswerless);
  const customExercises: LernstudioExercise[] | undefined = Array.isArray(safeRaw.customExercises)
    ? safeRaw.customExercises.filter(
        (ex: any) => ex && typeof ex === 'object' && ex.question && (ex.correctAnswer || allowAnswerless)
      )
    : undefined;

  // R22: padded id split set identity; a synced B1+ level stayed a
  // playable above-cap set; padded/cased difficulty/kind matched no
  // filter chip. Canonicalise at this choke point (A2 cap, like
  // import/worksheet already do).
  const rawLevel = String(safeRaw.level || '').normalize('NFKC')
    .replace(/[٠-٩۰-۹]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10))
    .trim().toUpperCase().replace(/[\s-]+/g, '');
  const levelMatch = rawLevel.match(/([ABC])([12])(?:\.[12])?/);
  const cleanDifficulty = String(safeRaw.difficulty || '').trim().toLowerCase();
  const cleanKind = cleanSetKind(safeRaw);
  const candidate: LernstudioSet = {
    ...safeRaw,
    id: String(safeRaw.id || '').trim() || `set_${Date.now()}`,
    title,
    level: levelMatch && levelMatch[1] === 'A' && levelMatch[2] === '1' ? 'A1' : levelMatch ? 'A2' : 'A1',
    topic,
    difficulty:
      cleanDifficulty === 'easy' || cleanDifficulty === 'hard' ? cleanDifficulty : 'medium',
    ...(cleanKind ? { setKind: cleanKind as LernstudioSetKind } : {}),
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
  const allowAnswerless = grammarFlag(normalizeOptions?.allowAnswerless);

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
      const isGrammarOrMc =
        isValidGrammarExerciseType(ex.type) ||
        String(ex.type || '').trim().toLowerCase() === 'sentence_builder';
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
    // Review23 R2: avoid the SOLUTION order, not the stored order —
    // stored tokens are often already scrambled (sanitizer/AI import),
    // so avoiding only the stored order landed on the solved sentence
    // (a 2-token exercise was solved 200/200 seeds). Fall back to the
    // stored order when the answer cannot be split into these tokens.
    // R3: compare normalized joins, not raw tokens — punctuation-less
    // or multi-word tokens defeated the exact compare (solved display).
    const solutionKey = orderingKey(
      String(exercise.correctAnswer || '').trim().split(/\s+/).filter(Boolean));
    const alreadySolved = solutionKey !== ''
      ? orderingKey(shuffled) === solutionKey
      : orderingKey(shuffled) === orderingKey(exercise.tokens);
    if (alreadySolved) {
      const swapIdx = shuffled.findIndex(
        (tok) => orderingKey([tok]) !== orderingKey([shuffled[0]])
      );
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
  // R18: junk arrays crashed; NFD used token never matched its NFC
  // bank piece, so a spent piece stayed pickable.
  if (!Array.isArray(bankTokens) || !Array.isArray(usedTokens)) return true;
  const token = bankTokens[bankIndex];
  if (token === undefined) return true;
  const key = (t: unknown) => String(t ?? '').normalize('NFC');
  const rankAmongSame = bankTokens
    .slice(0, bankIndex + 1)
    .filter((tok) => key(tok) === key(token)).length;
  const usedCount = usedTokens.filter((tok) => key(tok) === key(token)).length;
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
  // R23 R32: fullwidth Latin (Ｈｕｎｄ from some keyboards), ZWSP
  // copy-paste twins and Arabic-Indic digits graded wrong against
  // their ASCII twin. NFKC folds fullwidth; strip zero-width marks.
  let s = String(value || '')
    .normalize('NFKC')
    .replace(/[\u200b-\u200f\u2060\ufeff]/g, '')
    .replace(/[٠-٩۰-۹]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10))
    .normalize('NFC')
    .replace(/[\u2018\u2019\u201A\u201B]/g, "'")
    .replace(/[\u201C\u201D\u201E\u201F]/g, '"')
    .replace(/\u00A0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (!grammarExplicitFalse(options?.ignoreTrailingPunctuation)) {
    // R23 R32: Arabic trailing punctuation (؟ ، ؛) kept the answer wrong.
    s = s.replace(/[.!?;:,؟،؛]+$/g, '').trim();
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
  if (!expected || typeof expected !== 'object') return false;
  const normStudent = normalizeGermanGrammarAnswer(studentAnswer, {
    ignoreTrailingPunctuation: expected.ignoreTrailingPunctuation
  });
  if (!normStudent) return false;

  // R18: a string acceptedAnswers spread into single chars — any
  // one-letter answer graded correct.
  const candidates = [expected.correctAnswer, ...(Array.isArray(expected.acceptedAnswers) ? expected.acceptedAnswers : [])].filter(Boolean);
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
  if (!obj || typeof obj !== 'object') return '';
  // R23 R25: junk object fields printed '[object Object]'; full
  // language names ('german') fell into the Arabic branch.
  const rawLang = (typeof language === 'string' ? language : 'ar').trim().toLowerCase();
  const lang = rawLang === 'german' || rawLang === 'deutsch' ? 'de'
    : rawLang === 'english' ? 'en'
    : rawLang === 'arabic' || rawLang === 'العربية' ? 'ar'
    : rawLang.split(/[-_]/)[0];
  const pick = (keys: string[]): string => {
    for (const k of keys) {
      const v = obj[k];
      if (typeof v === 'string' && v.trim()) return v.trim();
      if (typeof v === 'number' && Number.isFinite(v)) return String(v);
    }
    return '';
  };
  if (lang === 'de') return pick([`${baseKey}De`, baseKey, `${baseKey}En`, `${baseKey}Ar`]);
  if (lang === 'en') return pick([`${baseKey}En`, baseKey, `${baseKey}De`, `${baseKey}Ar`]);
  return pick([`${baseKey}Ar`, baseKey, `${baseKey}De`, `${baseKey}En`]);
}

/**
 * Ensures any accidental base64 blobs on grammar set media/items are stripped before sync
 * while preserving lightweight `pageImageRefs` metadata and all rules/examples/exercises.
 */
export function stripHeavyGrammarMediaForSync<T extends Record<string, any>>(setObj: T): T {
  if (!setObj || typeof setObj !== 'object') return setObj;
  const copy: any = { ...setObj };
  // R18: top-level media and ' DATA:' blobs survived the sync strip.
  // R23 R25: the same blobs nested in customExercises / grammar
  // exercises+examples and under data/thumbnail keys in page refs
  // survived and bloated every sync payload.
  // R23 R31: imageData/audioData (the page-image store's own field
  // names) were missing — those blobs survived every sync strip.
  const MEDIA_KEYS = [
    'imageUrl', 'imageDataUrl', 'imageData', 'audioUrl', 'audioDataUrl',
    'audioData', 'videoData', 'videoDataUrl', 'image',
    'thumbnailDataUrl', 'thumbnail', 'base64Data', 'dataUrl',
  ];
  const stripRecord = (rec: any): any => {
    if (!rec || typeof rec !== 'object') return rec;
    const out = { ...rec };
    for (const mediaKey of MEDIA_KEYS) {
      const val = out[mediaKey];
      if (typeof val === 'string' && (val.trim().toLowerCase().startsWith('data:') || val.length > 500)) {
        delete out[mediaKey];
      }
    }
    // A bare `data` field holding a data: blob is media, not metadata.
    if (typeof out.data === 'string' && out.data.trim().toLowerCase().startsWith('data:')) {
      delete out.data;
    }
    return out;
  };
  const stripList = (list: any): any =>
    Array.isArray(list) ? list.map(stripRecord) : list;
  const strippedTop = stripRecord(copy);
  for (const k of Object.keys(copy)) if (!(k in strippedTop)) delete copy[k];
  Object.assign(copy, strippedTop);
  if (Array.isArray(copy.items)) copy.items = stripList(copy.items);
  if (Array.isArray(copy.customExercises)) copy.customExercises = stripList(copy.customExercises);
  if (copy.grammarContent && typeof copy.grammarContent === 'object') {
    const gcCopy = stripRecord({ ...copy.grammarContent });
    if (Array.isArray(gcCopy.exercises)) gcCopy.exercises = stripList(gcCopy.exercises);
    if (Array.isArray(gcCopy.examples)) gcCopy.examples = stripList(gcCopy.examples);
    if (Array.isArray(gcCopy.rules)) gcCopy.rules = stripList(gcCopy.rules);
    if (Array.isArray(gcCopy.pageImageRefs)) {
      gcCopy.pageImageRefs = gcCopy.pageImageRefs.map((ref: any) => {
        if (!ref || typeof ref !== 'object') return ref;
        const rest = stripRecord(ref);
        delete rest.base64Data;
        delete rest.dataUrl;
        return rest;
      });
    }
    delete gcCopy.rawImages;
    delete gcCopy.uploadedImagesBase64;
    copy.grammarContent = gcCopy;
  }
  return copy;
}
