/**
 * Firebase AI Logic client for photo-to-set extraction (Lernstudio).
 *
 * Single-user design (Abdo only): the app signs in with Google via Firebase
 * Auth on project `glueck-c8621` and calls Gemini through Firebase AI Logic
 * with the Gemini Developer API provider — NO API key ships in the app or APK.
 *
 * This is the ONE place that knows about `firebase/ai` and App Check.
 * `firebaseCloudSync.ts` is intentionally untouched (do not break working code):
 * App Check is initialised lazily here, on first use, from the already
 * initialised default Firebase app (`getApp()`), before the first `getAI()`.
 *
 * Model IDs verified against the Firebase AI Logic model list (late Nov 2026):
 * primary `gemini-3.5-flash-lite`, fallback `gemini-3.8-flash`.
 * No other model ID is hardcoded anywhere in this file.
 *
 * Console setup the USER must still do (cannot be done in code):
 *  1. Firebase Console -> project glueck-c8621 -> AI Services -> AI Logic
 *     -> Get started -> provider "Gemini Developer API" (NOT Agent Platform).
 *  2. (Recommended, NOT required for the call to be attempted) Enable
 *     App Check with a reCAPTCHA Enterprise site key restricted to
 *     the Vercel domain, and put it in VITE_RECAPTCHA_ENTERPRISE_SITE_KEY.
 *     For the Android APK that key must come from a GitHub Secret of the
 *     same name wired into the `vite build` step of build-apk.yml —
 *     Vercel env vars never reach the APK, so without that wiring the
 *     APK bundle has no key at all (this was the 2026-12-11 apk-588
 *     failure: the modal showed "not configured" before any network
 *     call). App Check is OPTIONAL in code since 2026-12-11: with no
 *     key the call goes out without App Check tokens and works whenever
 *     enforcement is off in the console; if enforcement is on, the
 *     server answers 403 and the modal shows the honest App Check
 *     error + manual fallback instead of a pre-flight block.
 *  3. Check the project's actual rate limits in AI Studio -> Rate limits.
 * Without step 1 calls fail outright. In both failure cases the modal
 * shows an honest Arabic message + manual fallback, never a silent
 * failure and never an endless spinner.
 */
import { getApp } from 'firebase/app';
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from 'firebase/app-check';
import {
  getAI,
  getGenerativeModel,
  GoogleAIBackend,
  Schema,
  type GenerativeModel
} from 'firebase/ai';
import type { LernstudioDifficulty, LernstudioLevel, LernstudioSet, LernstudioSetKind } from '../types/lernstudio';
import {
  clampLernstudioLevel,
  resolveSetKindFromContent,
  validateAndParseLernstudioJson
} from '../shared/lernstudioAiUtils';
import { AI_PROMPT_TEMPLATE_AR } from '../utils/aiImportParser';
import { normalizeLernstudioSet, stripHeavyGrammarMediaForSync } from '../shared/grammarEngine';
import { SERIES_IDS } from '../shared/seriesMeta';

// ---------------------------------------------------------------------------
// Model IDs (verified for Firebase AI Logic, late Nov 2026)
// ---------------------------------------------------------------------------

/** Primary model: best free quota (~500 requests/day per Oct 2026 readings). */
export const AI_LOGIC_PRIMARY_MODEL = 'gemini-3.5-flash-lite';
/** Fallback model: used only when the primary model ID is not found (404). */
export const AI_LOGIC_FALLBACK_MODEL = 'gemini-3.8-flash';

/**
 * Vite replaces `import.meta.env.X` statically at build time, but it does
 * NOT inline dynamic bracket access (`env?.[key]` with a runtime string),
 * so the old readViteEnv(key) helper returned `undefined` for every key in
 * the production bundle — the Vercel env var never reached the app.
 * Each key is therefore read with a literal property access below.
 * Empty/whitespace-only values are treated as unset. No key is hardcoded.
 * The try/catch keeps Node/tsx test runs safe: there `import.meta.env` is
 * undefined, so the access throws and the reader returns `undefined`
 * (in a Vite build the access is replaced by the literal value, so no
 * throw can happen there).
 */
function readEnvValue(value: string | undefined): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

/** Optional override, e.g. VITE_GEMINI_GRAMMAR_MODEL="gemini-3.5-flash-lite". */
function readGeminiModelOverride(): string | undefined {
  try {
    return readEnvValue(
      (import.meta as unknown as { env: Record<string, string | undefined> }).env
        .VITE_GEMINI_GRAMMAR_MODEL
    );
  } catch {
    return undefined;
  }
}

function readRecaptchaSiteKey(): string | undefined {
  try {
    return readEnvValue(
      (import.meta as unknown as { env: Record<string, string | undefined> }).env
        .VITE_RECAPTCHA_ENTERPRISE_SITE_KEY
    );
  } catch {
    return undefined;
  }
}

function readAppCheckDebugToken(): string | undefined {
  try {
    // FIX165-J (team15 P3): gate the READ itself on the literal
    // import.meta.env.DEV so Vite dead-code-eliminates the token
    // access from production builds. The old cast read was inlined
    // whenever the build env defined the variable, shipping an App
    // Check debug token (attestation bypass) in the JS bundle even
    // though registration was dev-only. Never set this variable in
    // Vercel/GitHub build env.
    if (!import.meta.env.DEV) return undefined;
    return readEnvValue(import.meta.env.VITE_APPCHECK_DEBUG_TOKEN);
  } catch {
    return undefined;
  }
}

function isDevMode(): boolean {
  try {
    return (import.meta as unknown as { env: { DEV: boolean } }).env.DEV === true;
  } catch {
    return false;
  }
}

export function resolveAiLogicModelId(): string {
  return readGeminiModelOverride() || AI_LOGIC_PRIMARY_MODEL;
}

// ---------------------------------------------------------------------------
// Arabic user-facing messages (single source of truth, also used by tests)
// ---------------------------------------------------------------------------

export const AI_QUOTA_AR =
  'وصلت للحد اليومي المجاني — جرّب تاني بعد منتصف الليل بتوقيت المحيط الهادئ، أو استخدم لصق الكود اليدوي.';
export const AI_APPCHECK_AR =
  'فشل التحقق الأمني (App Check) — تأكد من إعداد App Check في Firebase Console ثم حاول مجدداً.';
export const AI_NOT_CONFIGURED_AR =
  'خدمة الاستخراج التلقائي غير مفعّلة بعد — يلزم إعداد App Check (مفتاح reCAPTCHA) في التطبيق وFirebase Console. يمكنك استخدام لصق الكود اليدوي الآن.';
export const AI_PARSE_AR =
  'تعذّر فهم نتيجة الذكاء الاصطناعي — حاول مرة أخرى أو استخدم لصق الكود اليدوي.';
export const AI_TIMEOUT_AR =
  'انتهت مهلة الاستخراج — تحقق من الاتصال وحاول مرة أخرى، أو استخدم لصق الكود اليدوي.';

// ---------------------------------------------------------------------------
// Typed errors — the modal maps these to Arabic messages, never raw text
// ---------------------------------------------------------------------------

export class AiLogicQuotaError extends Error {
  constructor() {
    super(AI_QUOTA_AR);
    this.name = 'AiLogicQuotaError';
  }
}
export class AiLogicAppCheckError extends Error {
  constructor() {
    super(AI_APPCHECK_AR);
    this.name = 'AiLogicAppCheckError';
  }
}
export class AiLogicNotConfiguredError extends Error {
  constructor() {
    super(AI_NOT_CONFIGURED_AR);
    this.name = 'AiLogicNotConfiguredError';
  }
}
export class AiLogicParseError extends Error {
  constructor() {
    super(AI_PARSE_AR);
    this.name = 'AiLogicParseError';
  }
}
export class AiLogicTimeoutError extends Error {
  constructor() {
    super(AI_TIMEOUT_AR);
    this.name = 'AiLogicTimeoutError';
  }
}

export type AiLogicErrorKind = 'quota' | 'appcheck' | 'not-found' | 'not-configured' | 'unknown';

/** Classify a raw Firebase AI / Gemini error without leaking technical detail. */
export function classifyAiLogicError(error: unknown): AiLogicErrorKind {
  if (error instanceof AiLogicQuotaError) return 'quota';
  if (error instanceof AiLogicAppCheckError) return 'appcheck';
  if (error instanceof AiLogicNotConfiguredError) return 'not-configured';
  const code = typeof (error as any)?.code === 'string' ? (error as any).code.toLowerCase() : '';
  const status = (error as any)?.status ?? (error as any)?.statusCode;
  const message = String((error as any)?.message || '').toLowerCase();
  const haystack = `${code} ${message}`;
  // army22 #5: status codes match as standalone tokens only — a bare
  // substring classified 'token count 4290' as quota and 'request id
  // 4040' as model-not-found (triggering a fallback-model retry).
  const hasStatusToken = (n: number) => new RegExp(`\\b${n}\\b`).test(haystack);
  if (
    status === 429 ||
    hasStatusToken(429) ||
    haystack.includes('quota') ||
    haystack.includes('resource-exhausted') ||
    haystack.includes('resource_exhausted') ||
    haystack.includes('rate limit') ||
    haystack.includes('rate-limit')
  ) {
    return 'quota';
  }
  // army22 #5: a bare permission-denied (e.g. 'user not signed in')
  // is an auth problem, not App Check — only an actual App Check
  // mention (or a structured/message 403) maps to 'appcheck'.
  if (
    status === 403 ||
    hasStatusToken(403) ||
    haystack.includes('app-check') ||
    haystack.includes('appcheck') ||
    haystack.includes('app_check') ||
    haystack.includes('app check')
  ) {
    return 'appcheck';
  }
  // FIX165-I minor: a bare 'not found' (invalid API key/project) is
  // not a retired model — only model-specific phrasing / 404 retries
  // on the fallback model.
  if (
    status === 404 ||
    hasStatusToken(404) ||
    haystack.includes('model_not_found') ||
    haystack.includes('model not found') ||
    haystack.includes('model is not found') ||
    haystack.includes('model-not-found') ||
    /\bmodels?\b[^.]*\bnot found\b/.test(haystack)
  ) {
    return 'not-found';
  }
  return 'unknown';
}

export function isAiLogicQuotaError(error: unknown): boolean {
  return classifyAiLogicError(error) === 'quota';
}
export function isAiLogicAppCheckError(error: unknown): boolean {
  return classifyAiLogicError(error) === 'appcheck';
}
export function isAiLogicNotConfiguredError(error: unknown): boolean {
  return classifyAiLogicError(error) === 'not-configured';
}

// ---------------------------------------------------------------------------
// App Check + AI client
// ---------------------------------------------------------------------------

let appCheckState: 'idle' | 'done' | 'skipped' = 'idle';

/** True when a reCAPTCHA Enterprise site key is configured (no throw). */
export function isAppCheckConfigured(): boolean {
  return Boolean(readRecaptchaSiteKey());
}

/**
 * True when App Check was actually initialised in this session (a site
 * key was present and initializeAppCheck succeeded). AI calls attach
 * limited-use App Check tokens only in this case.
 */
export function isAppCheckActive(): boolean {
  return appCheckState === 'done';
}

/**
 * True when the free-tier AI path can be attempted. Since 2026-12-11
 * App Check is optional: the AI call works without a site key whenever
 * enforcement is off in the Firebase Console, so this is true even
 * with no key configured. (Kept name/signature: the payment-detection
 * service and others gate their AI attempt on it.)
 */
export function isAiLogicConfigured(): boolean {
  return true;
}

/**
 * Initialise App Check once, lazily, before the first AI call.
 * The site key comes ONLY from env (VITE_RECAPTCHA_ENTERPRISE_SITE_KEY) —
 * never hardcoded.
 *
 * Since 2026-12-11 a missing key is NOT an error: App Check is skipped
 * (state 'skipped') and the AI call goes out without App Check tokens.
 * The old behaviour threw AiLogicNotConfiguredError here, which made
 * every APK build fail before any network call — because the APK build
 * never injects the Vercel-only env var, so the key was always absent
 * in the APK even though it exists in Vercel. If the console enforces
 * App Check, the server answers 403 and the caller surfaces the honest
 * App Check error + manual fallback; if enforcement is off, the call
 * just works.
 * In DEV, a VITE_APPCHECK_DEBUG_TOKEN (if set) is registered as the
 * Firebase App Check debug token — localhost only, never in production.
 */
export function ensureAppCheck(): void {
  if (appCheckState === 'done' || appCheckState === 'skipped') return;
  const siteKey = readRecaptchaSiteKey();
  if (!siteKey) {
    // No key (e.g. APK build without the GitHub Secret wired in):
    // proceed without App Check instead of failing before the call.
    appCheckState = 'skipped';
    return;
  }
  try {
    if (isDevMode()) {
      const debugToken = readAppCheckDebugToken();
      if (debugToken && typeof self !== 'undefined') {
        (self as unknown as Record<string, unknown>).FIREBASE_APPCHECK_DEBUG_TOKEN = debugToken;
      }
    }
    initializeAppCheck(getApp(), {
      provider: new ReCaptchaEnterpriseProvider(siteKey),
      isTokenAutoRefreshEnabled: true
    });
    appCheckState = 'done';
  } catch (err) {
    // initializeAppCheck throws if called twice in the same session; the
    // flag above normally prevents that, but treat it as initialised.
    if (String((err as any)?.message || '').toLowerCase().includes('already')) {
      appCheckState = 'done';
      return;
    }
    throw err;
  }
}

// Response schema matching LernstudioSet (fields the model should produce).
// Kept deliberately to what the model generates; ids/timestamps are added
// locally afterwards by normalizeLernstudioSet().
export const LERNSTUDIO_SET_RESPONSE_SCHEMA = Schema.object({
  properties: {
    title: Schema.string({ description: 'Lesson/set title, preferably German' }),
    topic: Schema.string({ description: 'Lesson topic in German or Arabic' }),
    level: Schema.enumString({ enum: ['A1', 'A2'] }),
    difficulty: Schema.enumString({ enum: ['easy', 'medium', 'hard'] }),
    setKind: Schema.enumString({ enum: ['vocab', 'verb_group', 'grammar', 'mixed'] }),
    // army22 #6: the universal prompt asks for grade/series/edition
    // and the validator parses them — structured output must allow
    // them or every in-app extraction lands series:'general'.
    grade: Schema.string({ description: 'Target grade, e.g. جريد 4' }),
    // Cross-fix P3-7: enum IS the registry — a hardcoded copy drifted
    // the moment a series was added to SERIES_IDS.
    series: Schema.enumString({ enum: [...SERIES_IDS] }),
    edition: Schema.string({ description: 'Stage inside the series, e.g. A1.2 or grade4' }),
    verbIds: Schema.array({ items: Schema.string() }),
    // FIX165 #7: schema must allow every field the universal prompt
    // asks for, or structured output silently forbids them (custom
    // exercises, uncertainty flags, emoji... never arrived in-app).
    description: Schema.string(),
    hasArticles: Schema.boolean(),
    sentenceBuilderSupported: Schema.boolean(),
    customExercises: Schema.array({
      items: Schema.object({
        properties: {
          type: Schema.string(),
          prompt: Schema.string(),
          question: Schema.string(),
          options: Schema.array({ items: Schema.string() }),
          correctAnswer: Schema.string(),
          acceptedAnswers: Schema.array({ items: Schema.string() }),
          tokens: Schema.array({ items: Schema.string() }),
          sentenceWithBlank: Schema.string(),
          faultySentence: Schema.string(),
          explanation: Schema.string(),
          explanationAr: Schema.string(),
          source: Schema.enumString({ enum: ['original', 'generated'] }),
          isUncertain: Schema.boolean(),
          uncertaintyReason: Schema.string()
        },
        optionalProperties: ['prompt', 'options', 'acceptedAnswers', 'tokens', 'sentenceWithBlank', 'faultySentence', 'explanation', 'explanationAr', 'source', 'isUncertain', 'uncertaintyReason']
      })
    }),
    items: Schema.array({
      items: Schema.object({
        properties: {
          german: Schema.string(),
          arabic: Schema.string(),
          article: Schema.enumString({ enum: ['der', 'die', 'das'] }),
          plural: Schema.string(),
          wordType: Schema.enumString({ enum: ['noun', 'verb', 'adjective', 'phrase', 'other'] }),
          exampleSentenceGerman: Schema.string(),
          exampleSentenceArabic: Schema.string(),
          // army22 #6: per-verb Präsens conjugation printed on the
          // page (irregular forms the local conjugator cannot know).
          english: Schema.string(),
          syllables: Schema.array({ items: Schema.string() }),
          emoji: Schema.string(),
          missingLetterWord: Schema.string(),
          sentence4Elements: Schema.array({ items: Schema.string() }),
          category: Schema.string(),
          conjugation: Schema.object({
            properties: {
              ich: Schema.string(),
              du: Schema.string(),
              er_sie_es: Schema.string(),
              wir: Schema.string(),
              ihr: Schema.string(),
              sie_Sie: Schema.string()
            }
          }),
          verbId: Schema.string()
        },
        optionalProperties: ['article', 'plural', 'wordType', 'exampleSentenceGerman', 'exampleSentenceArabic', 'conjugation', 'verbId', 'english', 'syllables', 'emoji', 'missingLetterWord', 'sentence4Elements', 'category']
      })
    }),
    grammarContent: Schema.object({
      properties: {
        lessonTitle: Schema.string(),
        lessonTitleAr: Schema.string(),
        lessonTitleDe: Schema.string(),
        lessonTitleEn: Schema.string(),
        grammarTopic: Schema.string(),
        grammarTopicAr: Schema.string(),
        grammarTopicDe: Schema.string(),
        grammarTopicEn: Schema.string(),
        explanationAr: Schema.string(),
        explanationDe: Schema.string(),
        rules: Schema.array({
          items: Schema.object({
            properties: {
              title: Schema.string(),
              titleAr: Schema.string(),
              pattern: Schema.string(),
              summaryAr: Schema.string(),
              tipAr: Schema.string(),
              table: Schema.object({
                properties: {
                  headers: Schema.array({ items: Schema.string() }),
                  rows: Schema.array({ items: Schema.array({ items: Schema.string() }) })
                }
              })
            },
            optionalProperties: ['titleAr', 'pattern', 'summaryAr', 'tipAr', 'table']
          })
        }),
        examples: Schema.array({
          items: Schema.object({
            properties: {
              german: Schema.string(),
              arabic: Schema.string(),
              english: Schema.string(),
              highlight: Schema.string(),
              noteAr: Schema.string()
            },
            optionalProperties: ['english', 'highlight', 'noteAr']
          })
        }),
        exercises: Schema.array({
          items: Schema.object({
            properties: {
              type: Schema.enumString({
                enum: [
                  'multiple_choice',
                  'fill_blank',
                  'correct_mistake',
                  'choose_correct_sentence',
                  'sentence_ordering',
                  'short_answer'
                ]
              }),
              prompt: Schema.string(),
              question: Schema.string(),
              sentenceWithBlank: Schema.string(),
              faultySentence: Schema.string(),
              tokens: Schema.array({ items: Schema.string() }),
              options: Schema.array({ items: Schema.string() }),
              correctAnswer: Schema.string(),
              acceptedAnswers: Schema.array({ items: Schema.string() }),
              explanationAr: Schema.string(),
              source: Schema.enumString({ enum: ['original', 'generated'] }),
              isUncertain: Schema.boolean(),
              uncertaintyReason: Schema.string()
            },
            optionalProperties: ['prompt', 'sentenceWithBlank', 'faultySentence', 'tokens', 'options', 'acceptedAnswers', 'explanationAr', 'source', 'isUncertain', 'uncertaintyReason']
          })
        })
      },
      optionalProperties: ['lessonTitleAr', 'lessonTitleDe', 'lessonTitleEn', 'grammarTopicAr', 'grammarTopicDe', 'grammarTopicEn', 'explanationDe', 'rules', 'examples', 'exercises']
    })
  },
  optionalProperties: ['topic', 'level', 'difficulty', 'setKind', 'grade', 'series', 'edition', 'verbIds', 'items', 'grammarContent', 'description', 'hasArticles', 'sentenceBuilderSupported', 'customExercises']
});

/**
 * Returns a GenerativeModel backed by Firebase AI Logic (Gemini Developer
 * API backend, limited-use App Check tokens when App Check was
 * initialised, plain call otherwise). No API key is involved.
 */
export function getAiModel(modelId: string = resolveAiLogicModelId()): GenerativeModel {
  ensureAppCheck();
  const ai = getAI(getApp(), {
    backend: new GoogleAIBackend(),
    ...(isAppCheckActive() ? { useLimitedUseAppCheckTokens: true } : {})
  });
  return getGenerativeModel(ai, {
    model: modelId,
    generationConfig: {
      responseMimeType: 'application/json',
      responseSchema: LERNSTUDIO_SET_RESPONSE_SCHEMA
    }
  });
}

/**
 * Returns a plain-text GenerativeModel backed by Firebase AI Logic (same
 * free-tier Gemini Developer API backend, same Flash-Lite model, no API key).
 * Unlike getAiModel() above this one carries NO JSON response schema — it is
 * for short free-text composition (Grain summary composer, AI import text),
 * where the caller parses/validates the text itself.
 */
export function getAiTextModel(modelId: string = resolveAiLogicModelId()): GenerativeModel {
  ensureAppCheck();
  const ai = getAI(getApp(), {
    backend: new GoogleAIBackend(),
    ...(isAppCheckActive() ? { useLimitedUseAppCheckTokens: true } : {})
  });
  return getGenerativeModel(ai, {
    model: modelId,
    generationConfig: {
      responseMimeType: 'text/plain',
      maxOutputTokens: 8192
    }
  });
}

const AI_TEXT_TIMEOUT_MS = 60_000;

export type AiTextModelLike = {
  // `any` on purpose: the real GenerativeModel takes a narrower request
  // type, and test mocks take a plain object — both must be assignable.
  generateContent: (parts: any) => Promise<{ response: { text: () => string } }>;
};

async function callTextModelOnce(
  model: AiTextModelLike,
  prompt: string,
  timeoutMs: number = AI_TEXT_TIMEOUT_MS
): Promise<string> {
  // Review20 #25: general text calls (Grain titles, AI import) are NOT
  // photo extractions — only callModelOnce records the counter.
  const result = await withTimeout(model.generateContent([{ text: prompt }]), timeoutMs);
  return result.response.text();
}

function mapAiTextError(err: unknown): unknown {
  const kind = classifyAiLogicError(err);
  if (kind === 'quota') return new AiLogicQuotaError();
  if (kind === 'appcheck') return new AiLogicAppCheckError();
  if (err instanceof AiLogicTimeoutError) return err;
  return err;
}

/**
 * One free-tier text generation call through Firebase AI Logic.
 *
 * - Exactly ONE generateContent call (one unit of free quota).
 * - On a model-not-found (404) error with the primary model, retries ONCE
 *   with the fallback model. 429/403/timeout are never retried — they are
 *   surfaced as typed errors so the caller can fall back honestly.
 * - The caller owns the prompt AND the validation of the returned text:
 *   this function never trusts model output by itself.
 */
export async function generateAiText(
  prompt: string,
  opts: { model?: AiTextModelLike; timeoutMs?: number } = {}
): Promise<string> {
  if (!prompt || !prompt.trim()) {
    throw new AiLogicParseError();
  }
  const primaryModel = opts.model ?? getAiTextModel(resolveAiLogicModelId());
  try {
    const text = await callTextModelOnce(primaryModel, prompt, opts.timeoutMs);
    if (!text || !text.trim()) throw new AiLogicParseError();
    return text.trim();
  } catch (err) {
    const kind = classifyAiLogicError(err);
    if (kind === 'not-found' && !opts.model) {
      const fallbackModel = getAiTextModel(AI_LOGIC_FALLBACK_MODEL);
      try {
        const text = await callTextModelOnce(fallbackModel, prompt, opts.timeoutMs);
        if (!text || !text.trim()) throw new AiLogicParseError();
        return text.trim();
      } catch (fallbackErr) {
        throw mapAiTextError(fallbackErr);
      }
    }
    throw mapAiTextError(err);
  }
}

// ---------------------------------------------------------------------------
// In-app AI import text — add-student / add-group inside the program (2026-12-11)
// ---------------------------------------------------------------------------

/**
 * Prompt wrapper for in-app student/group creation. The full external-AI
 * rules (AI_PROMPT_TEMPLATE_AR) are reused verbatim — the in-app model gets
 * exactly the same format contract as the external AI the teacher used to
 * copy/paste. The wrapper adds the one rule that matters most here:
 * NEVER invent data. Any required field the teacher did not provide must
 * come back as [MISSING_INFORMATION] (which parseAiImportText already
 * rejects with an Arabic error) — never a guessed price, phone, name or link.
 */
export function buildAiImportPrompt(teacherNotes: string): string {
  return [
    'أنت داخل تطبيق المعلم نفسه. المعلم كتب الوصف التالي (قد يكون مختصراً وبالعربية):',
    '---',
    teacherNotes.trim(),
    '---',
    'حوّل الوصف أعلاه إلى كود استيراد واحد فقط، باتباع قواعد التنسيق التالية حرفياً:',
    AI_PROMPT_TEMPLATE_AR,
    '',
    'قواعد صارمة إضافية لهذه المهمة (تتجاوز أي تعارض):',
    '1. لا تخترع أي بيانات أبداً: لا سعر حصة، لا مبلغ باقة، لا رقم هاتف، لا اسم طالب، لا رابط زووم أو واتساب لم يذكره المعلم صراحةً في الوصف.',
    '2. أي حقل مطلوب غير موجود في الوصف اكتب مكانه [MISSING_INFORMATION] حرفياً (مثال: lesson_price=[MISSING_INFORMATION]) ولا تضع رقماً أو قيمة من عندك.',
    '3. إذا كان الوصف يضيف طالباً أو أكثر إلى مجموعة موجودة بالفعل، اكتب اسم المجموعة كما ذكره المعلم بالضبط حتى يطابقها النظام مع المجموعة الموجودة بدل إنشاء مجموعة مكررة.',
    '4. أخرج كود الاستيراد فقط داخل ``` — بدون أي شرح أو اعتذار أو أسئلة قبله أو بعده.'
  ].join('\n');
}

/** Strip markdown fences the model may wrap around the import block. */
export function stripAiImportFences(text: string): string {
  return String(text || '')
    .replace(/^```[a-zA-Z]*\s*$/gm, '')
    .replace(/```$/gm, '')
    .trim();
}

/**
 * Generate the structured [GROUP]/[SCHEDULE]/[STUDENTS] import block from
 * the teacher's free-form description, using the in-app free-tier Gemini
 * call. Returns the raw block text ONLY — nothing is created here. The
 * caller feeds it through parseAiImportText + the teacher's preview +
 * confirm, exactly like the pasted external-AI text. On quota / App Check /
 * not-configured / timeout the typed error surfaces so the modal can offer
 * the manual paste tab instead — never a silent failure, never a guessed
 * import.
 */
export async function generateAiImportText(
  teacherNotes: string,
  opts: { model?: AiTextModelLike } = {}
): Promise<string> {
  if (!teacherNotes || !teacherNotes.trim()) {
    throw new AiLogicParseError();
  }
  const raw = await generateAiText(buildAiImportPrompt(teacherNotes), opts);
  const clean = stripAiImportFences(raw);
  if (!clean || !clean.toUpperCase().includes('[GROUP]')) {
    throw new AiLogicParseError();
  }
  return clean;
}

// ---------------------------------------------------------------------------
// Daily request counter (info only — never blocks; localStorage, per day)
// ---------------------------------------------------------------------------

function todayCounterKey(): string {
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `gluck_ai_extraction_count_${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function getTodayAiExtractionCount(): number {
  try {
    if (typeof localStorage === 'undefined') return 0;
    return Number(localStorage.getItem(todayCounterKey()) || 0) || 0;
  } catch {
    return 0;
  }
}

export function recordAiExtractionRequest(): number {
  try {
    if (typeof localStorage === 'undefined') return 0;
    const next = getTodayAiExtractionCount() + 1;
    localStorage.setItem(todayCounterKey(), String(next));
    return next;
  } catch {
    return getTodayAiExtractionCount();
  }
}

// ---------------------------------------------------------------------------
// Extraction — ONE generateContent call for all pages, then human review
// ---------------------------------------------------------------------------

export interface AiExtractionPageInput {
  /** e.g. 'image/jpeg' */
  mimeType: string;
  /** Raw base64 image data WITHOUT the `data:...;base64,` prefix. */
  base64Data: string;
}

export interface AiExtractionContext {
  title?: string;
  topic?: string;
  level?: LernstudioLevel;
  difficulty?: LernstudioDifficulty;
  /**
   * Requested set kind. `undefined` = auto-detect the best kind from the
   * photos (vocab / verb_group / grammar / mixed) — the default, matching
   * the universal smart prompt's auto-detection.
   */
  setKind?: LernstudioSetKind;
  teacherName?: string;
  exerciseMode?: 'original_only' | 'original_and_similar';
}

export interface AiExtractionResult {
  /** Draft ONLY — the caller must show it for human review; nothing here imports a set. */
  draft: LernstudioSet;
  warnings: string[];
}

const EXTRACTION_TIMEOUT_MS = 120_000;

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  // Mark the original promise handled so a late rejection after the timeout
  // does not surface as an unhandled rejection; the race still observes it
  // if it settles first.
  promise.catch(() => {});
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new AiLogicTimeoutError()), ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

type GenerateContentResult = { response: { text: () => string } };

async function callModelOnce(
  model: GenerativeModel,
  parts: Array<{ inlineData: { mimeType: string; data: string } } | { text: string }>,
  timeoutMs?: number
): Promise<string> {
  recordAiExtractionRequest();
  const result = (await withTimeout(
    (model as unknown as { generateContent: (parts: unknown) => Promise<GenerateContentResult> }).generateContent(parts),
    timeoutMs && timeoutMs > 0 ? timeoutMs : EXTRACTION_TIMEOUT_MS
  )) as GenerateContentResult;
  return result.response.text();
}

/**
 * Extract a LernstudioSet draft from up to 6 textbook page images.
 *
 * - Exactly ONE generateContent call carries ALL pages as inlineData
 *   (one request = one unit of free quota, however many pages).
 * - The model result MUST pass validateAndParseLernstudioJson(); invalid
 *   JSON is rejected here and never reaches the app (AiLogicParseError).
 * - The returned draft is normalised + stripped for sync, but it is a
 *   DRAFT ONLY: the modal shows it for human review/edit and only
 *   handleSaveExtractedDraft (user tap) imports it. This function never
 *   calls onImportSet and never writes a set anywhere.
 * - On a model-not-found (404) error with the primary model, retries ONCE
 *   with the fallback model. 429/403 errors are never retried — they are
 *   surfaced as AiLogicQuotaError / AiLogicAppCheckError.
 */
/**
 * Per-kind instruction sent to the model. `undefined` = auto-detect the
 * best set kind from the photos. Vocab / verb sets need items only —
 * no grammarContent, no grammar exercises.
 */
function kindInstruction(setKind?: LernstudioSetKind): string {
  switch (setKind) {
    case 'vocab':
      return 'نوع المجموعة المطلوبة: vocab — استخرج الكلمات والمفردات من الصور واملأ items فقط (الكلمة الألمانية، الأداة der/die/das إن وجدت، الجمع، المعنى العربي، نوع الكلمة، مثال). لا حاجة إلى grammarContent.';
    case 'verb_group':
      return 'نوع المجموعة المطلوبة: verb_group — استخرج الأفعال من الصور واملأ items مع التصريف (ich / du / er, sie, es / wir / ihr / sie, Sie) والمعنى العربي. لا حاجة إلى grammarContent.';
    case 'grammar':
      return 'نوع المجموعة المطلوبة: grammar — استخرج شرح القواعد والقواعد والأمثلة والتمارين من الصور واملأ grammarContent.';
    case 'mixed':
      return 'نوع المجموعة المطلوبة: mixed — استخرج الكلمات في items وشرح القواعد والتمارين في grammarContent معاً.';
    default:
      return 'حدّد نوع المجموعة الأنسب لمحتوى الصور تلقائياً: vocab إذا كانت الصفحة كلمات ومفردات (املأ items: الكلمة الألمانية مع الأداة والجمع والمعنى العربي ونوع الكلمة ومثال)، verb_group إذا كانت أفعالاً وتصريفها (املأ items مع التصريف)، grammar إذا كانت شرح قواعد (املأ grammarContent: الشرح والقواعد والأمثلة والتمارين)، mixed إذا كانت مختلطة (املأ items و grammarContent معاً).';
  }
}


/** Review20 #16: only model-supported raster types, bounded payload. */
export const SUPPORTED_EXTRACTION_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
export const MAX_EXTRACTION_IMAGE_BASE64_CHARS = 2_500_000;
export function isSupportedExtractionImageType(mimeType: unknown): boolean {
  const clean = String(mimeType || '').trim().toLowerCase();
  // Review20 pass2 #10: some Android galleries report JPEGs as
  // image/jpg — same bytes, must not be rejected.
  if (clean === 'image/jpg') return true;
  return (SUPPORTED_EXTRACTION_IMAGE_TYPES as readonly string[]).includes(clean);
}

export function normalizeExtractionImageMimeType(mimeType: unknown): string {
  const clean = String(mimeType || '').trim().toLowerCase();
  return clean === 'image/jpg' || !clean ? 'image/jpeg' : clean;
}

/**
 * Review20 #17: the teacher's explicit kind is a content contract. When
 * the model returns the other side only, relabel to what actually came
 * back (with a warning) instead of saving an empty/mislabelled draft.
 */
export function resolveExtractionKind(
  requested: LernstudioSetKind | undefined,
  hasItems: boolean,
  hasGrammar: boolean,
  verbStats?: { verbCount: number; itemCount: number }
): { kind: LernstudioSetKind; warning?: string } {
  const actual: LernstudioSetKind =
    hasItems && hasGrammar ? 'mixed' : hasGrammar ? 'grammar' : 'vocab';
  if (!requested) return { kind: actual };
  if (requested === 'mixed') {
    return hasItems && hasGrammar
      ? { kind: 'mixed' }
      : { kind: actual, warning: `طلبت مجموعة مختلطة لكن الصور أعطت ${actual === 'grammar' ? 'قواعد فقط' : 'كلمات فقط'} — تم تصنيفها حسب المحتوى الفعلي.` };
  }
  // Review20 pass2 #9: BOTH sides came back but only one was asked
  // for — upgrade to mixed WITH a warning instead of silently
  // deleting the grammar explanation (vocab/verb request) or the
  // words (grammar request) downstream.
  if (hasItems && hasGrammar) {
    return {
      kind: 'mixed',
      warning:
        requested === 'grammar'
          ? 'طلبت درس قواعد لكن الصور فيها كلمات وشرح قواعد معاً — تم تصنيفها كمجموعة مختلطة عشان الكلمات ما تضيعش.'
          : 'طلبت كلمات/أفعال لكن الصور فيها شرح قواعد كمان — تم تصنيفها كمجموعة مختلطة عشان الشرح ما يضيعش.'
    };
  }
  if (requested === 'grammar') {
    return hasGrammar
      ? { kind: 'grammar' }
      : { kind: actual, warning: 'طلبت درس قواعد لكن الصور أعطت كلمات فقط — تم تصنيفها كمفردات حسب المحتوى الفعلي.' };
  }
  // vocab / verb_group need items
  if (!hasItems) {
    return { kind: 'grammar', warning: 'طلبت كلمات/أفعال لكن الصور أعطت قواعد فقط — تم تصنيفها كدرس قواعد حسب المحتوى الفعلي.' };
  }
  // Review20 pass2 #9: a verb_group whose items are all nouns is not
  // a verb group — conjugation games/homework would break unexplained.
  if (requested === 'verb_group' && verbStats && verbStats.itemCount > 0) {
    if (verbStats.verbCount === 0) {
      return {
        kind: 'vocab',
        warning: 'طلبت مجموعة أفعال لكن العناصر المستخرجة مش أفعال (مفيش تصريف) — تم تصنيفها كمفردات حسب المحتوى الفعلي.'
      };
    }
    if (verbStats.verbCount < verbStats.itemCount) {
      return {
        kind: 'verb_group',
        warning: `فيه ${verbStats.itemCount - verbStats.verbCount} عنصر مش فعل وسط الأفعال — راجعهم في المسودة، هيتحذفوا لو حفظت كمجموعة أفعال.`
      };
    }
  }
  return { kind: requested };
}

export async function extractLernstudioSetFromImages(
  pages: AiExtractionPageInput[],
  promptText: string,
  context: AiExtractionContext = {},
  opts: { model?: GenerativeModel; timeoutMs?: number } = {}
): Promise<AiExtractionResult> {
  // Team32: filter before slicing (an empty first entry used to eat
  // a slot), and remember overflow so it can be warned about below
  // instead of silently dropping pages past the sixth.
  const usablePages = (pages || []).filter((p) => p && p.base64Data && p.base64Data.trim());
  const cleanPages = usablePages.slice(0, 6);
  const droppedPageCount = usablePages.length - cleanPages.length;
  if (cleanPages.length === 0) {
    throw new AiLogicParseError();
  }
  // Review20 #16: reject unsupported formats / oversized payloads before
  // the model call instead of failing generically inside it.
  if (
    cleanPages.some(
      (p) =>
        !isSupportedExtractionImageType(p.mimeType) ||
        p.base64Data.length > MAX_EXTRACTION_IMAGE_BASE64_CHARS
    )
  ) {
    throw new AiLogicParseError();
  }
  if (!promptText || !promptText.trim()) {
    throw new AiLogicParseError();
  }

  const wantsGrammarExercises =
    context.setKind === undefined || context.setKind === 'grammar' || context.setKind === 'mixed';
  const contextLine = [
    context.title ? `عنوان المجموعة: ${context.title}` : '',
    context.topic ? `الموضوع: ${context.topic}` : '',
    context.level ? `المستوى: ${context.level}` : '',
    kindInstruction(context.setKind),
    !wantsGrammarExercises
      ? ''
      : context.exerciseMode === 'original_only'
        ? 'استخرج تمارين الصفحة الأصلية فقط، بدون تمارين مولّدة إضافية.'
        : 'استخرج تمارين الصفحة الأصلية، ويمكنك إضافة تمارين مشابهة مولّدة مع تمييزها بـ source="generated".',
    // FIX165 #7: the universal prompt's ask-first rule cannot apply
    // in-app (structured JSON output) — detect instead of asking.
    'لا تسأل أي سؤال توضيحي أبداً: حدّد نوع المجموعة والجريد بنفسك من الصور. أعد JSON فقط مطابقاً للمخطط المطلوب، من غير أي نص خارج JSON.'
  ]
    .filter(Boolean)
    .join('\n');
  const fullPrompt = contextLine ? `${promptText}\n\n---\n${contextLine}` : promptText;

  const parts: Array<{ inlineData: { mimeType: string; data: string } } | { text: string }> = [
    ...cleanPages.map((p) => ({
      inlineData: { mimeType: normalizeExtractionImageMimeType(p.mimeType), data: p.base64Data }
    })),
    { text: fullPrompt }
  ];

  const primaryModel = opts.model ?? getAiModel(resolveAiLogicModelId());
  let rawText: string;
  try {
    rawText = await callModelOnce(primaryModel, parts, opts.timeoutMs);
  } catch (err) {
    const kind = classifyAiLogicError(err);
    if (kind === 'quota') throw new AiLogicQuotaError();
    if (kind === 'appcheck') throw new AiLogicAppCheckError();
    // Fallback retry ONLY for a missing/retired primary model id.
    if (kind === 'not-found' && !opts.model) {
      const fallbackModel = getAiModel(AI_LOGIC_FALLBACK_MODEL);
      try {
        rawText = await callModelOnce(fallbackModel, parts, opts.timeoutMs);
      } catch (fallbackErr) {
        const fallbackKind = classifyAiLogicError(fallbackErr);
        if (fallbackKind === 'quota') throw new AiLogicQuotaError();
        if (fallbackKind === 'appcheck') throw new AiLogicAppCheckError();
        throw fallbackErr;
      }
    } else if (err instanceof AiLogicTimeoutError) {
      throw err;
    } else {
      throw err;
    }
  }

  if (!rawText || !rawText.trim()) {
    throw new AiLogicParseError();
  }

  // Gate: invalid JSON / invalid set shape is rejected here — no raw import.
  const parsed = validateAndParseLernstudioJson(rawText);
  if (!parsed.success || !parsed.data) {
    throw new AiLogicParseError();
  }

  const warnings: string[] = [...(parsed.warnings || [])];
  if (droppedPageCount > 0) {
    warnings.push(
      `الاستخراج بياخد أول 6 صور بس — آخر ${droppedPageCount} صورة ما اتبعتتش للنموذج. اعملهم في مجموعة تانية لو محتاجهم.`
    );
  }
  const hasItems = Boolean(parsed.data.items?.length);
  const hasGrammar = Boolean(
    parsed.data.grammarContent &&
      ((parsed.data.grammarContent.exercises?.length || 0) > 0 ||
        (parsed.data.grammarContent.rules?.length || 0) > 0 ||
        (parsed.data.grammarContent.examples?.length || 0) > 0 ||
        parsed.data.grammarContent.explanationAr)
  );
  const extractedItems = parsed.data.items || [];
  const resolvedKind = resolveExtractionKind(context.setKind, hasItems, hasGrammar, {
    verbCount: extractedItems.filter(
      (i) => i.wordType === 'verb' || Boolean(i.verbId) || Boolean(i.conjugation?.ich)
    ).length,
    itemCount: extractedItems.length
  });
  if (resolvedKind.warning) warnings.push(resolvedKind.warning);
  // FIX165-I (team22 P2): auto-detect must not trust the model's
  // setKind over the content — derive the final kind from what
  // actually came back (verb_group only when items really are verbs),
  // warning on disagreement like the explicit-choice path.
  const finalKind: LernstudioSetKind = context.setKind
    ? resolvedKind.kind
    : resolveSetKindFromContent(parsed.data.setKind, extractedItems, hasGrammar);
  if (!context.setKind && parsed.data.setKind && parsed.data.setKind !== finalKind) {
    warnings.push(
      'نوع المجموعة اللي حدده النموذج مش مطابق للمحتوى الفعلي — تم تصنيفها حسب المحتوى الفعلي.'
    );
  }
  if (!parsed.data.grammarContent && !parsed.data.items?.length) {
    // validateAndParseLernstudioJson already guarantees one of these exists.
    throw new AiLogicParseError();
  }

  const draft = stripHeavyGrammarMediaForSync(
    normalizeLernstudioSet({
      id: `set_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
      // FIX165 #8: explicit teacher title/topic override the model's,
      // like level already does (the validator always synthesizes
      // title/topic, so the old fallback order made typed ones dead).
      title: context.title?.trim() || parsed.data.title || 'مجموعة مستخرجة من الصور',
      topic:
        context.topic?.trim() || parsed.data.topic || context.title?.trim() || parsed.data.title || 'ألماني',
      // Max level A2 (kids' program): the model may still answer B1+ —
      // clamp it down here, exactly like the pasted-JSON validator does.
      // The response schema already asks for A1/A2 only; this is the guard.
      // Review20 #19: the teacher's selected level wins; the model
      // level is only a fallback (still clamped to max A2).
      level: clampLernstudioLevel(context.level || parsed.data.level || 'A1'),
      // Book/stage inferred by the model (or the validator default 'general').
      series: parsed.data.series || 'general',
      edition: parsed.data.edition,
      // army22 #6: grade/verbIds the model now may return must reach
      // the draft, not die in this constructor.
      grade: parsed.data.grade,
      ...(parsed.data.verbIds?.length ? { verbIds: parsed.data.verbIds } : {}),
      difficulty: parsed.data.difficulty || context.difficulty || 'medium',
      setKind: finalKind,
      contentOrigin: 'teacher_created',
      hasArticles: parsed.data.hasArticles,
      sentenceBuilderSupported: parsed.data.sentenceBuilderSupported,
      // Team32: keep what the validator kept (paste-import already
      // does) — category/translations/linkage and the model's
      // teacher name used to die in this constructor.
      ...(parsed.data.category ? { category: parsed.data.category } : {}),
      ...(parsed.data.titleTranslations ? { titleTranslations: parsed.data.titleTranslations } : {}),
      ...(parsed.data.topicTranslations ? { topicTranslations: parsed.data.topicTranslations } : {}),
      ...(parsed.data.descriptionTranslations
        ? { descriptionTranslations: parsed.data.descriptionTranslations }
        : {}),
      ...(parsed.data.basedOnBuiltinGroupId
        ? { basedOnBuiltinGroupId: parsed.data.basedOnBuiltinGroupId }
        : {}),
      ...(context.teacherName?.trim() || parsed.data.createdByTeacherName?.trim()
        ? { createdByTeacherName: context.teacherName?.trim() || parsed.data.createdByTeacherName?.trim() }
        : {}),
      description: parsed.data.description || undefined,
      items: parsed.data.items || [],
      customExercises: parsed.data.customExercises,
      // Vocab / verb sets carry items only — never a grammarContent.
      grammarContent:
        finalKind === 'vocab' || finalKind === 'verb_group'
          ? undefined
          : parsed.data.grammarContent,
      createdAt: new Date().toISOString(),
      updatedAt: Date.now()
    })
  );

  return { draft, warnings };
}
