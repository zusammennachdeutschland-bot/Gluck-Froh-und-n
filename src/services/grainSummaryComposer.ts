/**
 * FREE Grain summary composer (2026-12-11).
 *
 * When a Grain AI summary arrives, compose a short, clean summary for the
 * lesson report — a title + 2–3 Arabic sentences "what was explained" +
 * homework — from Grain's OWN material only (AI summary / transcript
 * fragments / explicitly assigned homework). Never invents content: no
 * examples, grades, numbers or details that are not in the source text.
 *
 * Two paths, same output shape:
 *  1. AI (primary): one free-tier Gemini call through Firebase AI Logic
 *     (Flash-Lite, ~500 req/day, no billing card) via generateAiText().
 *  2. Deterministic (fallback): Arabic template sentences built ONLY from
 *     the topic / vocabulary / grammar / explicit-homework fragments the
 *     deterministic extractor already found. Used when AI is unavailable,
 *     quota-exhausted, offline, or its output fails validation — never
 *     blocks the report.
 *
 * If Grain has no usable summary yet (no AI summary, no transcript, no
 * fragments), both paths return `null` and the caller keeps the existing
 * rule-based title-only behaviour.
 *
 * This module is pure except for the injected `generateText` function, so
 * it is unit-testable without Firebase.
 */
import type { GrainComposedSummary } from '../types';
import { cleanGrainTitleLine } from './grainService';
import { generateAiText } from './aiLogicService';

export interface GrainComposerInput {
  /** Lesson/recording title (often "{Group} Lektion" — used only as a last resort). */
  title?: string;
  /** Grain AI summary text (English/German prose) — the primary source. */
  aiSummary?: string;
  /** Transcript excerpt (used only when there is no AI summary yet). */
  transcriptExcerpt?: string;
  /** Deterministic "what was covered" fragments (German sentences). */
  behandelteInhalte?: string[];
  /** New words with articles, e.g. "die Tafel". */
  vocabulary?: string[];
  /** Grammar topics named by Grain (explicit ones first). */
  grammarTopics?: string[];
  /** Activities/exercises mentioned in the lesson. */
  activities?: string[];
  /**
   * Homework text ONLY when the lesson explicitly assigned it
   * (assignmentKind 'explicitly_assigned_in_lesson'). Generic practice
   * suggestions must NOT be passed here — they would invent homework.
   */
  explicitHomework?: string | null;
}

export type GrainComposerGenerateText = (prompt: string) => Promise<string>;

const MAX_TITLE_CHARS = 80;
const MAX_EXPLAINED_CHARS = 600;
const MAX_HOMEWORK_CHARS = 200;

function cleanSentence(text: string): string {
  return String(text || '')
    .replace(/[*#_`>\[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function hasUsableSource(input: GrainComposerInput): boolean {
  return Boolean(
    (input.aiSummary || '').trim() ||
      (input.transcriptExcerpt || '').trim() ||
      (input.behandelteInhalte || []).some((s) => s.trim()) ||
      (input.vocabulary || []).length > 0 ||
      (input.grammarTopics || []).length > 0
  );
}

/**
 * Deterministic composer — no AI, no invention. Arabic template sentences
 * name ONLY the topic / words / grammar / activities actually present in
 * the source, plus the explicitly assigned homework (if any).
 */
export function composeGrainSummaryDeterministic(
  input: GrainComposerInput
): GrainComposedSummary | null {
  if (!hasUsableSource(input)) return null;

  const title =
    cleanGrainTitleLine(input.title || '') ||
    (input.grammarTopics || [])[0] ||
    '';
  const sentences: string[] = [];

  if (title) {
    sentences.push(`تم شرح ${title} في هذه الحصة.`);
  }
  const vocab = (input.vocabulary || []).filter(Boolean).slice(0, 3);
  if (vocab.length > 0) {
    sentences.push(`تعلّم الطلاب مفردات جديدة منها: ${vocab.join('، ')}.`);
  }
  const grammar = (input.grammarTopics || []).filter(Boolean).slice(0, 2);
  if (grammar.length > 0) {
    sentences.push(`تم شرح قاعدة ${grammar.join(' و')} وتطبيقها في أمثلة من الحصة.`);
  }
  const activities = (input.activities || []).filter(Boolean).slice(0, 2);
  if (activities.length > 0) {
    sentences.push(`وتدرّب الطلاب عليها من خلال: ${activities.map(cleanSentence).join('؛ ')}.`);
  }
  // Last resort when only a bare AI-summary/transcript exists and no
  // structured fragment could be named: one honest generic sentence that
  // names the topic only — never a fabricated detail.
  if (sentences.length === 0) {
    return null;
  }

  const explainedAr = sentences.slice(0, 3).join(' ');
  const homeworkAr = (input.explicitHomework || '').trim()
    ? cleanSentence(input.explicitHomework || '').slice(0, MAX_HOMEWORK_CHARS)
    : null;

  return {
    title: title.slice(0, MAX_TITLE_CHARS) || 'درس اللغة الألمانية',
    explainedAr: explainedAr.slice(0, MAX_EXPLAINED_CHARS),
    homeworkAr
  };
}

export function buildGrainSummaryPrompt(input: GrainComposerInput): string {
  const vocab = (input.vocabulary || []).filter(Boolean).slice(0, 12);
  const grammar = (input.grammarTopics || []).filter(Boolean).slice(0, 5);
  const covered = (input.behandelteInhalte || []).filter(Boolean).slice(0, 8);
  return [
    'أنت مساعد معلم لغة ألمانية. أمامك ملخص Grain لحصة ألمانية (قد يكون بالإنجليزية أو الألمانية) وبعض المقتطفات المستخرجة منها.',
    'اكتب ملخصاً قصيراً بالعربية من المادة التالية فقط — لا تضف أي مثال أو رقم أو درجة أو تفصيلة غير مذكورة فيها.',
    'أخرج JSON فقط بهذا الشكل بالضبط، بدون أي نص خارجه:',
    '{"title": "عنوان قصير للحصة (80 حرفاً كحد أقصى، بالعربية أو الألمانية)", "explainedAr": "جملتان أو ثلاث جمل قصيرة بالعربية تشرح ما تم شرحه في الحصة", "homeworkAr": "نص الواجب بالعربية إذا ذُكر واجب صراحةً في المادة، وإلا null"}',
    'قواعد صارمة:',
    '- استخدم فقط ما ورد في المادة أدناه. لا تخترع أمثلة أو كلمات أو قواعد أو أرقاماً.',
    '- الواجب: اكتبه فقط إذا ذُكر واجب صراحةً (Hausaufgabe / homework / واجب). إذا لم يُذكر، ضع null — لا تقترح واجباً من عندك.',
    '- إذا كانت المادة ضعيفة جداً ولا تكفي لجملتين، اكتب جملة واحدة صادقة بما هو موجود فقط.',
    '--- المادة ---',
    `العنوان: ${input.title || ''}`,
    `ملخص Grain: ${(input.aiSummary || '').trim() || '(لا يوجد ملخص بعد)'}`,
    ...(input.transcriptExcerpt?.trim()
      ? [`مقتطف من نص الحصة: ${input.transcriptExcerpt.trim().slice(0, 2000)}`]
      : []),
    ...(covered.length > 0 ? [`ما تم تناوله: ${covered.join(' | ')}`] : []),
    ...(vocab.length > 0 ? [`مفردات جديدة: ${vocab.join('، ')}`] : []),
    ...(grammar.length > 0 ? [`قواعد: ${grammar.join('، ')}`] : []),
    ...(input.explicitHomework?.trim() ? [`واجب مذكور صراحةً: ${input.explicitHomework.trim()}`] : [])
  ].join('\n');
}

function parseAiSummaryJson(raw: string): GrainComposedSummary | null {
  const cleaned = String(raw || '')
    .replace(/^```[a-zA-Z]*\s*$/gm, '')
    .replace(/```$/gm, '')
    .trim();
  let parsed: unknown;
  try {
    parsed = JSON.parse(cleaned);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object') return null;
  const obj = parsed as Record<string, unknown>;
  const title = cleanGrainTitleLine(String(obj.title || ''));
  const explainedAr = cleanSentence(String(obj.explainedAr || ''));
  if (!title || !explainedAr) return null;
  if (explainedAr.length < 20 || explainedAr.length > MAX_EXPLAINED_CHARS) return null;
  const homeworkRaw = obj.homeworkAr;
  const homeworkAr =
    typeof homeworkRaw === 'string' && homeworkRaw.trim()
      ? cleanSentence(homeworkRaw).slice(0, MAX_HOMEWORK_CHARS)
      : null;
  return { title: title.slice(0, MAX_TITLE_CHARS), explainedAr, homeworkAr };
}

/**
 * AI composer (primary). One free-tier Gemini call; any failure — quota,
 * App Check, offline, timeout, invalid JSON, thin/empty output — falls
 * back to the deterministic composer. Returns `null` only when Grain has
 * no usable source material at all.
 */
export async function composeGrainSummaryWithAi(
  input: GrainComposerInput,
  opts: { generateText?: GrainComposerGenerateText } = {}
): Promise<{ summary: GrainComposedSummary | null; source: 'ai' | 'deterministic' | null }> {
  if (!hasUsableSource(input)) {
    return { summary: null, source: null };
  }
  const generateText = opts.generateText ?? generateAiText;
  try {
    const raw = await generateText(buildGrainSummaryPrompt(input));
    const parsed = parseAiSummaryJson(raw);
    if (parsed) {
      return { summary: parsed, source: 'ai' };
    }
  } catch {
    // Any AI failure falls through to the deterministic composer below —
    // the report is never blocked.
  }
  const fallback = composeGrainSummaryDeterministic(input);
  return { summary: fallback, source: fallback ? 'deterministic' : null };
}

/**
 * Compose with AI first, deterministic fallback — the single entry point
 * for callers. Never throws: on any unexpected error it returns the
 * deterministic result (or null when there is nothing to compose from).
 */
export async function composeGrainSummary(
  input: GrainComposerInput,
  opts: { generateText?: GrainComposerGenerateText } = {}
): Promise<{ summary: GrainComposedSummary | null; source: 'ai' | 'deterministic' | null }> {
  try {
    return await composeGrainSummaryWithAi(input, opts);
  } catch {
    const fallback = composeGrainSummaryDeterministic(input);
    return { summary: fallback, source: fallback ? 'deterministic' : null };
  }
}

/**
 * Render a composed summary into the lesson report field ("ما تم شرحه"):
 * title line, blank line, the Arabic sentences, and — only when homework
 * was explicitly assigned — a homework line. Short, clean, no dump.
 */
export function formatComposedSummaryForReport(summary: GrainComposedSummary): string {
  const parts = [summary.title.trim(), summary.explainedAr.trim()];
  if (summary.homeworkAr?.trim()) {
    parts.push(`الواجب: ${summary.homeworkAr.trim()}`);
  }
  return parts.filter(Boolean).join('\n\n');
}
