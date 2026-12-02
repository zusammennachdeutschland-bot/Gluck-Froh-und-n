// Host-mode gates for the Herr Abdul-rahman course inside the Gluck parent
// portal (Phase 1). Pure helpers — no DOM, no React — so they are unit
// testable under tsx. B1/B2 stay CLOSED unless the host opens them
// (host b1b2Open, always false in Phase 1).

export const COURSE_LEVELS = ['A1', 'A2', 'B1', 'B2'] as const;
export type CourseLevel = (typeof COURSE_LEVELS)[number];
export const OPEN_LEVELS_DEFAULT: CourseLevel[] = ['A1', 'A2'];

export type HostLang = 'ar' | 'de' | 'en';

export interface ER4Theme {
  theme?: string;
  accent?: string;
  fs?: string;
  ff?: string;
  lang?: HostLang;
}

export interface ER4Host {
  v?: number;
  studentId: string;
  studentName?: string;
  hideIdentityUi?: boolean;
  hideBrandBar?: boolean;
  hideMenu?: boolean;
  audioBase?: string;
  theme?: ER4Theme;
  initialLesson?: string;
  b1b2Open?: boolean;
}

export function isLevelOpen(level: string | undefined | null, b1b2Open?: boolean): boolean {
  if (level === 'A1' || level === 'A2') return true;
  if ((level === 'B1' || level === 'B2') && b1b2Open) return true;
  return false;
}

export function openLevels(b1b2Open?: boolean): CourseLevel[] {
  return b1b2Open ? [...COURSE_LEVELS] : [...OPEN_LEVELS_DEFAULT];
}

const LEVEL_RANK: Record<string, number> = { A1: 0, A2: 1, B1: 2, B2: 3 };

// Clamp any level to the highest OPEN level at or below it. Unknown or
// missing levels become A1 — a deep link or an old saved level must never
// land the child on a closed level.
export function capLevel(level: string | undefined | null, b1b2Open?: boolean): CourseLevel {
  const open = openLevels(b1b2Open);
  if (level && LEVEL_RANK[level] !== undefined) {
    const rank = LEVEL_RANK[level];
    for (let i = open.length - 1; i >= 0; i--) {
      if (LEVEL_RANK[open[i]] <= rank) return open[i];
    }
    return open[0];
  }
  return 'A1';
}

export function capPlacementLevel(level: string, b1b2Open?: boolean): CourseLevel {
  return capLevel(level, b1b2Open);
}

export function validHostLang(v: unknown): HostLang | null {
  return v === 'ar' || v === 'de' || v === 'en' ? v : null;
}

// Read + validate a raw window.__ER4_COURSE value. Returns null when there
// is no usable host identity (standalone mode).
export function readEr4Host(raw: unknown): ER4Host | null {
  if (!raw || typeof raw !== 'object') return null;
  const h = raw as Record<string, unknown>;
  if (typeof h.studentId !== 'string' || !h.studentId) return null;
  const host: ER4Host = { studentId: h.studentId };
  if (typeof h.studentName === 'string') host.studentName = h.studentName;
  if (typeof h.hideIdentityUi === 'boolean') host.hideIdentityUi = h.hideIdentityUi;
  if (typeof h.hideBrandBar === 'boolean') host.hideBrandBar = h.hideBrandBar;
  if (typeof h.hideMenu === 'boolean') host.hideMenu = h.hideMenu;
  if (typeof h.audioBase === 'string') host.audioBase = h.audioBase;
  if (typeof h.initialLesson === 'string' && h.initialLesson) host.initialLesson = h.initialLesson;
  if (typeof h.b1b2Open === 'boolean') host.b1b2Open = h.b1b2Open;
  if (typeof h.v === 'number') host.v = h.v;
  if (h.theme && typeof h.theme === 'object') {
    const t = h.theme as Record<string, unknown>;
    const theme: ER4Theme = {};
    if (typeof t.theme === 'string') theme.theme = t.theme;
    if (typeof t.accent === 'string') theme.accent = t.accent;
    if (typeof t.fs === 'string') theme.fs = t.fs;
    if (typeof t.ff === 'string') theme.ff = t.ff;
    const lang = validHostLang(t.lang);
    if (lang) theme.lang = lang;
    host.theme = theme;
  }
  return host;
}

export function parseSearchLessonId(search: string | null | undefined): string | null {
  if (!search) return null;
  try {
    const id = new URLSearchParams(search.startsWith('?') ? search : '?' + search).get('lesson');
    return id || null;
  } catch { return null; }
}

// Gluck routes in the hash: #/parent/<token>/learn?lesson=l351 —
// location.search is empty there, so the lesson id lives after the '?' in
// location.hash.
export function parseHashLessonId(hash: string | null | undefined): string | null {
  if (!hash) return null;
  const q = hash.indexOf('?');
  if (q < 0) return null;
  return parseSearchLessonId(hash.slice(q + 1));
}

export interface DeepLessonInput {
  initialLesson?: string | null;
  hash?: string | null;
  search?: string | null;
  lessonExists: (id: string) => boolean;
  lessonLevel: (id: string) => string | undefined;
  b1b2Open?: boolean;
}

// Deep-link resolution, in priority order: host initialLesson, then the
// ?lesson= in the hash, then ?lesson= in location.search. Unknown ids and
// closed-level lessons are refused (null).
export function resolveDeepLessonId(input: DeepLessonInput): string | null {
  const candidates = [input.initialLesson, parseHashLessonId(input.hash), parseSearchLessonId(input.search)];
  for (const id of candidates) {
    if (!id) continue;
    if (!input.lessonExists(id)) continue;
    if (!isLevelOpen(input.lessonLevel(id), input.b1b2Open)) continue;
    return id;
  }
  return null;
}

// Verb-browser levels the child may see in host mode (level gating only —
// the full denylist + low-confidence gloss handling is Phase 5).
export function openVerbLevels(b1b2Open?: boolean): string[] {
  return openLevels(b1b2Open);
}
