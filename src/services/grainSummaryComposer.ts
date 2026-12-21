import { isLiveActiveRecord } from '../utils/studentGroupGuards'; // Round33
/**
 * AI lecture summary for the lesson report — REBUILT 2026-12-11.
 *
 * Abdo re-scoped the lesson report (screenshot 2026-12-11 14:56 EET,
 * Akkusativ Grade 8): the shown explanation/homework text was WRONG —
 * regex-extracted fragments and preset chips, not what was taught.
 * His order: wipe everything related to what-was-explained (الشرح) and
 * homework in the lesson report — title-picker choices, the composed-
 * summary merge, preset chips, any auto-fill — and rebuild from scratch.
 *
 * The ONLY way explanation/homework get filled now is this module:
 * one free-tier Gemini call (Firebase AI Logic, via generateAiText())
 * that reads the WHOLE Grain lecture — the full AI summary, the full
 * transcript and the template sections — and writes, in Arabic:
 *   (1) what was actually explained in the lesson, grounded in the
 *       lecture material only, and
 *   (2) the homework underneath it ONLY if the AI can find an explicitly
 *       assigned homework in the lecture — otherwise homeworkAr is null
 *       and the card shows the honest "لم يُذكر واجب في المحاضرة".
 * Never invented: no examples, grades, numbers or details that are not
 * in the lecture material or the teacher's own evaluation (below).
 *
 * Personalization (Abdo 2026-12-11): the summary is smart about the
 * group and about the teacher's own judgement —
 *   - participants: a GROUP lesson says "الطلاب"; a SOLO lesson uses
 *     the boy's name. The participant list/count goes into the prompt.
 *   - teacher's per-student evaluation: the rating/assessment he gives
 *     in the report (level + skill scores + his note) goes into the
 *     prompt too, so the wording fits how that student performed —
 *     solo: woven into the summary with his name; group: one short
 *     sentence per evaluated student. Only the evaluation he actually
 *     entered is used; nothing is inferred about a student he did not
 *     evaluate.
 *
 * AI-only. There is NO deterministic/template fallback any more: the
 * old template sentences ("تم شرح X…") were exactly the kind of
 * synthesised text Abdo rejected. Any AI failure — quota, App Check,
 * offline, timeout, invalid JSON, thin output — returns null, and the
 * report stays manual-only. Nothing is ever auto-applied: Abdo reviews
 * the summary card and applies it with one tap, or writes manually.
 *
 * TITLE PICKER (Abdo 2026-12-11 17:02 EET, screenshot Adam/Saif/Jahia/
 * Farida Grade 4): the long summary text was STILL landing in the
 * "Behandelter Stoff" report field — he does NOT want to see that long
 * text in the report at all. What he wants instead: the AI finds a
 * TITLE for what was explained in the lesson, in German, and offers
 * several short German title options to choose from. So the same single
 * Gemini call now also returns `titlesDe` — 8 short German titles for
 * what was taught (from the lecture material only, no homework inside
 * any title). The picker shows them as tap options; tapping one writes
 * ONLY that German title into "Behandelter Stoff" — no long text, no
 * homework line. The summary card stays as a preview only; its
 * one-tap "add the whole summary to the report" button is GONE (that
 * was the vector that put the long text in the field). The homework
 * field is never touched by a title tap — Abdo said the homework part
 * is fine as-is.
 *
 * HOMEWORK PICKER + CARD DECLUTTER (Abdo 2026-12-11 19:40 EET,
 * screenshot Jungen 5C Grade 5): the title picker works, but the long
 * summary paragraph was STILL displayed at the top of the Grain card
 * (Arabic explanation + "Hausaufgabe: ..." paragraph above the title
 * options) — he wants that paragraph GONE. The card now shows ONLY
 * the pickers: German title options + homework options. And the SAME
 * single Gemini call now also returns `homeworkOptionsAr` — short
 * Arabic homework options, one per homework actually assigned in the
 * lecture (same style as the title options). Tapping one writes ONLY
 * that homework into "Nächste Hausaufgabe". If the lecture assigned
 * no homework the AI returns [] and the picker shows the honest
 * "لم يُذكر واجب في المحاضرة" line — never an invented homework.
 * `homeworkAr` on the summary is now DERIVED from the options
 * (joined with '؛ '), so the retained pure helpers
 * (formatLectureSummaryForReport / applyLectureSummaryToReport) keep
 * working unchanged — but they still have NO UI caller: the long text
 * is never displayed on the card and never written into any report
 * field. The title/explainedAr fields are still composed (the parser
 * still validates them) but are no longer rendered anywhere in the
 * report UI. The "personalize" re-run button is gone with the
 * paragraph it re-worded — evaluations still feed the initial compose.
 *
 * This module is pure except for the injected `generateText` function,
 * so it is unit-testable without Firebase.
 */
import type { GrainComposedSummary, Lesson, Student, StudentSessionPerformance } from '../types';
import { generateAiText } from './aiLogicService';

export interface LectureTemplateSection {
  title: string;
  content: string;
}

/** One student's evaluation, exactly as the teacher entered it in the report. */
export interface LectureStudentEvaluation {
  /** Student's name, as shown in the report. */
  name: string;
  /** Short Arabic evaluation text (level + skill scores + teacher note). */
  evaluationAr: string;
}

export interface LectureSummaryInput {
  /** Lesson/recording title (context only — never presented as content). */
  title?: string;
  /** Grain AI summary text, FULL (English/German prose) — a primary source. */
  aiSummary?: string;
  /** FULL lecture transcript (may be long — capped only by a safety bound). */
  transcript?: string;
  /** Grain AI template sections (objectives / key points / etc.). */
  templateSections?: LectureTemplateSection[];
  /**
   * Lesson participants, in report order. 1 name = solo lesson (the
   * summary uses his name); 2+ = group lesson (the summary says
   * "الطلاب"); empty = unknown (the summary says "الطلاب").
   */
  participants?: string[];
  /**
   * The teacher's own per-student evaluations from the report, if he
   * has entered any yet. Only these are used for personalization —
   * never an inferred judgement.
   */
  studentEvaluations?: LectureStudentEvaluation[];
}

export type LectureSummaryGenerateText = (prompt: string) => Promise<string>;

const MAX_TITLE_CHARS = 80;
const MAX_EXPLAINED_CHARS = 600;
/** German title options for "Behandelter Stoff": 3–8 titles, 2–8 words each. */
const MIN_TITLE_OPTIONS = 3;
const MAX_TITLE_OPTIONS = 8;
const MAX_TITLE_OPTION_WORDS = 8;
const TITLE_OPTION_HOMEWORK_WORDS = ['hausaufgabe', 'homework', 'واجب', 'aufgabe:'];
/**
 * Arabic homework options for "Nächste Hausaufgabe": 1–8 options in
 * Egyptian Arabic (Abdo 2026-12-12: homework is written in Egyptian
 * Arabic, and he wants as many options as the title picker), each one
 * specific homework actually assigned in the lecture, max 150 chars.
 * When the lecture assigned one homework, the extra options are
 * phrasing variants of that SAME homework — never a different,
 * invented one. When it assigned several, each one is covered.
 */
const MAX_HOMEWORK_OPTIONS = 8;
const MAX_HOMEWORK_OPTION_CHARS = 150;
/** "No homework" statements the model might put in the options list — a
 *  non-homework line must never become a tappable homework option. */
const HOMEWORK_OPTION_NO_HOMEWORK_WORDS = [
  'لم يذكر',
  'لا يوجد واجب',
  'لا واجب',
  'مفيش واجب',
  'ما فيش واجب',
  'no homework',
  'keine hausaufgabe'
];

/** Strip Arabic diacritics/tatweel so 'لم يُذكر' and the plain spelling
 *  models actually write ('لم يذكر واجب في المحاضرة') match the same
 *  no-homework filter (army22 #1 neighbour). */
function stripArabicDiacritics(text: string): string {
  return text.replace(/[\u064B-\u0652\u0670\u0640]/g, '');
}
/**
 * Safety bound for the transcript in the prompt (chars). A 60-minute
 * lesson transcript is far below this; the bound only guards against a
 * pathological payload. The WHOLE lecture is sent up to this bound —
 * never a 4000-char excerpt.
 */
const MAX_TRANSCRIPT_CHARS = 60000;
const MAX_AI_SUMMARY_CHARS = 12000;
// FIX165-I (team22 P3): template sections were the one unbounded
// prompt input — cap each section and their joined total.
const MAX_TEMPLATE_SECTION_CHARS = 4000;
const MAX_TEMPLATE_SECTIONS_TOTAL_CHARS = 12000;

function cleanSentence(text: string): string {
  return String(text || '')
    .replace(/[*#_`>\[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function hasUsableSource(input: LectureSummaryInput): boolean {
  return Boolean(
    (input.aiSummary || '').trim() ||
      (input.transcript || '').trim() ||
      (input.templateSections || []).some((s) => (s.content || '').trim())
  );
}

function cleanGrainTitleLineLocal(text: string): string {
  return cleanSentence(text).slice(0, MAX_TITLE_CHARS);
}

/**
 * Participant instruction for the prompt: solo → the boy's name,
 * group/unknown → "الطلاب". The names themselves are passed so the model
 * uses the real name, never a placeholder.
 */
export function buildParticipantInstruction(participants: string[]): string {
  // CROSS165-X4: prompt inputs beside the capped template sections
  // were unbounded — cap names/count like every other prompt input.
  // Round8: the same student listed twice (duplicate record) read
  // as a group lesson, and a name carrying newlines could inject
  // prompt lines. Dedupe case-insensitively, flatten controls.
  const seenNames = new Set<string>();
  const names = (participants || [])
    .map((n) => String(n || '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 80))
    .filter((n) => {
      if (!n) return false;
      const key = n.toLowerCase();
      if (seenNames.has(key)) return false;
      seenNames.add(key);
      return true;
    })
    .slice(0, 40);
  if (names.length === 1) {
    return `الحصة فردية لطالب واحد اسمه «${names[0]}» — اكتب الملخص باسمه (مثال: «شرح ${names[0]}…» أو «تدرّب ${names[0]} على…») ولا تستخدم كلمة «الطلاب» أبداً.`;
  }
  if (names.length > 1) {
    return `حصة جماعية فيها ${names.length} طلاب (${names.join('، ')}) — استخدم كلمة «الطلاب» في الملخص ولا تذكر أسماء فردية في جمل الشرح.`;
  }
  return 'استخدم كلمة «الطلاب» في الملخص.';
}

/** Prompt section for the teacher's per-student evaluations (if any). */
function buildEvaluationSection(evaluations: LectureStudentEvaluation[]): string[] {
  const list = (evaluations || [])
    .filter((e) => e && e.name?.trim() && e.evaluationAr?.trim())
    .slice(0, 40);
  if (list.length === 0) return [];
  const lines = list.map(
    // Round8: flatten newlines/controls in the name label so it
    // cannot forge extra prompt lines (evaluation text itself is
    // the teacher's own words and stays as entered).
    (e) => `- ${e.name.replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 80)}: ${e.evaluationAr.trim().slice(0, 1000)}`
  );
  const solo = list.length === 1;
  return [
    '--- تقييم المعلم للطالب (من التقرير نفسه، وهو رأي المعلم لا استنتاج) ---',
    ...lines,
    solo
      ? 'صِغ جمل الشرح بما يناسب أداء هذا الطالب كما ورد في تقييم المعلم أعلاه، باسمه — مثلاً لو كان ممتازاً وضّح أنه أتقن ما شُرح، ولو كان يحتاج دعماً وضّح ما يحتاج تقويته — دون أن تخترع درجة أو تفصيلة غير مذكورة في التقييم.'
      : 'أضف بعد جمل الشرح جملة قصيرة واحدة لكل طالب مذكور أعلاه، باسمه، توضح كيف كان أداؤه حسب تقييم المعلم — دون أن تخترع درجة أو تفصيلة غير مذكورة في التقييم.'
  ];
}

/**
 * Bound the combined transcript for the prompt. Parts are joined
 * part 1 -> part 2 -> ..., and the homework is assigned at the END
 * (usually in the last part), so a plain head slice could cut exactly
 * the homework-bearing tail when part 1 alone is huge (Abdo
 * 2026-12-18 regenerate). Over the bound, keep the head (what was
 * explained) AND the tail (homework), dropping only the middle.
 */
export function boundLectureTranscript(transcript: string): string {
  const text = String(transcript || '').trim();
  if (text.length <= MAX_TRANSCRIPT_CHARS) return text;
  const marker = '\n[…حُذف جزء من منتصف النص لطوله…]\n';
  const budget = MAX_TRANSCRIPT_CHARS - marker.length;
  const headChars = Math.floor(budget * 0.7);
  const tailChars = budget - headChars;
  return `${text.slice(0, headChars)}${marker}${text.slice(text.length - tailChars)}`;
}

export function buildLectureSummaryPrompt(input: LectureSummaryInput): string {
  const transcript = boundLectureTranscript(input.transcript || '');
  const aiSummary = (input.aiSummary || '').trim().slice(0, MAX_AI_SUMMARY_CHARS);
  const sections: Array<{ title: string; content: string }> = [];
  let sectionsBudget = MAX_TEMPLATE_SECTIONS_TOTAL_CHARS;
  for (const s of input.templateSections || []) {
    const content = (s.content || '').trim();
    if (!content || sectionsBudget <= 0) continue;
    const capped = content.slice(
      0,
      Math.min(MAX_TEMPLATE_SECTION_CHARS, sectionsBudget)
    );
    sections.push({
      // Round14: section title is one prompt line, like the lesson
      // title — newlines in it forged extra prompt instructions.
      title: String(s.title || '').replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 200),
      content: capped.length < content.length ? `${capped}\n[…حُذف باقي القسم لطوله…]` : capped
    });
    sectionsBudget -= capped.length;
  }
  return [
    'أنت مساعد معلم لغة ألمانية. أمامك محاضرة ألمانية كاملة من Grain: ملخصها، ونصّها الكامل، وأقسامها.',
    'اكتب ملخصاً قصيراً بالعربية مما شُرح فعلاً في المحاضرة — من المادة التالية فقط، لا تضف أي مثال أو رقم أو درجة أو تفصيلة غير مذكورة فيها.',
    'أخرج JSON فقط بهذا الشكل بالضبط، بدون أي نص خارجه:',
    '{"title": "عنوان قصير للحصة (80 حرفاً كحد أقصى، بالعربية أو الألمانية)", "explainedAr": "جملتان أو ثلاث جمل قصيرة بالعربية تشرح ما تم شرحه في الحصة", "homeworkOptionsAr": ["حتى 8 خيارات قصيرة بالعربية المصرية للواجب الذي ذُكر فعلاً في المحاضرة — كل خيار واجب واحد محدد (مثال: «حلّ تمارين صفحة 12») — وإذا لم يُذكر واجب ضع []"], "titlesDe": ["8 عناوين قصيرة بالألمانية لما شُرح في الحصة، كل عنوان من كلمتين إلى 8 كلمات، مختلفة عن بعضها، محددة بمحتوى الحصة فعلاً"]}',
    'قواعد صارمة:',
    '- استخدم فقط ما ورد في المحاضرة أدناه. لا تخترع أمثلة أو كلمات أو قواعد أو أرقاماً.',
    '- عناوين titlesDe: 8 عناوين بالألمانية فقط، قصيرة (2–8 كلمات لكل عنوان)، كل عنوان يسمّي ما شُرح فعلاً في الحصة — موضوع الدرس أو المهارة — بدون ذكر الواجب أو كلمة Hausaufgabe أو أسماء الطلاب، وبدون جمل كاملة. مثال: "Die Schulfächer und die Verben". موضوع قواعد (Grammatik) لا يظهر في أي عنوان إلا إذا كانت الحصة نفسها حصة قواعد فعلاً وذُكرت القاعدة صراحةً في المحاضرة — لا تستنتج قاعدة من كلمات عادية وردت في الدرس.',
    '- الواجب (homeworkOptionsAr): حتى 8 خيارات، مكتوبة بالعربية المصرية (العامية المصرية زي ما المعلم بيكلم أولياء الأمور — مثال: «حلّ تمارين صفحة 12 واكتب الكلمات الجديدة 3 مرات»)، مش بالفصحى. كل خيار واجب واحد محدد ذُكر صراحةً في المحاضرة (Hausaufgabe / homework / واجب / حل صفحة …) في جملة قصيرة واحدة. إذا ذُكر أكثر من واجب، غطّي كل واحد فيهم. وإذا ذُكر واجب واحد بس، ادّي كذا صياغة مختلفة لنفس الواجب ده — من غير ما تخترع واجب تاني. إذا لم يُذكر أي واجب، ضع [] — لا تقترح واجباً من عندك أبداً.',
    '- إذا كانت المادة ضعيفة جداً ولا تكفي لجملتين، اكتب جملة واحدة صادقة بما هو موجود فقط.',
    `- ${buildParticipantInstruction(input.participants || [])}`,
    '--- المحاضرة ---',
    // Round8: title is one prompt line — flatten controls/newlines.
    `العنوان: ${String(input.title || '').replace(/[\u0000-\u001f\u007f]+/g, ' ').slice(0, 300)}`,
    `ملخص Grain: ${aiSummary || '(لا يوجد ملخص بعد)'}`,
    ...(sections.length > 0
      ? sections.map((s) => `قسم «${s.title}»: ${s.content}`)
      : []),
    ...(transcript ? [`نص المحاضرة الكامل:\n${transcript}`] : []),
    ...buildEvaluationSection(input.studentEvaluations || [])
  ].join('\n');
}

function parseLectureSummaryJson(raw: string): GrainComposedSummary | null {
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
  const title = cleanGrainTitleLineLocal(String(obj.title || ''));
  const explainedRaw = cleanSentence(String(obj.explainedAr || ''));
  // army22 #1: title/explainedAr are NOT rendered or written anywhere
  // since the card declutter — only titlesDe + homeworkOptionsAr are.
  // An out-of-bounds unused field must degrade that field, never veto
  // the whole picker. Overlong explainedAr is truncated to the cap;
  // a missing/short one degrades to '' (format helper filters empties).
  const explainedAr =
    explainedRaw.length >= 20 ? explainedRaw.slice(0, MAX_EXPLAINED_CHARS) : '';
  const homeworkRaw = obj.homeworkAr;
  // Homework options for "Nächste Hausaufgabe" (Abdo 2026-12-11 19:40
  // EET): the same call now returns `homeworkOptionsAr` — one short
  // Arabic option per homework actually assigned in the lecture. The
  // legacy `homeworkAr` single string is still accepted as one option,
  // so an older-shaped model answer keeps working. `homeworkAr` is
  // DERIVED from the options (joined), never a second source of truth:
  // null when the lecture assigned no homework. Invalid/missing
  // options never fail the summary — the picker then shows the honest
  // "no homework" line and the homework field stays untouched.
  const homeworkOptionsAr = parseLectureHomeworkOptions(
    obj.homeworkOptionsAr !== undefined ? obj.homeworkOptionsAr : homeworkRaw
  );
  const homeworkAr =
    homeworkOptionsAr.length > 0 ? homeworkOptionsAr.join('؛ ') : null;
  // German title options for the report field (same AI call, no extra
  // quota). Invalid/missing options never fail the summary — the picker
  // then shows no options and the report stays manual for the title.
  const titlesDe = parseLectureTitleOptions(obj.titlesDe);
  // Nothing usable at all (no picker options and no summary text) is
  // still an honest null — never an empty card.
  if (titlesDe.length === 0 && homeworkOptionsAr.length === 0 && !explainedAr) return null;
  return { title: title.slice(0, MAX_TITLE_CHARS), explainedAr, homeworkAr, homeworkOptionsAr, titlesDe };
}

/**
 * Validate the AI's German title options for "Behandelter Stoff"
 * (Abdo 2026-12-11: short German titles to choose from, nothing else
 * in the report field). Returns 3–8 distinct titles, or [] when the
 * model returned nothing usable — never a synthesised fallback. A title
 * is rejected when it is too short/long, has too many words, mentions
 * homework, or duplicates another option.
 */
export function parseLectureTitleOptions(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    // FIX165-I (team22 P3): validate the UNtruncated title — slicing
    // first let a 9-word title pass cut mid-word; Arabic-script
    // titles are not German titles and never enter the report field.
    // Round14: non-string items stringified to "[object Object]" /
    // "123456" and passed as German titles into the report field.
    if (typeof item !== 'string') continue;
    const title = cleanSentence(item);
    if (title.length < 3 || title.length > MAX_TITLE_CHARS) continue;
    if (/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(title)) continue;
    const words = title.split(/\s+/).filter(Boolean);
    if (words.length < 2 || words.length > MAX_TITLE_OPTION_WORDS) continue;
    const lowered = title.toLowerCase();
    if (TITLE_OPTION_HOMEWORK_WORDS.some((w) => lowered.includes(w))) continue;
    // Team26: "Die Schule." and "Die Schule" are one option, not two.
    const key = lowered.replace(/[.!?؟:;،]+$/, '').trim();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(title);
    if (out.length >= MAX_TITLE_OPTIONS) break;
  }
  return out.length >= MIN_TITLE_OPTIONS ? out : [];
}

/**
 * Compose the lecture summary with the AI (the ONLY composer now).
 * One free-tier Gemini call; any failure — quota, App Check, offline,
 * timeout, invalid JSON, thin/empty output — returns null, never a
 * synthesised fallback. Returns null without calling the model when
 * Grain has no usable lecture material at all.
 */
export async function composeLectureSummary(
  input: LectureSummaryInput,
  opts: { generateText?: LectureSummaryGenerateText } = {}
): Promise<{ summary: GrainComposedSummary | null; source: 'ai' | null }> {
  if (!hasUsableSource(input)) {
    return { summary: null, source: null };
  }
  const generateText = opts.generateText ?? generateAiText;
  try {
    const raw = await generateText(buildLectureSummaryPrompt(input));
    const parsed = parseLectureSummaryJson(raw);
    if (parsed) {
      return { summary: parsed, source: 'ai' };
    }
  } catch {
    // Any AI failure → honest null. The report stays manual-only;
    // the caller retries on its own cadence. Never a fallback text.
  }
  return { summary: null, source: null };
}

/**
 * Render a lecture summary into the lesson report field ("ما تم شرحه"):
 * title line, blank line, the Arabic sentences, and — only when homework
 * was explicitly assigned in the lecture — a homework line. Short, clean,
 * no dump. The "no homework found" note is shown on the review card
 * only, never written into the field.
 */
export function formatLectureSummaryForReport(summary: GrainComposedSummary): string {
  const parts = [summary.title.trim(), summary.explainedAr.trim()];
  if (summary.homeworkAr?.trim()) {
    parts.push(`الواجب: ${summary.homeworkAr.trim()}`);
  }
  return parts.filter(Boolean).join('\n\n');
}

export interface LectureSummaryApplyResult {
  /** Explanation field after applying (the formatted summary, replacing). */
  explanation: string;
  /** Homework field after applying. */
  homework: string;
  /** True when the explanation field changed. */
  explanationChanged: boolean;
  /** True when the homework field changed. */
  homeworkChanged: boolean;
}

/**
 * One-tap apply of a reviewed lecture summary — the ONLY fill path.
 * No merge, no append: applying the card REPLACES the explanation field
 * with the exact summary text shown on the card (the teacher reviewed
 * it first), and replaces the homework field with the AI-found homework
 * only when the lecture actually assigned one. When no homework was
 * found in the lecture the homework field is left exactly as it was —
 * an empty field stays empty (honest "no homework"), never a "not
 * found" sentence stored as content.
 */
export function applyLectureSummaryToReport(
  currentExplanation: string,
  currentHomework: string,
  summary: GrainComposedSummary
): LectureSummaryApplyResult {
  const formatted = formatLectureSummaryForReport(summary);
  const explanation = formatted;
  const homework = summary.homeworkAr?.trim()
    ? summary.homeworkAr.trim()
    : (currentHomework || '');
  return {
    explanation,
    homework,
    explanationChanged: explanation !== (currentExplanation || ''),
    homeworkChanged: homework !== (currentHomework || '')
  };
}

/**
 * One-tap apply of a chosen German title (Abdo 2026-12-11) — the ONLY
 * fill path for "Behandelter Stoff" from the AI now. The explanation
 * field is REPLACED with the single chosen title and nothing else: no
 * long summary text, no homework line. The homework field is NEVER
 * touched by a title tap (Abdo: the homework part is fine as-is).
 * Re-tapping the same title is a no-op.
 */
export function applyLectureTitleToReport(
  currentExplanation: string,
  title: string
): { explanation: string; explanationChanged: boolean } {
  const explanation = cleanSentence(title);
  return {
    explanation,
    explanationChanged: explanation !== (currentExplanation || '')
  };
}

/**
 * Validate the AI's Arabic homework options for "Nächste Hausaufgabe"
 * (Abdo 2026-12-11 19:40 EET): short Arabic options, one per homework
 * actually assigned in the lecture, in the same style as the German
 * title options. Returns 1–8 distinct options, or [] when the lecture
 * assigned no homework or the model returned nothing usable — never a
 * synthesised fallback. An option is rejected when it is too short/long,
 * says "no homework", or duplicates another option. A single string is
 * accepted as one option (tolerant of a model that returns plain text
 * instead of an array).
 */
export function parseLectureHomeworkOptions(raw: unknown): string[] {
  const items = Array.isArray(raw) ? raw : typeof raw === 'string' ? [raw] : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    // Team26: over-long options trim to the cap at a WORD boundary —
    // a raw slice cut the last word mid-way into the report field.
    if (typeof item !== 'string') continue;
    const cleanedOption = cleanSentence(item);
    const option =
      cleanedOption.length > MAX_HOMEWORK_OPTION_CHARS
        ? cleanedOption.slice(0, cleanedOption.lastIndexOf(' ', MAX_HOMEWORK_OPTION_CHARS)).trim() ||
          cleanedOption.slice(0, MAX_HOMEWORK_OPTION_CHARS)
        : cleanedOption;
    if (option.length < 3) continue;
    // Review21: homework options are Egyptian Arabic — a non-Arabic
    // line is not a homework option for the report field.
    // CrossC: require an Arabic LETTER — Arabic-Indic digits or
    // punctuation alone ("١٢٣", "؟؟؟") passed the block check.
    if (!/[\u0621-\u064A\u066E-\u06D3]/.test(option)) continue;
    const lowered = stripArabicDiacritics(option.toLowerCase());
    if (HOMEWORK_OPTION_NO_HOMEWORK_WORDS.some((w) => lowered.includes(w))) continue;
    if (/لم يتم ذكر|مفيش (أي )?واجب|لا يوجد أي واجب/.test(lowered)) continue;
    if (seen.has(lowered)) continue;
    seen.add(lowered);
    out.push(option);
    if (out.length >= MAX_HOMEWORK_OPTIONS) break;
  }
  return out;
}

/**
 * One-tap apply of a chosen homework option (Abdo 2026-12-11 19:40 EET)
 * — the ONLY fill path for "Nächste Hausaufgabe" from the AI now. The
 * homework field is REPLACED with the single chosen option and nothing
 * else: no long summary text, no invented homework. The explanation
 * field is NEVER touched by a homework tap. Re-tapping the same option
 * is a no-op.
 */
export function applyLectureHomeworkToReport(
  currentHomework: string,
  homework: string
): { homework: string; homeworkChanged: boolean } {
  const next = cleanSentence(homework);
  return {
    homework: next,
    homeworkChanged: next !== (currentHomework || '')
  };
}

/**
 * Multi-select combine (Abdo 2026-12-12): he can pick MORE THAN ONE
 * title and MORE THAN ONE homework option. The selected items combine
 * into the report field in the order they are listed in the picker
 * (option order, not tap order — deterministic, and re-toggling an
 * item never reshuffles the field). German titles join with ' + ';
 * Egyptian-Arabic homework items join with '؛ '. An empty selection
 * combines to '' (deselecting everything clears what the picker put
 * in the field; manual typing afterwards is untouched until the next
 * toggle, same replace rule as the single-tap apply above).
 */
// CrossC: dedupe case-insensitively too — "Die Schule" / "die Schule"
// are the same option repeated, not two titles.
function dedupeOptions(options: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const o of (options || []).map((x) => cleanSentence(x))) {
    const key = o.toLowerCase();
    if (!o || seen.has(key)) continue;
    seen.add(key);
    out.push(o);
  }
  return out;
}

export function combineLectureTitleSelection(
  options: string[],
  selected: string[]
): string {
  const chosen = new Set((selected || []).map((s) => cleanSentence(s).toLowerCase()));
  // Review21: duplicate options must not repeat in the report field.
  return dedupeOptions(options)
    .filter((o) => chosen.has(o.toLowerCase()))
    .join(' + ');
}

export function combineLectureHomeworkSelection(
  options: string[],
  selected: string[]
): string {
  const chosen = new Set((selected || []).map((s) => cleanSentence(s).toLowerCase()));
  return dedupeOptions(options)
    .filter((o) => chosen.has(o.toLowerCase()))
    .join('؛ ');
}

// ---------------------------------------------------------------------------
// Participants + teacher evaluations (pure helpers, unit-tested)
// ---------------------------------------------------------------------------

/**
 * Resolve the lesson's participants for the prompt: the group's
 * students (not deleted/archived) when the lesson belongs to a group,
 * else the single named student. Returns [] when nothing is known —
 * the prompt then defaults to "الطلاب".
 */
export function resolveLectureParticipantNames(
  lesson: Pick<Lesson, 'groupId' | 'studentName'> | undefined | null,
  students: Student[] | undefined | null
): string[] {
  if (!lesson) return [];
  if (lesson.groupId) {
    const groupStudents = (students || []).filter(
      // Round14: archived spelling variants (' ARCHIVED ', archived:
      // 'true') leaked the student into the prompt participant list.
      (s) => s && isLiveActiveRecord(s) && s.groupId === lesson.groupId // Round33
    );
    const names = groupStudents.map((s) => String(s.name || '').trim()).filter(Boolean);
    if (names.length > 0) return names;
  }
  const solo = String(lesson.studentName || '').trim();
  return solo ? [solo] : [];
}

/** Arabic label for a performance level, matching the report selector. */
export const LECTURE_PERFORMANCE_LEVEL_AR: Record<string, string> = {
  excellent: 'ممتاز',
  very_good: 'جيد جدًا',
  good: 'جيد',
  developing: 'في تطور',
  needs_support: 'يحتاج دعم'
};

/** Arabic labels for the eight skill sliders, matching the report selector. */
export const LECTURE_SKILL_LABELS_AR: Array<{ key: keyof StudentSessionPerformance; label: string }> = [
  { key: 'participationScore', label: 'المشاركة' },
  { key: 'understandingScore', label: 'الفهم' },
  { key: 'speakingScore', label: 'التحدث' },
  { key: 'readingScore', label: 'القراءة' },
  { key: 'writingScore', label: 'الكتابة' },
  { key: 'focusScore', label: 'التركيز' },
  { key: 'memorizationScore', label: 'الحفظ' },
  { key: 'listeningScore', label: 'الاستماع' }
];

/**
 * Format one student's evaluation exactly as the teacher entered it in
 * the report: level label + non-zero skill scores + his note. Returns
 * null when the teacher entered nothing for this student — never an
 * inferred judgement.
 */
export function formatStudentEvaluationAr(
  performance: StudentSessionPerformance | undefined | null,
  note: string | undefined | null,
  homeworkDone?: 'yes' | 'no' | 'none' | string | undefined | null
): string | null {
  const parts: string[] = [];
  // Round14: 'constructor'/'__proto__' levels resolved through the
  // prototype chain and printed a function into the prompt.
  const levelLabel = performance?.level &&
    Object.prototype.hasOwnProperty.call(LECTURE_PERFORMANCE_LEVEL_AR, performance.level)
    ? LECTURE_PERFORMANCE_LEVEL_AR[performance.level] : '';
  if (levelLabel) parts.push(`المستوى: ${levelLabel}`);
  const scores: string[] = [];
  for (const { key, label } of LECTURE_SKILL_LABELS_AR) {
    const v = performance?.[key];
    if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
      // Round14: corrupt scores printed "999/10" / "7.555/10" — the
      // scale is 0-10, clamp and round to what the slider can hold.
      scores.push(`${label} ${Math.min(10, Math.round(v * 10) / 10)}/10`);
    }
  }
  if (scores.length > 0) parts.push(scores.join('، '));
  if (homeworkDone === 'yes') parts.push('الواجب السابق: تم');
  else if (homeworkDone === 'no') parts.push('الواجب السابق: لم يتم');
  const cleanNote = String(note || '').trim();
  if (cleanNote) parts.push(`ملاحظة المعلم: ${cleanNote}`);
  return parts.length > 0 ? parts.join('؛ ') : null;
}

/**
 * Build the evaluations list for the prompt from the report form state:
 * only students the teacher actually evaluated (level, a score, a note,
 * or a homework-done mark) are included, in report order.
 */
export function buildStudentEvaluationTexts(
  lessonStudents: Array<Pick<Student, 'id' | 'name'>>,
  performance: Record<string, StudentSessionPerformance> | undefined | null,
  notes: Record<string, string> | undefined | null,
  homeworkDone?: Record<string, 'yes' | 'no' | 'none'> | undefined | null
): LectureStudentEvaluation[] {
  const out: LectureStudentEvaluation[] = [];
  for (const st of lessonStudents || []) {
    if (!st || typeof st !== 'object') continue;
    const evaluationAr = formatStudentEvaluationAr(
      performance?.[st.id],
      notes?.[st.id],
      homeworkDone?.[st.id]
    );
    if (!evaluationAr) continue;
    const name = String(st.name || '').trim();
    if (!name) continue;
    out.push({ name, evaluationAr });
  }
  return out;
}
