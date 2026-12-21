/**
 * German pronunciation dictation practice for students (2026-12-21).
 *
 * Two exercise modes share this pure logic:
 *  - "speak": the student says the German word/sentence and the
 *    browser's Web Speech recognition (de-DE) checks it.
 *  - "type": the student hears the word (device TTS, see
 *    audioSpeechUtils) and types what they heard.
 *
 * Honest platform limits (surfaced in the UI, never hidden):
 *  - SpeechRecognition exists in Chrome/Edge on desktop + Android
 *    Chrome. It does NOT exist in the Android WebView (the APK),
 *    Firefox, or iOS Safari — those get the type mode only.
 *  - Chrome sends the audio to the browser vendor's speech service
 *    for recognition (needs internet); this app never records,
 *    stores, or uploads the audio itself. Only the returned text
 *    is compared, in memory, and discarded.
 *  - No paid service, no score is persisted anywhere.
 */

export interface DictationItem {
  id: string;
  /** German word or short sentence (A2 max, from the student's set). */
  german: string;
  meaning?: string;
  kind: 'word' | 'sentence';
}

export interface DictationSourceItem {
  id?: string;
  german?: string;
  article?: string;
  wordType?: string;
  arabic?: string;
  english?: string;
  exampleSentenceGerman?: string;
  example?: string;
}

const GERMAN_ARTICLES = ['der', 'die', 'das'] as const;

/**
 * Normalize German text for comparison: case, punctuation, ß→ss and
 * umlauts→digraphs (ä→ae …) so a typed "schoen" and a recognized
 * "schön" compare equal, while "schon" stays a (close) miss.
 */
const GERMAN_NUMBER_BY_DIGIT: Record<string, string> = {
  '0': 'null', '1': 'eins', '2': 'zwei', '3': 'drei', '4': 'vier',
  '5': 'fuenf', '6': 'sechs', '7': 'sieben', '8': 'acht', '9': 'neun',
  '10': 'zehn', '11': 'elf', '12': 'zwoelf', '13': 'dreizehn',
  '14': 'vierzehn', '15': 'fuenfzehn', '16': 'sechzehn',
  '17': 'siebzehn', '18': 'achtzehn', '19': 'neunzehn', '20': 'zwanzig'
};

const GERMAN_TENS: Record<number, string> = {
  20: 'zwanzig', 30: 'dreissig', 40: 'vierzig', 50: 'fuenfzig',
  60: 'sechzig', 70: 'siebzig', 80: 'achtzig', 90: 'neunzig'
};

/**
 * Review23 R23: R22 folded digits only to 20, but A2 numbers run to
 * 1000+ and de-DE recognizers return digits for all of them
 * ('21' for einundzwanzig scored retry/0). Compose the folded
 * German word for any integer up to 999999 (einundzwanzig,
 * hunderteinundzwanzig, zweitausendsechsundzwanzig); the canonical
 * hundred/thousand prefix is bare (hundert, not einhundert) and
 * normalizeGermanForDictation folds the ein- variant to match.
 */
function germanNumberWordFolded(n: number): string | null {
  if (!Number.isInteger(n) || n < 0 || n > 999999) return null;
  if (n <= 20) return GERMAN_NUMBER_BY_DIGIT[String(n)];
  if (n < 100) {
    const tens = GERMAN_TENS[Math.floor(n / 10) * 10];
    const ones = n % 10;
    if (ones === 0) return tens;
    const onesWord = ones === 1 ? 'ein' : GERMAN_NUMBER_BY_DIGIT[String(ones)];
    return `${onesWord}und${tens}`;
  }
  if (n < 1000) {
    const hundreds = Math.floor(n / 100);
    const head = hundreds === 1 ? 'hundert' : `${GERMAN_NUMBER_BY_DIGIT[String(hundreds)]}hundert`;
    const rest = n % 100;
    return rest === 0 ? head : `${head}${germanNumberWordFolded(rest)}`;
  }
  const thousands = Math.floor(n / 1000);
  const head = thousands === 1
    ? 'tausend'
    : `${germanNumberWordFolded(thousands)!.replace(/eins$/, 'ein')}tausend`;
  const rest = n % 1000;
  return rest === 0 ? head : `${head}${germanNumberWordFolded(rest)}`;
}

function foldNumberToken(token: string): string {
  if (/^\d+$/.test(token)) {
    return germanNumberWordFolded(Number(token)) || token;
  }
  // einhundert/eintausend(…) canonicalise to the bare-prefix form
  // the digit fold produces, so both spellings score exact.
  if (/^ein(hundert|tausend)/.test(token)) return token.slice(3);
  return token;
}

export function normalizeGermanForDictation(text: string): string {
  // Review23 R22: de-DE recognizers return digits for spoken numbers
  // ('2' for zwei) — that scored retry/0 against the number word.
  // Fold standalone digit tokens to the (umlaut-folded) German word.
  const folded = String(text ?? '')
    // R23 R34: fullwidth heard text ('Ｈｕｎｄ'/'２１') and ZWSP inside
    // a word scored retry; canonicalise before folding.
    .normalize('NFKC')
    .replace(/[\u200b-\u200f\ufeff]/g, '')
    // R23 R28: Arabic-Indic digits vanished entirely ('٢١' -> ''),
    // and a decimal comma split '3,5' into 'drei fuenf'.
    .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x660))
    .replace(/[\u06f0-\u06f9]/g, (d) => String(d.charCodeAt(0) - 0x6f0))
    .replace(/(\d)[.,](\d)/g, '$1 komma $2')
    .normalize('NFC') // R23 R20: NFD scho\u0308n must fold like NFC schön
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9\s-]/g, ' ')
    .replace(/-/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!folded) return folded;
  return folded
    .split(' ')
    .map(foldNumberToken)
    .join(' ');
}

function splitLeadingArticle(normalized: string): { article: string | null; rest: string } {
  const [first, ...rest] = normalized.split(' ');
  if (rest.length > 0 && (GERMAN_ARTICLES as readonly string[]).includes(first)) {
    return { article: first, rest: rest.join(' ') };
  }
  return { article: null, rest: normalized };
}

/** Classic Levenshtein distance (inputs are short A2 words/sentences). */
export function levenshtein(a: string, b: string): number {
  a = typeof a === 'string' ? a : String(a ?? '');
  b = typeof b === 'string' ? b : String(b ?? '');
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i += 1) {
    const cur = [i];
    for (let j = 1; j <= b.length; j += 1) {
      cur[j] = Math.min(
        prev[j] + 1,
        cur[j - 1] + 1,
        prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
    prev = cur;
  }
  return prev[b.length];
}

export type DictationVerdict = 'exact' | 'close' | 'retry';

export interface DictationResult {
  verdict: DictationVerdict;
  /** 0..1 similarity of the normalized texts. */
  score: number;
  /** Expected had der/die/das, the student said the noun alone. */
  articleMissing: boolean;
  /** Student said a different article than the expected one. */
  articleWrong: boolean;
  normalizedExpected: string;
  normalizedHeard: string;
}

/**
 * Judge one attempt. Exact normalized match (or the noun alone when
 * the expected carries its article — recognizers often drop it, and
 * the noun is the pronunciation being trained) is 'exact'; a wrong
 * article with the right noun is 'close', never exact, because the
 * article is part of the word at A2. Everything else is scored by
 * edit similarity: >= 0.8 is 'close' (one letter off a short word
 * included), below that 'retry'.
 */
export function judgeDictationAttempt(expected: string, heard: string): DictationResult {
  const normalizedExpected = normalizeGermanForDictation(expected);
  const normalizedHeard = normalizeGermanForDictation(heard);
  const base = {
    articleMissing: false,
    articleWrong: false,
    normalizedExpected,
    normalizedHeard,
  };
  if (!normalizedExpected || !normalizedHeard) {
    return { ...base, verdict: 'retry', score: 0 };
  }
  if (normalizedExpected === normalizedHeard) {
    return { ...base, verdict: 'exact', score: 1 };
  }
  const exp = splitLeadingArticle(normalizedExpected);
  const got = splitLeadingArticle(normalizedHeard);
  if (exp.article && !got.article && exp.rest === normalizedHeard) {
    return { ...base, verdict: 'exact', score: 1, articleMissing: true };
  }
  if (exp.article && got.article && exp.article !== got.article && exp.rest === got.rest) {
    return { ...base, verdict: 'close', score: 0.85, articleWrong: true };
  }
  // Target is the bare noun and the student added AN article: the
  // noun is right but the article cannot be verified from a bare
  // target — 'die Hund' scored a perfect exact (R22). Close, with
  // articleWrong set so the UI can show the full form; decks now
  // carry the stored article so the right article can score exact.
  if (!exp.article && got.article && exp.rest === got.rest) {
    return { ...base, verdict: 'close', score: 0.85, articleWrong: true };
  }
  // Sentence with a word dropped/added but every heard word right:
  // close, so the student compares instead of starting over.
  const expTokens = normalizedExpected.split(' ');
  const gotTokens = normalizedHeard.split(' ');
  if (expTokens.length > 2 || gotTokens.length > 2) {
    const pool = [...expTokens];
    let matched = 0;
    for (const token of gotTokens) {
      const at = pool.indexOf(token);
      if (at >= 0) {
        pool.splice(at, 1);
        matched += 1;
      }
    }
    const coverage = matched / Math.max(expTokens.length, gotTokens.length);
    if (matched === gotTokens.length && coverage >= 0.6) {
      // R23 R14: every word present but scrambled scored a perfect
      // 1.0 'close' — word order is the sentence. Only an in-order
      // subsequence (words dropped, none moved) earns the close
      // score; scrambled falls through to edit similarity.
      let cursor = 0;
      let inOrder = true;
      for (const token of gotTokens) {
        const at = expTokens.indexOf(token, cursor);
        if (at < 0) { inOrder = false; break; }
        cursor = at + 1;
      }
      if (inOrder) {
        return { ...base, verdict: 'close', score: Math.max(0.8, coverage) };
      }
    }
  }
  const distance = levenshtein(normalizedExpected, normalizedHeard);
  const score = 1 - distance / Math.max(normalizedExpected.length, normalizedHeard.length);
  const oneLetterOffShortWord =
    distance === 1 && Math.max(normalizedExpected.length, normalizedHeard.length) <= 5;
  return {
    ...base,
    verdict: score >= 0.8 || oneLetterOffShortWord ? 'close' : 'retry',
    score: Math.max(0, Math.min(1, score)),
  };
}

/**
 * Pick the recognition alternative that best matches the target —
 * recognizers return up to N guesses and the right word is often
 * not the first for a learner's pronunciation.
 */
export function bestDictationAlternative(
  expected: string,
  alternatives: readonly string[],
): { heard: string; result: DictationResult } {
  let best: { heard: string; result: DictationResult } | null = null;
  // R23 R7: a non-array alternatives payload threw into the player.
  const altList = Array.isArray(alternatives) ? alternatives
    : typeof alternatives === 'string' || typeof alternatives === 'number'
      ? [alternatives] : [];
  for (const alt of altList) {
    const heard = String(alt ?? '').trim();
    if (!heard) continue;
    const result = judgeDictationAttempt(expected, heard);
    if (!best || result.score > best.result.score) best = { heard, result };
    if (result.verdict === 'exact') break;
  }
  return best ?? { heard: '', result: judgeDictationAttempt(expected, '') };
}

/**
 * Build the practice deck from set/homework items: every German word
 * once (deduped on the normalized form), plus its example sentence
 * as a separate sentence item when present. Lesson order is
 * preserved (words first, then their example sentences) — the deck
 * is not shuffled behind the student's back.
 */
export function buildDictationDeck(
  items: readonly DictationSourceItem[],
  options?: { includeExamples?: boolean; maxItems?: number },
): DictationItem[] {
  // R23 R28: includeExamples:'false' (truthy) still dealt examples,
  // and a string/Arabic-digit cap fell back to 60.
  const flagOr = (v: unknown, fallback: boolean): boolean =>
    v === true || v === 1 ||
    (typeof v === 'string' && ['true', 'yes'].includes(v.trim().toLowerCase()))
      ? true
      : v === false || v === 0 ||
        (typeof v === 'string' && ['false', 'no'].includes(v.trim().toLowerCase()))
        ? false : fallback;
  const includeExamples = flagOr(options?.includeExamples, true);
  const rawCap: unknown = options?.maxItems;
  const capNum = typeof rawCap === 'string'
    ? Number(rawCap.trim()
        .replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x660)))
    : rawCap;
  // Review23 R4: NaN cap made `deck.length >= maxItems` always false
  // (unbounded deck); duplicate item ids dealt duplicate deck ids.
  const maxItems = Number.isFinite(capNum)
    ? Math.max(0, Math.floor(capNum as number))
    : 60;
  const seen = new Set<string>();
  const seenIds = new Set<string>();
  const deck: DictationItem[] = [];
  const push = (german: unknown, meaning: unknown, kind: DictationItem['kind'], id: string) => {
    const clean = typeof german === 'string' ? german.trim() : '';
    const key = `${kind}:${normalizeGermanForDictation(clean)}`;
    if (!clean || seen.has(key) || deck.length >= maxItems) return;
    seen.add(key);
    let uniqueId = id;
    let suffix = 2;
    while (seenIds.has(uniqueId)) uniqueId = `${id}-${suffix++}`;
    seenIds.add(uniqueId);
    deck.push({ id: uniqueId, german: clean, meaning: typeof meaning === 'string' ? meaning.trim() || undefined : undefined, kind });
  };
  // Words first, example sentences fill the remaining cap — a big
  // set must never lose its tail words to example sentences.
  // R23 R7: null/junk rows in a synced set threw on item.german and
  // killed the whole deck; skip them, keep the good words.
  // R23 R31: tombstoned items (archived/deleted variants/stamps)
  // were still drilled in dictation.
  const tombstoned = (item: unknown): boolean => {
    if (!item || typeof item !== 'object') return false;
    const r = item as Record<string, unknown>;
    const flag = (v: unknown) => v === true || v === 1
      || (typeof v === 'string'
        && ['true', 'yes', 'on', '1', 'نعم', 'أيوه', 'ايوه', 'محذوف', 'مؤرشف']
          .includes(v.normalize('NFKC').trim().toLowerCase()));
    const stamp = (v: unknown) => (typeof v === 'number' && v > 0)
      || (typeof v === 'string' && v.trim() !== ''
        && !['false', 'no', 'off', '0', 'null', 'undefined', 'لا']
          .includes(v.normalize('NFKC').trim().toLowerCase()));
    const status = typeof r.status === 'string'
      ? r.status.normalize('NFKC').trim().toLowerCase().replace(/[\s-]+/g, '_') : '';
    return flag(r.archived) || flag(r.isArchived) || flag(r.deleted)
      || flag(r.isDeleted) || stamp(r.archivedAt) || stamp(r.deletedAt)
      || ['archived', 'is_archived', 'deleted', 'is_deleted', 'محذوف', 'مؤرشف']
        .includes(status);
  };
  const safeItems = (Array.isArray(items) ? items : [])
    .filter((item) => item && typeof item === 'object' && !tombstoned(item));
  const itemId = (item: DictationSourceItem, idx: number) =>
    typeof item.id === 'string' && item.id.trim() ? item.id.trim()
    : typeof item.id === 'number' ? String(item.id) : `item-${idx}`;
  const firstText = (...values: unknown[]): string | undefined => {
    for (const v of values) {
      if (typeof v === 'string' && v.trim()) return v;
    }
    return undefined;
  };
  safeItems.forEach((item, idx) => {
    // R22: a bare noun with a stored article field drilled without
    // its article, so any article the student added scored exact.
    // Carry 'der Hund' as the target (article is part of the word);
    // verbs/phrases/already-articled words stay untouched.
    const german = typeof item.german === 'string' ? item.german.trim() : '';
    const article = typeof item.article === 'string'
      ? item.article.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '')
          .trim().toLowerCase()
      : '';
    const wordType = typeof item.wordType === 'string'
      ? item.wordType.trim().toLowerCase().replace(/[\s-]+/g, '_')
      : '';
    const withArticle =
      german &&
      !/\s/.test(german) &&
      !['verb', 'verbs', 'verben', 'verb_group'].includes(wordType) &&
      (article === 'der' || article === 'die' || article === 'das')
        ? `${article} ${german}`
        : item.german;
    // R23 R28: a junk-object arabic blocked the english meaning.
    push(withArticle, firstText(item.arabic, item.english), 'word', itemId(item, idx));
  });
  if (includeExamples) {
    safeItems.forEach((item, idx) => {
      push(
        firstText(item.exampleSentenceGerman, item.example),
        undefined,
        'sentence',
        `${itemId(item, idx)}-example`,
      );
    });
  }
  return deck;
}

export type DictationSpeakUnavailableReason =
  | 'native-webview'
  | 'insecure-context'
  | 'unsupported-browser'
  | null;

export interface DictationSupport {
  speakAvailable: boolean;
  reason: DictationSpeakUnavailableReason;
}

/**
 * Decide whether speak mode can run here. The Android APK WebView
 * has no SpeechRecognition even though Android Chrome does — say so
 * plainly instead of showing a mic button that always fails.
 */
export function decideDictationSupport(input: {
  hasRecognitionCtor: boolean;
  isNativePlatform: boolean;
  isSecureContext: boolean;
}): DictationSupport {
  // R23 R28: 'false'-string flags are truthy and disabled speak mode
  // on a capable browser; a null input crashed.
  const flag = (v: unknown): boolean =>
    v === true || v === 1 ||
    (typeof v === 'string' && ['true', 'yes'].includes(v.trim().toLowerCase()));
  const safe = input && typeof input === 'object' ? input : ({} as any);
  if (flag(safe.isNativePlatform)) return { speakAvailable: false, reason: 'native-webview' };
  if (!flag(safe.isSecureContext)) return { speakAvailable: false, reason: 'insecure-context' };
  if (!flag(safe.hasRecognitionCtor)) return { speakAvailable: false, reason: 'unsupported-browser' };
  return { speakAvailable: true, reason: null };
}

export type DictationRecognitionErrorKind =
  | 'permission'
  | 'no-speech'
  | 'no-microphone'
  | 'network'
  | 'language'
  | 'aborted'
  | 'unknown';

/** Map a SpeechRecognition error code to a student-facing kind. */
export function classifyRecognitionError(code: string): DictationRecognitionErrorKind {
  switch (String(code || '').trim().toLowerCase().replace(/[\s_]+/g, '-')) { // R23 R20/R28
    case 'not-allowed':
    case 'service-not-allowed':
      return 'permission';
    case 'no-speech':
      return 'no-speech';
    case 'audio-capture':
      return 'no-microphone';
    case 'network':
      return 'network';
    case 'language-not-supported':
      return 'language';
    case 'aborted':
      return 'aborted';
    default:
      return 'unknown';
  }
}

/** Minimal structural type for the (still prefixed) Web Speech API. */
export interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  continuous: boolean;
  onresult: ((event: {
    results: ArrayLike<ArrayLike<{ transcript: string }>>;
  }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

export function getSpeechRecognitionCtor(
  win: unknown,
): (new () => SpeechRecognitionLike) | null {
  const w = win as Record<string, unknown> | null | undefined;
  const ctor = w?.SpeechRecognition || w?.webkitSpeechRecognition;
  return typeof ctor === 'function'
    ? (ctor as new () => SpeechRecognitionLike)
    : null;
}
