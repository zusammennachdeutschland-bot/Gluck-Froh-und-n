/**
 * Tests for the FREE Grain summary composer (2026-12-11).
 *
 * Covers:
 *  1. Deterministic composer: title + Arabic sentences from source fragments
 *     only; homework ONLY when explicitly assigned (never a generic practice
 *     suggestion); null when Grain has no usable summary yet.
 *  2. AI composer (mocked generateText): valid JSON -> source 'ai'; garbage
 *     JSON / thrown quota error / too-thin output -> deterministic fallback;
 *     no source at all -> null WITHOUT calling the model (no wasted quota).
 *  3. Prompt rules: compose-only-from-source + homework-only-if-explicit.
 *  4. Report formatter: title + sentences + homework line (only when set).
 *  5. Draft integration (test adapter): generateEducationalDraftForRecording
 *     attaches composedSummary (source 'ai') when the AI summary is ready,
 *     caches it across retries (one AI call for the same summary), leaves it
 *     null for a metadata-only draft, and honours composeSummary: false.
 *
 * The real Gemini model is NEVER called here.
 * Run with: tsx src/tests/grainFreeSummaryComposer.test.ts
 */

import {
  composeGrainSummaryDeterministic,
  composeGrainSummaryWithAi,
  buildGrainSummaryPrompt,
  formatComposedSummaryForReport,
  type GrainComposerInput
} from '../services/grainSummaryComposer';
import {
  __setGrainServiceTestAdapter,
  generateEducationalDraftForRecording
} from '../services/grainService.js';

export async function runGrainFreeSummaryComposerTests(): Promise<{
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

  const fullInput: GrainComposerInput = {
    title: 'Die Zahlen von 1 bis 100',
    aiSummary:
      'The lesson covered numbers from 1 to 100, compound numbers like einundzwanzig, and the -zig endings. Homework: workbook page 12 exercises 1-3.',
    vocabulary: ['die Zahl', 'einundzwanzig'],
    grammarTopics: ['Zahlen'],
    explicitHomework: 'Workbook page 12 exercises 1-3'
  };

  // 1a. Deterministic composer: names only source material.
  {
    const det = composeGrainSummaryDeterministic(fullInput);
    assert(det !== null, 'Deterministic composer returns a summary for full input');
    assert(det!.title === 'Die Zahlen von 1 bis 100', `Title from source (got ${det!.title})`);
    assert(det!.explainedAr.includes('Die Zahlen von 1 bis 100'), 'Explained names the topic');
    assert(det!.explainedAr.includes('die Zahl'), 'Explained names the source vocabulary');
    assert(det!.explainedAr.includes('Zahlen'), 'Explained names the source grammar topic');
    assert(det!.homeworkAr === 'Workbook page 12 exercises 1-3', 'Explicit homework carried through');
    assert(!/71%|94%|grade|درجة/.test(det!.explainedAr), 'No invented grades/numbers in explained text');
  }

  // 1b. No explicit homework -> homeworkAr null (never a generic suggestion).
  {
    const det = composeGrainSummaryDeterministic({ ...fullInput, explicitHomework: null });
    assert(det !== null, 'Deterministic composer still returns a summary without homework');
    assert(det!.homeworkAr === null, 'Homework is null when not explicitly assigned');
  }

  // 1c. No usable source at all -> null (caller keeps title-only).
  {
    assert(composeGrainSummaryDeterministic({}) === null, 'Empty input -> null');
    assert(
      composeGrainSummaryDeterministic({ title: 'Some Group Lektion' }) === null,
      'Bare title alone -> null (a title is not lesson content)'
    );
  }

  // 1d. AI-summary-only input still composes one honest sentence (topic only).
  {
    const det = composeGrainSummaryDeterministic({
      title: 'Akkusativ',
      aiSummary: 'The lesson introduced the accusative case.'
    });
    assert(det !== null, 'AI-summary-only input composes');
    assert(det!.explainedAr.includes('Akkusativ'), 'Topic-only sentence names the topic');
  }

  // 2a. AI composer: valid JSON -> source 'ai', fields from the model.
  {
    let calls = 0;
    const mockGenerate = async (_prompt: string) => {
      calls++;
      return JSON.stringify({
        title: 'Die Schulfächer',
        explainedAr: 'تعلّم الطلاب أسماء المواد الدراسية بالألمانية وتدرّبوا على استخدامها في جمل. كما راجعوا الأعداد من خلال اختبار سريع.',
        homeworkAr: 'حل تمارين الكتاب صفحة 20'
      });
    };
    const { summary, source } = await composeGrainSummaryWithAi(fullInput, { generateText: mockGenerate });
    assert(calls === 1, 'AI composer calls the model exactly once');
    assert(source === 'ai', `Valid AI JSON -> source 'ai' (got ${source})`);
    assert(summary?.title === 'Die Schulfächer', 'AI title used');
    assert(summary?.homeworkAr === 'حل تمارين الكتاب صفحة 20', 'AI homework used');
  }

  // 2b. Garbage JSON from the model -> deterministic fallback, never a crash.
  {
    const mockGenerate = async () => 'not json at all {{{';
    const { summary, source } = await composeGrainSummaryWithAi(fullInput, { generateText: mockGenerate });
    assert(source === 'deterministic', `Garbage AI JSON -> deterministic fallback (got ${source})`);
    assert(summary?.title === 'Die Zahlen von 1 bis 100', 'Fallback title from source');
  }

  // 2c. Model throws (quota/offline) -> deterministic fallback, report never blocked.
  {
    const quotaErr = Object.assign(new Error('429 RESOURCE_EXHAUSTED'), { status: 429 });
    const mockGenerate = async () => {
      throw quotaErr;
    };
    const { summary, source } = await composeGrainSummaryWithAi(fullInput, { generateText: mockGenerate });
    assert(source === 'deterministic', `Thrown model error -> deterministic fallback (got ${source})`);
    assert(summary !== null, 'Fallback still produces a summary after a model failure');
  }

  // 2d. Too-thin AI output (empty explained) -> deterministic fallback.
  {
    const mockGenerate = async () =>
      JSON.stringify({ title: 'X', explainedAr: '', homeworkAr: null });
    const { summary, source } = await composeGrainSummaryWithAi(fullInput, { generateText: mockGenerate });
    assert(source === 'deterministic', 'Empty explainedAr -> deterministic fallback');
    assert(summary !== null, 'Fallback produces a summary');
  }

  // 2e. No source -> model never called (no wasted quota), null result.
  {
    let calls = 0;
    const mockGenerate = async () => {
      calls++;
      return '{}';
    };
    const { summary, source } = await composeGrainSummaryWithAi({}, { generateText: mockGenerate });
    assert(calls === 0, 'Model is NOT called when Grain has no summary yet');
    assert(summary === null && source === null, 'No source -> null summary');
  }

  // 3. Prompt rules: compose-only + homework-only-if-explicit.
  {
    const prompt = buildGrainSummaryPrompt(fullInput);
    assert(prompt.includes('لا تضف'), 'Prompt forbids adding invented content');
    assert(prompt.includes('لا تقترح واجباً من عندك'), 'Prompt forbids inventing homework');
    assert(prompt.includes('Die Zahlen von 1 bis 100'), 'Prompt carries the Grain summary material');
    assert(prompt.includes('Workbook page 12'), 'Prompt carries the explicit homework');
  }

  // 4. Report formatter.
  {
    const withHw = formatComposedSummaryForReport({
      title: 'Die Zahlen von 1 bis 100',
      explainedAr: 'تم شرح الأعداد من 1 إلى 100 في هذه الحصة.',
      homeworkAr: 'حل تمارين صفحة 12'
    });
    assert(withHw.startsWith('Die Zahlen von 1 bis 100'), 'Formatter starts with the title');
    assert(withHw.includes('الواجب: حل تمارين صفحة 12'), 'Formatter adds the homework line');
    assert(!/Behandelte Inhalte|Übungen und Aktivitäten/.test(withHw), 'Formatter never dumps sections');
    const withoutHw = formatComposedSummaryForReport({
      title: 'Akkusativ',
      explainedAr: 'تم شرح قاعدة Akkusativ في هذه الحصة.',
      homeworkAr: null
    });
    assert(!withoutHw.includes('الواجب'), 'No homework line when homework is null');
  }

  // 5. Draft integration via the Grain test adapter.
  {
    const mockDetails: Record<string, any> = {
      rec_compose_1: {
        id: 'rec_compose_1',
        ai_summary: {
          text: 'The lesson covered numbers from 1 to 100 and compound numbers like einundzwanzig. Homework: workbook page 12.'
        },
        ai_template_sections: []
      },
      rec_compose_empty: { id: 'rec_compose_empty', ai_template_sections: [] },
      rec_compose_1b: {
        id: 'rec_compose_1b',
        ai_summary: {
          text: 'The lesson covered numbers from 1 to 100 and compound numbers like einundzwanzig. Homework: workbook page 12.'
        },
        ai_template_sections: []
      }
    };
    __setGrainServiceTestAdapter({
      runtime: 'electron',
      executeOperation: async ({ operation, recordingId }: any) => {
        if (operation === 'recording_details') {
          const found = mockDetails[recordingId as string];
          return {
            httpStatus: found ? 200 : 404,
            bodyText: JSON.stringify(found || { id: recordingId })
          };
        }
        if (operation === 'recording_transcript') {
          return { httpStatus: 404, bodyText: JSON.stringify({ error: 'not_found' }) };
        }
        return { httpStatus: 200, bodyText: JSON.stringify({}) };
      }
    } as any);

    let aiCalls = 0;
    const mockGenerate = async (_prompt: string) => {
      aiCalls++;
      return JSON.stringify({
        title: 'Die Zahlen von 1 bis 100',
        explainedAr: 'شرح المعلم الأعداد من 1 إلى 100 والأعداد المركبة مثل einundzwanzig. وتدرّب الطلاب على نطقها وكتابتها.',
        homeworkAr: 'حل تمارين الكتاب صفحة 12'
      });
    };
    const recording: any = {
      id: 'rec_compose_1',
      title: 'Abdullah Lektion',
      recordingUrl: 'https://grain.com/share/recording/rec_compose_1',
      durationMinutes: 60,
      startTimestamp: '2026-12-11T07:30:00Z'
    };
    const res = await generateEducationalDraftForRecording(recording, {
      includeTranscriptAnalysis: true,
      generateText: mockGenerate
    });
    assert(res.success === true, 'Draft generation succeeds with AI summary');
    assert(res.draft?.source === 'grain_ai_summary', `Draft source is grain_ai_summary (got ${res.draft?.source})`);
    assert(res.draft?.composedSummary?.title === 'Die Zahlen von 1 bis 100', 'Draft carries the composed title');
    assert(
      (res.draft?.composedSummary?.explainedAr || '').includes('الأعداد'),
      'Draft carries the composed Arabic explanation'
    );
    assert(
      res.draft?.composedSummary?.homeworkAr === 'حل تمارين الكتاب صفحة 12',
      'Draft carries the composed homework'
    );
    assert(res.draft?.composedSummarySource === 'ai', `Composed source is 'ai' (got ${res.draft?.composedSummarySource})`);
    assert(aiCalls === 1, 'One AI call for the draft');

    // Same recording + same summary again -> cache, no second AI call.
    const res2 = await generateEducationalDraftForRecording(recording, {
      includeTranscriptAnalysis: true,
      generateText: mockGenerate
    });
    assert(aiCalls === 1, 'Retry reuses the cached composed summary (no second AI call)');
    assert(res2.draft?.composedSummary?.title === 'Die Zahlen von 1 bis 100', 'Cached summary still attached');

    // Metadata-only recording -> composedSummary null, draft still succeeds.
    const emptyRecording: any = {
      id: 'rec_compose_empty',
      title: 'Kinda und Judy Lektion',
      recordingUrl: 'https://grain.com/share/recording/rec_compose_empty',
      durationMinutes: 60,
      startTimestamp: '2026-12-11T16:00:00Z'
    };
    const emptyRes = await generateEducationalDraftForRecording(emptyRecording, {
      includeTranscriptAnalysis: true,
      generateText: mockGenerate
    });
    assert(emptyRes.success === true, 'Metadata-only draft still succeeds');
    assert(emptyRes.draft?.source === 'recording_metadata', 'Metadata-only draft source');
    assert(emptyRes.draft?.composedSummary === null, 'No composed summary when Grain has no summary yet');
    assert(aiCalls === 1, 'No AI call spent on a metadata-only draft');

    // composeSummary: false -> no composition even with a ready summary.
    const skippedRes = await generateEducationalDraftForRecording(
      { ...recording, id: 'rec_compose_1b', title: 'Abdullah Lektion' } as any,
      { includeTranscriptAnalysis: true, composeSummary: false, generateText: mockGenerate }
    );
    assert(skippedRes.draft?.composedSummary === null, 'composeSummary:false leaves composedSummary null');

    __setGrainServiceTestAdapter(null);
  }

  // 6. Wiring: picker shows the composed card + one-tap apply; modal merges it.
  {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const read = (p: string) => fs.readFileSync(path.resolve(process.cwd(), p), 'utf8');
    const picker = read('src/components/GrainTitlePicker.tsx');
    assert(picker.includes('onApplyComposedSummary'), 'Picker accepts onApplyComposedSummary');
    assert(picker.includes('draft?.composedSummary'), 'Picker reads draft.composedSummary');
    assert(picker.includes('إضافة الملخص إلى التقرير'), 'Picker has the one-tap apply button');
    assert(picker.includes('appliedComposedKey'), 'Picker guards double-apply of the same draft');
    const modal = read('src/components/LessonControlModal.tsx');
    assert(modal.includes('handleApplyComposedSummary'), 'Modal has the composed-summary apply handler');
    assert(modal.includes('mergeGrainSummaryIntoExplanation(prev, formatted)'), 'Modal merges without overwriting teacher text');
    assert(modal.includes('onApplyComposedSummary={handleApplyComposedSummary}'), 'Modal wires the handler into the picker');
    assert(
      modal.includes("if (composed.homeworkAr?.trim() && !lessonNextHomework.trim())"),
      'Homework fills only when the homework field is still empty'
    );
  }

  console.log(`\nGrain Free Summary Composer Tests Summary: ${passed} passed, ${failed} failed.`);
  return { passed, failed, errors };
}

if (process.argv[1]?.endsWith('grainFreeSummaryComposer.test.ts')) {
  runGrainFreeSummaryComposerTests()
    .then((result) => {
      if (result.failed > 0) process.exit(1);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
