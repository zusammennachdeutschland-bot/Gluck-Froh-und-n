import type { LernstudioSet } from '../types/lernstudio.js';
import { matchesGradeFilter } from '../utils/lernstudioTranslations.js';

// Central registry for the book-series folders (Lernstudio library).
// One folder per book series; each folder holds all its stages up to the
// A2 cap. An empty stage is shown as an empty state, never hidden; stages
// above the cap (B1.1/B1.2) get no folders. Sets without a series fall back
// to 'general' (builtin) or 'mine' (teacher-created) via getSetSeriesKey.

export type SeriesId =
  | 'sonnenschein'
  | 'dabei'
  | 'beste_freunde'
  | 'deutsch_profis'
  | 'schritte'
  | 'ping_pong'
  | 'herr_abdul_rahman'
  | 'general';

export const SERIES_IDS: SeriesId[] = [
  'sonnenschein',
  'dabei',
  'beste_freunde',
  'deutsch_profis',
  'schritte',
  'ping_pong',
  'herr_abdul_rahman',
  'general'
];

// R23 R29: Arabic-Indic/Persian digits in editions/folder ids
// ('grade٣', 'a١.١', 'grade_٣') orphaned sets from their stage folder.
const foldDigits = (v: string): string =>
  v.replace(/[٠-٩۰-۹]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10));
// 'grade 3' / 'Grade-10' / 'klasse_11' -> canonical folder id.
const normalizeFolderId = (v: unknown): string => {
  if (typeof v !== 'string' && typeof v !== 'number') return '';
  // R23 R32: separator-less 'grade5'/'klasse11' resolved to no
  // folder, so the expected-book row vanished for that grade.
  return foldDigits(String(v)).normalize('NFKC').trim().toLowerCase()
    .replace(/[\s-]+/g, '_')
    .replace(/^(?:grade|klasse)_?(\d+)$/, (m, n) =>
      n === '11' ? 'klasse_11' : `grade_${n}`);
};

/** Pseudo-series for the teacher's own sets ("مجموعاتي"). */
export const MINE_FOLDER_ID = 'mine';

export interface SeriesStage {
  id: string;
  labelAr: string;
  labelDe: string;
}

export interface SeriesMeta {
  id: SeriesId;
  nameAr: string;
  nameDe: string;
  color: string;
  publisher: string;
  ageGroup: string;
  maxLevel: 'A1' | 'A2';
  stages: SeriesStage[];
}

const CEFR_STAGES: SeriesStage[] = [
  { id: 'A1.1', labelAr: 'A1.1', labelDe: 'A1.1' },
  { id: 'A1.2', labelAr: 'A1.2', labelDe: 'A1.2' },
  { id: 'A2.1', labelAr: 'A2.1', labelDe: 'A2.1' },
  { id: 'A2.2', labelAr: 'A2.2', labelDe: 'A2.2' }
];

const SONNENSCHEIN_STAGES: SeriesStage[] = [1, 2, 3, 4, 5, 6].map((n) => ({
  id: `grade${n}`,
  labelAr: `جريد ${n}`,
  labelDe: `Klasse ${n}`
}));

export const SERIES_META: Record<SeriesId, SeriesMeta> = {
  sonnenschein: {
    id: 'sonnenschein',
    nameAr: 'Sonnenschein',
    nameDe: 'Sonnenschein',
    color: '#d97706',
    publisher: 'منهج مدرسي',
    ageGroup: 'جريد 1–6',
    maxLevel: 'A2',
    stages: SONNENSCHEIN_STAGES
  },
  dabei: {
    id: 'dabei',
    nameAr: 'Dabei!',
    nameDe: 'Dabei!',
    color: '#059669',
    publisher: 'Hueber',
    ageGroup: 'مراهقون',
    maxLevel: 'A2',
    stages: CEFR_STAGES
  },
  beste_freunde: {
    id: 'beste_freunde',
    nameAr: 'Beste Freunde',
    nameDe: 'Beste Freunde',
    color: '#2563eb',
    publisher: 'Hueber',
    ageGroup: 'مراهقون',
    maxLevel: 'A2',
    stages: CEFR_STAGES
  },
  deutsch_profis: {
    id: 'deutsch_profis',
    nameAr: 'Deutsch Profis',
    nameDe: 'Deutsch Profis',
    color: '#7c3aed',
    publisher: 'Klett',
    ageGroup: 'أطفال 8–12',
    maxLevel: 'A2',
    stages: CEFR_STAGES
  },
  // Menschen was removed 2026-12-01 (Abdo's decision, "شيلها"): it is an
  // adult Hueber book (16+) and the app is for kids. Do NOT re-add it.
  // Sets created before the removal with series 'menschen' are NOT deleted:
  // isSeriesId('menschen') is now false, so getSetSeriesKey falls them
  // back to 'mine' (teacher sets) / 'general' (builtin sets) and
  // sanitizeSeriesEdition maps them to 'general' — they stay reachable.
  schritte: {
    id: 'schritte',
    nameAr: 'Schritte',
    nameDe: 'Schritte',
    color: '#0d9488',
    publisher: 'كتاب الوزارة (مصر)',
    ageGroup: 'جريد 10',
    maxLevel: 'A2',
    stages: [{ id: 'grade10', labelAr: 'جريد 10', labelDe: 'Klasse 10' }]
  },
  ping_pong: {
    id: 'ping_pong',
    nameAr: 'Ping Pong',
    nameDe: 'Ping Pong',
    color: '#db2777',
    publisher: 'Klett',
    ageGroup: 'أطفال',
    maxLevel: 'A1',
    stages: [
      { id: 'vol1', labelAr: 'الجزء 1', labelDe: 'Band 1' },
      { id: 'vol2', labelAr: 'الجزء 2', labelDe: 'Band 2' },
      { id: 'vol3', labelAr: 'الجزء 3', labelDe: 'Band 3' }
    ]
  },
  // Course practice sets (Herr Abdul-rahman course, added 2026-12-04 — the SETS
  // half of Abdo's 2026-12-02 request; the portal half is the Learn tab).
  // NOT a book series: a folder for the course's own practice sets + grammar
  // cards (A1/A2 only, kids-safe). Stages are the CEFR levels themselves, so
  // the sets' edition ('A1'/'A2') is kept by sanitizeSeriesEdition.
  herr_abdul_rahman: {
    id: 'herr_abdul_rahman',
    nameAr: 'Herr Abdul-rahman',
    nameDe: 'Herr Abdul-rahman',
    color: '#1e3a8a',
    publisher: 'Herr Abdul-rahman',
    ageGroup: 'أطفال ومراهقون',
    maxLevel: 'A2',
    stages: [
      { id: 'A1', labelAr: 'A1', labelDe: 'A1' },
      { id: 'A2', labelAr: 'A2', labelDe: 'A2' }
    ]
  },
  general: {
    id: 'general',
    nameAr: 'المنهج العام',
    nameDe: 'Allgemeiner Lehrplan',
    color: '#64748b',
    publisher: '—',
    ageGroup: 'كل الأعمار',
    maxLevel: 'A2',
    stages: []
  }
};

export const SERIES_LIST: SeriesMeta[] = SERIES_IDS.map((id) => SERIES_META[id]);

export function isSeriesId(value: unknown): value is SeriesId {
  // R23 R26: padded/cased id failed here while getSetSeriesKey
  // canonicalised it — callers disagreed on the same set.
  return normalizeSeriesId(value) !== undefined;
}

/** R23 R17: imported/synced series ids arrive padded/cased (' Schritte ')
 * and orphaned the set into 'mine'. Canonicalise before lookup. */
function normalizeSeriesId(value: unknown): SeriesId | undefined {
  if (typeof value !== 'string') return undefined;
  // R23 R34: display names ('Beste Freunde'/'Dabei!'/'Ping Pong'),
  // fullwidth and ZWSP ids orphaned the set into 'mine'.
  const clean = value.normalize('NFKC')
    .replace(/[\u200b-\u200f\ufeff]/g, '')
    .trim().toLowerCase().replace(/[!！.]+$/g, '')
    .replace(/[\s-]+/g, '_');
  return (SERIES_IDS as string[]).includes(clean) ? (clean as SeriesId) : undefined;
}

/**
 * The folder a set belongs to. Explicit `series` wins; builtin sets without
 * one (older data) fall back to 'general', teacher sets without one to 'mine'.
 */
export function getSetSeriesKey(set: Partial<LernstudioSet> | null | undefined): string {
  if (!set) return 'general';
  const series = normalizeSeriesId(set.series);
  if (series) return series;
  const id = String(set.id || '').trim().toLowerCase();
  const origin = typeof set.contentOrigin === 'string'
    ? set.contentOrigin.trim().toLowerCase().replace(/[-_\s]+/g, '') : '';
  if (origin === 'builtin' || id.startsWith('curric_') || id.startsWith('set_def_')) {
    return 'general';
  }
  return MINE_FOLDER_ID;
}

export function getSetEdition(set: Partial<LernstudioSet> | null | undefined): string | undefined {
  if (!set) return undefined;
  // R23 R29: a numeric edition (2) read as no edition at all.
  const raw = typeof set.edition === 'string' ? set.edition
    : typeof set.edition === 'number' && Number.isFinite(set.edition) ? String(set.edition) : '';
  const ed = foldDigits(raw).trim();
  if (!ed) return undefined;
  // Team10 real 2026-12-22: a legacy/synced edition stored as 'a1.1'
  // or 'grade 3' never equalled its stage id ('A1.1'/'grade3'), so the
  // set showed in the book folder but vanished from its stage folder
  // (and the stage count missed it). Canonicalise known stage shapes;
  // unknown editions pass through untouched.
  const compact = ed.replace(/[\s_-]+/g, '');
  if (/^[a-z][12](\.[12])?$/i.test(compact)) return compact.toUpperCase();
  if (/^(grade|vol)\d+$/i.test(compact)) return compact.toLowerCase();
  return ed;
}

// ---- Grade folders (the "بالجريد" browsing mode) ----

export interface GradeFolder {
  id: string;
  labelAr: string;
  labelDe: string;
}

export const GRADE_FOLDERS: GradeFolder[] = [
  { id: 'grade_1', labelAr: 'جريد 1', labelDe: 'Klasse 1' },
  { id: 'grade_2', labelAr: 'جريد 2', labelDe: 'Klasse 2' },
  { id: 'grade_3', labelAr: 'جريد 3', labelDe: 'Klasse 3' },
  { id: 'grade_4', labelAr: 'جريد 4', labelDe: 'Klasse 4' },
  { id: 'grade_5', labelAr: 'جريد 5', labelDe: 'Klasse 5' },
  { id: 'grade_6', labelAr: 'جريد 6', labelDe: 'Klasse 6' },
  { id: 'grade_10', labelAr: 'جريد 10', labelDe: 'Klasse 10' },
  { id: 'klasse_11', labelAr: 'Klasse 11', labelDe: 'Klasse 11' },
  { id: 'general', labelAr: 'المنهج العام', labelDe: 'Allgemeiner Lehrplan' }
];

function gradeText(set: Partial<LernstudioSet>): string {
  // Team7: fold Arabic-Indic digits (١٠/١١) to ASCII so 'جريد ١٠'
  // folders match like 'جريد 10'.
  return `${set.grade || ''} ${set.title || ''} ${set.topic || ''}`
    .toLowerCase()
    // R23 R17: fold Persian digits (۱۰/۱۱) too, like matchesGradeFilter.
    .replace(/[٠-٩۰-۹]/g, (d) => String('٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹'.indexOf(d) % 10));
}

/** Does this set belong in the given grade folder? */
export function matchesGradeFolder(set: Partial<LernstudioSet>, gradeFolderId: string): boolean {
  gradeFolderId = normalizeFolderId(gradeFolderId);
  if (!gradeFolderId) return true;
  // R23 R17: an unknown folder id ('grade_7'/'junk') fell through to
  // matchesGradeFilter, whose PROGRAM_GRADES lookup could still match.
  if (!GRADE_FOLDERS.some((f) => f.id === gradeFolderId)) return false;
  if (!set || typeof set !== 'object') return false;
  if (gradeFolderId === 'general') {
    // Catch-all: sets that match no specific grade folder.
    return !['grade_1', 'grade_2', 'grade_3', 'grade_4', 'grade_5', 'grade_6', 'grade_10', 'klasse_11'].some((id) =>
      matchesGradeFolder(set, id)
    );
  }
  if (gradeFolderId === 'grade_10') {
    // Team7: digit boundary — 'Klasse 100' is not grade 10 (the
    // grade_1..6 path already guards this; 10/11 did not).
    return (
      getSetSeriesKey(set) === 'schritte' ||
      /(?:جريد|grade|klasse)[\s-]*10(?!\d)/.test(gradeText(set)) ||
      /(?<!\d)10\s*\.\s*(?:klasse|grade|جريد)/.test(gradeText(set))
    );
  }
  if (gradeFolderId === 'klasse_11') {
    return (
      /(?:klasse|grade|جريد)[\s-]*11(?!\d)/.test(gradeText(set)) ||
      /(?<!\d)11\s*\.\s*(?:klasse|grade|جريد)/.test(gradeText(set))
    );
  }
  // grade_1 .. grade_6 reuse the existing grade-filter logic.
  return matchesGradeFilter(set, gradeFolderId);
}

/**
 * Stages of a book that are relevant inside a grade folder. Grade-bound
 * series (Sonnenschein, Schritte) show only the matching stage; CEFR series
 * show all their stages (their stages are not grade-bound).
 */
export function stagesForBookInGrade(seriesId: string, gradeFolderId: string): SeriesStage[] {
  const cleanSeries = normalizeSeriesId(seriesId);
  const meta = cleanSeries ? SERIES_META[cleanSeries] : undefined;
  if (!meta) return [];
  const folder = normalizeFolderId(gradeFolderId);
  if (cleanSeries === 'sonnenschein') {
    const n = Number(folder.replace('grade_', ''));
    if (Number.isInteger(n) && n >= 1 && n <= 6) {
      return meta.stages.filter((s) => s.id === `grade${n}`);
    }
    // R23 R17: grade-bound book in a grade it does not serve (10/11)
    // showed all six stages; only the general folder shows them all.
    if (folder === 'grade_10' || folder === 'klasse_11') return [];
    return meta.stages;
  }
  if (cleanSeries === 'schritte') return meta.stages;
  return meta.stages;
}

/** Series that have at least one stage for the given grade folder. */
export function seriesExpectedInGrade(gradeFolderId: string): string[] {
  const folder = normalizeFolderId(gradeFolderId);
  if (/^grade_[1-6]$/.test(folder)) return ['sonnenschein'];
  if (folder === 'grade_10') return ['schritte'];
  if (folder === 'klasse_11') return ['dabei'];
  return [];
}

/** Validate a pasted/imported series+edition pair; returns cleaned values. */
export function sanitizeSeriesEdition(
  series: unknown,
  edition: unknown
): { series: SeriesId; edition?: string } {
  const cleanSeries: SeriesId = normalizeSeriesId(series) ?? 'general';
  const stages = SERIES_META[cleanSeries].stages;
  // R23 R9: AI/imported editions arrive as 'a1.1'/'Grade1'/'VOL1' and
  // were dropped, orphaning the set from its stage folder.
  // R23 R17: 'a1 .1' / 'grade 3' (spaced stage ids) were dropped.
  const editionKey =
    typeof edition === 'string' || typeof edition === 'number'
      ? foldDigits(String(edition)).trim().toLowerCase().replace(/[\s_-]+/g, '') : '';
  const matchedStage = editionKey
    ? stages.find((s) => s.id.toLowerCase().replace(/[\s_-]+/g, '') === editionKey)
    : undefined;
  const cleanEdition = matchedStage?.id;
  return { series: cleanSeries, ...(cleanEdition ? { edition: cleanEdition } : {}) };
}
