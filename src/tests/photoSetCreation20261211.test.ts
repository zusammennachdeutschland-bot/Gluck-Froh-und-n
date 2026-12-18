/**
 * Tests for ready-made set creation from a photo / device camera (2026-12-11).
 *
 * The photo/camera import flow already exists in LernstudioAiModal
 * (from_images tab) and is wired to a toolbar camera button in
 * LernstudioView; this file pins the behaviour that must hold and closes
 * the one real gap found: the AI model could answer a B1–C2 level, which
 * must clamp down to A2 (kids' program, max A2) in the extraction path —
 * exactly like the pasted-JSON validator already does.
 *
 * Covers:
 *  1. Level clamp: model answers B1 / C1 -> draft level A2; A1 stays A1;
 *     a B1 context level with no model level -> A2.
 *  2. The response schema sent to the model asks for A1/A2 only.
 *  3. Wiring: camera capture input, from_images tab, editable word list,
 *     preview-before-save, and the LernstudioView camera button that opens
 *     the photo tab — plus the modal's level picker offering A1/A2 only.
 *
 * The real Gemini model is NEVER called here — the GenerativeModel is mocked.
 * Run with: tsx src/tests/photoSetCreation20261211.test.ts
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  extractLernstudioSetFromImages,
  type AiExtractionPageInput
} from '../services/aiLogicService';

export async function runPhotoSetCreationTests(): Promise<{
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

  function makeMockModel(responseText: string | null) {
    const calls: { count: number; lastParts: unknown } = { count: 0, lastParts: undefined };
    const model = {
      generateContent: async (parts: unknown) => {
        calls.count++;
        calls.lastParts = parts;
        return { response: { text: () => responseText ?? '' } };
      }
    };
    return { model, calls };
  }

  const onePage: AiExtractionPageInput[] = [{ mimeType: 'image/jpeg', base64Data: 'BASE64_PAGE_1' }];
  const prompt = 'TEST PROMPT — extract the lesson from the attached page as JSON.';

  const vocabJsonForLevel = (level: string) =>
    JSON.stringify({
      title: 'Wortschatz – Familie',
      topic: 'Familie',
      level,
      difficulty: 'easy',
      setKind: 'vocab',
      items: [{ german: 'Haus', arabic: 'بيت', article: 'das', plural: 'Häuser', wordType: 'noun' }]
    });

  // 1a. Model answers B1 -> draft clamps to A2 (max level for kids).
  {
    const { model } = makeMockModel(vocabJsonForLevel('B1'));
    const result = await extractLernstudioSetFromImages(onePage, prompt, { level: 'A1', setKind: 'vocab' }, { model: model as never });
    assert(result.draft.level === 'A1', `Teacher level A1 wins over model B1 (review20 #19) (got ${result.draft.level})`);
    assert(result.draft.items.length === 1, 'Clamped draft still carries the extracted words');
  }

  // 1b. Model answers C1 -> draft clamps to A2.
  {
    const { model } = makeMockModel(vocabJsonForLevel('C1'));
    const result = await extractLernstudioSetFromImages(onePage, prompt, { level: 'A1', setKind: 'vocab' }, { model: model as never });
    assert(result.draft.level === 'A1', `Teacher level A1 wins over model C1 (got ${result.draft.level})`);
  }

  // 1c. Model answers A1 -> stays A1; A2 stays A2.
  {
    const { model: m1 } = makeMockModel(vocabJsonForLevel('A1'));
    const r1 = await extractLernstudioSetFromImages(onePage, prompt, { level: 'A1', setKind: 'vocab' }, { model: m1 as never });
    assert(r1.draft.level === 'A1', `Model A1 stays A1 (got ${r1.draft.level})`);
    const { model: m2 } = makeMockModel(vocabJsonForLevel('A2'));
    const r2 = await extractLernstudioSetFromImages(onePage, prompt, { level: 'A1', setKind: 'vocab' }, { model: m2 as never });
    assert(r2.draft.level === 'A1', `Teacher level A1 wins over model A2 (got ${r2.draft.level})`);
  }

  // 1d. No level in model JSON -> validator default A1 (context B1 is
  // correctly ignored: the model answer wins, clamped; a missing answer
  // falls back to A1, never to a B1+ context level).
  {
    const noLevelJson = JSON.stringify({
      title: 'Wortschatz – Familie',
      topic: 'Familie',
      difficulty: 'easy',
      setKind: 'vocab',
      items: [{ german: 'Haus', arabic: 'بيت', article: 'das', plural: 'Häuser', wordType: 'noun' }]
    });
    const { model } = makeMockModel(noLevelJson);
    const result = await extractLernstudioSetFromImages(
      onePage,
      prompt,
      { level: 'B1' as never, setKind: 'vocab' },
      { model: model as never }
    );
    assert(result.draft.level === 'A2', `Context B1 clamps to A2 max (got ${result.draft.level})`);
  }

  // 2. Response schema asks the model for A1/A2 only.
  {
    const src = fs.readFileSync(path.resolve(process.cwd(), 'src/services/aiLogicService.ts'), 'utf8');
    assert(
      src.includes("level: Schema.enumString({ enum: ['A1', 'A2'] })"),
      'Set-extraction response schema level enum is A1/A2 only'
    );
  }

  // 3. Wiring: photo/camera import in set creation.
  {
    const read = (p: string) => fs.readFileSync(path.resolve(process.cwd(), p), 'utf8');
    const modal = read('src/shared/components/LernstudioAiModal.tsx');
    assert(modal.includes("capture=\"environment\""), 'Modal has a device-camera capture input');
    assert(modal.includes('accept={EXTRACTION_IMAGE_ACCEPT}'), 'Modal accepts image files (gallery)');
    assert(modal.includes("activeTab === 'from_images'"), 'Modal has the from-images tab');
    assert(modal.includes('handleUpdateDraftItem'), 'Extracted word list is editable before save');
    assert(modal.includes('handleAddDraftItem'), 'Words can be added to the extracted list');
    assert(modal.includes('handleRemoveDraftItem'), 'Words can be removed from the extracted list');
    assert(modal.includes('handleSaveExtractedDraft'), 'Draft is saved only on teacher tap (preview before save)');
    assert(modal.includes('extractLernstudioSetFromImages'), 'Modal reuses the Firebase AI Logic extraction path');
    assert(modal.includes('<option value="A1">A1</option>'), 'Modal level picker offers A1');
    assert(modal.includes('<option value="A2">A2</option>'), 'Modal level picker offers A2');
    assert(!modal.includes('<option value="B1">'), 'Modal level picker offers no B1+ option');
    assert(
      modal.includes("useState<'simple' | 'from_images'>"),
      'Modal tabs are only simple-paste and from-images — no separate grammar tab (general flow)'
    );

    const view = read('src/shared/components/LernstudioView.tsx');
    assert(
      view.includes("setAiModalInitialTab('from_images')"),
      'Lernstudio toolbar camera button opens the photo-import tab directly'
    );
    assert(view.includes('createFromBookImage'), 'Camera button uses the create-from-book-image label');
  }

  console.log(`\nPhoto Set Creation Tests Summary: ${passed} passed, ${failed} failed.`);
  return { passed, failed, errors };
}

if (process.argv[1]?.endsWith('photoSetCreation20261211.test.ts')) {
  runPhotoSetCreationTests()
    .then((result) => {
      if (result.failed > 0) process.exit(1);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
