import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Abdo 2026-12-11 20:57 EET (Nour und Linda lesson): the extracted 7-section
// Grain content card shows everything (Thema, Inhalte, new words, Beispiele,
// Übungen, Offene Punkte) and he does NOT want to see any of it anymore —
// once it is verified from the session it must stay HIDDEN. Collapsed by
// default, expandable on tap; the data itself must stay available for the AI
// title/homework pickers — only the DISPLAY is hidden.
const panel = fs.readFileSync(
  path.resolve(process.cwd(), 'src/components/GrainLessonMatcherPanel.tsx'),
  'utf8'
);
// Since the Grain split (2026-12-11), the implementation lives in
// src/services/grain/*.ts with grainService.ts as a facade; check the split
// code as one combined source.
const service = ['src/services/grainService.ts', 'src/services/grain/types.ts', 'src/services/grain/storage.ts', 'src/services/grain/api.ts', 'src/services/grain/library.ts', 'src/services/grain/matching.ts', 'src/services/grain/aiNotes.ts'].map((f) => fs.readFileSync(path.resolve(process.cwd(), f), 'utf8')).join('\n');

// 1. Collapsed by default: the toggle state starts closed.
assert.ok(
  panel.includes('const [isExtractedContentExpanded, setIsExtractedContentExpanded] = useState(false);'),
  'extracted-content card must default to collapsed'
);

// 2. The card header is a toggle button with a chevron, not a static heading.
assert.ok(
  panel.includes('onClick={() => setIsExtractedContentExpanded((prev) => !prev)}'),
  'card header must toggle the collapsed state'
);
assert.ok(
  panel.includes('aria-expanded={isExtractedContentExpanded}'),
  'toggle must expose its expanded state'
);

// 3. The long body (transcript-unavailable note, edit form, all 7 sections)
// renders ONLY when expanded (or while editing).
assert.ok(
  panel.includes(
    '{(isExtractedContentExpanded || isEditingExtractedContent) && (extractedContent.transcriptStatus'
  ),
  '7-section body must be gated on the expanded state'
);

// 4. The "Edit sections" button only shows when the card is expanded.
assert.ok(
  panel.includes(
    '{isExtractedContentExpanded && extractedContent.transcriptStatus !== \'transcript_unavailable\' && !isEditingExtractedContent && ('
  ),
  'edit button must only appear on the expanded card'
);

// 5. Starting an edit auto-expands the card, so the form is reachable.
const editHandler = panel.slice(panel.indexOf('const handleStartEditExtractedContent'));
assert.ok(
  editHandler.slice(0, 600).includes('setIsExtractedContentExpanded(true);'),
  'starting an edit must expand the card'
);

// 6. The data is NOT removed: the panel still reads the extracted content
// from grainMeta, and the service still carries it for the AI pickers.
assert.ok(
  panel.includes('effectiveSelectedLesson.grainMeta?.extractedLessonContent'),
  'extracted content data must still be read (pickers use it behind the scenes)'
);
assert.ok(
  service.includes('extractedLessonContent'),
  'grainService must still carry extractedLessonContent'
);

// 7. The pending-updated-extraction action is NOT hidden inside the
// collapsed body: it must stay visible so Abdo never misses a Part-2 update.
const gateIndex = panel.indexOf(
  '{(isExtractedContentExpanded || isEditingExtractedContent) && (extractedContent.transcriptStatus'
);
const noticeIndex = panel.indexOf('pendingUpdatedExtraction', gateIndex);
assert.ok(noticeIndex > -1, 'pending-update notice must exist');
const bodyCloseIndex = panel.indexOf('))}', gateIndex);
assert.ok(
  noticeIndex > bodyCloseIndex,
  'pending-update notice must sit outside the collapsible body'
);

console.log('grainExtractedContentHidden20261211: 7 checks passed');
