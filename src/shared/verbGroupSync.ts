import type { LernstudioLevel, LernstudioSet } from '../types/lernstudio';
import {
  buildLernstudioSetFromVerbs,
  BUILTIN_VERB_GROUPS_BY_ID,
  getVerbByInfinitive,
  resolveVerbsFromSelection,
  verbEntryToLernstudioItem,
  VERBS_BY_ID
} from './verbEngine';
import type { VerbEntry, VerbGroupDefinition } from './verbLibrary/verbTypes';

export const VERB_GROUP_SET_ID_PREFIX = 'vgrp_';

// R23 R21: the kids program caps at A2. Pickers hide B1-only groups,
// but a verb-group set hydrated from sync (custom group made before
// the cap, fork of the B1 CEFR group, another device) still carried
// B1 verbs into play/homework. Cap at this chokepoint: every
// conversion/hydration/creation path strips B1 verbs.
const normToken = (v: unknown): string => (typeof v === 'string' ? v.trim().toLowerCase() : '');
// R23 R29: a snapshot verb with level ' b1 '/'B2' (sync/import variant)
// passed the exact !=='B1' cap into play past A2.
const aboveA2 = (level: unknown): boolean =>
  ['b1', 'b2', 'c1', 'c2'].includes(normToken(level).replace(/[\s_-]+/g, ''));
const cappedVerbs = (verbs: readonly VerbEntry[]): VerbEntry[] =>
  (Array.isArray(verbs) ? verbs : []).filter((v) => v && !aboveA2(v.level));
const cleanId = (v: unknown): string =>
  typeof v === 'string' ? v.trim() : typeof v === 'number' && Number.isFinite(v) ? String(v) : '';
// R23 R29: padded verb ids from sync were dropped wholesale, and a
// bare-string verbIds crashed .filter.
const cappedVerbIds = (ids: unknown): string[] =>
  Array.from(new Set((Array.isArray(ids) ? ids : typeof ids === 'string' && ids.trim() ? [ids] : [])
    .map(cleanId)
    .filter((id) => {
      const v = id ? VERBS_BY_ID.get(id) : undefined;
      return Boolean(v) && !aboveA2(v!.level);
    })));
const flagTrue = (v: unknown): boolean =>
  v === true || v === 1 || ['true', 'yes', 'on', '1'].includes(normToken(v));
const textOr = (v: unknown, fallback = ''): string =>
  typeof v === 'string' && v.trim() ? v.trim()
  : typeof v === 'number' && Number.isFinite(v) ? String(v) : fallback;
// R23 R29: Arabic-digit / ISO updatedAt sorted as NaN and persisted raw.
const epochOr = (v: unknown, fallback: number): number => {
  if (typeof v === 'number' && Number.isFinite(v) && v > 0) return v;
  if (typeof v === 'string' && v.trim()) {
    const digits = v.trim().replace(/[٠-٩۰-۹]/g,
      (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10));
    const n = Number(digits);
    if (Number.isFinite(n) && n > 0) return n;
    const parsed = Date.parse(v);
    if (Number.isFinite(parsed) && parsed > 0) return parsed;
  }
  return fallback;
};

export function isVerbGroupSet(set?: Partial<LernstudioSet> | null): boolean {
  if (!set) return false;
  // R23 R24: padded/cased kind or id from sync skipped hydration, so
  // B1 verbs in the synced payload bypassed the A2 cap entirely.
  if (normToken(set.setKind) === 'verb_group') return true;
  if (typeof set.id === 'string' && set.id.trim().toLowerCase().startsWith(VERB_GROUP_SET_ID_PREFIX)) return true;
  return false;
}

export function hydrateVerbGroupSet(set: LernstudioSet): LernstudioSet {
  if (!isVerbGroupSet(set)) return set;
  const resolved = resolveVerbsFromSelection({
    verbIds: set.verbIds,
    fallbackVerbs: set.verbEntriesSnapshot
  });
  const verbs = cappedVerbs(resolved);
  if (verbs.length === 0) {
    // B1-only synced set: nothing playable may survive hydration,
    // including B1 items that arrived inside the synced payload.
    const items = (Array.isArray(set.items) ? set.items : []).filter((it: any) => {
      if (!it || typeof it !== 'object') return false;
      // R23 R29: a padded verbId missed the catalogue lookup, so the
      // B1 item survived hydration and stayed playable past A2; a
      // level-variant / infinitive-only B1 item did too.
      if (aboveA2(it.level)) return false;
      const v = VERBS_BY_ID.get(cleanId(it.verbId) || cleanId(it.id))
        || (typeof (it.infinitive || it.german) === 'string'
          ? getVerbByInfinitive((it.infinitive || it.german).trim()) : undefined);
      return !v || !aboveA2(v.level);
    });
    return items.length === (set.items?.length ?? 0) && resolved.length === 0
      ? set
      : { ...set, items, ...(Array.isArray(set.verbIds) ? { verbIds: cappedVerbIds(set.verbIds) } : {}) };
  }
  // C4: MERGE instead of replacing items wholesale. The derived items are
  // the base, but manual edits on an existing item (corrected Arabic,
  // emoji, example sentences) survive on top of the derived item — a P2P
  // re-hydration must never wipe the teacher's corrections.
  const derived = verbs.map((v) => verbEntryToLernstudioItem(v));
  // R23 R11: junk rows (null / non-object / numeric arabic) crashed
  // hydration of a synced set.
  const existingById = new Map(
    (Array.isArray(set.items) ? set.items : [])
      .filter((it: any) => it && typeof it === 'object' && cleanId(it.id))
      .map((it: any) => [cleanId(it.id), it])
  );
  const merged = derived.map((d) => {
    const existing = existingById.get(d.id);
    if (!existing) return d;
    const keepText = (edited?: unknown, fallback?: string) =>
      typeof edited === 'string' && edited.trim() ? edited : fallback;
    return {
      ...d,
      arabic: keepText(existing.arabic, d.arabic),
      ...(existing.emoji ? { emoji: existing.emoji } : {}),
      ...(existing.exampleSentenceGerman
        ? { exampleSentenceGerman: existing.exampleSentenceGerman }
        : {}),
      ...(existing.exampleSentenceArabic
        ? { exampleSentenceArabic: existing.exampleSentenceArabic }
        : {})
    };
  });
  return {
    ...set,
    ...(Array.isArray(set.verbIds) ? { verbIds: cappedVerbIds(set.verbIds) } : {}),
    items: merged
  };
}

export function verbGroupToLernstudioSet(
  group: VerbGroupDefinition,
  fallbackVerbs?: readonly VerbEntry[],
  options?: { compactForSync?: boolean }
): LernstudioSet {
  const verbs = cappedVerbs(
    resolveVerbsFromSelection({
      verbIds: group.verbIds,
      fallbackVerbs
    })
  );

  const levelCounts = new Map<LernstudioLevel, number>();
  for (const v of verbs) {
    levelCounts.set(v.level, (levelCounts.get(v.level) || 0) + 1);
  }
  let dominantLevel: LernstudioLevel = 'A1';
  let maxCount = -1;
  for (const [lvl, count] of levelCounts.entries()) {
    if (count > maxCount) {
      maxCount = count;
      dominantLevel = lvl;
    }
  }

  const base = buildLernstudioSetFromVerbs({
    id: cleanId(group.id) || group.id,
    title: textOr(group.titleDe, 'Verbgruppe'),
    titleAr: textOr(group.titleAr, textOr(group.titleDe, 'مجموعة أفعال')),
    verbs,
    level: dominantLevel,
    topic: group.category === 'topic' ? group.titleDe : 'Verbgruppe',
    createdByTeacherName: group.createdByTeacherName,
    createdByUid: group.createdByUid,
    basedOnBuiltinGroupId: group.basedOnBuiltinGroupId,
    setKind: 'verb_group',
    compactItems: options?.compactForSync ?? verbs.length > 150,
    includeEntriesSnapshot: false
  });

  return {
    ...base,
    description: textOr(group.descriptionAr) || textOr(group.descriptionDe),
    category: group.category,
    // R23 R29: deleted:'false' (sync string) deleted the whole set.
    deleted: flagTrue(group.deleted),
    createdAt: typeof group.createdAt === 'string' && group.createdAt.trim()
      ? group.createdAt : base.createdAt,
    updatedAt: epochOr(group.updatedAt, Date.now())
  };
}

export function lernstudioSetToVerbGroup(set: LernstudioSet): VerbGroupDefinition | null {
  // R23 R11: legacy archived:true / status archived|deleted sets were
  // still extracted as live verb groups (LernstudioView passes all sets).
  const tombstoneAt = (v: unknown) =>
    (typeof v === 'string' && v.trim().length > 0)
    || (typeof v === 'number' && Number.isFinite(v) && v > 0);
  // R23 R29: isDeleted/deletedAt/archivedAt tombstone spellings were
  // extracted as live, assignable verb groups.
  if (!set || !isVerbGroupSet(set) || flagTrue(set.deleted)
    || flagTrue((set as any).isDeleted) || flagTrue((set as any).archived)
    || flagTrue((set as any).isArchived)
    || tombstoneAt((set as any).deletedAt) || tombstoneAt((set as any).archivedAt)
    || ['archived', 'deleted', 'trash', 'removed'].includes(normToken((set as any).status))) return null;

  const resolvedIds =
    Array.isArray(set.verbIds) && set.verbIds.length > 0
      ? set.verbIds.map(cleanId).filter((id) => Boolean(VERBS_BY_ID.get(id)))
      : (Array.isArray(set.items) ? set.items : [])
          .map((item: any) => cleanId(item?.verbId) || cleanId(item?.id))
          .filter((id) => Boolean(VERBS_BY_ID.get(id)));

  return {
    id: cleanId(set.id) || set.id,
    titleDe: textOr(set.title, 'Verbgruppe'),
    titleAr: textOr(set.titleTranslations?.ar) || textOr(set.title, 'مجموعة أفعال'),
    descriptionAr: textOr(set.description) || textOr(set.descriptionTranslations?.ar) || undefined,
    category: 'custom',
    verbIds: cappedVerbIds(resolvedIds),
    isBuiltin: false,
    ...(set.basedOnBuiltinGroupId ? { basedOnBuiltinGroupId: set.basedOnBuiltinGroupId } : {}),
    ...(set.createdByTeacherName ? { createdByTeacherName: set.createdByTeacherName } : {}),
    ...(set.createdByUid ? { createdByUid: set.createdByUid } : {}),
    createdAt: typeof set.createdAt === 'string' ? set.createdAt : undefined,
    updatedAt: epochOr(set.updatedAt, 0) || undefined,
    deleted: flagTrue(set.deleted)
  };
}

export function extractVerbGroupsFromLernstudioSets(
  sets: readonly LernstudioSet[] = []
): VerbGroupDefinition[] {
  const groups: VerbGroupDefinition[] = [];
  const seen = new Set<string>();
  for (const s of Array.isArray(sets) ? sets : []) {
    const parsed = lernstudioSetToVerbGroup(s);
    // R23 R29: the same group twice in a synced list (padded-id twin)
    // was extracted twice into the picker.
    if (parsed && !seen.has(parsed.id)) { seen.add(parsed.id); groups.push(parsed); }
  }
  return groups.sort((a, b) => epochOr(b.updatedAt, 0) - epochOr(a.updatedAt, 0));
}

export function createCustomVerbGroup(options: {
  titleDe: string;
  titleAr?: string;
  descriptionAr?: string;
  verbIds: readonly string[];
  teacherName: string;
  teacherUid?: string;
  basedOnBuiltinGroupId?: string;
}): VerbGroupDefinition {
  const uniqueIds = cappedVerbIds(options.verbIds);
  const now = Date.now();
  const rand = Math.random().toString(36).slice(2, 7);
  return {
    id: `${VERB_GROUP_SET_ID_PREFIX}${now}_${rand}`,
    titleDe: textOr(options.titleDe, 'Verbgruppe'),
    titleAr: textOr(options.titleAr) || textOr(options.titleDe, 'مجموعة أفعال'),
    ...(textOr(options.descriptionAr) ? { descriptionAr: textOr(options.descriptionAr) } : {}),
    category: 'custom',
    verbIds: uniqueIds,
    isBuiltin: false,
    ...(cleanId(options.basedOnBuiltinGroupId)
      ? { basedOnBuiltinGroupId: cleanId(options.basedOnBuiltinGroupId) }
      : {}),
    createdByTeacherName: textOr(options.teacherName) || 'المعلم',
    ...(cleanId(options.teacherUid) ? { createdByUid: cleanId(options.teacherUid) } : {}),
    createdAt: new Date(now).toISOString(),
    updatedAt: now,
    deleted: false
  };
}

/**
 * Forks any built-in group non-destructively so teacher edits never overwrite the original
 * built-in library and remain synced across all teachers with `createdByTeacherName`.
 */
export function forkBuiltinVerbGroup(options: {
  builtinGroupId: string;
  titleDe?: string;
  titleAr?: string;
  verbIds?: readonly string[];
  addVerbIds?: readonly string[];
  removeVerbIds?: readonly string[];
  teacherName: string;
  teacherUid?: string;
}): VerbGroupDefinition {
  // R23 R29: a padded builtin id threw 'not found'; padded remove ids
  // silently removed nothing.
  const builtin = BUILTIN_VERB_GROUPS_BY_ID.get(cleanId(options?.builtinGroupId));
  if (!builtin) {
    throw new Error(`Built-in verb group not found: ${options?.builtinGroupId}`);
  }
  const idList = (v: unknown): string[] =>
    (Array.isArray(v) ? v : typeof v === 'string' && v.trim() ? [v] : []).map(cleanId).filter(Boolean);
  let nextIds = options.verbIds ? idList(options.verbIds) : [...builtin.verbIds];
  const removeSet = new Set(idList(options.removeVerbIds));
  if (removeSet.size > 0) nextIds = nextIds.filter((id) => !removeSet.has(cleanId(id)));
  nextIds = [...nextIds, ...idList(options.addVerbIds)];

  return createCustomVerbGroup({
    titleDe: options.titleDe || `${builtin.titleDe} (نسخة معدّلة)`,
    titleAr: options.titleAr || `${builtin.titleAr} (نسخة معدّلة)`,
    descriptionAr: builtin.descriptionAr,
    verbIds: nextIds,
    teacherName: options.teacherName,
    teacherUid: options.teacherUid,
    basedOnBuiltinGroupId: builtin.id
  });
}

export function updateCustomVerbGroup(
  group: VerbGroupDefinition,
  updates: {
    titleDe?: string;
    titleAr?: string;
    descriptionAr?: string;
    verbIds?: readonly string[];
    editedByTeacherName?: string;
  }
): VerbGroupDefinition {
  if (flagTrue(group?.isBuiltin)) {
    throw new Error('Cannot mutate a built-in verb group directly. Fork it with forkBuiltinVerbGroup instead.');
  }

  const nextVerbIds = updates.verbIds
    ? cappedVerbIds(updates.verbIds)
    : cappedVerbIds(group.verbIds);

  return {
    ...group,
    ...(updates.titleDe !== undefined ? { titleDe: textOr(updates.titleDe, group.titleDe) } : {}),
    ...(updates.titleAr !== undefined ? { titleAr: textOr(updates.titleAr, group.titleAr) } : {}),
    ...(updates.descriptionAr !== undefined
      ? { descriptionAr: textOr(updates.descriptionAr) }
      : {}),
    verbIds: nextVerbIds,
    ...(textOr(updates.editedByTeacherName)
      ? { createdByTeacherName: textOr(updates.editedByTeacherName) }
      : {}),
    updatedAt: Date.now()
  };
}
