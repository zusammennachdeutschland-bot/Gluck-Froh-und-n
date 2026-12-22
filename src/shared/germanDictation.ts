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

// Applies [pattern, replacement] pairs in order — the loop form of a long
// .replace() chain (giant chains overflow tsc's stack; see TSC-FIX D).
const applyReplacements = (
  value: string,
  replacements: ReadonlyArray<readonly [RegExp, string | ((substring: string, ...args: any[]) => string)]>,
): string => {
  let result = value;
  for (const [pattern, replacement] of replacements) {
    result = typeof replacement === 'string'
      ? result.replace(pattern, replacement)
      : result.replace(pattern, replacement);
  }
  return result;
};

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
    // R23 R41: soft hyphen / word joiner (PDF copy) split the word.
    .replace(/[\u200b-\u200f\u2060\ufeff\u00ad]/g, '')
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
    // R23 R42: 'der Hund' and bare 'Hund' (same set, article on one
    // row only) were dealt as two dictation words.
    // R23 R44: 'der Hund (Pl. Hunde)' / 'Hund, der' twins of bare
    // 'Hund' were dealt again — plural note and dictionary article
    // are not part of the drilled word.
    // R23 R45: 'der Hund, -e' / 'Hund / Hunde' twins of bare 'Hund'
    // were dealt again — plural ending/slash plural are not drilled.
    // R23 R46: 'der Hund (die Hunde)' / 'die Katze (-n)' /
    // 'Hund, -e, der' / 'Hund / der Hund' twins dealt again.
    const normalizedKey = normalizeGermanForDictation(
      kind === 'word'
        ? applyReplacements(clean, [
          // R49: dash/slash principal parts ('aufstehen – stand
          // auf – aufgestanden' / 'gehen/ ging/ gegangen') and
          // bare plural ('Haus, Häuser') twins dealt again.
          // R50: separable pipe ('auf|stehen') and grammar-note
          // paren ('Haus (Plural: Häuser)' / 'schön (Komparativ:
          // schöner)' / 'lesen (er liest)') twins dealt again.
          [/[|·•‧]/g, ''],
          // R51: 'auf·stehen'/'auf•stehen'
          [/^(auf|an|ab|aus|ein|mit|vor|nach|weg|hin|her|los|fest|teil|fern)[-/]/i, '$1'],
          // R52: 'auf-stehen'/'auf/stehen' twins
          // R53: spaced separable ('auf stehen'), gender abbrev
          // ('Hund m.'/'Katze f.') and sich-flipped ('freuen
          // sich') twins dealt again.
          [/^(auf|an|ab|aus|ein|mit|vor|nach|weg|hin|her|los|fest|teil|fern)\s+(?=\S+$)/i, '$1'],
          [/(?:\s*\[[mfn]\]|\s+[mfn]\.?)$/i, ''],
          // R54: 'Hund [m]'/'Katze f'/'Kind n'
          [/\s+(?:masc|fem|neut|mask|maskulin|feminin|neutral)\.?$/i, ''],
          // R55: 'Hund masc.'/'Katze fem.'
          [/^((?:sich\s+)?\S+):\s+.+$/i, '$1'],
          // R55: 'gehen: ging, gegangen'
          [/^sich\s+(?:die|das|den)\s+\S+\s+(?=\S+$)/i, 'sich '],
          // R55: 'sich die Hände waschen'
          [/^(?:die|das|den)\s+(?:hände|gesicht|haare|zähne|schuhe|jacke|nägel)\s+(?=\S+$)/i, ''],
          // R56: 'die Zähne putzen' twin
          [/^(?:sich\s+zeit|platz|abschied)\s+(?=nehmen$)/i, ''],
          // R56: 'Platz nehmen' twin
          [/^(?:einen ausflug|eine reise|das bett|den tisch|sport|hausaufgaben|einkäufe|eine pause|sich sorgen|sich gedanken|sich fertig|sich bereit|fotos|musik|lärm|fehler|urlaub|pause|sich auf den weg)\s+(?=machen$)/i, ''],
          // R57: Sport machen twin
          [/^(?:rad|auto|mit dem bus|mit dem zug|mit dem fahrrad|in den urlaub|nach berlin)\s+(?=fahren$)/i, ''],
          // R57: Rad fahren twin
          [/^(?:zu fuß|fuß|spazieren|einkaufen|schwimmen|in die schule|nach hause|ins bett|zur schule|zum arzt|ins kino|zu bett|bett)\s+(?=gehen$)/i, ''],
          // R57: spazieren gehen twin
          [/^(?:nach hause|zu hause)\s+(?=kommen$)/i, ''],
          // R61: nach Hause kommen twin
          [/^(?:ein foto)\s+(?=machen$)/i, ''],
          // R61: ein Foto machen twin
          [/^(?:sport)\s+(?=treiben$)/i, ''],
          // R61: Sport treiben twin
          [/^(?:zu hause)\s+(?=bleiben$)/i, ''],
          // R61: zu Hause bleiben twin
          [/^(?:im bett)\s+(?=liegen$)/i, ''],
          // R61: im Bett liegen twin
          [/^(?:am tisch)\s+(?=sitzen$)/i, ''],
          // R61: am Tisch sitzen twin
          [/^(?:im park)\s+(?=laufen$)/i, ''],
          // R62: im park laufen twin
          [/^(?:am wochenende)\s+(?=arbeiten$)/i, ''],
          // R62: am wochenende arbeiten twin
          [/^(?:mit freunden)\s+(?=spielen$)/i, ''],
          // R62: mit freunden spielen twin
          [/^(?:im garten)\s+(?=arbeiten$)/i, ''],
          // R62: im garten arbeiten twin
          [/^(?:in der küche)\s+(?=kochen$)/i, ''],
          // R62: in der küche kochen twin
          [/^(?:auf dem sofa)\s+(?=sitzen$)/i, ''],
          // R62: auf dem sofa sitzen twin
          [/^(?:im meer)\s+(?=schwimmen$)/i, ''],
          // R63: im meer schwimmen twin
          [/^(?:im bett)\s+(?=schlafen$)/i, ''],
          // R63: im bett schlafen twin
          [/^(?:in der schule)\s+(?=lernen$)/i, ''],
          // R63: in der schule lernen twin
          [/^(?:im supermarkt)\s+(?=einkaufen$)/i, ''],
          // R63: im supermarkt einkaufen twin
          [/^(?:am strand)\s+(?=spielen$)/i, ''],
          // R63: am strand spielen twin
          [/^(?:in der stadt)\s+(?=wohnen$)/i, ''],
          // R63: in der stadt wohnen twin
          [/^(?:auf dem markt)\s+(?=kaufen$)/i, ''],
          // R64: auf dem markt kaufen twin
          [/^(?:im büro)\s+(?=arbeiten$)/i, ''],
          // R64: im büro arbeiten twin
          [/^(?:an der tafel)\s+(?=schreiben$)/i, ''],
          // R64: an der tafel schreiben twin
          [/^(?:im kino)\s+(?=sehen$)/i, ''],
          // R64: im kino sehen twin
          [/^(?:im café)\s+(?=trinken$)/i, ''],
          // R64: im café trinken twin
          [/^(?:in der bibliothek)\s+(?=lesen$)/i, ''],
          // R64: in der bibliothek lesen twin
          [/^(?:im garten)\s+(?=spielen$)/i, ''],
          // R65: im garten spielen twin
          [/^(?:zu hause)\s+(?=essen$)/i, ''],
          // R65: zu hause essen twin
          [/^(?:auf dem stuhl)\s+(?=sitzen$)/i, ''],
          // R65: auf dem stuhl sitzen twin
          [/^(?:im auto)\s+(?=fahren$)/i, ''],
          // R65: im auto fahren twin
          [/^(?:im klassenzimmer)\s+(?=lernen$)/i, ''],
          // R66: im klassenzimmer lernen twin
          [/^(?:auf dem spielplatz)\s+(?=spielen$)/i, ''],
          // R66: auf dem spielplatz spielen twin
          [/^(?:in der mensa)\s+(?=essen$)/i, ''],
          // R66: in der mensa essen twin
          [/^(?:im schwimmbad)\s+(?=schwimmen$)/i, ''],
          // R66: im schwimmbad schwimmen twin
          [/^(?:am computer)\s+(?=arbeiten$)/i, ''],
          // R66: am computer arbeiten twin
          [/^(?:am handy)\s+(?=spielen$)/i, ''],
          // R67: am handy spielen twin
          [/^(?:im zug)\s+(?=fahren$)/i, ''],
          // R67: im zug fahren twin
          [/^(?:im krankenhaus)\s+(?=arbeiten$)/i, ''],
          // R67: im krankenhaus arbeiten twin
          [/^(?:auf dem balkon)\s+(?=sitzen$)/i, ''],
          // R67: auf dem balkon sitzen twin
          [/^(?:am see)\s+(?=schwimmen$)/i, ''],
          // R67: am see schwimmen twin
          [/^(?:in der schule)\s+(?=arbeiten$)/i, ''],
          // R68: in der schule arbeiten twin
          [/^(?:im restaurant)\s+(?=essen$)/i, ''],
          // R68: im restaurant essen twin
          [/^(?:auf dem land)\s+(?=wohnen$)/i, ''],
          // R68: auf dem land wohnen twin
          [/^(?:am meer)\s+(?=sitzen$)/i, ''],
          // R68: am meer sitzen twin
          [/^(?:im wald)\s+(?=laufen$)/i, ''],
          // R68: im wald laufen twin
          [/^(?:an der ampel)\s+(?=stehen$)/i, ''],
          // R68: an der ampel stehen twin
          [/^(?:am bahnhof)\s+(?=warten$)/i, ''],
          // R68: am bahnhof warten twin
          [/^(?:im see)\s+(?=schwimmen$)/i, ''],
          // R69: im see schwimmen twin
          [/^(?:auf der party)\s+(?=tanzen$)/i, ''],
          // R69: auf der party tanzen twin
          [/^(?:im chor)\s+(?=singen$)/i, ''],
          // R69: im chor singen twin
          [/^(?:im bett)\s+(?=lesen$)/i, ''],
          // R69: im bett lesen twin
          [/^(?:am schreibtisch)\s+(?=schreiben$)/i, ''],
          // R69: am schreibtisch schreiben twin
          [/^(?:mit dem lehrer)\s+(?=sprechen$)/i, ''],
          // R70: mit dem lehrer sprechen twin
          [/^(?:im supermarkt)\s+(?=kaufen$)/i, ''],
          // R70: im supermarkt kaufen twin
          [/^(?:in der nacht)\s+(?=schlafen$)/i, ''],
          // R70: in der nacht schlafen twin
          [/^(?:den lehrer)\s+(?=fragen$)/i, ''],
          // R70: den lehrer fragen twin
          [/^(?:den schlüssel)\s+(?=suchen$)/i, ''],
          // R70: den schlüssel suchen twin
          [/^(?:mit der lehrerin)\s+(?=sprechen$)/i, ''],
          // R71: mit der lehrerin sprechen twin
          [/^(?:im geschäft)\s+(?=kaufen$)/i, ''],
          // R71: im geschäft kaufen twin
          [/^(?:die lehrerin)\s+(?=fragen$)/i, ''],
          // R71: die lehrerin fragen twin
          [/^(?:die tasche)\s+(?=suchen$)/i, ''],
          // R71: die tasche suchen twin
          [/^(?:mit den freunden)\s+(?=spielen$)/i, ''],
          // R71: mit den freunden spielen twin
          [/^(?:das buch)\s+(?=lesen$)/i, ''],
          // R72: das buch lesen twin
          [/^(?:die hausaufgaben)\s+(?=machen$)/i, ''],
          // R72: die hausaufgaben machen twin
          [/^(?:das essen)\s+(?=kochen$)/i, ''],
          // R72: das essen kochen twin
          [/^(?:das fenster)\s+(?=öffnen$)/i, ''],
          // R72: das fenster öffnen twin
          [/^(?:die tür)\s+(?=schließen$)/i, ''],
          // R72: die tür schließen twin
          [/^(?:den text|einen text)\s+(?=schreiben$)/i, ''],
          // R73: den text schreiben twin
          [/^(?:das lied|ein lied)\s+(?=hören$)/i, ''],
          // R73: das lied hören twin
          [/^(?:den film)\s+(?=sehen$)/i, ''],
          // R73: den film sehen twin
          [/^(?:den brief|einen brief)\s+(?=lesen$)/i, ''],
          // R74: den brief lesen
          [/^(?:die musik)\s+(?=hören$)/i, ''],
          // R74: die musik hören
          [/^(?:den apfel|einen apfel)\s+(?=essen$)/i, ''],
          // R74: den apfel essen
          [/^(?:das wasser)\s+(?=trinken$)/i, ''],
          // R75: das wasser trinken twin
          [/^(?:den bus|einen bus)\s+(?=nehmen$)/i, ''],
          // R75: den bus nehmen twin
          [/^(?:die zeitung)\s+(?=lesen$)/i, ''],
          // R75: die zeitung lesen twin
          [/^(?:eine zeitung)\s+(?=lesen$)/i, ''],
          // R76: eine zeitung lesen twin
          [/^(?:einen saft|den saft)\s+(?=trinken$)/i, ''],
          // R76: einen saft trinken twin
          [/^(?:den brief)\s+(?=schreiben$)/i, ''],
          // R77: den brief schreiben twin
          [/^(?:eine musik)\s+(?=hören$)/i, ''],
          // R77: eine musik hören twin
          [/^(?:den text)\s+(?=lesen$)/i, ''],
          // R77: den text lesen twin
          [/^(?:ein interessantes buch)\s+(?=lesen$)/i, ''],
          // R78: ein interessantes Buch lesen twin
          [/^(?:den neuen film)\s+(?=sehen$)/i, ''],
          // R78: den neuen Film sehen twin
          [/^(?:ein schönes lied)\s+(?=hören$)/i, ''],
          // R78: ein schönes Lied hören twin
          [/^(?:einen kuchen)\s+(?=backen$)/i, ''],
          // R79: einen Kuchen backen twin
          [/^(?:einen leckeren kuchen)\s+(?=backen$)/i, ''],
          // R79: einen leckeren Kuchen backen twin
          [/^(?:die schwierigen hausaufgaben)\s+(?=machen$)/i, ''],
          // R79: die schwierigen Hausaufgaben machen twin
          [/^(?:ein spannendes buch)\s+(?=lesen$)/i, ''],
          // R79: ein spannendes Buch lesen twin
          [/^(?:einen salat|einen frischen salat)\s+(?=machen$)/i, ''],
          // R80: einen (frischen) Salat machen
          [/^(?:die e-mail|die lange e-mail)\s+(?=schreiben$)/i, ''],
          // R80: die (lange) E-Mail schreiben
          [/^(?:einen langen text)\s+(?=lesen$)/i, ''],
          // R80: einen langen Text lesen
          [/^(?:einen tee|einen heißen tee)\s+(?=kochen$)/i, ''],
          // R81: einen (heißen) Tee kochen
          [/^(?:das große fenster)\s+(?=öffnen$)/i, ''],
          // R81: das große Fenster öffnen
          [/^(?:eine lange geschichte)\s+(?=lesen$)/i, ''],
          // R81: eine lange Geschichte lesen
          [/^(?:einen brief|einen langen brief)\s+(?=öffnen$)/i, ''],
          // R82: einen (langen) Brief öffnen
          [/^(?:die große tür)\s+(?=schließen$)/i, ''],
          // R82: die große Tür schließen
          [/^(?:einen langen brief)\s+(?=lesen$)/i, ''],
          // R82: einen langen Brief lesen
          [/^(?:einen apfel|einen roten apfel)\s+(?=schneiden$)/i, ''],
          // R83: einen (roten) Apfel schneiden
          [/^(?:die suppe|die heiße suppe)\s+(?=kochen$)/i, ''],
          // R83: die (heiße) Suppe kochen
          [/^(?:die lange geschichte)\s+(?=lesen$)/i, ''],
          // R83: die lange Geschichte lesen
          [/^(?:einen kuchen|einen leckeren kuchen)\s+(?=schneiden$)/i, ''],
          // R84: einen (leckeren) Kuchen schneiden
          [/^(?:die kartoffeln|die frischen kartoffeln)\s+(?=kochen$)/i, ''],
          // R84: die (frischen) Kartoffeln kochen
          [/^(?:die kurze geschichte)\s+(?=lesen$)/i, ''],
          // R84: die kurze Geschichte lesen
          [/^(?:einen salat|einen frischen salat)\s+(?=schneiden$)/i, ''],
          // R85: einen (frischen) Salat schneiden
          [/^(?:die eier|die frischen eier)\s+(?=kochen$)/i, ''],
          // R85: die (frischen) Eier kochen
          [/^(?:das spannende buch)\s+(?=lesen$)/i, ''],
          // R85: das spannende Buch lesen
          [/^(?:einen fisch|einen frischen fisch)\s+(?=kochen$)/i, ''],
          // R86: einen (frischen) Fisch kochen
          [/^(?:die zwiebeln|die frischen zwiebeln)\s+(?=schneiden$)/i, ''],
          // R86: die (frischen) Zwiebeln schneiden
          [/^(?:den langen brief)\s+(?=lesen$)/i, ''],
          // R86: den langen Brief lesen
          [/^(?:die tomaten|die frischen tomaten)\s+(?=schneiden$)/i, ''],
          // R87: die (frischen) Tomaten schneiden
          [/^(?:einen reis|einen frischen reis)\s+(?=kochen$)/i, ''],
          // R87: einen (frischen) Reis kochen
          [/^(?:den spannenden roman)\s+(?=lesen$)/i, ''],
          // R87: den spannenden Roman lesen
          [/^(?:die paprika|die frische paprika)\s+(?=schneiden$)/i, ''],
          // R88: die (frische) Paprika schneiden
          [/^(?:einen pudding|einen leckeren pudding)\s+(?=kochen$)/i, ''],
          // R88: einen (leckeren) Pudding kochen
          [/^(?:den dicken roman)\s+(?=lesen$)/i, ''],
          // R88: den dicken Roman lesen
          [/^(?:die möhren|die frischen möhren)\s+(?=schneiden$)/i, ''],
          // R89: die (frischen) Möhren schneiden
          [/^(?:einen brei|einen leckeren brei)\s+(?=kochen$)/i, ''],
          // R89: einen (leckeren) Brei kochen
          [/^(?:den alten roman)\s+(?=lesen$)/i, ''],
          // R89: den alten Roman lesen
          [/^(?:die zucchini|die frische zucchini)\s+(?=schneiden$)/i, ''],
          // R90: die (frische) Zucchini schneiden
          [/^(?:einen eintopf|einen leckeren eintopf)\s+(?=kochen$)/i, ''],
          // R90: einen (leckeren) Eintopf kochen
          [/^(?:den neuen roman)\s+(?=lesen$)/i, ''],
          // R90: den neuen Roman lesen
          // R92: die (frische) Kartoffel schneiden/einen (leckeren)
          // Gemüseeintopf kochen/den dicken Krimi lesen found nothing;
          // general: article + (adjective) + noun before these infinitives.
          [/^(?:der|die|das|den|dem|einen|eine|einem|einer|ein)(?:\s+\S+){1,4}\s+(?=(?:schneiden|kochen|lesen|essen|trinken|schreiben|kaufen|spielen|hören|sehen|singen|malen|backen|öffnen|tragen|putzen|waschen|machen|werfen|fahren|besuchen|anziehen|nehmen|geben|lösen|finden|verkaufen|gewinnen|ausziehen|streicheln|aufräumen|füttern|anschauen|erledigen|reparieren|mieten|bestellen|packen|reservieren|buchen|bezahlen|erzählen|benutzen|lernen|üben|wiederholen|studieren|buchstabieren|korrigieren|erklären|übersetzen|markieren|notieren|unterstreichen|beantworten|vorlesen|abschreiben|aussprechen|zusammenfassen|beschreiben|besprechen|diskutieren|prüfen|ergänzen|präsentieren|vergleichen|analysieren|interpretieren|definieren|formulieren|kommentieren|zitieren|argumentieren|reflektieren|strukturieren|thematisieren|charakterisieren|dokumentieren|moderieren|illustrieren|recherchieren|skizzieren|protokollieren|nummerieren|organisieren|fotografieren|sortieren|digitalisieren|drucken|speichern|löschen|kopieren|teilen|scannen|kontrollieren|verbessern|aktualisieren|vorbereiten|verstehen|vergessen|behalten|merken|testen|wiedergeben|anwenden|nachholen|auffrischen|einprägen|vertiefen|erlernen|begreifen|beherrschen|bearbeiten|ausfüllen|ankreuzen|anmalen|ausmalen|zeichnen|rechnen|zählen|messen|sprechen|fragen|antworten|bringen|holen|suchen|sagen|zeigen|schließen|beginnen|verlieren|halten|bekommen|brauchen|kennen|denken|glauben|hoffen|leben|wohnen|arbeiten|gehen|kommen|laufen|springen|schwimmen|wandern|klettern|tanzen|reisen|segeln|rudern|joggen|skaten|turnen|boxen|ringen|fechten|paddeln|surfen|golfen|tauchen|angeln|reiten|radfahren|skifahren|eislaufen|snowboarden|inlineskaten|schlittschuhlaufen|skateboarden|rollerbladen|eishockeyspielen|windsurfen|kitesurfen|wakeboarden|schnorcheln|bouldern|bowlen|longboarden|mountainbiken|rodeln|rollschuhlaufen|kicken|dribbeln|walken|sprinten|basketballspielen|volleyballspielen|handballspielen|tennisspielen|fußballspielen|tischtennisspielen|badmintonspielen|golfspielen|hockeyspielen|baseballspielen|softballspielen|rugbyspielen|cricketspielen|squashspielen|bowlingspielen|dartspielen|beachvolleyballspielen|minigolfspielen|tischfußballspielen)$)/i, ''],
          // R94: two-adjective object phrases; R95: +essen/trinken/schreiben; R96: +kaufen/spielen/hören; R97: +sehen; R98: +singen/malen/backen; R100: +waschen/machen/werfen // R105: +ausziehen/streicheln/aufräumen; R106: +füttern/anschauen/erledigen; R107: +reparieren/mieten/bestellen; R108: +packen/reservieren/buchen; R109: +bezahlen/erzählen/benutzen; R110: +lernen/üben/wiederholen; R111: +studieren/buchstabieren/korrigieren; R112: +erklären/übersetzen/markieren; R113: +notieren/unterstreichen/beantworten; R114: +vorlesen/abschreiben/aussprechen; R115: +zusammenfassen/beschreiben/besprechen; R116: +diskutieren/prüfen/ergänzen; R117: +präsentieren/vergleichen/analysieren; R118: +interpretieren/definieren/formulieren; R119: +kommentieren/zitieren/argumentieren; R120: +reflektieren/strukturieren/thematisieren
          [/^(?:die aubergine|die frische aubergine)\s+(?=schneiden$)/i, ''],
          // R91: die (frische) Aubergine schneiden
          [/^(?:eine linsensuppe|eine leckere linsensuppe)\s+(?=kochen$)/i, ''],
          // R91: eine (leckere) Linsensuppe kochen
          [/^(?:den kurzen roman)\s+(?=lesen$)/i, ''],
          // R91: den kurzen Roman lesen
          [/^(?:musik)\s+(?=hören$)/i, ''],
          // R60: Musik hören twin
          [/^(?:ein buch|einen text)\s+(?=lesen$)/i, ''],
          // R60: ein Buch lesen twin
          [/^(?:deutsch|englisch)\s+(?=lernen$)/i, ''],
          // R60: Deutsch lernen twin
          [/^(?:einen film)\s+(?=sehen$)/i, ''],
          // R60: einen Film sehen twin
          [/^(?:einen brief|eine e-mail)\s+(?=schreiben$)/i, ''],
          // R60: einen Brief schreiben twin
          [/^(?:ein lied)\s+(?=singen$)/i, ''],
          // R60: ein Lied singen twin
          [/^(?:tennis|fußball|klavier|gitarre)\s+(?=spielen$)/i, ''],
          // R58: Fußball spielen twin
          [/^(?:wasser|kaffee|tee)\s+(?=trinken$)/i, ''],
          // R58: Kaffee trinken twin
          [/^(?:suppe|frühstück|zu mittag|mittag)\s+(?=essen$)/i, ''],
          // R58: Frühstück essen twin
          [/^(?:angst|hunger|durst|recht|lust|zeit|einen termin)\s+(?=haben$)/i, ''],
          // R58: Hunger/einen Termin haben twin
          [/^(\S+)\s+sich$/i, 'sich $1'],
          [/\s*\((?:plural|pl\.?|komparativ|superlativ|präteritum|perfekt|partizip\b[^)]*|er|sie|es)\b[^)]*\)$/i, ''],
          [/^((?:sich\s+)?\S+)(?:\s*[–—-]\s*[^–—-]+){2,}$/i, '$1'],
          [/^((?:sich\s+)?[^\s/]+)(?:\s*\/\s*[^/]+){2,}$/i, '$1'], [/^(\S+),\s*\S+$/, '$1'],
          [/,\s*-\S+,\s*(?:der|die|das)$/i, ''], [/,\s*-\S+$/, ''],
          [/\s*\((?:(?:der|die|das)\s+)?-?\S+\)$/, ''], [/\s*\/\s*(?:(?:der|die|das)\s+)?\S+$/i, ''],
          // R23 R47: 'der Hund, die Hunde' / principal parts
          // 'laufen, lief, gelaufen' twins dealt again.
          [/,\s*(?:der|die|das)\s+\S+$/i, ''], [/(?:,\s*[^\s,]+){2,}$/, ''],
          // R48: separable/sich principal parts with spaces
          // ('aufstehen, stand auf, aufgestanden' / 'sich freuen,
          // freute sich, gefreut') and parenthesised parts
          // ('gehen (ging, gegangen)') twins dealt again.
          [/\s*\([^)]*,[^)]*\)$/, ''], [/\s*\([^)]*\)$/, ''],
          // R53: 'aufstehen (stand auf)' two-word paren part
          [/^((?:sich\s+)?\S+)(?:,\s*[^,]+){2,}$/i, '$1'],
        ])
        : clean)
      .replace(/^(?:der|die|das)\s+/, '');
    const key = `${kind}:${kind === 'word'
      ? normalizedKey.replace(/\s+pl\s+\S+$/, '').replace(/\s+(?:der|die|das)$/, '')
      : normalizedKey}`;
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
