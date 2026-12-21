// Review20 army31 #1 / army-ui P2-1: translation values used to embed
// JS template syntax ("Keep Last ${cnt}") inside plain strings and t()
// returned them verbatim — one key was even persisted into payment
// notes. Values now carry {name} placeholders and t(key, params)
// interpolates them; a missing param renders as nothing, never as raw
// placeholder code.

export type TranslationParams = Record<string, string | number>;

export function interpolateTranslation(
  template: string,
  params?: TranslationParams,
): string {
  if (typeof template !== 'string') return '';
  // R18: {toString}/{constructor} resolved through the prototype
  // chain and leaked native function code to the screen; NaN/Infinity
  // params printed verbatim. Own, finite/string params only.
  let out = template.replace(/\{(\w+)\}/g, (_m, name: string) => {
    if (!params || !Object.prototype.hasOwnProperty.call(params, name)) return '';
    const value = params[name];
    return typeof value === 'string' ? value
      : typeof value === 'number' && Number.isFinite(value) ? String(value) : '';
  });
  // Defensive: a legacy value that still carries ${...} must never
  // reach the screen (or a saved record) as raw code.
  if (out.includes('${')) out = cleanLegacyPlaceholderText(out);
  return out.replace(/[ \t]{2,}/g, ' ').replace(/\(\s*\/\s*\)/g, '').trim();
}

// Identifiers that appeared in the leaked template strings. Only text
// containing one of these is rewritten, so a teacher note that happens
// to contain "${" for some other reason is left untouched.
const LEGACY_IDENTIFIERS = [
  'prorateModalItem',
  'selectedCategories',
  'ALL_BACKUP_CATEGORIES',
  'selectedRestoreCategories',
  'analysis.backupType',
  'presentCount',
  'student.documents',
  'selectedGroup',
  'lastScanTime',
  'getCategoryCount',
  'singleDeleteItemId',
  'cleanupResults',
  'selectedLesson',
  'lastSessionHwStatus',
  '${cnt}',
];

/**
 * Strip leaked `${...}` placeholder code from already-persisted text
 * (e.g. payment notes saved before the interpolation fix). The counts
 * the placeholder stood for are unrecoverable, so a parenthetical that
 * contained placeholders is removed whole; the rest of the note —
 * including any teacher text around it — is preserved.
 */
export function cleanLegacyPlaceholderText(text: string): string {
  if (!text || !text.includes('${')) return text;
  if (!LEGACY_IDENTIFIERS.some((id) => text.includes(id))) return text;
  let out = text.replace(/\([^()]*\$\{[^()]*\)/g, '');
  out = out.replace(/\$\{[^}]*\}/g, '');
  return out
    .replace(/\s+([.,;:!?،])/g, '$1')
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

export function cleanLegacyPlaceholderNote<T extends { notes?: string }>(
  record: T,
): T {
  if (!record || typeof record.notes !== 'string' || !record.notes.includes('${')) return record;
  const cleaned = cleanLegacyPlaceholderText(record.notes);
  return cleaned === record.notes ? record : { ...record, notes: cleaned };
}
