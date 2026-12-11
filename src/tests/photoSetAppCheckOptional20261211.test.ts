/**
 * Tests for the optional-App-Check fix (2026-12-11, apk-588 follow-up).
 *
 * Abdo's screenshot 2026-12-11 14:03 EET: the Smart AI Learning Set modal
 * showed the red "not configured" Arabic message with a photo attached —
 * the exact AI_NOT_CONFIGURED_AR string. Root cause, code-proven:
 * ensureAppCheck() threw AiLogicNotConfiguredError whenever
 * VITE_RECAPTCHA_ENTERPRISE_SITE_KEY was unset, BEFORE any network call.
 * The APK build (remote .github/workflows/build-apk.yml, verified live)
 * passes no VITE_* env to `vite build` and Vercel env vars never reach
 * the APK, so the key was always undefined in every APK — Extract Set
 * could never work in-app. The apk-588 photo-set work never touched
 * this gate (it only wired the modal + clamped the level to A2).
 *
 * Fix pinned here: App Check is optional. With no site key, ensureAppCheck()
 * skips App Check and getAiModel()/getAiTextModel() call getAI() without
 * App Check tokens, so the call is attempted and the server decides:
 * works when enforcement is off in the console, honest 403/App-Check
 * error + manual fallback when enforcement is on. The same gate blocked
 * the free Grain summary composer (getAiTextModel), so this unblocks it
 * too.
 *
 * The real Gemini model is NEVER called here.
 * Run with: tsx src/tests/photoSetAppCheckOptional20261211.test.ts
 */

import {
  AI_NOT_CONFIGURED_AR,
  AiLogicAppCheckError,
  AiLogicNotConfiguredError,
  classifyAiLogicError,
  ensureAppCheck,
  extractLernstudioSetFromImages,
  getAiModel,
  getAiTextModel,
  isAiLogicConfigured,
  isAppCheckActive,
  isAppCheckConfigured
} from '../services/aiLogicService';

export async function runPhotoSetAppCheckOptionalTests(): Promise<{
  passed: number;
  failed: number;
  errors: string[];
}> {
  const errors: string[] = [];
  let passed = 0;
  let failed = 0;

  function assert(condition: boolean, msg: string) {
    if (condition) {
      passed++;
    } else {
      failed++;
      errors.push(`Assertion failed: ${msg}`);
      console.error(`❌ Assertion failed: ${msg}`);
    }
  }

  // 1. Reproduction of the apk-588 screenshot: no site key in this env.
  //    ensureAppCheck() must NOT throw anymore.
  {
    assert(isAppCheckConfigured() === false, 'Test env has no reCAPTCHA site key (reproduces the APK)');
    let threw: unknown;
    try {
      ensureAppCheck();
    } catch (e) {
      threw = e;
    }
    assert(threw === undefined, 'ensureAppCheck() without a site key does not throw');
    assert(isAppCheckActive() === false, 'App Check is skipped, not active, without a key');
    // Idempotent: a second call is still a no-op, still skipped.
    ensureAppCheck();
    assert(isAppCheckActive() === false, 'Second ensureAppCheck() still skipped');
  }

  // 2. The AI path is attemptable without a key (this is what unblocks
  //    the modal AND the payment-detection AI gate that reads this flag).
  {
    assert(isAiLogicConfigured() === true, 'isAiLogicConfigured() true without a site key');
  }

  // 3. getAiModel()/getAiTextModel() proceed past the App Check gate.
  //    In this env there is no Firebase app initialised, so they fail at
  //    getApp() — but NEVER with the not-configured error the modal showed.
  for (const [name, fn] of [
    ['getAiModel', getAiModel],
    ['getAiTextModel', getAiTextModel]
  ] as const) {
    let caught: unknown;
    try {
      fn();
    } catch (e) {
      caught = e;
    }
    assert(
      !(caught instanceof AiLogicNotConfiguredError),
      `${name}() without a key must not throw AiLogicNotConfiguredError`
    );
    assert(caught !== undefined, `${name}() without a Firebase app still throws (test env only)`);
  }

  // 4. Extraction with a mocked model still works with no site key —
  //    the full in-app path (photo -> draft) no longer depends on it.
  {
    const vocabJson = JSON.stringify({
      title: 'Die Verpackung',
      level: 'A1',
      setKind: 'vocab',
      items: [
        { german: 'die Verpackung', arabic: 'التغليف', article: 'die', plural: 'die Verpackungen', wordType: 'noun' }
      ]
    });
    const mockModel = {
      generateContent: async () => ({ response: { text: () => vocabJson } })
    };
    let draftTitle: string | undefined;
    let threw: unknown;
    try {
      const { draft } = await extractLernstudioSetFromImages(
        [{ mimeType: 'image/jpeg', base64Data: 'aGVsbG8=' }],
        'استخرج مجموعة من الصور',
        {},
        { model: mockModel as never }
      );
      draftTitle = draft.title;
    } catch (e) {
      threw = e;
    }
    assert(threw === undefined, 'Mocked extraction works with no site key');
    assert(draftTitle === 'Die Verpackung', 'Mocked extraction returns the draft title');
  }

  // 5. A genuine server-side 403 still maps to the honest App Check
  //    error (not to "not configured") — the modal keeps its 403 branch.
  {
    const err = Object.assign(new Error('Request failed with status 403'), { status: 403 });
    assert(classifyAiLogicError(err) === 'appcheck', 'Raw 403 still classifies as appcheck');
    assert(
      new AiLogicAppCheckError().message.length > 0,
      'App Check error still carries its Arabic message'
    );
    // And the not-configured string is still the exact text the screenshot
    // showed, so the record of what Abdo saw stays traceable.
    assert(
      AI_NOT_CONFIGURED_AR.includes('غير مفعّلة'),
      'AI_NOT_CONFIGURED_AR is the exact string from the screenshot'
    );
  }

  console.log(`\nPhoto Set App Check Optional Tests Summary: ${passed} passed, ${failed} failed.`);
  return { passed, failed, errors };
}

if (process.argv[1]?.endsWith('photoSetAppCheckOptional20261211.test.ts')) {
  runPhotoSetAppCheckOptionalTests()
    .then((result) => {
      if (result.failed > 0) process.exit(1);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
