/**
 * A4 (= B5): Grain summary → 'what was explained' field.
 *
 * Pure merge logic for pasting a Grain recording AI summary into the lesson
 * report's explanation field (`arabicTopicsExplained` / taughtToday).
 *
 * - Empty field → fill it with the summary.
 * - Field already has text → APPEND the summary after a blank-line separator.
 * - Never silently overwrites what the teacher wrote.
 * - Re-tapping after a successful insert is a no-op: if the field already
 *   contains the summary, nothing is added again.
 */

export type GrainSummaryInsertAction = 'filled' | 'appended' | 'unchanged';

export interface GrainSummaryInsertResult {
  text: string;
  action: GrainSummaryInsertAction;
}

/** Separator between the teacher's existing text and the appended summary. */
export const GRAIN_SUMMARY_SEPARATOR = '\n\n';

export function mergeGrainSummaryIntoExplanation(
  currentText: string,
  grainSummary: string
): GrainSummaryInsertResult {
  const summary = (grainSummary || '').trim();
  if (!summary) {
    return { text: currentText || '', action: 'unchanged' };
  }

  const current = (currentText || '').trim();
  if (!current) {
    return { text: summary, action: 'filled' };
  }

  // Already inserted (e.g. double-tap): do not duplicate the summary.
  if (current === summary || current.includes(summary)) {
    return { text: currentText, action: 'unchanged' };
  }

  return {
    text: `${current}${GRAIN_SUMMARY_SEPARATOR}${summary}`,
    action: 'appended'
  };
}
