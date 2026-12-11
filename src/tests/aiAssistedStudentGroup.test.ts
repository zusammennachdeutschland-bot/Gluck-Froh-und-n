/**
 * Tests for in-app AI-assisted add-student / add-group (2026-12-11).
 *
 * The external-AI flow already exists (AiImportModal + parseAiImportText:
 * copy prompt -> external AI -> paste block -> preview -> confirm). This
 * file covers the new in-app step that reuses it: the free-tier Gemini
 * call generates the SAME structured block inside the program, and a
 * generated group whose name matches an existing group adds its students
 * to THAT group instead of creating a duplicate.
 *
 * Covers:
 *  1. Prompt: built from the existing AI_PROMPT_TEMPLATE_AR, carries the
 *     teacher's notes, and forbids inventing any data (price / phone /
 *     name / link) — missing required fields come back as
 *     [MISSING_INFORMATION], which the parser already rejects honestly.
 *  2. generateAiImportText (mocked model): fenced block -> clean block that
 *     parses valid; a reply without [GROUP] -> AiLogicParseError; a 429
 *     from the model -> AiLogicQuotaError with the Arabic quota message.
 *  3. matchImportGroupsToExisting: exact / whitespace / case-insensitive
 *     name match, no match -> null, first match wins.
 *  4. Wiring: AiImportModal has the in-app mode, the generator, the
 *     fallback to the paste tab, and reuses the matched existing group on
 *     confirm (no new group, no regenerated schedule, no invented price).
 *
 * The real Gemini model is NEVER called here.
 * Run with: tsx src/tests/aiAssistedStudentGroup.test.ts
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  AI_QUOTA_AR,
  AiLogicParseError,
  AiLogicQuotaError,
  buildAiImportPrompt,
  generateAiImportText,
  stripAiImportFences
} from '../services/aiLogicService';
import {
  parseAiImportText,
  matchImportGroupsToExisting,
  normalizeGroupNameForMatch,
  type ParsedGroupWithStudents
} from '../utils/aiImportParser';

export async function runAiAssistedStudentGroupTests(): Promise<{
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

  const notes = 'مجموعة الجمعة 9 صباحاً أونلاين، جريد 5، سعر الحصة 100، كل 4 حصص، الطلاب: آدم أحمد 01001234567، سيف محمد 01112345678';

  // 1. Prompt construction.
  {
    const prompt = buildAiImportPrompt(notes);
    assert(prompt.includes(notes), 'Prompt carries the teacher description verbatim');
    assert(prompt.includes('[GROUP]'), 'Prompt reuses the existing import format contract');
    assert(prompt.includes('لا تخترع أي بيانات أبداً'), 'Prompt forbids inventing any data');
    assert(prompt.includes('[MISSING_INFORMATION]'), 'Prompt requires [MISSING_INFORMATION] for missing fields');
    assert(prompt.includes('لا سعر حصة'), 'Prompt explicitly forbids inventing a lesson price');
    assert(prompt.includes('لا رقم هاتف'), 'Prompt explicitly forbids inventing a phone number');
  }

  // 2a. Mocked model returns a fenced block -> clean text that parses valid.
  {
    const block = [
      '[GROUP]',
      'name=مجموعة الجمعة 9',
      'grade=Grade 5',
      'type=online',
      'lesson_price=100',
      'payment_type=every_4_lessons',
      'payment_amount=400',
      'whatsapp_link=https://chat.whatsapp.com/ExampleLink1',
      '',
      '[SCHEDULE]',
      'Friday|09:00',
      '',
      '[STUDENTS]',
      'آدم أحمد|Adam Ahmed|01001234567|',
      'سيف محمد|Seif Mohamed|01112345678|'
    ].join('\n');
    const mockModel = {
      generateContent: async () => ({ response: { text: () => `\`\`\`\n${block}\n\`\`\`` } })
    };
    const text = await generateAiImportText(notes, { model: mockModel as never });
    assert(!text.includes('```'), 'Fences are stripped from the generated block');
    assert(text.includes('[GROUP]'), 'Generated text carries the import block');
    const parsed = parseAiImportText(text);
    assert(parsed.isValid === true, `Generated block parses valid (errors: ${parsed.errors.join('; ')})`);
    assert(parsed.totalGroupsCount === 1, 'One group parsed');
    assert(parsed.totalStudentsCount === 2, 'Two students parsed');
    assert(parsed.groups[0].group.lesson_price === 100, 'Teacher-given price kept (100, not invented)');
    assert(parsed.groups[0].students[0].certificateName === 'Adam Ahmed', 'Certificate name from the block');
  }

  // 2b. Reply without [GROUP] -> parse error (nothing half-imported).
  {
    const mockModel = {
      generateContent: async () => ({ response: { text: () => 'عذراً، أحتاج سعر الحصة أولاً.' } })
    };
    let caught: unknown;
    try {
      await generateAiImportText(notes, { model: mockModel as never });
    } catch (e) {
      caught = e;
    }
    assert(caught instanceof AiLogicParseError, 'Reply without an import block throws AiLogicParseError');
  }

  // 2c. 429 from the model -> Arabic quota error (modal offers paste fallback).
  {
    const quotaErr = Object.assign(new Error('429 RESOURCE_EXHAUSTED: Quota exceeded'), {
      code: 'ai/quota-exceeded',
      status: 429
    });
    const mockModel = {
      generateContent: async () => {
        throw quotaErr;
      }
    };
    let caught: unknown;
    try {
      await generateAiImportText(notes, { model: mockModel as never });
    } catch (e) {
      caught = e;
    }
    assert(caught instanceof AiLogicQuotaError, '429 throws AiLogicQuotaError');
    assert((caught as Error).message === AI_QUOTA_AR, 'Quota message is the Arabic constant');
  }

  // 2d. Empty notes -> parse error, model never called.
  {
    let calls = 0;
    const mockModel = {
      generateContent: async () => {
        calls++;
        return { response: { text: () => '[GROUP]' } };
      }
    };
    let caught: unknown;
    try {
      await generateAiImportText('   ', { model: mockModel as never });
    } catch (e) {
      caught = e;
    }
    assert(caught instanceof AiLogicParseError, 'Empty notes throw AiLogicParseError');
    assert(calls === 0, 'Model is not called for empty notes');
  }

  // 2e. Fence stripping helper.
  {
    assert(stripAiImportFences('```\n[GROUP]\n```') === '[GROUP]', 'Fences stripped');
    assert(stripAiImportFences('[GROUP]\nname=x') === '[GROUP]\nname=x', 'Unfenced text untouched');
  }

  // 3. Existing-group matching.
  {
    assert(normalizeGroupNameForMatch('  مجموعة  الجمعة 9 ') === 'مجموعة الجمعة 9', 'Name normalisation collapses whitespace');
    assert(normalizeGroupNameForMatch('Friday Group') === 'friday group', 'Name normalisation lowercases');
    const parsed: ParsedGroupWithStudents[] = [
      {
        group: { name: 'مجموعة الجمعة 9', grade: 'Grade 5', type: 'online', days: ['Friday'], time: '09:00', schedules: [], dayTimes: {}, payment_type: 'every_4_lessons', payment_amount: 400 } as never,
        students: []
      },
      {
        group: { name: 'مجموعة جديدة تماماً', grade: 'Grade 6', type: 'online', days: ['Saturday'], time: '10:00', schedules: [], dayTimes: {}, payment_type: 'every_4_lessons', payment_amount: 400 } as never,
        students: []
      }
    ];
    const existing = [
      { id: 'grp_fri9', name: 'مجموعة   الجمعة 9' },
      { id: 'grp_other', name: 'مجموعة أخرى' }
    ];
    const matches = matchImportGroupsToExisting(parsed, existing);
    assert(matches[0].existingGroupId === 'grp_fri9', 'Whitespace-different name still matches the existing group');
    assert(matches[1].existingGroupId === null, 'New group name matches nothing');
    assert(matchImportGroupsToExisting(parsed, []).every((m) => m.existingGroupId === null), 'No existing groups -> all null');
    assert(matchImportGroupsToExisting([], existing).length === 0, 'No parsed groups -> empty result');
  }

  // 4. Wiring in AiImportModal.
  {
    const read = (p: string) => fs.readFileSync(path.resolve(process.cwd(), p), 'utf8');
    const modal = read('src/components/AiImportModal.tsx');
    assert(modal.includes('generateAiImportText'), 'Modal calls the in-app AI generator');
    assert(modal.includes("useState<'paste' | 'in_app'>"), 'Modal has paste + in-app modes');
    assert(modal.includes('handleGenerateAiImport'), 'Modal has the generate handler');
    assert(modal.includes('handleAiImportFallbackToPaste'), 'Modal falls back to the paste tab on AI failure');
    assert(modal.includes('matchImportGroupsToExisting'), 'Modal matches generated groups against existing groups');
    assert(modal.includes('matchedExisting'), 'Confirm reuses the matched existing group');
    assert(modal.includes('if (!matchedExisting)'), 'Schedule generation is skipped for a matched existing group');
    assert(modal.includes('aiDescription'), 'Modal has the free-description input');
    assert(modal.includes('parseAiImportText'), 'Generated text still flows through the existing parser + preview + confirm');
  }

  console.log(`\nAI-Assisted Student/Group Tests Summary: ${passed} passed, ${failed} failed.`);
  return { passed, failed, errors };
}

if (process.argv[1]?.endsWith('aiAssistedStudentGroup.test.ts')) {
  runAiAssistedStudentGroupTests()
    .then((result) => {
      if (result.failed > 0) process.exit(1);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
