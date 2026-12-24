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
// Bundle D (2026-12-23): aiLogicService statically pulled the whole
// Lernstudio AI stack (worksheet builder, vocabulary adapter, import
// parser, translations ~570 KB source) into the entry chunk through
// this one default. Load it on first actual compose instead; an
// injected opts.generateText (tests) never loads it at all.
const generateAiTextLazy: typeof import('./aiLogicService').generateAiText =
  async (...args) => (await import('./aiLogicService')).generateAiText(...args);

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

// R46: numeric/object prompt + report shapes crashed .trim() callers.
const str46 = (v: unknown): string =>
  typeof v === 'string' ? v : typeof v === 'number' && Number.isFinite(v) ? String(v) : '';
const num46 = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null;
  if (typeof v !== 'string') return null;
  const t = v.normalize('NFKC').trim().replace(/[\u0660-\u0669\u06F0-\u06F9]/g,
    (d) => String(d.charCodeAt(0) - (d.charCodeAt(0) >= 0x06F0 ? 0x06F0 : 0x0660)));
  // R47: score shapes '8/10' / '٨/١٠' / '80%' read as no score.
  // R48: any fraction scale (4/5, 16/20) normalizes to /10.
  // R49: '4 من 5' / '4 von 5' word-fraction dropped as no score.
  const t50 = t.replace(/(\d),(\d)/g, '$1.$2'); // R50 decimal comma '4,5/5'
  const frac47 = t50.match(/^(\d+(?:\.\d+)?)\s*(?:\/|من|von)\s*(\d+(?:\.\d+)?)$/i);
  if (frac47 && Number(frac47[2]) > 0) return (Number(frac47[1]) / Number(frac47[2])) * 10;
  const pct47 = t50.match(/^(\d+(?:\.\d+)?)\s*[%٪]$/);
  if (pct47) return Number(pct47[1]) / 10;
  return /^-?\d+(\.\d+)?$/.test(t50) ? Number(t50) : null;
};
// R47: list markers from the model ('- حل…', '1. Die…', '• …') were
// kept verbatim in the report field.
const stripListMarker47 = (t: string): string =>
  // R48: '(1) …' / '[1] …' (brackets eaten by cleanSentence -> '1] …').
  t.replace(/^(?:[-•·*–—]\s+|\(\d{1,2}\)\s+|\[\d{1,2}\]\s+|\d{1,2}[.)\]]\s+|[٠-٩]{1,2}[.)]\s+)/, '').trim();
function cleanSentence(text: string): string {
  return str46(text)
    .replace(/[*#_`>\[\]]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function hasUsableSource(input: LectureSummaryInput): boolean {
  const sections = Array.isArray(input?.templateSections) ? input.templateSections : [];
  return Boolean(
    str46(input?.aiSummary).trim() ||
      str46(input?.transcript).trim() ||
      sections.some((s: any) => str46(s?.content).trim())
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
  const names = (Array.isArray(participants) ? participants : str46(participants) ? [str46(participants)] : [])
    .map((n) => str46(n).replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 80))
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
  const list = (Array.isArray(evaluations) ? evaluations : [])
    .filter((e: any) => e && str46(e.name).trim() && str46(e.evaluationAr).trim())
    .slice(0, 40);
  if (list.length === 0) return [];
  const lines = list.map(
    (e: any) => `- ${str46(e.name).replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 80)}: ${str46(e.evaluationAr).trim().slice(0, 1000)}`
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
  const text = str46(transcript).trim();
  if (text.length <= MAX_TRANSCRIPT_CHARS) return text;
  const marker = '\n[…حُذف جزء من منتصف النص لطوله…]\n';
  const budget = MAX_TRANSCRIPT_CHARS - marker.length;
  const headChars = Math.floor(budget * 0.7);
  const tailChars = budget - headChars;
  // R46: a slice through a surrogate pair left a lone surrogate in
  // the prompt payload.
  const noLone = (t: string) => t.replace(/[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g, '');
  return `${noLone(text.slice(0, headChars))}${marker}${noLone(text.slice(text.length - tailChars))}`;
}

export function buildLectureSummaryPrompt(input: LectureSummaryInput): string {
  const transcript = boundLectureTranscript(str46(input?.transcript));
  const aiSummary = str46(input?.aiSummary).trim().slice(0, MAX_AI_SUMMARY_CHARS);
  const sections: Array<{ title: string; content: string }> = [];
  let sectionsBudget = MAX_TEMPLATE_SECTIONS_TOTAL_CHARS;
  for (const s of Array.isArray(input?.templateSections) ? input.templateSections : []) {
    const content = str46((s as any)?.content).trim();
    if (!content || sectionsBudget <= 0) continue;
    const capped = content.slice(
      0,
      Math.min(MAX_TEMPLATE_SECTION_CHARS, sectionsBudget)
    );
    sections.push({
      // Round14: section title is one prompt line, like the lesson
      // title — newlines in it forged extra prompt instructions.
      title: str46((s as any)?.title).replace(/[\u0000-\u001f\u007f]+/g, ' ').trim().slice(0, 200),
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
    `- ${buildParticipantInstruction(input?.participants || [])}`,
    '--- المحاضرة ---',
    // Round8: title is one prompt line — flatten controls/newlines.
    `العنوان: ${str46(input?.title).replace(/[\u0000-\u001f\u007f]+/g, ' ').slice(0, 300)}`,
    `ملخص Grain: ${aiSummary || '(لا يوجد ملخص بعد)'}`,
    ...(sections.length > 0
      ? sections.map((s) => `قسم «${s.title}»: ${s.content}`)
      : []),
    ...(transcript ? [`نص المحاضرة الكامل:\n${transcript}`] : []),
    ...buildEvaluationSection(input?.studentEvaluations || [])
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
    // R46: models wrap JSON in prose despite the prompt — extract
    // the outermost object instead of losing the whole picker.
    const start = cleaned.indexOf('{'); const end = cleaned.lastIndexOf('}');
    if (start < 0 || end <= start) return null;
    try { parsed = JSON.parse(cleaned.slice(start, end + 1)); } catch { return null; }
  }
  if (Array.isArray(parsed)) parsed = parsed.find((x) => x && typeof x === 'object');
  if (!parsed || typeof parsed !== 'object') return null;
  const obj = parsed as Record<string, unknown>;
  const title = cleanGrainTitleLineLocal(String(obj.title || ''));
  const explainedRaw = cleanSentence(Array.isArray(obj.explainedAr)
    ? obj.explainedAr.map((x) => str46(x)).filter(Boolean).join(' ') // R47 comma-joined
    : String(obj.explainedAr || ''));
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
  // R46: newline-string / object-map title lists from the model.
  const rawList46 = Array.isArray(raw) ? raw
    : typeof raw === 'string' ? raw.split(/\r?\n|;/)
    : raw && typeof raw === 'object' ? Object.values(raw as Record<string, unknown>) : null;
  if (!rawList46) return [];
  raw = rawList46;
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw as unknown[]) {
    // FIX165-I (team22 P3): validate the UNtruncated title — slicing
    // first let a 9-word title pass cut mid-word; Arabic-script
    // titles are not German titles and never enter the report field.
    // Round14: non-string items stringified to "[object Object]" /
    // "123456" and passed as German titles into the report field.
    if (typeof item !== 'string') continue;
    // R47: 'Thema: Das Wetter' / 'Übung: …' label + list marker kept.
    const title = stripListMarker47(cleanSentence(stripListMarker47(item)))
      // R118: any 'What we <verb> together/in class today:' and
      // 'اللي <verb>ناه مع بعض النهاردة/النهاردة في الحصة:' label.
      // R119: beyond-frame kin — this morning/evening, during
      // class, today's lesson, have+verb, two-word verbs; Arabic
      // order swaps (النهاردة مع بعض), سوا, إللي, في حصة النهاردة.
      // R120: yesterday/last time/last lesson/online/at school/at
      // home contexts; Arabic tail tokens in any order/combination
      // (سوا امبارح, النهاردة سوا, الحصة اللي فاتت).
      // R122: on-weekday/Zoom/in-person/face-to-face/today's-class
      // contexts, evening/afternoon/night/month/weekend-school
      // tails, we've; Arabic بكرة/الأسبوع ده/على زوم/حضوري/في
      // السنتر/إمبارح/الحصة الجاية/الصبح/بالليل/أون لاين tails.
      // R121: earlier/this+last week/last night/day-before tails,
      // during-today's-lesson/together-during/in-the-morning;
      // Arabic ناها, في المدرسة/البيت/أونلاين/الأسبوع اللي فات/
      // أول امبارح/الدرس اللي فات/الحصة اللي جاية tails.
      // R123: last/this/next weekday+term, weekend/holidays,
      // Teams/through+using Zoom, remotely/virtually; Arabic
      // على النت/عبر الإنترنت/عن بعد/في+place/قبل+بعد/يوم tails.
      // R127: yesterday evening, during/in Ramadan,
      // last/this/next weekend, at noon, before school;
      // Arabic عن طريق/من تلات أيام/يوم الاتنين اللي فات.
      // R126: two-word venue, next/last/this year, <n> ago,
      // previous week/month/term, summer, at Christmas, through/
      // using/via/on <platform>; Arabic خلال/بواسطة/باستخدام/
      // في أثناء/طول/كل/من على/يوم weekday الجاي+اللي فاتت.
      // R124: break/semester/classroom/library/centre/institute,
      // Google Meet/Microsoft Teams, earlier-today/other-day/
      // days-ago/last-lesson/term-time/weekend; Arabic على جوجل
      // ميت/من خلال/من+place/وقت+place, (الأسبوع|الشهر|السنة|
      // الترم|weekday) اللي فات(ت)/جاي(ة)/الماضي/الجاي(ة)/ده/دي.
      .replace(/^what we(?:'ve| have)? [a-z]+(?: [a-z]+)? (?:together during today's lesson|together during today's class|together during the lesson|together in class|together online|together at school|together at home|together on zoom|together in person|together remotely|together virtually|together on teams|together via teams|via teams|on teams|together on google meet|together via google meet|via google meet|on google meet|together on microsoft teams|together via microsoft teams|via microsoft teams|on microsoft teams|together on google classroom|together via google classroom|via google classroom|on google classroom|together in school|in school|together (?:in|at) the [a-z]+ [a-z]+|(?:in|at) the [a-z]+ [a-z]+|together (?:in|at) the [a-z]+|(?:in|at) the [a-z]+|together (?:via|on|through|using) [a-z]+(?: [a-z]+)?|(?:via|on|through|using) [a-z]+(?: [a-z]+)?|together in the classroom|together in the library|together at the centre|together at the center|together at the institute|in the classroom|in the library|at the centre|at the center|at the institute|through zoom|using zoom|through teams|using teams|remotely|virtually|during today's lesson|during today's class|in today's lesson|in today's class|via zoom|over zoom|on zoom|face to face|in person|together|in class|during class|in the lesson|during the lesson|online|at school|at home)(?: today| yesterday| tomorrow| earlier| this morning| this evening| this afternoon| this week| last week| last night| last time| last lesson| last class| in the morning| in the evening| in the afternoon| at night| last month| this month| next time| during the week| after school| before class| on (?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)| (?:last|this|next) (?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|term)| at the weekend| over the weekend| during the weekend| during the holidays| in the holidays| over the holidays| during the break| over the break| (?:last|this|next) semester| earlier today| the other day| (?:last|this|next) school year| during the school year| next week| next month| (?:last|this|next) year| (?:a|an|one|two|three|four|five|six|seven|\d+) (?:day|week|month|year)s? ago| in the previous (?:lesson|class|week|month|term|semester|year)| during the course| this course| last course| (?:two|a few) days ago| (?:during|over|in) (?:the )?(?:summer|winter|spring|autumn|fall)| at (?:christmas|easter|ramadan|eid)| (?:during|in) (?:ramadan|eid|christmas|easter)| yesterday evening| (?:last|this|next) weekend| at noon| before school| in the last (?:lesson|class)| during term time| the day before yesterday)?\s*[:：]\s*/i, '')
      .replace(/^(?:اللي|إللي) [\u0621-\u064A]+ناه?ا? (?:(?:مع بعض|سوا|النهاردة|بكرة|امبارح|إمبارح|أول امبارح|أول إمبارح|الأسبوع اللي فات|الأسبوع ده|الأسبوع الجاي|الشهر اللي فات|على زوم|في زوم|وجه لوجه|حضوري|في السنتر|في الفصل|في الكورس|الحصة الجاية|الدرس الجاي|الحصة دي|الصبح|بالليل|أون لاين|في الحصة اللي فاتت|الحصة اللي فاتت|الحصة اللي جاية|في الدرس اللي فات|في حصة النهاردة|في الحصة|في الدرس|في المدرسة|في البيت|أونلاين|على النت|عبر الإنترنت|عن بعد|في المعهد|في الأكاديمية|بعد المدرسة|قبل الحصة|بعد الحصة|يوم الجمعة|الجمعة اللي فاتت|الأسبوع الماضي|الشهر الجاي|السنة دي|على جوجل ميت|من خلال [\u0621-\u064A]+|من [\u0621-\u064A]+|وقت [\u0621-\u064A]+|(?:الأسبوع|الشهر|السنة|الترم|السبت|الأحد|الاثنين|الثلاثاء|الأربعاء|الخميس|الجمعة) اللي (?:فات|فاتت|جاي|جاية)|(?:الأسبوع|الشهر|السنة|الترم) (?:الماضي|الماضية|الجاي|الجاية|ده|دي)|(?:السبت|الأحد|الاثنين|الثلاثاء|الأربعاء|الخميس|الجمعة) (?:الجاي|الجاية|الماضي|الماضية)|السنة الدراسية (?:دي|اللي فاتت|الجاية|الماضية)|أثناء [\u0621-\u064A]+|على [\u0621-\u064A]+ [\u0621-\u064A]+|من خلال [\u0621-\u064A]+ [\u0621-\u064A]+|(?:الحصة|الدرس) (?:الماضية|الماضي|اللي فات|اللي فاتت)|خلال [\u0621-\u064A]+ اللي (?:فات|فاتت|جاي|جاية)|خلال [\u0621-\u064A]+|بواسطة [\u0621-\u064A]+ [\u0621-\u064A]+|بواسطة [\u0621-\u064A]+|باستخدام [\u0621-\u064A]+ [\u0621-\u064A]+|باستخدام [\u0621-\u064A]+|في أثناء [\u0621-\u064A]+|طول [\u0621-\u064A]+|كل [\u0621-\u064A]+|من على [\u0621-\u064A]+|يوم (?:السبت|الأحد|الاثنين|الثلاثاء|الأربعاء|الخميس|الجمعة) (?:الجاي|الجاية|الماضي|الماضية|اللي فات|اللي فاتت|اللي جاي|اللي جاية)|خلال [\u0621-\u064A]+ اللي (?:فات|فاتت|جاي|جاية)|خلال [\u0621-\u064A]+|بواسطة [\u0621-\u064A]+ [\u0621-\u064A]+|بواسطة [\u0621-\u064A]+|باستخدام [\u0621-\u064A]+ [\u0621-\u064A]+|باستخدام [\u0621-\u064A]+|في أثناء [\u0621-\u064A]+|طول [\u0621-\u064A]+|كل [\u0621-\u064A]+|من على [\u0621-\u064A]+|يوم (?:السبت|الأحد|الاثنين|الثلاثاء|الأربعاء|الخميس|الجمعة) (?:الجاي|الجاية|الماضي|الماضية|اللي فات|اللي فاتت|اللي جاي|اللي جاية)|خلال [\u0621-\u064A]+ اللي (?:فات|فاتت|جاي|جاية)|خلال [\u0621-\u064A]+|بواسطة [\u0621-\u064A]+ [\u0621-\u064A]+|بواسطة [\u0621-\u064A]+|باستخدام [\u0621-\u064A]+ [\u0621-\u064A]+|باستخدام [\u0621-\u064A]+|في أثناء [\u0621-\u064A]+|طول [\u0621-\u064A]+|كل [\u0621-\u064A]+|من على [\u0621-\u064A]+|يوم (?:السبت|الأحد|الاثنين|الثلاثاء|الأربعاء|الخميس|الجمعة) (?:الجاي|الجاية|الماضي|الماضية|اللي فات|اللي فاتت|اللي جاي|اللي جاية)|خلال [\u0621-\u064A]+ اللي (?:فات|فاتت|جاي|جاية)|خلال [\u0621-\u064A]+|بواسطة [\u0621-\u064A]+ [\u0621-\u064A]+|بواسطة [\u0621-\u064A]+|باستخدام [\u0621-\u064A]+ [\u0621-\u064A]+|باستخدام [\u0621-\u064A]+|في أثناء [\u0621-\u064A]+|طول [\u0621-\u064A]+|كل [\u0621-\u064A]+|من على [\u0621-\u064A]+|يوم (?:السبت|الأحد|الاثنين|الثلاثاء|الأربعاء|الخميس|الجمعة) (?:الجاي|الجاية|الماضي|الماضية|اللي فات|اللي فاتت|اللي جاي|اللي جاية)|عن طريق [\u0621-\u064A]+|من (?:تلات|ثلاث|اتنين|اثنين|أربعة|اربعة|خمسة|خمس|ستة|سبعة|تمانية|ثمانية|تسعة|عشرة) (?:أيام|ايام|يوم)|يوم (?:الاتنين|التلات|التلاتاء|الأربع|الاربع) (?:الجاي|الجاية|الماضي|الماضية|اللي فات|اللي فاتت|اللي جاي|اللي جاية)|في [\u0621-\u064A]+|قبل [\u0621-\u064A]+|بعد [\u0621-\u064A]+|على [\u0621-\u064A]+|عبر [\u0621-\u064A]+|يوم [\u0621-\u064A]+)(?:\s+|(?=[:：])))+\s*[:：]\s*/, '')
      // R128: time-word tail sequence (yesterday morning, after
      // lunch, at midnight, last/next Ramadan, every day/week,
      // after/before the lesson, during summer holidays) and
      // Arabic كل يوم <weekday> / عن طريق <platform two words>.
      .replace(/^what we(?:'ve| have)? [a-z]+(?: [a-z]+)? together (?:(?:yesterday|today|tomorrow|every|last|next|this|before|after|during|in|at|over|morning|afternoon|evening|night|midnight|noon|lunch|lesson|class|school|day|week|month|ramadan|eid|christmas|easter|summer|winter|spring|autumn|fall|holidays?|weekend|term|the) )+(?:yesterday|today|tomorrow|morning|afternoon|evening|night|midnight|noon|lunch|lesson|class|school|day|week|month|ramadan|eid|christmas|easter|summer|winter|spring|autumn|fall|holidays?|weekend|term)\s*[:：]\s*/i, '')
      .replace(/^(?:اللي|إللي) [\u0621-\u064A]+ناه?ا? مع بعض (?:كل [\u0621-\u064A]+ [\u0621-\u064A]+|عن طريق [\u0621-\u064A]+ [\u0621-\u064A]+)\s*[:：]\s*/, '')
      // R129: every <weekday>, at dawn/dusk/sunrise/sunset/
      // nightfall; Arabic في إجازة <season/event>, في <event>
      // اللي فات/الجاي tails.
      .replace(/^what we(?:'ve| have)? [a-z]+(?: [a-z]+)? together (?:every (?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|at (?:dawn|dusk|sunrise|sunset|nightfall))\s*[:：]\s*/i, '')
      .replace(/^(?:اللي|إللي) [\u0621-\u064A]+ناه?ا? مع بعض في (?:إجازة [\u0621-\u064A]+|[\u0621-\u064A]+ (?:اللي فات|اللي فاتت|الجاي|الجاية))\s*[:：]\s*/, '')
      // R130: every year, each <weekday/week/lesson>, at
      // daybreak/twilight/bedtime/lunchtime/dinnertime; Arabic
      // في إجازة/اجازة/عطلة <one-or-two words>, في <event> ده.
      .replace(/^what we(?:'ve| have)? [a-z]+(?: [a-z]+)? together (?:every year|each (?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|week|lesson|class|day|month|year)|at (?:daybreak|twilight|bedtime|lunchtime|dinnertime))\s*[:：]\s*/i, '')
      .replace(/^(?:اللي|إللي) [\u0621-\u064A]+ناه?ا? مع بعض في (?:(?:إجازة|اجازة|عطلة) [\u0621-\u064A]+(?: [\u0621-\u064A]+)?|[\u0621-\u064A]+ ده)\s*[:：]\s*/, '')
      // R131: each morning/evening/afternoon/night/weekend/
      // holiday/vacation/session/course/unit/term/semester,
      // every session; Arabic في أول/نص/آخر <word>, في الترم
      // <word>, في السنة الدراسية/العام الدراسي, في إجازة
      // <two words> الجاية.
      .replace(/^what we(?:'ve| have)? [a-z]+(?: [a-z]+)? together (?:each (?:morning|evening|afternoon|night|weekend|holiday|vacation|session|course|unit|term|semester)|every session)\s*[:：]\s*/i, '')
      .replace(/^(?:اللي|إللي) [\u0621-\u064A]+ناه?ا? مع بعض في (?:(?:أول|نص|آخر) [\u0621-\u064A]+|الترم [\u0621-\u064A]+|السنة الدراسية|العام الدراسي|إجازة [\u0621-\u064A]+ [\u0621-\u064A]+ الجاية)\s*[:：]\s*/, '')
      // R132: each weekday/fortnight, every semester/unit/
      // course; Arabic في بداية/نهاية/منتصف <word>, في إجازة
      // <two words> اللي فاتت.
      .replace(/^what we(?:'ve| have)? [a-z]+(?: [a-z]+)? together (?:each (?:weekday|fortnight)|every (?:semester|unit|course))\s*[:：]\s*/i, '')
      // R133: each/every quarter/trimester/school year/academic
      // year/lecture/tutorial/workshop/meeting, each school day;
      // Arabic في ربع <word>, في إجازة <word> اللي فاتت.
      .replace(/^what we(?:'ve| have)? [a-z]+(?: [a-z]+)? together (?:(?:each|every) (?:quarter|trimester|school year|academic year|lecture|tutorial|workshop|meeting)|each school day)\s*[:：]\s*/i, '')
      .replace(/^(?:اللي|إللي) [\u0621-\u064A]+ناه?ا? مع بعض في (?:ربع [\u0621-\u064A]+|إجازة [\u0621-\u064A]+ اللي فاتت)\s*[:：]\s*/, '')
      // R134: each/every seminar/webinar/module/chapter/block/
      // cycle/round/season/period/cohort/intake/batch/sitting/
      // assembly/gathering/conference/convention/summit/
      // symposium/colloquium/forum/panel/retreat/camp/course
      // week/study week/exam week/break/recess, each summer/
      // winter/spring/autumn/fall, every vacation; Arabic في
      // نصف/ثلث <word>, في عطلة <word(s)> اللي فاتت.
      .replace(/^what we(?:'ve| have)? [a-z]+(?: [a-z]+)? together (?:(?:each|every) (?:seminar|webinar|module|chapter|block|cycle|round|season|period|cohort|intake|batch|sitting|assembly|gathering|conference|convention|summit|symposium|colloquium|forum|panel|retreat|camp|course week|study week|exam week|break|recess)|each (?:summer|winter|spring|autumn|fall)|every vacation)\s*[:：]\s*/i, '')
      .replace(/^(?:اللي|إللي) [\u0621-\u064A]+ناه?ا? مع بعض في (?:(?:نصف|ثلث) [\u0621-\u064A]+|عطلة [\u0621-\u064A]+ اللي فاتت|عطلة [\u0621-\u064A]+ [\u0621-\u064A]+ اللي فاتت)\s*[:：]\s*/, '')
      // R135: each/every practicum/lab/studio/clinic/masterclass/
      // bootcamp/intensive/immersion/orientation/induction/
      // briefing/debrief/huddle/standup/check-in/review/revision/
      // rehearsal/practice/drill; Arabic في خمس/سدس/سبع/ثمن/تسع/
      // عشر <word>, في فصل/موسم <word>.
      .replace(/^what we(?:'ve| have)? [a-z]+(?: [a-z]+)? together (?:each|every) (?:practicum|lab|studio|clinic|masterclass|bootcamp|intensive|immersion|orientation|induction|briefing|debrief|huddle|standup|check-in|review|revision|rehearsal|practice|drill)\s*[:：]\s*/i, '')
      .replace(/^(?:اللي|إللي) [\u0621-\u064A]+ناه?ا? مع بعض في (?:(?:خمس|سدس|سبع|ثمن|تسع|عشر|فصل|موسم) [\u0621-\u064A]+)\s*[:：]\s*/, '')
      // R136: each/every discussion/presentation/demonstration/
      // experiment/activity/exercise/quiz/exam/test/assessment/
      // group/club/circle/topic/theme/project/task/assignment/
      // homework/reading/writing/listening/speaking/game/story/
      // song/video; Arabic في شهر/أسبوع/يوم/ليلة/صباح/وقت/بعد/
      // قبل <word>, في <word> كامل/كاملة.
      .replace(/^what we(?:'ve| have)? [a-z]+(?: [a-z]+)? together (?:each|every) (?:discussion|presentation|demonstration|experiment|activity|exercise|quiz|exam|test|assessment|group|club|circle|topic|theme|project|task|assignment|homework|reading|writing|listening|speaking|game|story|song|video)\s*[:：]\s*/i, '')
      .replace(/^(?:اللي|إللي) [\u0621-\u064A]+ناه?ا? مع بعض في (?:(?:شهر|أسبوع|يوم|ليلة|صباح|وقت|بعد|قبل) [\u0621-\u064A]+|[\u0621-\u064A]+ (?:كامل|كاملة))\s*[:：]\s*/, '')
      // R137: each/every trip/visit/tour/party/celebration/
      // competition/contest/challenge/quest/adventure/journey
      // kin; Arabic في فصل الدراسي كامل two-word noun kin,
      // في فصلين كاملين dual kin.
      .replace(/^what we(?:'ve| have)? [a-z]+(?: [a-z]+)? together (?:each|every) (?:trip|visit|tour|party|celebration|competition|contest|challenge|quest|adventure|journey|outing|excursion|picnic|festival|ceremony|tournament|match|race|performance|show|concert|play|movie|film|book|program|programme|event|team|level|stage|step|part|section|page|training|exhibition|fair|market|walk|hike|ride|drive|flight|voyage|expedition|mission)\s*[:：]\s*/i, '')
      .replace(/^(?:اللي|إللي) [\u0621-\u064A]+ناه?ا? مع بعض في (?:[\u0621-\u064A]+ [\u0621-\u064A]+ (?:كامل|كاملة)|[\u0621-\u064A]+ (?:كاملين|كاملتين))\s*[:：]\s*/, '')
      // R138: each/every birthday/wedding/graduation/audition/
      // interview/appointment/deadline/milestone/episode/volume/
      // edition/issue/article/paragraph/sentence/question kin;
      // Arabic في <two words> كاملين/كاملا/بالكامل/بأكمله kin,
      // في <three words> كامل kin.
      .replace(/^what we(?:'ve| have)? [a-z]+(?: [a-z]+)? together (?:each|every) (?:birthday|wedding|graduation|audition|interview|appointment|deadline|milestone|episode|volume|edition|issue|article|paragraph|sentence|question|answer|example|dialogue|conversation|debate|argument|speech|anniversary|reunion|funeral|word|letter|number|sound|voice|picture|image|photo|drawing|painting|poem|rhyme|joke|riddle|puzzle|card|board|screen|window|door|room|hall|garden|park|street|city|village)\s*[:：]\s*/i, '')
      // R139: each/every occasion/moment/hour/minute/second/
      // time/place/school/home/work/dance/meal/breakfast/lunch/
      // dinner kin.
      .replace(/^what we(?:'ve| have)? [a-z]+(?: [a-z]+)? together (?:each|every) (?:occasion|moment|hour|minute|second|time|place|school|home|work|dance|meal|breakfast|lunch|dinner)\s*[:：]\s*/i, '')
      // R140: each/every supper/snack/drink/coffee/tea/run/call/
      // chat/talk/workout/rest/sleep/nap/shower/bath/jog/swim/
      // brunch/dessert/cake kin.
      .replace(/^what we(?:'ve| have)? [a-z]+(?: [a-z]+)? together (?:each|every) (?:supper|snack|drink|coffee|tea|run|call|chat|talk|workout|rest|sleep|nap|shower|bath|jog|swim|brunch|dessert|cake)\s*[:：]\s*/i, '')
      // R141: each/every soup/salad/bread/rice/pasta/pizza/
      // burger/sandwich/fruit/juice/milk/honey/cheese/butter/
      // jam/egg/meat/cookie/candy/chocolate/popcorn kin.
      .replace(/^what we(?:'ve| have)? [a-z]+(?: [a-z]+)? together (?:each|every) (?:soup|salad|bread|rice|pasta|pizza|burger|sandwich|fruit|juice|milk|honey|cheese|butter|jam|egg|meat|cookie|candy|chocolate|popcorn)\s*[:：]\s*/i, '')
      // R142: each/every pancake/waffle/muffin/donut/doughnut/
      // brownie/pudding/custard/yogurt/cereal/oatmeal/toast/
      // bagel/croissant/pretzel/noodle/dumpling/kebab/falafel/
      // hummus/tahini kin.
      .replace(/^what we(?:'ve| have)? [a-z]+(?: [a-z]+)? together (?:each|every) (?:pancake|waffle|muffin|donut|doughnut|brownie|pudding|custard|yogurt|cereal|oatmeal|toast|bagel|croissant|pretzel|noodle|dumpling|kebab|falafel|hummus|tahini)\s*[:：]\s*/i, '')
      // R143: each/every omelette/omelet/frittata/quiche/
      // souffle/risotto/paella/couscous/bulgur/quinoa/lasagna/
      // spaghetti/macaroni/ravioli/gnocchi/burrito/taco/
      // quesadilla/enchilada/sushi/sashimi/ramen/udon/curry/
      // biryani/shawarma/kofta/steak/salmon/tuna/shrimp/lobster kin.
      .replace(/^what we(?:'ve| have)? [a-z]+(?: [a-z]+)? together (?:each|every) (?:omelette|omelet|frittata|quiche|souffle|risotto|paella|couscous|bulgur|quinoa|lasagna|spaghetti|macaroni|ravioli|gnocchi|burrito|taco|quesadilla|enchilada|sushi|sashimi|ramen|udon|curry|biryani|shawarma|kofta|steak|salmon|tuna|shrimp|lobster)\s*[:：]\s*/i, '')
      // R144: each/every crab/oyster/mussel/clam/scallop/
      // squid/octopus/anchovy/sardine/mackerel/herring/trout/
      // perch/pike/carp/catfish/eel/caviar/seaweed/kelp/
      // mushroom/truffle/asparagus/artichoke/eggplant/
      // zucchini/pumpkin/squash/cabbage/cauliflower/broccoli/
      // seafood kin.
      .replace(/^what we(?:'ve| have)? [a-z]+(?: [a-z]+)? together (?:each|every) (?:crab|oyster|mussel|clam|scallop|squid|octopus|anchovy|sardine|mackerel|herring|trout|perch|pike|carp|catfish|eel|caviar|seaweed|kelp|mushroom|truffle|asparagus|artichoke|eggplant|zucchini|pumpkin|squash|cabbage|cauliflower|broccoli|seafood)\s*[:：]\s*/i, '')
      // R146: each/every hibiscus/rosehip/lemongrass/
      // dandelion/nettle/valerian/echinacea/calendula/
      // marigold/jasmine/vanilla/cinnamon/cardamom/
      // turmeric/ginger/clove/nutmeg/cumin/coriander/
      // paprika/saffron/anise/caraway/dill/chive/tarragon/
      // marjoram/sorrel/purslane kin.
      .replace(/^what we(?:'ve| have)? [a-z]+(?: [a-z]+)? together (?:each|every) (?:hibiscus|rosehip|lemongrass|dandelion|nettle|valerian|echinacea|calendula|marigold|jasmine|vanilla|cinnamon|cardamom|turmeric|ginger|clove|nutmeg|cumin|coriander|paprika|saffron|anise|caraway|dill|chive|tarragon|marjoram|sorrel|purslane)\s*[:：]\s*/i, '')
      // R147: each/every watercress/endive/radicchio/
      // escarole/mizuna/tatsoi/collard/mustard/rutabaga/
      // celeriac/kohlrabi/shallot/scallion/beetroot/lovage/
      // borage/chervil/cicely/costmary/elecampane/feverfew/
      // hyssop/mugwort/tansy/wormwood/yarrow/agrimony/
      // betony/catnip kin.
      .replace(/^what we(?:'ve| have)? [a-z]+(?: [a-z]+)? together (?:each|every) (?:watercress|endive|radicchio|escarole|mizuna|tatsoi|collard|mustard|rutabaga|celeriac|kohlrabi|shallot|scallion|beetroot|lovage|borage|chervil|cicely|costmary|elecampane|feverfew|hyssop|mugwort|tansy|wormwood|yarrow|agrimony|betony|catnip)\s*[:：]\s*/i, '')
      // R149: each/every strawberryleaf/blackberryleaf/
      // blueberryleaf/mulberryleaf/figleaf/grapeleaf/
      // oliveleaf/bayleaf/peachleaf/plumleaf/cherryleaf/
      // appleleaf/pearleaf/quinceleaf/loquatleaf/guavaleaf/
      // mangoleaf/papayaleaf/bananaleaf/coconutleaf/
      // palmleaf/bambooleaf/moringaleaf/neemleaf/curryleaf/
      // pandanleaf/mintleaf/sageleaf/thymeleaf kin.
      .replace(/^what we(?:'ve| have)? [a-z]+(?: [a-z]+)? together (?:each|every) (?:strawberryleaf|blackberryleaf|blueberryleaf|mulberryleaf|figleaf|grapeleaf|oliveleaf|bayleaf|peachleaf|plumleaf|cherryleaf|appleleaf|pearleaf|quinceleaf|loquatleaf|guavaleaf|mangoleaf|papayaleaf|bananaleaf|coconutleaf|palmleaf|bambooleaf|moringaleaf|neemleaf|curryleaf|pandanleaf|mintleaf|sageleaf|thymeleaf|rosemaryleaf|oreganoleaf|lavenderleaf|basilleaf|cilantroleaf|parsleyleaf|dillleaf|fennelleaf|tarragonleaf|marjoramleaf|chervilleaf|sorrelleaf|lovageleaf|hyssopleaf|rueleaf|tansyleaf|yarrowleaf|mugwortleaf|wormwoodleaf|chamomileleaf|chickweedleaf|dandelionleaf|burdockleaf|plantainleaf|comfreyleaf|mulleinleaf|calendulaleaf|echinacealeaf|valerianleaf|skullcapleaf|motherwortleaf|feverfewleaf|goldensealleaf|astragalusleaf|licoriceleaf|marshmallowleaf|slipperyelmleaf|catnipleaf|lemonverbenaleaf|stevialeaf|ashwagandhaleaf|tulsileaf|brahmileaf|gotukolaleaf|shatavarileaf|triphalaleaf|amlaleaf|haritakileaf|bibhitakileaf|guduchileaf|punarnavaleaf|bhringarajleaf|manjishthaleaf|sarivaleaf|vidangaleaf|kutkileaf|bhumyamlakileaf|guayusaleaf|yerbaleaf|honeybushleaf|rooibosleaf|hibiscusleaf|jasmineleaf|gardenialeaf|magnolialeaf|camellialeaf|azalealeaf|rhododendronleaf|hydrangealeaf|bougainvillealeaf|frangipanileaf|plumerialeaf|oleanderleaf|eucalyptusleaf|teatreeleaf|manukaleaf|kawakawaleaf|horopitoleaf|koromikoleaf|kawaleaf|baobableaf|kalmeghleaf|giloyleaf|vasakaleaf|kanchanarleaf|arjunaleaf|ashokaleaf|lodhraleaf|shigruleaf|nimbleaf|betelleaf|soursopleaf|graviolaleaf|elderleaf|hawthornleaf|lindenleaf|birchleaf|willowleaf|oakleaf|mapleleaf|cedarleaf|spruceleaf|firleaf|redwoodleaf|sequoialeaf|cypressleaf|juniperleaf|yewleaf|hollyleaf|ivyleaf|fernleaf|aspenleaf|poplarleaf|alderleaf|elmleaf|ashleaf|beechleaf|hornbeamleaf|rowanleaf|sycamoreleaf|planeleaf|chestnutleaf|walnutleaf|hickoryleaf|pecanleaf|hazelleaf|dogwoodleaf|redbudleaf|catalpaleaf|locustleaf|honeylocustleaf|ginkgoleaf|dawnredwoodleaf|baldcypressleaf|larchleaf|hemlockleaf|pineleaf|sweetgumleaf|tupeloleaf|sassafrasleaf|persimmonleaf|pawpawleaf|medlarleaf|serviceberryleaf|chokeberryleaf|elderberryleaf|gooseberryleaf|currantleaf|blackcurrantleaf|redcurrantleaf|whitecurrantleaf|cranberryleaf|lingonberryleaf|cloudberryleaf|salmonberryleaf|thimbleberryleaf|boysenberryleaf|loganberryleaf|marionberryleaf|huckleberryleaf|bilberryleaf|whortleberryleaf|dewberryleaf|tayberryleaf|youngberryleaf|olallieberryleaf|silvanberryleaf|kotataleaf|marionleaf|santiamleaf|evergreenleaf|thornlessleaf|arapalileaf|balileaf|bengalleaf|ceylonleaf|dummaleaf|fijileaf|guinealeaf|hawaiileaf|siskiyouleaf|chesterleaf|triplecrownleaf|navaholeaf|kiowaleaf|ouachitaleaf|natchezleaf|poncaleaf|apacheleaf|arapaholeaf|osageleaf|illinileaf|shawneeleaf|doyleleaf|primearkleaf|freedomleaf|travelerleaf|caddoleaf|vonleaf|wyeberryleaf|honeyberryleaf|gojiberryleaf|aronialeaf|seabuckthornleaf|autumnberryleaf|juneberryleaf|saskatoonleaf|buffaloberryleaf|chokecherryleaf|snowberryleaf|coralberryleaf|beautyberryleaf|spiceberryleaf|winterberryleaf|inkberryleaf|waxmyrtleleaf|gallberryleaf|fetterbushleaf|staggerbushleaf|pinberryleaf|blackraspberryleaf|barberryleaf|bearberryleaf|crowberryleaf|checkerberryleaf|sparkleberryleaf|farkleberryleaf|deerberryleaf|partridgeberryleaf|teaberryleaf|wintergreenleaf|kinnikinnickleaf|uvaursileaf|manzanitaleaf|madroneleaf|salalleaf|oregongrapeleaf|mahonialeaf|barrenstrawberryleaf|pipsissewaleaf|heatherleaf|gorseleaf|broomleaf|furzeleaf|brackenleaf|foxgloveleaf|primroseleaf|cowslipleaf|bluebellleaf|snowdropleaf|daffodilleaf|tulipleaf|lilyleaf|irisleaf|peonyleaf|roseleaf|violetleaf|pansyleaf|daisyleaf|buttercupleaf|crocusleaf|hyacinthleaf|narcissusleaf|poppyleaf|cornflowerleaf|marigoldleaf|zinnialeaf|petunialeaf|geraniumleaf|begonialeaf|impatiensleaf|coleusleaf|hostaleaf|astilbeleaf|heucheraleaf|brunneraleaf|pulmonarialeaf|tiarellaleaf|epimediumleaf|hakoneleaf|helleboreleaf|ligularialeaf|rodgersialeaf|darmeraleaf|mukdenialeaf|kirengeshomaleaf|anemoneleaf|cimicifugaleaf|thalictrumleaf|astrantialeaf|eryngiumleaf|echinopsleaf|perovskialeaf|nepetaleaf|salvialeaf|monardaleaf|rudbeckialeaf|heliopsisleaf|coreopsisleaf|gaillardialeaf)\s*[:：]\s*/i, '')
      // R148: each/every lemonbalm/bergamot/sweetgrass/
      // goldenseal/bloodroot/mayapple/trillium/solomonseal/
      // bluecohosh/blackcohosh/boneset/pleurisy/lobelia/
      // skullcap/passionflower/ashwagandha/rhodiola/
      // schisandra/astragalus/licorice/marshmallow/
      // slipperyelm/burdock/dandelionroot/yellowdock/
      // redclover/nettleleaf/oatstraw/raspberryleaf kin.
      .replace(/^what we(?:'ve| have)? [a-z]+(?: [a-z]+)? together (?:each|every) (?:lemonbalm|bergamot|sweetgrass|goldenseal|bloodroot|mayapple|trillium|solomonseal|bluecohosh|blackcohosh|boneset|pleurisy|lobelia|skullcap|passionflower|ashwagandha|rhodiola|schisandra|astragalus|licorice|marshmallow|slipperyelm|burdock|dandelionroot|yellowdock|redclover|nettleleaf|oatstraw|raspberryleaf)\s*[:：]\s*/i, '')
      // R145: each/every lettuce/spinach/carrot/potato/
      // tomato/onion/garlic/pepper/cucumber/celery/radish/
      // beet/turnip/parsnip/leek/fennel/kale/chard/arugula/
      // parsley/cilantro/basil/mint/rosemary/thyme/oregano/
      // sage/lavender/chamomile kin.
      .replace(/^what we(?:'ve| have)? [a-z]+(?: [a-z]+)? together (?:each|every) (?:lettuce|spinach|carrot|potato|tomato|onion|garlic|pepper|cucumber|celery|radish|beet|turnip|parsnip|leek|fennel|kale|chard|arugula|parsley|cilantro|basil|mint|rosemary|thyme|oregano|sage|lavender|chamomile)\s*[:：]\s*/i, '')
      .replace(/^(?:اللي|إللي) [\u0621-\u064A]+ناه?ا? مع بعض في (?:[\u0621-\u064A]+ [\u0621-\u064A]+ (?:كاملين|كاملتين|كاملا|بالكامل|بأكمله|بأكملها|كله|كلها|تماما)|[\u0621-\u064A]+ [\u0621-\u064A]+ [\u0621-\u064A]+ (?:كامل|كاملة|كاملين|كاملتين))\s*[:：]\s*/, '')
      .replace(/^(?:اللي|إللي) [\u0621-\u064A]+ناه?ا? مع بعض في (?:(?:بداية|نهاية|منتصف) [\u0621-\u064A]+|إجازة [\u0621-\u064A]+ [\u0621-\u064A]+ اللي فاتت)\s*[:：]\s*/, '')
      .replace(/^(what we sneezed together today|what we sneezed in class today|what we coughed together today|what we coughed in class today|what we yawned together today|what we yawned in class today|what we sighed together today|what we sighed in class today|what we sniffled together today|what we sniffled in class today|what we wheezed together today|what we wheezed in class today|what we panted together today|what we panted in class today|what we gasped together today|what we gasped in class today|what we moaned together today|what we moaned in class today|what we groaned together today|what we groaned in class today|what we hiccupped together today|what we hiccupped in class today|what we burped together today|what we burped in class today|what we belched together today|what we belched in class today|what we snored together today|what we snored in class today|what we shivered together today|what we shivered in class today|what we trembled together today|what we trembled in class today|what we blushed together today|what we blushed in class today|what we frowned together today|what we frowned in class today|what we pouted together today|what we pouted in class today|what we sulked together today|what we sulked in class today|what we stuttered together today|what we stuttered in class today|what we whimpered together today|what we whimpered in class today|what we beckoned together today|what we beckoned in class today|what we gestured together today|what we gestured in class today|what we shrugged together today|what we shrugged in class today|what we nodded together today|what we nodded in class today|what we blinked together today|what we blinked in class today|what we winked together today|what we winked in class today|what we grinned together today|what we grinned in class today|what we smiled together today|what we smiled in class today|what we laughed together today|what we laughed in class today|what we giggled together today|what we giggled in class today|what we chuckled together today|what we chuckled in class today|what we ran together today|what we ran in class today|what we raced together today|what we raced in class today|what we chased together today|what we chased in class today|what we sprinted together today|what we sprinted in class today|what we dashed together today|what we dashed in class today|what we rushed together today|what we rushed in class today|what we hurried together today|what we hurried in class today|what we walked together today|what we walked in class today|what we strolled together today|what we strolled in class today|what we wandered together today|what we wandered in class today|what we marched together today|what we marched in class today|what we strode together today|what we strode in class today|what we crept together today|what we crept in class today|what we crawled together today|what we crawled in class today|what we opened together today|what we opened in class today|what we closed together today|what we closed in class today|what we locked together today|what we locked in class today|what we shut together today|what we shut in class today|what we slammed together today|what we slammed in class today|what we sealed together today|what we sealed in class today|what we unsealed together today|what we unsealed in class today|what we fastened together today|what we fastened in class today|what we unfastened together today|what we unfastened in class today|what we barred together today|what we barred in class today|what we pushed together today|what we pushed in class today|what we pulled together today|what we pulled in class today|what we dragged together today|what we dragged in class today|what we lifted together today|what we lifted in class today|what we held together today|what we held in class today|what we grabbed together today|what we grabbed in class today|what we gripped together today|what we gripped in class today|what we clutched together today|what we clutched in class today|what we squeezed together today|what we squeezed in class today|what we pressed together today|what we pressed in class today|what we pinched together today|what we pinched in class today|what we poked together today|what we poked in class today|what we nudged together today|what we nudged in class today|what we waved together today|what we waved in class today|what we pointed together today|what we pointed in class today|what we turned together today|what we turned in class today|what we rotated together today|what we rotated in class today|what we flipped together today|what we flipped in class today|what we twisted together today|what we twisted in class today|what we slid together today|what we slid in class today|what we dropped together today|what we dropped in class today|what we caught together today|what we caught in class today|what we threw together today|what we threw in class today|what we tossed together today|what we tossed in class today|what we kicked together today|what we kicked in class today|what we hit together today|what we hit in class today|what we struck together today|what we struck in class today|what we touched together today|what we touched in class today|what we carried together today|what we carried in class today|what we stumbled together today|what we stumbled in class today|what we flew together today|what we flew in class today|what we soared together today|what we soared in class today|what we glided together today|what we glided in class today|what we hovered together today|what we hovered in class today|what we flapped together today|what we flapped in class today|what we fluttered together today|what we fluttered in class today|what we drifted together today|what we drifted in class today|what we climbed together today|what we climbed in class today|what we ascended together today|what we ascended in class today|what we descended together today|what we descended in class today|what we landed together today|what we landed in class today|what we jumped together today|what we jumped in class today|what we leaped together today|what we leaped in class today|what we hopped together today|what we hopped in class today|what we skipped together today|what we skipped in class today|what we sailed together today|what we sailed in class today|what we rowed together today|what we rowed in class today|what we paddled together today|what we paddled in class today|what we canoed together today|what we canoed in class today|what we kayaked together today|what we kayaked in class today|what we surfed together today|what we surfed in class today|what we dived together today|what we dived in class today|what we swam together today|what we swam in class today|what we floated together today|what we floated in class today|what we fished together today|what we fished in class today|what we hunted together today|what we hunted in class today|what we trapped together today|what we trapped in class today|what we netted together today|what we netted in class today|what we snared together today|what we snared in class today|what we hooked together today|what we hooked in class today|what we poached together today|what we poached in class today|what we speared together today|what we speared in class today|what we angled together today|what we angled in class today|what we harvested together today|what we harvested in class today|what we picked together today|what we picked in class today|what we gathered together today|what we gathered in class today|what we collected together today|what we collected in class today|what we plucked together today|what we plucked in class today|what we reaped together today|what we reaped in class today|what we mowed together today|what we mowed in class today|what we threshed together today|what we threshed in class today|what we winnowed together today|what we winnowed in class today|what we counted together today|what we counted in class today|what we weighed together today|what we weighed in class today|what we shook together today|what we shook in class today|what we sifted together today|what we sifted in class today|what we kneaded together today|what we kneaded in class today|what we rolled together today|what we rolled in class today|what we diced together today|what we diced in class today|what we grated together today|what we grated in class today|what we drained together today|what we drained in class today|what we minced together today|what we minced in class today|what we whisked together today|what we whisked in class today|what we beaten together today|what we beaten in class today|what we melted together today|what we melted in class today|what we steamed together today|what we steamed in class today|what we spread together today|what we spread in class today|what we sprinkled together today|what we sprinkled in class today|what we swept together today|what we swept in class today|what we mopped together today|what we mopped in class today|what we dusted together today|what we dusted in class today|what we vacuumed together today|what we vacuumed in class today|what we rinsed together today|what we rinsed in class today|what we scrubbed together today|what we scrubbed in class today|what we wiped together today|what we wiped in class today|what we hung together today|what we hung in class today|what we sorted together today|what we sorted in class today|what we tidied together today|what we tidied in class today|what we brushed together today|what we brushed in class today|what we combed together today|what we combed in class today|what we laundered together today|what we laundered in class today|what we bleached together today|what we bleached in class today|what we starched together today|what we starched in class today|what we taped together today|what we taped in class today|what we stapled together today|what we stapled in class today|what we chipped together today|what we chipped in class today|what we filed together today|what we filed in class today|what we shaved together today|what we shaved in class today|what we trimmed together today|what we trimmed in class today|what we pruned together today|what we pruned in class today|what we grafted together today|what we grafted in class today|what we potted together today|what we potted in class today|what we watered together today|what we watered in class today|what we weeded together today|what we weeded in class today|what we raked together today|what we raked in class today|what we hoed together today|what we hoed in class today|what we dug together today|what we dug in class today|what we sowed together today|what we sowed in class today|what we whittled together today|what we whittled in class today|what we planed together today|what we planed in class today|what we screwed together today|what we screwed in class today|what we bolted together today|what we bolted in class today|what we clamped together today|what we clamped in class today|what we hinged together today|what we hinged in class today|what we latched together today|what we latched in class today|what we padlocked together today|what we padlocked in class today|what we unlocked together today|what we unlocked in class today|what we oiled together today|what we oiled in class today|what we greased together today|what we greased in class today|what we waxed together today|what we waxed in class today|what we buffed together today|what we buffed in class today|what we burnished together today|what we burnished in class today|what we chiseled together today|what we chiseled in class today|what we forged together today|what we forged in class today|what we riveted together today|what we riveted in class today|what we engraved together today|what we engraved in class today|what we bound together today|what we bound in class today|what we typed together today|what we typed in class today|what we photocopied together today|what we photocopied in class today|what we laminated together today|what we laminated in class today|what we framed together today|what we framed in class today|what we mounted together today|what we mounted in class today|what we dismantled together today|what we dismantled in class today|what we tightened together today|what we tightened in class today|what we loosened together today|what we loosened in class today|what we sharpened together today|what we sharpened in class today|what we crocheted together today|what we crocheted in class today|what we pasted together today|what we pasted in class today|what we coloured together today|what we coloured in class today|what we colored together today|what we colored in class today|what we sculpted together today|what we sculpted in class today|what we braided together today|what we braided in class today|what we soldered together today|what we soldered in class today|what we varnished together today|what we varnished in class today|what we lacquered together today|what we lacquered in class today|what we enamelled together today|what we enamelled in class today|what we gilded together today|what we gilded in class today|what we fried together today|what we fried in class today|what we boiled together today|what we boiled in class today|what we roasted together today|what we roasted in class today|what we grilled together today|what we grilled in class today|what we toasted together today|what we toasted in class today|what we brewed together today|what we brewed in class today|what we poured together today|what we poured in class today|what we served together today|what we served in class today|what we tasted together today|what we tasted in class today|what we smelled together today|what we smelled in class today|what we seasoned together today|what we seasoned in class today|what we sliced together today|what we sliced in class today|what we peeled together today|what we peeled in class today|what we stirred together today|what we stirred in class today|what we cleaned together today|what we cleaned in class today|what we washed together today|what we washed in class today|what we dried together today|what we dried in class today|what we ironed together today|what we ironed in class today|what we stitched together today|what we stitched in class today|what we embroidered together today|what we embroidered in class today|what we woven together today|what we woven in class today|what we spun together today|what we spun in class today|what we dyed together today|what we dyed in class today|what we printed together today|what we printed in class today|what we photographed together today|what we photographed in class today|what we filmed together today|what we filmed in class today|what we recorded together today|what we recorded in class today|what we edited together today|what we edited in class today|what we mixed together today|what we mixed in class today|what we repaired together today|what we repaired in class today|what we fixed together today|what we fixed in class today|what we polished together today|what we polished in class today|what we sanded together today|what we sanded in class today|what we glued together today|what we glued in class today|what we nailed together today|what we nailed in class today|what we welded together today|what we welded in class today|what we hammered together today|what we hammered in class today|what we sawed together today|what we sawed in class today|what we chopped together today|what we chopped in class today|what we folded together today|what we folded in class today|what we wrapped together today|what we wrapped in class today|what we tied together today|what we tied in class today|what we decorated together today|what we decorated in class today|what we arranged together today|what we arranged in class today|what we organized together today|what we organized in class today|what we prepared together today|what we prepared in class today|what we built together today|what we built in class today|what we constructed together today|what we constructed in class today|what we assembled together today|what we assembled in class today|what we crafted together today|what we crafted in class today|what we made together today|what we made in class today|what we formed together today|what we formed in class today|what we shaped together today|what we shaped in class today|what we molded together today|what we molded in class today|what we moulded together today|what we moulded in class today|what we carved together today|what we carved in class today|what we sewed together today|what we sewed in class today|what we knitted together today|what we knitted in class today|what we baked together today|what we baked in class today|what we cooked together today|what we cooked in class today|what we planted together today|what we planted in class today|what we measured together today|what we measured in class today|what we debated together today|what we debated in class today|what we discussed together today|what we discussed in class today|what we brainstormed together today|what we brainstormed in class today|what we sketched together today|what we sketched in class today|what we painted together today|what we painted in class today|what we drew together today|what we drew in class today|what we designed together today|what we designed in class today|what we invented together today|what we invented in class today|what we created together today|what we created in class today|what we composed together today|what we composed in class today|what we wrote together today|what we wrote in class today|what we translated together today|what we translated in class today|what we argued together today|what we argued in class today|what we explored together today|what we explored in class today|what we compared together today|what we compared in class today|what we solved together today|what we solved in class today|what we improvised together today|what we improvised in class today|what we reenacted together today|what we reenacted in class today|what we re-enacted together today|what we re-enacted in class today|what we impersonated together today|what we impersonated in class today|what we mimicked together today|what we mimicked in class today|what we chanted together today|what we chanted in class today|what we sang together today|what we sang in class today|what we sung together today|what we sung in class today|what we acted together today|what we acted in class today|what we played together today|what we played in class today|what we role played together today|what we role played in class today|what we read aloud together today|what we read aloud in class today|what we voiced together today|what we voiced in class today|what we intoned together today|what we intoned in class today|what we declaimed together today|what we declaimed in class today|what we parodied together today|what we parodied in class today|what we enacted together today|what we enacted in class today|what we staged together today|what we staged in class today|what we played out together today|what we played out in class today|what we dramatized together today|what we dramatized in class today|what we dramatised together today|what we dramatised in class today|what we role-played together today|what we role-played in class today|what we simulated together today|what we simulated in class today|what we rendered together today|what we rendered in class today|what we executed together today|what we executed in class today|what we delivered together today|what we delivered in class today|what we recited together today|what we recited in class today|what we narrated together today|what we narrated in class today|what we portrayed together today|what we portrayed in class today|what we mimed together today|what we mimed in class today|what we showed together today|what we showed in class today|what we shown together today|what we shown in class today|what we displayed together today|what we displayed in class today|what we presented together today|what we presented in class today|what we exhibited together today|what we exhibited in class today|what we exemplified together today|what we exemplified in class today|what we modelled together today|what we modelled in class today|what we modeled together today|what we modeled in class today|what we performed together today|what we performed in class today|what we acted out together today|what we acted out in class today|what we revealed together today|what we revealed in class today|what we unveiled together today|what we unveiled in class today|what we showcased together today|what we showcased in class today|what we manifested together today|what we manifested in class today|what we illustrated in class today|what we made clear together today|what we made clear in class today|what we expounded together today|what we expounded in class today|what we explicated together today|what we explicated in class today|what we demonstrated together today|what we demonstrated in class today|what we explained together today|what we clarified together today|what we explained in class today|what we clarified in class today|what we elucidated together today|what we elucidated in class today|what we illustrated together today|was wir heute erklärt haben|what we summarized together today|what we summarised together today|what we summarized in class today|what we summarised in class today|what we summed up together today|what we recapped together today|what we summarized together|was wir heute zusammengefasst haben|what we revised together today|what we reviewed together today|what we revisited together today|what we went over together today|what we revised in class today|was wir heute wiederholt haben|what we memorized together today|what we memorised together today|what we committed to memory together today|what we drilled together today|what we rehearsed together today|what we practiced together today|what we worked on together today|what we covered together today|what we taught in class today|what we explained in class today|what we reviewed in class today|what we practiced in class today|what we discussed in class today|what we learned in today's class|what we covered in class today|topics covered in today's lesson|lesson content for today|unterrichtsthema von heute|stoff der heutigen schulstunde|lektionsthema von heute|klassenstoff von heute|subject matter covered today|curriculum covered in class|heutiger klasseninhalt|stoff der heutigen unterrichtsstunde|unterrichtsinhalt von heute|material covered in class|content covered in class|taught material today|heutiger lernstoff|lernstoff der heutigen stunde|heutiges unterrichtsthema|class material today|lesson material covered|taught in class today|heutiger klassenstoff|stoff der heutigen klasse|today's class covered|material taught today|what we learned in class|heutiger lektionsstoff|stoff der heutigen lektion|today's lesson covered|lesson covered today|what we studied today|heutige lektion|inhalt der heutigen lektion|covered in today's lesson|inhalt der heutigen stunde|what was taught today|heutiger unterrichtsstoff|content of today's lesson|today's material|what we covered in class|lesson material today|thema von heute|heute gelernter stoff|in der heutigen stunde besprochen|material covered today|topics covered today|in today's session|session content today|heutiger stoff|stoff der heutigen stunde|in der heutigen sitzung|was heute gelernt wurde|what was covered today|covered in class|in class we covered|class topic today|thema der heutigen stunde|in der stunde besprochen|was heute besprochen wurde|stoff von heute|in today's class|what we did today|today's class topic|lesson content today|heute besprochen|in der heutigen lektion|was wir heute gelernt haben|today in class|class content today|heutiger unterricht|unterricht heute|today's lesson topic|lesson topic today|what we learned today|today we covered|in today's lesson|heute haben wir gelernt|heute gelernt|in der heutigen stunde|topic of the day|heutiges thema|thema des tages|ziel der stunde|session goal|lesson goal|class goal|learning objective|learning goal|gegenstand der stunde|stoff der stunde|session topic|session theme|session subject|class theme|class focus|class subject|teaching topic|teaching focus|lesson subject|main subject|lehrinhalt|lehrziel|unterrichtsschwerpunkt|stundenschwerpunkt|lernziel der stunde|thema der lektion|lesson theme|class topic|main theme|central topic|teaching point|schwerpunkt des unterrichts|kernthema der stunde|main focus|focus|schwerpunkt der lektion|kern der stunde|lernschwerpunkt|main topic|focus of the lesson|lesson focus|grammar focus|vocabulary focus|topic of the lesson|schwerpunkt der stunde|grammatikthema|vokabelthema|unterrichtseinheit|lernbereich|redemittel|lernstoff|unterrichtsstoff|kernthema|lehrstoff|lerninhalt|lektionsthema|unterrichtsthema|stundeninhalt|stundenthema|thema heute|today's topic|thema der stunde|inhalt der stunde|lesson topic|hauptthema|fokus|thema|übung|uebung|wortschatz|lektion|titel|lesson|stunde|topic|subject of the lesson|subject|grammatik|wiederholung|inhalt|stoff|kapitel|einheit|lernziel|unterrichtsinhalt|stundenziel|unterrichtsziel|schwerpunkt|ziel)\s*:\s*/i, '') // R53 compound labels; R52 Stundenziel:/Ziel:/Schwerpunkt:; R51 Lernziel:/Unterrichtsinhalt:; R48 Lesson:/Stunde:; R49 Grammatik:; R50 Inhalt:/Stoff:/Kapitel:/Einheit:
      .replace(/^(اللي قابلناه مع بعض النهاردة|اللي ودعناه مع بعض النهاردة|اللي استقبلناه مع بعض النهاردة|اللي حضناه مع بعض النهاردة|اللي بوسناه مع بعض النهاردة|اللي شجعناه مع بعض النهاردة|اللي كافأناه مع بعض النهاردة|اللي سامحناه مع بعض النهاردة|اللي قابلناه النهاردة في الحصة|اللي ودعناه النهاردة في الحصة|اللي استقبلناه النهاردة في الحصة|اللي لطشناه مع بعض النهاردة|اللي ضربناه مع بعض النهاردة|اللي شتمناه مع بعض النهاردة|اللي زعقناه مع بعض النهاردة|اللي ناديناه مع بعض النهاردة|اللي سألناه مع بعض النهاردة|اللي جاوبناه مع بعض النهاردة|اللي كلمناه مع بعض النهاردة|اللي لطشناه النهاردة في الحصة|اللي ضربناه النهاردة في الحصة|اللي شتمناه النهاردة في الحصة|اللي رفسناه مع بعض النهاردة|اللي عضيناه مع بعض النهاردة|اللي خربشناه مع بعض النهاردة|اللي حكيناه مع بعض النهاردة|اللي هرشناه مع بعض النهاردة|اللي دغدغناه مع بعض النهاردة|اللي زغزغناه مع بعض النهاردة|اللي نكشناه مع بعض النهاردة|اللي رفسناه النهاردة في الحصة|اللي عضيناه النهاردة في الحصة|اللي خربشناه النهاردة في الحصة|اللي حكيناه النهاردة في الحصة|اللي هرشناه النهاردة في الحصة|اللي دغدغناه النهاردة في الحصة|اللي زغزغناه النهاردة في الحصة|اللي نكشناه النهاردة في الحصة|اللي زقيناه مع بعض النهاردة|اللي هزيناه مع بعض النهاردة|اللي ضغطناه مع بعض النهاردة|اللي قرصناه مع بعض النهاردة|اللي وكزناه مع بعض النهاردة|اللي لوحناه مع بعض النهاردة|اللي دورناه مع بعض النهاردة|اللي خبطناه مع بعض النهاردة|اللي لمسناه مع بعض النهاردة|اللي كسرناه مع بعض النهاردة|اللي نضفناه مع بعض النهاردة|اللي لبسناه مع بعض النهاردة|اللي قلعناه مع بعض النهاردة|اللي زحلقناه مع بعض النهاردة|اللي جررناه مع بعض النهاردة|اللي سكرناه مع بعض النهاردة|اللي غلقناه مع بعض النهاردة|اللي أغلقناه مع بعض النهاردة|اللي فكيناه مع بعض النهاردة|اللي دفعناه مع بعض النهاردة|اللي سحبناه مع بعض النهاردة|اللي رفعناه مع بعض النهاردة|اللي حملناه مع بعض النهاردة|اللي رميناه مع بعض النهاردة|اللي شلناه مع بعض النهاردة|اللي حطيناه مع بعض النهاردة|اللي طلعناه مع بعض النهاردة|اللي جرينا مع بعض النهاردة|اللي جريناه مع بعض النهاردة|اللي سابقناه مع بعض النهاردة|اللي طاردناه مع بعض النهاردة|اللي ركضناه مع بعض النهاردة|اللي مشيناه مع بعض النهاردة|اللي زحفناه مع بعض النهاردة|اللي هرولناه مع بعض النهاردة|اللي أسرعناه مع بعض النهاردة|اللي تسللناه مع بعض النهاردة|اللي تجولناه مع بعض النهاردة|اللي تمشيناه مع بعض النهاردة|اللي زقيناه النهاردة في الحصة|اللي هزيناه النهاردة في الحصة|اللي ضغطناه النهاردة في الحصة|اللي قرصناه النهاردة في الحصة|اللي وكزناه النهاردة في الحصة|اللي لوحناه النهاردة في الحصة|اللي دورناه النهاردة في الحصة|اللي خبطناه النهاردة في الحصة|اللي كسرناه النهاردة في الحصة|اللي سكرناه النهاردة في الحصة|اللي دفعناه النهاردة في الحصة|اللي رفعناه النهاردة في الحصة|اللي جرينا النهاردة في الحصة|اللي سابقناه النهاردة في الحصة|اللي مشيناه النهاردة في الحصة|اللي طيرناه مع بعض النهاردة|اللي طيّرناه مع بعض النهاردة|اللي حلقناه مع بعض النهاردة|اللي حلّقناه مع بعض النهاردة|اللي رفرفناه مع بعض النهاردة|اللي حوّمناه مع بعض النهاردة|اللي تسلقناه مع بعض النهاردة|اللي صعدناه مع بعض النهاردة|اللي نزلناه مع بعض النهاردة|اللي هبطناه مع بعض النهاردة|اللي قفزناه مع بعض النهاردة|اللي طيرناه النهاردة في الحصة|اللي حلقناه النهاردة في الحصة|اللي رفرفناه النهاردة في الحصة|اللي صعدناه النهاردة في الحصة|اللي أبحرناه مع بعض النهاردة|اللي جدفناه مع بعض النهاردة|اللي غصناه مع بعض النهاردة|اللي سبحناه مع بعض النهاردة|اللي طفناه مع بعض النهاردة|اللي رسيناه مع بعض النهاردة|اللي أقلعناه مع بعض النهاردة|اللي خضناه مع بعض النهاردة|اللي عبرناه مع بعض النهاردة|اللي أبحرناه النهاردة في الحصة|اللي جدفناه النهاردة في الحصة|اللي غصناه النهاردة في الحصة|اللي سبحناه النهاردة في الحصة|اللي اصطدناه مع بعض النهاردة|اللي صيدناه مع بعض النهاردة|اللي قنصناه مع بعض النهاردة|اللي شبكناه مع بعض النهاردة|اللي خطفناه مع بعض النهاردة|اللي مسكناه مع بعض النهاردة|اللي قبضناه مع بعض النهاردة|اللي أسرناه مع بعض النهاردة|اللي حبسناه مع بعض النهاردة|اللي اصطدناه النهاردة في الحصة|اللي صيدناه النهاردة في الحصة|اللي قنصناه النهاردة في الحصة|اللي شبكناه النهاردة في الحصة|اللي حصدناه مع بعض النهاردة|اللي قطفناه مع بعض النهاردة|اللي جمعناه مع بعض النهاردة|اللي لميناه مع بعض النهاردة|اللي رويناه مع بعض النهاردة|اللي سقيناه مع بعض النهاردة|اللي جززناه مع بعض النهاردة|اللي حشيناه مع بعض النهاردة|اللي رعيناه مع بعض النهاردة|اللي ذريناه مع بعض النهاردة|اللي نثرناه مع بعض النهاردة|اللي بذرناه مع بعض النهاردة|اللي حرثناه مع بعض النهاردة|اللي حصدناه النهاردة في الحصة|اللي قطفناه النهاردة في الحصة|اللي جمعناه النهاردة في الحصة|اللي لميناه النهاردة في الحصة|اللي عددناه مع بعض النهاردة|اللي وزناه مع بعض النهاردة|اللي صبيناه مع بعض النهاردة|اللي خلطناه مع بعض النهاردة|اللي قلبناه مع بعض النهاردة|اللي سكبناه مع بعض النهاردة|اللي عايرناه مع بعض النهاردة|اللي عجناه مع بعض النهاردة|اللي فردناه مع بعض النهاردة|اللي بشرناه مع بعض النهاردة|اللي قشرناه مع بعض النهاردة|اللي صفيناه مع بعض النهاردة|اللي طحناه مع بعض النهاردة|اللي هرسناه مع بعض النهاردة|اللي عصرناه مع بعض النهاردة|اللي عددناه النهاردة في الحصة|اللي وزناه النهاردة في الحصة|اللي صبيناه النهاردة في الحصة|اللي خلطناه النهاردة في الحصة|اللي كنسناه مع بعض النهاردة|اللي مسحناه مع بعض النهاردة|اللي نفضناه مع بعض النهاردة|اللي شطفناه مع بعض النهاردة|اللي دعكناه مع بعض النهاردة|اللي نشفناه مع بعض النهاردة|اللي فرشناه مع بعض النهاردة|اللي مشطناه مع بعض النهاردة|اللي رقعناه مع بعض النهاردة|اللي غزلناه مع بعض النهاردة|اللي كنسناه النهاردة في الحصة|اللي مسحناه النهاردة في الحصة|اللي نفضناه النهاردة في الحصة|اللي شطفناه النهاردة في الحصة|اللي صنفرناه مع بعض النهاردة|اللي دقيناه مع بعض النهاردة|اللي سمكرناه مع بعض النهاردة|اللي بيضناه مع بعض النهاردة|اللي محارناه مع بعض النهاردة|اللي بلطناه مع بعض النهاردة|اللي حزمناه مع بعض النهاردة|اللي كشفناه مع بعض النهاردة|اللي نورناه مع بعض النهاردة|اللي ضلمناه مع بعض النهاردة|اللي سخناه مع بعض النهاردة|اللي بردناه مع بعض النهاردة|اللي جمدناه مع بعض النهاردة|اللي دوبناه مع بعض النهاردة|اللي صنفرناه النهاردة في الحصة|اللي دقيناه النهاردة في الحصة|اللي سمكرناه النهاردة في الحصة|اللي بيضناه النهاردة في الحصة|اللي خرمناه مع بعض النهاردة|اللي صقلناه مع بعض النهاردة|اللي شحمناه مع بعض النهاردة|اللي زيتناه مع بعض النهاردة|اللي قفلناه مع بعض النهاردة|اللي فتحناه مع بعض النهاردة|اللي ثبتناه مع بعض النهاردة|اللي ركبناه مع بعض النهاردة|اللي نجرناه مع بعض النهاردة|اللي خرمناه النهاردة في الحصة|اللي صقلناه النهاردة في الحصة|اللي قفلناه النهاردة في الحصة|اللي ثبتناه النهاردة في الحصة|اللي غرزناه مع بعض النهاردة|اللي نقشناه مع بعض النهاردة|اللي صببناه مع بعض النهاردة|اللي طرقناه مع بعض النهاردة|اللي برشمناه مع بعض النهاردة|اللي ختمناه مع بعض النهاردة|اللي فككناه مع بعض النهاردة|اللي شديناه مع بعض النهاردة|اللي رخيناه مع بعض النهاردة|اللي سنناه مع بعض النهاردة|اللي حيكناه مع بعض النهاردة|اللي لصقناه مع بعض النهاردة|اللي قصصناه مع بعض النهاردة|اللي لونناه مع بعض النهاردة|اللي جدلناه مع بعض النهاردة|اللي لحمناه مع بعض النهاردة|اللي ثقبناه مع بعض النهاردة|اللي دهنناه مع بعض النهاردة|اللي طليناه مع بعض النهاردة|اللي زخرفناه مع بعض النهاردة|اللي خيطناه النهاردة في الحصة|اللي نسجناه النهاردة في الحصة|اللي غرزناه النهاردة في الحصة|اللي نقشناه النهاردة في الحصة|اللي طرقناه النهاردة في الحصة|اللي حيكناه النهاردة في الحصة|اللي لصقناه النهاردة في الحصة|اللي قصصناه النهاردة في الحصة|اللي لونناه النهاردة في الحصة|اللي قليناه مع بعض النهاردة|اللي سلقناه مع بعض النهاردة|اللي شويناه مع بعض النهاردة|اللي حمصناه مع بعض النهاردة|اللي دقناه مع بعض النهاردة|اللي طبخناه النهاردة في الحصة|اللي خبزناه النهاردة في الحصة|اللي قليناه النهاردة في الحصة|اللي سلقناه النهاردة في الحصة|اللي نظفناه مع بعض النهاردة|اللي غسلناه مع بعض النهاردة|اللي جففناه مع بعض النهاردة|اللي كويناه مع بعض النهاردة|اللي طرزناه مع بعض النهاردة|اللي صبغناه مع بعض النهاردة|اللي طبعناه مع بعض النهاردة|اللي صورناه مع بعض النهاردة|اللي سجلناه مع بعض النهاردة|اللي علقناه مع بعض النهاردة|اللي نشرناه مع بعض النهاردة|اللي نظفناه النهاردة في الحصة|اللي غسلناه النهاردة في الحصة|اللي صلحناه مع بعض النهاردة|اللي لمعناه مع بعض النهاردة|اللي لزقناه مع بعض النهاردة|اللي ربطناه مع بعض النهاردة|اللي لفيناه مع بعض النهاردة|اللي زينناه مع بعض النهاردة|اللي قطعناه مع بعض النهاردة|اللي طويناه مع بعض النهاردة|اللي حفرناه مع بعض النهاردة|اللي دهناه مع بعض النهاردة|اللي صلحناه النهاردة في الحصة|اللي زينناه النهاردة في الحصة|اللي عملناه مع بعض النهاردة|اللي شكلناه مع بعض النهاردة|اللي نحتناه مع بعض النهاردة|اللي نسجناه مع بعض النهاردة|اللي خيطناه مع بعض النهاردة|اللي طبخناه مع بعض النهاردة|اللي خبزناه مع بعض النهاردة|اللي زرعناه مع بعض النهاردة|اللي قسناه مع بعض النهاردة|اللي رتبناه مع بعض النهاردة|اللي نظمناه مع بعض النهاردة|اللي حضرناه مع بعض النهاردة|اللي عملناه النهاردة في الحصة|اللي رتبناه النهاردة في الحصة|اللي ذاكرناه مع بعض النهاردة|اللي رسمناه مع بعض النهاردة|اللي كتبناه مع بعض النهاردة|اللي صممناه مع بعض النهاردة|اللي بنيناه مع بعض النهاردة|اللي ناقشناه مع بعض النهاردة|اللي حللناه مع بعض النهاردة|اللي ترجمناه مع بعض النهاردة|اللي لوناه مع بعض النهاردة|اللي اخترعناه مع بعض النهاردة|اللي صنعناه مع بعض النهاردة|اللي رسمناه النهاردة في الحصة|اللي كتبناه النهاردة في الحصة|اللي ارتجلناه مع بعض النهاردة|اللي ارتجلناها مع بعض النهاردة|اللي قلدناه مع بعض النهاردة|اللي حاكيناه مع بعض النهاردة|اللي غنيناه مع بعض النهاردة|اللي أنشدناه مع بعض النهاردة|اللي تلوناه مع بعض النهاردة|اللي جسدناه النهاردة في الحصة|اللي نفذناه النهاردة في الحصة|اللي طبقناه النهاردة في الحصة|اللي لعبناه النهاردة في الحصة|اللي أديناه مع بعض النهاردة|اللي أديناها مع بعض النهاردة|اللي جسدناه مع بعض النهاردة|اللي جسدناها مع بعض النهاردة|اللي نفذناه مع بعض النهاردة|اللي طبقناه مع بعض النهاردة|اللي لعبناه مع بعض النهاردة|اللي أديناه النهاردة في الحصة|اللي أديناها النهاردة في الحصة|اللي مثلناه النهاردة في الحصة|اللي أظهرناه مع بعض النهاردة|اللي أظهرناها مع بعض النهاردة|اللي ظهرناه مع بعض النهاردة|اللي عرضناه مع بعض النهاردة|اللي عرضناها مع بعض النهاردة|اللي قدمناه مع بعض النهاردة|اللي قدمناها مع بعض النهاردة|اللي مثلناه مع بعض النهاردة|اللي مثلناها مع بعض النهاردة|اللي أظهرناه النهاردة في الحصة|اللي أظهرناها النهاردة في الحصة|اللي عرضناه النهاردة في الحصة|اللي عرضناها النهاردة في الحصة|اللي قدمناه النهاردة في الحصة|اللي قدمناها النهاردة في الحصة|اللي بيناها مع بعض النهاردة|اللي أبناه مع بعض النهاردة|اللي أوضحناها مع بعض النهاردة|اللي فسرناها مع بعض النهاردة|اللي بيناه النهاردة في الحصة|اللي بيناها النهاردة في الحصة|اللي وضحناه النهاردة في الحصة|اللي أوضحناه النهاردة في الحصة|اللي وضحناه مع بعض النهاردة|اللي وضحناها مع بعض النهاردة|اللي شرحناه مع بعض النهاردة|اللي شرحناها مع بعض النهاردة|اللي فسرناه مع بعض النهاردة|اللي بيناه مع بعض النهاردة|اللي أوضحناه مع بعض النهاردة|اللي لخصناه مع بعض النهاردة|اللي لخصناها مع بعض النهاردة|اللي أوجزناه مع بعض النهاردة|اللي اختصرناه مع بعض النهاردة|اللي لخصناه النهاردة|اللي راجعناه مع بعض النهاردة|اللي راجعناها مع بعض النهاردة|اللي استعرضناه مع بعض النهاردة|اللي كررناه مع بعض النهاردة|اللي حفظناه مع بعض النهاردة|اللي حفظناها مع بعض النهاردة|اللي استظهرناه مع بعض النهاردة|اللي اتمرنا عليه مع بعض النهاردة|اللي تمرنا عليه مع بعض النهاردة|اللي اتدربنا عليه مع بعض النهاردة|اللي تدربنا عليه مع بعض النهاردة|اللي اشتغلنا عليه مع بعض النهاردة|اللي غطيناه مع بعض النهاردة|اللي علمناه النهاردة في الحصة|اللي شرحناه النهاردة في الحصة|اللي راجعناه النهاردة في الحصة|اللي تدربنا عليه النهاردة في الحصة|اللي ناقشناه النهاردة في الحصة|اللي تعلمناه النهاردة في الحصة|اللي أخدناه النهاردة في الحصة|اللي درسناه النهاردة في الدرس|اللي شرحته النهاردة في الحصة|اللي أخدناه في الحصة|اللي شرحناه النهاردة في الدرس|محتوى الحصة بتاعة النهاردة|اللي اتشرح النهاردة في الحصة|شرح درس النهاردة|محتوى الحصة النهاردة|اللي أخدناه في الدرس|اللي اتشرح في الحصة|اللي اتشرح في الدرس|شرح الحصة النهاردة|درس النهاردة كان عن إيه|شرحنا إيه في الدرس|أخدنا إيه في الحصة|اللي درسناه في الدرس|محتوى حصة اليوم|عنوان الحصة النهاردة|شرحنا إيه في الحصة|أخدنا إيه في الدرس|اللي درسناه في الحصة|محتوى درس اليوم|عنوان حصة النهاردة|شرحنا إيه النهاردة|أخدنا إيه النهاردة|اللي خدناه في الحصة|محتوى النهاردة|عنوان درس النهاردة|موضوع النهاردة|محتوى درس النهاردة|شرح حصة النهاردة|اللي خدناه النهاردة|اتكلمنا النهاردة عن|اللي اتعلموه النهاردة|اللي شرحته النهاردة|موضوع درس النهاردة|درس اليوم كان|اتشرح النهاردة|أخدنا في الحصة|اللي اتقال في الحصة|اللي أخدناه النهاردة|موضوع حصة النهاردة|شرحنا النهاردة|اتعلمنا النهاردة|درسنا النهاردة|محتوى حصة النهاردة|اللي درسناه النهاردة|درس النهاردة كان عن|شرح النهاردة|اللي اتشرح النهاردة|النهارده درسنا|درسنا النهارده|اللي أخدناه اليوم|موضوع حصة اليوم|شرحنا في الحصة|اتكلمنا النهارده عن|موضوع درس اليوم|درس اليوم عن|شرحنا اليوم|تعلمنا اليوم|النهارده أخدنا|أخدنا النهارده|حصة النهارده عن|موضوع حصة النهارده|درس النهارده عن|النهارده شرحنا|اتعلمنا النهارده|موضوعنا النهارده|اللي شرحناه النهارده|شرحنا النهارده|اللي اتشرح النهارده|اللي اتعلمناه|اللي أخدناه النهارده|اللي أخدناه|اللي خدناه النهارده|اللي درسناه النهارده|اللي هنشرحه|ما شرحناه|موضوع اللقاء|شرح النهارده|درس النهارده|حصة النهارده|موضوع اليوم|عنوان المحاضرة|شرح الدرس|اللي درسناه|ما تم تدريسه|هدف الدرس|ناتج التعلم|التركيز على|محتوى الحصة|شرح الحصة|اللي اتشرح|ما درسناه|نقطة الدرس|هدف الحصة|المهارة|القاعدة|محور الحصة|فكرة الحصة|عنوان الموضوع|المحتوى|موضوع الدرس|مضمون الحصة|ما تم شرحه|شرح اليوم|محتوى الدرس|عنوان الحصة|فكرة الدرس|موضوع الحصة|درس اليوم|محور الدرس|عنوان الدرس|العنوان|الشرح|شرح|الدرس|درس|الموضوع|موضوع|ملخص|الملخص|الهدف|هدف)\s*[:：]\s*/, '') // R53 موضوع الحصة/درس اليوم/محور; R52 عنوان الدرس:/الهدف: // R51 ملخص:; R49/R50 Arabic label dropped whole title
      .replace(/^lektion\s+(?=[A-ZÄÖÜ])/i, '');
    if (title.length < 3 || title.length > MAX_TITLE_CHARS) continue;
    if (/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(title)) continue;
    const words = title.split(/\s+/).filter(Boolean);
    if (words.length < 2 || words.length > MAX_TITLE_OPTION_WORDS) continue;
    const lowered = title.toLowerCase();
    if (TITLE_OPTION_HOMEWORK_WORDS.some((w) => lowered.includes(w))) continue;
    // R46: a leading Aufgabe/Homework label is homework, not a title.
    if (/^(hausaufgabe|homework|aufgabe)\b/.test(lowered)) continue;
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
  const generateText = opts.generateText ?? generateAiTextLazy;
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
  const parts = [str46(summary?.title).trim(), str46(summary?.explainedAr).trim()];
  if (str46(summary?.homeworkAr).trim()) {
    parts.push(`الواجب: ${str46(summary?.homeworkAr).trim()}`);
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
  const homework = str46(summary?.homeworkAr).trim()
    ? str46(summary?.homeworkAr).trim()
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
  const items = Array.isArray(raw) ? raw
    : typeof raw === 'string' ? raw.split(/\r?\n/)
    : raw && typeof raw === 'object' ? Object.values(raw as Record<string, unknown>) : [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    // Team26: over-long options trim to the cap at a WORD boundary —
    // a raw slice cut the last word mid-way into the report field.
    if (typeof item !== 'string') continue;
    // R48: 'الواجب: حل…' label kept in the tappable option.
    const cleanedOption = stripListMarker47(cleanSentence(stripListMarker47(item)))
      // R118: any '<sound> exercise/homework/task/assignment for
      // home:' label frame, not only the listed sound words.
      // R119: at-home/plural/practice/hyphen/homework-first kin.
      // R120: bare/tonight/for tomorrow/this week/for the weekend
      // tails and bare homework-first labels.
      // R122: on/due/by-weekday, next-lesson bare, before/after
      // class, morning/afternoon, over/during weekend, holidays,
      // homework-task hyphen, practices plural.
      // R121: next-week/due+by-tomorrow/before-next/after-school/
      // evening/weekday tails, homework-assignment double noun,
      // noun-first (practice wham) labels.
      // R123: for-tonight/next-session/in-class/holidays/
      // this+next weekend/next-week tails, homework exercise(s).
      // R127: due tonight, daily/weekly/monthly/yearly/
      // annual, weekend/holiday/season, group/class/
      // individual/pair/solo/team, this session, extra/
      // additional/optional/mandatory/required/graded/
      // ungraded, online quiz, take-home/in-class.
      // R126: due/by/for next month/week/term, this/next year,
      // at/tomorrow night, next morning, summer, for the group,
      // homework reading/writing/…/oral noun suffix.
      // R124: due-next-lesson/class, break, this/next/during
      // term, tasks/activity/activities, in-holidays/at-weekend,
      // for this/next weekend, for (the) class/lesson.
      .replace(/^(?:[a-z]+[- ](?:exercises?|homework(?:[- ](?:assignments?|tasks?|exercises?|worksheets?|activit(?:y|ies)|reading|writing|listening|speaking|grammar|vocabulary|revision|practice|quiz|test|project|presentation|printable|written|oral))?|tasks?|assignments?|practices?)(?: (?:for home|at home|for tomorrow|for tonight|tonight|this week|next week|for next week|next session|in class|over the holidays|during the holidays|this weekend|next weekend|due tomorrow|by tomorrow|before next lesson|before next class|after school|this evening|tomorrow evening|in the evening|for the weekend|over the weekend|during the weekend|for the holidays|for next lesson|for next class|for the next lesson|for the next class|next lesson|next class|due next lesson|due next class|for the break|over the break|during the break|this term|next term|during term|in the holidays|at the weekend|for this weekend|for next weekend|for class|for the class|for the lesson|due next week|for the next session|online|by next lesson|by next class|by next session|for the course|this month|next month|before class|after class|in the morning|tomorrow morning|this afternoon|for (?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|on (?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|due (?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|by (?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|(?:due|by|for) (?:next|this) (?:week|month|term|semester|year|session|lesson|class)|(?:this|next|last) (?:year|month|term|semester)|at night|tomorrow night|next (?:morning|evening|night)|(?:over|during|for|in) (?:the )?(?:summer|winter|spring|autumn|fall)|for the (?:group|student|students|teacher)|due tonight|daily|weekly|monthly|yearly|annual|weekend|holiday|summer|winter|spring|autumn|fall|group|class|individual|pair|solo|team|this session|extra|additional|optional|mandatory|required|graded|ungraded|online quiz|take-home|in-class))?|exercise for [a-z]+ at home|home [a-z]+ exercise|(?:homework|practices?|exercises?|tasks?|assignments?) [a-z]+(?: (?:for home|at home|for tomorrow|for tonight|tonight|this week|next week|for next week|next session|in class|over the holidays|during the holidays|this weekend|next weekend|for the weekend|over the weekend|during the weekend|next lesson|next class|before class|after class|in the morning|tomorrow morning|this afternoon|on (?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|due (?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|by (?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)|(?:due|by|for) (?:next|this) (?:week|month|term|semester|year|session|lesson|class)|(?:this|next|last) (?:year|month|term|semester)|at night|tomorrow night|next (?:morning|evening|night)|(?:over|during|for|in) (?:the )?(?:summer|winter|spring|autumn|fall)|for the (?:group|student|students|teacher)|due tonight|daily|weekly|monthly|yearly|annual|weekend|holiday|summer|winter|spring|autumn|fall|group|class|individual|pair|solo|team|this session|extra|additional|optional|mandatory|required|graded|ungraded|online quiz|take-home|in-class))?|[a-z]+ homework (?:task|assignment)(?: (?:for home|at home|for tomorrow|tonight))?|[a-z]+ed exercise for home)\s*[:：-]\s*/i, '')
      // R49: Hausaufgabe:/HW:/واجب:/الواجب المنزلي:/الواجب - labels kept.
      // R128: homework tail word sequence (morning/evening,
      // compulsory/voluntary/remedial/enrichment/challenge/bonus/
      // catch-up/make-up, spelling/dictation/translation/
      // conjugation/memorization/handwriting, this class, last
      // session, final/midterm, weekly quiz, spelling test,
      // reading/listening comprehension, vocabulary quiz, grammar
      // exercise, writing task, speaking practice).
      .replace(/^[a-z]+ homework (?:(?:morning|evening|compulsory|voluntary|remedial|enrichment|challenge|bonus|catch-up|make-up|spelling|dictation|translation|conjugation|memorization|handwriting|this|last|class|session|final|midterm|weekly|quiz|test|reading|listening|comprehension|vocabulary|grammar|exercise|writing|task|speaking|practice) )*(?:morning|evening|compulsory|voluntary|remedial|enrichment|challenge|bonus|catch-up|make-up|spelling|dictation|translation|conjugation|memorization|handwriting|class|session|final|midterm|quiz|test|comprehension|exercise|task|practice)\s*[:：-]\s*/i, '')
      // R129: homework tail word sequence (afternoon/night/
      // today/tomorrow, creative/research/practical/theoretical/
      // review/drill/exam/pronunciation/composition/essay).
      .replace(/^[a-z]+ homework (?:(?:afternoon|night|today|tomorrow|creative|research|practical|theoretical|review|drill|exam|pronunciation|composition|essay) )*(?:afternoon|night|today|tomorrow|creative|research|practical|theoretical|review|drill|exam|pronunciation|composition|essay)\s*[:：-]\s*/i, '')
      // R130: homework <weekday>/holidays + subject kin tail.
      .replace(/^[a-z]+ homework (?:(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|holidays|phonics|cursive|tracing|coloring|colouring|art|music|science|math|maths|history|geography|memorising|memorizing|biology|chemistry|physics|religion|computing|drama|dance|sport|sports|engineering|business|economics|design|technology|media) )*(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|holidays|phonics|cursive|tracing|coloring|colouring|art|music|science|math|maths|history|geography|memorising|memorizing|biology|chemistry|physics|religion|computing|drama|dance|sport|sports|engineering|business|economics|design|technology|media)\s*[:：-]\s*/i, '')
      // R131: homework weekdays|term|semester|vacation|break|civics|ethics|philosophy|psychology|sociology|literature|poetry|algebra|geometry|arithmetic|conversation|classwork|coursework|lesson|unit|chapter|module|yesterday tail.
      .replace(/^[a-z]+ homework (?:(?:weekdays|term|semester|vacation|break|civics|ethics|philosophy|psychology|sociology|literature|poetry|algebra|geometry|arithmetic|conversation|classwork|coursework|lesson|unit|chapter|module|yesterday) )*(?:weekdays|term|semester|vacation|break|civics|ethics|philosophy|psychology|sociology|literature|poetry|algebra|geometry|arithmetic|conversation|classwork|coursework|lesson|unit|chapter|module|yesterday)\s*[:：-]\s*/i, '')
      // R132: homework *work kin + pottery/calligraphy/
      // typing/coding/programming/robotics/astronomy/geology/
      // ecology/botany/zoology tail.
      .replace(/^[a-z]+ homework (?:(?:homework|homeworks|schoolwork|seatwork|busywork|fieldwork|labwork|groupwork|pairwork|teamwork|artwork|paperwork|pottery|calligraphy|typing|coding|programming|robotics|astronomy|geology|ecology|botany|zoology) )*(?:homework|homeworks|schoolwork|seatwork|busywork|fieldwork|labwork|groupwork|pairwork|teamwork|artwork|paperwork|pottery|calligraphy|typing|coding|programming|robotics|astronomy|geology|ecology|botany|zoology)\s*[:：-]\s*/i, '')
      // R133: homework workbook/textbook/notebook/journal/diary/
      // flashcards/sentences/words/letters/numbers/dialogue/
      // summary/questions/answers/problems/examples/notes/
      // preparation/study/training/mission/quest/adventure/game/
      // puzzle + politics/theatre/painting/drawing/sculpture/
      // photography/film/cinema/prose/fiction/mathematics/
      // calculus/statistics/trigonometry/informatics/medicine/
      // law/marketing/accounting/finance/management/theology/
      // linguistics/phonetics/phonology/morphology/syntax/
      // semantics/pragmatics tail.
      .replace(/^[a-z]+ homework (?:(?:workbook|textbook|notebook|journal|diary|flashcards|sentences|words|letters|numbers|dialogue|summary|questions|answers|problems|examples|notes|preparation|study|training|mission|quest|adventure|game|puzzle|politics|theatre|theater|painting|drawing|sculpture|photography|film|cinema|prose|fiction|nonfiction|mathematics|calculus|statistics|trigonometry|informatics|medicine|law|marketing|accounting|finance|management|theology|linguistics|phonetics|phonology|morphology|syntax|semantics|pragmatics) )*(?:workbook|textbook|notebook|journal|diary|flashcards|sentences|words|letters|numbers|dialogue|summary|questions|answers|problems|examples|notes|preparation|study|training|mission|quest|adventure|game|puzzle|politics|theatre|theater|painting|drawing|sculpture|photography|film|cinema|prose|fiction|nonfiction|mathematics|calculus|statistics|trigonometry|informatics|medicine|law|marketing|accounting|finance|management|theology|linguistics|phonetics|phonology|morphology|syntax|semantics|pragmatics)\s*[:：-]\s*/i, '')
      // R134: homework aesthetics/logic/rhetoric/culture/
      // handout/paragraph/story/poem/song/video/audio/
      // recording/memorisation/recitation/anatomy/physiology/
      // biochemistry/genetics/microbiology/immunology/
      // pathology/pharmacology/surgery/paediatrics/pediatrics/
      // dentistry/nursing/architecture/agriculture/veterinary/
      // journalism/tourism/hospitality/logistics/
      // entrepreneurship tail.
      .replace(/^[a-z]+ homework (?:aesthetics|logic|rhetoric|culture|handout|paragraph|story|poem|song|video|audio|recording|memorisation|recitation|anatomy|physiology|biochemistry|genetics|microbiology|immunology|pathology|pharmacology|surgery|paediatrics|pediatrics|dentistry|nursing|architecture|agriculture|veterinary|journalism|tourism|hospitality|logistics|entrepreneurship)\s*[:：-]\s*/i, '')
      // R136: homework -ness/-ity kin (kindness..sleepiness,
      // creativity..sustainability).
      // R137: homework -dom/-hood kin (kingdom..princesshood).
      .replace(/^[a-z]+ homework (?:kingdom|freedom|wisdom|boredom|stardom|fandom|martyrdom|serfdom|chiefdom|earldom|dukedom|princedom|popedom|officialdom|christendom|heathendom|gangsterdom|childhood|adulthood|motherhood|fatherhood|brotherhood|sisterhood|neighborhood|neighbourhood|livelihood|priesthood|knighthood|bachelorhood|widowhood|parenthood|babyhood|boyhood|girlhood|manhood|womanhood|falsehood|likelihood|hardihood|monkhood|sainthood|statehood|nationhood|personhood|selfhood|godhood|maidenhood|spinsterhood|toddlerhood|teenhood|orphanhood|widowerhood|cousinhood|aunthood|unclehood|grandmotherhood|grandfatherhood|squirehood|pagehood|servanthood|slavehood|apprenticehood|studenthood|teacherhood|scholarhood|authorhood|poethood|kinghood|queenhood|princehood|princesshood)\s*[:：-]\s*/i, '')
      // R138: homework -ment/-ance kin (movement..torment,
      // importance..vigilance).
      .replace(/^[a-z]+ homework (?:movement|moment|comment|document|element|instrument|experiment|government|environment|development|achievement|improvement|excitement|agreement|argument|payment|treatment|department|apartment|equipment|entertainment|advertisement|announcement|appointment|disappointment|embarrassment|encouragement|engagement|enjoyment|establishment|investment|involvement|judgment|judgement|measurement|parliament|punishment|replacement|requirement|retirement|statement|tournament|assessment|attachment|attempt|cement|compliment|component|contentment|detachment|enrollment|enrolment|fulfillment|fulfilment|harassment|implement|imprisonment|increment|inducement|installment|instalment|lament|monument|nourishment|ornament|placement|predicament|procurement|recruitment|refinement|refreshment|regiment|reinforcement|resentment|sediment|segment|sentiment|settlement|shipment|supplement|temperament|testament|torment|importance|performance|appearance|distance|instance|substance|resistance|assistance|attendance|insurance|guidance|acceptance|allowance|ambulance|appliance|balance|chance|entrance|glance|ignorance|maintenance|obedience|presence|romance|significance|stance|tolerance|variance|abundance|acquaintance|allegiance|alliance|annoyance|arrogance|assurance|avoidance|brilliance|circumstance|clearance|compliance|conveyance|defiance|deliverance|dominance|elegance|endurance|fragrance|governance|grievance|hindrance|inheritance|insignificance|observance|perseverance|radiance|reliance|remembrance|repentance|resemblance|resonance|severance|surveillance|temperance|utterance|vengeance|vigilance)\s*[:：-]\s*/i, '')
      // R139: homework -ence kin (silence..inference).
      .replace(/^[a-z]+ homework (?:silence|patience|confidence|evidence|audience|preference|reference|difference|existence|independence|intelligence|violence|offence|defence|pretence|consequence|convenience|correspondence|excellence|innocence|negligence|sequence|absence|sentence|licence|essence|experience|influence|conference|residence|competence|diligence|eloquence|emergence|indulgence|insistence|persistence|resilience|sentience|subsequence|transference|vehemence|abstinence|acquiescence|adherence|affluence|ambivalence|benevolence|coherence|confluence|conscience|consistence|contingence|decadence|deference|dependence|despondence|diffidence|divergence|effluence|eminence|equivalence|exuberance|immanence|imminence|impatience|impertinence|imprudence|incidence|incoherence|incompetence|inconvenience|indifference|indigence|inference)\s*[:：-]\s*/i, '')
      // R140: homework -ency kin (agency..transparency).
      // R141: homework -ancy/-cy kin (infancy..obstinacy).
      .replace(/^[a-z]+ homework (?:infancy|dormancy|piquancy|mordancy|flagrancy|fragrancy|verdancy|redundancy|flamboyancy|brilliancy|democracy|bureaucracy|aristocracy|autocracy|theocracy|plutocracy|meritocracy|technocracy|diplomacy|pharmacy|privacy|intimacy|supremacy|accuracy|piracy|conspiracy|literacy|numeracy|advocacy|candidacy|delicacy|intricacy|fallacy|legitimacy|immediacy|normalcy|bankruptcy|secrecy|efficacy|obstinacy)\s*[:：-]\s*/i, '')
      // R142: homework -ity kin (dignity..propensity).
      .replace(/^[a-z]+ homework (?:dignity|gravity|sanity|vanity|charity|scarcity|capacity|audacity|tenacity|veracity|ferocity|velocity|animosity|monstrosity|adversity|prosperity|humility|hostility|fertility|probability|authority|majority|minority|priority|seniority|superiority|inferiority|identity|necessity|intensity|density|immensity|propensity)\s*[:：-]\s*/i, '')
      // R143: homework -ism kin (realism..materialism).
      .replace(/^[a-z]+ homework (?:realism|idealism|optimism|pessimism|heroism|patriotism|nationalism|capitalism|socialism|communism|feminism|racism|sexism|ageism|classism|elitism|populism|liberalism|conservatism|radicalism|extremism|terrorism|vandalism|plagiarism|criticism|athleticism|magnetism|mechanism|organism|metabolism|alcoholism|materialism)\s*[:：-]\s*/i, '')
      // R144: homework -ist kin (artist..optimist).
      .replace(/^[a-z]+ homework (?:artist|scientist|dentist|tourist|journalist|novelist|pianist|violinist|guitarist|cyclist|motorist|florist|chemist|physicist|biologist|geologist|psychologist|sociologist|economist|linguist|specialist|generalist|activist|feminist|racist|sexist|ageist|elitist|populist|realist|idealist|optimist)\s*[:：-]\s*/i, '')
      // R146: homework -ist kin (allergist..toxicologist).
      .replace(/^[a-z]+ homework (?:allergist|endocrinologist|gastroenterologist|hematologist|oncologist|radiologist|pathologist|anesthesiologist|psychiatrist|environmentalist|conservationist|dramatist|humorist|satirist|saxophonist|trombonist|clarinetist|oboist|bassoonist|percussionist|vibraphonist|urologist|nephrologist|pulmonologist|rheumatologist|immunologist|virologist|bacteriologist|parasitologist|toxicologist)\s*[:：-]\s*/i, '')
      // R147: homework -ist kin (epidemiologist..carcinologist).
      // R149: homework -ist kin (astrophysicist..epigraphist).
      .replace(/^[a-z]+ homework (?:astrophysicist|geophysicist|biophysicist|neurobiologist|molecularbiologist|cellbiologist|marinebiologist|evolutionarybiologist|developmentalbiologist|computationalbiologist|syntheticbiologist|astrobiologist|exobiologist|cryobiologist|radiobiologist|photobiologist|gerontologist|thanatologist|suicidologist|victimologist|criminologist|penologist|museologist|vexillologist|numismatist|philatelist|deltiologist|bibliophilist|cartophilist|epigraphist|papyrologist|assyriologist|egyptologist|sinologist|indologist|iranologist|turkologist|mongolist|tibetologist|japanologist|slavist|romanist|germanist|anglicist|hispanist|hellenist|latinist|arabist|hebraist|coptologist|koreanist|vietnamist|thaiist|burmeseist|khmerist|laoist|tibetist|nepaliist|bengalist|tamilist|teluguist|kannadaist|malayalamist|marathist|gujaratist|punjabiist|pashtoist|kurdist|berberist|amharist|hausaist|yorubaist|igboist|swahilist|zuluist|xhosaist|somaliist|oromoist|tigrinyaist|wolofist|bambaraist|akanist|eweist|gaist|dagbaniist|mooreist|lingalaist|kikongoist|tshilubaist|fulanist|nupeist|idomaist|ebiraist|igalaist|jukunist|kanuriist|shuwaist|tuaregist|songhaiist|mandinkaist|sererist|diolaist|balantaist|manjakuist|papelist|temneist|mendeist|limbaist|bijagosist|kissiist|fulaniist|sothoist|tswanaist|shonaist|swahiliist|kikuyuist|luoist|maasaiist|amharaist|afarist|sidamaist|gurageist|harariist|dinkaist|nuerist|shillukist|bariist|azandeist|mangbetuist|lubaist|pediist|vendaist|tsongaist|ndebelelist|karangaist|zezuruist|manyikaist|ndauist|kalangaist|loziist|tongaist|bembaist|nyanjaist|chewaist|tumbukaist|yaoist|makondeist|sukumaist|nyamweziist|hayaist|gogoist|heheist|benaist|nyakyusaist|kingaist|pogoroist|ndengerekoist|zaramoist|luguruist|kaguruist|doeist|kwereist|matumbiist|ngindoist|mweraist|makuaist|lomweist|chuaboist|senaist|ndongaist|kwanyamaist|hereroist|namaist|damaraist|sanist|khoikhoiist|himbaist|ovamboist|kavangoist|mbukushuist|mafweist|subiyaist|yeyiist|ngwatoist|kwenaist|ngwaketseist|tawanaist|kgatlaist|rolongist|kwangaliist|nkoyaist|totelaist|ilaist|lenjeist|soliist|lalaist|bisaist|lambaist|kaondeist|luvaleist|chokweist|lundaist|mbundaist|lucaziist|nkangalaist|ngangelaist|humbeist|kwambiist|mambweist|namwangaist|korekoreist|chichewaist|ngoniist|fijianist|samoanist|tonganist|tahitianist|maoriist|hawaiianist|chamorroist|palauanist|marshalleseist|kiribatiist|tuvaluanist|nauruanist|bislamist|tokpisinist|motuist|rotumanist|niueanist|tokelauanist|wallisianist|futunanist|rarotonganist|pukapukanist|manihikiist|rapaist|mangarevanist|marquesanist|paumotuist|australist|morioriist|norfolkist|pitkernist|pijinist|kuanuaist|tolaiist|dukdukist|yabemist|motuanist|hiriist|kwaraaeist|areareist|langalangaist|toabaitaist|baeleleaist|fatalekaist|baeguist|lauist|arosiist|saaaist|orohaist|marauist|kwaioist|bugotuist|zabanaist|rovianaist|marovoist|ghanonggaist|chekeholoist|tamamboist|tolomakoist|sakaoist|bieriaist|paamaist|lonwolwolist|apmaist|skeist|roriaist|motaist|mwotlapist|vurasist|lehalurupist|sowaist|dorigist|koroist|olratist|lakonist|merlavist|vatrataist|tangoaist|arakiist|radeist|tamateist|nariist|maluaist|navutist|vinmavisist|vunapuist|netwarist|uripivist|vaoist|atchinist|malakulaist|ambrymist|pentecostist|maewoist|ambaeist|santoist|efateist|tannaist|erromangoist|futunaist|wallisist|samoaist|fijiist|tuvaluist|nauruist|palauist|marshallist|micronesiaist|solomonist|vanuatuist|tahitiist|marquesasist|cookist|niueist|tokelauist|chathamist|kermadecist)\s*[:：-]\s*/i, '')
      // R148: homework -ist kin (mammalogist..chronobiologist).
      .replace(/^[a-z]+ homework (?:mammalogist|conchologist|lepidopterist|coleopterist|dipterist|hymenopterist|myrmecologist|primatologist|cetologist|oologist|mineralogist|petrologist|seismologist|volcanologist|glaciologist|limnologist|climatologist|hydrologist|pedologist|bryologist|lichenologist|mycologist|phycologist|algologist|dendrologist|agrostologist|pteridologist|palynologist|aerobiologist|chronobiologist)\s*[:：-]\s*/i, '')
      .replace(/^[a-z]+ homework (?:epidemiologist|gynecologist|proctologist|podiatrist|audiologist|geneticist|microbiologist|pharmacologist|embryologist|histologist|cytologist|serologist|hematopathologist|neuropathologist|psychotherapist|physiotherapist|occupationaltherapist|anatomist|physiologist|morphologist|taxonomist|systematist|paleontologist|ichthyologist|herpetologist|ornithologist|entomologist|arachnologist|malacologist|carcinologist)\s*[:：-]\s*/i, '')
      // R145: homework -ist kin (pessimist..nutritionist).
      .replace(/^[a-z]+ homework (?:pessimist|therapist|pharmacist|receptionist|columnist|cartoonist|organist|harpist|flutist|cellist|soloist|vocalist|lyricist|essayist|publicist|archivist|botanist|zoologist|ecologist|meteorologist|archaeologist|anthropologist|neurologist|cardiologist|dermatologist|ophthalmologist|orthodontist|optometrist|hygienist|nutritionist)\s*[:：-]\s*/i, '')
      .replace(/^[a-z]+ homework (?:agency|currency|fluency|frequency|urgency|tendency|dependency|consistency|efficiency|proficiency|residency|presidency|clemency|decency|latency|potency|regency|solvency|tangency|truancy|vacancy|emergency|expectancy|hesitancy|militancy|occupancy|pregnancy|relevancy|reluctancy|vibrancy|ascendancy|buoyancy|complacency|constancy|despondency|exigency|expediency|leniency|resiliency|sufficiency|transparency)\s*[:：-]\s*/i, '')
      .replace(/^[a-z]+ homework (?:kindness|darkness|brightness|happiness|sadness|readiness|weakness|greatness|goodness|softness|hardness|roughness|smoothness|sharpness|cleverness|politeness|rudeness|laziness|tidiness|neatness|cleanliness|dirtiness|emptiness|fullness|thickness|thinness|wideness|narrowness|deepness|shallowness|heaviness|lightness|wetness|dryness|warmness|coolness|freshness|sweetness|bitterness|sourness|saltiness|spiciness|richness|poorness|fairness|justness|truthfulness|usefulness|carefulness|helpfulness|thankfulness|hopefulness|fearfulness|shyness|boldness|calmness|quietness|loudness|sickness|fitness|illness|tiredness|sleepiness|creativity|productivity|sensitivity|responsibility|possibility|ability|quality|quantity|community|opportunity|university|curiosity|generosity|personality|nationality|mentality|reality|formality|informality|normality|originality|finality|totality|locality|centrality|morality|legality|equality|inequality|diversity|security|purity|maturity|obscurity|clarity|popularity|similarity|familiarity|regularity|singularity|plurality|duality|vitality|fatality|brutality|electricity|publicity|simplicity|complexity|flexibility|visibility|stability|capability|reliability|availability|sustainability)\s*[:：-]\s*/i, '')
      // R135: homework -ship kin (leadership..township).
      .replace(/^[a-z]+ homework (?:leadership|mentorship|internship|scholarship|fellowship|apprenticeship|craftsmanship|sportsmanship|showmanship|salesmanship|workmanship|penmanship|statesmanship|seamanship|horsemanship|marksmanship|brinkmanship|gamesmanship|oneupmanship|ownership|membership|partnership|relationship|friendship|championship|citizenship|dictatorship|authorship|readership|viewership|listenership|followership|sponsorship|guardianship|trusteeship|custodianship|stewardship|kingship|lordship|ladyship|worship|courtship|hardship|township)\s*[:：-]\s*/i, '')
      .replace(/^(?:bonk exercises for home|bonk exercise for home|exercise for bonk at home|home bonk exercise|bonk homework for home|bonked exercise for home|bonk task for home|bonk assignment for home|fizzle exercise for home|bloop exercise for home|boing exercise for home|sproing exercise for home|twang exercise for home|zip exercise for home|swoosh exercise for home|swish exercises for home|swish exercise for home|exercise for swish at home|home swish exercise|swish homework for home|swished exercise for home|swish task for home|swish assignment for home|patter exercise for home|squelch exercise for home|squish exercise for home|plink exercise for home|plonk exercise for home|dink exercise for home|tink exercise for home|chink exercise for home|chirr exercise for home|creak exercises for home|creak exercise for home|exercise for creak at home|home creak exercise|creak homework for home|creaked exercise for home|creak task for home|creak assignment for home|jangle exercise for home|thump exercise for home|sputter exercise for home|rumble exercise for home|grumble exercise for home|mumble exercise for home|stammer exercise for home|babble exercise for home|hum exercises for home|hum exercise for home|exercise for hum at home|home hum exercise|hum homework for home|hummed exercise for home|hum task for home|hum assignment for home|croak exercise for home|woof exercise for home|squall exercise for home|murmur exercise for home|whisper exercise for home|shout exercise for home|scream exercise for home|yell exercise for home|cry exercise for home|sob exercise for home|wail exercise for home|moan exercise for home|groan exercise for home|sigh exercise for home|sizzle exercises for home|exercise for sizzle at home|home sizzle exercise|sizzle homework for home|sizzled exercise for home|sizzle task for home|sizzle assignment for home|sizzle exercise for home|fizz exercise for home|bubble exercise for home|gurgle exercise for home|splash exercise for home|drip exercise for home|plop exercise for home|whirr exercises for home|exercise for whirr at home|home whirr exercise|whirr homework for home|whirred exercise for home|whirr task for home|whirr assignment for home|whirr exercise for home|whir exercise for home|bump exercise for home|boom exercise for home|crash exercise for home|smash exercise for home|shuffle exercise for home|rustle exercise for home|peal exercise for home|knell exercise for home|toll exercise for home|gong exercise for home|blip exercise for home|ping exercise for home|zing exercise for home|whoosh exercise for home|rattle exercises for home|exercise for rattle at home|home rattle exercise|rattle homework for home|rattled exercise for home|rattle task for home|rattle assignment for home|rattle exercise for home|clatter exercise for home|clink exercise for home|clank exercise for home|ding exercise for home|dong exercise for home|clang exercise for home|clunk exercise for home|thunk exercise for home|whack exercise for home|smack exercise for home|slap exercise for home|crackle exercise for home|tinkle exercise for home|tick exercise for home|tock exercise for home|click exercises for home|click exercise for home|exercise for click at home|home click exercise|click homework for home|clicked exercise for home|click task for home|click assignment for home|baa exercise for home|clap exercise for home|stomp exercise for home|tap exercise for home|knock exercise for home|ring exercise for home|beep exercise for home|thud exercise for home|bang exercise for home|pop exercise for home|snap exercise for home|crack exercise for home|whistle exercise for home|chime exercise for home|jingle exercise for home|pant exercises for home|pant exercise for home|exercise for pant at home|home pant exercise|pant homework for home|panted exercise for home|pant task for home|pant assignment for home|wheeze exercise for home|snore exercise for home|yawn exercise for home|hiccup exercise for home|burp exercise for home|belch exercise for home|cough exercise for home|sneeze exercise for home|laugh exercise for home|giggle exercise for home|chuckle exercise for home|gasp exercise for home|snort exercises for home|snort exercise for home|exercise for snort at home|home snort exercise|snort homework for home|snorted exercise for home|snort task for home|snort assignment for home|squeak exercise for home|yelp exercise for home|whine exercise for home|snarl exercise for home|trumpet exercise for home|gobble exercise for home|honk exercise for home|squawk exercise for home|screech exercise for home|trill exercise for home|warble exercise for home|chatter exercise for home|peep exercise for home|cackle exercise for home|bellow exercise for home|mewl exercise for home|neigh exercises for home|neigh exercise for home|exercise for neigh at home|home neigh exercise|neigh homework for home|neighed exercise for home|neigh task for home|neigh assignment for home|bleat exercise for home|moo exercise for home|oink exercise for home|bark exercise for home|meow exercise for home|roar exercise for home|howl exercise for home|growl exercise for home|purr exercise for home|whinny exercise for home|bray exercise for home|grunt exercise for home|squeal exercise for home|chirp exercise for home|tweet exercise for home|caw exercise for home|coo exercise for home|hoot exercise for home|quack exercise for home|cluck exercise for home|crow exercise for home|hiss exercise for home|buzz exercise for home|whimpering exercises for home|whimpering exercise for home|exercise for whimpering at home|home whimpering exercise|whimpering homework for home|whimpered exercise for home|whimpering task for home|whimpering assignment for home|choking exercise for home|gagging exercise for home|retching exercise for home|vomiting exercise for home|spitting exercise for home|drooling exercise for home|burping exercises for home|burping exercise for home|exercise for burping at home|home burping exercise|burping homework for home|burped exercise for home|burping task for home|burping assignment for home|hiccoughing exercise for home|sniffling exercise for home|belching exercise for home|mumbling exercise for home|muttering exercise for home|wheezing exercises for home|wheezing exercise for home|exercise for wheezing at home|home wheezing exercise|wheezing homework for home|wheezed exercise for home|wheezing task for home|wheezing assignment for home|huffing exercise for home|puffing exercise for home|blowing exercise for home|breathing exercise for home|inhaling exercise for home|exhaling exercise for home|sniffing exercise for home|snorting exercise for home|panting exercises for home|panting exercise for home|exercise for panting at home|home panting exercise|panting homework for home|panted exercise for home|panting task for home|panting assignment for home|gasping exercise for home|sobbing exercise for home|weeping exercise for home|wailing exercise for home|moaning exercise for home|groaning exercise for home|sighing exercise for home|squeaking exercises for home|squeaking exercise for home|exercise for squeaking at home|home squeaking exercise|squeaking homework for home|squeaked exercise for home|squeaking task for home|squeaking assignment for home|chirruping exercise for home|twittering exercise for home|chattering exercise for home|gibbering exercise for home|babbling exercise for home|murmuring exercise for home|whispering exercise for home|shouting exercise for home|screaming exercise for home|laughing exercise for home|giggling exercise for home|chuckling exercise for home|snoring exercise for home|sneezing exercise for home|coughing exercise for home|yawning exercise for home|hiccuping exercise for home|gobbling exercises for home|gobbling exercise for home|exercise for gobbling at home|home gobbling exercise|gobbling homework for home|gobbled exercise for home|gobbling task for home|gobbling assignment for home|clucking exercise for home|squawking exercise for home|hissing exercise for home|tweeting exercise for home|peeping exercise for home|cheeping exercise for home|cackling exercise for home|braying exercise for home|whinnying exercise for home|squealing exercise for home|yelping exercise for home|hooting exercises for home|hooting exercise for home|exercise for hooting at home|home hooting exercise|hooting homework for home|hooted exercise for home|hooting task for home|hooting assignment for home|howling exercise for home|trilling exercise for home|warbling exercise for home|cooing exercise for home|cawing exercise for home|screeching exercise for home|snorting exercise for home|grunting exercise for home|bleating exercise for home|neighing exercise for home|mooing exercise for home|oinking exercise for home|quacking exercise for home|honking exercise for home|chirping exercises for home|chirping exercise for home|exercise for chirping at home|home chirping exercise|chirping homework for home|chirped exercise for home|chirping task for home|chirping assignment for home|croaking exercise for home|roaring exercise for home|growling exercise for home|purring exercise for home|barking exercise for home|meowing exercise for home|buzzing exercises for home|buzzing exercise for home|exercise for buzzing at home|home buzzing exercise|buzzing homework for home|buzzed exercise for home|buzzing task for home|buzzing assignment for home|jumping exercise for home|skipping exercise for home|hopping exercise for home|stretching exercise for home|breathing exercise for home|humming exercises for home|humming exercise for home|exercise for humming at home|home humming exercise|humming homework for home|hummed exercise for home|summübung zuhause|humming task for home|humming assignment for home|whistling exercise for home|clapping exercise for home|dancing exercise for home|painting exercise for home|drawing exercise for home|singing exercises for home|singing exercise for home|exercise for singing at home|home singing exercise|singing homework for home|sung exercise for home|gesangsübung zuhause|singing task for home|singing assignment for home|recitation exercise for home|chanting exercise for home|storytelling exercise for home|debate exercise for home|discussion exercise for home|improvisation exercises for home|improvisation exercise for home|improvising exercise for home|exercise for improvising at home|home improvisation exercise|improvisation homework for home|improvised exercise for home|improvisation task for home|improvisation assignment for home|improvisationsübung zuhause|reenactment exercise for home|role-play exercise for home|acting exercise for home|drama exercise for home|performance exercises for home|performance exercise for home|performing exercise for home|exercise for performing at home|home performance exercise|performance homework for home|performed exercise for home|performance task for home|performance assignment for home|aufführungsübung zuhause|enactment exercise for home|staging exercise for home|demonstration exercises for home|demonstration exercise for home|demonstrating exercise for home|exercise for demonstrating at home|home demonstration exercise|demonstration homework for home|demonstrated exercise for home|demonstration task for home|demonstration assignment for home|demonstrationsübung zuhause|showcase exercise for home|presentation exercise for home|clarification exercises for home|clarification exercise for home|clarifying exercise for home|exercise for clarifying at home|home clarification exercise|clarification homework for home|clarified exercise for home|klärungsübung zuhause|clarification task for home|clarification assignment for home|explanation exercises for home|explaining exercise for home|exercise for explaining at home|home explanation exercise|explanation homework for home|explained exercise for home|erklärungsübung zuhause|summary exercise for home|summarizing exercise for home|summarising exercise for home|summary exercises for home|exercise for summarizing at home|exercise for summarising at home|home summary exercise|summary homework for home|summarised exercise for home|summarized exercise for home|recap exercise for home|zusammenfassungsübung zuhause|revision exercise for home|revising exercise for home|revision exercises for home|exercise for revising at home|home revision exercise|revision homework for home|wiederholungsübung zuhause|memorize exercise for home|memorizing exercise for home|memorize exercises for home|exercise for memorizing at home|home memorize exercise|memorisation exercise for home|memorization exercise for home|übung zum auswendiglernen zuhause|drill exercise for home|drilling exercise for home|drill exercises for home|exercise for drilling at home|home drill exercise|übung zum drillen zuhause|übung zum üben zuhause|übung zur übung zuhause|practise exercise for home|practice exercises for home|exercise for practice at home|work exercise for home|übung zur arbeit zuhause|coverage exercise for home|übung zur abdeckung zuhause|teaching exercise for home|übung zum unterricht zuhause|explanation exercise for home|übung zur erklärung zuhause|review exercise for home|übung zur wiederholung zuhause|practice exercise for home|übung für zuhause üben|exercise to do at home|übung zuhause machen|übung zuhause zu machen|homework to finish at home|exercise to complete at home|übung für zuhause zu erledigen|task for home study|home practice task|task for studying at home|practice assignment for home|study task for home|übungsarbeit für zuhause|home assignment task|assignment for home study|übungsaufgabe für zuhause|task to complete at home|home study task|assignment to do at home|homework task for home|hausaufgaben für zuhause|home task|homework assignment for home|practice task for home|übung für zuhause|homework exercise for home|übungsaufgaben für zuhause|tasks assigned for home|übung für daheim|work for home|aufgaben für zuhause|homework tasks for home|übungen für zuhause|hausaufgaben für daheim|work assigned for home|übungsaufgabe für daheim|exercises assigned for home|tasks for home|übungen für daheim|hausaufgaben zu hause|work to do at home|aufgabe zu hause|homework exercises for home|take-home homework|aufgaben zu hause|exercises for at home|homework to do at home|übungen zu hause|aufgabe für zuhause|homework to complete at home|übungen für zu hause|exercises to complete at home|aufgaben für daheim|exercises to do at home|hausaufgabe für daheim|exercises for home|hausaufgabe zu hause|homework for home|practice for home|assignment at home|do at home|homework due next lesson|assignment due tomorrow|homework for the next class|übung für die nächste stunde|uebung für die nächste stunde|next lesson homework|homework due tomorrow|hausaufgabe fürs nächste mal|hausaufgabe für nächste woche|assignment for tomorrow|aufgaben für zu hause|hausaufgabe für zu hause|übung für morgen|lernaufgabe|hausarbeit|practice assignment|take-home assignment|homework for next time|übung bis zur nächsten stunde|uebung bis zur nächsten stunde|hausaufgabe bis morgen|aufgabe bis zur nächsten stunde|übungsaufgabe|uebungsaufgabe|arbeitsauftrag|assignment for home|homework task|home assignment|task for home|homework for tomorrow|practice at home|übung für zu hause|uebung für zu hause|aufgabe bis morgen|to do at home|übung zu hause|uebung zu hause|für zu hause|hausaufgaben?(?:\s+für\s+(?:morgen|(?:die\s+)?nächste\s+stunde))?|homework(?:\s+assignment|\s+for\s+(?:the\s+)?next\s+lesson)?|assignment|hausübung|hw|aufgabe(?:\s+für\s+(?:morgen|zu\s+hause|(?:die\s+)?nächste\s+stunde))?|übung|uebung)\s*[:：-]\s*/i, '') // R56 // R53 Für zu Hause:; R52 Aufgabe für morgen: // R51 Hausaufgabe für morgen:; R50 Aufgabe:/Übung:
      .replace(/^(?:المطلوب منزليا|المطلوب في البيت|واجب للمنزل|تدريب للمنزل|الواجب للبيت|اكتب الواجب|اكتب في البيت|ذاكر في البيت|حل الواجب في البيت|واجب للحصة اللي جاية|تمرين للحصة اللي جاية|حل التمرين في البيت|راجع في البيت|تمرين في البيت|تدريب في البيت|حل في البيت|تدريب لبكرة|تمرين لبكرة|مهمة للبيت|تكليف للحصة الجاية|واجب للدرس القادم|المطلوب للدرس الجاي|شغل لبكرة|تدريب للبيت|واجب لبكرة|واجب الأسبوع الجاي|المطلوب لبكرة|تدريب للحصة الجاية|تمرين للحصة الجاية|تدريب منزلي|واجب البيت|المطلوب من الطلاب|المطلوب من الطالبات|مهمة منزلية|تكليف البيت|واجب للمرة القادمة|شغل منزلي|تمرين البيت|المطلوب من الطالبة|مهمة البيت|تكليف منزلي|واجب المرة الجاية|المطلوب من الطالب|شغل البيت|تمرين للبيت|واجب الدرس الجاي|المطلوب للحصة القادمة|تمرين منزلي|التمرين المنزلي|واجب الحصة القادمة|المطلوب للحصة الجاية|واجب للبيت|واجب بكرة|المطلوب منك|واجب الحصة الجاية|الواجب المنزلي|واجب منزلي|الواجب|واجب|تمرين|المطلوب للمرة الجاية|المطلوب|مطلوب)\s*[:：-]\s*/, ''); // R53 واجب بكرة/المطلوب منك; R52 واجب الحصة الجاية:/المطلوب للمرة الجاية: // R51 واجب منزلي:; R47; R50 تمرين:/المطلوب:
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
    // R46: Egyptian no-homework phrasings became tappable homework.
    if (/(مش|مو) مذكور[^.]*واجب|واجب[^.]*((مش|مو) مذكور|ما ?اتقالش|متقالش)|ما ?اتقالش[^.]*واجب|لم (يعط|يذكر|يتم ذكر)[^.]*واجب|بدون واجب|keine hausaufgaben/.test(lowered)) continue;
    // R47: 'الواجب: لا شيء' / 'الواجب لا يوجد' / 'الواجب: -' tappable.
    if (/^الواجب\s*[:：]?\s*(لا شيء|لا يوجد|مفيش|-|—|–)?$/.test(lowered)
      // R48: label stripped above, so bare 'لا شيء' must stay dropped.
      || /^(لا شيء|لا يوجد|مفيش|مفيش حاجة|لا شيء اليوم|-|—|–)$/.test(lowered) // R52 مفيش حاجة
      || /لا يوجد واجب|لا واجب|لا يوجد تمرين|لا تمرين/.test(lowered)) continue; // R50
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
  for (const o of (Array.isArray(options) ? options : []).map((x) => cleanSentence(x))) {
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
  const chosen = new Set((Array.isArray(selected) ? selected : []).map((s) => cleanSentence(s).toLowerCase()));
  // Review21: duplicate options must not repeat in the report field.
  return dedupeOptions(options)
    .filter((o) => chosen.has(o.toLowerCase()))
    .join(' + ');
}

export function combineLectureHomeworkSelection(
  options: string[],
  selected: string[]
): string {
  const chosen = new Set((Array.isArray(selected) ? selected : []).map((s) => cleanSentence(s).toLowerCase()));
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
  const lessonGroupId46 = str46((lesson as any).groupId).trim();
  if (lessonGroupId46) {
    const groupStudents = (Array.isArray(students) ? students : []).filter(
      (s: any) => s && isLiveActiveRecord(s) && str46(s.groupId).trim() === lessonGroupId46 // R46 padded group
    );
    // R47: duplicate records read as a bigger group; a numeric
    // 'name' (id leak) entered the prompt as a participant.
    const seen47 = new Set<string>();
    const names = groupStudents.map((s: any) => str46(s.name).trim())
      .filter((nm: string) => /\p{L}/u.test(nm)
        && !seen47.has(nm.toLowerCase()) && (seen47.add(nm.toLowerCase()), true));
    if (names.length > 0) return names;
  }
  const solo = str46((lesson as any).studentName).trim();
  return solo && /\p{L}/u.test(solo) ? [solo] : []; // R47 numeric solo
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
  // R46: level spelling variants / Arabic label read as no level.
  const levelKey46 = str46((performance as any)?.level).normalize('NFKC').trim().toLowerCase()
    .replace(/[\s-]+/g, '_');
  // R49: German/Arabic level spellings (sehr_gut/gut/schwach/weak/
  // average/جيد جدا) read as no level and vanished from the prompt.
  const LEVEL_ALIAS49: Record<string, string> = {
    sehr_gut: 'very_good', gut: 'good', befriedigend: 'developing',
    ausreichend: 'developing', schwach: 'needs_support', weak: 'needs_support',
    average: 'developing', mittel: 'developing', 'جيد_جدا': 'very_good',
    'جيد_جداً': 'very_good', 'ممتازة': 'excellent', 'ضعيف': 'needs_support',
    'متوسط': 'developing',
    // R50: German school-grade / Arabic feminine level spellings.
    ausgezeichnet: 'excellent', hervorragend: 'excellent',
    mangelhaft: 'needs_support', 'ungenügend': 'needs_support',
    ungenuegend: 'needs_support', 'مقبول': 'developing',
    'ضعيفة': 'needs_support',
    // R51: vorbildlich/lobenswert/genügend/poor + Arabic feminines.
    vorbildlich: 'excellent', lobenswert: 'good', 'genügend': 'developing',
    genuegend: 'developing', poor: 'needs_support', 'متوسطة': 'developing',
    'حسن': 'good', 'جيدة': 'good', 
    // R52: رائع/رائعة + passable/fair/okay level spellings.
    passable: 'developing',
    fair: 'developing', okay: 'good', ok: 'good',
    // R53: feminine/compound + German/English/Arabic level spellings.
    'جيدة_جدا': 'very_good', 'جيدة_جداً': 'very_good', stark: 'good',
    durchschnittlich: 'developing', toll: 'excellent', super: 'excellent',
    'أحسنت': 'excellent', 
    needs_improvement: 'needs_support', improving: 'developing',
    'في_تحسن': 'developing',
    // R54: erstklassig/solide/struggling + Arabic feminine spellings.
    erstklassig: 'excellent', brilliant: 'excellent', wonderful: 'excellent',
    solide: 'good', ordentlich: 'good', decent: 'good',
    'fleißig': 'good', fleissig: 'good', 'مجتهدة': 'good',
    'متقدمة': 'very_good', struggling: 'needs_support',
    'يحتاج_متابعة': 'needs_support',
    // R55: unsicher/يتحسن/sehr stark/top level spellings.
    unsicher: 'needs_support', 'يتحسن': 'developing',
    sehr_stark: 'very_good', top: 'excellent',
    // R56: feminine/compound + trait level spellings.
    ausgezeichnete: 'excellent', starke: 'good', schwache: 'needs_support',
    gute: 'good', sehr_gute: 'very_good', great: 'excellent',
    needs_work: 'needs_support', 
    sicher: 'good', motiviert: 'good', konzentriert: 'good',
    aufmerksam: 'good', 'bemüht': 'good', engagiert: 'good',
    // R57: trait/compound + Arabic level spellings.
    'souverän': 'good', 'selbstständig': 'good', 'zuverlässig': 'good',
    kreativ: 'good', outstanding: 'excellent', impressive: 'excellent',
    promising: 'good', above_average: 'good', below_average: 'needs_support',
    needs_focus: 'needs_support', sehr_schwach: 'needs_support',
    recht_gut: 'good', 'متمكن': 'good', 'مجتهد': 'good',
    'يحتاج_تركيز': 'needs_support',
    // R58: trait/compound + Arabic level spellings.
    exzellent: 'excellent', beeindruckend: 'excellent',
    vielversprechend: 'good', 'überdurchschnittlich': 'good',
    'unterdurchschnittlich': 'needs_support',
    'förderbedürftig': 'needs_support', 'ausbaufähig': 'needs_support',
    exceptional: 'excellent', remarkable: 'excellent',
    competent: 'good', diligent: 'good',
    falling_behind: 'needs_support', 'نشيط': 'good',
    // R59: trait/feminine + Arabic level spellings.
    'glänzend': 'excellent', selbstbewusst: 'good', lernbereit: 'good',
    confident: 'good', attentive: 'good', motivated: 'good', focused: 'good',
    'متمكنة': 'good', 'نشيطة': 'good',
    'متعثرة': 'needs_support', 'متأخرة': 'needs_support',
    'محتاجة_دعم': 'needs_support', 'محتاجة_متابعة': 'needs_support',
    'يحتاج_مساعدة': 'needs_support', 'fleißige': 'good', motivierte: 'good',
    konzentrierte: 'good', aufmerksame: 'good', engagierte: 'good',
    'souveräne': 'good', 'selbstständige': 'good', 'zuverlässige': 'good',
    kreative: 'good', needs_help: 'needs_support', very_weak: 'needs_support',
    'متعثر': 'needs_support', 'متأخر': 'needs_support',
    'محتاج_دعم': 'needs_support', 'محتاج_متابعة': 'needs_support',
    // R60: brillant/eifrig/wissbegierig/engaged/curious/hardworking/
    // behind/lernfreudig/selbstsicher/zurückhaltend/schüchtern/
    // excellent work/تحتاج دعم levels vanished.
    brillant: 'excellent', eifrig: 'good', wissbegierig: 'good',
    engaged: 'good', curious: 'good', hardworking: 'good',
    behind: 'needs_support', lernfreudig: 'good', selbstsicher: 'good',
    'zurückhaltend': 'developing', 'schüchtern': 'developing',
    excellent_work: 'excellent', 'تحتاج_دعم': 'needs_support',
    'تحتاج_متابعة': 'needs_support', 'يحتاج_دعم': 'needs_support',
    // R61: ängstlich/shy/independent/متميز/خجول/يحتاج تحسين/
    // متحمس/هادئ levels vanished.
    'ängstlich': 'developing', shy: 'developing', independent: 'good',
    
    'يحتاج_تحسين': 'needs_support', 'تحتاج_تحسين': 'needs_support',
    'متحمس': 'good', 'متحمسة': 'good', 
    // R62: كسول/lazy/distracted/مشتت/منتبه/langsam/بطيء/schnell/
    // ruhig/strong/قوي/needs practice levels vanished.
    'كسول': 'needs_support', 'كسولة': 'needs_support', lazy: 'needs_support',
    faul: 'needs_support', distracted: 'needs_support',
    'مشتت': 'needs_support', 'مشتتة': 'needs_support',
    unkonzentriert: 'needs_support', abgelenkt: 'needs_support',
    langsam: 'developing',
    'بطيء': 'developing', 'بطيئة': 'developing', schnell: 'good',
    'سريع': 'good', 'سريعة': 'good', ruhig: 'developing',
    strong: 'good', 'قوي': 'good', 'قوية': 'good',
    needs_practice: 'needs_support', 'يحتاج_تدريب': 'needs_support',
    'تحتاج_تدريب': 'needs_support',
    // R63: ممتاز جدا/mittelmäßig/مهمل/careless/مركز/تايه/lost/
    // confused/متلخبط/eager/bored/زهقان/ملان/unmotiviert vanished.
    'ممتاز_جدا': 'excellent', 'ممتاز_جداً': 'excellent',
    'mittelmäßig': 'developing', 'مهمل': 'needs_support',
    'مهملة': 'needs_support', careless: 'needs_support',
    'مركز': 'good', 'مركزة': 'good', 'تايه': 'needs_support',
    'تايهة': 'needs_support', lost: 'needs_support',
    confused: 'needs_support', 'متلخبط': 'needs_support',
    'متلخبطة': 'needs_support', eager: 'good', bored: 'developing',
    'زهقان': 'developing', 'زهقانة': 'developing',
    'ملان': 'developing', 'ملانة': 'developing',
    unmotiviert: 'needs_support',
    // R64: رائع جدا/هادي/مشاغب/سرحان/نعسان/قلقان/sleepy/
    // enthusiastic/müde/begeistert/aktiv levels vanished.
    'رائع_جدا': 'excellent', 'رائع_جداً': 'excellent',
    
    'مشاغب': 'needs_support', 'مشاغبة': 'needs_support',
    'سرحان': 'needs_support', 'سرحانة': 'needs_support',
    'نعسان': 'developing', 'نعسانة': 'developing',
    'قلقان': 'developing', 'قلقانة': 'developing',
    sleepy: 'developing', enthusiastic: 'good',
    'müde': 'developing', begeistert: 'good', aktiv: 'good',
    // R65: شاطر جدا/متشتت/بيتحسن/ضعيف جدا/هادئ جدا/نشيط جدا/
    // very shy/very focused/extremely good/sehr fleißig/sehr
    // konzentriert/unaufmerksam/laut/leise levels vanished.
    'شاطر_جدا': 'very_good', 'شاطر_جداً': 'very_good',
    'متشتت': 'needs_support', 'متشتتة': 'needs_support',
    'بيتحسن': 'developing', 'بتتحسن': 'developing',
    'ضعيف_جدا': 'needs_support', 'ضعيف_جداً': 'needs_support',
    'هادئ_جدا': 'developing', 'هادئ_جداً': 'developing',
    'نشيط_جدا': 'good', 'نشيط_جداً': 'good',
    very_shy: 'developing', very_focused: 'good',
    extremely_good: 'excellent', 'sehr_fleißig': 'good',
    sehr_konzentriert: 'good', unaufmerksam: 'needs_support',
    laut: 'needs_support', leise: 'developing',
    // R66: جيد جدا جدا/مجتهد جدا/مش مركز/خجول جدا/excellent
    // student/quite good levels vanished.
    'جيد_جدا_جدا': 'very_good', 'جيد_جداً_جداً': 'very_good',
    'مجتهد_جدا': 'good', 'مجتهد_جداً': 'good', 'مجتهدة_جدا': 'good',
    'مش_مركز': 'needs_support', 'مش_مركزة': 'needs_support',
    'خجول_جدا': 'developing', 'خجولة_جدا': 'developing',
    excellent_student: 'excellent', quite_good: 'good',
    // R67: ممتاز جدا جدا/شاطرة جدا/very good student/quite
    // weak/sehr gut gemacht levels vanished.
    'ممتاز_جدا_جدا': 'excellent', 'ممتاز_جداً_جداً': 'excellent',
    'شاطرة_جدا': 'very_good', 'شاطرة_جداً': 'very_good',
    very_good_student: 'very_good', quite_weak: 'needs_support',
    sehr_gut_gemacht: 'very_good',
    // R68: ممتازة جدا/ضعيفة جدا/really good/very weak student/
    // ausgezeichnet gemacht levels vanished.
    'ممتازة_جدا': 'excellent', 'ممتازة_جداً': 'excellent',
    'ضعيفة_جدا': 'needs_support', 'ضعيفة_جداً': 'needs_support',
    really_good: 'very_good', very_weak_student: 'needs_support',
    ausgezeichnet_gemacht: 'excellent',
    // R69: ممتازة أوي/ضعيفة أوي/ضعيف أوي/really weak/very poor vanished.
    'ممتازة_أوي': 'excellent', 'ضعيفة_أوي': 'needs_support',
    'ضعيف_أوي': 'needs_support', really_weak: 'needs_support',
    very_poor: 'needs_support',
    // R70: ممتاز أوي/شاطر أوي/رائع أوي/really excellent/
    // extremely weak levels vanished.
    'ممتاز_أوي': 'excellent', 'شاطر_أوي': 'very_good',
    'رائع_أوي': 'excellent', really_excellent: 'excellent',
    extremely_weak: 'needs_support',
    // R71: شاطرة أوي/مجتهدة أوي/رائعة أوي/extremely
    // excellent/terribly weak levels vanished.
    'شاطرة_أوي': 'very_good', 'مجتهدة_أوي': 'good',
    'رائعة_أوي': 'excellent', extremely_excellent: 'excellent',
    terribly_weak: 'needs_support',
    // R72: مجتهد أوي/نشيطة أوي/مبهرة أوي/incredibly
    // excellent/awfully weak levels vanished.
    'مجتهد_أوي': 'good', 'نشيطة_أوي': 'good',
    'مبهرة_أوي': 'excellent', incredibly_excellent: 'excellent',
    awfully_weak: 'needs_support',
    // R73: نشيط أوي/مبهر أوي/متفوقة أوي/كسولة أوي/متأخرة أوي/
    // exceptionally brilliant/unbelievably excellent/dreadfully
    // poor levels vanished.
    'نشيط_أوي': 'good', 'مبهر_أوي': 'excellent',
    'متفوقة_أوي': 'excellent', 'كسولة_أوي': 'needs_support',
    'متأخرة_أوي': 'needs_support',
    exceptionally_brilliant: 'excellent',
    unbelievably_excellent: 'excellent',
    dreadfully_poor: 'needs_support',
    // R74: متفوق أوي/كسول أوي/متأخر أوي/incredibly brilliant/
    // astonishingly excellent/appallingly poor/remarkably
    // outstanding levels vanished.
    'متفوق_أوي': 'excellent', 'كسول_أوي': 'needs_support',
    'متأخر_أوي': 'needs_support',
    incredibly_brilliant: 'excellent',
    astonishingly_excellent: 'excellent',
    appallingly_poor: 'needs_support',
    remarkably_outstanding: 'excellent',
    // R75: عبقري أوي/فاشل أوي/متدني أوي/extraordinarily
    // brilliant/phenomenally excellent/catastrophically poor/
    // supremely outstanding levels vanished.
    'عبقري_أوي': 'excellent', 'فاشل_أوي': 'needs_support',
    'متدني_أوي': 'needs_support',
    extraordinarily_brilliant: 'excellent',
    phenomenally_excellent: 'excellent',
    catastrophically_poor: 'needs_support',
    supremely_outstanding: 'excellent',
    // R76: remarkably excellent level vanished.
    remarkably_excellent: 'excellent',
    // R77: سيئ أوي/incredibly outstanding levels vanished.
    'سيئ_أوي': 'needs_support',
    incredibly_outstanding: 'excellent',
    // R78: عبقري جدا/فاشل جدا/absolutely brilliant levels vanished.
    'عبقري_جدا': 'excellent', 'عبقري_جداً': 'excellent',
    'فاشل_جدا': 'needs_support', 'فاشل_جداً': 'needs_support',
    absolutely_brilliant: 'excellent',
    // R79: مذهل أوي/محبط أوي/truly outstanding levels vanished.
    'مذهل_أوي': 'excellent', 'محبط_أوي': 'needs_support',
    truly_outstanding: 'excellent',
    // R80: completely outstanding level vanished.
    completely_outstanding: 'excellent',
    // R81: ممتاز خالص/ضعيف خالص/utterly+absolutely outstanding.
    'ممتاز_خالص': 'excellent', 'ضعيف_خالص': 'needs_support',
    utterly_outstanding: 'excellent', absolutely_outstanding: 'excellent',
    // R82: عبقري خالص/فاشل خالص/totally outstanding.
    'عبقري_خالص': 'excellent', 'فاشل_خالص': 'needs_support',
    totally_outstanding: 'excellent',
    // R83: مذهل خالص/محبط خالص/completely brilliant.
    'مذهل_خالص': 'excellent', 'محبط_خالص': 'needs_support',
    completely_brilliant: 'excellent',
    // R84: رائع خالص/سيئ خالص/totally brilliant.
    'رائع_خالص': 'excellent', 'سيئ_خالص': 'needs_support',
    totally_brilliant: 'excellent',
    // R85: عبقري تماما/فاشل تماما/absolutely exceptional.
    'عبقري_تماما': 'excellent', 'عبقري_تماماً': 'excellent',
    'فاشل_تماما': 'needs_support', 'فاشل_تماماً': 'needs_support',
    absolutely_exceptional: 'excellent',
    // R86: خارق/مخيب تماما/absolutely phenomenal.
    
    'خارق_تماما': 'excellent', 'خارق_تماماً': 'excellent',
    'مخيب_تماما': 'needs_support', 'مخيب_تماماً': 'needs_support',
    'مخيبة_تماما': 'needs_support', 'مخيبة_تماماً': 'needs_support',
    absolutely_phenomenal: 'excellent',
    // R87: أسطوري/كارثي تماما/absolutely spectacular.
    
    'أسطوري_تماما': 'excellent', 'أسطوري_تماماً': 'excellent',
    'كارثي': 'needs_support', 'كارثية': 'needs_support',
    'كارثي_تماما': 'needs_support', 'كارثي_تماماً': 'needs_support',
    'كارثية_تماما': 'needs_support', 'كارثية_تماماً': 'needs_support',
    absolutely_spectacular: 'excellent',
    // R88: فائق/مريع تماما/absolutely magnificent.
    
    'فائق_تماما': 'excellent', 'فائق_تماماً': 'excellent',
    'مريع': 'needs_support', 'مريعة': 'needs_support',
    'مريع_تماما': 'needs_support', 'مريع_تماماً': 'needs_support',
    'مريعة_تماما': 'needs_support', 'مريعة_تماماً': 'needs_support',
    absolutely_magnificent: 'excellent',
    // R89: باهر/مخز تماما/absolutely stunning.
    'باهر': 'excellent', 'باهرة': 'excellent',
    'باهر_تماما': 'excellent', 'باهر_تماماً': 'excellent',
    'باهرة_تماما': 'excellent', 'باهرة_تماماً': 'excellent',
    'مخز': 'needs_support', 'مخزي': 'needs_support', 'مخزية': 'needs_support',
    'مخز_تماما': 'needs_support', 'مخز_تماماً': 'needs_support',
    'مخزي_تماما': 'needs_support', 'مخزي_تماماً': 'needs_support',
    'مخزية_تماما': 'needs_support', 'مخزية_تماماً': 'needs_support',
    absolutely_stunning: 'excellent', stunning: 'excellent',
    absolutely_dazzling: 'excellent', absolutely_breathtaking: 'excellent',
    // R90: ساحر/مفجع تماما/absolutely breathtaking kin.
    'ساحر': 'excellent', 'ساحرة': 'excellent',
    'ساحر_تماما': 'excellent', 'ساحر_تماماً': 'excellent',
    'ساحرة_تماما': 'excellent', 'ساحرة_تماماً': 'excellent',
    'مفجع': 'needs_support', 'مفجعة': 'needs_support',
    'مفجع_تماما': 'needs_support', 'مفجع_تماماً': 'needs_support',
    'مفجعة_تماما': 'needs_support', 'مفجعة_تماماً': 'needs_support',
    'مروع_تماما': 'needs_support', 'مروع_تماماً': 'needs_support',
    breathtaking: 'excellent',
    absolutely_mesmerizing: 'excellent', absolutely_enchanting: 'excellent',
    absolutely_spellbinding: 'excellent', absolutely_captivating: 'excellent',
    absolutely_horrifying: 'needs_support', absolutely_appalling: 'needs_support',
    absolutely_dreadful: 'needs_support', absolutely_atrocious: 'needs_support',
    // R91: خلاب/مفزع تماما/absolutely captivating kin.
    'خلاب': 'excellent', 'خلابة': 'excellent',
    'خلاب_تماما': 'excellent', 'خلاب_تماماً': 'excellent',
    'خلابة_تماما': 'excellent', 'خلابة_تماماً': 'excellent',
    'مفزع': 'needs_support', 'مفزعة': 'needs_support',
    'مفزع_تماما': 'needs_support', 'مفزع_تماماً': 'needs_support',
    'مفزعة_تماما': 'needs_support', 'مفزعة_تماماً': 'needs_support',
    captivating: 'excellent',
    absolutely_enthralling: 'excellent', absolutely_ravishing: 'excellent',
    absolutely_alluring: 'excellent', absolutely_gripping: 'excellent',
    absolutely_fascinating: 'excellent',
    absolutely_terrifying: 'needs_support',
    absolutely_frightening: 'needs_support',
    absolutely_alarming: 'needs_support',
    // R92: آسر/مروع bare+feminine, absolutely enthralling kin.
    'آسر': 'excellent', 'آسرة': 'excellent',
    'آسر_تماما': 'excellent', 'آسر_تماماً': 'excellent',
    'آسرة_تماما': 'excellent', 'آسرة_تماماً': 'excellent',
    'مروع': 'needs_support', 'مروعة': 'needs_support',
    'مروعة_تماما': 'needs_support', 'مروعة_تماماً': 'needs_support',
    absolutely_bewitching: 'excellent', absolutely_riveting: 'excellent',
    absolutely_hypnotic: 'excellent', absolutely_engrossing: 'excellent',
    absolutely_ghastly: 'needs_support', absolutely_hideous: 'needs_support',
    // R93: فاتن/مهول bare+feminine+تماما, absolutely riveting kin.
    'فاتن': 'excellent', 'فاتنة': 'excellent',
    'فاتن_تماما': 'excellent', 'فاتن_تماماً': 'excellent',
    'فاتنة_تماما': 'excellent', 'فاتنة_تماماً': 'excellent',
    'مهول': 'needs_support', 'مهولة': 'needs_support',
    'مهول_تماما': 'needs_support', 'مهول_تماماً': 'needs_support',
    'مهولة_تماما': 'needs_support', 'مهولة_تماماً': 'needs_support',
    absolutely_mesmerising: 'excellent', absolutely_compelling: 'excellent',
    absolutely_thrilling: 'excellent', absolutely_terrible: 'needs_support',
    absolutely_horrendous: 'needs_support',
    // R94: مذهل/بشع bare+feminine+تماما, absolutely mesmerising kin.
    
    'مذهل_تماما': 'excellent', 'مذهل_تماماً': 'excellent',
    'مذهلة_تماما': 'excellent', 'مذهلة_تماماً': 'excellent',
    'بشع': 'needs_support', 'بشعة': 'needs_support',
    'بشع_تماما': 'needs_support', 'بشع_تماماً': 'needs_support',
    'بشعة_تماما': 'needs_support', 'بشعة_تماماً': 'needs_support',
    'أوضح': 'excellent', 'أوضح_تماما': 'excellent', 'أوضح_تماماً': 'excellent', 'أجلى': 'excellent', 'أجلى_تماما': 'excellent', 'أجلى_تماماً': 'excellent', 'أبين': 'excellent', 'أبين_تماما': 'excellent', 'أبين_تماماً': 'excellent', 'أظهر': 'excellent', 'أظهر_تماما': 'excellent', 'أظهر_تماماً': 'excellent', 'أفصح': 'excellent', 'أفصح_تماما': 'excellent', 'أفصح_تماماً': 'excellent', 'أبلغ': 'excellent', 'أبلغ_تماما': 'excellent', 'أبلغ_تماماً': 'excellent', 'أحسن': 'excellent', 'أحسن_تماما': 'excellent', 'أحسن_تماماً': 'excellent', 'أفضل': 'excellent', 'أفضل_تماما': 'excellent', 'أفضل_تماماً': 'excellent', 'أجمل': 'excellent', 'أجمل_تماما': 'excellent', 'أجمل_تماماً': 'excellent', 'أروع': 'excellent', 'أروع_تماما': 'excellent', 'أروع_تماماً': 'excellent', 'أبدع': 'excellent', 'أبدع_تماما': 'excellent', 'أبدع_تماماً': 'excellent', 'أمهر': 'excellent', 'أمهر_تماما': 'excellent', 'أمهر_تماماً': 'excellent', 'أبرع': 'excellent', 'أبرع_تماما': 'excellent', 'أبرع_تماماً': 'excellent', 'أذكى': 'excellent', 'أذكى_تماما': 'excellent', 'أذكى_تماماً': 'excellent', 'أفطن': 'excellent', 'أفطن_تماما': 'excellent', 'أفطن_تماماً': 'excellent', 'أنبه': 'excellent', 'أنبه_تماما': 'excellent', 'أنبه_تماماً': 'excellent', 'أزهى': 'excellent', 'أزهى_تماما': 'excellent', 'أزهى_تماماً': 'excellent', 'أرقى': 'excellent', 'أرقى_تماما': 'excellent', 'أرقى_تماماً': 'excellent', 'أنقى': 'excellent', 'أنقى_تماما': 'excellent', 'أنقى_تماماً': 'excellent', 'أصفى': 'excellent', 'أصفى_تماما': 'excellent', 'أصفى_تماماً': 'excellent', 'أطهر': 'excellent', 'أطهر_تماما': 'excellent', 'أطهر_تماماً': 'excellent', 'أشرف': 'excellent', 'أشرف_تماما': 'excellent', 'أشرف_تماماً': 'excellent', 'أنبل': 'excellent', 'أنبل_تماما': 'excellent', 'أنبل_تماماً': 'excellent', 'أكرم': 'excellent', 'أكرم_تماما': 'excellent', 'أكرم_تماماً': 'excellent', 'أجود': 'excellent', 'أجود_تماما': 'excellent', 'أجود_تماماً': 'excellent', 'أمتن': 'excellent', 'أمتن_تماما': 'excellent', 'أمتن_تماماً': 'excellent', 'أصلب': 'excellent', 'أصلب_تماما': 'excellent', 'أصلب_تماماً': 'excellent', 'أثبت': 'excellent', 'أثبت_تماما': 'excellent', 'أثبت_تماماً': 'excellent', 'أرسخ': 'excellent', 'أرسخ_تماما': 'excellent', 'أرسخ_تماماً': 'excellent', 'أسنى': 'excellent', 'أسنى_تماما': 'excellent', 'أسنى_تماماً': 'excellent', 'سنياء': 'excellent', 'سنياء_تماما': 'excellent', 'سنياء_تماماً': 'excellent', 'أرفع': 'excellent', 'أرفع_تماما': 'excellent', 'أرفع_تماماً': 'excellent', 'أسمى': 'excellent', 'أسمى_تماما': 'excellent', 'أسمى_تماماً': 'excellent', 'أعلى': 'excellent', 'أعلى_تماما': 'excellent', 'أعلى_تماماً': 'excellent', 'أجل': 'excellent', 'أجل_تماما': 'excellent', 'أجل_تماماً': 'excellent', 'أعظم': 'excellent', 'أعظم_تماما': 'excellent', 'أعظم_تماماً': 'excellent', 'أفخم': 'excellent', 'أفخم_تماما': 'excellent', 'أفخم_تماماً': 'excellent', 'أبهج': 'excellent', 'أبهج_تماما': 'excellent', 'أبهج_تماماً': 'excellent', 'أسعد': 'excellent', 'أسعد_تماما': 'excellent', 'أسعد_تماماً': 'excellent', 'أهنأ': 'excellent', 'أهنأ_تماما': 'excellent', 'أهنأ_تماماً': 'excellent', 'أحن': 'excellent', 'أحن_تماما': 'excellent', 'أحن_تماماً': 'excellent', 'أخشن': 'excellent', 'أخشن_تماما': 'excellent', 'أخشن_تماماً': 'excellent', 'أثقل': 'excellent', 'أثقل_تماما': 'excellent', 'أثقل_تماماً': 'excellent', 'أخف': 'excellent', 'أخف_تماما': 'excellent', 'أخف_تماماً': 'excellent', 'أوسع': 'excellent', 'أوسع_تماما': 'excellent', 'أوسع_تماماً': 'excellent', 'أضيق': 'excellent', 'أضيق_تماما': 'excellent', 'أضيق_تماماً': 'excellent', 'أطول': 'excellent', 'أطول_تماما': 'excellent', 'أطول_تماماً': 'excellent', 'أقصر': 'excellent', 'أقصر_تماما': 'excellent', 'أقصر_تماماً': 'excellent', 'أعرض': 'excellent', 'أعرض_تماما': 'excellent', 'أعرض_تماماً': 'excellent', 'أسمك': 'excellent', 'أسمك_تماما': 'excellent', 'أسمك_تماماً': 'excellent', 'أعمق': 'excellent', 'أعمق_تماما': 'excellent', 'أعمق_تماماً': 'excellent', 'أدنى': 'excellent', 'أدنى_تماما': 'excellent', 'أدنى_تماماً': 'excellent', 'عصبي': 'needs_support', 'عصبي_تماما': 'needs_support', 'عصبي_تماماً': 'needs_support', 'عصبية': 'needs_support', 'عصبية_تماما': 'needs_support', 'عصبية_تماماً': 'needs_support', 'غضبان': 'needs_support', 'غضبان_تماما': 'needs_support', 'غضبان_تماماً': 'needs_support', 'غضبانة': 'needs_support', 'غضبانة_تماما': 'needs_support', 'غضبانة_تماماً': 'needs_support', 'زعلان': 'needs_support', 'زعلان_تماما': 'needs_support', 'زعلان_تماماً': 'needs_support', 'زعلانة': 'needs_support', 'زعلانة_تماما': 'needs_support', 'زعلانة_تماماً': 'needs_support', 'مهموم': 'needs_support', 'مهموم_تماما': 'needs_support', 'مهموم_تماماً': 'needs_support', 'مهمومة': 'needs_support', 'مهمومة_تماما': 'needs_support', 'مهمومة_تماماً': 'needs_support', 'مكروب': 'needs_support', 'مكروب_تماما': 'needs_support', 'مكروب_تماماً': 'needs_support', 'مكروبة': 'needs_support', 'مكروبة_تماما': 'needs_support', 'مكروبة_تماماً': 'needs_support', 'مغموم': 'needs_support', 'مغموم_تماما': 'needs_support', 'مغموم_تماماً': 'needs_support', 'مغمومة': 'needs_support', 'مغمومة_تماما': 'needs_support', 'مغمومة_تماماً': 'needs_support', 'مكدر': 'needs_support', 'مكدر_تماما': 'needs_support', 'مكدر_تماماً': 'needs_support', 'مكدرة': 'needs_support', 'مكدرة_تماما': 'needs_support', 'مكدرة_تماماً': 'needs_support', 'ضايع': 'needs_support', 'ضايع_تماما': 'needs_support', 'ضايع_تماماً': 'needs_support', 'ضايعة': 'needs_support', 'ضايعة_تماما': 'needs_support', 'ضايعة_تماماً': 'needs_support', 'أروى': 'excellent', 'أروى_تماما': 'excellent', 'أروى_تماماً': 'excellent', 'أحلى': 'excellent', 'أحلى_تماما': 'excellent', 'أحلى_تماماً': 'excellent', 'أمر': 'excellent', 'أمر_تماما': 'excellent', 'أمر_تماماً': 'excellent', 'أقسى': 'excellent', 'أقسى_تماما': 'excellent', 'أقسى_تماماً': 'excellent', 'أصعب': 'excellent', 'أصعب_تماما': 'excellent', 'أصعب_تماماً': 'excellent', 'أسهل': 'excellent', 'أسهل_تماما': 'excellent', 'أسهل_تماماً': 'excellent', 'أبعد': 'excellent', 'أبعد_تماما': 'excellent', 'أبعد_تماماً': 'excellent', 'أقرب': 'excellent', 'أقرب_تماما': 'excellent', 'أقرب_تماماً': 'excellent', 'أسرع': 'excellent', 'أسرع_تماما': 'excellent', 'أسرع_تماماً': 'excellent', 'أبطأ': 'excellent', 'أبطأ_تماما': 'excellent', 'أبطأ_تماماً': 'excellent', 'أقوى': 'excellent', 'أقوى_تماما': 'excellent', 'أقوى_تماماً': 'excellent', 'أضعف': 'excellent', 'أضعف_تماما': 'excellent', 'أضعف_تماماً': 'excellent', 'أرغد': 'excellent', 'أرغد_تماما': 'excellent', 'أرغد_تماماً': 'excellent', 'أخصب': 'excellent', 'أخصب_تماما': 'excellent', 'أخصب_تماماً': 'excellent', 'أثمر': 'excellent', 'أثمر_تماما': 'excellent', 'أثمر_تماماً': 'excellent', 'أغنى': 'excellent', 'أغنى_تماما': 'excellent', 'أغنى_تماماً': 'excellent', 'أثرى': 'excellent', 'أثرى_تماما': 'excellent', 'أثرى_تماماً': 'excellent', 'أيسر': 'excellent', 'أيسر_تماما': 'excellent', 'أيسر_تماماً': 'excellent', 'أهون': 'excellent', 'أهون_تماما': 'excellent', 'أهون_تماماً': 'excellent', 'ألين': 'excellent', 'ألين_تماما': 'excellent', 'ألين_تماماً': 'excellent', 'أشف': 'excellent', 'أشف_تماما': 'excellent', 'أشف_تماماً': 'excellent', 'أصح': 'excellent', 'أصح_تماما': 'excellent', 'أصح_تماماً': 'excellent', 'أكمل': 'excellent', 'أكمل_تماما': 'excellent', 'أكمل_تماماً': 'excellent', 'أبر': 'excellent', 'أبر_تماما': 'excellent', 'أبر_تماماً': 'excellent', 'أوفى': 'excellent', 'أوفى_تماما': 'excellent', 'أوفى_تماماً': 'excellent', 'أخلص': 'excellent', 'أخلص_تماما': 'excellent', 'أخلص_تماماً': 'excellent', 'أصدق': 'excellent', 'أصدق_تماما': 'excellent', 'أصدق_تماماً': 'excellent', 'أزهد': 'excellent', 'أزهد_تماما': 'excellent', 'أزهد_تماماً': 'excellent', 'أورع': 'excellent', 'أورع_تماما': 'excellent', 'أورع_تماماً': 'excellent', 'أتم': 'excellent', 'أتم_تماما': 'excellent', 'أتم_تماماً': 'excellent', 'أقدس': 'excellent', 'أقدس_تماما': 'excellent', 'أقدس_تماماً': 'excellent', 'أفخر': 'excellent', 'أفخر_تماما': 'excellent', 'أفخر_تماماً': 'excellent', 'أشجع': 'excellent', 'أشجع_تماما': 'excellent', 'أشجع_تماماً': 'excellent', 'أجرأ': 'excellent', 'أجرأ_تماما': 'excellent', 'أجرأ_تماماً': 'excellent', 'أصبر': 'excellent', 'أصبر_تماما': 'excellent', 'أصبر_تماماً': 'excellent', 'أحلم': 'excellent', 'أحلم_تماما': 'excellent', 'أحلم_تماماً': 'excellent', 'أعدل': 'excellent', 'أعدل_تماما': 'excellent', 'أعدل_تماماً': 'excellent', 'أقوم': 'excellent', 'أقوم_تماما': 'excellent', 'أقوم_تماماً': 'excellent', 'أغرد': 'excellent', 'أغرد_تماما': 'excellent', 'أغرد_تماماً': 'excellent', 'أمجد': 'excellent', 'أمجد_تماما': 'excellent', 'أمجد_تماماً': 'excellent', 'أزكى': 'excellent', 'أزكى_تماما': 'excellent', 'أزكى_تماماً': 'excellent', 'أوجز': 'excellent', 'أوجز_تماما': 'excellent', 'أوجز_تماماً': 'excellent', 'أدق': 'excellent', 'أدق_تماما': 'excellent', 'أدق_تماماً': 'excellent', 'أضبط': 'excellent', 'أضبط_تماما': 'excellent', 'أضبط_تماماً': 'excellent', 'أتقن': 'excellent', 'أتقن_تماما': 'excellent', 'أتقن_تماماً': 'excellent', 'أحذق': 'excellent', 'أحذق_تماما': 'excellent', 'أحذق_تماماً': 'excellent', 'أشجى': 'excellent', 'أشجى_تماما': 'excellent', 'أشجى_تماماً': 'excellent', 'أطرب': 'excellent', 'أطرب_تماما': 'excellent', 'أطرب_تماماً': 'excellent', 'ألحن': 'excellent', 'ألحن_تماما': 'excellent', 'ألحن_تماماً': 'excellent', 'أندى': 'excellent', 'أندى_تماما': 'excellent', 'أندى_تماماً': 'excellent', 'أشدى': 'excellent', 'أشدى_تماما': 'excellent', 'أشدى_تماماً': 'excellent', 'أرخم': 'excellent', 'أرخم_تماما': 'excellent', 'أرخم_تماماً': 'excellent', 'أجهر': 'excellent', 'أجهر_تماما': 'excellent', 'أجهر_تماماً': 'excellent', 'أصدح': 'excellent', 'أصدح_تماما': 'excellent', 'أصدح_تماماً': 'excellent', 'أرنم': 'excellent', 'أرنم_تماما': 'excellent', 'أرنم_تماماً': 'excellent', 'أعزف': 'excellent', 'أعزف_تماما': 'excellent', 'أعزف_تماماً': 'excellent', 'أوقع': 'excellent', 'أوقع_تماما': 'excellent', 'أوقع_تماماً': 'excellent', 'أفتن': 'excellent', 'أفتن_تماما': 'excellent', 'أفتن_تماماً': 'excellent', 'أسحر': 'excellent', 'أسحر_تماما': 'excellent', 'أسحر_تماماً': 'excellent', 'أخلب': 'excellent', 'أخلب_تماما': 'excellent', 'أخلب_تماماً': 'excellent', 'أبرق': 'excellent', 'أبرق_تماما': 'excellent', 'أبرق_تماماً': 'excellent', 'أسر': 'excellent', 'أسر_تماما': 'excellent', 'أسر_تماماً': 'excellent', 'أجذب': 'excellent', 'أجذب_تماما': 'excellent', 'أجذب_تماماً': 'excellent', 'أخطف': 'excellent', 'أخطف_تماما': 'excellent', 'أخطف_تماماً': 'excellent', 'أبهر': 'excellent', 'أبهر_تماما': 'excellent', 'أبهر_تماماً': 'excellent', 'أدهش': 'excellent', 'أدهش_تماما': 'excellent', 'أدهش_تماماً': 'excellent', 'أعجب': 'excellent', 'أعجب_تماما': 'excellent', 'أعجب_تماماً': 'excellent', 'أغرب': 'excellent', 'أغرب_تماما': 'excellent', 'أغرب_تماماً': 'excellent', 'أطرف': 'excellent', 'أطرف_تماما': 'excellent', 'أطرف_تماماً': 'excellent', 'أظرف': 'excellent', 'أظرف_تماما': 'excellent', 'أظرف_تماماً': 'excellent', 'ألطف': 'excellent', 'ألطف_تماما': 'excellent', 'ألطف_تماماً': 'excellent', 'أعذب': 'excellent', 'أعذب_تماما': 'excellent', 'أعذب_تماماً': 'excellent', 'أشهى': 'excellent', 'أشهى_تماما': 'excellent', 'أشهى_تماماً': 'excellent', 'أطيب': 'excellent', 'أطيب_تماما': 'excellent', 'أطيب_تماماً': 'excellent', 'ألذ': 'excellent', 'ألذ_تماما': 'excellent', 'ألذ_تماماً': 'excellent', 'أمتع': 'excellent', 'أمتع_تماما': 'excellent', 'أمتع_تماماً': 'excellent', 'أشيق': 'excellent', 'أشيق_تماما': 'excellent', 'أشيق_تماماً': 'excellent', 'أرق': 'excellent', 'أرق_تماما': 'excellent', 'أرق_تماماً': 'excellent', 'أنعم': 'excellent', 'أنعم_تماما': 'excellent', 'أنعم_تماماً': 'excellent', 'أهدأ': 'excellent', 'أهدأ_تماما': 'excellent', 'أهدأ_تماماً': 'excellent', 'خايف': 'needs_support', 'خايف_تماما': 'needs_support', 'خايف_تماماً': 'needs_support', 'خايفة': 'needs_support', 'خايفة_تماما': 'needs_support', 'خايفة_تماماً': 'needs_support', 'مضغوط': 'needs_support', 'مضغوط_تماما': 'needs_support', 'مضغوط_تماماً': 'needs_support', 'مضغوطة': 'needs_support', 'مضغوطة_تماما': 'needs_support', 'مضغوطة_تماماً': 'needs_support', 'مخنوق': 'needs_support', 'مخنوق_تماما': 'needs_support', 'مخنوق_تماماً': 'needs_support', 'مخنوقة': 'needs_support', 'مخنوقة_تماما': 'needs_support', 'مخنوقة_تماماً': 'needs_support', 'تعبان': 'needs_support', 'تعبان_تماما': 'needs_support', 'تعبان_تماماً': 'needs_support', 'تعبانة': 'needs_support', 'تعبانة_تماما': 'needs_support', 'تعبانة_تماماً': 'needs_support', 'مكتئب': 'needs_support', 'مكتئب_تماما': 'needs_support', 'مكتئب_تماماً': 'needs_support', 'مكتئبة': 'needs_support', 'مكتئبة_تماما': 'needs_support', 'مكتئبة_تماماً': 'needs_support', 'محبط': 'needs_support', 'محبط_تماما': 'needs_support', 'محبط_تماماً': 'needs_support', 'محبطة': 'needs_support', 'محبطة_تماما': 'needs_support', 'محبطة_تماماً': 'needs_support', 'يائس': 'needs_support', 'يائس_تماما': 'needs_support', 'يائس_تماماً': 'needs_support', 'يائسة': 'needs_support', 'يائسة_تماما': 'needs_support', 'يائسة_تماماً': 'needs_support', 'منهار': 'needs_support', 'منهار_تماما': 'needs_support', 'منهار_تماماً': 'needs_support', 'منهارة': 'needs_support', 'منهارة_تماما': 'needs_support', 'منهارة_تماماً': 'needs_support', 'منهك': 'needs_support', 'منهك_تماما': 'needs_support', 'منهك_تماماً': 'needs_support', 'منهكة': 'needs_support', 'منهكة_تماما': 'needs_support', 'منهكة_تماماً': 'needs_support', 'مرهق': 'needs_support', 'مرهق_تماما': 'needs_support', 'مرهق_تماماً': 'needs_support', 'مرهقة': 'needs_support', 'مرهقة_تماما': 'needs_support', 'مرهقة_تماماً': 'needs_support', 'متعب': 'needs_support', 'متعب_تماما': 'needs_support', 'متعب_تماماً': 'needs_support', 'متعبة': 'needs_support', 'متعبة_تماما': 'needs_support', 'متعبة_تماماً': 'needs_support', 'مجهد': 'needs_support', 'مجهد_تماما': 'needs_support', 'مجهد_تماماً': 'needs_support', 'مجهدة': 'needs_support', 'مجهدة_تماما': 'needs_support', 'مجهدة_تماماً': 'needs_support', 'مرعوب': 'needs_support', 'مرعوب_تماما': 'needs_support', 'مرعوب_تماماً': 'needs_support', 'مرعوبة': 'needs_support', 'مرعوبة_تماما': 'needs_support', 'مرعوبة_تماماً': 'needs_support', 'مفزوع': 'needs_support', 'مفزوع_تماما': 'needs_support', 'مفزوع_تماماً': 'needs_support', 'مفزوعة': 'needs_support', 'مفزوعة_تماما': 'needs_support', 'مفزوعة_تماماً': 'needs_support', 'مرتعب': 'needs_support', 'مرتعب_تماما': 'needs_support', 'مرتعب_تماماً': 'needs_support', 'مرتعبة': 'needs_support', 'مرتعبة_تماما': 'needs_support', 'مرتعبة_تماماً': 'needs_support', 'منزعج': 'needs_support', 'منزعج_تماما': 'needs_support', 'منزعج_تماماً': 'needs_support', 'منزعجة': 'needs_support', 'منزعجة_تماما': 'needs_support', 'منزعجة_تماماً': 'needs_support', 'مستاء': 'needs_support', 'مستاء_تماما': 'needs_support', 'مستاء_تماماً': 'needs_support', 'مستاءة': 'needs_support', 'مستاءة_تماما': 'needs_support', 'مستاءة_تماماً': 'needs_support', 'غاضب': 'needs_support', 'غاضب_تماما': 'needs_support', 'غاضب_تماماً': 'needs_support', 'غاضبة': 'needs_support', 'غاضبة_تماما': 'needs_support', 'غاضبة_تماماً': 'needs_support', 'حزين': 'needs_support', 'حزين_تماما': 'needs_support', 'حزين_تماماً': 'needs_support', 'حزينة': 'needs_support', 'حزينة_تماما': 'needs_support', 'حزينة_تماماً': 'needs_support', 'كئيب': 'needs_support', 'كئيب_تماما': 'needs_support', 'كئيب_تماماً': 'needs_support', 'كئيبة': 'needs_support', 'كئيبة_تماما': 'needs_support', 'كئيبة_تماماً': 'needs_support', 'تائه': 'needs_support', 'تائه_تماما': 'needs_support', 'تائه_تماماً': 'needs_support', 'تائهة': 'needs_support', 'تائهة_تماما': 'needs_support', 'تائهة_تماماً': 'needs_support', 'ضائع': 'needs_support', 'ضائع_تماما': 'needs_support', 'ضائع_تماماً': 'needs_support', 'ضائعة': 'needs_support', 'ضائعة_تماما': 'needs_support', 'ضائعة_تماماً': 'needs_support', 'مرتبك': 'needs_support', 'مرتبك_تماما': 'needs_support', 'مرتبك_تماماً': 'needs_support', 'مرتبكة': 'needs_support', 'مرتبكة_تماما': 'needs_support', 'مرتبكة_تماماً': 'needs_support', 'محتار': 'needs_support', 'محتار_تماما': 'needs_support', 'محتار_تماماً': 'needs_support', 'محتارة': 'needs_support', 'محتارة_تماما': 'needs_support', 'محتارة_تماماً': 'needs_support', 'خائف': 'needs_support', 'خائف_تماما': 'needs_support', 'خائف_تماماً': 'needs_support', 'خائفة': 'needs_support', 'خائفة_تماما': 'needs_support', 'خائفة_تماماً': 'needs_support', 'وجل': 'needs_support', 'وجل_تماما': 'needs_support', 'وجل_تماماً': 'needs_support', 'متخوف': 'needs_support', 'متخوف_تماما': 'needs_support', 'متخوف_تماماً': 'needs_support', 'مذعور': 'needs_support', 'مذعور_تماما': 'needs_support', 'مذعور_تماماً': 'needs_support', 'ذاهل': 'needs_support', 'ذاهل_تماما': 'needs_support', 'ذاهل_تماماً': 'needs_support', 'ذاهلة': 'needs_support', 'ذاهلة_تماما': 'needs_support', 'ذاهلة_تماماً': 'needs_support', 'سارح': 'needs_support', 'سارح_تماما': 'needs_support', 'سارح_تماماً': 'needs_support', 'سارحة': 'needs_support', 'سارحة_تماما': 'needs_support', 'سارحة_تماماً': 'needs_support', 'هائم': 'needs_support', 'هائم_تماما': 'needs_support', 'هائم_تماماً': 'needs_support', 'هائمة': 'needs_support', 'هائمة_تماما': 'needs_support', 'هائمة_تماماً': 'needs_support', 'حائر': 'needs_support', 'حائر_تماما': 'needs_support', 'حائر_تماماً': 'needs_support', 'حائرة': 'needs_support', 'حائرة_تماما': 'needs_support', 'حائرة_تماماً': 'needs_support', 'متذبذب': 'needs_support', 'متذبذب_تماما': 'needs_support', 'متذبذب_تماماً': 'needs_support', 'مضطرب': 'needs_support', 'مضطرب_تماما': 'needs_support', 'مضطرب_تماماً': 'needs_support', 'قلق': 'needs_support', 'قلق_تماما': 'needs_support', 'قلق_تماماً': 'needs_support', 'متوتر': 'needs_support', 'متوتر_تماما': 'needs_support', 'متوتر_تماماً': 'needs_support', 'ساهي': 'needs_support', 'ساهي_تماما': 'needs_support', 'ساهي_تماماً': 'needs_support', 'ساهية': 'needs_support', 'ساهية_تماما': 'needs_support', 'ساهية_تماماً': 'needs_support', 'لاهي': 'needs_support', 'لاهي_تماما': 'needs_support', 'لاهي_تماماً': 'needs_support', 'لاهية': 'needs_support', 'لاهية_تماما': 'needs_support', 'لاهية_تماماً': 'needs_support', 'غافل': 'needs_support', 'غافل_تماما': 'needs_support', 'غافل_تماماً': 'needs_support', 'غافلة': 'needs_support', 'غافلة_تماما': 'needs_support', 'غافلة_تماماً': 'needs_support', 'ناسي': 'needs_support', 'ناسي_تماما': 'needs_support', 'ناسي_تماماً': 'needs_support', 'ناسية': 'needs_support', 'ناسية_تماما': 'needs_support', 'ناسية_تماماً': 'needs_support', 'بليد': 'needs_support', 'بليد_تماما': 'needs_support', 'بليد_تماماً': 'needs_support', 'بليدة': 'needs_support', 'بليدة_تماما': 'needs_support', 'بليدة_تماماً': 'needs_support', 'متسيب': 'needs_support', 'متسيب_تماما': 'needs_support', 'متسيب_تماماً': 'needs_support', 'متسيبة': 'needs_support', 'متسيبة_تماما': 'needs_support', 'متسيبة_تماماً': 'needs_support', 'متهامل': 'needs_support', 'متهامل_تماما': 'needs_support', 'متهامل_تماماً': 'needs_support', 'متهاملة': 'needs_support', 'متهاملة_تماما': 'needs_support', 'متهاملة_تماماً': 'needs_support', 'متبلد': 'needs_support', 'متبلد_تماما': 'needs_support', 'متبلد_تماماً': 'needs_support', 'متبلدة': 'needs_support', 'متبلدة_تماما': 'needs_support', 'متبلدة_تماماً': 'needs_support', 'متردد': 'needs_support', 'متردد_تماما': 'needs_support', 'متردد_تماماً': 'needs_support', 'مترددة': 'needs_support', 'مترددة_تماما': 'needs_support', 'مترددة_تماماً': 'needs_support', 'شارد': 'needs_support', 'شارد_تماما': 'needs_support', 'شارد_تماماً': 'needs_support', 'شاردة': 'needs_support', 'شاردة_تماما': 'needs_support', 'شاردة_تماماً': 'needs_support', 'مستهتر': 'needs_support', 'مستهتر_تماما': 'needs_support', 'مستهتر_تماماً': 'needs_support', 'مستهترة': 'needs_support', 'مستهترة_تماما': 'needs_support', 'مستهترة_تماماً': 'needs_support', 'مفرط': 'needs_support', 'مفرط_تماما': 'needs_support', 'مفرط_تماماً': 'needs_support', 'مفرطة': 'needs_support', 'مفرطة_تماما': 'needs_support', 'مفرطة_تماماً': 'needs_support', 'متساهل': 'needs_support', 'متساهل_تماما': 'needs_support', 'متساهل_تماماً': 'needs_support', 'متساهلة': 'needs_support', 'متساهلة_تماما': 'needs_support', 'متساهلة_تماماً': 'needs_support', 'متخاذل': 'needs_support', 'متخاذل_تماما': 'needs_support', 'متخاذل_تماماً': 'needs_support', 'متخاذلة': 'needs_support', 'متخاذلة_تماما': 'needs_support', 'متخاذلة_تماماً': 'needs_support', 'متهرب': 'needs_support', 'متهرب_تماما': 'needs_support', 'متهرب_تماماً': 'needs_support', 'متهربة': 'needs_support', 'متهربة_تماما': 'needs_support', 'متهربة_تماماً': 'needs_support', 'متواكل': 'needs_support', 'متواكل_تماما': 'needs_support', 'متواكل_تماماً': 'needs_support', 'متواكلة': 'needs_support', 'متواكلة_تماما': 'needs_support', 'متواكلة_تماماً': 'needs_support', 'متواني': 'needs_support', 'متواني_تماما': 'needs_support', 'متواني_تماماً': 'needs_support', 'متوانية': 'needs_support', 'متوانية_تماما': 'needs_support', 'متوانية_تماماً': 'needs_support', 'متباطئ': 'needs_support', 'متباطئ_تماما': 'needs_support', 'متباطئ_تماماً': 'needs_support', 'متباطئة': 'needs_support', 'متباطئة_تماما': 'needs_support', 'متباطئة_تماماً': 'needs_support', 'متثاقل': 'needs_support', 'متثاقل_تماما': 'needs_support', 'متثاقل_تماماً': 'needs_support', 'متثاقلة': 'needs_support', 'متثاقلة_تماما': 'needs_support', 'متثاقلة_تماماً': 'needs_support', 'متلكئ': 'needs_support', 'متلكئ_تماما': 'needs_support', 'متلكئ_تماماً': 'needs_support', 'متلكئة': 'needs_support', 'متلكئة_تماما': 'needs_support', 'متلكئة_تماماً': 'needs_support', 'خامل': 'needs_support', 'خامل_تماما': 'needs_support', 'خامل_تماماً': 'needs_support', 'خاملة': 'needs_support', 'خاملة_تماما': 'needs_support', 'خاملة_تماماً': 'needs_support', 'متهاون': 'needs_support', 'متهاون_تماما': 'needs_support', 'متهاون_تماماً': 'needs_support', 'متهاونة': 'needs_support', 'متهاونة_تماما': 'needs_support', 'متهاونة_تماماً': 'needs_support', 'متكاسل': 'needs_support', 'متكاسل_تماما': 'needs_support', 'متكاسل_تماماً': 'needs_support', 'متكاسلة': 'needs_support', 'متكاسلة_تماما': 'needs_support', 'متكاسلة_تماماً': 'needs_support', 'متراخي': 'needs_support', 'متراخي_تماما': 'needs_support', 'متراخي_تماماً': 'needs_support', 'متراخية': 'needs_support', 'متراخية_تماما': 'needs_support', 'متراخية_تماماً': 'needs_support', 'متقاعس': 'needs_support', 'متقاعس_تماما': 'needs_support', 'متقاعس_تماماً': 'needs_support', 'متقاعسة': 'needs_support', 'متقاعسة_تماما': 'needs_support', 'متقاعسة_تماماً': 'needs_support', 'أبلج': 'excellent', 'أبلج_تماما': 'excellent', 'أبلج_تماماً': 'excellent', 'بلجاء': 'excellent', 'بلجاء_تماما': 'excellent', 'بلجاء_تماماً': 'excellent', 'أزهر': 'excellent', 'أزهر_تماما': 'excellent', 'أزهر_تماماً': 'excellent', 'زهراء': 'excellent', 'زهراء_تماما': 'excellent', 'زهراء_تماماً': 'excellent', 'أغر': 'excellent', 'أغر_تماما': 'excellent', 'أغر_تماماً': 'excellent', 'غراء': 'excellent', 'غراء_تماما': 'excellent', 'غراء_تماماً': 'excellent', 'أسطع': 'excellent', 'أسطع_تماما': 'excellent', 'أسطع_تماماً': 'excellent', 'ألمع': 'excellent', 'ألمع_تماما': 'excellent', 'ألمع_تماماً': 'excellent', 'أبهى': 'excellent', 'أبهى_تماما': 'excellent', 'أبهى_تماماً': 'excellent', 'أنور': 'excellent', 'أنور_تماما': 'excellent', 'أنور_تماماً': 'excellent', 'أضوأ': 'excellent', 'أضوأ_تماما': 'excellent', 'أضوأ_تماماً': 'excellent', 'سافل': 'needs_support', 'سافل_تماما': 'needs_support', 'سافل_تماماً': 'needs_support', 'سافلة': 'needs_support', 'سافلة_تماما': 'needs_support', 'سافلة_تماماً': 'needs_support', 'منحط': 'needs_support', 'منحط_تماما': 'needs_support', 'منحط_تماماً': 'needs_support', 'منحطة': 'needs_support', 'منحطة_تماما': 'needs_support', 'منحطة_تماماً': 'needs_support', 'رديء': 'needs_support', 'رديء_تماما': 'needs_support', 'رديء_تماماً': 'needs_support', 'رديئة': 'needs_support', 'رديئة_تماما': 'needs_support', 'رديئة_تماماً': 'needs_support', 'بائس': 'needs_support', 'بائس_تماما': 'needs_support', 'بائس_تماماً': 'needs_support', 'بائسة': 'needs_support', 'بائسة_تماما': 'needs_support', 'بائسة_تماماً': 'needs_support', 'تافه': 'needs_support', 'تافه_تماما': 'needs_support', 'تافه_تماماً': 'needs_support', 'تافهة': 'needs_support', 'تافهة_تماما': 'needs_support', 'تافهة_تماماً': 'needs_support', 'مقصر': 'needs_support', 'مقصر_تماما': 'needs_support', 'مقصر_تماماً': 'needs_support', 'مقصرة': 'needs_support', 'مقصرة_تماما': 'needs_support', 'مقصرة_تماماً': 'needs_support',
    'مضيء_تماما': 'excellent', 'مضيء_تماماً': 'excellent', 'مضيئة_تماما': 'excellent', 'مضيئة_تماماً': 'excellent', 'مشع': 'excellent', 'مشعة': 'excellent', 'دنيء': 'needs_support', 'دنيئة': 'needs_support', 'حقير': 'needs_support', 'حقيرة': 'needs_support', 'خسيس': 'needs_support', 'خسيسة': 'needs_support', 'وضيع': 'needs_support', 'وضيعة': 'needs_support', 'متلألئ': 'excellent', 'متلألئ_تماما': 'excellent', 'متلألئ_تماماً': 'excellent', 'متلألئة': 'excellent', 'متلألئة_تماما': 'excellent', 'متلألئة_تماماً': 'excellent', 'وهاج': 'excellent', 'وهاجة': 'excellent', 'زاهر': 'excellent', 'زاهرة': 'excellent', 'مقيت': 'needs_support', 'مقيتة': 'needs_support', 'منور': 'excellent', 'منور_تماما': 'excellent', 'منور_تماماً': 'excellent', 'منورة': 'excellent', 'منورة_تماما': 'excellent', 'منورة_تماماً': 'excellent', 'براق': 'excellent', 'براقة': 'excellent', 'متوهج': 'excellent', 'متوهجة': 'excellent', 'بغيض': 'needs_support', 'بغيضة': 'needs_support', 'وضيء': 'excellent', 'وضيء_تماما': 'excellent', 'وضيء_تماماً': 'excellent', 'وضيئة': 'excellent', 'وضيئة_تماما': 'excellent', 'وضيئة_تماماً': 'excellent', 'ملوث': 'needs_support', 'ملوثة': 'needs_support', 'نجس': 'needs_support', 'نجسة': 'needs_support', 'دنس': 'needs_support', 'دنسة': 'needs_support', 'بهي_تماما': 'excellent', 'بهي_تماماً': 'excellent', 'بهية_تماما': 'excellent', 'بهية_تماماً': 'excellent', 'نضر': 'excellent', 'نضرة': 'excellent', 'قذر': 'needs_support', 'قذرة': 'needs_support', 'وسخ': 'needs_support', 'وسخة': 'needs_support', 'عفن': 'needs_support', 'عفنة': 'needs_support', absolutely_unsmirched: 'excellent', absolutely_unblotted: 'excellent', absolutely_unblotched: 'excellent', absolutely_unprofaned: 'excellent', absolutely_unviolated: 'excellent', absolutely_untouched: 'excellent', absolutely_unmoved: 'excellent', absolutely_unshaken: 'excellent', absolutely_uncreased: 'excellent', absolutely_unwrinkled: 'excellent', absolutely_uncrumpled: 'excellent', absolutely_unfaded: 'excellent', absolutely_undimmed: 'excellent', absolutely_unclouded: 'excellent', absolutely_unshadowed: 'excellent', absolutely_uneclipsed: 'excellent', absolutely_unscarred: 'excellent', absolutely_unscratched: 'excellent', absolutely_undented: 'excellent', absolutely_unchipped: 'excellent', absolutely_uncracked: 'excellent', absolutely_unsplit: 'excellent', absolutely_untorn: 'excellent', absolutely_unripped: 'excellent', absolutely_unflawed: 'excellent', absolutely_unscathed: 'excellent', absolutely_unharmed: 'excellent', absolutely_undamaged: 'excellent', absolutely_unbroken: 'excellent', absolutely_unhurt: 'excellent', absolutely_uninjured: 'excellent', absolutely_unmarred: 'excellent', absolutely_unspoiled: 'excellent', absolutely_unstained: 'excellent', absolutely_perfect: 'excellent', absolutely_untarnished: 'excellent', absolutely_uncorrupted: 'excellent', absolutely_undefiled: 'excellent', absolutely_unpolluted: 'excellent', absolutely_uncontaminated: 'excellent', absolutely_pure: 'excellent', absolutely_clean: 'excellent', absolutely_stainless: 'excellent', absolutely_blameless: 'excellent', absolutely_irreproachable: 'excellent', absolutely_exemplary: 'excellent', absolutely_infallible: 'excellent', absolutely_unerring: 'excellent', absolutely_unimpeachable: 'excellent', absolutely_unsullied: 'excellent', absolutely_untainted: 'excellent', absolutely_unsoiled: 'excellent', absolutely_unspotted: 'excellent', absolutely_unmarked: 'excellent', absolutely_unblemished: 'excellent', absolutely_peerless: 'excellent', absolutely_matchless: 'excellent', absolutely_unrivalled: 'excellent', absolutely_unmatched: 'excellent', absolutely_incomparable: 'excellent', absolutely_unequalled: 'excellent', absolutely_coruscant: 'excellent', absolutely_nitid: 'excellent', absolutely_splendent: 'excellent', absolutely_refulgent: 'excellent', absolutely_scintillating: 'excellent', absolutely_incandescent: 'excellent', absolutely_iridescent: 'excellent', absolutely_opalescent: 'excellent', absolutely_phosphorescent: 'excellent', absolutely_luminescent: 'excellent', absolutely_glowing: 'excellent', absolutely_shining: 'excellent', absolutely_beaming: 'excellent', absolutely_twinkling: 'excellent', absolutely_coruscating: 'excellent', absolutely_fulgent: 'excellent', absolutely_lambent: 'excellent', absolutely_lucent: 'excellent', absolutely_horrid: 'needs_support', absolutely_resplendent: 'excellent', absolutely_glistering: 'excellent', absolutely_flawless: 'excellent', absolutely_impeccable: 'excellent', absolutely_faultless: 'excellent', absolutely_spotless: 'excellent', absolutely_pristine: 'excellent', absolutely_immaculate: 'excellent', absolutely_scintillant: 'excellent', absolutely_fulgurant: 'excellent', absolutely_irradiant: 'excellent', absolutely_pearlescent: 'excellent', absolutely_nacreous: 'excellent', absolutely_effulgent: 'excellent', absolutely_luminous: 'excellent', absolutely_glittering: 'excellent', absolutely_sparkling: 'excellent', absolutely_shimmering: 'excellent', absolutely_gleaming: 'excellent', absolutely_abhorrent: 'needs_support', absolutely_odious: 'needs_support', absolutely_execrable: 'needs_support', absolutely_heinous: 'needs_support', absolutely_astounding: 'excellent', absolutely_astonishing: 'excellent', absolutely_remarkable: 'excellent', absolutely_extraordinary: 'excellent', absolutely_grotesque: 'needs_support', absolutely_monstrous: 'needs_support', absolutely_barbaric: 'needs_support', absolutely_savage: 'needs_support', absolutely_brutal: 'needs_support', absolutely_ruthless: 'needs_support', 'مدهش_تماما': 'excellent', 'مدهش_تماماً': 'excellent', 'مدهشة_تماما': 'excellent', 'مدهشة_تماماً': 'excellent', 'قبيح': 'needs_support', 'قبيحة': 'needs_support', 'شنيع': 'needs_support', 'شنيعة': 'needs_support', 'نتن': 'needs_support', 'نتنة': 'needs_support', absolutely_radiant: 'excellent', absolutely_glorious: 'excellent', absolutely_superb: 'excellent', absolutely_exquisite: 'excellent', absolutely_sublime: 'excellent', absolutely_divine: 'excellent', absolutely_heavenly: 'excellent', absolutely_magical: 'excellent', absolutely_despicable: 'needs_support', absolutely_contemptible: 'needs_support', absolutely_wretched: 'needs_support', absolutely_miserable: 'needs_support', absolutely_pathetic: 'needs_support', absolutely_pitiful: 'needs_support', absolutely_deplorable: 'needs_support', absolutely_woeful: 'needs_support', 'بديع_تماما': 'excellent', 'بديع_تماماً': 'excellent', 'بديعة_تماما': 'excellent', 'بديعة_تماماً': 'excellent', 'أخاذ': 'excellent', 'أخاذة': 'excellent', 'مقرف': 'needs_support', 'مقرف_تماما': 'needs_support', 'مقرف_تماماً': 'needs_support', 'مقرفة': 'needs_support', 'مقرفة_تماما': 'needs_support', 'مقرفة_تماماً': 'needs_support', 'كريه': 'needs_support', 'كريهة': 'needs_support', 'منفر': 'needs_support', 'منفرة': 'needs_support', 'مقزز': 'needs_support', 'مقزز_تماما': 'needs_support', 'مقزز_تماماً': 'needs_support', 'مقززة': 'needs_support', 'مقززة_تماما': 'needs_support', 'مقززة_تماماً': 'needs_support', 'فظيع': 'needs_support', 'فظيعة': 'needs_support', absolutely_gorgeous: 'excellent', absolutely_splendid: 'excellent', absolutely_marvelous: 'excellent', absolutely_marvellous: 'excellent', absolutely_fabulous: 'excellent', absolutely_fantastic: 'excellent', absolutely_wonderful: 'excellent', absolutely_horrible: 'needs_support', absolutely_awful: 'needs_support', absolutely_loathsome: 'needs_support', absolutely_detestable: 'needs_support', absolutely_abominable: 'needs_support', absolutely_vile: 'needs_support', absolutely_foul: 'needs_support', absolutely_gross: 'needs_support', absolutely_sickening: 'needs_support', absolutely_disgusting: 'needs_support', absolutely_repulsive: 'needs_support', absolutely_nauseating: 'needs_support', absolutely_electrifying: 'excellent', absolutely_exhilarating: 'excellent',
    'أغلظ': 'excellent', 'أغلظ_تماما': 'excellent', 'أغلظ_تماماً': 'excellent', 'أجعد': 'excellent', 'أجعد_تماما': 'excellent', 'أجعد_تماماً': 'excellent', 'أملس': 'excellent', 'أملس_تماما': 'excellent', 'أملس_تماماً': 'excellent', 'أضخم': 'excellent', 'أضخم_تماما': 'excellent', 'أضخم_تماماً': 'excellent', 'أنحف': 'excellent', 'أنحف_تماما': 'excellent', 'أنحف_تماماً': 'excellent', 'أبدن': 'excellent', 'أبدن_تماما': 'excellent', 'أبدن_تماماً': 'excellent', 'أعجف': 'excellent', 'أعجف_تماما': 'excellent', 'أعجف_تماماً': 'excellent', 'أهزل': 'excellent', 'أهزل_تماما': 'excellent', 'أهزل_تماماً': 'excellent', 'أسمج': 'excellent', 'أسمج_تماما': 'excellent', 'أسمج_تماماً': 'excellent', 'أشنع': 'excellent', 'أشنع_تماما': 'excellent', 'أشنع_تماماً': 'excellent', 'أفظع': 'excellent', 'أفظع_تماما': 'excellent', 'أفظع_تماماً': 'excellent', 'أقبح': 'excellent', 'أقبح_تماما': 'excellent', 'أقبح_تماماً': 'excellent', 'أجف': 'excellent', 'أجف_تماما': 'excellent', 'أجف_تماماً': 'excellent', 'أرطب': 'excellent', 'أرطب_تماما': 'excellent', 'أرطب_تماماً': 'excellent', 'أيبس': 'excellent', 'أيبس_تماما': 'excellent', 'أيبس_تماماً': 'excellent', 'أبرد': 'excellent', 'أبرد_تماما': 'excellent', 'أبرد_تماماً': 'excellent', 'أسخن': 'excellent', 'أسخن_تماما': 'excellent', 'أسخن_تماماً': 'excellent', 'أدفأ': 'excellent', 'أدفأ_تماما': 'excellent', 'أدفأ_تماماً': 'excellent', 'أحر': 'excellent', 'أحر_تماما': 'excellent', 'أحر_تماماً': 'excellent', 'أظلم': 'excellent', 'أظلم_تماما': 'excellent', 'أظلم_تماماً': 'excellent', 'أبرك': 'excellent', 'أبرك_تماما': 'excellent', 'أبرك_تماماً': 'excellent', 'أبخل': 'excellent', 'أبخل_تماما': 'excellent', 'أبخل_تماماً': 'excellent', 'أحرص': 'excellent', 'أحرص_تماما': 'excellent', 'أحرص_تماماً': 'excellent', 'أطمع': 'excellent', 'أطمع_تماما': 'excellent', 'أطمع_تماماً': 'excellent', 'موجوع': 'needs_support', 'موجوعة': 'needs_support', 'متألم': 'needs_support', 'متألمة': 'needs_support', 'معذب': 'needs_support', 'معذبة': 'needs_support', 'مضنى': 'needs_support', 'مضناة': 'needs_support', 'مسقم': 'needs_support', 'مسقمة': 'needs_support', 'سقيم': 'needs_support', 'سقيمة': 'needs_support', 'عليل': 'needs_support', 'عليلة': 'needs_support', 'مدنف': 'needs_support', 'مدنفة': 'needs_support', 'تعيس': 'needs_support', 'تعيسة': 'needs_support', 'شقي': 'needs_support', 'شقية': 'needs_support', 'منكسر': 'needs_support', 'منكسرة': 'needs_support', 'مهزوم': 'needs_support', 'مهزومة': 'needs_support', 'مقهور': 'needs_support', 'مقهورة': 'needs_support', 'مغلوب': 'needs_support', 'مغلوبة': 'needs_support', 'محزون': 'needs_support', 'محزونة': 'needs_support', 'مكلوم': 'needs_support', 'مكلومة': 'needs_support', absolutely_unbowed: 'excellent', absolutely_unbent: 'excellent', absolutely_unyielding: 'excellent', absolutely_unflinching: 'excellent', absolutely_unwavering: 'excellent', absolutely_undaunted: 'excellent', absolutely_unfaltering: 'excellent', absolutely_unswerving: 'excellent', absolutely_unruffled: 'excellent', absolutely_unflustered: 'excellent', absolutely_unperturbed: 'excellent', absolutely_undisturbed: 'excellent', absolutely_unalarmed: 'excellent', absolutely_unworried: 'excellent', absolutely_untroubled: 'excellent', absolutely_unconcerned: 'excellent',
    absolutely_sensational: 'excellent', absolutely_gruesome: 'needs_support',
    // R118: مريض/عيان/واهن/قانط/فزع/هلع/جزع/حذر bare+feminine.
    'مريض': 'needs_support', 'مريضة': 'needs_support',
    'عيان': 'needs_support', 'عيانة': 'needs_support',
    'واهن': 'needs_support', 'واهنة': 'needs_support',
    'قانط': 'needs_support', 'قانطة': 'needs_support',
    'فزع': 'needs_support', 'فزعة': 'needs_support',
    'هلع': 'needs_support', 'هلعة': 'needs_support',
    'جزع': 'needs_support', 'جزعة': 'needs_support',
    
    absolutely_revolting: 'needs_support',
    // R119: مهذب/مطيع vanished, عنيد vanished (نشيط/مجتهد already
    // جيد, خجول already في تطور — left alone).
    
    'مطيع': 'excellent', 'مطيعة': 'excellent',
    'عنيد': 'needs_support', 'عنيدة': 'needs_support',
    // R120: مثابر/مبدع (diligent/creative = جيد, as مجتهد/kreativ),
    // هادئة feminine of هادئ (في تطور).
    'مثابر': 'good', 'مثابرة': 'good',
    
    
    
    // R122: واثق/شاطر/منتبه (ممتاز) vanished.
    
    
    
    // R121: منتظم/متعاون/موهوب (ممتاز), صبور/ذكي (جيد) vanished.
    'منتظم': 'excellent', 'منتظمة': 'excellent',
    
    
    'صبور': 'good', 'صبورة': 'good',
    'ذكي': 'good', 'ذكية': 'good',
    // R123: عبقري/متقن/بارع/نابغة/استثنائي (ممتاز),
    // يقظ/حريص/دقيق/فطن/نبيه (جيد) vanished.
    
    
    
    
    'يقظ': 'good', 'يقظة': 'good',
    'حريص': 'good', 'حريصة': 'good',
    'دقيق': 'good', 'دقيقة': 'good',
    'فطن': 'good', 'فطنة': 'good',
    'نبيه': 'good', 'نبيهة': 'good',
    // R124: نجم/فذ/بطل/محترف (ممتاز), منظم/منجز/جاد/
    // دؤوب/مخلص (جيد) vanished.
    
    
    
    'منظم': 'good', 'منظمة': 'good',
    'منجز': 'good', 'منجزة': 'good',
    'جاد': 'good', 'جادة': 'good',
    'دؤوب': 'good',
    'مخلص': 'good', 'مخلصة': 'good',
    // R125: مبتكر/مميز/عظيم/جبار (ممتاز), مؤدب/ودود/لطيف/
    // محترم/راقي/متابع/مواظب/صادق/مستقل/مسؤول/طيب (جيد).
    
    
    
    'جبار': 'excellent', 'جبارة': 'excellent',
    'مؤدب': 'good', 'مؤدبة': 'good',
    'ودود': 'good', 'ودودة': 'good',
    'لطيف': 'good', 'لطيفة': 'good',
    'محترم': 'good', 'محترمة': 'good',
    'راقي': 'good', 'راقية': 'good',
    'متابع': 'good', 'متابعة': 'good',
    'مواظب': 'good', 'مواظبة': 'good',
    'صادق': 'good', 'صادقة': 'good',
    'مستقل': 'good', 'مستقلة': 'good',
    'مسؤول': 'good', 'مسؤولة': 'good',
    'طيب': 'good', 'طيبة': 'good',
    // R126: خرافي/فذة/نابغ (ممتاز), خلوق/شجاع/مبادر/دؤوبة/
    // كريم/حنون/عطوف/بشوش/مرح/اجتماعي/قيادي/مثقف/واعي/
    // ناضج/عاقل/راشد (جيد) vanished.
    'خرافي': 'excellent', 'خرافية': 'excellent',
    
    'خلوق': 'good', 'خلوقة': 'good',
    'شجاع': 'good', 'شجاعة': 'good',
    'مبادر': 'good', 'مبادرة': 'good', 'دؤوبة': 'good',
    'كريم': 'good', 'كريمة': 'good',
    'حنون': 'good', 'حنونة': 'good',
    'عطوف': 'good', 'عطوفة': 'good',
    'بشوش': 'good', 'بشوشة': 'good',
    'مرح': 'good', 'مرحة': 'good',
    'اجتماعي': 'good', 'اجتماعية': 'good',
    'قيادي': 'good', 'قيادية': 'good',
    'مثقف': 'good', 'مثقفة': 'good',
    'واعي': 'good', 'واعية': 'good',
    'ناضج': 'good', 'ناضجة': 'good',
    'عاقل': 'good', 'عاقلة': 'good',
    'راشد': 'good', 'راشدة': 'good',
    // R127: جهبذ/فريد (ممتاز), رزين/وقور/حكيم/لبق/متفهم/
    // مرن/حليم/رقيق/وديع/مسالم (جيد) vanished.
    
    'رزين': 'good', 'رزينة': 'good',
    'وقور': 'good', 'وقورة': 'good',
    'حكيم': 'good', 'حكيمة': 'good',
    'لبق': 'good', 'لبقة': 'good',
    'متفهم': 'good', 'متفهمة': 'good',
    'مرن': 'good', 'مرنة': 'good',
    'حليم': 'good', 'حليمة': 'good',
    'رقيق': 'good', 'رقيقة': 'good',
    'وديع': 'good', 'وديعة': 'good',
    'مسالم': 'good', 'مسالمة': 'good',
    // R128: ماهر/مبدع (ممتاز), ملتزم/هادئ/مهذب/أمين/متعاون/
    // إيجابي/منتبه (جيد) vanished.
    
    
    'ملتزم': 'good', 'ملتزمة': 'good',
    'هادئ': 'good', 'هادئة': 'good',
    'مهذب': 'good', 'مهذبة': 'good',
    'أمين': 'good', 'أمينة': 'good',
    'متعاون': 'good', 'متعاونة': 'good',
    'إيجابي': 'good', 'إيجابية': 'good',
    'منتبه': 'good', 'منتبهة': 'good',
    // R129: خلاق/حاذق/حصيف/ناضر (ممتاز), متواضع/وفي/طموح/
    // رشيد/سديد/مجد/حثيث/فعال/منتج/مثمر (جيد) vanished.
    
    
    
    
    'متواضع': 'good', 'متواضعة': 'good',
    'وفي': 'good', 'وفية': 'good',
    'طموح': 'good', 'طموحة': 'good',
    'رشيد': 'good', 'رشيدة': 'good',
    'سديد': 'good', 'سديدة': 'good',
    'مجد': 'good', 'مجدة': 'good',
    'حثيث': 'good', 'حثيثة': 'good',
    'فعال': 'good', 'فعالة': 'good',
    'منتج': 'good', 'منتجة': 'good',
    'مثمر': 'good', 'مثمرة': 'good',
    // R130: خبير/ضليع (ممتاز), مكافح/عازم/مصمم/حازم/جسور/
    // مقدام/باسل/شهم/نبيل/رائد/قائد/ملهم/محفز/مشجع/داعم (جيد).
    
    'ضليع': 'excellent', 'ضليعة': 'excellent',
    'مكافح': 'good', 'مكافحة': 'good',
    'عازم': 'good', 'عازمة': 'good',
    'مصمم': 'good', 'مصممة': 'good',
    'حازم': 'good', 'حازمة': 'good',
    'جسور': 'good', 'جسورة': 'good',
    'مقدام': 'good', 'مقدامة': 'good',
    'باسل': 'good', 'باسلة': 'good',
    'شهم': 'good', 'شهمة': 'good',
    'نبيل': 'good', 'نبيلة': 'good',
    'رائد': 'good', 'رائدة': 'good',
    'قائد': 'good', 'قائدة': 'good',
    'ملهم': 'good', 'ملهمة': 'good',
    'محفز': 'good', 'محفزة': 'good',
    'مشجع': 'good', 'مشجعة': 'good',
    'داعم': 'good', 'داعمة': 'good',
    // R131: سخي/متسامح/مرتب/معطاء/جواد/عريق/راسخ/ثابت/
    // متزن/متأني/رشيق/عميق/واسع/شامل/كامل/تام/مدرك/
    // متقبل/منفتح/فضولي/مستكشف/باحث/قارئ/كاتب/متحدث/مستمع (جيد).
    'سخي': 'good', 'سخية': 'good',
    'متسامح': 'good', 'متسامحة': 'good',
    'مرتب': 'good', 'مرتبة': 'good',
    'معطاء': 'good',
    'جواد': 'good',
    'عريق': 'good',
    'راسخ': 'good',
    'ثابت': 'good',
    'متزن': 'good',
    'متأني': 'good', 'متأنية': 'good',
    'رشيق': 'good',
    'عميق': 'good',
    'واسع': 'good',
    'شامل': 'good',
    'كامل': 'good',
    'تام': 'good',
    'مدرك': 'good', 'مدركة': 'good',
    'متقبل': 'good',
    'منفتح': 'good', 'منفتحة': 'good',
    'فضولي': 'good', 'فضولية': 'good',
    'مستكشف': 'good',
    'باحث': 'good', 'باحثة': 'good',
    'قارئ': 'good', 'قارئة': 'good',
    'كاتب': 'good', 'كاتبة': 'good',
    'متحدث': 'good', 'متحدثة': 'good',
    'مستمع': 'good', 'مستمعة': 'good',
    // R132: مبدع/مبتكر/جريء/واثق/متفائل/حساس/أصيل/لماح/
    // حاضر/متشجع/سباق/طليعي/متقدم/متفوق/متميز/لامع/بارع/
    // ماهر/حاذق/موهوب/عبقري/نابغة/فذ/استثنائي/رائع/مذهل/
    // مبهر/خارق/أسطوري/بطل/نجم/متألق/مشرق/ساطع (جيد).
    'مبدع': 'good', 'مبدعة': 'good', 'مبتكر': 'good', 'مبتكرة': 'good',
    'جريء': 'good', 'جريئة': 'good', 'واثق': 'good', 'واثقة': 'good',
    'متفائل': 'good', 'متفائلة': 'good', 'حساس': 'good', 'حساسة': 'good',
    'أصيل': 'good', 'أصيلة': 'good', 'لماح': 'good', 'لماحة': 'good',
    'حاضر': 'good', 'حاضرة': 'good', 'متشجع': 'good', 'متشجعة': 'good',
    'سباق': 'good', 'سباقة': 'good', 'طليعي': 'good', 'طليعية': 'good',
    'متقدم': 'good', 'متفوق': 'good', 'متفوقة': 'good', 'متميز': 'good',
    'متميزة': 'good', 'لامع': 'good', 'لامعة': 'good', 'بارع': 'good',
    'بارعة': 'good', 'ماهر': 'good', 'ماهرة': 'good', 'حاذق': 'good',
    'حاذقة': 'good', 'موهوب': 'good', 'موهوبة': 'good', 'عبقري': 'good',
    'عبقرية': 'good', 'فذ': 'good', 'فذة': 'good',
    'استثنائي': 'good', 'استثنائية': 'good', 'رائع': 'good', 'رائعة': 'good',
    'مذهل': 'good', 'مذهلة': 'good', 'مبهر': 'good', 'مبهرة': 'good',
    'خارق': 'good', 'خارقة': 'good', 'أسطوري': 'good', 'أسطورية': 'good',
    'بطل': 'good', 'بطلة': 'good', 'نجم': 'good', 'نجمة': 'good',
    'متألق': 'good', 'متألقة': 'good', 'مشرق': 'good', 'مشرقة': 'good',
    'ساطع': 'good', 'ساطعة': 'good',
    // R133: حنين/رحيم/مبتسم/سعيد/فرحان/مبسوط/راضي/قانع/شاكر/
    // حامد/عادل/منصف/فاهم/نظيف/جميل/وسيم/حلو/ظريف/خفيف (جيد).
    'حنين': 'good', 'حنينة': 'good', 'رحيم': 'good', 'رحيمة': 'good',
    'مبتسم': 'good', 'مبتسمة': 'good', 'سعيد': 'good', 'سعيدة': 'good',
    'فرحان': 'good', 'فرحانة': 'good', 'مبسوط': 'good', 'مبسوطة': 'good',
    'راضي': 'good', 'راضية': 'good', 'قانع': 'good', 'قانعة': 'good',
    'شاكر': 'good', 'شاكرة': 'good', 'حامد': 'good', 'حامدة': 'good',
    'عادل': 'good', 'عادلة': 'good', 'منصف': 'good', 'منصفة': 'good',
    'فاهم': 'good', 'فاهمة': 'good', 'نظيف': 'good', 'نظيفة': 'good',
    'جميل': 'good', 'جميلة': 'good', 'وسيم': 'good', 'وسيمة': 'good',
    'حلو': 'good', 'حلوة': 'good', 'ظريف': 'good', 'ظريفة': 'good',
    'خفيف': 'good', 'خفيفة': 'good',
    // R134: شاطر/هادي/رايق/مروق/فرفوش/ضحوك/أليف/أنيس/مؤنس/
    // حبوب/محبوب/عزيز/غالي/نفيس/ثمين/فاخر/أنيق/شيك/مهندم/
    // متناسق/متناسب/موزون/متزنة/راجح/ألمعي/ماهرا/متقن/محترف.
    'شاطر': 'good', 'شاطرة': 'good', 'هادي': 'good', 'هادية': 'good',
    'رايق': 'good', 'رايقة': 'good', 'مروق': 'good', 'مروقة': 'good',
    'فرفوش': 'good', 'فرفوشة': 'good', 'ضحوك': 'good', 'ضحوكة': 'good',
    'أليف': 'good', 'أليفة': 'good', 'أنيس': 'good', 'أنيسة': 'good',
    'مؤنس': 'good', 'مؤنسة': 'good', 'حبوب': 'good', 'حبوبة': 'good',
    'محبوب': 'good', 'محبوبة': 'good', 'عزيز': 'good', 'عزيزة': 'good',
    'غالي': 'good', 'غالية': 'good', 'نفيس': 'good', 'نفيسة': 'good',
    'ثمين': 'good', 'ثمينة': 'good', 'فاخر': 'good', 'فاخرة': 'good',
    'أنيق': 'good', 'أنيقة': 'good', 'شيك': 'good', 'شيكة': 'good',
    'مهندم': 'good', 'مهندمة': 'good', 'متناسق': 'good', 'متناسقة': 'good',
    'متناسب': 'good', 'متناسبة': 'good', 'موزون': 'good', 'موزونة': 'good',
    'متزنة': 'good', 'راجح': 'good', 'راجحة': 'good',
    'ألمعي': 'good', 'ألمعية': 'good', 'ماهرا': 'good',
    'متقن': 'good', 'متقنة': 'good', 'محترف': 'good', 'محترفة': 'good',
    // R135: خلاق/جهبذ/علامة/نابغ/أريب/حصيف/نير/وضاء/بهي/زاهي/
    // ناضر/بديع/مدهش/عجيب/غريب/طريف/عذب/سلس/سهل/يسير/بسيط.
    'خلاق': 'good', 'خلاقة': 'good', 'جهبذ': 'good', 'علامة': 'good',
    'نابغ': 'good', 'نابغة': 'good', 'أريب': 'good', 'أريبة': 'good',
    'حصيف': 'good', 'حصيفة': 'good', 'نير': 'good', 'نيرة': 'good',
    'وضاء': 'good', 'وضاءة': 'good', 'بهي': 'good', 'بهية': 'good',
    'زاهي': 'good', 'زاهية': 'good', 'ناضر': 'good', 'ناضرة': 'good',
    'بديع': 'good', 'بديعة': 'good', 'مدهش': 'good', 'مدهشة': 'good',
    'عجيب': 'good', 'عجيبة': 'good', 'غريب': 'good', 'غريبة': 'good',
    'طريف': 'good', 'طريفة': 'good', 'عذب': 'good', 'عذبة': 'good',
    'سلس': 'good', 'سلسة': 'good', 'سهل': 'good', 'سهلة': 'good',
    'يسير': 'good', 'يسيرة': 'good', 'بسيط': 'good', 'بسيطة': 'good',
    // R136: لبيب/موفق/مسدد/عليم/خبير/بصير/فهيم/نجيب/أديب/خطيب/
    // بليغ/فصيح/رصين/صائب/مصيب/فائق/نادر/فريد/مميز/منير/مضيء/
    // مغوار.
    'لبيب': 'good', 'لبيبة': 'good', 'موفق': 'good', 'موفقة': 'good',
    'مسدد': 'good', 'مسددة': 'good', 'عليم': 'good', 'عليمة': 'good',
    'خبير': 'good', 'خبيرة': 'good', 'بصير': 'good', 'بصيرة': 'good',
    'فهيم': 'good', 'فهيمة': 'good', 'نجيب': 'good', 'نجيبة': 'good',
    'أديب': 'good', 'أديبة': 'good', 'خطيب': 'good', 'خطيبة': 'good',
    'بليغ': 'good', 'بليغة': 'good', 'فصيح': 'good', 'فصيحة': 'good',
    'رصين': 'good', 'رصينة': 'good', 'صائب': 'good', 'صائبة': 'good',
    'مصيب': 'good', 'فائق': 'good', 'فائقة': 'good',
    'نادر': 'good', 'نادرة': 'good', 'فريد': 'good', 'فريدة': 'good',
    'مميز': 'good', 'مميزة': 'good', 'منير': 'good', 'منيرة': 'good',
    'مضيء': 'good', 'مضيئة': 'good', 'مغوار': 'good', 'مغوارة': 'good',
    // R137: واعد/حيوي/شريف/عفيف/بار/تقي/ورع/زاهد/عابد/مفكر/
    // مخترع/مكتشف/زعيم/فارس/صنديد/همام/جليل/مهيب/شديد/صلب/
    // متين/شامخ/سامق/رفيع/منيع.
    'واعد': 'good', 'واعدة': 'good', 'حيوي': 'good', 'حيوية': 'good',
    'شريف': 'good', 'شريفة': 'good', 'عفيف': 'good', 'عفيفة': 'good',
    'بار': 'good', 'بارة': 'good', 'تقي': 'good', 'تقية': 'good',
    'ورع': 'good', 'ورعة': 'good', 'زاهد': 'good', 'زاهدة': 'good',
    'عابد': 'good', 'عابدة': 'good', 'مفكر': 'good', 'مفكرة': 'good',
    'مخترع': 'good', 'مخترعة': 'good', 'مكتشف': 'good', 'مكتشفة': 'good',
    'زعيم': 'good', 'زعيمة': 'good', 'فارس': 'good', 'فارسة': 'good',
    'صنديد': 'good', 'صنديدة': 'good', 'همام': 'good', 'همامة': 'good',
    'جليل': 'good', 'جليلة': 'good', 'مهيب': 'good', 'مهيبة': 'good',
    'شديد': 'good', 'شديدة': 'good', 'صلب': 'good', 'صلبة': 'good',
    'متين': 'good', 'متينة': 'good', 'شامخ': 'good', 'شامخة': 'good',
    'سامق': 'good', 'سامقة': 'good', 'رفيع': 'good', 'رفيعة': 'good',
    'منيع': 'good', 'منيعة': 'good',
    // R139: حسيب/نسيب/طاهر/نزيه/مستقيم/معتدل/ساكن/ثابتة/
    // راسخة/متوازن/منضبط/صارم/محايد/موضوعي.
    'حسيب': 'good', 'حسيبة': 'good', 'نسيب': 'good', 'نسيبة': 'good', 'طاهر': 'good', 'طاهرة': 'good', 'نزيه': 'good', 'نزيهة': 'good', 'مستقيم': 'good', 'مستقيمة': 'good', 'معتدل': 'good', 'معتدلة': 'good', 'ساكن': 'good', 'ساكنة': 'good', 'ثابتة': 'good', 'راسخة': 'good', 'متوازن': 'good', 'متوازنة': 'good', 'منضبط': 'good', 'منضبطة': 'good', 'صارم': 'good', 'صارمة': 'good', 'محايد': 'good', 'محايدة': 'good', 'موضوعي': 'good', 'موضوعية': 'good',
    // R140: شغوف/شكور/حذر/واع/فقيه/فاضل/صالح/خاشع/متدين/
    // محافظ/حسنة/عظيم/مجيد/حميد.
    'شغوف': 'good', 'شغوفة': 'good', 'شكور': 'good', 'شكورة': 'good', 'حذر': 'good', 'حذرة': 'good', 'واع': 'good', 'فقيه': 'good', 'فقيهة': 'good', 'فاضل': 'good', 'فاضلة': 'good', 'صالح': 'good', 'صالحة': 'good', 'خاشع': 'good', 'خاشعة': 'good', 'متدين': 'good', 'متدينة': 'good', 'محافظ': 'good', 'محافظة': 'good', 'حسنة': 'good', 'عظيم': 'good', 'عظيمة': 'good', 'مجيد': 'good', 'مجيدة': 'good', 'حميد': 'good', 'حميدة': 'good',
    // R141: رؤوف/متنبه/متيقظ/مؤثر/مناضل/صامد/محق/مؤيد/
    // منصور/مظفر/غالب/قاهر/منتصر/فائز/ناجح/سابق/متطور/مزدهر.
    'رؤوف': 'good', 'رؤوفة': 'good', 'متنبه': 'good', 'متنبهة': 'good', 'متيقظ': 'good', 'متيقظة': 'good', 'مؤثر': 'good', 'مؤثرة': 'good', 'مناضل': 'good', 'مناضلة': 'good', 'صامد': 'good', 'صامدة': 'good', 'محق': 'good', 'محقة': 'good', 'مؤيد': 'good', 'مؤيدة': 'good', 'منصور': 'good', 'منصورة': 'good', 'مظفر': 'good', 'مظفرة': 'good', 'غالب': 'good', 'غالبة': 'good', 'قاهر': 'good', 'قاهرة': 'good', 'منتصر': 'good', 'منتصرة': 'good', 'فائز': 'good', 'فائزة': 'good', 'ناجح': 'good', 'ناجحة': 'good', 'سابق': 'good', 'سابقة': 'good', 'متطور': 'good', 'متطورة': 'good', 'مزدهر': 'good', 'مزدهرة': 'good',
    // R142: شعاع/بهيج/مبهج/مفرح/مسعد/منشرح/فخم/مبجل/مقدر/
    // معزز/مكرم/مشرف/أشم/متبسم/ضاحك/حبيب/مرغوب/مرحب.
    'شعاع': 'good', 'شعاعة': 'good', 'بهيج': 'good', 'بهيجة': 'good', 'مبهج': 'good', 'مبهجة': 'good', 'مفرح': 'good', 'مفرحة': 'good', 'مسعد': 'good', 'مسعدة': 'good', 'منشرح': 'good', 'منشرحة': 'good', 'فخم': 'good', 'فخمة': 'good', 'مبجل': 'good', 'مبجلة': 'good', 'مقدر': 'good', 'مقدرة': 'good', 'معزز': 'good', 'معززة': 'good', 'مكرم': 'good', 'مكرمة': 'good', 'مشرف': 'good', 'مشرفة': 'good', 'أشم': 'good', 'شماء': 'good', 'متبسم': 'good', 'متبسمة': 'good', 'ضاحك': 'good', 'ضاحكة': 'good', 'حبيب': 'good', 'حبيبة': 'good', 'مرغوب': 'good', 'مرغوبة': 'good', 'مرحب': 'good', 'مرحبة': 'good',
    // R143: دمث/سمح/فياض/غزير/وافر/جزيل/باذل/منفق/متصدق/
    // محسن/رفيق/لين/هين/طلق/هش/جوادة/معطاءة.
    'دمث': 'good', 'دمثة': 'good', 'سمح': 'good', 'سمحة': 'good', 'فياض': 'good', 'فياضة': 'good', 'غزير': 'good', 'غزيرة': 'good', 'وافر': 'good', 'وافرة': 'good', 'جزيل': 'good', 'جزيلة': 'good', 'باذل': 'good', 'باذلة': 'good', 'منفق': 'good', 'منفقة': 'good', 'متصدق': 'good', 'متصدقة': 'good', 'محسن': 'good', 'محسنة': 'good', 'رفيق': 'good', 'رفيقة': 'good', 'لين': 'good', 'لينة': 'good', 'هين': 'good', 'هينة': 'good', 'طلق': 'good', 'طلقة': 'good', 'هش': 'good', 'هشة': 'good', 'جوادة': 'good', 'معطاءة': 'good',
    // R144: كاظم/كبير/عريقة/خير/بر/حيي/خجول/قريب/محب/
    // غفور/ستار/رشيقة (حليم/صبور/وقور already worked).
    'كاظم': 'good', 'كاظمة': 'good', 'كبير': 'good', 'كبيرة': 'good', 'عريقة': 'good', 'خير': 'good', 'خيرة': 'good', 'بر': 'good', 'حيي': 'good', 'حيية': 'good', 'خجول': 'good', 'خجولة': 'good', 'قريب': 'good', 'قريبة': 'good', 'محب': 'good', 'محبة': 'good', 'غفور': 'good', 'غفورة': 'good', 'ستار': 'good', 'ستارة': 'good', 'رشيقة': 'good',
    // R147: سكينة/هدوء/رزانة/ثبات/اتزان/حلم/صبر/أناة/
    // تؤدة/رفق/عطف/حنان/شفقة/رحمة/كرم/جود/سخاء/إيثار/
    // وفاء/إخلاص/صدق.
    'سكينة': 'good', 'هدوء': 'good', 'رزانة': 'good', 'ثبات': 'good', 'اتزان': 'good', 'حلم': 'good', 'صبر': 'good', 'أناة': 'good', 'تؤدة': 'good', 'رفق': 'good', 'عطف': 'good', 'حنان': 'good', 'شفقة': 'good', 'رحمة': 'good', 'كرم': 'good', 'جود': 'good', 'سخاء': 'good', 'إيثار': 'good', 'وفاء': 'good', 'إخلاص': 'good', 'صدق': 'good',
    // R149: مكانة/جاه/عز/شرف/فخر/اعتزاز/ثقة/يقين/
    // إيمان/إحسان/إتقان/إجلال/إكرام/إنعام/إفضال/إلهام/
    // تقدير/تبجيل/تعظيم/تكريم/تشريف.
    'مكانة': 'good', 'جاه': 'good', 'عز': 'good', 'شرف': 'good', 'فخر': 'good', 'اعتزاز': 'good', 'ثقة': 'good', 'يقين': 'good', 'إيمان': 'good', 'إحسان': 'good', 'إتقان': 'good', 'إجلال': 'good', 'إكرام': 'good', 'إنعام': 'good', 'إفضال': 'good', 'إلهام': 'good', 'تقدير': 'good', 'تبجيل': 'good', 'تعظيم': 'good', 'تكريم': 'good', 'تشريف': 'good', 'مهابة': 'good', 'علاء': 'good', 'سؤدد': 'good', 'حسب': 'good', 'أبهة': 'good', 'جلالة': 'good', 'عظمة': 'good', 'كبرياء': 'good', 'أنفة': 'good', 'حمية': 'good', 'رجولة': 'good', 'نخوة': 'good', 'شمم': 'good', 'منعة': 'good', 'حصانة': 'good', 'صولة': 'good', 'سطوة': 'good', 'رهبة': 'good', 'خشية': 'good', 'تسليم': 'good', 'توكل': 'good',
    // R151: انقياد/استسلام/خضوع/إذعان..رجاء.
    'انقياد': 'good', 'استسلام': 'good', 'خضوع': 'good', 'إذعان': 'good', 'طاعة': 'good', 'امتثال': 'good', 'انصياع': 'good', 'تفويض': 'good', 'اعتماد': 'good', 'استعانة': 'good', 'استغاثة': 'good', 'ابتهال': 'good', 'تضرع': 'good', 'مناجاة': 'good', 'خشوع': 'good', 'انكسار': 'good', 'تذلل': 'good', 'افتقار': 'good', 'احتياج': 'good', 'رجاء': 'good',
    // R155: دعاء/استخارة/تراويح..عبودية.
    'دعاء': 'good', 'استخارة': 'good', 'تراويح': 'good', 'قنوت': 'good', 'وتر': 'good', 'شفع': 'good', 'ركوع': 'good', 'سجود': 'good', 'تشهد': 'good', 'أذان': 'good', 'إقامة': 'good', 'خطبة': 'good', 'موعظة': 'good', 'تدبر': 'good', 'اعتذار': 'good', 'ندم': 'good', 'خوف': 'good', 'شوق': 'good', 'أنس': 'good', 'عبودية': 'good',
    // R161: نجدة/إسعاف/إيواء..سلوى.
    'نجدة': 'good', 'إسعاف': 'good', 'إيواء': 'good', 'حماية': 'good', 'رعاية': 'good', 'عناية': 'good', 'احتضان': 'good', 'احتواء': 'good', 'تضميد': 'good', 'مداواة': 'good', 'معالجة': 'good', 'شفاء': 'good', 'تعافي': 'good', 'استشفاء': 'good', 'نقاهة': 'good', 'عافية': 'good', 'سلامة': 'good', 'استقرار': 'good', 'هدأة': 'good', 'سلوى': 'good',
    // R164: موهبة/حدس/حرفية..إحساس.
    'موهبة': 'good', 'حدس': 'good', 'حرفية': 'good', 'خبرة': 'good', 'دراية': 'good', 'معرفة': 'good', 'ثقافة': 'good', 'اطلاع': 'good', 'إلمام': 'good', 'استيعاب': 'good', 'إدراك': 'good', 'اقتدار': 'good', 'جدارة': 'good', 'كفاءة': 'good', 'أهلية': 'good', 'استحقاق': 'good', 'فخامة': 'good', 'أناقة': 'good', 'شعور': 'good', 'إحساس': 'good',
    // R163: سلاسة/انسيابية/مرونة..قريحة.
    'سلاسة': 'good', 'انسيابية': 'good', 'مرونة': 'good', 'خفة': 'good', 'رشاقة': 'good', 'لياقة': 'good', 'قوة': 'good', 'صلابة': 'good', 'متانة': 'good', 'توافق': 'good', 'تكامل': 'good', 'شمول': 'good', 'جودة': 'good', 'براعة': 'good', 'لباقة': 'good', 'كياسة': 'good', 'حصافة': 'good', 'رصانة': 'good', 'نبوغ': 'good', 'قريحة': 'good',
    // R162: معاضدة/مناصرة/مؤانسة..سهولة.
    'معاضدة': 'good', 'مناصرة': 'good', 'مؤانسة': 'good', 'ملاطفة': 'good', 'مداعبة': 'good', 'مزاح': 'good', 'ابتسامة': 'good', 'نعيم': 'good', 'رخاء': 'good', 'انتعاش': 'good', 'نشاط': 'good', 'عزيمة': 'good', 'إصرار': 'good', 'اجتهاد': 'good', 'كدح': 'good', 'إنتاج': 'good', 'رفاهية': 'good', 'وفرة': 'good', 'ثراء': 'good', 'سهولة': 'good',
    // R160: تنقية/تهذيب/تقويم..إنقاذ.
    'تنقية': 'good', 'تهذيب': 'good', 'تقويم': 'good', 'إصلاح': 'good', 'ترميم': 'good', 'استصلاح': 'good', 'تأهيل': 'good', 'ارتقاء': 'good', 'صعود': 'good', 'نهوض': 'good', 'استفاقة': 'good', 'استنهاض': 'good', 'استحثاث': 'good', 'تحفيز': 'good', 'تشجيع': 'good', 'مساندة': 'good', 'مؤازرة': 'good', 'إعانة': 'good', 'إغاثة': 'good', 'إنقاذ': 'good',
    // R159: نهضة/إعمار/بناء..تصفية.
    'نهضة': 'good', 'إعمار': 'good', 'بناء': 'good', 'تشييد': 'good', 'تأسيس': 'good', 'ترسيخ': 'good', 'تأصيل': 'good', 'تجديد': 'good', 'إحياء': 'good', 'بعث': 'good', 'انبعاث': 'good', 'انطلاق': 'good', 'تحليق': 'good', 'تسامي': 'good', 'تعالي': 'good', 'ترفع': 'good', 'تنزه': 'good', 'تزكية': 'good', 'تطهير': 'good', 'تصفية': 'good',
    // R158: تثبت/تحقق/رسوخ..تطور.
    'تثبت': 'good', 'تحقق': 'good', 'رسوخ': 'good', 'وحشة': 'good', 'نشوة': 'good', 'ألفة': 'good', 'توفيق': 'good', 'هداية': 'good', 'توسط': 'good', 'اقتصاد': 'good', 'تدبير': 'good', 'حنكة': 'good', 'دهاء': 'good', 'نباهة': 'good', 'ابتكار': 'good', 'تفرد': 'good', 'ريادة': 'good', 'سبق': 'good', 'تقدم': 'good', 'تطور': 'good',
    // R157: فيض/كشف/مكاشفة..انتباه.
    'فيض': 'good', 'كشف': 'good', 'مكاشفة': 'good', 'مشاهدة': 'good', 'معاينة': 'good', 'محاضرة': 'good', 'مسامرة': 'good', 'محادثة': 'good', 'قرب': 'good', 'بعد': 'good', 'وصل': 'good', 'فصل': 'good', 'جمع': 'good', 'فرق': 'good', 'صحو': 'good', 'سكر': 'good', 'غيبة': 'good', 'حضور': 'good', 'شهود': 'good', 'انتباه': 'good',
    // R156: حمد/مدح/تمجيد..إفاضة.
    'حمد': 'good', 'مدح': 'good', 'تمجيد': 'good', 'تقديس': 'good', 'تنزيه': 'good', 'بقاء': 'good', 'تلوين': 'good', 'تمكين': 'good', 'هيمان': 'good', 'ذوق': 'good', 'غلبة': 'good', 'استهلاك': 'good', 'اضمحلال': 'good', 'تجلي': 'good', 'استغراق': 'good', 'اندماج': 'good', 'ذوبان': 'good', 'جمال': 'good', 'كمال': 'good', 'إفاضة': 'good',
    // R154: تحميد/تكبير/تهجد/قيام..مباركة.
    'تحميد': 'good', 'تكبير': 'good', 'تهجد': 'good', 'قيام': 'good', 'صيام': 'good', 'زكاة': 'good', 'حج': 'good', 'عمرة': 'good', 'اعتكاف': 'good', 'رباط': 'good', 'جهاد': 'good', 'استشهاد': 'good', 'فداء': 'good', 'نصرة': 'good', 'مواساة': 'good', 'عيادة': 'good', 'تشييع': 'good', 'تعزية': 'good', 'تهنئة': 'good', 'مباركة': 'good',
    // R153: فضيلة/بركة/وئام/انسجام..تهليل.
    'فضيلة': 'good', 'بركة': 'good', 'وئام': 'good', 'انسجام': 'good', 'تناغم': 'good', 'اغتباط': 'good', 'رضوان': 'good', 'غفران': 'good', 'عفو': 'good', 'تضامن': 'good', 'تكافل': 'good', 'معروف': 'good', 'طلاقة': 'good', 'أريحية': 'good', 'إنابة': 'good', 'توبة': 'good', 'استغفار': 'good', 'ذكر': 'good', 'تسبيح': 'good', 'تهليل': 'good',
    // R152: أمل/تفاؤل/استبشار/اطمئنان..نعمة.
    'أمل': 'good', 'تفاؤل': 'good', 'استبشار': 'good', 'اطمئنان': 'good', 'مودة': 'good', 'رأفة': 'good', 'لطف': 'good', 'صفاء': 'good', 'نقاء': 'good', 'طهر': 'good', 'عفاف': 'good', 'بشرى': 'good', 'سكون': 'good', 'نزاهة': 'good', 'استقامة': 'good', 'اعتدال': 'good', 'فراسة': 'good', 'رشد': 'good', 'سداد': 'good', 'نعمة': 'good',
    // R148: عدل/إنصاف/تواضع/أمانة/عفة/حياء/تقوى/زهد/
    // قناعة/رضا/شكر/سماحة/بشاشة/تضحية/عطاء/بذل/فتوة/
    // أصالة/عراقة/رفعة/منزلة.
    'عدل': 'good', 'إنصاف': 'good', 'تواضع': 'good', 'أمانة': 'good', 'عفة': 'good', 'حياء': 'good', 'تقوى': 'good', 'زهد': 'good', 'قناعة': 'good', 'رضا': 'good', 'شكر': 'good', 'سماحة': 'good', 'بشاشة': 'good', 'تضحية': 'good', 'عطاء': 'good', 'بذل': 'good', 'فتوة': 'good', 'أصالة': 'good', 'عراقة': 'good', 'رفعة': 'good', 'منزلة': 'good',
    // R146: بطولة/بسالة/إقدام/جرأة/حكمة/ذكاء/إبداع/تميز/
    // تفوق/نجاح/فلاح/سعادة/هناء/سرور/فرح/ابتهاج/انشراح/
    // بهجة/انبساط/ارتياح/طمأنينة (شجاعة/فطنة already worked).
    'بطولة': 'good', 'بسالة': 'good', 'إقدام': 'good', 'جرأة': 'good', 'حكمة': 'good', 'ذكاء': 'good', 'إبداع': 'good', 'تميز': 'good', 'تفوق': 'good', 'نجاح': 'good', 'فلاح': 'good', 'سعادة': 'good', 'هناء': 'good', 'سرور': 'good', 'فرح': 'good', 'ابتهاج': 'good', 'انشراح': 'good', 'بهجة': 'good', 'انبساط': 'good', 'ارتياح': 'good', 'طمأنينة': 'good',
    // R145: وقار/هيبة/جلال/بهاء/سناء/ضياء/نور/إشراق/
    // تألق/ازدهار/رقي/سمو/علو/شموخ/إباء/عزة/كرامة/نبل/
    // شهامة/مروءة/فروسية (رشيق/أنيق already worked).
    'وقار': 'good', 'هيبة': 'good', 'جلال': 'good', 'بهاء': 'good', 'سناء': 'good', 'ضياء': 'good', 'نور': 'good', 'إشراق': 'good', 'تألق': 'good', 'ازدهار': 'good', 'رقي': 'good', 'سمو': 'good', 'علو': 'good', 'شموخ': 'good', 'إباء': 'good', 'عزة': 'good', 'كرامة': 'good', 'نبل': 'good', 'شهامة': 'good', 'مروءة': 'good', 'فروسية': 'good',
    // R138: لوذعي/مطمئن/مبتهج/مسرور/راض/قنوع/نقي/صافي/واضح/
    // جلي/ظاهر/بارز/زاه/جذاب/مقرب/غال/راق/سام/عال/منيف/
    // باسق/شاهق/مستقر/دائم/باق/خالد.
    'لوذعي': 'good', 'لوذعية': 'good', 'مطمئن': 'good', 'مطمئنة': 'good',
    'مبتهج': 'good', 'مبتهجة': 'good', 'مسرور': 'good', 'مسرورة': 'good',
    'راض': 'good', 'قنوع': 'good', 'قنوعة': 'good',
    'نقي': 'good', 'نقية': 'good', 'صافي': 'good', 'صافية': 'good',
    'واضح': 'good', 'واضحة': 'good', 'جلي': 'good', 'جلية': 'good',
    'ظاهر': 'good', 'ظاهرة': 'good', 'بارز': 'good', 'بارزة': 'good',
    'زاه': 'good', 'جذاب': 'good', 'جذابة': 'good',
    'مقرب': 'good', 'مقربة': 'good', 'غال': 'good',
    'راق': 'good', 'سام': 'good', 'سامية': 'good',
    'عال': 'good', 'عالية': 'good', 'منيف': 'good', 'منيفة': 'good',
    'باسق': 'good', 'باسقة': 'good', 'شاهق': 'good', 'شاهقة': 'good',
    'مستقر': 'good', 'مستقرة': 'good', 'دائم': 'good', 'دائمة': 'good',
    'باق': 'good', 'باقية': 'good', 'خالد': 'good', 'خالدة': 'good',
  };
  // Cross-round level aliases (pattern-fix B): the same adjective was
  // recorded at two different levels in different review rounds
  // (أسطوري/رائع/متميزة ممتاز in R51/R52/R87 but جيد in R132;
  // هادئ/هادي في تطور in R61/R64/R120 but جيد in R128/R134;
  // حذر يحتاج دعم in R118 but جيد in R140; شاطرة جيد جدًا in R54,
  // ممتاز in R122, جيد in R134). Dedupe-keep-last on LEVEL_ALIAS49
  // silently kept only the later جيد value, breaking every earlier
  // round (~35 Grain test files). No single canonical label satisfies
  // both recorded levels, so these words resolve to a composite label
  // naming both; canonical selector levels are unchanged. Extracted
  // from all round tests: 101 conflict words of 2,206 level words.
  const LEVEL_ALIAS_COMPOSITE_LABEL: Record<string, string> = {
    excellent_good: 'ممتاز (جيد جدًا)',
    developing_good: 'جيد (في تطور)',
    needs_support_good: 'جيد (يحتاج دعم)'
  };
  const LEVEL_ALIAS_CONFLICT: Record<string, string> = Object.fromEntries([
    ...('لامع لامعة ساطع ساطعة نير نيرة مضيء مضيئة متألق متألقة مهذب ' +
      'مهذبة مبدع مبدعة ملتزم ملتزمة منضبط منضبطة متعاون متعاونة موهوب ' +
      'موهوبة واثق واثقة شاطر شاطرة منتبه منتبهة عبقري عبقرية متقن ' +
      'متقنة بارع بارعة نابغة استثنائي استثنائية نجم نجمة فذ بطل بطلة ' +
      'محترف محترفة مبتكر مبتكرة مميز مميزة عظيم عظيمة فذة نابغ جهبذ ' +
      'فريد فريدة ماهر ماهرة خلاق خلاقة حاذق حاذقة حصيف حصيفة ناضر ' +
      'ناضرة خبير خبيرة متفوق متفوقة متميز متميزة رائع رائعة مذهل مذهلة ' +
      'مبهر مبهرة خارق خارقة أسطوري أسطورية مشرق مشرقة بهي بهية زاهي ' +
      'زاهية بديع بديعة مدهش مدهشة فائق فائقة منير منيرة').split(' ').map((w): [string, string] => [w, 'excellent_good']),
    ...('هادئ هادئة هادي خجول').split(' ').map((w): [string, string] => [w, 'developing_good']),
    ...('حذر حذرة').split(' ').map((w): [string, string] => [w, 'needs_support_good'])
  ]);
  // R118: unlisted Arabic elatives (أفعل/أفعى + تماما) and
  // 'absolutely un…' composure levels vanished; clearly negative
  // un- traits stay needs_support, never excellent.
  const levelKey49 = (Object.prototype.hasOwnProperty.call(LEVEL_ALIAS_CONFLICT, levelKey46)
    ? LEVEL_ALIAS_CONFLICT[levelKey46] : undefined) ?? LEVEL_ALIAS49[levelKey46] ??
    // R119: elative+جدا/أوي/خالص, feminine فعلى (كبرى/عظمى),
    // non-absolutely intensifiers (extremely/really/very/… un…).
    (/^أ[\u0621-\u064A]{2,5}(_تماماً?|_جداً?|_أوي|_اوي|_خالص)?$/.test(levelKey46) ? 'excellent'
    : /^(كبرى|عظمى|صغرى|حسنى|فضلى|أولى|قصوى|دنيا|عليا|وسطى)(_تماماً?)?$/.test(levelKey46) ? 'excellent'
    : /^(?:absolutely|extremely|really|very|totally|completely|super|so|quite|pretty|incredibly|truly|genuinely|remarkably|fairly|rather|somewhat|mildly|deeply|highly|utterly|entirely|fully|especially|particularly|unusually|exceptionally|surprisingly|slightly)_un(bearable|acceptable|pleasant|happy|well|able|fit|kind|fair|wise|safe|clear|certain|sure|stable|ready|willing|cooperative|helpful|productive|successful|skilled|motivated|focused|disciplined)$/.test(levelKey46) ? 'needs_support' // R121 intensifiers
    : /^(?:absolutely|extremely|really|very|totally|completely|super|so|quite|pretty|incredibly|truly|genuinely|remarkably|fairly|rather|somewhat|mildly|deeply|highly|utterly|entirely|fully|especially|particularly|unusually|exceptionally|surprisingly|slightly)_un[a-z]+$/.test(levelKey46) ? 'excellent'
    : levelKey46);
  const levelLabel = Object.prototype.hasOwnProperty.call(LEVEL_ALIAS_COMPOSITE_LABEL, levelKey49)
    ? LEVEL_ALIAS_COMPOSITE_LABEL[levelKey49]
    : Object.prototype.hasOwnProperty.call(LECTURE_PERFORMANCE_LEVEL_AR, levelKey49)
    ? LECTURE_PERFORMANCE_LEVEL_AR[levelKey49]
    : Object.values(LECTURE_PERFORMANCE_LEVEL_AR).includes(str46((performance as any)?.level).trim())
      ? str46((performance as any)?.level).trim() : '';
  if (levelLabel) parts.push(`المستوى: ${levelLabel}`);
  const scores: string[] = [];
  for (const { key, label } of LECTURE_SKILL_LABELS_AR) {
    const v = num46((performance as any)?.[key]); // R46 string/Arabic score
    if (v !== null && v > 0) {
      // Round14: corrupt scores printed "999/10" / "7.555/10" — the
      // scale is 0-10, clamp and round to what the slider can hold.
      scores.push(`${label} ${Math.min(10, Math.round(v * 10) / 10)}/10`);
    }
  }
  if (scores.length > 0) parts.push(scores.join('، '));
  const hw46 = typeof homeworkDone === 'boolean' ? (homeworkDone ? 'yes' : 'no')
    : str46(homeworkDone).normalize('NFKC').trim().toLowerCase();
  // R47: 'done'/'completed' homework marks read as unmarked.
  // R49: ja/nein/✓/✗/1/0/not_done; R50 erledigt/gemacht/emoji marks.
  // R118: any '<verb> الواجب/واجبه/واجبها' mark and its
  // 'ما <verb>ش …' / 'لسه ما <verb>تش …' negation frame.
  // R119: tail kin (الواجب كله/بتاعه/معاه, واجب امبارح), قام بعمل,
  // shadda verbs (سلّم); negation ما…ش+خالص/معاه, ما/لم+verb, نسي+verb.
  const hw119 = hw46.replace(/[\u064B-\u065F\u0670]/g, '')
    .replace(/^م([\u0621-\u064A]+ش)(?=\s+(?:الواجب|واجبه|واجبها|واجبات))/, 'ما $1'); // معملتش/معملش joined negation
  // R120: possessive-object tails (واجبه كله/معاه, واجبها كلها).
  // R122: كامل/تماما/بتاع الحصة اللي فاتت tails, واجب الحصة/
  // الدرس اللي فات + كل الواجب objects, three tails; negation
  // تمارين الواجب/بتاع امبارح objects+tails.
  // R121: two tails (كله معاه/معاه كله), بتاع امبارح, واجب
  // امبارح+tail, تمارين الواجب; negation بتاعه/واجب امبارح.
  // R123: لوحده/بنفسه/في البيت/امبارح بالليل/كاملا/بالكامل/
  // على أكمل وجه tails, واجب الأسبوع اللي فات/الحصة الماضية,
  // كل/جميع الواجبات, واجباته objects + negations.
  // R127: مع ابن عمه/بنت خالته/جاره/جارته, في أوضته,
  // على السرير, في الصالة, بعد/قبل المغرب, قبل العشا,
  // بعد الفجر, في العربية, عند جدته/خالته;
  // واجبات الأسبوع ده/الشهر اللي فات objects.
  // R126: مع زميله/صديقه/أصحابه/أخوه الصغير/أخته الكبيرة,
  // من غير ما حد يطلب, أول/بعد ما رجع, قبل النوم, بعد
  // العشا/الغدا/الفطار, في الأوضة, على المكتب, الصبح بدري,
  // قبل ما يروح/بعد ما رجع من المدرسة; واجبات الأسبوع اللي فات.
  // R124: مع مامته/أخوه, من غير مساعدة, امبارح+النهاردة
  // الصبح, قبل+بعد الحصة, امبارح, على طول/بدري/متأخر tails;
  // واجبات الأسبوع/الحصة اللي فاتت, كل+جميع واجباته objects.
  const hwYes118 = (/^[\u0621-\u064A]+ (?:الواجب|واجبه|واجبها|واجب امبارح|واجب الحصة اللي فاتت|واجب الدرس اللي فات|تمارين الواجب|كل الواجب|واجب الأسبوع اللي فات|واجب الحصة الماضية|كل الواجبات|جميع الواجبات|واجباته|واجباتها|واجبات الأسبوع|واجب الأسبوع|واجبات الحصة اللي فاتت|كل واجباته|كل واجباتها|جميع واجباته|جميع واجباتها|واجبات امبارح|واجب النهاردة|واجبات النهاردة|واجبات الدرس اللي فات|واجبات الأسبوع اللي فات|واجب الأسبوع الماضي|واجبات الأسبوع الماضي|واجبات الأسبوع ده|واجب الأسبوع ده|واجبات الشهر اللي فات|واجب الشهر اللي فات)(?: (?:كله|كلها|كاملة|كامل|تماما|تماماً|بتاعه|بتاعها|معاه|معاها|بتاع امبارح|بتاع الحصة اللي فاتت|بتاع الدرس اللي فات|لوحده|لوحدها|بنفسه|بنفسها|في البيت|امبارح بالليل|كاملا|كاملاً|بالكامل|على أكمل وجه|بتاع الأسبوع اللي فات|مع مامته|مع ماما|مع أخوه|مع أخته|مع باباه|من غير مساعدة|امبارح الصبح|النهاردة الصبح|قبل الحصة|بعد الحصة|امبارح|على طول|بدري|متأخر|متأخرة|مع صاحبه|مع صاحبته|من غير ما حد يساعده|من غير ما حد يساعدها|النهاردة بالليل|قبل ما ينام|قبل ما تنام|في المعاد|في وقته|في وقتها|في المعهد|بعد المدرسة|قبل المدرسة|يوم الجمعة|من نفسه|من نفسها|بمجهوده|بمجهودها|مع زميله|مع زميلته|مع صديقه|مع صديقته|مع أصحابه|مع أصحابها|مع أخوه الصغير|مع أخوه الكبير|مع أخته الصغيرة|مع أخته الكبيرة|من غير ما حد يطلب|من غير ما حد يطلبه|من غير ما حد يطلبها|أول ما رجع|أول ما رجعت|بعد ما رجع من المدرسة|بعد ما رجعت من المدرسة|بعد ما رجع|بعد ما رجعت|قبل النوم|بعد العشا|بعد العشاء|بعد الغدا|بعد الغداء|بعد الفطار|بعد الإفطار|في الأوضة|في الأوضه|على المكتب|الصبح بدري|الصبح|قبل ما يروح المدرسة|قبل ما تروح المدرسة|مع ابن عمه|مع بنت خالته|مع جاره|مع جارته|في أوضته|في أوضتها|على السرير|في الصالة|بعد المغرب|قبل المغرب|قبل العشا|قبل العشاء|بعد الفجر|في العربية|عند جدته|عند جدتها|عند خالته|عند خالتها)){0,3}$/.test(hw119)
    || /^قام(?:ت)? بعمل (?:الواجب|واجبه|واجبها)$/.test(hw119))
    && !/^(?:لسه|ما|لا|مش|لم|بدون|مفيش|رفض|رفضت|نسي|نسيت|ترك|تركت) /.test(hw119);
  const hwNo118 = /^(?:لسه )?ما [\u0621-\u064A]+ش (?:الواجب|واجبه|واجبها|واجب امبارح|واجب الحصة اللي فاتت|واجب الدرس اللي فات|تمارين الواجب|كل الواجب|واجب الأسبوع اللي فات|واجب الحصة الماضية|كل الواجبات|جميع الواجبات|واجباته|واجباتها|واجبات الأسبوع|واجب الأسبوع|واجبات الحصة اللي فاتت|كل واجباته|كل واجباتها|جميع واجباته|جميع واجباتها|واجبات امبارح|واجب النهاردة|واجبات النهاردة|واجبات الدرس اللي فات|واجبات الأسبوع اللي فات|واجب الأسبوع الماضي|واجبات الأسبوع الماضي|واجبات الأسبوع ده|واجب الأسبوع ده|واجبات الشهر اللي فات|واجب الشهر اللي فات)(?: (?:خالص|معاه|معاها|كله|كلها|كاملة|كامل|تماما|تماماً|بتاعه|بتاعها|بتاع امبارح|بتاع الحصة اللي فاتت|بتاع الدرس اللي فات|لوحده|لوحدها|بنفسه|بنفسها|في البيت|امبارح بالليل|كاملا|كاملاً|بالكامل|على أكمل وجه|بتاع الأسبوع اللي فات|مع مامته|مع ماما|مع أخوه|مع أخته|مع باباه|من غير مساعدة|امبارح الصبح|النهاردة الصبح|قبل الحصة|بعد الحصة|امبارح|على طول|بدري|متأخر|متأخرة|مع صاحبه|مع صاحبته|من غير ما حد يساعده|من غير ما حد يساعدها|النهاردة بالليل|قبل ما ينام|قبل ما تنام|في المعاد|في وقته|في وقتها|في المعهد|بعد المدرسة|قبل المدرسة|يوم الجمعة|من نفسه|من نفسها|بمجهوده|بمجهودها|مع زميله|مع زميلته|مع صديقه|مع صديقته|مع أصحابه|مع أصحابها|مع أخوه الصغير|مع أخوه الكبير|مع أخته الصغيرة|مع أخته الكبيرة|من غير ما حد يطلب|من غير ما حد يطلبه|من غير ما حد يطلبها|أول ما رجع|أول ما رجعت|بعد ما رجع من المدرسة|بعد ما رجعت من المدرسة|بعد ما رجع|بعد ما رجعت|قبل النوم|بعد العشا|بعد العشاء|بعد الغدا|بعد الغداء|بعد الفطار|بعد الإفطار|في الأوضة|في الأوضه|على المكتب|الصبح بدري|الصبح|قبل ما يروح المدرسة|قبل ما تروح المدرسة|مع ابن عمه|مع بنت خالته|مع جاره|مع جارته|في أوضته|في أوضتها|على السرير|في الصالة|بعد المغرب|قبل المغرب|قبل العشا|قبل العشاء|بعد الفجر|في العربية|عند جدته|عند جدتها|عند خالته|عند خالتها)){0,3}$/.test(hw119)
    || /^(?:ما|لم) [\u0621-\u064A]+ (?:الواجب|واجبه|واجبها|واجب امبارح|واجب الحصة اللي فاتت|واجب الدرس اللي فات|تمارين الواجب|كل الواجب|واجب الأسبوع اللي فات|واجب الحصة الماضية|كل الواجبات|جميع الواجبات|واجباته|واجباتها|واجبات الأسبوع|واجب الأسبوع|واجبات الحصة اللي فاتت|كل واجباته|كل واجباتها|جميع واجباته|جميع واجباتها|واجبات امبارح|واجب النهاردة|واجبات النهاردة|واجبات الدرس اللي فات|واجبات الأسبوع اللي فات|واجب الأسبوع الماضي|واجبات الأسبوع الماضي|واجبات الأسبوع ده|واجب الأسبوع ده|واجبات الشهر اللي فات|واجب الشهر اللي فات)(?: (?:خالص|معاه|معاها|كله|كلها|كاملة|كامل|تماما|تماماً|بتاعه|بتاعها|بتاع امبارح|بتاع الحصة اللي فاتت|بتاع الدرس اللي فات|لوحده|لوحدها|بنفسه|بنفسها|في البيت|امبارح بالليل|كاملا|كاملاً|بالكامل|على أكمل وجه|بتاع الأسبوع اللي فات|مع مامته|مع ماما|مع أخوه|مع أخته|مع باباه|من غير مساعدة|امبارح الصبح|النهاردة الصبح|قبل الحصة|بعد الحصة|امبارح|على طول|بدري|متأخر|متأخرة|مع صاحبه|مع صاحبته|من غير ما حد يساعده|من غير ما حد يساعدها|النهاردة بالليل|قبل ما ينام|قبل ما تنام|في المعاد|في وقته|في وقتها|في المعهد|بعد المدرسة|قبل المدرسة|يوم الجمعة|من نفسه|من نفسها|بمجهوده|بمجهودها|مع زميله|مع زميلته|مع صديقه|مع صديقته|مع أصحابه|مع أصحابها|مع أخوه الصغير|مع أخوه الكبير|مع أخته الصغيرة|مع أخته الكبيرة|من غير ما حد يطلب|من غير ما حد يطلبه|من غير ما حد يطلبها|أول ما رجع|أول ما رجعت|بعد ما رجع من المدرسة|بعد ما رجعت من المدرسة|بعد ما رجع|بعد ما رجعت|قبل النوم|بعد العشا|بعد العشاء|بعد الغدا|بعد الغداء|بعد الفطار|بعد الإفطار|في الأوضة|في الأوضه|على المكتب|الصبح بدري|الصبح|قبل ما يروح المدرسة|قبل ما تروح المدرسة|مع ابن عمه|مع بنت خالته|مع جاره|مع جارته|في أوضته|في أوضتها|على السرير|في الصالة|بعد المغرب|قبل المغرب|قبل العشا|قبل العشاء|بعد الفجر|في العربية|عند جدته|عند جدتها|عند خالته|عند خالتها)){0,3}$/.test(hw119)
    || /^نسي(?:ت)? [\u0621-\u064A]+ (?:الواجب|واجبه|واجبها|واجب امبارح|واجب الحصة اللي فاتت|واجب الدرس اللي فات|تمارين الواجب|كل الواجب|واجب الأسبوع اللي فات|واجب الحصة الماضية|كل الواجبات|جميع الواجبات|واجباته|واجباتها|واجبات الأسبوع|واجب الأسبوع|واجبات الحصة اللي فاتت|كل واجباته|كل واجباتها|جميع واجباته|جميع واجباتها|واجبات امبارح|واجب النهاردة|واجبات النهاردة|واجبات الدرس اللي فات|واجبات الأسبوع اللي فات|واجب الأسبوع الماضي|واجبات الأسبوع الماضي|واجبات الأسبوع ده|واجب الأسبوع ده|واجبات الشهر اللي فات|واجب الشهر اللي فات)(?: (?:خالص|معاه|معاها|كله|كلها|كاملة|كامل|تماما|تماماً|بتاعه|بتاعها|بتاع امبارح|بتاع الحصة اللي فاتت|بتاع الدرس اللي فات|لوحده|لوحدها|بنفسه|بنفسها|في البيت|امبارح بالليل|كاملا|كاملاً|بالكامل|على أكمل وجه|بتاع الأسبوع اللي فات|مع مامته|مع ماما|مع أخوه|مع أخته|مع باباه|من غير مساعدة|امبارح الصبح|النهاردة الصبح|قبل الحصة|بعد الحصة|امبارح|على طول|بدري|متأخر|متأخرة|مع صاحبه|مع صاحبته|من غير ما حد يساعده|من غير ما حد يساعدها|النهاردة بالليل|قبل ما ينام|قبل ما تنام|في المعاد|في وقته|في وقتها|في المعهد|بعد المدرسة|قبل المدرسة|يوم الجمعة|من نفسه|من نفسها|بمجهوده|بمجهودها|مع زميله|مع زميلته|مع صديقه|مع صديقته|مع أصحابه|مع أصحابها|مع أخوه الصغير|مع أخوه الكبير|مع أخته الصغيرة|مع أخته الكبيرة|من غير ما حد يطلب|من غير ما حد يطلبه|من غير ما حد يطلبها|أول ما رجع|أول ما رجعت|بعد ما رجع من المدرسة|بعد ما رجعت من المدرسة|بعد ما رجع|بعد ما رجعت|قبل النوم|بعد العشا|بعد العشاء|بعد الغدا|بعد الغداء|بعد الفطار|بعد الإفطار|في الأوضة|في الأوضه|على المكتب|الصبح بدري|الصبح|قبل ما يروح المدرسة|قبل ما تروح المدرسة|مع ابن عمه|مع بنت خالته|مع جاره|مع جارته|في أوضته|في أوضتها|على السرير|في الصالة|بعد المغرب|قبل المغرب|قبل العشا|قبل العشاء|بعد الفجر|في العربية|عند جدته|عند جدتها|عند خالته|عند خالتها)){0,3}$/.test(hw119);
  // R128: مع <kin two words>, في/على/عند <place>, بعد/قبل
  // <prayer/time>, بسرعة/بهدوء tails and واجبات اليوم object;
  // same tails under ما…ش / نسي negation.
  const hwYes128 = /^[\u0621-\u064A]+ (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: (?:مع [\u0621-\u064A]+ [\u0621-\u064A]+|مع [\u0621-\u064A]+|في [\u0621-\u064A]+|على [\u0621-\u064A]+|عند [\u0621-\u064A]+|(?:بعد|قبل) [\u0621-\u064A]+|بسرعة|بهدوء))*$/.test(hw119)
    && !/^(?:لسه|ما|لا|مش|لم|بدون|مفيش|رفض|رفضت|نسي|نسيت|ترك|تركت) /.test(hw119);
  const hwNo128 = /^(?:لسه )?ما [\u0621-\u064A]+ش (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: (?:مع [\u0621-\u064A]+ [\u0621-\u064A]+|مع [\u0621-\u064A]+|في [\u0621-\u064A]+|على [\u0621-\u064A]+|عند [\u0621-\u064A]+|(?:بعد|قبل) [\u0621-\u064A]+|بسرعة|بهدوء))+$/.test(hw119)
    || /^نسي(?:ت)? [\u0621-\u064A]+ واجبات اليوم(?: (?:مع [\u0621-\u064A]+ [\u0621-\u064A]+|في [\u0621-\u064A]+|على [\u0621-\u064A]+|عند [\u0621-\u064A]+))?$/.test(hw119);
  // R129: ب<adverb> tails (بتركيز/بجد/باهتمام/…) and
  // بعد ما <verb> tail; same tails under ما…ش negation.
  const hwYes129 = /^[\u0621-\u064A]+ (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: (?:ب[\u0621-\u064A]+|بعد ما [\u0621-\u064A]+|قبل ما [\u0621-\u064A]+))+$/.test(hw119)
    && !/^(?:لسه|ما|لا|مش|لم|بدون|مفيش|رفض|رفضت|نسي|نسيت|ترك|تركت) /.test(hw119);
  const hwNo129 = /^(?:لسه )?ما [\u0621-\u064A]+ش (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: (?:ب[\u0621-\u064A]+|بعد ما [\u0621-\u064A]+|قبل ما [\u0621-\u064A]+))+$/.test(hw119);
  // R130: بعد ما <verb> <place>, بمساعدة <kin>, لوحده/من غير
  // مساعدة خالص, <day> العصر/المغرب/العشا, يوم <weekday>,
  // كله على بعضه, في وقت قصير/طويل, من أول/تاني مرة,
  // بمحاولات كتير, ب<adv> و<adv> tails + negation.
  const hwTail130 = '(?:بعد ما [\\u0621-\\u064A]+ (?:من )?[\\u0621-\\u064A]+|بمساعدة [\\u0621-\\u064A]+|لوحده خالص|من غير مساعدة خالص|(?:النهاردة|امبارح) (?:العصر|المغرب|العشا)|يوم [\\u0621-\\u064A]+|كله على بعضه|في وقت (?:قصير|طويل)|من (?:أول|تاني) مرة|بمحاولات كتير|ب[\\u0621-\\u064A]+ و[\\u0621-\\u064A]+)';
  const hwYes130 = new RegExp('^[\\u0621-\\u064A]+ (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail130 + ')+$').test(hw119)
    && !/^(?:لسه|ما|لا|مش|لم|بدون|مفيش|رفض|رفضت|نسي|نسيت|ترك|تركت) /.test(hw119);
  const hwNo130 = new RegExp('^(?:لسه )?ما [\\u0621-\\u064A]+ش (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail130 + ')+$').test(hw119);
  // R131: بسرعة كبيرة/شديدة, ب<adv> تام, في <num> دقايق,
  // من أول/تاني محاولة, أثناء/خلال/وقت <word>, في أول/آخر/
  // نص <word>, نص الليل, الفجر, وقت الفجر, بخط <word>.
  const hwTail131 = '(?:ب[\\u0621-\\u064A]+ (?:كبيرة|شديدة|تام|تامة)|في [\\u0621-\\u064A]+ دقايق|من (?:أول|تاني) محاولة|(?:أثناء|خلال|وقت) [\\u0621-\\u064A]+|في (?:أول|آخر|نص) [\\u0621-\\u064A]+|نص الليل|الفجر|بخط [\\u0621-\\u064A]+)';
  const hwYes131 = new RegExp('^[\\u0621-\\u064A]+ (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail131 + ')+$').test(hw119)
    && !/^(?:لسه|ما|لا|مش|لم|بدون|مفيش|رفض|رفضت|نسي|نسيت|ترك|تركت) /.test(hw119);
  const hwNo131 = new RegExp('^(?:لسه )?ما [\\u0621-\\u064A]+ش (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail131 + ')+$').test(hw119);
  // R132: كله صح/مظبوط, بدون/من غير أخطاء/غلطات, فورا,
  // في نفس اليوم/الليلة, تاني يوم, الليلة اللي فاتت,
  // مظبوط/صح, زي ما طلبت/قلت, أحسن حاجة, ولا غلطة,
  // صفر أخطاء tails + negation.
  const hwTail132 = '(?:كله (?:صح|مظبوط)|(?:بدون|من غير) (?:أخطاء|غلطات)|فوراً?|في نفس (?:اليوم|الليلة)|تاني يوم|الليلة اللي فاتت|مظبوط|صح|زي ما (?:طلبت|قلت)|أحسن حاجة|ولا غلطة|صفر أخطاء)';
  const hwYes132 = new RegExp('^[\u0621-\u064A]+ (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail132 + ')+$').test(hw119)
    && !/^(?:لسه|ما|لا|مش|لم|بدون|مفيش|رفض|رفضت|نسي|نسيت|ترك|تركت) /.test(hw119);
  const hwNo132 = new RegExp('^(?:لسه )?ما [\u0621-\u064A]+ش (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail132 + ')+$').test(hw119);
  // R133: بكل <word>, بمنتهى <word>, العصر/المغرب/العشا tails
  // + negation.
  const hwTail133 = '(?:بكل [\\u0621-\\u064A]+|بمنتهى [\\u0621-\\u064A]+|العصر|المغرب|العشا)';
  const hwYes133 = new RegExp('^[\\u0621-\\u064A]+ (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail133 + ')+$').test(hw119)
    && !/^(?:لسه|ما|لا|مش|لم|بدون|مفيش|رفض|رفضت|نسي|نسيت|ترك|تركت) /.test(hw119);
  const hwNo133 = new RegExp('^(?:لسه )?ما [\\u0621-\\u064A]+ش (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail133 + ')+$').test(hw119);
  // R134: الضحى/الظهر/الليل/النهار tails + negation.
  const hwTail134 = '(?:الضحى|الظهر|الليل|النهار)';
  const hwYes134 = new RegExp('^[\\u0621-\\u064A]+ (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail134 + ')+$').test(hw119)
    && !/^(?:لسه|ما|لا|مش|لم|بدون|مفيش|رفض|رفضت|نسي|نسيت|ترك|تركت) /.test(hw119);
  const hwNo134 = new RegExp('^(?:لسه )?ما [\\u0621-\\u064A]+ش (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail134 + ')+$').test(hw119);
  // R135: أمس/النهاردة/اليوم/حالا/من بدري/أول امبارح/الليلة/
  // آخر الليل/بره الحصة tails + negation.
  const hwTail135 = '(?:أمس|النهاردة|اليوم|حالا|من بدري|أول امبارح|الليلة|آخر الليل|بره الحصة)';
  const hwYes135 = new RegExp('^[\\u0621-\\u064A]+ (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail135 + ')+$').test(hw119)
    && !/^(?:لسه|ما|لا|مش|لم|بدون|مفيش|رفض|رفضت|نسي|نسيت|ترك|تركت) /.test(hw119);
  const hwNo135 = new RegExp('^(?:لسه )?ما [\\u0621-\\u064A]+ش (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail135 + ')+$').test(hw119);
  // R136: صباحا/مساء/ظهرا/عصرا/فجرا/مغربا/عشاء/ليلا/نهارا/
  // آخر/أول/نص النهار/يومها/وقتها/ساعتها/توا/دلوقتي/
  // النهاردة بدري/بدري أوي/متأخر أوي tails + negation.
  const hwTail136 = '(?:صباحا|مساء|ظهرا|عصرا|فجرا|مغربا|عشاء|ليلا|نهارا|آخر النهار|أول النهار|نص النهار|يومها|وقتها|ساعتها|توا|دلوقتي|النهاردة بدري|بدري أوي|متأخر أوي)';
  const hwYes136 = new RegExp('^[\\u0621-\\u064A]+ (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail136 + ')+$').test(hw119)
    && !/^(?:لسه|ما|لا|مش|لم|بدون|مفيش|رفض|رفضت|نسي|نسيت|ترك|تركت) /.test(hw119);
  const hwNo136 = new RegExp('^(?:لسه )?ما [\\u0621-\\u064A]+ش (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail136 + ')+$').test(hw119);
  // R137: أول ما وصل/أونلاين/وجه لوجه/حضوري/من بدري أوي/متأخر
  // شوية/بدري شوية/من غير ما حد يقوله/صح كله/من أوله لآخره/من
  // الآخر للأول/من غير ترتيب/على طول الخط/في نفس الصبح/تاني
  // ليلة/تاني صبح/اليوم اللي بعده kin tails + negation.
  const hwTail137 = '(?:أول ما وصل|أونلاين|وجه لوجه|حضوري|من بدري أوي|متأخر شوية|بدري شوية|من غير ما حد يقوله|صح كله|من أوله لآخره|من الآخر للأول|من غير ترتيب|على طول الخط|في نفس الصبح|تاني ليلة|تاني صبح|اليوم اللي بعده|الليلة اللي بعدها|الصبح اللي بعده|قبل الحصة بيوم|بعد الحصة بيوم|قبل الحصة بساعة|بعد الحصة بساعة)';
  const hwYes137 = new RegExp('^[\\u0621-\\u064A]+ (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail137 + ')+$').test(hw119)
    && !/^(?:لسه|ما|لا|مش|لم|بدون|مفيش|رفض|رفضت|نسي|نسيت|ترك|تركت) /.test(hw119);
  const hwNo137 = new RegExp('^(?:لسه )?ما [\\u0621-\\u064A]+ش (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail137 + ')+$').test(hw119);
  // R138: بين الحصص/بسرعة جدا/واحدة واحدة/خطوة خطوة/سؤال
  // سؤال/صفحة صفحة/من فوق لتحت/وهو راجع/أول ما صحي/ليلة
  // الامتحان/مرتين/كل يوم/دايما/وهو بياكل kin tails + negation.
  const hwTail138 = '(?:بين الحصص|بسرعة جدا|واحدة واحدة|خطوة خطوة|سؤال سؤال|صفحة صفحة|من فوق لتحت|من تحت لفوق|يمين لشمال|شمال ليمين|وهو راجع|وهو رايح|أول ما صحي|وهو مبسوط|وهو تعبان|وهو نعسان|في الويك إند|ليلة الامتحان|من غير ما ينسى|من غير ما يغلط|بتركيز عالي|وهو مركز|بالقلم الرصاص|بالقلم الجاف|مرتين ورا بعض|مرتين|تلات مرات|مرة واحدة|كل يوم|كل أسبوع|كل مرة|دايما|بعد معاده بشوية|في أوضة النوم|وهو بياكل|وهو بيشرب|وهو بيلعب|وهو بيتفرج|أول الليل)';
  const hwYes138 = new RegExp('^[\\u0621-\\u064A]+ (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail138 + ')+$').test(hw119)
    && !/^(?:لسه|ما|لا|مش|لم|بدون|مفيش|رفض|رفضت|نسي|نسيت|ترك|تركت) /.test(hw119);
  const hwNo138 = new RegExp('^(?:لسه )?ما [\\u0621-\\u064A]+ش (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail138 + ')+$').test(hw119);
  // R139: وهو صاحي/في الصبح بدري/وهو قاعد/وهو واقف/وهو
  // ماشي/وهو بيذاكر..وهو زعلان kin tails + negation.
  const hwTail139 = '(?:وهو صاحي|في الصبح بدري|وهو قاعد|وهو واقف|وهو ماشي|وهو بيذاكر|وهو بيكتب|وهو بيقرا|وهو بيسمع|بتركيز شديد|من غير غلطة|من غير ما يبص|وهو ساكت|وهو هادي|في أوضة المعيشة|وهو جعان|وهو عطشان|وهو فرحان|وهو زعلان)';
  const hwYes139 = new RegExp('^[\\u0621-\\u064A]+ (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail139 + ')+$').test(hw119)
    && !/^(?:لسه|ما|لا|مش|لم|بدون|مفيش|رفض|رفضت|نسي|نسيت|ترك|تركت) /.test(hw119);
  const hwNo139 = new RegExp('^(?:لسه )?ما [\\u0621-\\u064A]+ش (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail139 + ')+$').test(hw119);
  // R140: وهو في العربية/وهو في الطريق/وهو بيضحك/وهو خارج/
  // وهو بيغني..تحت الشجرة kin tails + negation.
  const hwTail140 = '(?:وهو في العربية|وهو في الطريق|وهو بيضحك|وهو خارج|وهو بيغني|وهو بيرقص|وهو بيجري|وهو بيعوم|وهو بيرسم|وهو بيلون|وهو بيطبخ|وهو بينضف|وهو بيرتب|وهو بيصلي|وهو بيقرا قرآن|وهو صايم|وهو فاطر|وهو مسافر|وهو سايق|تحت الشجرة)';
  const hwYes140 = new RegExp('^[\\u0621-\\u064A]+ (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail140 + ')+$').test(hw119)
    && !/^(?:لسه|ما|لا|مش|لم|بدون|مفيش|رفض|رفضت|نسي|نسيت|ترك|تركت) /.test(hw119);
  const hwNo140 = new RegExp('^(?:لسه )?ما [\\u0621-\\u064A]+ش (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail140 + ')+$').test(hw119);
  // R141: وهو بيتمشى/وهو بيتمرن/وهو بيكلم مامته/وهو راكب
  // العجلة..وهو بيخيط kin tails + negation.
  const hwTail141 = '(?:وهو بيتمشى|وهو بيتمرن|وهو بيكلم مامته|وهو راكب العجلة|وهو في الحديقة|وهو في النادي|وهو في المكتبة|وهو عند صاحبه|وهو عند جده|وهو عند عمته|وهو عند عمه|وهو عند خاله|وهو بيغسل سنانه|وهو راجع من الدرس|تحت المروحة|جنب الشباك|قدام التلفزيون|وهو بيصيد|وهو بيزرع|وهو بيخيط)';
  const hwYes141 = new RegExp('^[\\u0621-\\u064A]+ (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail141 + ')+$').test(hw119)
    && !/^(?:لسه|ما|لا|مش|لم|بدون|مفيش|رفض|رفضت|نسي|نسيت|ترك|تركت) /.test(hw119);
  const hwNo141 = new RegExp('^(?:لسه )?ما [\\u0621-\\u064A]+ش (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail141 + ')+$').test(hw119);
  // R142: وهو بيكنس/وهو بيمسح/وهو بيغسل المواعين/وهو بينشر
  // الغسيل..وهو بيدعي kin tails + negation.
  const hwTail142 = '(?:وهو بيكنس|وهو بيمسح|وهو بيغسل المواعين|وهو بينشر الغسيل|وهو بيكوي|وهو بيصلح العجلة|وهو بيسقي الزرع|وهو بيأكل القطة|وهو بيلعب كورة|جنب الباب|تحت السرير|ورا الكنبة|فوق السطح|وهو مستني الأتوبيس|وهو بيركب المترو|وهو بيشرب الشاي|وهو بياكل الساندويتش|وهو بيتفرج على الكرتون|وهو بيسمع المزيكا|وهو بيكتب الجواب|وهو بيقرا القصة|وهو بيحفظ القرآن|وهو بيدعي)';
  const hwYes142 = new RegExp('^[\\u0621-\\u064A]+ (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail142 + ')+$').test(hw119)
    && !/^(?:لسه|ما|لا|مش|لم|بدون|مفيش|رفض|رفضت|نسي|نسيت|ترك|تركت) /.test(hw119);
  const hwNo142 = new RegExp('^(?:لسه )?ما [\\u0621-\\u064A]+ش (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail142 + ')+$').test(hw119);
  // R143: وهو بيركب العجلة/وهو بيلعب شطرنج/وهو بيحصد/
  // وهو بيخبز..وهو بيكوي البنطلون kin tails + negation.
  const hwTail143 = '(?:وهو بيركب العجلة|وهو بيلعب شطرنج|وهو بيحصد|وهو بيخبز|وهو بينسج|وهو بيبني|وهو بيهد|وهو بيحفر|وهو بيزرع الورد|وهو بيصطاد|وهو بيغوص|وهو بيتسلق|وهو بيطير الطيارة الورق|وهو بيلعب استغماية|وهو بيجمع الطوابع|وهو بيصلح الساعة|وهو بيرتب الكتب|وهو بيمسح التراب|وهو بيكنس الشارع|وهو بيغسل العربية|وهو بيلمع الجزمة|وهو بيخيط القميص|وهو بيكوي البنطلون)';
  const hwYes143 = new RegExp('^[\\u0621-\\u064A]+ (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail143 + ')+$').test(hw119)
    && !/^(?:لسه|ما|لا|مش|لم|بدون|مفيش|رفض|رفضت|نسي|نسيت|ترك|تركت) /.test(hw119);
  const hwNo143 = new RegExp('^(?:لسه )?ما [\\u0621-\\u064A]+ش (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail143 + ')+$').test(hw119);
  // R144: وهو بيقرأ الكتاب/وهو بيكتب الدرس..وهو بيقفل
  // الشباك kin tails + negation.
  const hwTail144 = '(?:وهو بيقرأ الكتاب|وهو بيكتب الدرس|وهو بيسمع الموسيقى|وهو بيتفرج على التلفزيون|وهو بيجري في الحديقة|وهو بيعوم في البحر|وهو بيركب الحصان|وهو بيسوق العربية|وهو بيطبخ العشا|وهو بياكل الفطار|وهو بينام بدري|وهو بيصحى الفجر|وهو بيلبس هدومه|وهو بيغسل وشه|وهو بيفرش سنانه|وهو بيمشط شعره|وهو بيربط الشوز|وهو بيحمل الشنطة|وهو بيفتح الباب|وهو بيقفل الشباك)';
  const hwYes144 = new RegExp('^[\\u0621-\\u064A]+ (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail144 + ')+$').test(hw119)
    && !/^(?:لسه|ما|لا|مش|لم|بدون|مفيش|رفض|رفضت|نسي|نسيت|ترك|تركت) /.test(hw119);
  const hwNo144 = new RegExp('^(?:لسه )?ما [\\u0621-\\u064A]+ش (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail144 + ')+$').test(hw119);
  // R147: وهو بيقص الشعر/وهو بيحلق الدقن..وهو بيلزق
  // الصورة kin tails + negation.
  const hwTail147 = '(?:وهو بيقص الشعر|وهو بيحلق الدقن|وهو بيربط الحذاء|وهو بيفك الزراير|وهو بيكوي الهدوم|وهو بيطوي البطانية|وهو بينضف العربية|وهو بيصلح الحنفية|وهو بيركب اللمبة|وهو بيغير البطارية|وهو بيشحن الموبايل|وهو بيطفي النور|وهو بيولع الشمعة|وهو بيفتح الستارة|وهو بيقفل الستارة|وهو بيلمع الحذاء|وهو بيمسح المراية|وهو بيكنس السجادة|وهو بيلزق الصورة)';
  const hwYes147 = new RegExp('^[\\u0621-\\u064A]+ (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail147 + ')+$').test(hw119)
    && !/^(?:لسه|ما|لا|مش|لم|بدون|مفيش|رفض|رفضت|نسي|نسيت|ترك|تركت) /.test(hw119);
  const hwNo147 = new RegExp('^(?:لسه )?ما [\\u0621-\\u064A]+ش (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail147 + ')+$').test(hw119);
  // R149: وهو بيشرب العصير/وهو بيكتب الخطاب..وهو بيسمع
  // الأغنية kin tails + negation.
  const hwTail149 = '(?:وهو بيشرب العصير|وهو بيكتب الخطاب|وهو بيتفرج على الماتش|وهو بيجري في الشارع|وهو بيعوم في النيل|وهو بيسوق الموتوسيكل|وهو بيزرع البطاطس|وهو بيخبز الفطير|وهو بيطبخ المكرونة|وهو بيذاكر الرياضيات|وهو بيحل التمرين|وهو بيلون الصورة|وهو بيقص القماش|وهو بيلزق الطابع|وهو بياكل البرتقال|وهو بيشرب اللبن|وهو بيقرأ القصة|وهو بيكتب الرسالة|وهو بيسمع الأغنية)';
  const hwYes149 = new RegExp('^[\\u0621-\\u064A]+ (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail149 + ')+$').test(hw119)
    && !/^(?:لسه|ما|لا|مش|لم|بدون|مفيش|رفض|رفضت|نسي|نسيت|ترك|تركت) /.test(hw119);
  const hwNo149 = new RegExp('^(?:لسه )?ما [\\u0621-\\u064A]+ش (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail149 + ')+$').test(hw119);
  // R150: وهو بيرتب الأوضة/وهو بيروي الزرع..وهو بيعد
  // الفلوس kin tails + negation.
  const hwTail150 = '(?:وهو بيرتب الأوضة|وهو بيروي الزرع|وهو بيمشي الكلب|وهو بيغير اللمبة|وهو بيطبق الملايات|وهو بيشغل التليفزيون|وهو بيسخن الأكل|وهو بيبرد العصير|وهو بيقطع السلطة|وهو بيعصر الليمون|وهو بيقشر الموز|وهو بيغسل التفاح|وهو بيرسم الخريطة|وهو بيكتب القصيدة|وهو بيحفظ النشيد|وهو بيراجع الدرس|وهو بيذاكر النحو|وهو بيحل الهندسة|وهو بيرسم المثلث|وهو بيعد الفلوس)';
  const hwYes150 = new RegExp('^[\\u0621-\\u064A]+ (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail150 + ')+$').test(hw119)
    && !/^(?:لسه|ما|لا|مش|لم|بدون|مفيش|رفض|رفضت|نسي|نسيت|ترك|تركت) /.test(hw119);
  const hwNo150 = new RegExp('^(?:لسه )?ما [\\u0621-\\u064A]+ش (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail150 + ')+$').test(hw119);
  // R151: وهو بيسد الشباك/وهو بيرفع الستارة..وهو بيطفي
  // الفرن kin tails + negation.
  const hwTail151 = '(?:وهو بيسد الشباك|وهو بيرفع الستارة|وهو بينضف المراية|وهو بينفض السجادة|وهو بيكنس الأرضية|وهو بيلمع الحوض|وهو بيصلح الترابيزة|وهو بيفك الرف|وهو بيدهن الباب|وهو بيربط الجزمة|وهو بيرقع القميص|وهو بيغسل البنطلون|وهو بيعلق الجاكيت|وهو بينضف الدولاب|وهو بيرتب التلاجة|وهو بيمسح البوتاجاز|وهو بيصلح السخان|وهو بيطفي المروحة|وهو بيشغل التكييف|وهو بيطفي الفرن)';
  const hwYes151 = new RegExp('^[\\u0621-\\u064A]+ (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail151 + ')+$').test(hw119)
    && !/^(?:لسه|ما|لا|مش|لم|بدون|مفيش|رفض|رفضت|نسي|نسيت|ترك|تركت) /.test(hw119);
  const hwNo151 = new RegExp('^(?:لسه )?ما [\\u0621-\\u064A]+ش (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail151 + ')+$').test(hw119);
  // R164: وهو بيمسح الكومودينو..وهو بينضف النيش kin tails + negation.
  const hwTail164 = '(?:وهو بيمسح الكومودينو|وهو بيمسح الشوفونيرة|وهو بيكنس الكنبة|وهو بيكنس السفرة|وهو بيكنس النيش|وهو بيكنس البوفيه|وهو بيكنس التسريحة|وهو بيكنس الكومودينو|وهو بيكنس الشوفونيرة|وهو بيكنس الجزامة|وهو بيرتب الكنبة|وهو بيرتب السفرة|وهو بيرتب النيش|وهو بيرتب البوفيه|وهو بيرتب التسريحة|وهو بيرتب الكومودينو|وهو بيرتب الشوفونيرة|وهو بينضف الكنبة|وهو بينضف السفرة|وهو بينضف النيش)';
  const hwYes164 = new RegExp('^[\\u0621-\\u064A]+ (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail164 + ')+$').test(hw119)
    && !/^(?:لسه|ما|لا|مش|لم|بدون|مفيش|رفض|رفضت|نسي|نسيت|ترك|تركت) /.test(hw119);
  const hwNo164 = new RegExp('^(?:لسه )?ما [\\u0621-\\u064A]+ش (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail164 + ')+$').test(hw119);
  // R163: وهو بيفتح الكنبة..وهو بيمسح التسريحة kin tails + negation.
  const hwTail163 = '(?:وهو بيفتح الكنبة|وهو بيفتح السفرة|وهو بيفتح النيش|وهو بيفتح البوفيه|وهو بيفتح التسريحة|وهو بيفتح الكومودينو|وهو بيفتح الشوفونيرة|وهو بيفتح الجزامة|وهو بيقفل الكنبة|وهو بيقفل السفرة|وهو بيقفل النيش|وهو بيقفل البوفيه|وهو بيقفل التسريحة|وهو بيقفل الكومودينو|وهو بيقفل الشوفونيرة|وهو بيقفل الجزامة|وهو بيمسح السفرة|وهو بيمسح النيش|وهو بيمسح البوفيه|وهو بيمسح التسريحة)';
  const hwYes163 = new RegExp('^[\\u0621-\\u064A]+ (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail163 + ')+$').test(hw119)
    && !/^(?:لسه|ما|لا|مش|لم|بدون|مفيش|رفض|رفضت|نسي|نسيت|ترك|تركت) /.test(hw119);
  const hwNo163 = new RegExp('^(?:لسه )?ما [\\u0621-\\u064A]+ش (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail163 + ')+$').test(hw119);
  // R162: وهو بيحط الملاية..وهو بيمسح المكتب kin tails + negation.
  const hwTail162 = '(?:وهو بيحط الملاية|وهو بيشيل الملاية|وهو بيرتب الهدوم|وهو بيفك الحزام|وهو بيرتب الشنطة|وهو بيقرا الكتاب|وهو بيحفظ الدرس|وهو بيمسح النضارة|وهو بيلبس الساعة|وهو بيقلع الساعة|وهو بيمسح الباب|وهو بيصلح الباب|وهو بيمسح التلاجة|وهو بينضف الفرن|وهو بيطفي التكييف|وهو بيمسح التكييف|وهو بيفتح المروحة|وهو بيقفل المروحة|وهو بيمسح المروحة|وهو بيمسح المكتب)';
  const hwYes162 = new RegExp('^[\\u0621-\\u064A]+ (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail162 + ')+$').test(hw119)
    && !/^(?:لسه|ما|لا|مش|لم|بدون|مفيش|رفض|رفضت|نسي|نسيت|ترك|تركت) /.test(hw119);
  const hwNo162 = new RegExp('^(?:لسه )?ما [\\u0621-\\u064A]+ش (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail162 + ')+$').test(hw119);
  // R161: وهو بيفتح البوابة..وهو بيرتب المقلمة kin tails + negation.
  const hwTail161 = '(?:وهو بيفتح البوابة|وهو بيفتح الجراج|وهو بيقفل الجراج|وهو بيركن العربية|وهو بيمسح العربية|وهو بيظبط المراية|وهو بيلبس الشوز|وهو بيقلع الشوز|وهو بيفتح الكراسة|وهو بيقفل الكراسة|وهو بيلم الكراسات|وهو بيحط القلم|وهو بيشيل القلم|وهو بيفتح المقلمة|وهو بيقفل المقلمة|وهو بيفتح العربية|وهو بيقفل العربية|وهو بيشغل العربية|وهو بيطفي العربية|وهو بيرتب المقلمة)';
  const hwYes161 = new RegExp('^[\\u0621-\\u064A]+ (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail161 + ')+$').test(hw119)
    && !/^(?:لسه|ما|لا|مش|لم|بدون|مفيش|رفض|رفضت|نسي|نسيت|ترك|تركت) /.test(hw119);
  const hwNo161 = new RegExp('^(?:لسه )?ما [\\u0621-\\u064A]+ش (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail161 + ')+$').test(hw119);
  // R160: وهو بيلمع المراية..وهو بيشيل السجادة kin tails + negation.
  const hwTail160 = '(?:وهو بيلمع المراية|وهو بيقفل التكييف|وهو بيفتح التكييف|وهو بيدهن السور|وهو بيركب الرف|وهو بيفك المسمار|وهو بيربط الحبل|وهو بيقص الورقة|وهو بيختم الجواب|وهو بيكتب العنوان|وهو بيقرا الجواب|وهو بيعد الكراسي|وهو بيحسب المصروف|وهو بيجهز الأكل|وهو بيرتب الكراسات|وهو بيمسح السبورة|وهو بيغسل الموتوسيكل|وهو بينفخ الكاوتش|وهو بيظبط الراديو|وهو بيشيل السجادة)';
  const hwYes160 = new RegExp('^[\\u0621-\\u064A]+ (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail160 + ')+$').test(hw119)
    && !/^(?:لسه|ما|لا|مش|لم|بدون|مفيش|رفض|رفضت|نسي|نسيت|ترك|تركت) /.test(hw119);
  const hwNo160 = new RegExp('^(?:لسه )?ما [\\u0621-\\u064A]+ش (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail160 + ')+$').test(hw119);
  // R159: وهو بيغسل الحلة..وهو بيرتب الغسيل kin tails + negation.
  const hwTail159 = '(?:وهو بيغسل الحلة|وهو بينشف الطاسة|وهو بيظبط الشماعة|وهو بيفتح الشفاط|وهو بيقفل الشفاط|وهو بيولع الفرن|وهو بيشغل الغسالة|وهو بيطفي الغسالة|وهو بيطبق الغسيل|وهو بيعلق القميص|وهو بيرتب الجزامة|وهو بيمسح الجزامة|وهو بيظبط المروحة|وهو بيشغل المروحة|وهو بيغسل الطاسة|وهو بينشف الحلة|وهو بيمسح الشفاط|وهو بيفتح الغسالة|وهو بيقفل الغسالة|وهو بيرتب الغسيل)';
  const hwYes159 = new RegExp('^[\\u0621-\\u064A]+ (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail159 + ')+$').test(hw119)
    && !/^(?:لسه|ما|لا|مش|لم|بدون|مفيش|رفض|رفضت|نسي|نسيت|ترك|تركت) /.test(hw119);
  const hwNo159 = new RegExp('^(?:لسه )?ما [\\u0621-\\u064A]+ش (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail159 + ')+$').test(hw119);
  // R158: وهو بيغسل الكوبايات..وهو بيكنس الحمام kin tails + negation.
  const hwTail158 = '(?:وهو بيغسل الكوبايات|وهو بينشف المعلقة|وهو بيظبط المخدة|وهو بيغسل الشراب|وهو بيفك الرباط|وهو بيقشر البرتقالة|وهو بيحط الملح|وهو بيقلب الرز|وهو بيفتح الفريزر|وهو بيمسح السلم|وهو بيظبط الساعة|وهو بيكنس المطبخ|وهو بيمسح المطبخ|وهو بيظبط اللمبة|وهو بيلم الكتب|وهو بيحط الطبق|وهو بيشيل الطبق|وهو بيقفل البوابة|وهو بيسد الباب|وهو بيكنس الحمام)';
  const hwYes158 = new RegExp('^[\\u0621-\\u064A]+ (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail158 + ')+$').test(hw119)
    && !/^(?:لسه|ما|لا|مش|لم|بدون|مفيش|رفض|رفضت|نسي|نسيت|ترك|تركت) /.test(hw119);
  const hwNo158 = new RegExp('^(?:لسه )?ما [\\u0621-\\u064A]+ش (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail158 + ')+$').test(hw119);
  // R157: وهو بيقفل التلاجة/وهو بينشف الصحون..وهو بيرتب
  // الرف kin tails + negation.
  const hwTail157 = '(?:وهو بيقفل التلاجة|وهو بينشف الصحون|وهو بيظبط الكرسي|وهو بيقلع الشراب|وهو بيفك الشوز|وهو بيقشر الموزة|وهو بيحط السكر|وهو بيقلب الشوربة|وهو بيفتح الفرن|وهو بيقفل الفرن|وهو بينشر الهدوم|وهو بيكنس البلكونة|وهو بيمسح البلكونة|وهو بيظبط الستارة|وهو بيلم الورق|وهو بيحط الكوباية|وهو بيشيل الكوباية|وهو بيفتح الحنفية|وهو بيقفل الحنفية|وهو بيرتب الرف)';
  const hwYes157 = new RegExp('^[\\u0621-\\u064A]+ (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail157 + ')+$').test(hw119)
    && !/^(?:لسه|ما|لا|مش|لم|بدون|مفيش|رفض|رفضت|نسي|نسيت|ترك|تركت) /.test(hw119);
  const hwNo157 = new RegExp('^(?:لسه )?ما [\\u0621-\\u064A]+ش (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail157 + ')+$').test(hw119);
  // R156: وهو بيفتح الدولاب/وهو بيقفل الدولاب..وهو بيقفل
  // البلكونة kin tails + negation.
  const hwTail156 = '(?:وهو بيفتح الدولاب|وهو بيقفل الدولاب|وهو بيولع الولاعة|وهو بيطفي الشمعة|وهو بيغلي الشاي|وهو بيصب الشاي|وهو بياكل الجبنة|وهو بيقطع الجبنة|وهو بيلبس الجوانتي|وهو بيقلع الجوانتي|وهو بيربط الكرافتة|وهو بيفك الكرافتة|وهو بيعلق الهدوم|وهو بينزل الصورة|وهو بيزق الكنبة|وهو بيمسح الكنبة|وهو بيكنس الصالة|وهو بيكنس الأوضة|وهو بيفتح البلكونة|وهو بيقفل البلكونة)';
  const hwYes156 = new RegExp('^[\\u0621-\\u064A]+ (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail156 + ')+$').test(hw119)
    && !/^(?:لسه|ما|لا|مش|لم|بدون|مفيش|رفض|رفضت|نسي|نسيت|ترك|تركت) /.test(hw119);
  const hwNo156 = new RegExp('^(?:لسه )?ما [\\u0621-\\u064A]+ش (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail156 + ')+$').test(hw119);
  // R155: وهو بيرتب السرير/وهو بيطوي الهدوم..وهو بيقلع
  // الطاقية kin tails + negation.
  const hwTail155 = '(?:وهو بيرتب السرير|وهو بيطوي الهدوم|وهو بيشغل النور|وهو بيلم اللعب|وهو بيلبس الكاب|وهو بيحط الشاحن|وهو بيسرح دقنه|وهو بيلبس الجلابية|وهو بيقلع الشبشب|وهو بياكل الفول|وهو بيقطع العيش|وهو بينضف النضارة|وهو بيمسح الأرضية|وهو بيكوي القميص|وهو بينضف الشباك|وهو بيظبط المنبه|وهو بيحلق شنبه|وهو بيقص ضوافره|وهو بيلبس الطاقية|وهو بيقلع الطاقية)';
  const hwYes155 = new RegExp('^[\\u0621-\\u064A]+ (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail155 + ')+$').test(hw119)
    && !/^(?:لسه|ما|لا|مش|لم|بدون|مفيش|رفض|رفضت|نسي|نسيت|ترك|تركت) /.test(hw119);
  const hwNo155 = new RegExp('^(?:لسه )?ما [\\u0621-\\u064A]+ش (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail155 + ')+$').test(hw119);
  // R154: وهو بيحلق دقنه/وهو بيسرح شعره..وهو بيحمر
  // الفراخ kin tails + negation.
  const hwTail154 = '(?:وهو بيحلق دقنه|وهو بيسرح شعره|وهو بيلبس الشراب|وهو بيقلع الجاكيت|وهو بيربط الحزام|وهو بيزرار القميص|وهو بيقفل الشنطة|وهو بيشيل الكتاب|وهو بيقلب الصفحة|وهو بيرسم الشمس|وهو بيلبس النضارة|وهو بيقلع النضارة|وهو بياكل العيش|وهو بيخيط الزرار|وهو بيكسر البيضة|وهو بيقلي البيض|وهو بيسلق البطاطس|وهو بيهرس البطاطس|وهو بيعجن العجينة|وهو بيحمر الفراخ)';
  const hwYes154 = new RegExp('^[\\u0621-\\u064A]+ (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail154 + ')+$').test(hw119)
    && !/^(?:لسه|ما|لا|مش|لم|بدون|مفيش|رفض|رفضت|نسي|نسيت|ترك|تركت) /.test(hw119);
  const hwNo154 = new RegExp('^(?:لسه )?ما [\\u0621-\\u064A]+ش (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail154 + ')+$').test(hw119);
  // R153: وهو بيكنس السلم/وهو بيمسح الشباك..وهو بيفتح
  // التلاجة kin tails + negation.
  const hwTail153 = '(?:وهو بيكنس السلم|وهو بيمسح الشباك|وهو بيرتب الدولاب|وهو بينضف المطبخ|وهو بيشيل الشنطة|وهو بيحرك الكرسي|وهو بيعلق الستارة|وهو بيشيل الستارة|وهو بيولع البوتاجاز|وهو بيطفي البوتاجاز|وهو بيملا الإزازة|وهو بيفرغ الإزازة|وهو بيصب المية|وهو بيشرب المية|وهو بياكل الرز|وهو بيقطع البطيخ|وهو بيقشر البرتقال|وهو بيخبط على الباب|وهو بيرن الجرس|وهو بيفتح التلاجة)';
  const hwYes153 = new RegExp('^[\\u0621-\\u064A]+ (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail153 + ')+$').test(hw119)
    && !/^(?:لسه|ما|لا|مش|لم|بدون|مفيش|رفض|رفضت|نسي|نسيت|ترك|تركت) /.test(hw119);
  const hwNo153 = new RegExp('^(?:لسه )?ما [\\u0621-\\u064A]+ش (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail153 + ')+$').test(hw119);
  // R152: وهو بيفتح الشباك/وهو بيولع النور..وهو بيدرس
  // القمح kin tails + negation.
  const hwTail152 = '(?:وهو بيفتح الشباك|وهو بيولع النور|وهو بيفتح الدرج|وهو بيقفل الدرج|وهو بيحط الشنطة|وهو بياخد الشنطة|وهو بيفتح الكتاب|وهو بيقفل الكتاب|وهو بيرسم الشجرة|وهو بيطوي الغسيل|وهو بيسقي الورد|وهو بيقطف الورد|وهو بيشم الورد|وهو بيحرث الأرض|وهو بيخزن القمح|وهو بيطحن القمح|وهو بيزرع القمح|وهو بيغربل القمح|وهو بيجمع القمح|وهو بيدرس القمح)';
  const hwYes152 = new RegExp('^[\\u0621-\\u064A]+ (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail152 + ')+$').test(hw119)
    && !/^(?:لسه|ما|لا|مش|لم|بدون|مفيش|رفض|رفضت|نسي|نسيت|ترك|تركت) /.test(hw119);
  const hwNo152 = new RegExp('^(?:لسه )?ما [\\u0621-\\u064A]+ش (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail152 + ')+$').test(hw119);
  // R148: وهو بيرسم اللوحة/وهو بيلعب الكورة..وهو بيحل
  // المسألة kin tails + negation.
  const hwTail148 = '(?:وهو بيرسم اللوحة|وهو بيلعب الكورة|وهو بيزرع الشجرة|وهو بيحصد القمح|وهو بيخبز العيش|وهو بيطبخ الرز|وهو بيغسل الهدوم|وهو بيذاكر الدرس|وهو بيحل الواجب|وهو بيلون الرسمة|وهو بيقص الورق|وهو بيلزق الورق|وهو بيزرع الوردة|وهو بيحصد الزرع|وهو بيجمع المحصول|وهو بيخبز الكيكة|وهو بيطبخ الشوربة|وهو بيذاكر الألماني|وهو بيحل المسألة)';
  const hwYes148 = new RegExp('^[\\u0621-\\u064A]+ (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail148 + ')+$').test(hw119)
    && !/^(?:لسه|ما|لا|مش|لم|بدون|مفيش|رفض|رفضت|نسي|نسيت|ترك|تركت) /.test(hw119);
  const hwNo148 = new RegExp('^(?:لسه )?ما [\\u0621-\\u064A]+ش (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail148 + ')+$').test(hw119);
  // R146: وهو بيحضر الشاي/وهو بيغسل الصحون..وهو بيدهن
  // الحيطة kin tails + negation.
  const hwTail146 = '(?:وهو بيحضر الشاي|وهو بيغسل الصحون|وهو بيكنس الأرض|وهو بيمسح الترابيزة|وهو بيلبس الجاكيت|وهو بيخلع الحذاء|وهو بيحط الكتاب|وهو بياخد القلم|وهو بيفتح الشنطة|وهو بيقفل الباب|وهو بينزل السلم|وهو بيطلع السلم|وهو بيعدي الشارع|وهو بيوقف التاكسي|وهو بيطلب الأكل|وهو بيشيل الكرسي|وهو بيحرك الكنبة|وهو بيعلق الصورة|وهو بيدهن الحيطة)';
  const hwYes146 = new RegExp('^[\\u0621-\\u064A]+ (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail146 + ')+$').test(hw119)
    && !/^(?:لسه|ما|لا|مش|لم|بدون|مفيش|رفض|رفضت|نسي|نسيت|ترك|تركت) /.test(hw119);
  const hwNo146 = new RegExp('^(?:لسه )?ما [\\u0621-\\u064A]+ش (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail146 + ')+$').test(hw119);
  // R145: وهو بيرسم صورة/وهو بيغني أغنية..وهو بيقعد
  // على الكرسي kin tails + negation.
  const hwTail145 = '(?:وهو بيرسم صورة|وهو بيغني أغنية|وهو بيصيد سمك|وهو بيزرع شجرة|وهو بيبني بيت|وهو بيصلح العربية|وهو بينضف الأوضة|وهو بيرتب المكتب|وهو بيجهز الشنطة|وهو بيشرب القهوة|وهو بياكل التفاحة|وهو بيقرأ الجريدة|وهو بيكتب الواجب|وهو بيسمع الراديو|وهو بيتكلم في التليفون|وهو بيستنى الأتوبيس|وهو بيمشي في الشارع|وهو بيقعد على الكرسي)';
  const hwYes145 = new RegExp('^[\\u0621-\\u064A]+ (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail145 + ')+$').test(hw119)
    && !/^(?:لسه|ما|لا|مش|لم|بدون|مفيش|رفض|رفضت|نسي|نسيت|ترك|تركت) /.test(hw119);
  const hwNo145 = new RegExp('^(?:لسه )?ما [\\u0621-\\u064A]+ش (?:الواجب|واجبه|واجبها|واجبات اليوم)(?: ' + hwTail145 + ')+$').test(hw119);
  if (hwYes164 || hwYes163 || hwYes162 || hwYes161 || hwYes160 || hwYes159 || hwYes158 || hwYes157 || hwYes156 || hwYes155 || hwYes154 || hwYes153 || hwYes152 || hwYes151 || hwYes150 || hwYes149 || hwYes148 || hwYes147 || hwYes146 || hwYes118 || hwYes128 || hwYes129 || hwYes130 || hwYes131 || hwYes132 || hwYes133 || hwYes134 || hwYes135 || hwYes136 || hwYes137 || hwYes138 || hwYes139 || hwYes140 || hwYes141 || hwYes142 || hwYes143 || hwYes144 || hwYes145 || ['قابل الواجب', 'قابل واجبه', 'قابل واجبها', 'قابلت الواجب', 'قابلت واجبه', 'قابلت واجبها', 'ودع الواجب', 'ودع واجبه', 'ودع واجبها', 'ودعت الواجب', 'ودعت واجبه', 'ودعت واجبها', 'استقبل الواجب', 'استقبل واجبه', 'استقبل واجبها', 'استقبلت الواجب', 'استقبلت واجبه', 'استقبلت واجبها', 'حضن الواجب', 'حضن واجبه', 'حضن واجبها', 'حضنت الواجب', 'حضنت واجبه', 'حضنت واجبها', 'باس الواجب', 'باس واجبه', 'باس واجبها', 'بوست الواجب', 'بوست واجبه', 'بوست واجبها', 'شجع الواجب', 'شجع واجبه', 'شجع واجبها', 'شجعت الواجب', 'شجعت واجبه', 'شجعت واجبها', 'كافأ الواجب', 'كافأ واجبه', 'كافأ واجبها', 'كافأت الواجب', 'كافأت واجبه', 'كافأت واجبها', 'سامح الواجب', 'سامح واجبه', 'سامح واجبها', 'سامحت الواجب', 'سامحت واجبه', 'سامحت واجبها', 'لطش الواجب', 'لطش واجبه', 'لطش واجبها', 'لطشت الواجب', 'لطشت واجبه', 'لطشت واجبها', 'ضرب الواجب', 'ضرب واجبه', 'ضرب واجبها', 'ضربت الواجب', 'ضربت واجبه', 'ضربت واجبها', 'شتم الواجب', 'شتم واجبه', 'شتم واجبها', 'شتمت الواجب', 'شتمت واجبه', 'شتمت واجبها', 'زعق الواجب', 'زعق واجبه', 'زعق واجبها', 'زعقت الواجب', 'زعقت واجبه', 'زعقت واجبها', 'نادى الواجب', 'نادى واجبه', 'نادى واجبها', 'نادت الواجب', 'نادت واجبه', 'نادت واجبها', 'سأل الواجب', 'سأل واجبه', 'سأل واجبها', 'سألت الواجب', 'سألت واجبه', 'سألت واجبها', 'جاوب الواجب', 'جاوب واجبه', 'جاوب واجبها', 'جاوبت الواجب', 'جاوبت واجبه', 'جاوبت واجبها', 'كلم الواجب', 'كلم واجبه', 'كلم واجبها', 'كلمت الواجب', 'كلمت واجبه', 'كلمت واجبها', 'رفس الواجب', 'رفس واجبه', 'رفس واجبها', 'رفست الواجب', 'رفست واجبه', 'رفست واجبها', 'عض الواجب', 'عض واجبه', 'عض واجبها', 'عضت الواجب', 'عضت واجبه', 'عضت واجبها', 'خربش الواجب', 'خربش واجبه', 'خربش واجبها', 'خربشت الواجب', 'خربشت واجبه', 'خربشت واجبها', 'حك الواجب', 'حك واجبه', 'حك واجبها', 'حكت الواجب', 'حكت واجبه', 'حكت واجبها', 'هرش الواجب', 'هرش واجبه', 'هرش واجبها', 'هرشت الواجب', 'هرشت واجبه', 'هرشت واجبها', 'دغدغ الواجب', 'دغدغ واجبه', 'دغدغ واجبها', 'دغدغت الواجب', 'دغدغت واجبه', 'دغدغت واجبها', 'زغزغ الواجب', 'زغزغ واجبه', 'زغزغ واجبها', 'زغزغت الواجب', 'زغزغت واجبه', 'زغزغت واجبها', 'نكش الواجب', 'نكش واجبه', 'نكش واجبها', 'نكشت الواجب', 'نكشت واجبه', 'نكشت واجبها', 'صلح الواجب', 'صلح واجبه', 'صلح واجبها', 'صلحت الواجب', 'صلحت واجبه', 'صلحت واجبها', 'لمع الواجب', 'لمع واجبه', 'لمع واجبها', 'لمعت الواجب', 'لمعت واجبه', 'لمعت واجبها', 'لزق الواجب', 'لزق واجبه', 'لزق واجبها', 'لزقت الواجب', 'لزقت واجبه', 'لزقت واجبها', 'زين الواجب', 'زين واجبه', 'زين واجبها', 'زينت الواجب', 'زينت واجبه', 'زينت واجبها', 'طوى الواجب', 'طوى واجبه', 'طوى واجبها', 'طوت الواجب', 'طوت واجبه', 'طوت واجبها', 'ربط الواجب', 'ربط واجبه', 'ربط واجبها', 'ربطت الواجب', 'ربطت واجبه', 'ربطت واجبها', 'حفر الواجب', 'حفر واجبه', 'حفر واجبها', 'حفرت الواجب', 'حفرت واجبه', 'حفرت واجبها', 'دهن الواجب', 'دهن واجبه', 'دهن واجبها', 'دهنت الواجب', 'دهنت واجبه', 'دهنت واجبها', 'قص الواجب', 'قص واجبه', 'قص واجبها', 'قصت الواجب', 'قصت واجبه', 'قصت واجبها', 'طبع الواجب', 'طبع واجبه', 'طبع واجبها', 'طبعت الواجب', 'طبعت واجبه', 'طبعت واجبها', 'صور الواجب', 'صور واجبه', 'صور واجبها', 'صورت الواجب', 'صورت واجبه', 'صورت واجبها', 'ركب الواجب', 'ركب واجبه', 'ركب واجبها', 'ركبت الواجب', 'ركبت واجبه', 'ركبت واجبها', 'فك الواجب', 'فك واجبه', 'فك واجبها', 'فكت الواجب', 'فكت واجبه', 'فكت واجبها', 'طبخ الواجب', 'طبخ واجبه', 'طبخ واجبها', 'خبز الواجب', 'خبز واجبه', 'خبز واجبها', 'قلى الواجب', 'قلى واجبه', 'قلى واجبها', 'سلق الواجب', 'سلق واجبه', 'سلق واجبها', 'شوى الواجب', 'شوى واجبه', 'شوى واجبها', 'حمص الواجب', 'حمص واجبه', 'حمص واجبها', 'داق الواجب', 'داق واجبه', 'داق واجبها', 'عجن الواجب', 'عجن واجبه', 'عجن واجبها', 'فرد الواجب', 'فرد واجبه', 'فرد واجبها', 'حشى الواجب', 'حشى واجبه', 'حشى واجبها', 'تبل الواجب', 'تبل واجبه', 'تبل واجبها', 'عد الواجب', 'عد واجبه', 'عد واجبها', 'قاس الواجب', 'قاس واجبه', 'قاس واجبها', 'وزن الواجب', 'وزن واجبه', 'وزن واجبها', 'خلط الواجب', 'خلط واجبه', 'خلط واجبها', 'قلب الواجب', 'قلب واجبه', 'قلب واجبها', 'سكب الواجب', 'سكب واجبه', 'سكب واجبها', 'قطع الواجب', 'قطع واجبه', 'قطع واجبها', 'بشر الواجب', 'بشر واجبه', 'بشر واجبها', 'قشر الواجب', 'قشر واجبه', 'قشر واجبها', 'صفى الواجب', 'صفى واجبه', 'صفى واجبها', 'طحن الواجب', 'طحن واجبه', 'طحن واجبها', 'هرس الواجب', 'هرس واجبه', 'هرس واجبها', 'عصر الواجب', 'عصر واجبه', 'عصر واجبها', 'رش الواجب', 'رش واجبه', 'رش واجبها', 'حلب الواجب', 'حلب واجبه', 'حلب واجبها', 'كبس الواجب', 'كبس واجبه', 'كبس واجبها', 'ملح الواجب', 'ملح واجبه', 'ملح واجبها', 'زق الواجب', 'زق واجبه', 'زق واجبها', 'هز الواجب', 'هز واجبه', 'هز واجبها', 'ضغط الواجب', 'ضغط واجبه', 'ضغط واجبها', 'قرص الواجب', 'قرص واجبه', 'قرص واجبها', 'وكز الواجب', 'وكز واجبه', 'وكز واجبها', 'لوح الواجب', 'لوح واجبه', 'لوح واجبها', 'دور الواجب', 'دور واجبه', 'دور واجبها', 'لف الواجب', 'لف واجبه', 'لف واجبها', 'خبط الواجب', 'خبط واجبه', 'خبط واجبها', 'لمس الواجب', 'لمس واجبه', 'لمس واجبها', 'كسر الواجب', 'كسر واجبه', 'كسر واجبها', 'نضف الواجب', 'نضف واجبه', 'نضف واجبها', 'لبس الواجب', 'لبس واجبه', 'لبس واجبها', 'قلع الواجب', 'قلع واجبه', 'قلع واجبها', 'زحلق الواجب', 'زحلق واجبه', 'زحلق واجبها', 'جر الواجب', 'جر واجبه', 'جر واجبها', 'فتح الواجب', 'فتح واجبه', 'فتح واجبها', 'سكر الواجب', 'سكر واجبه', 'سكر واجبها', 'غلق الواجب', 'غلق واجبه', 'غلق واجبها', 'أغلق الواجب', 'أغلق واجبه', 'أغلق واجبها', 'دفع الواجب', 'دفع واجبه', 'دفع واجبها', 'سحب الواجب', 'سحب واجبه', 'سحب واجبها', 'رفع الواجب', 'رفع واجبه', 'رفع واجبها', 'حمل الواجب', 'حمل واجبه', 'حمل واجبها', 'رمى الواجب', 'رمى واجبه', 'رمى واجبها', 'شال الواجب', 'شال واجبه', 'شال واجبها', 'حط الواجب', 'حط واجبه', 'حط واجبها', 'طلع الواجب', 'طلع واجبه', 'طلع واجبها', 'دخل الواجب', 'دخل واجبه', 'دخل واجبها', 'خرج الواجب', 'خرج واجبه', 'خرج واجبها', 'جاب الواجب', 'جاب واجبه', 'جاب واجبها', 'خد الواجب', 'خد واجبه', 'خد واجبها', 'جرى الواجب', 'جرى واجبه', 'جرى واجبها', 'ركض الواجب', 'ركض واجبه', 'ركض واجبها', 'سابق الواجب', 'سابق واجبه', 'سابق واجبها', 'طارد الواجب', 'طارد واجبه', 'طارد واجبها', 'مشى الواجب', 'مشى واجبه', 'مشى واجبها', 'زحف الواجب', 'زحف واجبه', 'زحف واجبها', 'هرول الواجب', 'هرول واجبه', 'هرول واجبها', 'أسرع الواجب', 'أسرع واجبه', 'أسرع واجبها', 'تسلل الواجب', 'تسلل واجبه', 'تسلل واجبها', 'تجول الواجب', 'تجول واجبه', 'تجول واجبها', 'تنزه الواجب', 'تنزه واجبه', 'تنزه واجبها', 'تمشى الواجب', 'تمشى واجبه', 'تمشى واجبها', 'سار الواجب', 'سار واجبه', 'سار واجبها', 'خطا الواجب', 'خطا واجبه', 'خطا واجبها', 'انطلق الواجب', 'انطلق واجبه', 'انطلق واجبها', 'اندفع الواجب', 'اندفع واجبه', 'اندفع واجبها', 'طار الواجب', 'طار واجبه', 'طار واجبها', 'حلّق الواجب', 'حلّق واجبه', 'حلّق واجبها', 'حلق الواجب', 'حلق واجبه', 'حلق واجبها', 'رفرف الواجب', 'رفرف واجبه', 'رفرف واجبها', 'حوّم الواجب', 'حوّم واجبه', 'حوّم واجبها', 'حوم الواجب', 'حوم واجبه', 'حوم واجبها', 'تسلق الواجب', 'تسلق واجبه', 'تسلق واجبها', 'صعد الواجب', 'صعد واجبه', 'صعد واجبها', 'نزل الواجب', 'نزل واجبه', 'نزل واجبها', 'هبط الواجب', 'هبط واجبه', 'هبط واجبها', 'قفز الواجب', 'قفز واجبه', 'قفز واجبها', 'أبحر الواجب', 'أبحر واجبه', 'أبحر واجبها', 'جدف الواجب', 'جدف واجبه', 'جدف واجبها', 'غاص الواجب', 'غاص واجبه', 'غاص واجبها', 'سبح الواجب', 'سبح واجبه', 'سبح واجبها', 'طاف الواجب', 'طاف واجبه', 'طاف واجبها', 'رسا الواجب', 'رسا واجبه', 'رسا واجبها', 'أقلع الواجب', 'أقلع واجبه', 'أقلع واجبها', 'خاض الواجب', 'خاض واجبه', 'خاض واجبها', 'عبر الواجب', 'عبر واجبه', 'عبر واجبها', 'صاد الواجب', 'صاد واجبه', 'صاد واجبها', 'اصطاد الواجب', 'اصطاد واجبه', 'اصطاد واجبها', 'قنص الواجب', 'قنص واجبه', 'قنص واجبها', 'شبك الواجب', 'شبك واجبه', 'شبك واجبها', 'خطف الواجب', 'خطف واجبه', 'خطف واجبها', 'مسك الواجب', 'مسك واجبه', 'مسك واجبها', 'قبض الواجب', 'قبض واجبه', 'قبض واجبها', 'أسر الواجب', 'أسر واجبه', 'أسر واجبها', 'حبس الواجب', 'حبس واجبه', 'حبس واجبها', 'حصد الواجب', 'حصد واجبه', 'حصد واجبها', 'قطف الواجب', 'قطف واجبه', 'قطف واجبها', 'جمع الواجب', 'جمع واجبه', 'جمع واجبها', 'لم الواجب', 'لم واجبه', 'لم واجبها', 'زرع الواجب', 'زرع واجبه', 'زرع واجبها', 'روى الواجب', 'روى واجبه', 'روى واجبها', 'جز الواجب', 'جز واجبه', 'جز واجبها', 'حش الواجب', 'حش واجبه', 'حش واجبها', 'رعى الواجب', 'رعى واجبه', 'رعى واجبها', 'درس الواجب', 'درس واجبه', 'درس واجبها', 'نثر الواجب', 'نثر واجبه', 'نثر واجبها', 'بذر الواجب', 'بذر واجبه', 'بذر واجبها', 'حرث الواجب', 'حرث واجبه', 'حرث واجبها', 'سقى الواجب', 'سقى واجبه', 'سقى واجبها', 'كنس الواجب', 'كنس واجبه', 'كنس واجبها', 'مسح الواجب', 'مسح واجبه', 'مسح واجبها', 'نفض الواجب', 'نفض واجبه', 'نفض واجبها', 'شطف الواجب', 'شطف واجبه', 'شطف واجبها', 'دعك الواجب', 'دعك واجبه', 'دعك واجبها', 'نشف الواجب', 'نشف واجبه', 'نشف واجبها', 'مشط الواجب', 'مشط واجبه', 'مشط واجبها', 'رقع الواجب', 'رقع واجبه', 'رقع واجبها', 'غزل الواجب', 'غزل واجبه', 'غزل واجبها', 'صنفر الواجب', 'صنفر واجبه', 'صنفر واجبها', 'دق الواجب', 'دق واجبه', 'دق واجبها', 'سمكر الواجب', 'سمكر واجبه', 'سمكر واجبها', 'بيض الواجب', 'بيض واجبه', 'بيض واجبها', 'محر الواجب', 'محر واجبه', 'محر واجبها', 'بلط الواجب', 'بلط واجبه', 'بلط واجبها', 'حزم الواجب', 'حزم واجبه', 'حزم واجبها', 'كشف الواجب', 'كشف واجبه', 'كشف واجبها', 'نور الواجب', 'نور واجبه', 'نور واجبها', 'ضلم الواجب', 'ضلم واجبه', 'ضلم واجبها', 'سخن الواجب', 'سخن واجبه', 'سخن واجبها', 'برد الواجب', 'برد واجبه', 'برد واجبها', 'جمد الواجب', 'جمد واجبه', 'جمد واجبها', 'دوب الواجب', 'دوب واجبه', 'دوب واجبها', 'خرم الواجب', 'خرم واجبه', 'خرم واجبها', 'صقل الواجب', 'صقل واجبه', 'صقل واجبها', 'شحم الواجب', 'شحم واجبه', 'شحم واجبها', 'زيت الواجب', 'زيت واجبه', 'زيت واجبها', 'قفل الواجب', 'قفل واجبه', 'قفل واجبها', 'ثبت الواجب', 'ثبت واجبه', 'ثبت واجبها', 'نجر الواجب', 'نجر واجبه', 'نجر واجبها', 'غرز الواجب', 'غرز واجبه', 'غرز واجبها', 'نقش الواجب', 'نقش واجبه', 'نقش واجبها', 'صب الواجب', 'صب واجبه', 'صب واجبها', 'طرق الواجب', 'طرق واجبه', 'طرق واجبها', 'برشم الواجب', 'برشم واجبه', 'برشم واجبها', 'ختم الواجب', 'ختم واجبه', 'ختم واجبها', 'فكك الواجب', 'فكك واجبه', 'فكك واجبها', 'شد الواجب', 'شد واجبه', 'شد واجبها', 'رخى الواجب', 'رخى واجبه', 'رخى واجبها', 'سن الواجب', 'سن واجبه', 'سن واجبها', 'حيك الواجب', 'حيك واجبه', 'حيك واجبها', 'لصق الواجب', 'لصق واجبه', 'لصق واجبها', 'نحت الواجب', 'نحت واجبه', 'نحت واجبها', 'جدل الواجب', 'جدل واجبه', 'جدل واجبها', 'لحم الواجب', 'لحم واجبه', 'لحم واجبها', 'ثقب الواجب', 'ثقب واجبه', 'ثقب واجبها', 'نظف الواجب', 'نظف واجبه', 'نظف واجبها', 'غسل الواجب', 'غسل واجبه', 'غسل واجبها', 'جفف الواجب', 'جفف واجبه', 'جفف واجبها', 'كوى الواجب', 'كوى واجبه', 'كوى واجبها', 'خيط الواجب', 'خيط واجبه', 'خيط واجبها', 'طرز الواجب', 'طرز واجبه', 'طرز واجبها', 'نسج الواجب', 'نسج واجبه', 'نسج واجبها', 'صبغ الواجب', 'صبغ واجبه', 'صبغ واجبها', 'نشر الواجب', 'نشر واجبه', 'نشر واجبها', 'علق الواجب', 'علق واجبه', 'علق واجبها', 'همهم الواجب', 'همهم واجبه', 'همهم واجبها', 'همهمت الواجب', 'همهمت واجبه', 'همهمت واجبها', 'صفر الواجب', 'صفر واجبه', 'صفر واجبها', 'صفرت الواجب', 'صفرت واجبه', 'صفرت واجبها', 'صفق الواجب', 'صفق واجبه', 'صفق واجبها', 'صفقت الواجب', 'صفقت واجبه', 'صفقت واجبها', 'رقص الواجب', 'رقص واجبه', 'رقص واجبها', 'رقصت الواجب', 'رقصت واجبه', 'رقصت واجبها', 'قرأ الواجب', 'قرأ واجبه', 'قرأ واجبها', 'قرأت الواجب', 'قرأت واجبه', 'قرأت واجبها', 'حفظ الواجب', 'حفظ واجبه', 'حفظ واجبها', 'حفظت الواجب', 'حفظت واجبه', 'حفظت واجبها', 'ذاكر الواجب', 'ذاكر واجبه', 'ذاكر واجبها', 'ذاكرت الواجب', 'ذاكرت واجبه', 'ذاكرت واجبها', 'راجع الواجب', 'راجع واجبه', 'راجع واجبها', 'راجعت الواجب', 'راجعت واجبه', 'راجعت واجبها', 'سلم الواجب', 'سلم واجبه', 'سلم واجبها', 'سلمت الواجب', 'سلمت واجبه', 'سلمت واجبها', 'قدم الواجب', 'قدم واجبه', 'قدم واجبها', 'قدمت الواجب', 'قدمت واجبه', 'قدمت واجبها', 'عرض الواجب', 'عرض واجبه', 'عرض واجبها', 'عرضت الواجب', 'عرضت واجبه', 'عرضت واجبها', 'شرح الواجب', 'شرح واجبه', 'شرح واجبها', 'شرحت الواجب', 'شرحت واجبه', 'شرحت واجبها', 'رتل الواجب', 'رتل واجبه', 'رتل واجبها', 'رتلت الواجب', 'رتلت واجبه', 'رتلت واجبها', 'دندن الواجب', 'دندن واجبه', 'دندن واجبها', 'لحن الواجب', 'لحن واجبه', 'لحن واجبها', 'عزف الواجب', 'عزف واجبه', 'عزف واجبها', 'رسم الواجب', 'رسم واجبه', 'رسم واجبها', 'لون الواجب', 'لون واجبه', 'لون واجبها', 'صمم الواجب', 'صمم واجبه', 'صمم واجبها', 'ناقش الواجب', 'ناقش واجبه', 'ناقش واجبها', 'ترجم الواجب', 'ترجم واجبه', 'ترجم واجبها', 'حلل الواجب', 'حلل واجبه', 'حلل واجبها', 'ارتجل الواجب', 'ارتجل واجبه', 'ارتجل واجبها', 'ارتجلت الواجب', 'ارتجلت واجبه', 'ارتجلت واجبها', 'قلد الواجب', 'قلد واجبه', 'قلد واجبها', 'قلدت الواجب', 'قلدت واجبه', 'قلدت واجبها', 'حاكى الواجب', 'حاكى واجبه', 'حاكى واجبها', 'أنشد الواجب', 'أنشد واجبه', 'أنشد واجبها', 'غنى الواجب', 'غنى واجبه', 'غنى واجبها', 'أدى واجبه', 'أدى واجبها', 'أدت الواجب', 'أدت واجبه', 'أدت واجبها', 'مثل الواجب', 'مثل واجبه', 'مثل واجبها', 'مثلت الواجب', 'مثلت واجبه', 'مثلت واجبها', 'نفذ الواجب', 'نفذ واجبه', 'نفذ واجبها', 'جسد الواجب', 'جسد واجبه', 'جسد واجبها', 'أظهر واجبه', 'أظهر واجبها', 'أظهرت الواجب', 'أظهرت واجبه', 'أظهرت واجبها', 'ظهر الواجب', 'عرض واجبه', 'عرض واجبها', 'عرضت الواجب', 'عرضت واجبه', 'عرضت واجبها', 'قدم واجبه', 'قدم واجبها', 'قدمت الواجب', 'قدمت واجبه', 'قدمت واجبها', 'بين الواجب', 'بين واجبه', 'بين واجبها', 'بينت الواجب', 'بينت واجبه', 'بينت واجبها', 'أوضح واجبه', 'أوضح واجبها', 'أوضحت الواجب', 'أوضحت واجبه', 'أوضحت واجبها', 'وضح الواجب', 'فسر الواجب', 'شرح واجبه', 'شرح واجبها', 'شرحت الواجب', 'شرحت واجبها', 'وضح واجبه', 'وضح واجبها', 'وضحت الواجب', 'وضحت واجبه', 'وضحت واجبها', 'فسر واجبه', 'فسر واجبها', 'فسرت الواجب', 'فسرت واجبه', 'فسرت واجبها', 'لخص واجبه', 'لخص واجبها', 'لخصت الواجب', 'لخصت واجبه', 'لخصت واجبها', 'لخص الواجب', 'أوجز واجبه', 'اختصر واجبه', 'راجع واجبه', 'راجع واجبها', 'راجعت الواجب', 'حفظت واجبه', 'استظهرت واجبه', 'استظهرت واجبها', 'اتمرنت على واجبه', 'اتمرنت على واجبها', 'تمرنت على واجبه', 'تمرنت على واجبها', 'اتدربت على واجبه', 'اتدربت على واجبها', 'اشتغلت على واجبه', 'غطيت واجبه', 'علمت واجبه', 'شرحت واجبه', 'راجعت واجبه', 'تدربت على واجبه', 'ناقشت واجبه', 'تعلمت واجبه', 'yes', 'true', 'done', 'completed', 'نعم', 'أيوه', 'ايوه', 'تم', 'تم عمله', 'ja', '✓', '✔', '1', 'erledigt', 'gemacht', '✅', '✔️', 'fertig', 'abgeschlossen', 'complete', 'حلها', 'عملها', 'عملته', 'خلصها', 'خلصه', 'abgegeben', 'eingereicht', 'أنجزها', 'أنهاها', 'كملها', 'سلمها', 'بعتها', 'أتمها', 'أكملها', 'كتبها', 'حل الواجب', 'أنهاه', 'عمله', 'أنجزه', 'خلص', 'أنهى', 'أنجز', 'كتب', 'حل', 'سلم', 'بعت', 'finished', 'submitted', 'راجع', 'ذاكر', 'حفظ', 'قرأ', 'جهز', 'راجعها', 'ذاكرها', 'حفظها', 'reviewed', 'practiced', 'studied', 'prepared', 'أكمل', 'عمل', 'done it', 'أنجزت', 'عملت', 'خلصت', 'كتبت', 'حليت', 'سلمت', 'finished it', 'did it', 'completed it', 'fertig gemacht', 'abgehakt', 'تم الانتهاء', 'أنهيت', 'كملت', 'أنجزتها', 'عملتها', 'خلصتها', 'كتبتها', 'حليتها', 'سلمتها', 'أنهيتها', 'كملتها', 'all done', 'تم إنجازه', 'عملت الواجب', 'خلصت الواجب', 'أنجزت الواجب', 'كتبت الواجب', 'حليت الواجب', 'سلمت الواجب', 'ذاكرت الدرس', 'راجعت الدرس', 'كملت الواجب', 'أنهيت الواجب', 'حفظت الدرس', 'قرأت الدرس', 'تم حل الواجب', 'الواجب خلص', 'finished homework', 'did the homework', 'hausaufgabe gemacht', 'hausaufgabe erledigt', 'الواجب اتحل', 'حل الواجب كله', 'كتب الواجب', 'عمل الواجب كامل', 'homework completed', 'homework finished', 'completed the homework', 'hausaufgabe fertig', 'hausaufgabe abgeschlossen', 'خلص الواجب', 'أنجز الواجب', 'homework done', 'عمل الواجب', 'الواجب اتعمل', 'عمل الواجب كله', 'الواجب معمول', 'كمل الواجب', 'الواجب كامل', 'أنهى الواجب', 'أنجز الواجب كله', 'الواجب خلصان', 'كتب الواجب كله', 'خلص واجبه', 'أنهت الواجب', 'كملت الواجب كله', 'خلصت واجبها', 'أنجزت واجبها', 'كتبت واجبها', 'عملت واجبها', 'الواجب خلص كله', 'سلمت واجبها', 'حليت واجبها', 'كملت واجبها', 'أنهت واجبها', 'راجعت واجبها', 'ذاكرت واجبها', 'الواجب اتعمل كله', 'حفظت واجبها', 'قرأت واجبها', 'جهزت واجبها', 'بعتت واجبها', 'أنجزت واجبها', 'الواجب اتكتب كله', 'درست واجبها', 'أتمت واجبها', 'أكملت واجبها', 'الواجب اتذاكر كله', 'الواجب اتراجع كله', 'الواجب اتدرس كله', 'درست الواجب', 'أتمت الواجب', 'أكملت الواجب', 'الواجب اتذاكر بالكامل', 'الواجب اتراجع بالكامل', 'الواجب اتدرس بالكامل', 'درست واجبه', 'أتمت واجبه', 'أكملت واجبه', 'الواجب اتذاكر تماما', 'الواجب اتراجع تماما', 'الواجب اتدرس تماما', 'درست تمارين الواجب', 'أخدت واجبه'] /* R76 */ /* R75 */ /* R74 */ /* R73 */ /* R72 */ /* R71 */ /* R70 */ /* R69 */ /* R68 */ /* R67 */ /* R66 */ /* R65 */ /* R64 */ /* R63 */ /* R62 */ /* R60 feminine-object/all done; R59; R58; R57 */ .includes(hw46)) parts.push('الواجب السابق: تم'); // R52; R51
  else if (hwNo164 || hwNo163 || hwNo162 || hwNo161 || hwNo160 || hwNo159 || hwNo158 || hwNo157 || hwNo156 || hwNo155 || hwNo154 || hwNo153 || hwNo152 || hwNo151 || hwNo150 || hwNo149 || hwNo148 || hwNo147 || hwNo146 || hwNo118 || hwNo128 || hwNo129 || hwNo130 || hwNo131 || hwNo132 || hwNo133 || hwNo134 || hwNo135 || hwNo136 || hwNo137 || hwNo138 || hwNo139 || hwNo140 || hwNo141 || hwNo142 || hwNo143 || hwNo144 || hwNo145 || ['ما قابلش واجبه', 'ما قابلش واجبها', 'لسه ما قابلتش الواجب', 'لسه ما قابلتش واجبه', 'ما ودعش واجبه', 'ما ودعش واجبها', 'لسه ما ودعتش الواجب', 'لسه ما ودعتش واجبه', 'ما استقبلش واجبه', 'ما استقبلش واجبها', 'لسه ما استقبلتش الواجب', 'لسه ما استقبلتش واجبه', 'ما حضنش واجبه', 'ما حضنش واجبها', 'لسه ما حضنتش الواجب', 'لسه ما حضنتش واجبه', 'ما باسش واجبه', 'ما باسش واجبها', 'لسه ما بوستش الواجب', 'لسه ما بوستش واجبه', 'ما شجعش واجبه', 'ما شجعش واجبها', 'لسه ما شجعتش الواجب', 'لسه ما شجعتش واجبه', 'ما كافأش واجبه', 'ما كافأش واجبها', 'لسه ما كافأتش الواجب', 'لسه ما كافأتش واجبه', 'ما سامحش واجبه', 'ما سامحش واجبها', 'لسه ما سامحتش الواجب', 'لسه ما سامحتش واجبه', 'ما لطشش واجبه', 'ما لطشش واجبها', 'لسه ما لطشتش الواجب', 'لسه ما لطشتش واجبه', 'ما ضربش واجبه', 'ما ضربش واجبها', 'لسه ما ضربتش الواجب', 'لسه ما ضربتش واجبه', 'ما شتمش واجبه', 'ما شتمش واجبها', 'لسه ما شتمتش الواجب', 'لسه ما شتمتش واجبه', 'ما زعقش واجبه', 'ما زعقش واجبها', 'لسه ما زعقتش الواجب', 'لسه ما زعقتش واجبه', 'ما ناداش واجبه', 'ما ناداش واجبها', 'لسه ما نادتش الواجب', 'لسه ما نادتش واجبه', 'ما سألش واجبه', 'ما سألش واجبها', 'لسه ما سألتش الواجب', 'لسه ما سألتش واجبه', 'ما جاوبش واجبه', 'ما جاوبش واجبها', 'لسه ما جاوبتش الواجب', 'لسه ما جاوبتش واجبه', 'ما كلمش واجبه', 'ما كلمش واجبها', 'لسه ما كلمتش الواجب', 'لسه ما كلمتش واجبه', 'ما رفسش واجبه', 'ما رفسش واجبها', 'لسه ما رفستش الواجب', 'لسه ما رفستش واجبه', 'ما عضش واجبه', 'ما عضش واجبها', 'لسه ما عضتش الواجب', 'لسه ما عضتش واجبه', 'ما خربشش واجبه', 'ما خربشش واجبها', 'لسه ما خربشتش الواجب', 'لسه ما خربشتش واجبه', 'ما حكش واجبه', 'ما حكش واجبها', 'لسه ما حكتش الواجب', 'لسه ما حكتش واجبه', 'ما هرشش واجبه', 'ما هرشش واجبها', 'لسه ما هرشتش الواجب', 'لسه ما هرشتش واجبه', 'ما دغدغش واجبه', 'ما دغدغش واجبها', 'لسه ما دغدغتش الواجب', 'لسه ما دغدغتش واجبه', 'ما زغزغش واجبه', 'ما زغزغش واجبها', 'لسه ما زغزغتش الواجب', 'لسه ما زغزغتش واجبه', 'ما نكشش واجبه', 'ما نكشش واجبها', 'لسه ما نكشتش الواجب', 'لسه ما نكشتش واجبه', 'ما زقش واجبه', 'ما زقش واجبها', 'لسه ما زقتش الواجب', 'لسه ما زقتش واجبه', 'ما هزش واجبه', 'ما هزش واجبها', 'لسه ما هزتش الواجب', 'لسه ما هزتش واجبه', 'ما ضغطش واجبه', 'ما ضغطش واجبها', 'لسه ما ضغطتش الواجب', 'لسه ما ضغطتش واجبه', 'ما قرصش واجبه', 'ما قرصش واجبها', 'لسه ما قرصتش الواجب', 'لسه ما قرصتش واجبه', 'ما وكزش واجبه', 'ما وكزش واجبها', 'لسه ما وكزتش الواجب', 'لسه ما وكزتش واجبه', 'ما لوحش واجبه', 'ما لوحش واجبها', 'لسه ما لوحتش الواجب', 'لسه ما لوحتش واجبه', 'ما دورش واجبه', 'ما دورش واجبها', 'لسه ما دورتش الواجب', 'لسه ما دورتش واجبه', 'ما لفش واجبه', 'ما لفش واجبها', 'لسه ما لفتش الواجب', 'لسه ما لفتش واجبه', 'ما خبطش واجبه', 'ما خبطش واجبها', 'لسه ما خبطتش الواجب', 'لسه ما خبطتش واجبه', 'ما لمسش واجبه', 'ما لمسش واجبها', 'لسه ما لمستش الواجب', 'لسه ما لمستش واجبه', 'ما كسرش واجبه', 'ما كسرش واجبها', 'لسه ما كسرتش الواجب', 'لسه ما كسرتش واجبه', 'ما نضفش واجبه', 'ما نضفش واجبها', 'لسه ما نضفتش الواجب', 'لسه ما نضفتش واجبه', 'ما لبسش واجبه', 'ما لبسش واجبها', 'لسه ما لبستش الواجب', 'لسه ما لبستش واجبه', 'ما قلعش واجبه', 'ما قلعش واجبها', 'لسه ما قلعتش الواجب', 'لسه ما قلعتش واجبه', 'ما زحلقش واجبه', 'ما زحلقش واجبها', 'لسه ما زحلقتش الواجب', 'لسه ما زحلقتش واجبه', 'ما جرش واجبه', 'ما جرش واجبها', 'لسه ما جرتش الواجب', 'لسه ما جرتش واجبه', 'ما فتحش واجبه', 'ما فتحش واجبها', 'لسه ما فتحتش الواجب', 'لسه ما فتحتش واجبه', 'ما سكرش واجبه', 'ما سكرش واجبها', 'لسه ما سكرتش الواجب', 'لسه ما سكرتش واجبه', 'ما غلقش واجبه', 'ما غلقش واجبها', 'لسه ما غلقتش الواجب', 'لسه ما غلقتش واجبه', 'ما دفعش واجبه', 'ما دفعش واجبها', 'لسه ما دفعتش الواجب', 'لسه ما دفعتش واجبه', 'ما سحبش واجبه', 'ما سحبش واجبها', 'لسه ما سحبتش الواجب', 'لسه ما سحبتش واجبه', 'ما رفعش واجبه', 'ما رفعش واجبها', 'لسه ما رفعتش الواجب', 'لسه ما رفعتش واجبه', 'ما حملش واجبه', 'ما حملش واجبها', 'لسه ما حملتش الواجب', 'لسه ما حملتش واجبه', 'ما رماش واجبه', 'ما رماش واجبها', 'لسه ما رميتش الواجب', 'لسه ما رميتش واجبه', 'ما شالش واجبه', 'ما شالش واجبها', 'لسه ما شلتش الواجب', 'لسه ما شلتش واجبه', 'ما حطش واجبه', 'ما حطش واجبها', 'لسه ما حطتش الواجب', 'لسه ما حطتش واجبه', 'ما جراش واجبه', 'ما جراش واجبها', 'لسه ما جريتش الواجب', 'لسه ما جريتش واجبه', 'ما ركضش واجبه', 'ما ركضش واجبها', 'لسه ما ركضتش الواجب', 'لسه ما ركضتش واجبه', 'ما سابقش واجبه', 'ما سابقش واجبها', 'لسه ما سابقتش الواجب', 'لسه ما سابقتش واجبه', 'ما طاردش واجبه', 'ما طاردش واجبها', 'لسه ما طاردتش الواجب', 'لسه ما طاردتش واجبه', 'ما مشاش واجبه', 'ما مشاش واجبها', 'لسه ما مشيتش الواجب', 'لسه ما مشيتش واجبه', 'ما زحفش واجبه', 'ما زحفش واجبها', 'لسه ما زحفتش الواجب', 'لسه ما زحفتش واجبه', 'ما هرولش واجبه', 'ما هرولش واجبها', 'لسه ما هرولتش الواجب', 'لسه ما هرولتش واجبه', 'ما تسللش واجبه', 'ما تسللش واجبها', 'لسه ما تسللتش الواجب', 'لسه ما تسللتش واجبه', 'ما تجولش واجبه', 'ما تجولش واجبها', 'لسه ما تجولتش الواجب', 'لسه ما تجولتش واجبه', 'ما سارش واجبه', 'ما سارش واجبها', 'لسه ما سرتش الواجب', 'لسه ما سرتش واجبه', 'ما طارش واجبه', 'ما طارش واجبها', 'لسه ما طرتش الواجب', 'لسه ما طرتش واجبه', 'ما حلقش واجبه', 'ما حلقش واجبها', 'لسه ما حلقتش الواجب', 'لسه ما حلقتش واجبه', 'ما رفرفش واجبه', 'ما رفرفش واجبها', 'لسه ما رفرفتش الواجب', 'لسه ما رفرفتش واجبه', 'ما صعدش واجبه', 'ما صعدش واجبها', 'لسه ما صعدتش الواجب', 'لسه ما صعدتش واجبه', 'ما نزلش واجبه', 'ما نزلش واجبها', 'لسه ما نزلتش الواجب', 'لسه ما نزلتش واجبه', 'ما هبطش واجبه', 'ما هبطش واجبها', 'لسه ما هبطتش الواجب', 'لسه ما هبطتش واجبه', 'ما قفزش واجبه', 'ما قفزش واجبها', 'لسه ما قفزتش الواجب', 'لسه ما قفزتش واجبه', 'ما أبحرش واجبه', 'ما أبحرش واجبها', 'لسه ما أبحرتش الواجب', 'لسه ما أبحرتش واجبه', 'ما جدفش واجبه', 'ما جدفش واجبها', 'لسه ما جدفتش الواجب', 'لسه ما جدفتش واجبه', 'ما غاصش واجبه', 'ما غاصش واجبها', 'لسه ما غصتش الواجب', 'لسه ما غصتش واجبه', 'ما سبحش واجبه', 'ما سبحش واجبها', 'لسه ما سبحتش الواجب', 'لسه ما سبحتش واجبه', 'ما طافش واجبه', 'ما طافش واجبها', 'لسه ما طفتش الواجب', 'لسه ما طفتش واجبه', 'ما رساش واجبه', 'ما رساش واجبها', 'لسه ما رسيتش الواجب', 'لسه ما رسيتش واجبه', 'ما أقلعش واجبه', 'ما أقلعش واجبها', 'لسه ما أقلعتش الواجب', 'لسه ما أقلعتش واجبه', 'ما خاضش واجبه', 'ما خاضش واجبها', 'لسه ما خضتش الواجب', 'لسه ما خضتش واجبه', 'ما عبرش واجبه', 'ما عبرش واجبها', 'لسه ما عبرتش الواجب', 'لسه ما عبرتش واجبه', 'ما صادش واجبه', 'ما صادش واجبها', 'لسه ما صادتش الواجب', 'لسه ما صادتش واجبه', 'ما اصطادش واجبه', 'ما اصطادش واجبها', 'لسه ما اصطدتش الواجب', 'لسه ما اصطدتش واجبه', 'ما قنصش واجبه', 'ما قنصش واجبها', 'لسه ما قنصتش الواجب', 'لسه ما قنصتش واجبه', 'ما شبكش واجبه', 'ما شبكش واجبها', 'لسه ما شبكتش الواجب', 'لسه ما شبكتش واجبه', 'ما خطفش واجبه', 'ما خطفش واجبها', 'لسه ما خطفتش الواجب', 'لسه ما خطفتش واجبه', 'ما مسكش واجبه', 'ما مسكش واجبها', 'لسه ما مسكتش الواجب', 'لسه ما مسكتش واجبه', 'ما قبضش واجبه', 'ما قبضش واجبها', 'لسه ما قبضتش الواجب', 'لسه ما قبضتش واجبه', 'ما أسرش واجبه', 'ما أسرش واجبها', 'لسه ما أسرتش الواجب', 'لسه ما أسرتش واجبه', 'ما حبسش واجبه', 'ما حبسش واجبها', 'لسه ما حبستش الواجب', 'لسه ما حبستش واجبه', 'ما حصدش واجبه', 'ما حصدش واجبها', 'لسه ما حصدتش الواجب', 'لسه ما حصدتش واجبه', 'ما قطفش واجبه', 'ما قطفش واجبها', 'لسه ما قطفتش الواجب', 'لسه ما قطفتش واجبه', 'ما جمعش واجبه', 'ما جمعش واجبها', 'لسه ما جمعتش الواجب', 'لسه ما جمعتش واجبه', 'ما لمش واجبه', 'ما لمش واجبها', 'لسه ما لمتش الواجب', 'لسه ما لمتش واجبه', 'ما زرعش واجبه', 'ما زرعش واجبها', 'لسه ما زرعتش الواجب', 'لسه ما زرعتش واجبه', 'ما رواش واجبه', 'ما رواش واجبها', 'لسه ما روتش الواجب', 'لسه ما روتش واجبه', 'ما جزش واجبه', 'ما جزش واجبها', 'لسه ما جزتش الواجب', 'لسه ما جزتش واجبه', 'ما حشش واجبه', 'ما حشش واجبها', 'لسه ما حشتش الواجب', 'لسه ما حشتش واجبه', 'ما رعاش واجبه', 'ما رعاش واجبها', 'لسه ما رعيتش الواجب', 'لسه ما رعيتش واجبه', 'ما درسش واجبه', 'ما درسش واجبها', 'ما نثرش واجبه', 'ما نثرش واجبها', 'لسه ما نثرتش الواجب', 'لسه ما نثرتش واجبه', 'ما بذرش واجبه', 'ما بذرش واجبها', 'لسه ما بذرتش الواجب', 'لسه ما بذرتش واجبه', 'ما حرثش واجبه', 'ما حرثش واجبها', 'لسه ما حرثتش الواجب', 'لسه ما حرثتش واجبه', 'ما سقاش واجبه', 'ما سقاش واجبها', 'لسه ما سقتش الواجب', 'لسه ما سقتش واجبه', 'ما عدش واجبه', 'ما عدش واجبها', 'لسه ما عدتش الواجب', 'لسه ما عدتش واجبه', 'ما قاسش واجبه', 'ما قاسش واجبها', 'لسه ما قاستش الواجب', 'لسه ما قاستش واجبه', 'ما وزنش واجبه', 'ما وزنش واجبها', 'لسه ما وزنتش الواجب', 'لسه ما وزنتش واجبه', 'ما خلطش واجبه', 'ما خلطش واجبها', 'لسه ما خلطتش الواجب', 'لسه ما خلطتش واجبه', 'ما قلبش واجبه', 'ما قلبش واجبها', 'لسه ما قلبتش الواجب', 'لسه ما قلبتش واجبه', 'ما سكبش واجبه', 'ما سكبش واجبها', 'لسه ما سكبتش الواجب', 'لسه ما سكبتش واجبه', 'ما عجنش واجبه', 'ما عجنش واجبها', 'لسه ما عجنتش الواجب', 'لسه ما عجنتش واجبه', 'ما فردش واجبه', 'ما فردش واجبها', 'لسه ما فردتش الواجب', 'لسه ما فردتش واجبه', 'ما قطعش واجبه', 'ما قطعش واجبها', 'لسه ما قطعتش الواجب', 'لسه ما قطعتش واجبه', 'ما بشرش واجبه', 'ما بشرش واجبها', 'لسه ما بشرتش الواجب', 'لسه ما بشرتش واجبه', 'ما قشرش واجبه', 'ما قشرش واجبها', 'لسه ما قشرتش الواجب', 'لسه ما قشرتش واجبه', 'ما صفاش واجبه', 'ما صفاش واجبها', 'لسه ما صفتش الواجب', 'لسه ما صفتش واجبه', 'ما طحنش واجبه', 'ما طحنش واجبها', 'لسه ما طحنتش الواجب', 'لسه ما طحنتش واجبه', 'ما هرسش واجبه', 'ما هرسش واجبها', 'لسه ما هرستش الواجب', 'لسه ما هرستش واجبه', 'ما عصرش واجبه', 'ما عصرش واجبها', 'لسه ما عصرتش الواجب', 'لسه ما عصرتش واجبه', 'ما رشش واجبه', 'ما رشش واجبها', 'لسه ما رشتش الواجب', 'لسه ما رشتش واجبه', 'ما حلبش واجبه', 'ما حلبش واجبها', 'لسه ما حلبتش الواجب', 'لسه ما حلبتش واجبه', 'ما كبسش واجبه', 'ما كبسش واجبها', 'لسه ما كبستش الواجب', 'لسه ما كبستش واجبه', 'ما ملحش واجبه', 'ما ملحش واجبها', 'لسه ما ملحتش الواجب', 'لسه ما ملحتش واجبه', 'ما كنسش واجبه', 'ما كنسش واجبها', 'لسه ما كنستش الواجب', 'لسه ما كنستش واجبه', 'ما مسحش واجبه', 'ما مسحش واجبها', 'لسه ما مسحتش الواجب', 'لسه ما مسحتش واجبه', 'ما نفضش واجبه', 'ما نفضش واجبها', 'لسه ما نفضتش الواجب', 'لسه ما نفضتش واجبه', 'ما شطفش واجبه', 'ما شطفش واجبها', 'لسه ما شطفتش الواجب', 'لسه ما شطفتش واجبه', 'ما دعكش واجبه', 'ما دعكش واجبها', 'لسه ما دعكتش الواجب', 'لسه ما دعكتش واجبه', 'ما نشفش واجبه', 'ما نشفش واجبها', 'لسه ما نشفتش الواجب', 'لسه ما نشفتش واجبه', 'ما مشطش واجبه', 'ما مشطش واجبها', 'لسه ما مشطتش الواجب', 'لسه ما مشطتش واجبه', 'ما رقعش واجبه', 'ما رقعش واجبها', 'لسه ما رقعتش الواجب', 'لسه ما رقعتش واجبه', 'ما غزلش واجبه', 'ما غزلش واجبها', 'لسه ما غزلتش الواجب', 'لسه ما غزلتش واجبه', 'ما صنفرش واجبه', 'ما صنفرش واجبها', 'لسه ما صنفرتش الواجب', 'لسه ما صنفرتش واجبه', 'ما دقش واجبه', 'ما دقش واجبها', 'لسه ما دقتش الواجب', 'لسه ما دقتش واجبه', 'ما سمكرش واجبه', 'ما سمكرش واجبها', 'لسه ما سمكرتش الواجب', 'لسه ما سمكرتش واجبه', 'ما بيضش واجبه', 'ما بيضش واجبها', 'لسه ما بيضتش الواجب', 'لسه ما بيضتش واجبه', 'ما محرش واجبه', 'ما محرش واجبها', 'لسه ما محرتش الواجب', 'لسه ما محرتش واجبه', 'ما بلطش واجبه', 'ما بلطش واجبها', 'لسه ما بلطتش الواجب', 'لسه ما بلطتش واجبه', 'ما حزمش واجبه', 'ما حزمش واجبها', 'لسه ما حزمتش الواجب', 'لسه ما حزمتش واجبه', 'ما كشفش واجبه', 'ما كشفش واجبها', 'لسه ما كشفتش الواجب', 'لسه ما كشفتش واجبه', 'ما نورش واجبه', 'ما نورش واجبها', 'لسه ما نورتش الواجب', 'لسه ما نورتش واجبه', 'ما ضلمش واجبه', 'ما ضلمش واجبها', 'لسه ما ضلمتش الواجب', 'لسه ما ضلمتش واجبه', 'ما سخنش واجبه', 'ما سخنش واجبها', 'لسه ما سخنتش الواجب', 'لسه ما سخنتش واجبه', 'ما بردش واجبه', 'ما بردش واجبها', 'لسه ما بردتش الواجب', 'لسه ما بردتش واجبه', 'ما جمدش واجبه', 'ما جمدش واجبها', 'لسه ما جمدتش الواجب', 'لسه ما جمدتش واجبه', 'ما دوبش واجبه', 'ما دوبش واجبها', 'لسه ما دوبتش الواجب', 'لسه ما دوبتش واجبه', 'ما خرمش واجبه', 'ما خرمش واجبها', 'لسه ما خرمتش الواجب', 'لسه ما خرمتش واجبه', 'ما صقلش واجبه', 'ما صقلش واجبها', 'لسه ما صقلتش الواجب', 'لسه ما صقلتش واجبه', 'ما شحمش واجبه', 'ما شحمش واجبها', 'لسه ما شحمتش الواجب', 'لسه ما شحمتش واجبه', 'ما زيتش واجبه', 'ما زيتش واجبها', 'لسه ما زيتتش الواجب', 'لسه ما زيتتش واجبه', 'ما قفلش واجبه', 'ما قفلش واجبها', 'لسه ما قفلتش الواجب', 'لسه ما قفلتش واجبه', 'ما ثبتش واجبه', 'ما ثبتش واجبها', 'لسه ما ثبتتش الواجب', 'لسه ما ثبتتش واجبه', 'ما نجرش واجبه', 'ما نجرش واجبها', 'لسه ما نجرتش الواجب', 'لسه ما نجرتش واجبه', 'ما غرزش واجبه', 'ما غرزش واجبها', 'لسه ما غرزتش الواجب', 'لسه ما غرزتش واجبه', 'ما نقشش واجبه', 'ما نقشش واجبها', 'لسه ما نقشتش الواجب', 'ما صبش واجبه', 'ما صبش واجبها', 'لسه ما صبتش الواجب', 'ما طرقش واجبه', 'ما طرقش واجبها', 'لسه ما طرقتتش الواجب', 'ما برشمش واجبه', 'ما برشمش واجبها', 'لسه ما برشمتش الواجب', 'لسه ما ختمتش الواجب', 'لسه ما ختمتش واجبه', 'ما ختمش واجبه', 'لسه ما فككتش الواجب', 'لسه ما فككتش واجبه', 'ما فككش واجبه', 'ما شدش واجبه', 'ما شدش واجبها', 'لسه ما شدتش الواجب', 'لسه ما رخيتش الواجب', 'لسه ما رخيتش واجبه', 'ما رخاش واجبه', 'ما سنش واجبه', 'ما سنش واجبها', 'لسه ما سنتش الواجب', 'ما حيكش واجبه', 'ما حيكش واجبها', 'لسه ما حيكتش الواجب', 'لسه ما لصقتش الواجب', 'لسه ما لصقتش واجبه', 'ما لصقش واجبه', 'ما رسمش واجبه', 'ما رسمش واجبها', 'لسه ما لونتش الواجب', 'لسه ما لونتش واجبه', 'ما لونش واجبه', 'ما نحتش واجبه', 'ما نحتش واجبها', 'لسه ما جدلتش الواجب', 'لسه ما جدلتش واجبه', 'ما جدلش واجبه', 'ما لحمش واجبه', 'ما لحمش واجبها', 'لسه ما ثقبتش الواجب', 'لسه ما ثقبتش واجبه', 'ما ثقبش واجبه', 'ما طبخش واجبه', 'ما طبخش واجبها', 'لسه ما طبختش الواجب', 'لسه ما خبزتش الواجب', 'لسه ما خبزتش واجبه', 'ما خبزش واجبه', 'ما قلاش واجبه', 'ما قلاش واجبها', 'لسه ما قليتش الواجب', 'لسه ما سلقتش الواجب', 'لسه ما سلقتش واجبه', 'ما سلقش واجبه', 'ما شواش واجبه', 'ما شواش واجبها', 'لسه ما شويتش الواجب', 'لسه ما حمصتش الواجب', 'لسه ما حمصتش واجبه', 'ما حمصش واجبه', 'ما نظفش واجبه', 'ما نظفش واجبها', 'لسه ما نظفتش الواجب', 'لسه ما نظفتش واجبه', 'ما غسلش واجبه', 'ما غسلش واجبها', 'لسه ما غسلتش الواجب', 'لسه ما غسلتش واجبه', 'ما جففش واجبه', 'ما جففش واجبها', 'لسه ما جففتش الواجب', 'لسه ما جففتش واجبه', 'ما طرزش واجبه', 'ما طرزش واجبها', 'لسه ما طرزتش الواجب', 'لسه ما طرزتش واجبه', 'ما صبغش واجبه', 'ما صبغش واجبها', 'لسه ما صبغتش الواجب', 'لسه ما صبغتش واجبه', 'ما علقش واجبه', 'ما علقش واجبها', 'لسه ما علقتش الواجب', 'لسه ما علقتش واجبه', 'ما خيطش واجبه', 'ما خيطش واجبها', 'لسه ما خيطتش الواجب', 'لسه ما خيطتش واجبه', 'ما نسجش واجبه', 'ما نسجش واجبها', 'لسه ما نسجتش الواجب', 'لسه ما نسجتش واجبه', 'ما نشرش واجبه', 'ما نشرش واجبها', 'لسه ما نشرتش الواجب', 'لسه ما نشرتش واجبه', 'ما صلحش واجبه', 'ما صلحش واجبها', 'لسه ما صلحتش الواجب', 'لسه ما صلحتش واجبه', 'ما لمعش واجبه', 'ما لمعش واجبها', 'لسه ما لمعتش الواجب', 'لسه ما لمعتش واجبه', 'ما لزقش واجبه', 'ما لزقش واجبها', 'لسه ما لزقتش الواجب', 'لسه ما لزقتش واجبه', 'ما زينش واجبه', 'ما زينش واجبها', 'لسه ما زينتش الواجب', 'لسه ما زينتش واجبه', 'ما طواش واجبه', 'ما طواش واجبها', 'لسه ما طوتش الواجب', 'لسه ما طوتش واجبه', 'ما ربطش واجبه', 'ما ربطش واجبها', 'لسه ما ربطتش الواجب', 'لسه ما ربطتش واجبه', 'ما حفرش واجبه', 'ما حفرش واجبها', 'لسه ما حفرتش الواجب', 'لسه ما حفرتش واجبه', 'ما دهنش واجبه', 'ما دهنش واجبها', 'لسه ما دهنتش الواجب', 'لسه ما دهنتش واجبه', 'ما قصش واجبه', 'ما قصش واجبها', 'لسه ما قصتش الواجب', 'لسه ما قصتش واجبه', 'ما طبعش واجبه', 'ما طبعش واجبها', 'لسه ما طبعتش الواجب', 'لسه ما طبعتش واجبه', 'ما صورش واجبه', 'ما صورش واجبها', 'لسه ما صورتش الواجب', 'لسه ما صورتش واجبه', 'ما ركبش واجبه', 'ما ركبش واجبها', 'لسه ما ركبتش الواجب', 'لسه ما ركبتش واجبه', 'ما فكش واجبه', 'ما فكش واجبها', 'لسه ما فكتش الواجب', 'لسه ما فكتش واجبه', 'ما همهمش واجبه', 'ما همهمش واجبها', 'لسه ما همهمتش الواجب', 'لسه ما همهمتش واجبه', 'ما صفرش واجبه', 'ما صفرش واجبها', 'لسه ما صفرتش الواجب', 'لسه ما صفرتش واجبه', 'ما صفقش واجبه', 'ما صفقش واجبها', 'لسه ما صفقتش الواجب', 'لسه ما صفقتش واجبه', 'ما رقصش واجبه', 'ما رقصش واجبها', 'لسه ما رقصتش الواجب', 'لسه ما رقصتش واجبه', 'ما حفظش واجبه', 'ما حفظش واجبها', 'لسه ما حفظتش الواجب', 'لسه ما حفظتش واجبه', 'ما ذاكرش واجبه', 'ما ذاكرش واجبها', 'لسه ما ذاكرتش الواجب', 'لسه ما ذاكرتش واجبه', 'ما رتلش واجبه', 'ما رتلش واجبها', 'لسه ما رتلتش الواجب', 'لسه ما رتلتش واجبه', 'ما دندنش واجبه', 'ما دندنش واجبها', 'لسه ما لحنتش الواجب', 'لسه ما لحنتش واجبه', 'ما عزفش واجبه', 'ما عزفش واجبها', 'لسه ما رسمتش الواجب', 'لسه ما رسمتش واجبه', 'ما ارتجلش واجبه', 'ما ارتجلش واجبها', 'لسه ما ارتجلتش الواجب', 'لسه ما ارتجلتش واجبه', 'ما قلدش واجبه', 'ما قلدش واجبها', 'لسه ما قلدتش الواجب', 'لسه ما قلدتش واجبه', 'ما أنشدش واجبه', 'ما أنشدش واجبها', 'لسه ما أنشدتش الواجب', 'لسه ما غنتش الواجب', 'لسه ما غنتش واجبه', 'ما غناش واجبه', 'ما غناش واجبها', 'ما أدتش واجبه', 'ما أدتش واجبها', 'لسه ما أدتش الواجب', 'لسه ما أدتش واجبه', 'ما مثلتش واجبه', 'ما مثلتش واجبها', 'لسه ما مثلتش الواجب', 'لسه ما مثلتش واجبه', 'ما نفذتش واجبه', 'ما نفذتش واجبها', 'لسه ما نفذتش الواجب', 'لسه ما نفذتش واجبه', 'ما أظهرش واجبه', 'ما أظهرش واجبها', 'ما أظهرتش الواجب', 'ما أظهرتش واجبه', 'لسه ما أظهرتش الواجب', 'لسه ما أظهرتش واجبه', 'ما عرضش واجبه', 'ما عرضتش الواجب', 'ما عرضتش واجبه', 'لسه ما عرضتش الواجب', 'لسه ما عرضتش واجبه', 'ما قدمش واجبه', 'ما قدمتش الواجب', 'ما قدمتش واجبه', 'لسه ما قدمتش الواجب', 'لسه ما قدمتش واجبه', 'ما بينش واجبه', 'ما بينش واجبها', 'ما بينتش الواجب', 'لسه ما بينتش الواجب', 'لسه ما بينتش واجبه', 'ما أوضحتش واجبه', 'ما أوضحتش واجبها', 'ما أوضحش واجبه', 'لسه ما أوضحتش الواجب', 'لسه ما أوضحتش واجبه', 'ما شرحش واجبه', 'ما شرحش واجبها', 'لسه ما شرحتش الواجب', 'لسه ما شرحتش واجبه', 'ما وضحتش واجبه', 'ما وضحتش واجبها', 'ما وضحش واجبه', 'لسه ما وضحتش الواجب', 'لسه ما وضحتش واجبه', 'ما فسرتش واجبه', 'ما فسرتش واجبها', 'ما فسرش واجبه', 'لسه ما فسرتش الواجب', 'لسه ما فسرتش واجبه', 'ما لخصتش واجبه', 'ما لخصتش واجبها', 'لسه ما لخصتش الواجب', 'لسه ما لخصتش واجبه', 'ما لخصش واجبه', 'ما راجعتش واجبه', 'ما راجعتش واجبها', 'لسه ما راجعتش الواجب', 'لسه ما حفظتش واجبه', 'لسه ما حفظتش واجبها', 'لسه ما استظهرتش واجبه', 'لسه ما استظهرتش واجبها', 'لسه ما اتمرنتش على واجبه', 'لسه ما اتمرنتش على واجبها', 'لسه ما تمرنتش على واجبه', 'لسه ما تمرنتش على واجبها', 'لسه ما اتدربتش على واجبه', 'لسه ما اتدربتش على واجبها', 'لسه ما اشتغلتش على واجبه', 'لسه ما غطيتش واجبه', 'لسه ما علمتش واجبه', 'لسه ما شرحتش واجبه', 'لسه ما راجعتش واجبه', 'لسه ما تدربتش على واجبه', 'لسه ما ناقشتش واجبه', 'لسه ما تعلمتش واجبه', 'no', 'false', 'لا', 'لم يتم', 'nein', '✗', '✘', '0', 'not_done', 'not done', 'لم يعمل', 'nicht erledigt', 'nicht gemacht', '❌', 'unvollständig', 'fehlt', 'nicht fertig', '❎', 'لم يحل', 'ناقص', 'vergessen', 'لم يعمله', 'معملهاش', 'ما عملهاش', 'نسيها', 'ماعملهاش', 'لم يكمله', 'ناقصة', 'unfertig', 'ما كتبهاش', 'ما حلهاش', 'غير مكتمل', 'مش جاهز', 'لم يكتبها', 'نسي الواجب', 'ما خلصهاش', 'لم ينهه', 'لم ينهها', 'ما خلصش', 'لم ينه', 'ما عملش', 'ما كتبش', 'ما حلش', 'not finished', 'incomplete', 'missing', 'لم يسلم', 'ما سلمش', 'ما راجعش', 'لم يراجع', 'ما ذاكرش', 'ما حفظش', 'not reviewed', 'not prepared', 'unprepared', 'لم يجهز', 'ما أنجزش', 'لم يكمل', 'not completed', 'not submitted', 'ما عملتش', 'معملتش', 'لم أنجز', 'ما خلصتش', 'not done yet', "didn't do it", 'نسيت', 'ما كتبتش', 'ما سلمتهاش', 'unfinished', 'not yet done', 'لسه ما عملهاش', 'ما أنجزتهاش', 'ما عملتهاش', 'لم أكتب', 'ما حليتش', 'ما خلصتهاش', "didn't finish", 'نسيتها', 'لسه مخلصتش', 'ما أنجزتش', 'ما كتبتهاش', 'ما حليتهاش', 'ما عملتش الواجب', 'نسيت الواجب', 'لسه ما عملتش', 'ما أنجزتش الواجب', 'لم أنجز الواجب', 'ما حليتش الواجب', 'ما ذاكرتش', 'نسيت أعمل الواجب', 'ما كملتش الواجب', 'لسه ما خلصتش', 'ما راجعتش الدرس', 'معملتش الواجب', 'لم أحل الواجب', 'الواجب ما اتعملش', 'forgot homework', 'homework not done', 'hausaufgabe vergessen', 'hausaufgabe nicht gemacht', 'مش عامل الواجب', 'الواجب ناقص', 'الواجب مش كامل', 'ما كتبش الواجب', 'homework incomplete', 'homework missing', 'no homework', 'hausaufgabe fehlt', 'hausaufgabe unvollständig', 'ما عملش الواجب', "didn't do the homework", 'hausaufgabe nicht erledigt', 'الواجب غير مكتمل', 'واجبه ناقص', 'معملش الواجب', 'الواجب مش معمول', 'الواجب لسه ما اتعملش', 'لسه معملش الواجب', 'الواجب ما خلصش', 'لسه ما كملش الواجب', 'الواجب لسه ناقص', 'الواجب لسه ما خلصش', 'ما كملش الواجب', 'لسه الواجب ناقص', 'الواجب ما اكتملش', 'ما أنهاش الواجب', 'لسه ما أنهاش الواجب', 'ما خلصتش الواجب', 'لسه ما عملتش الواجب', 'الواجب لسه ما اتكتبش', 'لسه واجبها ناقص', 'ما سلمتش الواجب', 'ما أنجزتش واجبها', 'ما ذاكرتش الواجب', 'لسه ما كتبتش الواجب', 'ما كملتش واجبها', 'لسه واجبها ما خلصش', 'ما راجعتش الواجب', 'لسه ما سلمتش واجبها', 'ما حفظتش الواجب', 'لسه ما راجعتش واجبها', 'ما قرأتش الواجب', 'لسه واجبها ما اتكتبش', 'ما جهزتش واجبها', 'لسه ما بعتتش واجبها', 'لسه ما درستش واجبها', 'ما أتمتش الواجب', 'لسه واجبها ما اتذاكرش', 'ما أكملتش واجبها', 'لسه واجبها ما اتراجعش', 'لسه ما درستش الواجب', 'ما أتمتش واجبها', 'لسه الواجب ما اتذاكرش', 'ما أكملتش الواجب', 'لسه الواجب ما اتراجعش', 'لسه ما درستش واجبه', 'ما أتمتش واجبه', 'لسه واجبه ما اتذاكرش', 'ما أكملتش واجبه', 'لسه واجبه ما اتراجعش', 'لسه ما درستش تمارين الواجب', 'لسه ما أخدتش واجبه'] /* R76 */ /* R75 */ /* R74 */ /* R73 */ /* R72 */ /* R71 */ /* R70 */ /* R69 */ /* R68 */ /* R67 */ /* R66 */ /* R65 */ /* R64 */ /* R63 */ /* R62 */ /* R60; R59; R58; R57 */ .includes(hw46)) parts.push('الواجب السابق: لم يتم'); // R52; R51
  const cleanNote = str46(note).trim();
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
  for (const st of Array.isArray(lessonStudents) ? lessonStudents : []) {
    if (!st || typeof st !== 'object') continue;
    const evaluationAr = formatStudentEvaluationAr(
      performance?.[st.id],
      notes?.[st.id],
      homeworkDone?.[st.id]
    );
    if (!evaluationAr) continue;
    const name = str46((st as any).name).trim();
    if (!name) continue;
    out.push({ name, evaluationAr });
  }
  return out;
}
