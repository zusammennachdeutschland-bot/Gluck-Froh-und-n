import type { LernstudioItem, LernstudioLevel, LernstudioSet } from '../types/lernstudio.js';
import type {
  HomeworkContentSource,
  HomeworkQuestionType
} from './homeworkTypes.js';
import {
  ALL_VERBS,
  ALL_VERB_CLASSIFICATIONS,
  ALL_VERB_TOPIC_TAGS,
  BUILTIN_VERB_GROUPS,
  BUILTIN_VERB_GROUPS_BY_ID,
  VERBS_BY_ID,
  VERBS_BY_INFINITIVE,
  type VerbClassification,
  type VerbEntry,
  type VerbGroupDefinition,
  type VerbLevel,
  type VerbPronounSlot,
  type VerbTopicTag
} from './verbLibrary/index.js';

export {
  ALL_VERBS,
  VERBS_BY_ID,
  VERBS_BY_INFINITIVE,
  BUILTIN_VERB_GROUPS,
  BUILTIN_VERB_GROUPS_BY_ID,
  ALL_VERB_TOPIC_TAGS,
  ALL_VERB_CLASSIFICATIONS
};

export interface VerbSubjectPrompt {
  id: string;
  labelDe: string;
  hintAr: string;
  displayLabel: string;
  slot: VerbPronounSlot;
  isNamedOrCombined: boolean;
}

/**
 * Disambiguated subject prompts covering all 6 German Präsens slots,
 * distinguishing sie (she) vs. sie (they) vs. Sie (formal), plus named & combined subjects.
 */
export const SUBJECT_PROMPTS: readonly VerbSubjectPrompt[] = [
  {
    id: 'subj_ich',
    labelDe: 'ich',
    hintAr: 'أنا',
    displayLabel: 'ich (أنا)',
    slot: 'ich',
    isNamedOrCombined: false
  },
  {
    id: 'subj_du',
    labelDe: 'du',
    hintAr: 'أنت',
    displayLabel: 'du (أنت)',
    slot: 'du',
    isNamedOrCombined: false
  },
  {
    id: 'subj_er',
    labelDe: 'er',
    hintAr: 'هو',
    displayLabel: 'er (هو)',
    slot: 'er_sie_es',
    isNamedOrCombined: false
  },
  {
    id: 'subj_sie_sg',
    labelDe: 'sie',
    hintAr: 'هي',
    displayLabel: 'sie (هي)',
    slot: 'er_sie_es',
    isNamedOrCombined: false
  },
  {
    id: 'subj_es',
    labelDe: 'es',
    hintAr: 'هو/هي للمحايد',
    displayLabel: 'es (هو/هي للمحايد)',
    slot: 'er_sie_es',
    isNamedOrCombined: false
  },
  {
    id: 'subj_wir',
    labelDe: 'wir',
    hintAr: 'نحن',
    displayLabel: 'wir (نحن)',
    slot: 'wir',
    isNamedOrCombined: false
  },
  {
    id: 'subj_ihr',
    labelDe: 'ihr',
    hintAr: 'أنتم',
    displayLabel: 'ihr (أنتم)',
    slot: 'ihr',
    isNamedOrCombined: false
  },
  {
    id: 'subj_sie_pl',
    labelDe: 'sie',
    hintAr: 'هم / هنّ',
    displayLabel: 'sie (هم / هنّ)',
    slot: 'sie_Sie',
    isNamedOrCombined: false
  },
  {
    id: 'subj_Sie_formal',
    labelDe: 'Sie',
    hintAr: 'حضرتك / حضراتكم',
    displayLabel: 'Sie (حضرتك / حضراتكم)',
    slot: 'sie_Sie',
    isNamedOrCombined: false
  },
  {
    id: 'subj_name_ahmed',
    labelDe: 'Ahmed',
    hintAr: 'أحمد — هو',
    displayLabel: 'Ahmed (هو)',
    slot: 'er_sie_es',
    isNamedOrCombined: true
  },
  {
    id: 'subj_name_mona',
    labelDe: 'Mona',
    hintAr: 'منى — هي',
    displayLabel: 'Mona (هي)',
    slot: 'er_sie_es',
    isNamedOrCombined: true
  },
  {
    id: 'subj_name_lukas',
    labelDe: 'Lukas',
    hintAr: 'لوكاس — هو',
    displayLabel: 'Lukas (هو)',
    slot: 'er_sie_es',
    isNamedOrCombined: true
  },
  {
    id: 'subj_name_sara',
    labelDe: 'Sara',
    hintAr: 'سارة — هي',
    displayLabel: 'Sara (هي)',
    slot: 'er_sie_es',
    isNamedOrCombined: true
  },
  {
    id: 'subj_comb_ahmed_ali',
    labelDe: 'Ahmed und Ali',
    hintAr: 'أحمد وعلي — هم',
    displayLabel: 'Ahmed und Ali (هم)',
    slot: 'sie_Sie',
    isNamedOrCombined: true
  },
  {
    id: 'subj_comb_ahmed_ich',
    labelDe: 'Ahmed und ich',
    hintAr: 'أحمد وأنا — نحن',
    displayLabel: 'Ahmed und ich (نحن)',
    slot: 'wir',
    isNamedOrCombined: true
  },
  {
    id: 'subj_comb_du_ich',
    labelDe: 'du und ich',
    hintAr: 'أنت وأنا — نحن',
    displayLabel: 'du und ich (نحن)',
    slot: 'wir',
    isNamedOrCombined: true
  }
];

export const PRONOUN_ONLY_SUBJECT_PROMPTS: readonly VerbSubjectPrompt[] = SUBJECT_PROMPTS.filter(
  (s) => !s.isNamedOrCombined
);

export const CORE_SIX_SLOT_PROMPTS: readonly VerbSubjectPrompt[] = [
  SUBJECT_PROMPTS[0], // ich
  SUBJECT_PROMPTS[1], // du
  SUBJECT_PROMPTS[2], // er
  SUBJECT_PROMPTS[5], // wir
  SUBJECT_PROMPTS[6], // ihr
  SUBJECT_PROMPTS[8]  // Sie
];

export function getVerbById(verbId: string): VerbEntry | undefined {
  if (typeof verbId !== 'string' || !verbId) return undefined; // R23 R7: junk synced id threw
  return VERBS_BY_ID.get(verbId.trim());
}

export function getVerbByInfinitive(infinitive: string): VerbEntry | undefined {
  if (typeof infinitive !== 'string' || !infinitive) return undefined;
  const cleaned = infinitive.normalize('NFC').trim().toLowerCase().replace(/\s+/g, ' '); // R23 R24: NFD mögen found nothing
  const exact = VERBS_BY_INFINITIVE.get(cleaned);
  if (exact) return exact;
  if (cleaned.startsWith('sich ')) {
    return VERBS_BY_INFINITIVE.get(cleaned.slice(5).trim());
  }
  return VERBS_BY_INFINITIVE.get(`sich ${cleaned}`);
}

export function getBuiltinVerbGroups(): readonly VerbGroupDefinition[] {
  return BUILTIN_VERB_GROUPS;
}

// Review23 R22: the kids' program caps at A2 — B1+ verbs must not
// reach play/homework through ANY selection path (direct ids from a
// URL/old assignment, a builtin B1 group, a set built from verbs),
// not only through verb-group sync hydration (R21).
// R23 R33: level spellings 'B 1' / 'Ｂ１' / 'B١' / 'Level B1'
// slipped the cap regex and B1 verbs reached play/homework.
const canonicalVerbLevel = (level: unknown): string | null => {
  if (typeof level !== 'string') return null;
  const folded = level.normalize('NFKC')
    .replace(/[٠-٩۰-۹]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10))
    .toUpperCase().replace(/[\s_-]+/g, '');
  const m = folded.match(/([ABC][12])/);
  return m ? m[1] : null;
};
const isAboveA2Verb = (verb?: { level?: unknown } | null): boolean => {
  const level = canonicalVerbLevel(verb?.level);
  return level !== null && level[0] !== 'A';
};
const verbScalar = (v: unknown): string =>
  typeof v === 'string' ? v.trim() : '';
const verbKey = (v: unknown): string => typeof v === 'string'
  ? v.normalize('NFKC').replace(/[\u200b-\u200f\ufeff]/g, '')
      .trim().toLowerCase().replace(/[\s-]+/g, '_') : '';
const isDeletedFlag = (v: unknown): boolean =>
  v === true || v === 1 ||
  ['true', 'yes', 'on', '1', '١', 'نعم', 'أيوه', 'ايوه', 'محذوف', 'مؤرشف']
    .includes(verbKey(v));
// R23 R32: archived/status tombstones on a verb group resurfaced it.
// R23 R35: Arabic/German spellings ('نعم', 'gelöscht') did too.
const isTombstonedVerbGroup = (g: any): boolean => {
  if (!g || typeof g !== 'object') return true;
  if (isDeletedFlag(g.deleted) || isDeletedFlag(g.isDeleted)
    || isDeletedFlag(g.archived) || isDeletedFlag(g.isArchived)) return true;
  const stamp = (v: unknown) => (typeof v === 'number' && v > 0)
    || (typeof v === 'string' && v.trim() !== ''
      && !['false', 'no', 'off', '0', 'null', 'undefined', 'لا']
        .includes(verbKey(v)));
  if (stamp(g.deletedAt) || stamp(g.archivedAt)) return true;
  return ['deleted', 'is_deleted', 'archived', 'is_archived',
    'محذوف', 'مؤرشف', 'gelöscht', 'archiviert'].includes(verbKey(g.status));
};
const cleanVerbIds = (v: unknown): string[] => {
  const seen = new Set<string>(); const out: string[] = [];
  for (const raw of Array.isArray(v) ? v : []) {
    const id = typeof raw === 'string' ? raw.trim() : '';
    if (id && !seen.has(id)) { seen.add(id); out.push(id); }
  }
  return out;
};

export function mergeBuiltinAndCustomVerbGroups(
  customGroups: readonly VerbGroupDefinition[] = []
): {
  builtinGroups: VerbGroupDefinition[];
  customAndOverriddenGroups: VerbGroupDefinition[];
  allGroups: VerbGroupDefinition[];
} {
  // R23 R32: padded duplicate custom groups listed twice, a custom
  // override of a builtin listed BESIDE the builtin (same id twice,
  // while getVerbsForGroups already lets custom win), duplicate/
  // padded verbIds kept, and verbIds:null crashed the merge.
  // Dedupe by trimmed id, last wins (like getVerbsForGroups' map).
  const customById = new Map<string, VerbGroupDefinition>();
  for (const g of Array.isArray(customGroups) ? customGroups : []) {
    if (isTombstonedVerbGroup(g)) continue;
    const id = typeof g.id === 'string' ? g.id.trim() : '';
    if (!id) continue;
    customById.set(id, { ...g, id, verbIds: cleanVerbIds(g.verbIds) });
  }
  const activeCustom = [...customById.values()];
  const builtinGroups = BUILTIN_VERB_GROUPS.map((g) => ({
    ...g,
    verbIds: cleanVerbIds(g.verbIds)
  }));
  return {
    builtinGroups,
    customAndOverriddenGroups: activeCustom,
    allGroups: [
      ...builtinGroups.filter((g) => !customById.has(g.id)),
      ...activeCustom
    ]
  };
}

export interface VerbFilterOptions {
  levels?: VerbLevel[];
  classifications?: VerbClassification[];
  topics?: VerbTopicTag[];
  groupIds?: string[];
  customGroups?: readonly VerbGroupDefinition[];
  searchQuery?: string;
}

export function getVerbsForGroups(
  groupIds: readonly string[],
  customGroups: readonly VerbGroupDefinition[] = []
): VerbEntry[] {
  if (!groupIds || groupIds.length === 0) return [];
  const customById = new Map<string, VerbGroupDefinition>();
  for (const cg of Array.isArray(customGroups) ? customGroups : []) {
    if (!isTombstonedVerbGroup(cg)) customById.set(String(cg.id || '').trim(), cg);
  }

  const seenVerbIds = new Set<string>();
  const collected: VerbEntry[] = [];

  for (const rawGid of groupIds) {
    const gid = typeof rawGid === 'string' ? rawGid.trim() : rawGid;
    const group = customById.get(gid) || BUILTIN_VERB_GROUPS_BY_ID.get(gid);
    if (!group) continue;
    for (const rawVid of Array.isArray(group.verbIds) ? group.verbIds : []) {
      const vid = typeof rawVid === 'string' ? rawVid.trim() : rawVid;
      if (seenVerbIds.has(vid)) continue;
      const entry = VERBS_BY_ID.get(vid);
      if (entry && !isAboveA2Verb(entry)) {
        seenVerbIds.add(vid);
        collected.push(entry);
      }
    }
  }

  return collected;
}

export function resolveVerbsFromSelection(options: {
  groupIds?: readonly string[];
  verbIds?: readonly string[];
  customGroups?: readonly VerbGroupDefinition[];
  fallbackVerbs?: readonly VerbEntry[];
}): VerbEntry[] {
  const seen = new Set<string>();
  const result: VerbEntry[] = [];

  const pushUnique = (v?: VerbEntry) => {
    if (!v || isAboveA2Verb(v) || seen.has(v.id)) return;
    seen.add(v.id);
    result.push(v);
  };

  if (options.verbIds && options.verbIds.length > 0) {
    for (const rawVid of options.verbIds) {
      const vid = typeof rawVid === 'string' ? rawVid.trim() : rawVid;
      pushUnique(VERBS_BY_ID.get(vid) || options.fallbackVerbs?.find((fv) => fv.id === vid));
    }
  }

  if (options.groupIds && options.groupIds.length > 0) {
    const fromGroups = getVerbsForGroups(options.groupIds, options.customGroups || []);
    for (const v of fromGroups) pushUnique(v);
  }

  if (result.length === 0 && options.fallbackVerbs && options.fallbackVerbs.length > 0) {
    for (const v of options.fallbackVerbs) pushUnique(v);
  }

  return result;
}

// R23 R14: verb search was raw substring — 'koennen'/'konnen' found
// nothing for können, 'mussen' nothing for müssen, and Arabic
// variants (ة/ه, diacritics) missed. Fold both sides the same way
// set search already does (digraph + plain-vowel forms both match).
function foldVerbSearchText(text: unknown): string {
  return String(text ?? '')
    .trim()
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .replace(/ä/g, 'ae')
    .replace(/ö/g, 'oe')
    .replace(/ü/g, 'ue')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[أإآٱ]/g, 'ا')
    .replace(/ة/g, 'ه')
    .replace(/ى/g, 'ي')
    .replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/\s+/g, ' ');
}

export function searchVerbs(query: string, sourceList: readonly VerbEntry[] = ALL_VERBS): VerbEntry[] {
  const list = Array.isArray(sourceList) ? sourceList : [];
  const q = foldVerbSearchText(typeof query === 'string' ? query : '');
  if (!q) return [...list];
  // Plain-vowel query ('konnen') must also match the digraph fold
  // ('koennen'): compare against a vowel-collapsed form too.
  const collapseDigraphs = (t: string) =>
    t.replace(/ae/g, 'a').replace(/oe/g, 'o').replace(/ue/g, 'u');
  const qCollapsed = collapseDigraphs(q);
  const matches = (field: unknown) => {
    if (typeof field !== 'string' || !field) return false;
    const folded = foldVerbSearchText(field);
    return folded.includes(q) || collapseDigraphs(folded).includes(qCollapsed);
  };
  return list.filter(
    (v) =>
      v &&
      (matches(v.infinitive) ||
        matches(v.arabic) ||
        matches(v.english) ||
        matches(v.preposition) ||
        matches(v.exampleGerman))
  );
}

export function filterVerbs(options: VerbFilterOptions): VerbEntry[] {
  const opts = options && typeof options === 'object' ? options : {};
  let pool: VerbEntry[] =
    Array.isArray(opts.groupIds) && opts.groupIds.length > 0
      ? getVerbsForGroups(opts.groupIds, opts.customGroups || [])
      : [...ALL_VERBS];
  // R23 R27: the A2 cap lived only in callers — filterVerbs({}) (or a
  // persisted 'B1' level filter) returned B1 verbs to the picker.
  // Cap here, like every other selection path, and canonicalise the
  // filter tokens (persisted/synced ' a2 ' / ' modalverb ' matched
  // nothing against the exact sets).
  pool = pool.filter((v) => !isAboveA2Verb(v));
  const tokenSet = (values: unknown): Set<string> => new Set(
    (Array.isArray(values) ? values : [])
      .map((v) => String(v ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_'))
      .filter(Boolean),
  );
  const token = (v: unknown): string =>
    String(v ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_');

  if (Array.isArray(opts.levels) && opts.levels.length > 0) {
    const levelSet = new Set(
      opts.levels.map((l) => String(l ?? '').trim().toUpperCase()).filter(Boolean),
    );
    pool = pool.filter((v) => levelSet.has(String(v.level).toUpperCase()));
  }

  if (Array.isArray(opts.classifications) && opts.classifications.length > 0) {
    const classSet = tokenSet(opts.classifications);
    pool = pool.filter((v) => (v.classifications || []).some((c) => classSet.has(token(c))));
  }

  if (Array.isArray(opts.topics) && opts.topics.length > 0) {
    const topicSet = tokenSet(opts.topics);
    pool = pool.filter((v) => (v.topics || []).some((t) => topicSet.has(token(t))));
  }

  if (typeof opts.searchQuery === 'string' && opts.searchQuery.trim()) {
    pool = searchVerbs(opts.searchQuery, pool);
  }

  return pool;
}

export function resolveVerbPraesensForm(verb: VerbEntry, slot: VerbPronounSlot): string {
  return verb.praesens[slot];
}

function shuffleArray<T>(items: readonly T[]): T[] {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function buildFallbackConjugationDistractor(verb: VerbEntry, slot: VerbPronounSlot): string {
  const stemRaw = (verb.stemInfinitive || verb.infinitive.replace(/^sich\s+/i, '')).replace(/e?n$/, '');
  const prefixSuffix = verb.isSeparable && verb.separablePrefix ? ` ${verb.separablePrefix}` : '';
  const suffixMap: Record<VerbPronounSlot, string> = {
    ich: `${stemRaw}e${prefixSuffix}`,
    du: `${stemRaw}st${prefixSuffix}`,
    er_sie_es: `${stemRaw}t${prefixSuffix}`,
    wir: `${stemRaw}en${prefixSuffix}`,
    ihr: `${stemRaw}et${prefixSuffix}`,
    sie_Sie: `${stemRaw}en${prefixSuffix}`
  };
  return suffixMap[slot];
}

/**
 * Generates strictly unique MCQ options for a verb conjugation prompt.
 * Never produces duplicate homographs (e.g., er/ihr or wir/sie) and always contains correctAnswer.
 */
export function buildSafeVerbConjugationOptions(
  verb: VerbEntry,
  targetSlot: VerbPronounSlot,
  maxOptions = 4
): { options: string[]; correctAnswer: string } {
  // R23 R7: NaN maxOptions sliced distractors to [] — a one-option
  // question that gives the answer away. Default 4, clamp 2..10.
  const safeMaxOptions = Number.isFinite(maxOptions)
    ? Math.max(2, Math.min(10, Math.floor(maxOptions))) : 4;
  const correctAnswer = verb.praesens[targetSlot];
  const uniqueOtherForms = new Set<string>();

  const slots: VerbPronounSlot[] = ['ich', 'du', 'er_sie_es', 'wir', 'ihr', 'sie_Sie'];
  for (const s of slots) {
    const form = verb.praesens[s];
    if (form && form.toLowerCase() !== correctAnswer.toLowerCase()) {
      uniqueOtherForms.add(form);
    }
  }

  const distractors = shuffleArray(Array.from(uniqueOtherForms));

  // If verb has fewer than (maxOptions - 1) distinct forms (very rare, e.g. modal with extra regularized misses), pad carefully
  if (distractors.length < safeMaxOptions - 1) {
    for (const s of slots) {
      const candidate = buildFallbackConjugationDistractor(verb, s);
      if (
        candidate.toLowerCase() !== correctAnswer.toLowerCase() &&
        !distractors.some((d) => d.toLowerCase() === candidate.toLowerCase())
      ) {
        distractors.push(candidate);
      }
      if (distractors.length >= safeMaxOptions - 1) break;
    }
  }

  const chosenDistractors = distractors.slice(0, safeMaxOptions - 1);
  const options = shuffleArray([correctAnswer, ...chosenDistractors]);
  return { options, correctAnswer };
}

export interface VerbConjugationExercise {
  verbId: string;
  infinitive: string;
  arabic: string;
  subjectPrompt: VerbSubjectPrompt;
  promptDe: string;
  promptAr: string;
  correctAnswer: string;
  options: string[];
}

export function buildVerbConjugationExercise(
  verb: VerbEntry,
  subjectPrompt: VerbSubjectPrompt,
  maxOptions = 4
): VerbConjugationExercise {
  const { options, correctAnswer } = buildSafeVerbConjugationOptions(
    verb,
    subjectPrompt.slot,
    maxOptions
  );
  return {
    verbId: verb.id,
    infinitive: verb.infinitive,
    arabic: verb.arabic,
    subjectPrompt,
    promptDe: `${subjectPrompt.labelDe} ______ (${verb.infinitive})`,
    promptAr: `صرّف الفعل "${verb.infinitive}" (${verb.arabic}) مع الضمير: ${subjectPrompt.displayLabel}`,
    correctAnswer,
    options
  };
}

export interface VerbSentenceGapExercise {
  verbId: string;
  infinitive: string;
  arabic: string;
  sentenceOriginal: string;
  sentenceArabic: string;
  sentenceWithBlank: string;
  correctAnswer: string;
  finiteVerbCore: string;
  isSeparable: boolean;
  separablePrefix?: string;
  options: string[];
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function extractFiniteCore(fullForm: string, verb: VerbEntry): string {
  let core = fullForm.trim();
  if (verb.isSeparable && verb.separablePrefix) {
    const suf = ` ${verb.separablePrefix}`;
    if (core.toLowerCase().endsWith(suf.toLowerCase())) {
      core = core.slice(0, core.length - suf.length).trim();
    }
  }
  if (verb.isReflexive) {
    core = core.replace(/\s+(mich|dich|sich|uns|euch|mir|dir)$/i, '').trim();
  }
  return core;
}

function matchCaseLike(sample: string, target: string): string {
  if (!sample || !target) return target;
  const first = sample.charAt(0);
  if (first === first.toUpperCase() && first !== first.toLowerCase()) {
    return target.charAt(0).toUpperCase() + target.slice(1);
  }
  return target.charAt(0).toLowerCase() + target.slice(1);
}

/**
 * Extracts a clean finite-verb (and separated prefix) gap sentence with bracketed infinitive hint:
 * e.g. "Ich ______ montags um sechs Uhr ______. (aufstehen)"
 */
export function buildVerbSentenceGapExercise(
  verb: VerbEntry,
  // R22: the default pool was ALL_VERBS — B1 forms as distractors for
  // any caller that forgot to filter (server re-grade did).
  distractorVerbPool: readonly VerbEntry[] = ALL_VERBS.filter((v) => !isAboveA2Verb(v))
): VerbSentenceGapExercise {
  const sentence = verb.exampleGerman.trim();
  const slotForms = (Object.values(verb.praesens) as string[])
    .map((f) => extractFiniteCore(f, verb))
    .filter(Boolean);
  const uniqueCores = Array.from(new Set(slotForms)).sort((a, b) => b.length - a.length);

  let matchedCore = '';
  let matchedIndex = -1;

  for (const core of uniqueCores) {
    const re = new RegExp(`(^|[^A-Za-zÄÖÜäöüß])(${escapeRegex(core)})(?=$|[^A-Za-zÄÖÜäöüß])`, 'i');
    const m = re.exec(sentence);
    if (m) {
      matchedCore = m[2];
      matchedIndex = m.index + m[1].length;
      break;
    }
  }

  if (!matchedCore || matchedIndex === -1) {
    // S7-53: no Präsens form appears in the example sentence (past tense,
    // modal + infinitive, irregular stem change, …). The old fallback
    // printed the WHOLE unblanked sentence plus a blank, handing over the
    // correct form inside the prompt. Instead: blank a stem-matching
    // token of the sentence when one exists (spielte/ging-style forms),
    // otherwise fall back to a synthetic blank sentence that never shows
    // the original sentence or the answer.
    const fallbackCore = extractFiniteCore(verb.praesens.er_sie_es, verb);
    const infinitiveCore =
      verb.isSeparable && verb.separablePrefix &&
      verb.infinitive.toLowerCase().startsWith(verb.separablePrefix.toLowerCase())
        ? verb.infinitive.slice(verb.separablePrefix.length)
        : verb.infinitive;
    const stem = infinitiveCore.replace(/(en|n)$/i, '').toLowerCase();
    let stemToken = '';
    let stemIndex = -1;
    if (stem.length >= 3) {
      const tokenRe = /[A-Za-zÄÖÜäöüß]+/g;
      let m: RegExpExecArray | null;
      while ((m = tokenRe.exec(sentence)) !== null) {
        const token = m[0];
        const lower = token.toLowerCase();
        if (verb.isSeparable && lower === verb.separablePrefix?.toLowerCase()) continue;
        const stemForm = new RegExp(
          `^(ge)?${escapeRegex(stem)}(e|st|t|en|te|test|ten|tet|end)?$`,
          'i'
        );
        if (lower === verb.infinitive.toLowerCase() || stemForm.test(lower)) {
          stemToken = token;
          stemIndex = m.index;
          break;
        }
      }
    }

    let sentenceWithBlank: string;
    let answer: string;
    let finiteVerbCore: string;
    if (stemToken && stemIndex >= 0) {
      let blanked =
        sentence.slice(0, stemIndex) +
        '______' +
        sentence.slice(stemIndex + stemToken.length);
      answer = stemToken;
      finiteVerbCore = stemToken;
      if (verb.isSeparable && verb.separablePrefix) {
        const prefixRe = new RegExp(
          `(^|[^A-Za-zÄÖÜäöüß])(${escapeRegex(verb.separablePrefix)})(?=$|[^A-Za-zÄÖÜäöüß])`,
          'i'
        );
        const pm = prefixRe.exec(blanked);
        if (pm) {
          const pIdx = pm.index + pm[1].length;
          blanked =
            blanked.slice(0, pIdx) + '______' + blanked.slice(pIdx + pm[2].length);
          answer = `${stemToken} ... ${pm[2]}`;
        }
      }
      sentenceWithBlank = `${blanked} (${verb.infinitive})`;
    } else {
      answer =
        verb.isSeparable && verb.separablePrefix
          ? `${fallbackCore} ... ${verb.separablePrefix}`
          : fallbackCore;
      finiteVerbCore = fallbackCore;
      sentenceWithBlank = `Er/Sie ______ (${verb.infinitive})`;
    }

    const rawOptions = Array.from(
      new Set(
        (Object.values(verb.praesens) as string[]).map((f) => {
          const c = extractFiniteCore(f, verb);
          return verb.isSeparable && verb.separablePrefix && answer.includes('...')
            ? `${c} ... ${verb.separablePrefix}`
            : c;
        })
      )
    );
    const distractors = rawOptions.filter((o) => o.toLowerCase() !== answer.toLowerCase()).slice(0, 3);
    // R22: this filler looped forever when the pool only offered
    // duplicates of an existing distractor (or the answer) — the
    // homework player froze building the question. Scan the pool
    // once, deterministically, and accept fewer options.
    for (const cand of Array.isArray(distractorVerbPool) ? distractorVerbPool : []) {
      if (distractors.length >= 3) break;
      if (!cand || cand.id === verb.id || isAboveA2Verb(cand) || !cand.praesens) continue;
      const cCore = extractFiniteCore(cand.praesens.er_sie_es, cand);
      const opt =
        verb.isSeparable && verb.separablePrefix && answer.includes('...')
          ? `${cCore} ... ${verb.separablePrefix}`
          : cCore;
      if (
        opt.trim() &&
        opt.toLowerCase() !== answer.toLowerCase() &&
        !distractors.some((d) => d.toLowerCase() === opt.toLowerCase())
      ) {
        distractors.push(opt);
      }
    }
    return {
      verbId: verb.id,
      infinitive: verb.infinitive,
      arabic: verb.arabic,
      sentenceOriginal: sentence,
      sentenceArabic: verb.exampleArabic,
      sentenceWithBlank,
      correctAnswer: answer,
      finiteVerbCore,
      isSeparable: verb.isSeparable,
      separablePrefix: verb.separablePrefix,
      options: shuffleArray([answer, ...distractors.slice(0, 3)])
    };
  }

  const beforeCore = sentence.slice(0, matchedIndex);
  const afterCore = sentence.slice(matchedIndex + matchedCore.length);

  let sentenceWithBlank = '';
  let correctAnswer = matchedCore;

  if (verb.isSeparable && verb.separablePrefix) {
    const prefixRe = new RegExp(
      `(^|[^A-Za-zÄÖÜäöüß])(${escapeRegex(verb.separablePrefix)})(?=$|[^A-Za-zÄÖÜäöüß])`,
      'i'
    );
    // Prefer matching the separable prefix after the finite verb; fallback to anywhere
    const afterMatch = prefixRe.exec(afterCore);
    if (afterMatch) {
      const pIdx = afterMatch.index + afterMatch[1].length;
      const matchedPrefix = afterMatch[2];
      const blankedAfter =
        afterCore.slice(0, pIdx) + '______' + afterCore.slice(pIdx + matchedPrefix.length);
      sentenceWithBlank = `${beforeCore}______${blankedAfter} (${verb.infinitive})`;
      correctAnswer = `${matchedCore} ... ${matchedPrefix}`;
    } else {
      const fullMatch = prefixRe.exec(beforeCore);
      if (fullMatch) {
        const pIdx = fullMatch.index + fullMatch[1].length;
        const matchedPrefix = fullMatch[2];
        const blankedBefore =
          beforeCore.slice(0, pIdx) + '______' + beforeCore.slice(pIdx + matchedPrefix.length);
        sentenceWithBlank = `${blankedBefore}______${afterCore} (${verb.infinitive})`;
        correctAnswer = `${matchedCore} ... ${matchedPrefix}`;
      } else {
        sentenceWithBlank = `${beforeCore}______${afterCore} (${verb.infinitive})`;
        correctAnswer = `${matchedCore} ... ${verb.separablePrefix}`;
      }
    }
  } else {
    sentenceWithBlank = `${beforeCore}______${afterCore} (${verb.infinitive})`;
    correctAnswer = matchedCore;
  }

  // Build 4 unique plausible MCQ options (combining other conjugations of same verb + wrong prefix/stem distractors)
  const distractorSet = new Set<string>();
  const addDistractor = (candidate: string) => {
    const trimmed = candidate.trim();
    if (!trimmed) return;
    if (trimmed.toLowerCase() === correctAnswer.toLowerCase()) return;
    if (
      Array.from(distractorSet).some((existing) => existing.toLowerCase() === trimmed.toLowerCase())
    ) {
      return;
    }
    distractorSet.add(trimmed);
  };

  for (const form of Object.values(verb.praesens) as string[]) {
    const core = matchCaseLike(matchedCore, extractFiniteCore(form, verb));
    if (verb.isSeparable && verb.separablePrefix) {
      addDistractor(`${core} ... ${verb.separablePrefix}`);
    } else {
      addDistractor(core);
    }
  }

  // For separable verbs, also offer 1 plausible wrong prefix distractor with the right stem (e.g. stehe ... ein / stehe ... ab)
  if (verb.isSeparable && verb.separablePrefix) {
    const altPrefixes = ['ab', 'an', 'auf', 'aus', 'ein', 'mit', 'vor', 'zu'].filter(
      (p) => p.toLowerCase() !== verb.separablePrefix?.toLowerCase()
    );
    for (const altP of shuffleArray(altPrefixes).slice(0, 2)) {
      addDistractor(`${matchedCore} ... ${altP}`);
    }
  }

  if (distractorSet.size < 3) {
    for (const altVerb of shuffleArray(
      (Array.isArray(distractorVerbPool) ? distractorVerbPool : []).filter(
        (v) => v && !isAboveA2Verb(v) && v.praesens
      )
    ).slice(0, 12)) {
      if (altVerb.id === verb.id) continue;
      const core = matchCaseLike(matchedCore, extractFiniteCore(altVerb.praesens.er_sie_es, altVerb));
      if (verb.isSeparable && verb.separablePrefix) {
        addDistractor(`${core} ... ${verb.separablePrefix}`);
      } else {
        addDistractor(core);
      }
      if (distractorSet.size >= 4) break;
    }
  }

  const finalDistractors = shuffleArray(Array.from(distractorSet)).slice(0, 3);
  const options = shuffleArray([correctAnswer, ...finalDistractors]);

  return {
    verbId: verb.id,
    infinitive: verb.infinitive,
    arabic: verb.arabic,
    sentenceOriginal: sentence,
    sentenceArabic: verb.exampleArabic,
    sentenceWithBlank,
    correctAnswer,
    finiteVerbCore: matchedCore,
    isSeparable: verb.isSeparable,
    separablePrefix: verb.separablePrefix,
    options
  };
}

export function verbEntryToLernstudioItem(
  verb: VerbEntry,
  options?: { includeVerbEntry?: boolean; compact?: boolean }
): LernstudioItem {
  // R23 R33: junk topics/classifications (string from sync) shredded
  // into chars / a one-letter category; an above-A2 verb converted
  // to an item with no level marker anywhere, so no downstream cap
  // could see it — keep its entry attached.
  const topics = Array.isArray(verb.topics)
    ? verb.topics.filter((t) => typeof t === 'string' && t.trim()) : [];
  const category = topics[0] || 'Alltag';
  const keepEntry = Boolean(options?.includeVerbEntry) || isAboveA2Verb(verb);
  if (options?.compact) {
    return {
      id: verb.id,
      verbId: verb.id,
      german: verb.infinitive,
      arabic: verb.arabic,
      wordType: 'verb',
      category,
      ...(keepEntry ? { verbEntry: verb } : {}),
    };
  }
  const praesens = verb.praesens && typeof verb.praesens === 'object'
    ? verb.praesens : ({} as VerbEntry['praesens']);
  return {
    id: verb.id,
    german: verb.infinitive,
    arabic: verb.arabic,
    english: verb.english,
    wordType: 'verb',
    conjugation: { ...praesens },
    exampleSentenceGerman: verb.exampleGerman,
    exampleSentenceArabic: verb.exampleArabic,
    category,
    verbId: verb.id,
    ...(keepEntry ? { verbEntry: verb } : {}),
    classifications: Array.isArray(verb.classifications)
      ? verb.classifications.filter((c) => typeof c === 'string') : [],
    ...(verbScalar(verb.separablePrefix) ? { separablePrefix: verbScalar(verb.separablePrefix) } : {}),
    ...(verbScalar(verb.preposition) ? { preposition: verbScalar(verb.preposition) } : {}),
    ...(verbScalar(verb.prepositionCase) ? { prepositionCase: verbScalar(verb.prepositionCase) } : {})
  };
}

export function buildLernstudioSetFromVerbs(options: {
  id: string;
  title: string;
  titleAr?: string;
  verbs: readonly VerbEntry[];
  level?: LernstudioLevel;
  topic?: string;
  createdByTeacherName?: string;
  createdByUid?: string;
  basedOnBuiltinGroupId?: string;
  extraVocabItems?: readonly LernstudioItem[];
  setKind?: 'verb_group' | 'mixed';
  includeEntriesSnapshot?: boolean;
  compactItems?: boolean;
}): LernstudioSet {
  // R22: a set built from B1 verbs (legacy selection / Boody) was a
  // playable B1 set. Drop above-A2 verbs and clamp the level.
  const playableVerbs = (Array.isArray(options.verbs) ? options.verbs : []).filter(
    (v) => v && !isAboveA2Verb(v)
  );
  const useCompact = options.compactItems ?? playableVerbs.length > 220;
  const verbItems = playableVerbs.map((v) =>
    verbEntryToLernstudioItem(v, {
      compact: useCompact,
      includeVerbEntry: Boolean(options.includeEntriesSnapshot)
    })
  );
  const combinedItems = options.extraVocabItems
    ? [...options.extraVocabItems, ...verbItems]
    : verbItems;

  const rawLevel = String(options.level || playableVerbs[0]?.level || 'A1')
    .trim()
    .toUpperCase();
  const inferredLevel: LernstudioLevel = rawLevel === 'A1' ? 'A1' : 'A2';

  const setKind = options.setKind || (options.extraVocabItems?.length ? 'mixed' : 'verb_group');

  return {
    id: options.id,
    title: options.title,
    ...(options.titleAr ? { titleTranslations: { ar: options.titleAr, de: options.title } } : {}),
    level: inferredLevel,
    topic: options.topic || 'Verben',
    difficulty: inferredLevel === 'A2' ? 'medium' : 'easy',
    hasArticles: Boolean(options.extraVocabItems?.some((i) => Boolean(i.article))),
    sentenceBuilderSupported: false,
    items: combinedItems,
    setKind,
    verbIds: playableVerbs.map((v) => v.id),
    ...(options.includeEntriesSnapshot ? { verbEntriesSnapshot: [...playableVerbs] } : {}),
    ...(options.basedOnBuiltinGroupId ? { basedOnBuiltinGroupId: options.basedOnBuiltinGroupId } : {}),
    ...(options.createdByTeacherName ? { createdByTeacherName: options.createdByTeacherName } : {}),
    ...(options.createdByUid ? { createdByUid: options.createdByUid } : {}),
    createdAt: new Date().toISOString(),
    updatedAt: Date.now()
  };
}

export function isItemVerb(item?: Partial<LernstudioItem> | null): boolean {
  if (!item) return false;
  // R23 R32: padded/cased/Arabic wordType (' Verb ' / 'فعل' from
  // sync/AI) read as a noun everywhere isItemVerb gates games,
  // while sibling code (R24/R27, dictation) already normalised it.
  // A blank verbId / string conjugation made nouns read as verbs.
  const wordType = typeof item.wordType === 'string'
    ? item.wordType.trim().toLowerCase().replace(/[\s-]+/g, '_') : '';
  if (['verb', 'verbs', 'verben', 'verb_group', 'فعل', 'أفعال'].includes(wordType)) return true;
  if ((typeof item.verbId === 'string' && item.verbId.trim()) || item.verbEntry) return true;
  if (item.conjugation && typeof item.conjugation === 'object'
    && !Array.isArray(item.conjugation)
    && Object.values(item.conjugation).some((v) => typeof v === 'string' && v.trim())) {
    return true;
  }
  return false;
}

export function resolveVerbFromLernstudioItem(item?: Partial<LernstudioItem> | null): VerbEntry | null {
  if (!item) return null;
  if (item.verbEntry) return item.verbEntry;
  if (item.verbId) {
    const byId = getVerbById(item.verbId);
    if (byId) return byId;
  }
  if (item.german) {
    const byInf = getVerbByInfinitive(item.german);
    if (byInf) return byInf;
  }
  if (item.conjugation && typeof item.conjugation === 'object'
    && typeof item.german === 'string' && item.german.trim()) {
    // Synthesize a temporary VerbEntry from custom-edited conjugation table.
    // R23 R33: junk fields persisted verbatim ('[object Object]'
    // arabic, numeric forms, 'false' separable prefix) and a stored
    // B1 level was relabelled A1, slipping the A2 cap.
    const german = item.german.normalize('NFC').trim();
    const slot = (v: unknown): string => verbScalar(v);
    const conj = item.conjugation as unknown as Record<string, unknown>;
    const prefix = verbScalar(item.separablePrefix);
    const separablePrefix = prefix
      && !['false', 'no', 'off', '0', 'لا'].includes(prefix.toLowerCase())
      ? prefix : '';
    const classifications = Array.isArray(item.classifications)
      ? item.classifications.filter((c) => typeof c === 'string' && c.trim())
      : [];
    return {
      id: verbScalar(item.id) || `custom_${german.toLowerCase().replace(/\s+/g, '_')}`,
      infinitive: german,
      arabic: verbScalar(item.arabic),
      english: verbScalar(item.english) || undefined,
      level: (canonicalVerbLevel((item as any).level) || 'A1') as VerbEntry['level'],
      praesens: {
        ich: slot(conj.ich), du: slot(conj.du),
        er_sie_es: slot(conj.er_sie_es), wir: slot(conj.wir),
        ihr: slot(conj.ihr), sie_Sie: slot(conj.sie_Sie),
      },
      classifications: classifications.length > 0 ? classifications : ['regelmäßig'],
      isSeparable: Boolean(separablePrefix),
      ...(separablePrefix ? { separablePrefix } : {}),
      isReflexive: german.toLowerCase().startsWith('sich '),
      ...(verbScalar(item.preposition) ? { preposition: verbScalar(item.preposition) } : {}),
      exampleGerman: verbScalar(item.exampleSentenceGerman),
      exampleArabic: verbScalar(item.exampleSentenceArabic),
      topics: ['Alltag'],
      meta: {
        version: 'custom',
        verified: true,
        source: 'Teacher Custom Entry',
        conjugationPattern: 'regular'
      }
    };
  }
  return null;
}

/**
 * Single authoritative calculation of homework question count across vocab, verb, and mixed assignments.
 * Guarantees 20 verbs × 6 pronouns = 120 for verb_conjugation when no custom per-stage cap is supplied.
 */
export function calculateUnifiedHomeworkQuestionCount(options: {
  questionTypes: readonly HomeworkQuestionType[];
  questionTypeCounts?: Partial<Record<HomeworkQuestionType, number>>;
  vocabItemsCount: number;
  verbCount: number;
  grammarExercisesCount?: number;
  contentSource?: HomeworkContentSource;
}): number {
  const { questionTypes, questionTypeCounts = {}, grammarExercisesCount = 0 } = options;
  if (!Array.isArray(questionTypes) || questionTypes.length === 0) return 0;
  // R23 R7: NaN/Infinity counts made the displayed total NaN/Infinity.
  const safeCount = (n: unknown) =>
    typeof n === 'number' && Number.isFinite(n) ? Math.min(100000, Math.max(0, Math.floor(n))) : 0;
  const vocabItemsCount = safeCount(options.vocabItemsCount);
  const verbCount = safeCount(options.verbCount);
  const grammarCount = safeCount(grammarExercisesCount);

  const effectiveWordStageCount =
    vocabItemsCount > 0 ? vocabItemsCount : verbCount;

  let total = 0;
  for (const qt of questionTypes) {
    const custom = questionTypeCounts[qt];
    if (typeof custom === 'number' && Number.isFinite(custom) && custom > 0) {
      total += safeCount(custom);
      continue;
    }

    if (qt === 'verb_conjugation') {
      total += verbCount * 6;
    } else if (qt === 'verb_sentence') {
      total += verbCount;
    } else if (qt === 'grammar_exercise') {
      total += grammarCount;
    } else {
      total += effectiveWordStageCount;
    }
  }
  return total;
}

/**
 * Builds the German pronunciation string for Teacher Study & Teacher Mode flashcards.
 * For verbs, reads the infinitive followed by all 6 Präsens conjugations cleanly;
 * for non-verb items, returns the German word/phrase.
 */
export function buildTeacherStudySpeechText(
  item?: Partial<LernstudioItem> | null,
  explicitVerb?: VerbEntry | null
): string {
  if (!item) return '';
  // R23 R30: a STALE explicit verb (previous card) spoke its whole
  // conjugation for a different item; it only counts when it matches
  // this item by id or infinitive. Numeric conjugation fields crashed.
  const fold = (v: unknown) => typeof v === 'string'
    ? v.trim().normalize('NFC').toLowerCase()
        .replace(/^(der|die|das|sich)\s+/, '') : '';
  const explicitMatches = Boolean(explicitVerb) && (
    (item.verbId && explicitVerb!.id === item.verbId)
    || !fold(item.german)
    || fold(explicitVerb!.infinitive) === fold(item.german));
  const verb = (explicitMatches ? explicitVerb : null)
    || resolveVerbFromLernstudioItem(item);
  const conj = verb?.praesens || item.conjugation;
  const infinitive = (typeof verb?.infinitive === 'string' ? verb.infinitive
    : typeof item.german === 'string' ? item.german : '').trim();
  const field = (v: unknown) => typeof v === 'string' ? v.trim() : '';

  if (conj && infinitive) {
    const parts: string[] = [infinitive];
    const ich = field(conj.ich);
    const du = field(conj.du);
    const er = field(conj.er_sie_es);
    const wir = field(conj.wir);
    const ihr = field(conj.ihr);
    const sie = field(conj.sie_Sie);

    if (ich) parts.push(`ich ${ich}`);
    if (du) parts.push(`du ${du}`);
    if (er) parts.push(`er, sie, es ${er}`);
    if (wir) parts.push(`wir ${wir}`);
    if (ihr) parts.push(`ihr ${ihr}`);
    if (sie) parts.push(`sie ${sie}`);

    if (parts.length > 1) {
      return `${parts.join('. ')}.`;
    }
  }

  return (typeof item.german === 'string' ? item.german : '').trim();
}

