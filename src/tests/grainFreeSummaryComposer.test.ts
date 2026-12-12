/**
 * Tests for the AI lecture summary (REBUILT 2026-12-11).
 *
 * Abdo re-scoped the lesson report: the old title choices / composed-
 * summary merge / preset chips / deterministic template fallback are
 * GONE. The only fill path is one free Gemini call reading the WHOLE
 * Grain lecture (full AI summary + full transcript + template sections),
 * personalized with the lesson's participants (solo: the boy's name;
 * group: "الطلاب") and the teacher's own per-student evaluations.
 *
 * Covers:
 *  1. Prompt: full transcript (never a 4000-char excerpt), full AI
 *     summary, template sections, participant rule (solo name vs group
 *     "الطلاب"), evaluation section (solo woven in / group one sentence
 *     per student), homework-only-if-explicit.
 *  2. AI composer (mocked generateText): valid JSON -> source 'ai';
 *     garbage JSON / thrown quota error / too-thin output -> NULL
 *     (no deterministic fallback any more); no source at all -> null
 *     WITHOUT calling the model (no wasted quota).
 *  3. Participants resolver: group students / solo studentName / none.
 *  4. Evaluation formatter: level label + skill scores + note + previous
 *     homework mark; null when the teacher entered nothing (never
 *     inferred); buildStudentEvaluationTexts includes evaluated students
 *     only.
 *  5. Apply helper: explanation replaced with the reviewed summary;
 *     homework replaced only when the lecture assigned one, otherwise
 *     the field is left exactly as it was (never a "not found" sentence).
 *  6. Report formatter: title + sentences + homework line (only when set).
 *  7. Draft integration (test adapter): generateEducationalDraftForRecording
 *     attaches composedSummary (source 'ai') when the AI summary is ready,
 *     caches it across retries (one AI call for the same summary),
 *     leaves it null for a metadata-only draft, honours
 *     composeSummary: false, passes participants + evaluations into the
 *     prompt, and does NOT cache a null (a retry after an AI failure
 *     really re-runs the AI).
 *  8. Wiring: picker shows ONLY the tap-option lists (German title
 *     options + Arabic homework options, Abdo 2026-12-11 19:40 EET) —
 *     the long summary paragraph is GONE from the card; modal applies
 *     via applyLectureTitleToReport / applyLectureHomeworkToReport;
 *     the long-summary apply button is GONE; no auto-apply, no
 *     presets, no merge, no dedupe anywhere.
 *  9. German title options: the prompt asks for 5 short German titles
 *     in the same JSON; the parser accepts 3–6 distinct titles, rejects
 *     homework mentions / too-short / too-long / duplicate titles, and
 *     never fails the summary when the options are unusable; the title
 *     apply helper replaces the explanation with the title only and
 *     never touches the homework field.
 * 10. Arabic homework options: the prompt asks for short Arabic
 *     homework options in the same JSON (one per homework actually
 *     assigned); the parser accepts 1–4 distinct options, rejects
 *     "no homework" statements / too-short / duplicates, and never
 *     fails the summary when the options are unusable; homeworkAr is
 *     derived from the options; the homework apply helper replaces
 *     the homework field with the chosen option only and never touches
 *     the explanation field; no options at all when the lecture
 *     assigned no homework.
 *
 * The real Gemini model is NEVER called here.
 * Run with: tsx src/tests/grainFreeSummaryComposer.test.ts
 */

import {
  composeLectureSummary,
  buildLectureSummaryPrompt,
  buildParticipantInstruction,
  resolveLectureParticipantNames,
  formatStudentEvaluationAr,
  buildStudentEvaluationTexts,
  applyLectureSummaryToReport,
  applyLectureTitleToReport,
  applyLectureHomeworkToReport,
  parseLectureTitleOptions,
  parseLectureHomeworkOptions,
  formatLectureSummaryForReport,
  type LectureSummaryInput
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

  const longTranscript = `Lehrer: Heute lernen wir die Zahlen von 1 bis 100. `.repeat(400);
  const fullInput: LectureSummaryInput = {
    title: 'Die Zahlen von 1 bis 100',
    aiSummary:
      'The lesson covered numbers from 1 to 100, compound numbers like einundzwanzig, and the -zig endings. Homework: workbook page 12 exercises 1-3.',
    transcript: longTranscript,
    templateSections: [{ title: 'Key points', content: 'compound numbers, -zig endings' }],
    participants: ['Abdullah', 'Yemna'],
    studentEvaluations: [{ name: 'Abdullah', evaluationAr: 'المستوى: ممتاز؛ المشاركة 10/10' }]
  };

  // 1a. Prompt carries the WHOLE transcript (not a 4000-char excerpt).
  {
    const prompt = buildLectureSummaryPrompt(fullInput);
    assert(prompt.includes(longTranscript.slice(0, 5000)), 'Prompt carries the full transcript, not an excerpt');
    assert(prompt.includes('compound numbers, -zig endings'), 'Prompt carries the template sections');
    assert(prompt.includes('The lesson covered numbers from 1 to 100'), 'Prompt carries the full Grain AI summary');
    assert(prompt.includes('لا تضف'), 'Prompt forbids adding invented content');
    assert(prompt.includes('لا تقترح واجباً من عندك'), 'Prompt forbids inventing homework');
  }

  // 1b. Participants: solo -> the boy's name; group -> "الطلاب" + count.
  {
    const solo = buildParticipantInstruction(['Abdullah']);
    assert(solo.includes('Abdullah'), 'Solo instruction uses the boy’s name');
    assert(solo.includes('فردية'), 'Solo instruction says the lesson is one-to-one');
    assert(solo.includes('لا تستخدم كلمة «الطلاب»'), 'Solo instruction forbids saying "الطلاب"');
    const group = buildParticipantInstruction(['Adam', 'Saif', 'Jahia', 'Farida']);
    assert(group.includes('الطلاب'), 'Group instruction uses "الطلاب"');
    assert(group.includes('4 طلاب'), 'Group instruction carries the student count');
    const unknown = buildParticipantInstruction([]);
    assert(unknown.includes('الطلاب'), 'Unknown participants default to "الطلاب"');
    const prompt = buildLectureSummaryPrompt({ ...fullInput, participants: ['Abdullah'], studentEvaluations: [] });
    assert(prompt.includes('Abdullah'), 'Solo prompt names the boy');
  }

  // 1c. Evaluations in the prompt: solo woven in, group one sentence each.
  {
    const soloPrompt = buildLectureSummaryPrompt({
      ...fullInput,
      participants: ['Abdullah'],
      studentEvaluations: [{ name: 'Abdullah', evaluationAr: 'المستوى: ممتاز؛ المشاركة 10/10' }]
    });
    assert(soloPrompt.includes('تقييم المعلم للطالب'), 'Prompt carries the teacher evaluation section');
    assert(soloPrompt.includes('المستوى: ممتاز'), 'Prompt carries the evaluation itself');
    assert(soloPrompt.includes('باسمه'), 'Solo personalization uses his name');
    const groupPrompt = buildLectureSummaryPrompt({
      ...fullInput,
      participants: ['Adam', 'Saif'],
      studentEvaluations: [
        { name: 'Adam', evaluationAr: 'المستوى: جيد؛ الفهم 7/10' },
        { name: 'Saif', evaluationAr: 'المستوى: يحتاج دعم؛ الفهم 4/10' }
      ]
    });
    assert(groupPrompt.includes('جملة قصيرة واحدة لكل طالب'), 'Group personalization asks one sentence per student');
    assert(groupPrompt.includes('يحتاج دعم'), 'Group prompt carries each student’s evaluation');
    const noEvalPrompt = buildLectureSummaryPrompt({ ...fullInput, studentEvaluations: [] });
    assert(!noEvalPrompt.includes('تقييم المعلم للطالب'), 'No evaluation section when the teacher evaluated nobody');
  }

  // 2a. AI composer: valid JSON -> source 'ai', fields from the model.
  {
    let calls = 0;
    let seenPrompt = '';
    const mockGenerate = async (prompt: string) => {
      calls++;
      seenPrompt = prompt;
      return JSON.stringify({
        title: 'Die Schulfächer',
        explainedAr: 'تعلّم الطلاب أسماء المواد الدراسية بالألمانية وتدرّبوا على استخدامها في جمل. كما راجعوا الأعداد من خلال اختبار سريع.',
        homeworkAr: 'حل تمارين الكتاب صفحة 20'
      });
    };
    const { summary, source } = await composeLectureSummary(fullInput, { generateText: mockGenerate });
    assert(calls === 1, 'AI composer calls the model exactly once');
    assert(source === 'ai', `Valid AI JSON -> source 'ai' (got ${source})`);
    assert(summary?.title === 'Die Schulfächer', 'AI title used');
    assert(summary?.homeworkAr === 'حل تمارين الكتاب صفحة 20', 'AI homework used');
    assert(
      (summary?.homeworkOptionsAr || []).length === 1 &&
        summary?.homeworkOptionsAr?.[0] === 'حل تمارين الكتاب صفحة 20',
      'Legacy homeworkAr string is read as one homework option'
    );
    assert(seenPrompt.includes('Abdullah'), 'Model prompt saw the participants');
  }

  // 2b. Garbage JSON from the model -> NULL now (no deterministic fallback).
  {
    const mockGenerate = async () => 'not json at all {{{';
    const { summary, source } = await composeLectureSummary(fullInput, { generateText: mockGenerate });
    assert(summary === null && source === null, 'Garbage AI JSON -> null, never a synthesised fallback');
  }

  // 2c. Model throws (quota/offline) -> null, report never blocked.
  {
    const quotaErr = Object.assign(new Error('429 RESOURCE_EXHAUSTED'), { status: 429 });
    const mockGenerate = async () => {
      throw quotaErr;
    };
    const { summary, source } = await composeLectureSummary(fullInput, { generateText: mockGenerate });
    assert(summary === null && source === null, 'Thrown model error -> null, never a synthesised fallback');
  }

  // 2d. Too-thin AI output (empty explained) -> null.
  {
    const mockGenerate = async () =>
      JSON.stringify({ title: 'X', explainedAr: '', homeworkAr: null });
    const { summary, source } = await composeLectureSummary(fullInput, { generateText: mockGenerate });
    assert(summary === null && source === null, 'Empty explainedAr -> null');
  }

  // 2e. AI says no homework -> homeworkAr null (honest "not found").
  {
    const mockGenerate = async () =>
      JSON.stringify({
        title: 'Akkusativ',
        explainedAr: 'شرح المعلم حالة Akkusativ وتدرّب الطلاب على تحويل der إلى den في جمل من الحصة.',
        homeworkAr: null
      });
    const { summary, source } = await composeLectureSummary(fullInput, { generateText: mockGenerate });
    assert(source === 'ai', 'No-homework answer is still a valid AI summary');
    assert(summary?.homeworkAr === null, 'Homework is null when the lecture assigned none');
    assert((summary?.homeworkOptionsAr || []).length === 0, 'No homework options when the lecture assigned none');
  }

  // 2f. No source -> model never called (no wasted quota), null result.
  {
    let calls = 0;
    const mockGenerate = async () => {
      calls++;
      return '{}';
    };
    const { summary, source } = await composeLectureSummary({}, { generateText: mockGenerate });
    assert(calls === 0, 'Model is NOT called when Grain has no lecture material yet');
    assert(summary === null && source === null, 'No source -> null summary');
  }

  // 3. Participants resolver.
  {
    const students: any[] = [
      { id: 's1', name: 'Adam', groupId: 'g1', status: 'active' },
      { id: 's2', name: 'Saif', groupId: 'g1', status: 'active' },
      { id: 's3', name: 'Old', groupId: 'g1', status: 'archived' },
      { id: 's4', name: 'Other', groupId: 'g2', status: 'active' }
    ];
    assert(
      JSON.stringify(resolveLectureParticipantNames({ groupId: 'g1' } as any, students)) === JSON.stringify(['Adam', 'Saif']),
      'Group participants are the active group students only'
    );
    assert(
      JSON.stringify(resolveLectureParticipantNames({ groupId: 'g1', studentName: 'Taleen' } as any, students)) === JSON.stringify(['Adam', 'Saif']),
      'Group students win over a stray studentName'
    );
    assert(
      JSON.stringify(resolveLectureParticipantNames({ studentName: 'Taleen' } as any, students)) === JSON.stringify(['Taleen']),
      'Solo lesson uses the named student'
    );
    assert(
      JSON.stringify(resolveLectureParticipantNames({} as any, students)) === JSON.stringify([]),
      'No group and no name -> unknown participants'
    );
  }

  // 4a. Evaluation formatter: level + scores + note + previous homework.
  {
    const text = formatStudentEvaluationAr(
      { level: 'excellent', participationScore: 10, understandingScore: 9, memorizationScore: 0 } as any,
      'شارك بحماس',
      'yes'
    );
    assert(text !== null, 'Evaluation formats when the teacher entered data');
    assert(text!.includes('المستوى: ممتاز'), 'Level label in Arabic');
    assert(text!.includes('المشاركة 10/10'), 'Skill score included');
    assert(text!.includes('الفهم 9/10'), 'Second skill score included');
    assert(!text!.includes('الحفظ'), 'Zero scores are not listed');
    assert(text!.includes('ملاحظة المعلم: شارك بحماس'), 'Teacher note included');
    assert(text!.includes('الواجب السابق: تم'), 'Previous-homework mark included');
    const noMark = formatStudentEvaluationAr({ level: 'needs_support' } as any, '', 'no');
    assert(noMark === 'المستوى: يحتاج دعم؛ الواجب السابق: لم يتم', `Needs-support formats (got ${noMark})`);
  }

  // 4b. Nothing entered -> null (never an inferred judgement).
  {
    assert(formatStudentEvaluationAr(undefined, '', undefined) === null, 'No performance and no note -> null');
    assert(formatStudentEvaluationAr({} as any, '   ', undefined) === null, 'Empty performance object -> null');
    assert(
      formatStudentEvaluationAr({ participationScore: 0 } as any, '', undefined) === null,
      'A zero score alone is not an evaluation'
    );
  }

  // 4c. buildStudentEvaluationTexts includes evaluated students only.
  {
    const list = buildStudentEvaluationTexts(
      [
        { id: 's1', name: 'Adam' },
        { id: 's2', name: 'Saif' },
        { id: 's3', name: 'Jahia' }
      ] as any,
      { s1: { level: 'good', understandingScore: 8 } as any, s3: {} as any } as any,
      { s2: 'انتبه جيداً' } as any,
      { s1: 'yes' } as any
    );
    assert(list.length === 2, `Only evaluated students are included (got ${list.length})`);
    assert(list[0].name === 'Adam' && list[0].evaluationAr.includes('المستوى: جيد'), 'Adam evaluation kept');
    assert(list[1].name === 'Saif' && list[1].evaluationAr.includes('انتبه جيداً'), 'Note-only evaluation kept');
  }

  // 5. Apply helper: replace explanation, homework only when assigned.
  {
    const summary = {
      title: 'Akkusativ',
      explainedAr: 'شرح المعلم حالة Akkusativ وتدرّب الطلاب على تحويل der إلى den.',
      homeworkAr: 'حل تمارين صفحة 12'
    };
    const applied = applyLectureSummaryToReport('نص قديم كتبه المعلم', '', summary);
    assert(applied.explanation.startsWith('Akkusativ'), 'Apply replaces the explanation with the reviewed summary');
    assert(!applied.explanation.includes('نص قديم'), 'Apply does not merge/append old text');
    assert(applied.homework === 'حل تمارين صفحة 12', 'Apply fills the homework the lecture assigned');
    assert(applied.explanationChanged && applied.homeworkChanged, 'Apply reports both fields changed');
    const noHw = applyLectureSummaryToReport('', 'واجب كتبه المعلم', { ...summary, homeworkAr: null });
    assert(noHw.homework === 'واجب كتبه المعلم', 'No lecture homework -> homework field left exactly as it was');
    assert(!noHw.homeworkChanged, 'No-homework apply reports the homework unchanged');
    assert(!formatLectureSummaryForReport({ ...summary, homeworkAr: null }).includes('لم يُذكر'), 'The "not found" note is card-only, never stored in the field');
    const same = applyLectureSummaryToReport(applied.explanation, applied.homework, summary);
    assert(!same.explanationChanged && !same.homeworkChanged, 'Re-applying the same summary is a no-op');
  }

  // 9. German title options (Abdo 2026-12-11 17:02 EET): short German
  //    titles for what was explained, from the SAME Gemini call.
  {
    const prompt = buildLectureSummaryPrompt(fullInput);
    assert(prompt.includes('titlesDe'), 'Prompt asks the AI for German title options in the same JSON');
    assert(prompt.includes('Hausaufgabe'), 'Prompt forbids homework inside the title options');
    assert(prompt.includes('8 كلمات'), 'Prompt bounds each title to 2–8 words');

    const valid = parseLectureTitleOptions([
      'Die Zahlen von 1 bis 100',
      'Die zusammengesetzten Zahlen',
      'Die -zig-Endungen',
      'Zahlen bis 100 üben',
      'Einundzwanzig und mehr'
    ]);
    assert(valid.length === 5, `Five valid German titles pass (got ${valid.length})`);
    assert(valid[0] === 'Die Zahlen von 1 bis 100', 'Titles are kept verbatim, in order');

    // Homework mention / too short / too long / duplicate -> rejected.
    assert(
      parseLectureTitleOptions(['Die Zahlen', 'Hausaufgabe Seite 12', 'Zahlen', 'Die Zahlen', 'x']).length === 0,
      'Homework titles, one-word titles and duplicates are rejected (fewer than 3 left -> none)'
    );
    assert(
      parseLectureTitleOptions([
        'Die Zahlen von 1 bis 100',
        'Die zusammengesetzten Zahlen',
        'Die -zig-Endungen',
        'Hausaufgabe Seite 12'
      ]).length === 3,
      'A homework title is dropped but the other three survive'
    );
    assert(
      parseLectureTitleOptions(['Die Zahlen von 1 bis 100 und noch viel mehr dazu und weiter']).length === 0,
      'A title with more than 8 words is rejected'
    );
    assert(parseLectureTitleOptions(undefined).length === 0, 'Missing titlesDe -> no options, never a crash');
    assert(parseLectureTitleOptions('Die Zahlen').length === 0, 'A non-array titlesDe -> no options');

    // The composer carries titlesDe through (same call, no extra quota).
    const composed = await composeLectureSummary(fullInput, {
      generateText: async () =>
        JSON.stringify({
          title: 'Die Zahlen von 1 bis 100',
          explainedAr: 'شرح المعلم الأعداد من 1 إلى 100 والأعداد المركبة مثل einundzwanzig. وتدرّب الطلاب على نطقها وكتابتها.',
          homeworkAr: 'حل تمارين الكتاب صفحة 12',
          titlesDe: ['Die Zahlen von 1 bis 100', 'Die zusammengesetzten Zahlen', 'Die -zig-Endungen']
        })
    });
    assert(composed.summary?.titlesDe?.length === 3, 'Composer returns the German title options with the summary');
    assert(composed.summary?.titlesDe?.[0] === 'Die Zahlen von 1 bis 100', 'First title option is the lesson topic');
    const noTitles = await composeLectureSummary(fullInput, {
      generateText: async () =>
        JSON.stringify({
          title: 'Die Zahlen von 1 bis 100',
          explainedAr: 'شرح المعلم الأعداد من 1 إلى 100 والأعداد المركبة مثل einundzwanzig. وتدرّب الطلاب على نطقها وكتابتها.',
          homeworkAr: null
        })
    });
    assert(noTitles.summary !== null, 'A summary without titlesDe is still a valid summary');
    assert((noTitles.summary?.titlesDe || []).length === 0, 'Missing titlesDe -> empty options, not a failure');

    // Title apply: ONLY the chosen title into the explanation field.
    const titleApplied = applyLectureTitleToReport('نص قديم طويل كتبه الملخص', 'Die Schulfächer und die Verben');
    assert(titleApplied.explanation === 'Die Schulfächer und die Verben', 'Title apply writes only the chosen German title');
    assert(!titleApplied.explanation.includes('نص قديم'), 'Title apply replaces the old field text, never merges');
    assert(titleApplied.explanationChanged, 'Title apply reports the field changed');
    const titleSame = applyLectureTitleToReport('Die Schulfächer und die Verben', 'Die Schulfächer und die Verben');
    assert(!titleSame.explanationChanged, 'Re-tapping the same title is a no-op');
  }

  // 10. Arabic homework options (Abdo 2026-12-11 19:40 EET): short
  //    Arabic homework options for "Nächste Hausaufgabe", from the SAME
  //    Gemini call — one option per homework actually assigned.
  {
    const prompt = buildLectureSummaryPrompt(fullInput);
    assert(prompt.includes('homeworkOptionsAr'), 'Prompt asks the AI for Arabic homework options in the same JSON');
    assert(prompt.includes('لا تقترح واجباً من عندك'), 'Prompt forbids inventing homework options');
    assert(prompt.includes('[]'), 'Prompt says an empty array when the lecture assigned no homework');

    const valid = parseLectureHomeworkOptions([
      'حل تمارين الكتاب صفحة 12',
      'حفظ كلمات الدرس',
      'كتابة 5 جمل عن العائلة'
    ]);
    assert(valid.length === 3, `Three valid homework options pass (got ${valid.length})`);
    assert(valid[0] === 'حل تمارين الكتاب صفحة 12', 'Homework options are kept verbatim, in order');

    // "No homework" statements / too short / duplicates -> rejected.
    assert(
      parseLectureHomeworkOptions(['لم يُذكر واجب في المحاضرة', 'حل صفحة 12']).length === 1,
      'A "no homework" line is dropped but the real option survives'
    );
    assert(
      parseLectureHomeworkOptions(['لم يُذكر واجب في المحاضرة']).length === 0,
      'A "no homework" line alone -> no options at all (honest empty state)'
    );
    assert(
      parseLectureHomeworkOptions(['حل صفحة 12', 'حل صفحة 12', 'حفظ الكلمات']).length === 2,
      'Duplicate homework options are dropped'
    );
    assert(parseLectureHomeworkOptions(['ح', 'ab']).length === 0, 'Too-short options are rejected');
    assert(parseLectureHomeworkOptions(undefined).length === 0, 'Missing homeworkOptionsAr -> no options, never a crash');
    assert(parseLectureHomeworkOptions(null).length === 0, 'Null homeworkOptionsAr -> no options');
    assert(parseLectureHomeworkOptions(42).length === 0, 'A non-array/non-string homeworkOptionsAr -> no options');
    assert(
      parseLectureHomeworkOptions([
        'حل صفحة 1',
        'حل صفحة 2',
        'حل صفحة 3',
        'حل صفحة 4',
        'حل صفحة 5',
        'حل صفحة 6',
        'حل صفحة 7',
        'حل صفحة 8',
        'حل صفحة 9',
        'حل صفحة 10'
      ]).length === 8,
      'Homework options are capped at 8 (Abdo 2026-12-12)'
    );
    // A single string (not an array) is one option.
    assert(
      JSON.stringify(parseLectureHomeworkOptions('حل تمارين صفحة 12')) ===
        JSON.stringify(['حل تمارين صفحة 12']),
      'A single homework string is read as one option'
    );
    // A >150-char option is trimmed to the cap, not dropped.
    const longOption = parseLectureHomeworkOptions(['حل ' + 'تمارين '.repeat(60)]);
    assert(longOption.length === 1 && longOption[0].length <= 150, 'An over-long option is trimmed to 150 chars');

    // The composer carries homeworkOptionsAr through (same call, no
    // extra quota) and derives homeworkAr from the options.
    const composed = await composeLectureSummary(fullInput, {
      generateText: async () =>
        JSON.stringify({
          title: 'Die Zahlen von 1 bis 100',
          explainedAr: 'شرح المعلم الأعداد من 1 إلى 100 والأعداد المركبة مثل einundzwanzig. وتدرّب الطلاب على نطقها وكتابتها.',
          homeworkOptionsAr: ['حل تمارين الكتاب صفحة 12', 'حفظ كلمات الدرس'],
          titlesDe: ['Die Zahlen von 1 bis 100', 'Die zusammengesetzten Zahlen', 'Die -zig-Endungen']
        })
    });
    assert(composed.summary?.homeworkOptionsAr?.length === 2, 'Composer returns the homework options with the summary');
    assert(
      composed.summary?.homeworkOptionsAr?.[0] === 'حل تمارين الكتاب صفحة 12',
      'First homework option is the assigned homework'
    );
    assert(
      composed.summary?.homeworkAr === 'حل تمارين الكتاب صفحة 12؛ حفظ كلمات الدرس',
      'homeworkAr is derived from the options (joined), never a second source of truth'
    );
    const noHw = await composeLectureSummary(fullInput, {
      generateText: async () =>
        JSON.stringify({
          title: 'Die Zahlen von 1 bis 100',
          explainedAr: 'شرح المعلم الأعداد من 1 إلى 100 والأعداد المركبة مثل einundzwanzig. وتدرّب الطلاب على نطقها وكتابتها.',
          homeworkOptionsAr: [],
          titlesDe: ['Die Zahlen von 1 bis 100', 'Die zusammengesetzten Zahlen', 'Die -zig-Endungen']
        })
    });
    assert(noHw.summary !== null, 'A summary with an empty homework list is still a valid summary');
    assert((noHw.summary?.homeworkOptionsAr || []).length === 0, 'Empty homeworkOptionsAr -> no options');
    assert(noHw.summary?.homeworkAr === null, 'Empty homeworkOptionsAr -> homeworkAr null');

    // Homework apply: ONLY the chosen option into the homework field.
    const hwApplied = applyLectureHomeworkToReport('واجب قديم كتبه المعلم', 'حل تمارين الكتاب صفحة 12');
    assert(hwApplied.homework === 'حل تمارين الكتاب صفحة 12', 'Homework apply writes only the chosen homework option');
    assert(!hwApplied.homework.includes('واجب قديم'), 'Homework apply replaces the old field text, never merges');
    assert(hwApplied.homeworkChanged, 'Homework apply reports the field changed');
    const hwSame = applyLectureHomeworkToReport('حل تمارين الكتاب صفحة 12', 'حل تمارين الكتاب صفحة 12');
    assert(!hwSame.homeworkChanged, 'Re-tapping the same homework option is a no-op');
  }

  // 6. Report formatter.
  {
    const withHw = formatLectureSummaryForReport({
      title: 'Die Zahlen von 1 bis 100',
      explainedAr: 'تم شرح الأعداد من 1 إلى 100 في هذه الحصة.',
      homeworkAr: 'حل تمارين صفحة 12'
    });
    assert(withHw.startsWith('Die Zahlen von 1 bis 100'), 'Formatter starts with the title');
    assert(withHw.includes('الواجب: حل تمارين صفحة 12'), 'Formatter adds the homework line');
    assert(!/Behandelte Inhalte|Übungen und Aktivitäten/.test(withHw), 'Formatter never dumps sections');
    const withoutHw = formatLectureSummaryForReport({
      title: 'Akkusativ',
      explainedAr: 'تم شرح قاعدة Akkusativ في هذه الحصة.',
      homeworkAr: null
    });
    assert(!withoutHw.includes('الواجب'), 'No homework line when homework is null');
  }

  // 7. Draft integration via the Grain test adapter.
  {
    const mockDetails: Record<string, any> = {
      rec_lecture_1: {
        id: 'rec_lecture_1',
        ai_summary: {
          text: 'The lesson covered numbers from 1 to 100 and compound numbers like einundzwanzig. Homework: workbook page 12.'
        },
        ai_template_sections: [{ title: 'Key points', content: 'compound numbers' }]
      },
      rec_lecture_empty: { id: 'rec_lecture_empty', ai_template_sections: [] },
      rec_lecture_1b: {
        id: 'rec_lecture_1b',
        ai_summary: {
          text: 'The lesson covered numbers from 1 to 100 and compound numbers like einundzwanzig. Homework: workbook page 12.'
        },
        ai_template_sections: []
      },
      rec_lecture_1c: {
        id: 'rec_lecture_1c',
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
          if (recordingId === 'rec_lecture_empty') {
            return { httpStatus: 404, bodyText: JSON.stringify({ error: 'not_found' }) };
          }
          return {
            httpStatus: 200,
            bodyText: JSON.stringify({
              rawText: 'Lehrer: Heute lernen wir die Zahlen von 1 bis 100 und die Hausaufgabe ist Seite 12. '.repeat(50)
            })
          };
        }
        return { httpStatus: 200, bodyText: JSON.stringify({}) };
      }
    } as any);

    let aiCalls = 0;
    const seenPrompts: string[] = [];
    const mockGenerate = async (prompt: string) => {
      aiCalls++;
      seenPrompts.push(prompt);
      return JSON.stringify({
        title: 'Die Zahlen von 1 bis 100',
        explainedAr: 'شرح المعلم الأعداد من 1 إلى 100 والأعداد المركبة مثل einundzwanzig. وتدرّب الطلاب على نطقها وكتابتها.',
        homeworkOptionsAr: ['حل تمارين الكتاب صفحة 12', 'حفظ كلمات الدرس'],
        titlesDe: ['Die Zahlen von 1 bis 100', 'Die zusammengesetzten Zahlen', 'Die -zig-Endungen']
      });
    };
    const lesson: any = { id: 'les_1', groupId: 'g1', title: 'Adam Lektion', durationMinutes: 60 };
    const groupStudents: any[] = [
      { id: 's1', name: 'Adam', groupId: 'g1', status: 'active' },
      { id: 's2', name: 'Saif', groupId: 'g1', status: 'active' }
    ];
    const recording: any = {
      id: 'rec_lecture_1',
      title: 'Adam Lektion',
      recordingUrl: 'https://grain.com/share/recording/rec_lecture_1',
      durationMinutes: 60,
      startTimestamp: '2026-12-11T07:30:00Z'
    };
    const res = await generateEducationalDraftForRecording(recording, {
      lesson,
      students: groupStudents,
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
      res.draft?.composedSummary?.homeworkAr === 'حل تمارين الكتاب صفحة 12؛ حفظ كلمات الدرس',
      'Draft carries the composed homework (derived from the options)'
    );
    assert(res.draft?.composedSummarySource === 'ai', `Composed source is 'ai' (got ${res.draft?.composedSummarySource})`);
    assert(aiCalls === 1, 'One AI call for the draft');
    assert(
      (res.draft?.lectureTitleOptionsDe || []).length === 3,
      'Draft carries the German title options from the SAME single AI call (no extra quota)'
    );
    assert(
      res.draft?.lectureTitleOptionsDe?.[0] === 'Die Zahlen von 1 bis 100',
      'First title option is the lesson topic'
    );
    assert(
      (res.draft?.lectureHomeworkOptionsAr || []).length === 2,
      'Draft carries the Arabic homework options from the SAME single AI call (no extra quota)'
    );
    assert(
      res.draft?.lectureHomeworkOptionsAr?.[0] === 'حل تمارين الكتاب صفحة 12',
      'First homework option is the assigned homework'
    );
    assert(
      seenPrompts[0].includes('الطلاب') && seenPrompts[0].includes('2 طلاب'),
      'Draft prompt knew it was a group lesson (count + "الطلاب")'
    );
    assert(
      seenPrompts[0].includes('Heute lernen wir die Zahlen'),
      'Draft prompt carried the full transcript, not just title fragments'
    );

    // Same recording + same summary again -> cache, no second AI call.
    const res2 = await generateEducationalDraftForRecording(recording, {
      lesson,
      students: groupStudents,
      includeTranscriptAnalysis: true,
      generateText: mockGenerate
    });
    assert(aiCalls === 1, 'Retry reuses the cached composed summary (no second AI call)');
    assert(res2.draft?.composedSummary?.title === 'Die Zahlen von 1 bis 100', 'Cached summary still attached');

    // Same recording but now WITH an evaluation -> a fresh AI call (new key).
    const resEval = await generateEducationalDraftForRecording(recording, {
      lesson,
      students: groupStudents,
      includeTranscriptAnalysis: true,
      studentEvaluations: [{ name: 'Adam', evaluationAr: 'المستوى: ممتاز؛ المشاركة 10/10' }],
      generateText: mockGenerate
    });
    assert(aiCalls === 2, 'Evaluations change the cache key — a draft with evaluations really re-runs the AI');
    assert(
      seenPrompts[1].includes('المستوى: ممتاز'),
      'Draft prompt with evaluations carried the teacher evaluation'
    );

    // AI failure -> null AND not cached: the next retry really retries.
    let failCalls = 0;
    const failingGenerate = async () => {
      failCalls++;
      throw new Error('429 RESOURCE_EXHAUSTED');
    };
    const failRecording: any = { ...recording, id: 'rec_lecture_1c', title: 'Adam Lektion' };
    const failRes = await generateEducationalDraftForRecording(failRecording, {
      lesson,
      students: groupStudents,
      includeTranscriptAnalysis: true,
      generateText: failingGenerate
    });
    assert(failRes.draft?.composedSummary === null, 'AI failure leaves composedSummary null (no fallback text)');
    assert(failRes.draft?.lectureTitleOptionsDe === null, 'AI failure leaves the title options null too');
    assert(failRes.draft?.lectureHomeworkOptionsAr === null, 'AI failure leaves the homework options null too');
    assert(failCalls === 1, 'One failed AI call');
    const failRes2 = await generateEducationalDraftForRecording(failRecording, {
      lesson,
      students: groupStudents,
      includeTranscriptAnalysis: true,
      generateText: failingGenerate
    });
    assert(failCalls === 2, 'A null result is NOT cached — the retry really retries the AI');

    // Metadata-only recording -> composedSummary null, draft still succeeds.
    const emptyRecording: any = {
      id: 'rec_lecture_empty',
      title: 'Kinda und Judy Lektion',
      recordingUrl: 'https://grain.com/share/recording/rec_lecture_empty',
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
    assert(emptyRes.draft?.lectureTitleOptionsDe === null, 'No title options when Grain has no summary yet');
    assert(emptyRes.draft?.lectureHomeworkOptionsAr === null, 'No homework options when Grain has no summary yet');

    // composeSummary: false -> no composition even with a ready summary.
    const skippedRes = await generateEducationalDraftForRecording(
      { ...recording, id: 'rec_lecture_1b', title: 'Adam Lektion' } as any,
      { includeTranscriptAnalysis: true, composeSummary: false, generateText: mockGenerate }
    );
    assert(skippedRes.draft?.composedSummary === null, 'composeSummary:false leaves composedSummary null');
    assert(skippedRes.draft?.lectureTitleOptionsDe === null, 'composeSummary:false leaves the title options null');
    assert(skippedRes.draft?.lectureHomeworkOptionsAr === null, 'composeSummary:false leaves the homework options null');

    __setGrainServiceTestAdapter(null);
  }

  // 8. Wiring (title picker 2026-12-11 17:02 EET; homework picker +
  //    card declutter 2026-12-11 19:40 EET): the picker shows ONLY the
  //    tap-option lists — German title options (one tap writes ONLY the
  //    chosen German title into "Behandelter Stoff") and Arabic
  //    homework options (one tap writes ONLY the chosen homework into
  //    "Nächste Hausaufgabe"); the long summary paragraph is GONE from
  //    the card entirely. Modal applies via applyLectureTitleToReport /
  //    applyLectureHomeworkToReport. The long-summary apply button is
  //    GONE — no long text may land in any report field any more. No
  //    auto-apply, no presets, no merge, no dedupe.
  {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const read = (p: string) => fs.readFileSync(path.resolve(process.cwd(), p), 'utf8');
    const picker = read('src/components/GrainTitlePicker.tsx');
    assert(picker.includes('onApplyLectureTitle'), 'Picker accepts onApplyLectureTitle');
    assert(picker.includes('draft?.lectureTitleOptionsDe'), 'Picker reads the German title options from the draft');
    assert(picker.includes('handleToggleLectureTitle'), 'Picker has the title multi-select toggle handler');
    assert(picker.includes('selectedTitles'), 'Picker tracks multi-selected titles');
    assert(picker.includes('onApplyLectureHomework'), 'Picker accepts onApplyLectureHomework');
    assert(picker.includes('draft?.lectureHomeworkOptionsAr'), 'Picker reads the Arabic homework options from the draft');
    assert(picker.includes('handleToggleLectureHomework'), 'Picker has the homework multi-select toggle handler');
    assert(picker.includes('selectedHomework'), 'Picker tracks multi-selected homework');
    assert(!picker.includes('onApplyLectureSummary'), 'No long-summary apply prop remains in the picker');
    assert(!picker.includes('handleApplyLectureSummary'), 'No long-summary apply handler remains');
    assert(!picker.includes('إضافة الملخص إلى التقرير'), 'No "add the whole summary to the report" button remains');
    assert(picker.includes('draft?.composedSummary'), 'Picker still reads draft.composedSummary (ready gate + applied key)');
    assert(!picker.includes('{composed.explainedAr}'), 'The long Arabic explanation paragraph is NOT rendered on the card');
    assert(!picker.includes('{composed.title}'), 'The summary title line is NOT rendered on the card');
    assert(!picker.includes('composed.homeworkAr'), 'The "Hausaufgabe: ..." paragraph is NOT rendered on the card');
    assert(picker.includes('لم يُذكر واجب في المحاضرة'), 'Picker shows the honest no-homework line when no homework options exist');
    assert(!picker.includes('handlePersonalize'), 'No personalize re-run remains — the paragraph it re-worded is gone');
    assert(!picker.includes('composedEvalKeyRef'), 'No personalize tracking remains');
    assert(picker.includes('studentEvaluations'), 'Picker receives the teacher evaluations');
    assert(!picker.includes('summaryOptions'), 'No old title-choice list remains in the picker');
    assert(!picker.includes('handlePick'), 'No old title-pick handler remains');
    assert(!picker.includes('auto: true'), 'No auto-apply of any Grain title');
    assert(!picker.includes('onApplyTitle'), 'No stale title-apply prop remains');
    const modal = read('src/components/LessonControlModal.tsx');
    assert(modal.includes('handleApplyLectureTitle'), 'Modal has the lecture-title apply handler');
    assert(modal.includes('applyLectureTitleToReport(lessonWhatWasTaught, title)'), 'Modal applies the chosen title only — homework untouched');
    assert(modal.includes('onApplyLectureTitle={handleApplyLectureTitle}'), 'Modal wires the title handler into the picker');
    assert(modal.includes('handleApplyLectureHomework'), 'Modal has the lecture-homework apply handler');
    assert(modal.includes('applyLectureHomeworkToReport(lessonNextHomework, homework)'), 'Modal applies the chosen homework only — explanation untouched');
    assert(modal.includes('onApplyLectureHomework={handleApplyLectureHomework}'), 'Modal wires the homework handler into the picker');
    assert(!modal.includes('handleApplyLectureSummary'), 'Modal no longer applies the whole long summary');
    assert(!modal.includes('applyLectureSummaryToReport(lessonWhatWasTaught, lessonNextHomework, composed)'), 'Modal no longer fills the report from the long summary');
    assert(!modal.includes('applyLectureSummaryToReport'), 'Modal never applies the long summary anywhere');
    assert(modal.includes('lectureStudentEvaluations'), 'Modal passes the teacher evaluations to the picker');
    assert(!modal.includes('ReportPresetPicker'), 'No preset picker remains in the report');
    assert(!modal.includes('mergeGrainSummaryIntoExplanation'), 'No composed-summary merge remains');
    assert(!modal.includes('dedupeReportText'), 'No dedupe cleanup path remains');
    assert(!modal.includes('explanationSource'), 'No manual-vs-AI toggle remains');
    assert(!modal.includes('nextHomeworkCleared'), 'No clear-all state remains');
    // Recordings library: the draft there feeds the Lernstudio set only.
    // No approve-to-lesson path may write explanation/homework into the
    // report from a Grain draft, and no AI call is spent composing a
    // lecture summary for the library draft.
    const library = read('src/components/GrainRecordingsLibraryView.tsx');
    assert(!library.includes('handleApproveDraftToLesson'), 'Library has no approve-to-lesson handler');
    assert(!library.includes('editedSummaryAr'), 'Library has no editable summary state');
    assert(library.includes('composeSummary: false'), 'Library draft generation skips lecture-summary composition');
    const sheet = read('src/components/GrainRecordingDetailsSheet.tsx');
    assert(!sheet.includes('onApproveDraftToLesson'), 'Details sheet has no save-to-lesson button');
    assert(!sheet.includes('editedSummaryAr'), 'Details sheet has no editable summary field');
    assert(!sheet.includes('editedHomeworkText'), 'Details sheet has no editable homework field');
    assert(sheet.includes('onApproveLernstudioSet'), 'Details sheet keeps the Lernstudio set button');
  }

  console.log(`\nAI Lecture Summary Tests Summary: ${passed} passed, ${failed} failed.`);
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
